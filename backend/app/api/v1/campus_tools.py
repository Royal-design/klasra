"""Slice G: Lesson Completion, Live Classes, Digital Library, Merits/Behavior, Promotion & Audit Log UI."""

import uuid
from datetime import date, datetime, timezone
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    SchoolAuthContext,
    get_current_auth,
    require_school_role,
    verify_csrf,
)
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import ClassGroup, Enrollment, SubjectOffering
from app.models.audit import AuditEvent
from app.models.campus_tools import (
    BehaviorRecord,
    LessonCompletion,
    LibraryResource,
    LiveClassSession,
)
from app.models.guardian import GuardianLink
from app.models.lesson import Lesson
from app.models.membership import SchoolMembership
from app.models.user import User
from app.repositories.pagination import count_and_paginate_scalars
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)
from app.services.audit import record_audit_event
from app.services.lesson import _check_offering_read_access

router = APIRouter(tags=["campus-tools"])
require_school_staff = require_school_role({"school_admin", "teacher"})
require_school_admin = require_school_role({"school_admin"})


def _validate_https_url(url: str) -> str:
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme != "https" or not parsed.netloc:
        raise AppError(422, "INVALID_URL", "URL must be a valid https:// link.")
    return cleaned


# --- 1. Lesson Completion Tracking ---


@router.post(
    "/lessons/{lesson_id}/complete",
    summary="Toggle lesson completed state for the signed-in enrolled student",
)
def toggle_lesson_completion_endpoint(
    lesson_id: uuid.UUID,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> dict:
    lesson = db.get(Lesson, lesson_id)
    if lesson is None:
        raise AppError(404, "LESSON_NOT_FOUND", "Lesson not found.")
    _offering, is_teacher = _check_offering_read_access(
        db, offering_id=lesson.subject_offering_id, user_id=auth.user.id
    )
    if is_teacher:
        raise AppError(403, "FORBIDDEN", "Only enrolled students can mark lessons complete.")

    existing = db.scalar(
        select(LessonCompletion).where(
            LessonCompletion.lesson_id == lesson.id,
            LessonCompletion.student_user_id == auth.user.id,
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
        return {"lesson_id": str(lesson.id), "completed": False}

    db.add(
        LessonCompletion(
            school_id=lesson.school_id,
            lesson_id=lesson.id,
            student_user_id=auth.user.id,
        )
    )
    db.commit()
    return {"lesson_id": str(lesson.id), "completed": True}


@router.get(
    "/offerings/{offering_id}/lesson-completions",
    summary="Get completed lesson IDs (student) or per-lesson completion counts (teacher)",
)
def get_offering_lesson_completions_endpoint(
    offering_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> dict:
    offering, is_teacher = _check_offering_read_access(
        db, offering_id=offering_id, user_id=auth.user.id
    )
    lesson_ids = list(
        db.scalars(
            select(Lesson.id).where(
                Lesson.school_id == offering.school_id,
                Lesson.subject_offering_id == offering.id,
            )
        ).all()
    )
    if not lesson_ids:
        return {"completed_lesson_ids": [], "counts_by_lesson": {}}

    if not is_teacher:
        done = list(
            db.scalars(
                select(LessonCompletion.lesson_id).where(
                    LessonCompletion.lesson_id.in_(lesson_ids),
                    LessonCompletion.student_user_id == auth.user.id,
                )
            ).all()
        )
        return {
            "completed_lesson_ids": [str(lid) for lid in done],
            "counts_by_lesson": {},
        }

    all_done = list(
        db.scalars(
            select(LessonCompletion.lesson_id).where(
                LessonCompletion.lesson_id.in_(lesson_ids)
            )
        ).all()
    )
    counts: dict[str, int] = {}
    for lid in all_done:
        key = str(lid)
        counts[key] = counts.get(key, 0) + 1
    return {"completed_lesson_ids": [], "counts_by_lesson": counts}


# --- 2. Live Class Sessions ---


class LiveClassCreateRequest(BaseModel):
    subject_offering_id: uuid.UUID
    title: str = Field(min_length=2, max_length=200)
    meeting_url: str = Field(min_length=10, max_length=500)
    starts_at: datetime
    duration_minutes: int = Field(default=45, ge=5, le=300)


class LiveClassResponse(BaseModel):
    id: uuid.UUID
    school_id: uuid.UUID
    subject_offering_id: uuid.UUID
    subject_name: str
    class_group_name: str
    author_name: str | None = None
    title: str
    meeting_url: str
    starts_at: datetime
    duration_minutes: int


def _to_live_response(s: LiveClassSession) -> LiveClassResponse:
    off = s.subject_offering
    sub = off.subject.name if (off and off.subject) else "Subject"
    cg = off.class_group.name if (off and off.class_group) else "Class"
    return LiveClassResponse(
        id=s.id,
        school_id=s.school_id,
        subject_offering_id=s.subject_offering_id,
        subject_name=sub,
        class_group_name=cg,
        author_name=s.author.full_name if s.author else None,
        title=s.title,
        meeting_url=s.meeting_url,
        starts_at=s.starts_at,
        duration_minutes=s.duration_minutes,
    )


@router.post(
    "/schools/{school_id}/live-classes",
    response_model=LiveClassResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Schedule a live online class (Google Meet / Zoom / Jitsi) (Teacher or School Admin)",
)
def create_live_class_endpoint(
    payload: LiveClassCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> LiveClassResponse:
    safe_url = _validate_https_url(payload.meeting_url)
    offering = db.scalar(
        select(SubjectOffering).where(
            SubjectOffering.id == payload.subject_offering_id,
            SubjectOffering.school_id == school_auth.school.id,
        )
    )
    if offering is None:
        raise AppError(404, "OFFERING_NOT_FOUND", "Subject offering not found.")
    sess = LiveClassSession(
        school_id=school_auth.school.id,
        subject_offering_id=offering.id,
        created_by_user_id=school_auth.user.id,
        title=payload.title.strip(),
        meeting_url=safe_url,
        starts_at=payload.starts_at,
        duration_minutes=payload.duration_minutes,
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return _to_live_response(sess)


@router.get(
    "/me/live-classes",
    response_model=list[LiveClassResponse],
    summary="List live class sessions for the signed-in student, teacher, or school admin",
)
def list_my_live_classes_endpoint(
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> list[LiveClassResponse]:
    m = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.user_id == auth.user.id,
            SchoolMembership.status == "active",
        )
    )
    if m is None:
        return []
    stmt = select(LiveClassSession).where(LiveClassSession.school_id == m.school_id)
    if m.role == "student":
        enr = db.scalar(
            select(Enrollment)
            .where(
                Enrollment.school_id == m.school_id,
                Enrollment.student_user_id == auth.user.id,
                Enrollment.status == "active",
            )
            .limit(1)
        )
        if enr is None:
            return []
        off_ids = list(
            db.scalars(
                select(SubjectOffering.id).where(
                    SubjectOffering.school_id == m.school_id,
                    SubjectOffering.class_group_id == enr.class_group_id,
                )
            ).all()
        )
        if not off_ids:
            return []
        stmt = stmt.where(LiveClassSession.subject_offering_id.in_(off_ids))

    rows = list(
        db.scalars(stmt.order_by(LiveClassSession.starts_at.desc()).limit(50)).all()
    )
    return [_to_live_response(r) for r in rows]


@router.delete(
    "/schools/{school_id}/live-classes/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_live_class_endpoint(
    session_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> Response:
    sess = db.scalar(
        select(LiveClassSession).where(
            LiveClassSession.id == session_id,
            LiveClassSession.school_id == school_auth.school.id,
        )
    )
    if sess is None:
        raise AppError(404, "SESSION_NOT_FOUND", "Live class session not found.")
    db.delete(sess)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- 3. Digital Library & Past Questions Bank ---


class LibraryResourceCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    category: Literal["past_question", "ebook", "notes", "video"] = "past_question"
    subject_label: str | None = Field(default=None, max_length=100)
    level_label: str | None = Field(default=None, max_length=80)
    resource_url: str = Field(min_length=8, max_length=500)
    description: str | None = Field(default=None, max_length=2000)


class LibraryResourceResponse(BaseModel):
    id: uuid.UUID
    school_id: uuid.UUID
    title: str
    category: str
    subject_label: str | None
    level_label: str | None
    resource_url: str
    description: str | None
    author_name: str | None = None
    created_at: datetime


@router.post(
    "/schools/{school_id}/library",
    response_model=LibraryResourceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a past question paper, e-book, or study guide to the school library",
)
def create_library_resource_endpoint(
    payload: LibraryResourceCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> LibraryResourceResponse:
    safe_url = _validate_https_url(payload.resource_url)
    res = LibraryResource(
        school_id=school_auth.school.id,
        uploaded_by_user_id=school_auth.user.id,
        title=payload.title.strip(),
        category=payload.category,
        subject_label=payload.subject_label.strip() if payload.subject_label else None,
        level_label=payload.level_label.strip() if payload.level_label else None,
        resource_url=safe_url,
        description=payload.description.strip() if payload.description else None,
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return LibraryResourceResponse(
        id=res.id,
        school_id=res.school_id,
        title=res.title,
        category=res.category,
        subject_label=res.subject_label,
        level_label=res.level_label,
        resource_url=res.resource_url,
        description=res.description,
        author_name=res.author.full_name if res.author else None,
        created_at=res.created_at,
    )


@router.get(
    "/me/library",
    response_model=PaginatedResponse[LibraryResourceResponse],
    summary="Browse school digital library & past questions bank",
)
def list_my_library_endpoint(
    category: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> PaginatedResponse[LibraryResourceResponse]:
    m = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.user_id == auth.user.id,
            SchoolMembership.status == "active",
        )
    )
    if m is None:
        return build_paginated_response([], total=0, pagination=pagination)

    stmt = select(LibraryResource).where(LibraryResource.school_id == m.school_id)
    if category:
        stmt = stmt.where(LibraryResource.category == category.strip().lower())
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            LibraryResource.title.ilike(pat) | LibraryResource.subject_label.ilike(pat)
        )
    stmt = stmt.order_by(LibraryResource.created_at.desc())
    rows, total = count_and_paginate_scalars(
        db, stmt, offset=pagination.offset, limit=pagination.page_size
    )
    return build_paginated_response(
        [
            LibraryResourceResponse(
                id=r.id,
                school_id=r.school_id,
                title=r.title,
                category=r.category,
                subject_label=r.subject_label,
                level_label=r.level_label,
                resource_url=r.resource_url,
                description=r.description,
                author_name=r.author.full_name if r.author else None,
                created_at=r.created_at,
            )
            for r in rows
        ],
        total=total,
        pagination=pagination,
    )


@router.delete(
    "/schools/{school_id}/library/{resource_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_library_resource_endpoint(
    resource_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> Response:
    r = db.scalar(
        select(LibraryResource).where(
            LibraryResource.id == resource_id,
            LibraryResource.school_id == school_auth.school.id,
        )
    )
    if r is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "Resource not found.")
    db.delete(r)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- 4. Merits, Badges & Behavior Log ---


class BehaviorCreateRequest(BaseModel):
    student_user_id: uuid.UUID
    record_type: Literal["merit", "incident"] = "merit"
    badge_label: str = Field(min_length=2, max_length=100)
    points: int = Field(default=5, ge=-50, le=100)
    notes: str | None = Field(default=None, max_length=1000)


class BehaviorRecordResponse(BaseModel):
    id: uuid.UUID
    school_id: uuid.UUID
    student_user_id: uuid.UUID
    student_name: str | None = None
    recorded_by_name: str | None = None
    record_type: str
    badge_label: str
    points: int
    notes: str | None
    created_at: datetime


@router.post(
    "/schools/{school_id}/behavior",
    response_model=BehaviorRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Award a merit badge or log a conduct note for a student (Teacher or School Admin)",
)
def create_behavior_record_endpoint(
    payload: BehaviorCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> BehaviorRecordResponse:
    student_m = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.school_id == school_auth.school.id,
            SchoolMembership.user_id == payload.student_user_id,
            SchoolMembership.role == "student",
        )
    )
    if student_m is None:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found in this school.")
    rec = BehaviorRecord(
        school_id=school_auth.school.id,
        student_user_id=payload.student_user_id,
        recorded_by_user_id=school_auth.user.id,
        record_type=payload.record_type,
        badge_label=payload.badge_label.strip(),
        points=payload.points if payload.record_type == "merit" else -abs(payload.points),
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(rec)
    db.flush()
    record_audit_event(
        db,
        action=f"behavior.{rec.record_type}_recorded",
        target_type="behavior_record",
        target_id=rec.id,
        actor_user_id=school_auth.user.id,
        school_id=school_auth.school.id,
        metadata={"student_user_id": str(rec.student_user_id), "badge": rec.badge_label},
    )
    db.commit()
    db.refresh(rec)
    return BehaviorRecordResponse(
        id=rec.id,
        school_id=rec.school_id,
        student_user_id=rec.student_user_id,
        student_name=rec.student.full_name if rec.student else None,
        recorded_by_name=rec.recorded_by.full_name if rec.recorded_by else None,
        record_type=rec.record_type,
        badge_label=rec.badge_label,
        points=rec.points,
        notes=rec.notes,
        created_at=rec.created_at,
    )


@router.get(
    "/me/behavior",
    response_model=list[BehaviorRecordResponse],
    summary="List merit badges & conduct records for current user's scope",
)
def list_my_behavior_endpoint(
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> list[BehaviorRecordResponse]:
    m = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.user_id == auth.user.id,
            SchoolMembership.status == "active",
        )
    )
    if m is not None:
        stmt = select(BehaviorRecord).where(BehaviorRecord.school_id == m.school_id)
        if m.role == "student":
            stmt = stmt.where(BehaviorRecord.student_user_id == auth.user.id)
        rows = list(db.scalars(stmt.order_by(BehaviorRecord.created_at.desc()).limit(100)).all())
    else:
        child_ids = list(
            db.scalars(
                select(GuardianLink.student_user_id).where(
                    GuardianLink.parent_user_id == auth.user.id,
                    GuardianLink.status == "approved",
                )
            ).all()
        )
        if not child_ids:
            return []
        rows = list(
            db.scalars(
                select(BehaviorRecord)
                .where(BehaviorRecord.student_user_id.in_(child_ids))
                .order_by(BehaviorRecord.created_at.desc())
                .limit(100)
            ).all()
        )

    return [
        BehaviorRecordResponse(
            id=r.id,
            school_id=r.school_id,
            student_user_id=r.student_user_id,
            student_name=r.student.full_name if r.student else None,
            recorded_by_name=r.recorded_by.full_name if r.recorded_by else None,
            record_type=r.record_type,
            badge_label=r.badge_label,
            points=r.points,
            notes=r.notes,
            created_at=r.created_at,
        )
        for r in rows
    ]


# --- 5. End-of-Year 1-Click Class Promotion ---


class ClassPromotionRequest(BaseModel):
    source_class_group_id: uuid.UUID
    target_class_group_id: uuid.UUID
    effective_from: date | None = None


class ClassPromotionResponse(BaseModel):
    promoted_count: int
    source_class_name: str
    target_class_name: str


@router.post(
    "/schools/{school_id}/enrollments/promote",
    response_model=ClassPromotionResponse,
    summary="Promote all active students from one class arm to the next (School Admin)",
)
def promote_class_endpoint(
    payload: ClassPromotionRequest,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> ClassPromotionResponse:
    if payload.source_class_group_id == payload.target_class_group_id:
        raise AppError(422, "SAME_CLASS", "Source and target class groups must be different.")

    src_cg = db.scalar(
        select(ClassGroup).where(
            ClassGroup.id == payload.source_class_group_id,
            ClassGroup.school_id == school_auth.school.id,
        )
    )
    dst_cg = db.scalar(
        select(ClassGroup).where(
            ClassGroup.id == payload.target_class_group_id,
            ClassGroup.school_id == school_auth.school.id,
        )
    )
    if src_cg is None or dst_cg is None:
        raise AppError(404, "CLASS_GROUP_NOT_FOUND", "Source or target class group not found.")

    active_enrs = list(
        db.scalars(
            select(Enrollment).where(
                Enrollment.school_id == school_auth.school.id,
                Enrollment.class_group_id == src_cg.id,
                Enrollment.status == "active",
            )
        ).all()
    )
    eff_date = payload.effective_from or datetime.now(timezone.utc).date()
    promoted = 0
    for enr in active_enrs:
        enr.status = "transferred"
        enr.effective_to = eff_date
        new_enr = Enrollment(
            school_id=school_auth.school.id,
            student_user_id=enr.student_user_id,
            class_group_id=dst_cg.id,
            status="active",
            effective_from=eff_date,
        )
        db.add(new_enr)
        promoted += 1

    db.flush()
    record_audit_event(
        db,
        action="enrollments.class_promoted",
        target_type="class_group",
        target_id=dst_cg.id,
        actor_user_id=school_auth.user.id,
        school_id=school_auth.school.id,
        metadata={
            "source_class_group_id": str(src_cg.id),
            "target_class_group_id": str(dst_cg.id),
            "promoted_count": promoted,
        },
    )
    db.commit()
    return ClassPromotionResponse(
        promoted_count=promoted,
        source_class_name=src_cg.name,
        target_class_name=dst_cg.name,
    )


# --- 6. Audit Log Viewer UI ---


class AuditEventResponse(BaseModel):
    id: uuid.UUID
    action: str
    target_type: str
    target_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    actor_name: str | None = None
    metadata: dict
    created_at: datetime


@router.get(
    "/schools/{school_id}/audit-logs",
    response_model=PaginatedResponse[AuditEventResponse],
    summary="Inspect audited school actions (enrollments, grades, attendance, roles) (School Admin)",
)
def list_school_audit_logs_endpoint(
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AuditEventResponse]:
    stmt = select(AuditEvent).where(AuditEvent.school_id == school_auth.school.id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(AuditEvent.action.ilike(pat) | AuditEvent.target_type.ilike(pat))
    stmt = stmt.order_by(AuditEvent.created_at.desc())
    rows, total = count_and_paginate_scalars(
        db, stmt, offset=pagination.offset, limit=pagination.page_size
    )
    actor_ids = {r.actor_user_id for r in rows if r.actor_user_id is not None}
    actor_map: dict[uuid.UUID, str] = {}
    if actor_ids:
        for u in db.scalars(select(User).where(User.id.in_(actor_ids))).all():
            actor_map[u.id] = u.full_name

    return build_paginated_response(
        [
            AuditEventResponse(
                id=r.id,
                action=r.action,
                target_type=r.target_type,
                target_id=r.target_id,
                actor_user_id=r.actor_user_id,
                actor_name=actor_map.get(r.actor_user_id) if r.actor_user_id else None,
                metadata=r.event_metadata or {},
                created_at=r.created_at,
            )
            for r in rows
        ],
        total=total,
        pagination=pagination,
    )
