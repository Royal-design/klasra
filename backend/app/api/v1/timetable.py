"""Timetable Planner: Bell Schedule, Conflict-Checked Class Grids & Exam Timetables (Slice E)."""

import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    SchoolAuthContext,
    get_current_auth,
    require_school_role,
)
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import ClassGroup, Enrollment, OfferingTeacher, SubjectOffering
from app.models.guardian import GuardianLink
from app.models.membership import SchoolMembership
from app.models.timetable import ExamTimetableEntry, TimetableEntry, TimetablePeriod
from app.services.audit import record_audit_event

router = APIRouter(tags=["timetable"])
require_school_admin = require_school_role({"school_admin"})


class PeriodCreateRequest(BaseModel):
    label: str = Field(min_length=1, max_length=60)
    start_time: str = Field(min_length=4, max_length=10)
    end_time: str = Field(min_length=4, max_length=10)
    display_order: int = Field(default=0, ge=0, le=100)
    is_break: bool = False


class PeriodResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    label: str
    start_time: str
    end_time: str
    display_order: int
    is_break: bool


class TimetableEntryUpsertRequest(BaseModel):
    class_group_id: uuid.UUID
    period_id: uuid.UUID
    day_of_week: int = Field(ge=1, le=6)
    subject_offering_id: uuid.UUID
    room_label: str | None = Field(default=None, max_length=80)


class TimetableEntryResponse(BaseModel):
    id: uuid.UUID
    class_group_id: uuid.UUID
    class_group_name: str
    period_id: uuid.UUID
    period_label: str
    start_time: str
    end_time: str
    day_of_week: int
    subject_offering_id: uuid.UUID
    subject_code: str
    subject_name: str
    teacher_user_id: uuid.UUID | None = None
    teacher_name: str | None = None
    room_label: str | None = None


class ExamTimetableCreateRequest(BaseModel):
    class_group_id: uuid.UUID
    subject_name: str = Field(min_length=2, max_length=150)
    exam_date: date
    start_time: str = Field(min_length=4, max_length=10)
    end_time: str = Field(min_length=4, max_length=10)
    hall_name: str | None = Field(default=None, max_length=100)
    invigilator_name: str | None = Field(default=None, max_length=150)
    notes: str | None = Field(default=None, max_length=500)


class ExamTimetableResponse(BaseModel):
    id: uuid.UUID
    class_group_id: uuid.UUID
    class_group_name: str
    subject_name: str
    exam_date: date
    start_time: str
    end_time: str
    hall_name: str | None = None
    invigilator_name: str | None = None
    notes: str | None = None


class RoleTimetableBundle(BaseModel):
    periods: list[PeriodResponse]
    entries: list[TimetableEntryResponse]
    exam_entries: list[ExamTimetableResponse]


def _to_entry_response(e: TimetableEntry) -> TimetableEntryResponse:
    off = e.subject_offering
    sub = off.subject if off else None
    cg = e.class_group
    yl = cg.year_level if cg else None
    cg_display = f"{yl.name} — {cg.name}" if (cg and yl) else (cg.name if cg else "Class")
    return TimetableEntryResponse(
        id=e.id,
        class_group_id=e.class_group_id,
        class_group_name=cg_display,
        period_id=e.period_id,
        period_label=e.period.label if e.period else "",
        start_time=e.period.start_time if e.period else "",
        end_time=e.period.end_time if e.period else "",
        day_of_week=e.day_of_week,
        subject_offering_id=e.subject_offering_id,
        subject_code=sub.code if sub else "",
        subject_name=sub.name if sub else "Subject",
        teacher_user_id=e.teacher_user_id,
        teacher_name=e.teacher.full_name if e.teacher else None,
        room_label=e.room_label,
    )


def _to_exam_response(e: ExamTimetableEntry) -> ExamTimetableResponse:
    cg = e.class_group
    yl = cg.year_level if cg else None
    cg_display = f"{yl.name} — {cg.name}" if (cg and yl) else (cg.name if cg else "Class")
    return ExamTimetableResponse(
        id=e.id,
        class_group_id=e.class_group_id,
        class_group_name=cg_display,
        subject_name=e.subject_name,
        exam_date=e.exam_date,
        start_time=e.start_time,
        end_time=e.end_time,
        hall_name=e.hall_name,
        invigilator_name=e.invigilator_name,
        notes=e.notes,
    )


@router.get(
    "/schools/{school_id}/timetable/periods",
    response_model=list[PeriodResponse],
    summary="List school bell schedule periods (School Admin)",
)
def list_periods_endpoint(
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> list[PeriodResponse]:
    rows = list(
        db.scalars(
            select(TimetablePeriod)
            .where(TimetablePeriod.school_id == school_auth.school.id)
            .order_by(TimetablePeriod.display_order.asc(), TimetablePeriod.start_time.asc())
        ).all()
    )
    return [PeriodResponse.model_validate(r) for r in rows]


@router.post(
    "/schools/{school_id}/timetable/periods",
    response_model=PeriodResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a bell schedule period or break (School Admin)",
)
def create_period_endpoint(
    payload: PeriodCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> PeriodResponse:
    p = TimetablePeriod(
        school_id=school_auth.school.id,
        label=payload.label.strip(),
        start_time=payload.start_time.strip(),
        end_time=payload.end_time.strip(),
        display_order=payload.display_order,
        is_break=payload.is_break,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return PeriodResponse.model_validate(p)


@router.post(
    "/schools/{school_id}/timetable/periods/preset",
    response_model=list[PeriodResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Create a standard 7-period + Break + Lunch school bell schedule (School Admin)",
)
def create_preset_periods_endpoint(
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> list[PeriodResponse]:
    existing = db.scalar(
        select(TimetablePeriod.id)
        .where(TimetablePeriod.school_id == school_auth.school.id)
        .limit(1)
    )
    if existing is not None:
        raise AppError(409, "PERIODS_EXIST", "Periods already exist for this school.")

    preset = [
        ("Period 1", "08:00", "08:45", 1, False),
        ("Period 2", "08:45", "09:30", 2, False),
        ("Period 3", "09:30", "10:15", 3, False),
        ("Short Break", "10:15", "10:35", 4, True),
        ("Period 4", "10:35", "11:20", 5, False),
        ("Period 5", "11:20", "12:05", 6, False),
        ("Lunch Break", "12:05", "12:45", 7, True),
        ("Period 6", "12:45", "13:30", 8, False),
        ("Period 7", "13:30", "14:15", 9, False),
    ]
    created: list[TimetablePeriod] = []
    for label, st, et, order, is_brk in preset:
        p = TimetablePeriod(
            school_id=school_auth.school.id,
            label=label,
            start_time=st,
            end_time=et,
            display_order=order,
            is_break=is_brk,
        )
        db.add(p)
        created.append(p)
    db.commit()
    for p in created:
        db.refresh(p)
    return [PeriodResponse.model_validate(p) for p in created]


@router.delete(
    "/schools/{school_id}/timetable/periods/{period_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a bell schedule period (School Admin)",
)
def delete_period_endpoint(
    period_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> Response:
    p = db.scalar(
        select(TimetablePeriod).where(
            TimetablePeriod.id == period_id,
            TimetablePeriod.school_id == school_auth.school.id,
        )
    )
    if p is None:
        raise AppError(404, "PERIOD_NOT_FOUND", "Period not found.")
    db.delete(p)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/schools/{school_id}/timetable/entries",
    response_model=list[TimetableEntryResponse],
    summary="List class timetable entries (School Admin)",
)
def list_timetable_entries_endpoint(
    class_group_id: uuid.UUID | None = Query(default=None),
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> list[TimetableEntryResponse]:
    stmt = select(TimetableEntry).where(
        TimetableEntry.school_id == school_auth.school.id
    )
    if class_group_id is not None:
        stmt = stmt.where(TimetableEntry.class_group_id == class_group_id)
    rows = list(db.scalars(stmt).all())
    return [_to_entry_response(r) for r in rows]


@router.put(
    "/schools/{school_id}/timetable/entries",
    response_model=TimetableEntryResponse,
    summary="Assign a subject offering to a timetable slot with teacher & room conflict detection",
)
def upsert_timetable_entry_endpoint(
    payload: TimetableEntryUpsertRequest,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> TimetableEntryResponse:
    period = db.scalar(
        select(TimetablePeriod).where(
            TimetablePeriod.id == payload.period_id,
            TimetablePeriod.school_id == school_auth.school.id,
        )
    )
    if period is None:
        raise AppError(404, "PERIOD_NOT_FOUND", "Period not found.")
    if period.is_break:
        raise AppError(422, "BREAK_SLOT", "Cannot schedule a class during a break period.")

    offering = db.scalar(
        select(SubjectOffering).where(
            SubjectOffering.id == payload.subject_offering_id,
            SubjectOffering.school_id == school_auth.school.id,
        )
    )
    if offering is None:
        raise AppError(404, "OFFERING_NOT_FOUND", "Subject offering not found.")

    # Resolve primary assigned teacher for conflict checking
    ot = db.scalar(
        select(OfferingTeacher)
        .where(
            OfferingTeacher.school_id == school_auth.school.id,
            OfferingTeacher.subject_offering_id == offering.id,
        )
        .limit(1)
    )
    teacher_id = ot.teacher_user_id if ot else None
    room_clean = payload.room_label.strip() if payload.room_label else None

    # 1. Server-enforced Teacher double-booking conflict check
    if teacher_id is not None:
        teacher_conflict = db.scalar(
            select(TimetableEntry).where(
                TimetableEntry.school_id == school_auth.school.id,
                TimetableEntry.period_id == period.id,
                TimetableEntry.day_of_week == payload.day_of_week,
                TimetableEntry.teacher_user_id == teacher_id,
                TimetableEntry.class_group_id != payload.class_group_id,
            )
        )
        if teacher_conflict is not None:
            conflict_cg = (
                teacher_conflict.class_group.name
                if teacher_conflict.class_group
                else "another class"
            )
            t_name = (
                teacher_conflict.teacher.full_name
                if teacher_conflict.teacher
                else "This teacher"
            )
            raise AppError(
                status_code=409,
                code="TEACHER_TIME_CONFLICT",
                message=f"Schedule conflict: {t_name} is already teaching {conflict_cg} during {period.label}.",
            )

    # 2. Server-enforced Room double-booking conflict check
    if room_clean:
        room_conflict = db.scalar(
            select(TimetableEntry).where(
                TimetableEntry.school_id == school_auth.school.id,
                TimetableEntry.period_id == period.id,
                TimetableEntry.day_of_week == payload.day_of_week,
                TimetableEntry.room_label.ilike(room_clean),
                TimetableEntry.class_group_id != payload.class_group_id,
            )
        )
        if room_conflict is not None:
            conflict_cg = (
                room_conflict.class_group.name
                if room_conflict.class_group
                else "another class"
            )
            raise AppError(
                status_code=409,
                code="ROOM_TIME_CONFLICT",
                message=f"Room conflict: '{room_clean}' is already booked by {conflict_cg} during {period.label}.",
            )

    existing = db.scalar(
        select(TimetableEntry).where(
            TimetableEntry.school_id == school_auth.school.id,
            TimetableEntry.class_group_id == payload.class_group_id,
            TimetableEntry.period_id == period.id,
            TimetableEntry.day_of_week == payload.day_of_week,
        )
    )
    if existing is None:
        entry = TimetableEntry(
            school_id=school_auth.school.id,
            class_group_id=payload.class_group_id,
            period_id=period.id,
            day_of_week=payload.day_of_week,
            subject_offering_id=offering.id,
            teacher_user_id=teacher_id,
            room_label=room_clean,
        )
        db.add(entry)
    else:
        existing.subject_offering_id = offering.id
        existing.teacher_user_id = teacher_id
        existing.room_label = room_clean
        entry = existing

    db.flush()
    record_audit_event(
        db,
        action="timetable.slot_updated",
        target_type="timetable_entry",
        target_id=entry.id,
        actor_user_id=school_auth.user.id,
        school_id=school_auth.school.id,
        metadata={
            "class_group_id": str(payload.class_group_id),
            "day_of_week": payload.day_of_week,
            "period": period.label,
        },
    )
    db.commit()
    db.refresh(entry)
    return _to_entry_response(entry)


@router.delete(
    "/schools/{school_id}/timetable/entries/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Clear a timetable slot (School Admin)",
)
def delete_timetable_entry_endpoint(
    entry_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> Response:
    entry = db.scalar(
        select(TimetableEntry).where(
            TimetableEntry.id == entry_id,
            TimetableEntry.school_id == school_auth.school.id,
        )
    )
    if entry is None:
        raise AppError(404, "ENTRY_NOT_FOUND", "Timetable entry not found.")
    db.delete(entry)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/schools/{school_id}/exam-timetable",
    response_model=list[ExamTimetableResponse],
    summary="List exam timetable entries (School Admin)",
)
def list_exam_timetable_endpoint(
    class_group_id: uuid.UUID | None = Query(default=None),
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> list[ExamTimetableResponse]:
    stmt = select(ExamTimetableEntry).where(
        ExamTimetableEntry.school_id == school_auth.school.id
    )
    if class_group_id is not None:
        stmt = stmt.where(ExamTimetableEntry.class_group_id == class_group_id)
    rows = list(
        db.scalars(
            stmt.order_by(ExamTimetableEntry.exam_date.asc(), ExamTimetableEntry.start_time.asc())
        ).all()
    )
    return [_to_exam_response(r) for r in rows]


@router.post(
    "/schools/{school_id}/exam-timetable",
    response_model=ExamTimetableResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an exam timetable entry (School Admin)",
)
def create_exam_timetable_endpoint(
    payload: ExamTimetableCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> ExamTimetableResponse:
    cg = db.scalar(
        select(ClassGroup).where(
            ClassGroup.id == payload.class_group_id,
            ClassGroup.school_id == school_auth.school.id,
        )
    )
    if cg is None:
        raise AppError(404, "CLASS_GROUP_NOT_FOUND", "Class group not found.")
    e = ExamTimetableEntry(
        school_id=school_auth.school.id,
        class_group_id=cg.id,
        subject_name=payload.subject_name.strip(),
        exam_date=payload.exam_date,
        start_time=payload.start_time.strip(),
        end_time=payload.end_time.strip(),
        hall_name=payload.hall_name.strip() if payload.hall_name else None,
        invigilator_name=payload.invigilator_name.strip() if payload.invigilator_name else None,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(e)
    db.commit()
    db.refresh(e)
    return _to_exam_response(e)


@router.delete(
    "/schools/{school_id}/exam-timetable/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an exam timetable entry (School Admin)",
)
def delete_exam_timetable_endpoint(
    entry_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> Response:
    e = db.scalar(
        select(ExamTimetableEntry).where(
            ExamTimetableEntry.id == entry_id,
            ExamTimetableEntry.school_id == school_auth.school.id,
        )
    )
    if e is None:
        raise AppError(404, "ENTRY_NOT_FOUND", "Exam timetable entry not found.")
    db.delete(e)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/me/timetable",
    response_model=RoleTimetableBundle,
    summary="Get signed-in Teacher or Student's weekly class & exam timetable",
)
def get_my_timetable_endpoint(
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> RoleTimetableBundle:
    m = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.user_id == auth.user.id,
            SchoolMembership.status == "active",
            SchoolMembership.role.in_(("teacher", "student")),
        )
    )
    if m is None:
        return RoleTimetableBundle(periods=[], entries=[], exam_entries=[])

    periods = list(
        db.scalars(
            select(TimetablePeriod)
            .where(TimetablePeriod.school_id == m.school_id)
            .order_by(TimetablePeriod.display_order.asc(), TimetablePeriod.start_time.asc())
        ).all()
    )

    if m.role == "teacher":
        entries = list(
            db.scalars(
                select(TimetableEntry).where(
                    TimetableEntry.school_id == m.school_id,
                    TimetableEntry.teacher_user_id == auth.user.id,
                )
            ).all()
        )
        exams = list(
            db.scalars(
                select(ExamTimetableEntry)
                .where(ExamTimetableEntry.school_id == m.school_id)
                .order_by(ExamTimetableEntry.exam_date.asc(), ExamTimetableEntry.start_time.asc())
            ).all()
        )
    else:
        enr = db.scalar(
            select(Enrollment)
            .where(
                Enrollment.school_id == m.school_id,
                Enrollment.student_user_id == auth.user.id,
                Enrollment.status == "active",
            )
            .order_by(Enrollment.effective_from.desc(), Enrollment.created_at.desc())
            .limit(1)
        )
        if enr is None:
            entries, exams = [], []
        else:
            entries = list(
                db.scalars(
                    select(TimetableEntry).where(
                        TimetableEntry.school_id == m.school_id,
                        TimetableEntry.class_group_id == enr.class_group_id,
                    )
                ).all()
            )
            exams = list(
                db.scalars(
                    select(ExamTimetableEntry)
                    .where(
                        ExamTimetableEntry.school_id == m.school_id,
                        ExamTimetableEntry.class_group_id == enr.class_group_id,
                    )
                    .order_by(ExamTimetableEntry.exam_date.asc(), ExamTimetableEntry.start_time.asc())
                ).all()
            )

    return RoleTimetableBundle(
        periods=[PeriodResponse.model_validate(p) for p in periods],
        entries=[_to_entry_response(e) for e in entries],
        exam_entries=[_to_exam_response(e) for e in exams],
    )


@router.get(
    "/parent/children/{student_id}/timetable",
    response_model=RoleTimetableBundle,
    summary="Get an approved linked child's weekly class & exam timetable (Parent)",
)
def get_child_timetable_endpoint(
    student_id: uuid.UUID,
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> RoleTimetableBundle:
    link = db.scalar(
        select(GuardianLink).where(
            GuardianLink.parent_user_id == auth.user.id,
            GuardianLink.student_user_id == student_id,
            GuardianLink.status == "approved",
        )
    )
    if link is None:
        raise AppError(403, "FORBIDDEN", "Approved guardian link required.")

    periods = list(
        db.scalars(
            select(TimetablePeriod)
            .where(TimetablePeriod.school_id == link.school_id)
            .order_by(TimetablePeriod.display_order.asc(), TimetablePeriod.start_time.asc())
        ).all()
    )
    enr = db.scalar(
        select(Enrollment)
        .where(
            Enrollment.school_id == link.school_id,
            Enrollment.student_user_id == student_id,
            Enrollment.status == "active",
        )
        .order_by(Enrollment.effective_from.desc(), Enrollment.created_at.desc())
        .limit(1)
    )
    if enr is None:
        return RoleTimetableBundle(
            periods=[PeriodResponse.model_validate(p) for p in periods],
            entries=[],
            exam_entries=[],
        )

    entries = list(
        db.scalars(
            select(TimetableEntry).where(
                TimetableEntry.school_id == link.school_id,
                TimetableEntry.class_group_id == enr.class_group_id,
            )
        ).all()
    )
    exams = list(
        db.scalars(
            select(ExamTimetableEntry)
            .where(
                ExamTimetableEntry.school_id == link.school_id,
                ExamTimetableEntry.class_group_id == enr.class_group_id,
            )
            .order_by(ExamTimetableEntry.exam_date.asc(), ExamTimetableEntry.start_time.asc())
        ).all()
    )
    return RoleTimetableBundle(
        periods=[PeriodResponse.model_validate(p) for p in periods],
        entries=[_to_entry_response(e) for e in entries],
        exam_entries=[_to_exam_response(e) for e in exams],
    )
