"""Automated Term Report Cards & Class Broadsheets (Slice D)."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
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
from app.models.academic import Enrollment, SubjectOffering, Term
from app.models.assessment import Assessment, AssessmentAttempt
from app.models.assignment import Assignment
from app.models.attendance import AttendanceRecord
from app.models.grade import Grade
from app.models.guardian import GuardianLink
from app.models.membership import SchoolMembership
from app.models.report_card import ReportCardRemark
from app.models.school import School
from app.models.user import User
from app.services.audit import record_audit_event

router = APIRouter(tags=["report-cards"])
require_school_staff = require_school_role({"school_admin", "teacher"})
require_school_admin = require_school_role({"school_admin"})


class ReportCardSubjectRow(BaseModel):
    subject_code: str
    subject_name: str
    assignment_pct: float | None = None
    ca_pct: float | None = None
    exam_pct: float | None = None
    weighted_total: float
    letter_grade: str
    remark: str


class ReportCardResponse(BaseModel):
    school_id: uuid.UUID
    school_name: str
    school_slug: str
    school_motto: str = ""
    brand_color: str = "#059669"
    logo_url: str = ""
    term_id: uuid.UUID
    term_name: str
    academic_year_name: str
    student_user_id: uuid.UUID
    student_full_name: str
    class_group_name: str | None = None
    year_level_name: str | None = None
    weights: dict[str, int]
    subjects: list[ReportCardSubjectRow]
    overall_average: float
    overall_grade: str
    attendance_present: int
    attendance_absent: int
    attendance_late: int
    attendance_excused: int
    attendance_rate: float
    affective_ratings: dict[str, int]
    class_teacher_remark: str | None = None
    principal_remark: str | None = None


class ReportCardRemarkUpsertRequest(BaseModel):
    class_teacher_remark: str | None = Field(default=None, max_length=2000)
    principal_remark: str | None = Field(default=None, max_length=2000)
    affective_ratings: dict[str, int] = Field(default_factory=dict)


class BroadsheetStudentRow(BaseModel):
    student_user_id: uuid.UUID
    student_full_name: str
    subject_scores: dict[str, float]
    overall_average: float
    overall_grade: str
    rank: int
    attendance_rate: float


class BroadsheetResponse(BaseModel):
    term_id: uuid.UUID
    term_name: str
    class_group_id: uuid.UUID
    class_group_name: str
    subject_columns: list[dict[str, str]]
    rows: list[BroadsheetStudentRow]


def _grade_and_remark(score: float) -> tuple[str, str]:
    if score >= 80:
        return "A1", "Excellent"
    if score >= 70:
        return "B2", "Very Good"
    if score >= 65:
        return "B3", "Good"
    if score >= 60:
        return "C4", "Credit"
    if score >= 55:
        return "C5", "Credit"
    if score >= 50:
        return "C6", "Credit"
    if score >= 45:
        return "D7", "Pass"
    if score >= 40:
        return "E8", "Pass"
    return "F9", "Needs Improvement"


def _get_weights(school: School) -> dict[str, int]:
    cfg = school.terminology_config or {}
    try:
        a = int(cfg.get("assignment_weight", 10))
        c = int(cfg.get("ca_weight", 30))
        e = int(cfg.get("exam_weight", 60))
        if a + c + e == 100 and a >= 0 and c >= 0 and e >= 0:
            return {"assignment": a, "ca": c, "exam": e}
    except (ValueError, TypeError):
        pass
    return {"assignment": 10, "ca": 30, "exam": 60}


def _compute_student_report_card(
    db: Session,
    *,
    school: School,
    term: Term,
    student: User,
) -> ReportCardResponse:
    enr = db.scalar(
        select(Enrollment)
        .where(
            Enrollment.school_id == school.id,
            Enrollment.student_user_id == student.id,
            Enrollment.status == "active",
        )
        .order_by(Enrollment.effective_from.desc(), Enrollment.created_at.desc())
        .limit(1)
    )
    cg = enr.class_group if enr else None
    yl = cg.year_level if cg else None

    offerings_stmt = select(SubjectOffering).where(
        SubjectOffering.school_id == school.id,
        SubjectOffering.term_id == term.id,
    )
    if cg is not None:
        offerings_stmt = offerings_stmt.where(SubjectOffering.class_group_id == cg.id)
    offerings = list(db.scalars(offerings_stmt).all())
    offering_ids = [o.id for o in offerings]

    weights = _get_weights(school)

    # Published assignment grades per offering
    grades_by_off: dict[uuid.UUID, list[float]] = {}
    if offering_ids:
        grade_rows = db.execute(
            select(Assignment.subject_offering_id, Grade.score, Grade.max_score)
            .join(Assignment, Grade.assignment_id == Assignment.id)
            .where(
                Grade.school_id == school.id,
                Grade.student_user_id == student.id,
                Grade.is_published.is_(True),
                Assignment.subject_offering_id.in_(offering_ids),
            )
        ).all()
        for off_id, score, max_score in grade_rows:
            if max_score and max_score > 0:
                grades_by_off.setdefault(off_id, []).append((score / max_score) * 100.0)

    # Published assessment attempts per offering (quiz/test = CA, exam = Exam)
    ca_by_off: dict[uuid.UUID, list[float]] = {}
    exam_by_off: dict[uuid.UUID, list[float]] = {}
    if offering_ids:
        att_rows = db.execute(
            select(
                Assessment.subject_offering_id,
                Assessment.assessment_type,
                AssessmentAttempt.total_score,
                AssessmentAttempt.max_score,
            )
            .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
            .where(
                AssessmentAttempt.school_id == school.id,
                AssessmentAttempt.student_user_id == student.id,
                AssessmentAttempt.is_published.is_(True),
                Assessment.subject_offering_id.in_(offering_ids),
            )
        ).all()
        for off_id, atype, total_score, max_score in att_rows:
            if max_score and max_score > 0:
                pct = (total_score / max_score) * 100.0
                if atype == "exam":
                    exam_by_off.setdefault(off_id, []).append(pct)
                else:
                    ca_by_off.setdefault(off_id, []).append(pct)

    subject_rows: list[ReportCardSubjectRow] = []
    for off in offerings:
        if off.subject is None:
            continue
        a_list = grades_by_off.get(off.id, [])
        c_list = ca_by_off.get(off.id, [])
        e_list = exam_by_off.get(off.id, [])

        a_pct = round(sum(a_list) / len(a_list), 1) if a_list else None
        c_pct = round(sum(c_list) / len(c_list), 1) if c_list else None
        e_pct = round(sum(e_list) / len(e_list), 1) if e_list else None

        # Normalize over available components so missing exam/CA doesn't unfairly zero out mid-term
        active_weight = 0
        weighted_sum = 0.0
        if a_pct is not None:
            active_weight += weights["assignment"]
            weighted_sum += a_pct * weights["assignment"]
        if c_pct is not None:
            active_weight += weights["ca"]
            weighted_sum += c_pct * weights["ca"]
        if e_pct is not None:
            active_weight += weights["exam"]
            weighted_sum += e_pct * weights["exam"]

        total = round(weighted_sum / active_weight, 1) if active_weight > 0 else 0.0
        letter, rem = _grade_and_remark(total)
        subject_rows.append(
            ReportCardSubjectRow(
                subject_code=off.subject.code,
                subject_name=off.subject.name,
                assignment_pct=a_pct,
                ca_pct=c_pct,
                exam_pct=e_pct,
                weighted_total=total,
                letter_grade=letter,
                remark=rem,
            )
        )

    subject_rows.sort(key=lambda r: r.subject_name)
    scored_subjects = [r.weighted_total for r in subject_rows if r.weighted_total > 0]
    overall_avg = (
        round(sum(scored_subjects) / len(scored_subjects), 1) if scored_subjects else 0.0
    )
    overall_grade, _ = _grade_and_remark(overall_avg)

    # Attendance summary for term offerings
    att_records = (
        list(
            db.scalars(
                select(AttendanceRecord).where(
                    AttendanceRecord.school_id == school.id,
                    AttendanceRecord.student_user_id == student.id,
                    AttendanceRecord.subject_offering_id.in_(offering_ids),
                )
            ).all()
        )
        if offering_ids
        else []
    )
    present = sum(1 for r in att_records if r.status == "present")
    absent = sum(1 for r in att_records if r.status == "absent")
    late = sum(1 for r in att_records if r.status == "late")
    excused = sum(1 for r in att_records if r.status == "excused")
    att_rate = (
        round(((present + late) / len(att_records)) * 100.0, 1)
        if att_records
        else 100.0
    )

    remark_row = db.scalar(
        select(ReportCardRemark).where(
            ReportCardRemark.school_id == school.id,
            ReportCardRemark.term_id == term.id,
            ReportCardRemark.student_user_id == student.id,
        )
    )
    default_ratings = {
        "Punctuality": 5,
        "Neatness": 5,
        "Conduct": 5,
        "Participation": 4,
        "Teamwork": 5,
    }
    cfg = school.terminology_config or {}
    brand = cfg.get("brand_color", "#059669")
    if not (isinstance(brand, str) and len(brand) == 7 and brand.startswith("#")):
        brand = "#059669"

    return ReportCardResponse(
        school_id=school.id,
        school_name=school.name,
        school_slug=school.slug,
        school_motto=cfg.get("motto") or "",
        brand_color=brand,
        logo_url=cfg.get("logo_url") or "",
        term_id=term.id,
        term_name=term.name,
        academic_year_name=term.academic_year.name if term.academic_year else "",
        student_user_id=student.id,
        student_full_name=student.full_name,
        class_group_name=cg.name if cg else None,
        year_level_name=yl.name if yl else None,
        weights=weights,
        subjects=subject_rows,
        overall_average=overall_avg,
        overall_grade=overall_grade,
        attendance_present=present,
        attendance_absent=absent,
        attendance_late=late,
        attendance_excused=excused,
        attendance_rate=att_rate,
        affective_ratings=(
            remark_row.affective_ratings
            if (remark_row and remark_row.affective_ratings)
            else default_ratings
        ),
        class_teacher_remark=remark_row.class_teacher_remark if remark_row else None,
        principal_remark=remark_row.principal_remark if remark_row else None,
    )


@router.get(
    "/schools/{school_id}/terms/{term_id}/report-cards/{student_id}",
    response_model=ReportCardResponse,
    summary="Generate term report card for a student (School Admin or Teacher)",
)
def get_student_report_card_endpoint(
    term_id: uuid.UUID,
    student_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> ReportCardResponse:
    term = db.scalar(
        select(Term).where(Term.id == term_id, Term.school_id == school_auth.school.id)
    )
    if term is None:
        raise AppError(404, "TERM_NOT_FOUND", "Term not found.")
    student = db.get(User, student_id)
    if student is None:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    return _compute_student_report_card(
        db, school=school_auth.school, term=term, student=student
    )


@router.put(
    "/schools/{school_id}/terms/{term_id}/report-cards/{student_id}/remarks",
    response_model=ReportCardResponse,
    summary="Save affective/psychomotor ratings and teacher/principal remarks (School Admin or Teacher)",
)
def upsert_report_card_remarks_endpoint(
    term_id: uuid.UUID,
    student_id: uuid.UUID,
    payload: ReportCardRemarkUpsertRequest,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> ReportCardResponse:
    term = db.scalar(
        select(Term).where(Term.id == term_id, Term.school_id == school_auth.school.id)
    )
    if term is None:
        raise AppError(404, "TERM_NOT_FOUND", "Term not found.")
    student = db.get(User, student_id)
    if student is None:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    cleaned_ratings = {
        str(k)[:40]: min(max(int(v), 1), 5)
        for k, v in payload.affective_ratings.items()
    }
    row = db.scalar(
        select(ReportCardRemark).where(
            ReportCardRemark.school_id == school_auth.school.id,
            ReportCardRemark.term_id == term.id,
            ReportCardRemark.student_user_id == student.id,
        )
    )
    now = datetime.now(timezone.utc)
    if row is None:
        row = ReportCardRemark(
            school_id=school_auth.school.id,
            term_id=term.id,
            student_user_id=student.id,
            class_teacher_remark=payload.class_teacher_remark,
            principal_remark=payload.principal_remark,
            affective_ratings=cleaned_ratings,
            updated_by_user_id=school_auth.user.id,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
    else:
        row.class_teacher_remark = payload.class_teacher_remark
        row.principal_remark = payload.principal_remark
        if cleaned_ratings:
            row.affective_ratings = cleaned_ratings
        row.updated_by_user_id = school_auth.user.id
        row.updated_at = now

    db.flush()
    record_audit_event(
        db,
        action="report_card.remarks_updated",
        target_type="report_card_remark",
        target_id=row.id,
        actor_user_id=school_auth.user.id,
        school_id=school_auth.school.id,
        metadata={"term_id": str(term.id), "student_user_id": str(student.id)},
    )
    db.commit()
    return _compute_student_report_card(
        db, school=school_auth.school, term=term, student=student
    )


@router.get(
    "/schools/{school_id}/terms/{term_id}/broadsheet",
    response_model=BroadsheetResponse,
    summary="Generate class arm broadsheet with student rankings (School Admin)",
)
def get_class_broadsheet_endpoint(
    term_id: uuid.UUID,
    class_group_id: uuid.UUID = Query(...),
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> BroadsheetResponse:
    term = db.scalar(
        select(Term).where(Term.id == term_id, Term.school_id == school_auth.school.id)
    )
    if term is None:
        raise AppError(404, "TERM_NOT_FOUND", "Term not found.")

    enrollments = list(
        db.scalars(
            select(Enrollment).where(
                Enrollment.school_id == school_auth.school.id,
                Enrollment.class_group_id == class_group_id,
                Enrollment.status == "active",
            )
        ).all()
    )
    cg_name = (
        enrollments[0].class_group.name
        if enrollments and enrollments[0].class_group
        else "Class"
    )

    subject_cols_map: dict[str, str] = {}
    raw_rows: list[dict] = []
    for enr in enrollments:
        if enr.student is None:
            continue
        rc = _compute_student_report_card(
            db, school=school_auth.school, term=term, student=enr.student
        )
        scores_map: dict[str, float] = {}
        for s in rc.subjects:
            subject_cols_map[s.subject_code] = s.subject_name
            scores_map[s.subject_code] = s.weighted_total
        raw_rows.append(
            {
                "student_user_id": rc.student_user_id,
                "student_full_name": rc.student_full_name,
                "subject_scores": scores_map,
                "overall_average": rc.overall_average,
                "overall_grade": rc.overall_grade,
                "attendance_rate": rc.attendance_rate,
            }
        )

    raw_rows.sort(key=lambda r: (-r["overall_average"], r["student_full_name"]))
    ranked_rows = [
        BroadsheetStudentRow(rank=idx + 1, **r) for idx, r in enumerate(raw_rows)
    ]
    subject_columns = [
        {"code": k, "name": v} for k, v in sorted(subject_cols_map.items())
    ]
    return BroadsheetResponse(
        term_id=term.id,
        term_name=term.name,
        class_group_id=class_group_id,
        class_group_name=cg_name,
        subject_columns=subject_columns,
        rows=ranked_rows,
    )


@router.get(
    "/students/me/report-card",
    response_model=ReportCardResponse,
    summary="Get signed-in student's own term report card",
)
def get_my_report_card_endpoint(
    term_id: uuid.UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> ReportCardResponse:
    membership = db.scalar(
        select(SchoolMembership).where(
            SchoolMembership.user_id == auth.user.id,
            SchoolMembership.role == "student",
            SchoolMembership.status == "active",
        )
    )
    if membership is None or membership.school is None:
        raise AppError(403, "FORBIDDEN", "Active student membership required.")

    term_stmt = select(Term).where(Term.school_id == membership.school_id)
    if term_id is not None:
        term_stmt = term_stmt.where(Term.id == term_id)
    else:
        term_stmt = term_stmt.order_by(Term.starts_on.desc())
    term = db.scalar(term_stmt.limit(1))
    if term is None:
        raise AppError(404, "TERM_NOT_FOUND", "No academic term found for this school.")
    return _compute_student_report_card(
        db, school=membership.school, term=term, student=auth.user
    )


@router.get(
    "/parent/children/{student_id}/report-card",
    response_model=ReportCardResponse,
    summary="Get an approved linked child's term report card (Parent)",
)
def get_child_report_card_endpoint(
    student_id: uuid.UUID,
    term_id: uuid.UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> ReportCardResponse:
    link = db.scalar(
        select(GuardianLink).where(
            GuardianLink.parent_user_id == auth.user.id,
            GuardianLink.student_user_id == student_id,
            GuardianLink.status == "approved",
        )
    )
    if link is None or link.school is None or link.student is None:
        raise AppError(403, "FORBIDDEN", "Approved guardian link required.")

    term_stmt = select(Term).where(Term.school_id == link.school_id)
    if term_id is not None:
        term_stmt = term_stmt.where(Term.id == term_id)
    else:
        term_stmt = term_stmt.order_by(Term.starts_on.desc())
    term = db.scalar(term_stmt.limit(1))
    if term is None:
        raise AppError(404, "TERM_NOT_FOUND", "No academic term found.")
    return _compute_student_report_card(
        db, school=link.school, term=term, student=link.student
    )
