import uuid
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.assessment import Assessment
from app.models.assignment import Assignment
from app.models.lesson import Lesson
from app.models.module import CourseModule
from app.repositories import lesson_repo
from app.repositories.pagination import count_and_paginate_scalars, escape_like
from app.schemas.module import CourseModuleCreateRequest, CourseModuleUpdateRequest
from app.services import lesson as lesson_service
from app.services.audit import record_audit_event


def validate_module_for_offering(
    db: Session,
    *,
    school_id: uuid.UUID,
    offering_id: uuid.UUID,
    module_id: uuid.UUID | None,
) -> CourseModule | None:
    if module_id is None:
        return None
    module = db.scalar(
        select(CourseModule).where(
            CourseModule.id == module_id,
            CourseModule.school_id == school_id,
            CourseModule.subject_offering_id == offering_id,
        )
    )
    if module is None:
        raise AppError(
            status_code=404,
            code="MODULE_NOT_FOUND",
            message="Course module not found for this subject offering.",
        )
    return module


def list_modules(
    db: Session,
    *,
    offering_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    q: str | None = None,
    offset: int = 0,
    limit: int = 50,
) -> tuple[list[CourseModule], int]:
    offering, _is_teacher = lesson_service._check_offering_read_access(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    stmt = select(CourseModule).where(
        CourseModule.school_id == offering.school_id,
        CourseModule.subject_offering_id == offering.id,
    )
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(CourseModule.title.ilike(pattern, escape="\\"))
    stmt = stmt.order_by(CourseModule.display_order.asc(), CourseModule.created_at.asc())
    return count_and_paginate_scalars(db, stmt, offset=offset, limit=limit)


def create_module(
    db: Session,
    *,
    offering_id: uuid.UUID,
    payload: CourseModuleCreateRequest,
    actor_user_id: uuid.UUID,
) -> CourseModule:
    offering = lesson_service._get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    module = CourseModule(
        school_id=offering.school_id,
        subject_offering_id=offering.id,
        created_by_user_id=actor_user_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        display_order=payload.display_order,
    )
    db.add(module)
    db.flush()
    record_audit_event(
        db,
        action="course_module.created",
        target_type="course_module",
        target_id=module.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={"title": module.title, "subject_offering_id": str(offering.id)},
    )
    db.commit()
    db.refresh(module)
    return module


def update_module(
    db: Session,
    *,
    offering_id: uuid.UUID,
    module_id: uuid.UUID,
    payload: CourseModuleUpdateRequest,
    actor_user_id: uuid.UUID,
) -> CourseModule:
    offering = lesson_service._get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    module = validate_module_for_offering(
        db, school_id=offering.school_id, offering_id=offering.id, module_id=module_id
    )
    assert module is not None
    if payload.title is not None:
        module.title = payload.title.strip()
    if payload.description is not None:
        module.description = payload.description.strip() or None
    if payload.display_order is not None:
        module.display_order = payload.display_order

    record_audit_event(
        db,
        action="course_module.updated",
        target_type="course_module",
        target_id=module.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={"title": module.title, "display_order": module.display_order},
    )
    db.commit()
    db.refresh(module)
    return module


def reorder_modules(
    db: Session,
    *,
    offering_id: uuid.UUID,
    ordered_ids: list[uuid.UUID],
    actor_user_id: uuid.UUID,
) -> list[CourseModule]:
    if len(set(ordered_ids)) != len(ordered_ids):
        raise AppError(
            422, "DUPLICATE_MODULE_IDS", "ordered_ids must not contain duplicates."
        )
    offering = lesson_service._get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    modules = list(
        db.scalars(
            select(CourseModule)
            .where(
                CourseModule.school_id == offering.school_id,
                CourseModule.subject_offering_id == offering.id,
            )
            .order_by(CourseModule.display_order.asc(), CourseModule.created_at.asc())
        ).all()
    )
    by_id = {m.id: m for m in modules}
    if any(mid not in by_id for mid in ordered_ids):
        raise AppError(
            404,
            "MODULE_NOT_FOUND",
            "One or more modules do not belong to this subject offering.",
        )

    seen = set(ordered_ids)
    final_ids = [*ordered_ids, *[m.id for m in modules if m.id not in seen]]
    for idx, mid in enumerate(final_ids, start=1):
        by_id[mid].display_order = idx

    record_audit_event(
        db,
        action="course_module.reordered",
        target_type="subject_offering",
        target_id=offering.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={"ordered_ids": [str(mid) for mid in final_ids]},
    )
    db.commit()
    return list(
        db.scalars(
            select(CourseModule)
            .where(
                CourseModule.school_id == offering.school_id,
                CourseModule.subject_offering_id == offering.id,
            )
            .order_by(CourseModule.display_order.asc(), CourseModule.created_at.asc())
        ).all()
    )


def delete_module(
    db: Session,
    *,
    offering_id: uuid.UUID,
    module_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> None:
    offering = lesson_service._get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    module = validate_module_for_offering(
        db, school_id=offering.school_id, offering_id=offering.id, module_id=module_id
    )
    assert module is not None
    # Detach linked items explicitly so behavior is consistent across PostgreSQL & SQLite
    for model in (Lesson, Assignment, Assessment):
        db.execute(
            update(model)
            .where(model.school_id == offering.school_id, model.module_id == module.id)
            .values(module_id=None)
        )
    record_audit_event(
        db,
        action="course_module.deleted",
        target_type="course_module",
        target_id=module.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={"title": module.title},
    )
    db.delete(module)
    db.commit()


def copy_lesson_to_offerings(
    db: Session,
    *,
    source_offering_id: uuid.UUID,
    lesson_id: uuid.UUID,
    target_offering_ids: list[uuid.UUID],
    actor_user_id: uuid.UUID,
) -> list[Lesson]:
    source_offering = lesson_service._get_offering_and_check_teacher(
        db, offering_id=source_offering_id, user_id=actor_user_id
    )
    source_lesson = lesson_repo.get_lesson_for_offering(
        db,
        school_id=source_offering.school_id,
        offering_id=source_offering.id,
        lesson_id=lesson_id,
    )
    if source_lesson is None:
        raise AppError(404, "LESSON_NOT_FOUND", "Lesson not found.")

    unique_targets = [
        tid for tid in dict.fromkeys(target_offering_ids) if tid != source_offering.id
    ]
    if not unique_targets:
        raise AppError(
            422,
            "INVALID_TARGET_OFFERINGS",
            "Select at least one other assigned subject offering to copy to.",
        )

    now = datetime.now(timezone.utc)
    created_lessons: list[Lesson] = []
    for tid in unique_targets:
        target_offering = lesson_service._get_offering_and_check_teacher(
            db, offering_id=tid, user_id=actor_user_id
        )
        if target_offering.school_id != source_offering.school_id:
            raise AppError(
                403,
                "FORBIDDEN",
                "Cannot copy lessons across different schools.",
            )
        cloned = Lesson(
            school_id=target_offering.school_id,
            subject_offering_id=target_offering.id,
            created_by_user_id=actor_user_id,
            title=source_lesson.title,
            content=source_lesson.content,
            video_url=source_lesson.video_url,
            status=source_lesson.status,
            published_at=now if source_lesson.status == "published" else None,
        )
        db.add(cloned)
        created_lessons.append(cloned)

    db.flush()
    record_audit_event(
        db,
        action="lesson.copied",
        target_type="lesson",
        target_id=source_lesson.id,
        actor_user_id=actor_user_id,
        school_id=source_offering.school_id,
        metadata={
            "source_offering_id": str(source_offering.id),
            "target_offering_ids": [str(tid) for tid in unique_targets],
            "copied_count": len(created_lessons),
        },
    )
    db.commit()
    for c in created_lessons:
        db.refresh(c)
    return created_lessons
