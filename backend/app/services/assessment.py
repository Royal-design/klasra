import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.assessment import (
    Assessment,
    AssessmentAnswer,
    AssessmentAttempt,
    AssessmentQuestion,
)
from app.models.lesson import StoredFile
from app.repositories import academic_repo, assessment_repo, grade_repo, lesson_repo, membership_repo
from app.repositories.pagination import count_and_paginate_scalars
from app.schemas.assessment import (
    AssessmentAnalyticsResponse,
    AssessmentCreateRequest,
    AssessmentQuestionCreateRequest,
    AssessmentUpdateRequest,
    AutosaveAttemptRequest,
    GradeAttemptRequest,
    QuestionItemStat,
    SubmitAttemptRequest,
)
from app.services.audit import record_audit_event
from app.services.file_storage import StorageBackend, save_uploaded_file
from app.services.lesson import (
    _check_offering_read_access,
    _get_offering_and_check_teacher,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def create_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    payload: AssessmentCreateRequest,
    actor_user_id: uuid.UUID,
) -> Assessment:
    offering = _get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    now = _utcnow()
    assessment = Assessment(
        school_id=offering.school_id,
        subject_offering_id=offering.id,
        created_by_user_id=actor_user_id,
        title=payload.title,
        instructions=payload.instructions,
        assessment_type=payload.assessment_type,
        status=payload.status,
        available_from=_as_utc(payload.available_from),
        available_until=_as_utc(payload.available_until),
        time_limit_minutes=payload.time_limit_minutes,
        max_attempts=payload.max_attempts,
        shuffle_questions=payload.shuffle_questions,
        shuffle_options=payload.shuffle_options,
        show_results_immediately=payload.show_results_immediately,
        enable_proctoring=payload.enable_proctoring,
        max_tab_switches=payload.max_tab_switches,
        allow_calculator=payload.allow_calculator,
        total_points=0.0,
        published_at=now if payload.status == "published" else None,
    )
    db.add(assessment)
    db.flush()

    record_audit_event(
        db,
        action="assessment.created",
        target_type="assessment",
        target_id=assessment.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={
            "subject_offering_id": str(offering.id),
            "assessment_type": assessment.assessment_type,
            "status": assessment.status,
        },
    )
    db.commit()
    db.refresh(assessment)
    return assessment


def list_assessments(
    db: Session,
    *,
    offering_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    assessment_type: str | None = None,
    status: str | None = None,
    q: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[Assessment], int, bool]:
    offering, is_teacher = _check_offering_read_access(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    items, total = assessment_repo.list_assessments_for_offering(
        db,
        school_id=offering.school_id,
        offering_id=offering.id,
        published_only=not is_teacher,
        assessment_type=assessment_type.strip().lower() if assessment_type else None,
        status=status.strip().lower() if (is_teacher and status) else None,
        q=q,
        offset=offset,
        limit=limit,
    )
    return items, total, is_teacher


def update_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    payload: AssessmentUpdateRequest,
    actor_user_id: uuid.UUID,
) -> Assessment:
    offering = _get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    assessment = assessment_repo.get_assessment_for_offering(
        db,
        school_id=offering.school_id,
        offering_id=offering.id,
        assessment_id=assessment_id,
    )
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")

    if payload.title is not None:
        assessment.title = payload.title
    if "instructions" in payload.model_fields_set:
        assessment.instructions = payload.instructions
    if payload.assessment_type is not None:
        assessment.assessment_type = payload.assessment_type
    if "available_from" in payload.model_fields_set:
        assessment.available_from = _as_utc(payload.available_from)
    if "available_until" in payload.model_fields_set:
        assessment.available_until = _as_utc(payload.available_until)
    if "time_limit_minutes" in payload.model_fields_set:
        assessment.time_limit_minutes = payload.time_limit_minutes
    if payload.max_attempts is not None:
        assessment.max_attempts = payload.max_attempts
    if payload.shuffle_questions is not None:
        assessment.shuffle_questions = payload.shuffle_questions
    if payload.shuffle_options is not None:
        assessment.shuffle_options = payload.shuffle_options
    if payload.show_results_immediately is not None:
        assessment.show_results_immediately = payload.show_results_immediately
    if payload.enable_proctoring is not None:
        assessment.enable_proctoring = payload.enable_proctoring
    if "max_tab_switches" in payload.model_fields_set:
        assessment.max_tab_switches = payload.max_tab_switches
    if payload.allow_calculator is not None:
        assessment.allow_calculator = payload.allow_calculator
    if payload.status is not None:
        assessment.status = payload.status
        if payload.status == "published" and assessment.published_at is None:
            assessment.published_at = _utcnow()

    record_audit_event(
        db,
        action="assessment.updated",
        target_type="assessment",
        target_id=assessment.id,
        actor_user_id=actor_user_id,
        school_id=offering.school_id,
        metadata={"status": assessment.status, "assessment_type": assessment.assessment_type},
    )
    db.commit()
    db.refresh(assessment)
    return assessment


def add_question_to_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    payload: AssessmentQuestionCreateRequest,
    actor_user_id: uuid.UUID,
) -> AssessmentQuestion:
    offering = _get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    assessment = assessment_repo.get_assessment_for_offering(
        db,
        school_id=offering.school_id,
        offering_id=offering.id,
        assessment_id=assessment_id,
    )
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")

    question = AssessmentQuestion(
        school_id=offering.school_id,
        assessment_id=assessment.id,
        question_type=payload.question_type,
        prompt=payload.prompt.strip(),
        options=[opt.model_dump() for opt in payload.options] if payload.options else None,
        correct_answers=payload.correct_answers,
        points=payload.points,
        display_order=payload.display_order,
    )
    db.add(question)
    db.flush()

    assessment.total_points = assessment_repo.recalculate_total_points(
        db, school_id=offering.school_id, assessment_id=assessment.id
    )
    db.commit()
    db.refresh(question)
    return question


def delete_question_from_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    question_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> None:
    offering = _get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    assessment = assessment_repo.get_assessment_for_offering(
        db,
        school_id=offering.school_id,
        offering_id=offering.id,
        assessment_id=assessment_id,
    )
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")

    question = assessment_repo.get_question_for_assessment(
        db,
        school_id=offering.school_id,
        assessment_id=assessment.id,
        question_id=question_id,
    )
    if question is None:
        raise AppError(404, "QUESTION_NOT_FOUND", "Question not found.")

    db.delete(question)
    db.flush()
    assessment.total_points = assessment_repo.recalculate_total_points(
        db, school_id=offering.school_id, assessment_id=assessment.id
    )
    db.commit()


def verify_teacher_can_manage_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> Assessment:
    offering = _get_offering_and_check_teacher(
        db, offering_id=offering_id, user_id=actor_user_id
    )
    assessment = assessment_repo.get_assessment_for_offering(
        db,
        school_id=offering.school_id,
        offering_id=offering.id,
        assessment_id=assessment_id,
    )
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")
    return assessment


def bulk_add_questions_to_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    questions: list[AssessmentQuestionCreateRequest],
    actor_user_id: uuid.UUID,
) -> list[AssessmentQuestion]:
    assessment = verify_teacher_can_manage_assessment(
        db,
        offering_id=offering_id,
        assessment_id=assessment_id,
        actor_user_id=actor_user_id,
    )
    existing_count = len(assessment.questions or [])
    created: list[AssessmentQuestion] = []
    for idx, q in enumerate(questions):
        row = AssessmentQuestion(
            school_id=assessment.school_id,
            assessment_id=assessment.id,
            question_type=q.question_type,
            prompt=q.prompt.strip(),
            options=[opt.model_dump() for opt in q.options] if q.options else None,
            correct_answers=q.correct_answers,
            points=q.points,
            display_order=q.display_order if q.display_order > 0 else (existing_count + idx + 1),
        )
        db.add(row)
        created.append(row)

    db.flush()
    assessment.total_points = assessment_repo.recalculate_total_points(
        db, school_id=assessment.school_id, assessment_id=assessment.id
    )
    record_audit_event(
        db,
        action="assessment.questions_bulk_imported",
        target_type="assessment",
        target_id=assessment.id,
        actor_user_id=actor_user_id,
        school_id=assessment.school_id,
        metadata={"imported_count": len(created), "total_points": assessment.total_points},
    )
    db.commit()
    for row in created:
        db.refresh(row)
    return created


def attach_file_to_assessment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    raw_filename: str,
    content: bytes,
    storage_backend: StorageBackend,
    max_bytes: int,
) -> StoredFile:
    assessment = verify_teacher_can_manage_assessment(
        db,
        offering_id=offering_id,
        assessment_id=assessment_id,
        actor_user_id=actor_user_id,
    )
    saved = save_uploaded_file(
        storage_backend=storage_backend,
        raw_filename=raw_filename,
        content=content,
        max_bytes=max_bytes,
    )
    stored = StoredFile(
        school_id=assessment.school_id,
        uploaded_by_user_id=actor_user_id,
        assessment_id=assessment.id,
        original_filename=saved.original_filename,
        storage_key=saved.storage_key,
        content_type=saved.content_type,
        size_bytes=saved.size_bytes,
        sha256_checksum=saved.sha256_checksum,
    )
    db.add(stored)
    db.flush()

    record_audit_event(
        db,
        action="assessment_attachment.uploaded",
        target_type="stored_file",
        target_id=stored.id,
        actor_user_id=actor_user_id,
        school_id=assessment.school_id,
        metadata={
            "assessment_id": str(assessment.id),
            "size_bytes": stored.size_bytes,
            "original_filename": stored.original_filename,
        },
    )
    db.commit()
    db.refresh(stored)
    return stored


def delete_assessment_attachment(
    db: Session,
    *,
    offering_id: uuid.UUID,
    assessment_id: uuid.UUID,
    file_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> None:
    assessment = verify_teacher_can_manage_assessment(
        db,
        offering_id=offering_id,
        assessment_id=assessment_id,
        actor_user_id=actor_user_id,
    )
    stored = lesson_repo.get_stored_file_by_id(db, file_id=file_id)
    if (
        stored is None
        or stored.assessment_id != assessment.id
        or stored.school_id != assessment.school_id
    ):
        raise AppError(404, "FILE_NOT_FOUND", "Attachment not found.")

    record_audit_event(
        db,
        action="assessment_attachment.deleted",
        target_type="stored_file",
        target_id=stored.id,
        actor_user_id=actor_user_id,
        school_id=assessment.school_id,
        metadata={"assessment_id": str(assessment.id), "original_filename": stored.original_filename},
    )
    db.delete(stored)
    db.commit()


def start_attempt(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> AssessmentAttempt:
    assessment = assessment_repo.get_assessment_by_id(db, assessment_id=assessment_id)
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")

    _offering, is_teacher = _check_offering_read_access(
        db, offering_id=assessment.subject_offering_id, user_id=actor_user_id
    )
    if is_teacher:
        raise AppError(403, "FORBIDDEN", "Only enrolled students can start an assessment attempt.")
    if assessment.status != "published":
        raise AppError(409, "ASSESSMENT_NOT_OPEN", "This assessment is not currently open.")

    now = _utcnow()
    avail_from = _as_utc(assessment.available_from)
    avail_until = _as_utc(assessment.available_until)
    if avail_from is not None and now < avail_from:
        raise AppError(409, "ASSESSMENT_NOT_OPEN_YET", "This assessment has not opened yet.")
    if avail_until is not None and now > avail_until:
        raise AppError(409, "ASSESSMENT_CLOSED", "The window for this assessment has closed.")

    existing = assessment_repo.get_in_progress_attempt(
        db,
        school_id=assessment.school_id,
        assessment_id=assessment.id,
        student_user_id=actor_user_id,
    )
    if existing is not None:
        return existing

    attempt_count = assessment_repo.count_student_attempts(
        db,
        school_id=assessment.school_id,
        assessment_id=assessment.id,
        student_user_id=actor_user_id,
    )
    if attempt_count >= assessment.max_attempts:
        raise AppError(
            409,
            "MAX_ATTEMPTS_REACHED",
            "You have reached the maximum number of attempts for this assessment.",
        )

    deadline: datetime | None = avail_until
    if assessment.time_limit_minutes is not None:
        timed_deadline = now + timedelta(minutes=assessment.time_limit_minutes)
        deadline = min(timed_deadline, avail_until) if avail_until is not None else timed_deadline

    attempt = AssessmentAttempt(
        school_id=assessment.school_id,
        assessment_id=assessment.id,
        student_user_id=actor_user_id,
        attempt_number=attempt_count + 1,
        status="in_progress",
        started_at=now,
        deadline_at=deadline,
        max_score=assessment.total_points,
        is_published=False,
    )
    db.add(attempt)
    db.flush()
    record_audit_event(
        db,
        action="assessment_attempt.started",
        target_type="assessment_attempt",
        target_id=attempt.id,
        actor_user_id=actor_user_id,
        school_id=assessment.school_id,
        metadata={
            "assessment_id": str(assessment.id),
            "attempt_number": attempt.attempt_number,
        },
    )
    db.commit()
    db.refresh(attempt)
    return attempt


def submit_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    payload: SubmitAttemptRequest,
    actor_user_id: uuid.UUID,
) -> AssessmentAttempt:
    attempt = assessment_repo.get_attempt_by_id(db, attempt_id=attempt_id)
    if attempt is None:
        raise AppError(404, "ATTEMPT_NOT_FOUND", "Assessment attempt not found.")
    if payload.tab_switch_count is not None:
        attempt.tab_switch_count = max(attempt.tab_switch_count, payload.tab_switch_count)
    if attempt.student_user_id != actor_user_id:
        raise AppError(403, "FORBIDDEN", "You can only submit your own assessment attempt.")
    if attempt.status != "in_progress":
        raise AppError(409, "ATTEMPT_ALREADY_SUBMITTED", "This attempt has already been submitted.")

    now = _utcnow()
    deadline = _as_utc(attempt.deadline_at)
    # Allow a 30-second network grace window past the timer deadline
    if deadline is not None and now > deadline + timedelta(seconds=30):
        raise AppError(409, "ATTEMPT_EXPIRED", "The time limit for this attempt has expired.")

    assessment = attempt.assessment
    question_map = {q.id: q for q in (assessment.questions or [])}
    has_manual_questions = any(q.question_type == "short_answer" for q in question_map.values())

    auto_score = 0.0
    for item in payload.answers:
        question = question_map.get(item.question_id)
        if question is None:
            continue

        selected_norm: list[str] | None = None
        is_correct: bool | None = None
        points_awarded = 0.0

        if question.question_type in {"single_choice", "true_false", "multi_select"}:
            selected_norm = sorted(
                {opt.strip().upper() for opt in (item.selected_options or []) if opt.strip()}
            )
            expected = sorted(question.correct_answers or [])
            is_correct = selected_norm == expected
            if is_correct:
                points_awarded = float(question.points)
                auto_score += points_awarded

        ans = assessment_repo.get_answer_for_attempt_question(
            db, attempt_id=attempt.id, question_id=question.id
        )
        if ans is None:
            ans = AssessmentAnswer(
                school_id=attempt.school_id,
                attempt_id=attempt.id,
                question_id=question.id,
            )
            db.add(ans)
        ans.selected_options = selected_norm
        ans.text_answer = item.text_answer.strip() if item.text_answer else None
        ans.is_correct = is_correct
        ans.points_awarded = points_awarded

    attempt.submitted_at = now
    attempt.auto_score = auto_score
    attempt.manual_score = 0.0
    attempt.total_score = auto_score
    attempt.max_score = float(assessment.total_points)

    if not has_manual_questions:
        attempt.status = "graded"
        if assessment.show_results_immediately:
            attempt.is_published = True
            attempt.published_at = now
    else:
        attempt.status = "submitted"

    record_audit_event(
        db,
        action="assessment_attempt.submitted",
        target_type="assessment_attempt",
        target_id=attempt.id,
        actor_user_id=actor_user_id,
        school_id=attempt.school_id,
        metadata={
            "assessment_id": str(assessment.id),
            "auto_score": attempt.auto_score,
            "is_published": attempt.is_published,
        },
    )
    db.commit()
    db.refresh(attempt)
    return attempt


def list_attempts_for_assessment(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    student_user_id: uuid.UUID | None = None,
    status: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[AssessmentAttempt], int, bool]:
    assessment = assessment_repo.get_assessment_by_id(db, assessment_id=assessment_id)
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")

    _offering, is_teacher = _check_offering_read_access(
        db, offering_id=assessment.subject_offering_id, user_id=actor_user_id
    )
    effective_student = student_user_id if is_teacher else actor_user_id
    items, total = assessment_repo.list_attempts_for_assessment(
        db,
        school_id=assessment.school_id,
        assessment_id=assessment.id,
        student_user_id=effective_student,
        status=status.strip().lower() if status else None,
        offset=offset,
        limit=limit,
    )
    return items, total, is_teacher


def grade_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    payload: GradeAttemptRequest,
    actor_user_id: uuid.UUID,
) -> AssessmentAttempt:
    attempt = assessment_repo.get_attempt_by_id(db, attempt_id=attempt_id)
    if attempt is None:
        raise AppError(404, "ATTEMPT_NOT_FOUND", "Assessment attempt not found.")

    _get_offering_and_check_teacher(
        db, offering_id=attempt.assessment.subject_offering_id, user_id=actor_user_id
    )
    if attempt.status == "in_progress":
        raise AppError(409, "ATTEMPT_IN_PROGRESS", "Cannot grade an attempt that has not been submitted.")

    question_map = {q.id: q for q in (attempt.assessment.questions or [])}
    for grade_item in payload.answer_grades:
        question = question_map.get(grade_item.question_id)
        if question is None:
            raise AppError(422, "INVALID_QUESTION", "Question does not belong to this assessment.")
        if grade_item.points_awarded > float(question.points):
            raise AppError(
                422,
                "SCORE_EXCEEDS_MAX",
                f"Awarded points cannot exceed question maximum ({question.points}).",
            )
        ans = assessment_repo.get_answer_for_attempt_question(
            db, attempt_id=attempt.id, question_id=question.id
        )
        if ans is None:
            ans = AssessmentAnswer(
                school_id=attempt.school_id,
                attempt_id=attempt.id,
                question_id=question.id,
            )
            db.add(ans)
        ans.points_awarded = grade_item.points_awarded
        ans.feedback = grade_item.feedback.strip() if grade_item.feedback else None

    db.flush()
    db.refresh(attempt)

    auto_total = 0.0
    manual_total = 0.0
    for ans in attempt.answers:
        q = question_map.get(ans.question_id)
        if q and q.question_type == "short_answer":
            manual_total += float(ans.points_awarded)
        else:
            auto_total += float(ans.points_awarded)

    attempt.auto_score = auto_total
    attempt.manual_score = manual_total
    attempt.total_score = auto_total + manual_total
    attempt.teacher_feedback = (
        payload.teacher_feedback.strip() if payload.teacher_feedback else None
    )
    attempt.status = "graded"
    attempt.graded_by_user_id = actor_user_id
    attempt.is_published = payload.is_published
    if payload.is_published and attempt.published_at is None:
        attempt.published_at = _utcnow()

    record_audit_event(
        db,
        action="assessment_attempt.graded",
        target_type="assessment_attempt",
        target_id=attempt.id,
        actor_user_id=actor_user_id,
        school_id=attempt.school_id,
        metadata={
            "assessment_id": str(attempt.assessment_id),
            "student_user_id": str(attempt.student_user_id),
            "total_score": attempt.total_score,
            "is_published": attempt.is_published,
        },
    )
    db.commit()
    db.refresh(attempt)
    return attempt


def list_my_published_assessment_results(
    db: Session,
    *,
    student_user_id: uuid.UUID,
    assessment_type: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[AssessmentAttempt], int]:
    return assessment_repo.list_published_attempts_for_student(
        db,
        student_user_id=student_user_id,
        assessment_type=assessment_type.strip().lower() if assessment_type else None,
        offset=offset,
        limit=limit,
    )


def list_child_published_assessment_results(
    db: Session,
    *,
    parent_user_id: uuid.UUID,
    student_user_id: uuid.UUID,
    assessment_type: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[AssessmentAttempt], int]:
    link = grade_repo.get_approved_guardian_link_for_child(
        db, parent_user_id=parent_user_id, student_user_id=student_user_id
    )
    if link is None:
        raise AppError(
            403,
            "FORBIDDEN",
            "You do not have an approved guardian link to view this student's assessment results.",
        )
    return assessment_repo.list_published_attempts_for_student(
        db,
        student_user_id=student_user_id,
        school_id=link.school_id,
        assessment_type=assessment_type.strip().lower() if assessment_type else None,
        offset=offset,
        limit=limit,
    )


def get_student_attempt_summaries(
    db: Session,
    *,
    student_user_id: uuid.UUID,
    assessment_ids: list[uuid.UUID],
) -> dict[uuid.UUID, dict]:
    if not assessment_ids:
        return {}
    attempts = list(
        db.scalars(
            select(AssessmentAttempt)
            .where(
                AssessmentAttempt.student_user_id == student_user_id,
                AssessmentAttempt.assessment_id.in_(assessment_ids),
            )
            .order_by(AssessmentAttempt.attempt_number.desc(), AssessmentAttempt.created_at.desc())
        ).all()
    )
    by_assessment: dict[uuid.UUID, list[AssessmentAttempt]] = {}
    for att in attempts:
        by_assessment.setdefault(att.assessment_id, []).append(att)

    summaries: dict[uuid.UUID, dict] = {}
    for aid in assessment_ids:
        rows = by_assessment.get(aid, [])
        in_prog = next((r for r in rows if r.status == "in_progress"), None)
        latest = rows[0] if rows else None
        submitted_count = sum(1 for r in rows if r.status != "in_progress")
        summaries[aid] = {
            "my_attempt_count": submitted_count,
            "my_in_progress_attempt_id": in_prog.id if in_prog else None,
            "my_latest_attempt_status": latest.status if latest else None,
            "my_latest_score": (
                latest.total_score if (latest and latest.is_published) else None
            ),
            "my_latest_max_score": latest.max_score if latest else None,
            "my_latest_is_published": latest.is_published if latest else None,
        }
    return summaries


def get_assessment_detail(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> tuple[Assessment, bool]:
    assessment = assessment_repo.get_assessment_by_id(db, assessment_id=assessment_id)
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")
    _offering, is_teacher = _check_offering_read_access(
        db, offering_id=assessment.subject_offering_id, user_id=actor_user_id
    )
    if not is_teacher and assessment.status not in {"published", "closed"}:
        raise AppError(403, "FORBIDDEN", "This assessment is not published yet.")
    return assessment, is_teacher


def list_available_assessments_for_student(
    db: Session,
    *,
    student_user_id: uuid.UUID,
    assessment_type: str | None = None,
    q: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[Assessment], int]:
    memberships = membership_repo.list_user_memberships(db, user_id=student_user_id)
    student_membership = next(
        (m for m in memberships if m.role == "student" and m.status == "active"),
        None,
    )
    if student_membership is None:
        raise AppError(403, "FORBIDDEN", "Active student membership required.")

    offerings, _ = academic_repo.list_student_subject_offerings(
        db,
        school_id=student_membership.school_id,
        student_user_id=student_user_id,
        offset=0,
        limit=200,
    )
    offering_ids = [o.id for o in offerings]
    if not offering_ids:
        return [], 0

    stmt = (
        select(Assessment)
        .where(
            Assessment.school_id == student_membership.school_id,
            Assessment.subject_offering_id.in_(offering_ids),
            Assessment.status.in_(("published", "closed")),
        )
    )
    if assessment_type:
        stmt = stmt.where(Assessment.assessment_type == assessment_type.strip().lower())
    if q and q.strip():
        stmt = stmt.where(Assessment.title.ilike(f"%{q.strip()}%"))
    stmt = stmt.order_by(Assessment.published_at.desc().nullslast(), Assessment.created_at.desc())
    return count_and_paginate_scalars(db, stmt, offset=offset, limit=limit)


def autosave_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    payload: AutosaveAttemptRequest,
    actor_user_id: uuid.UUID,
) -> AssessmentAttempt:
    attempt = assessment_repo.get_attempt_by_id(db, attempt_id=attempt_id)
    if attempt is None:
        raise AppError(404, "ATTEMPT_NOT_FOUND", "Assessment attempt not found.")
    if attempt.student_user_id != actor_user_id:
        raise AppError(403, "FORBIDDEN", "You can only autosave your own attempt.")
    if attempt.status != "in_progress":
        raise AppError(409, "ATTEMPT_ALREADY_SUBMITTED", "This attempt has already been submitted.")

    if payload.tab_switch_count is not None:
        attempt.tab_switch_count = max(attempt.tab_switch_count, payload.tab_switch_count)

    valid_q_ids = {q.id for q in (attempt.assessment.questions or [])} if attempt.assessment else set()
    existing_by_q = {ans.question_id: ans for ans in (attempt.answers or [])}

    for item in payload.answers:
        if item.question_id not in valid_q_ids:
            continue
        norm_opts = (
            sorted({c.strip().upper() for c in item.selected_options if c.strip()})
            if item.selected_options
            else None
        )
        ans = existing_by_q.get(item.question_id)
        if ans is None:
            ans = AssessmentAnswer(
                school_id=attempt.school_id,
                attempt_id=attempt.id,
                question_id=item.question_id,
                selected_options=norm_opts,
                text_answer=item.text_answer,
            )
            db.add(ans)
        else:
            ans.selected_options = norm_opts
            ans.text_answer = item.text_answer

    db.commit()
    db.refresh(attempt)
    return attempt


def get_assessment_analytics(
    db: Session,
    *,
    assessment_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> AssessmentAnalyticsResponse:
    assessment = assessment_repo.get_assessment_by_id(db, assessment_id=assessment_id)
    if assessment is None:
        raise AppError(404, "ASSESSMENT_NOT_FOUND", "Assessment not found.")
    _get_offering_and_check_teacher(
        db, offering_id=assessment.subject_offering_id, user_id=actor_user_id
    )

    submitted_attempts = list(
        db.scalars(
            select(AssessmentAttempt).where(
                AssessmentAttempt.school_id == assessment.school_id,
                AssessmentAttempt.assessment_id == assessment.id,
                AssessmentAttempt.status != "in_progress",
            )
        ).all()
    )

    scores = [a.total_score for a in submitted_attempts]
    pcts = [
        (a.total_score / a.max_score) * 100
        for a in submitted_attempts
        if a.max_score > 0
    ]
    total_switches = sum(a.tab_switch_count for a in submitted_attempts)
    flagged = sum(1 for a in submitted_attempts if a.tab_switch_count > 0)

    answers_by_q: dict[uuid.UUID, list[AssessmentAnswer]] = {}
    for att in submitted_attempts:
        for ans in att.answers or []:
            answers_by_q.setdefault(ans.question_id, []).append(ans)

    items: list[QuestionItemStat] = []
    for q in assessment.questions or []:
        q_answers = answers_by_q.get(q.id, [])
        attempted_count = len(q_answers)
        if q.question_type == "short_answer":
            correct_count = sum(1 for a in q_answers if a.points_awarded >= (q.points * 0.5))
        else:
            correct_count = sum(1 for a in q_answers if a.is_correct is True)
        acc = (
            round((correct_count / attempted_count) * 100, 1)
            if attempted_count > 0
            else None
        )
        items.append(
            QuestionItemStat(
                question_id=q.id,
                display_order=q.display_order,
                prompt=q.prompt,
                question_type=q.question_type,
                points=q.points,
                attempted_count=attempted_count,
                correct_count=correct_count,
                accuracy_pct=acc,
            )
        )

    return AssessmentAnalyticsResponse(
        assessment_id=assessment.id,
        submitted_attempts=len(submitted_attempts),
        average_score=round(sum(scores) / len(scores), 2) if scores else None,
        average_pct=round(sum(pcts) / len(pcts), 1) if pcts else None,
        highest_score=max(scores) if scores else None,
        lowest_score=min(scores) if scores else None,
        total_tab_switches=total_switches,
        flagged_attempts=flagged,
        items=items,
    )
