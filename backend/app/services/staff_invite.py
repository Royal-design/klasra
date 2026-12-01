import html
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import generate_token, hash_password, hash_token, verify_password
from app.models.academic import OfferingTeacher
from app.models.membership import SchoolMembership
from app.models.staff_invite import StaffInvitation
from app.models.user import User
from app.repositories import (
    academic_repo,
    membership_repo,
    school_repo,
    staff_invite_repo,
    user_repo,
)
from app.schemas.staff_invite import (
    BulkStaffInviteRequest,
    BulkStaffInviteSkipped,
    StaffInviteAcceptRequest,
    StaffInviteCreateRequest,
)
from app.services.audit import record_audit_event
from app.services.email import EmailMessage, EmailProvider, render_branded_email_html

logger = logging.getLogger(__name__)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def compute_invite_status(invite: StaffInvitation) -> str:
    if invite.accepted_at is not None:
        return "accepted"
    if invite.revoked_at is not None:
        return "revoked"
    if _as_utc(invite.expires_at) <= _utcnow():
        return "expired"
    return "pending"


def parse_invite_offering_ids(invite: StaffInvitation) -> list[uuid.UUID]:
    if not invite.subject_offering_ids_json:
        return []
    try:
        raw = json.loads(invite.subject_offering_ids_json)
        if not isinstance(raw, list):
            return []
        return [uuid.UUID(str(item)) for item in raw]
    except (ValueError, TypeError):
        return []


def _validate_offering_ids_for_school(
    db: Session, *, school_id: uuid.UUID, offering_ids: list[uuid.UUID]
) -> list[uuid.UUID]:
    unique_ids = list(dict.fromkeys(offering_ids))
    for offering_id in unique_ids:
        offering = academic_repo.get_subject_offering(
            db, school_id=school_id, offering_id=offering_id
        )
        if offering is None:
            raise AppError(
                status_code=404,
                code="SUBJECT_OFFERING_NOT_FOUND",
                message="One or more selected subject offerings were not found in this school.",
            )
    return unique_ids


def _send_staff_invite_email(
    db: Session,
    *,
    school_id: uuid.UUID,
    invite: StaffInvitation,
    raw_token: str,
    expires_in_hours: int,
    frontend_base_url: str,
    email_provider: EmailProvider,
) -> None:
    school = school_repo.get_school_by_id(db, school_id=school_id)
    school_name = school.name if school else "your school"
    role_label = invite.role.replace("_", " ")
    base = frontend_base_url.rstrip("/")
    accept_url = f"{base}/accept-staff-invite?{urlencode({'token': raw_token})}"

    offering_ids = parse_invite_offering_ids(invite)
    extra_line = (
        f"You have {len(offering_ids)} subject offering(s) pre-assigned and ready on your dashboard."
        if offering_ids and invite.role == "teacher"
        else None
    )
    subject = f"You're invited to join {school_name} as {role_label}"
    body_html = (
        f"<p>Hello {html.escape(invite.full_name)},</p>"
        f"<p>You have been invited to join <strong>{html.escape(school_name)}</strong> "
        f"as a <strong>{html.escape(role_label)}</strong>.</p>"
        + (f"<p>{html.escape(extra_line)}</p>" if extra_line else "")
        + f'<p><a href="{html.escape(accept_url, quote=True)}">Activate Staff Account</a></p>'
        + f"<p>This single-use invitation link expires in {expires_in_hours} hours.</p>"
    )

    message = EmailMessage(
        to=invite.email,
        subject=subject,
        text=(
            f"Hello {invite.full_name},\n\n"
            f"You have been invited to join {school_name} as a {role_label}.\n"
            + (f"{extra_line}\n" if extra_line else "")
            + f"Set your password and activate your account here (expires in {expires_in_hours} hours):\n"
            + f"{accept_url}\n"
        ),
        html=render_branded_email_html(subject, body_html),
    )
    try:
        email_provider.send_email(message)
    except Exception:
        logger.exception("Failed to send staff invitation email")


def create_staff_invitation(
    db: Session,
    *,
    school_id: uuid.UUID,
    payload: StaffInviteCreateRequest,
    actor_user_id: uuid.UUID,
    frontend_base_url: str,
    email_provider: EmailProvider,
) -> StaffInvitation:
    """Invite a teacher or school_admin by email; they set their own password on accept."""
    normalized_email = str(payload.email).strip().lower()
    existing_user = user_repo.get_user_by_email(db, email=normalized_email)
    if existing_user is not None:
        if membership_repo.get_user_membership_in_school(
            db, user_id=existing_user.id, school_id=school_id
        ):
            raise AppError(
                status_code=409,
                code="MEMBERSHIP_EXISTS",
                message="This user already has a membership in this school.",
            )
        if payload.role == "teacher":
            other_teacher = membership_repo.get_active_teacher_membership_elsewhere(
                db, user_id=existing_user.id, exclude_school_id=school_id
            )
            if other_teacher is not None:
                raise AppError(
                    status_code=409,
                    code="TEACHER_SINGLE_SCHOOL_VIOLATION",
                    message="A teacher can only be actively associated with one school.",
                )

    validated_offerings: list[uuid.UUID] = []
    if payload.role == "teacher" and payload.subject_offering_ids:
        validated_offerings = _validate_offering_ids_for_school(
            db, school_id=school_id, offering_ids=payload.subject_offering_ids
        )

    now = _utcnow()
    staff_invite_repo.revoke_pending_for_email_in_school(
        db, school_id=school_id, email=normalized_email, revoked_at=now
    )

    raw_token = generate_token(32)
    invite = StaffInvitation(
        school_id=school_id,
        email=normalized_email,
        full_name=payload.full_name.strip(),
        role=payload.role,
        subject_offering_ids_json=(
            json.dumps([str(oid) for oid in validated_offerings])
            if validated_offerings
            else None
        ),
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(hours=payload.expires_in_hours),
        created_by_user_id=actor_user_id,
        created_at=now,
    )
    db.add(invite)
    db.flush()

    record_audit_event(
        db,
        action="staff_invitation.created",
        target_type="staff_invitation",
        target_id=invite.id,
        actor_user_id=actor_user_id,
        school_id=school_id,
        metadata={
            "email": normalized_email,
            "role": invite.role,
            "subject_offering_ids": [str(oid) for oid in validated_offerings],
        },
    )
    db.commit()
    db.refresh(invite)

    _send_staff_invite_email(
        db,
        school_id=school_id,
        invite=invite,
        raw_token=raw_token,
        expires_in_hours=payload.expires_in_hours,
        frontend_base_url=frontend_base_url,
        email_provider=email_provider,
    )
    return invite


def bulk_create_staff_invitations(
    db: Session,
    *,
    school_id: uuid.UUID,
    payload: BulkStaffInviteRequest,
    actor_user_id: uuid.UUID,
    frontend_base_url: str,
    email_provider: EmailProvider,
) -> tuple[list[StaffInvitation], list[BulkStaffInviteSkipped]]:
    created: list[StaffInvitation] = []
    skipped: list[BulkStaffInviteSkipped] = []
    seen_emails: set[str] = set()

    for item in payload.items:
        normalized_email = str(item.email).strip().lower()
        if normalized_email in seen_emails:
            skipped.append(
                BulkStaffInviteSkipped(
                    email=normalized_email,
                    reason="Duplicate email in batch.",
                )
            )
            continue
        seen_emails.add(normalized_email)

        try:
            invite = create_staff_invitation(
                db,
                school_id=school_id,
                payload=StaffInviteCreateRequest(
                    email=item.email,
                    full_name=item.full_name,
                    role=item.role,
                    expires_in_hours=payload.expires_in_hours,
                ),
                actor_user_id=actor_user_id,
                frontend_base_url=frontend_base_url,
                email_provider=email_provider,
            )
            created.append(invite)
        except AppError as exc:
            skipped.append(
                BulkStaffInviteSkipped(
                    email=normalized_email,
                    reason=exc.message,
                )
            )

    return created, skipped


def resend_staff_invitation(
    db: Session,
    *,
    school_id: uuid.UUID,
    invitation_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    frontend_base_url: str,
    email_provider: EmailProvider,
    expires_in_hours: int = 72,
) -> StaffInvitation:
    invite = staff_invite_repo.get_by_id_for_school(
        db, school_id=school_id, invitation_id=invitation_id
    )
    if invite is None:
        raise AppError(404, "STAFF_INVITATION_NOT_FOUND", "Staff invitation not found.")

    if invite.accepted_at is not None:
        raise AppError(
            409,
            "INVALID_STATE_TRANSITION",
            "This staff invitation has already been accepted.",
        )
    if invite.revoked_at is not None:
        raise AppError(
            409,
            "INVALID_STATE_TRANSITION",
            "Revoked staff invitations cannot be resent. Send a new invitation instead.",
        )

    now = _utcnow()
    raw_token = generate_token(32)
    invite.token_hash = hash_token(raw_token)
    invite.expires_at = now + timedelta(hours=expires_in_hours)

    record_audit_event(
        db,
        action="staff_invitation.resent",
        target_type="staff_invitation",
        target_id=invite.id,
        actor_user_id=actor_user_id,
        school_id=school_id,
        metadata={"email": invite.email, "role": invite.role},
    )
    db.commit()
    db.refresh(invite)

    _send_staff_invite_email(
        db,
        school_id=school_id,
        invite=invite,
        raw_token=raw_token,
        expires_in_hours=expires_in_hours,
        frontend_base_url=frontend_base_url,
        email_provider=email_provider,
    )
    return invite


def revoke_staff_invitation(
    db: Session,
    *,
    school_id: uuid.UUID,
    invitation_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> StaffInvitation:
    invite = staff_invite_repo.get_by_id_for_school(
        db, school_id=school_id, invitation_id=invitation_id
    )
    if invite is None:
        raise AppError(404, "STAFF_INVITATION_NOT_FOUND", "Staff invitation not found.")

    if invite.accepted_at is not None:
        raise AppError(
            409,
            "INVALID_STATE_TRANSITION",
            "Accepted staff invitations cannot be revoked.",
        )
    if invite.revoked_at is not None:
        raise AppError(
            409,
            "INVALID_STATE_TRANSITION",
            "This staff invitation is already revoked.",
        )

    invite.revoked_at = _utcnow()
    record_audit_event(
        db,
        action="staff_invitation.revoked",
        target_type="staff_invitation",
        target_id=invite.id,
        actor_user_id=actor_user_id,
        school_id=school_id,
        metadata={"email": invite.email, "role": invite.role},
    )
    db.commit()
    db.refresh(invite)
    return invite


def accept_staff_invitation(
    db: Session,
    *,
    payload: StaffInviteAcceptRequest,
) -> tuple[User, SchoolMembership, int]:
    invite = staff_invite_repo.get_by_token_hash(
        db, token_hash=hash_token(payload.token.strip())
    )
    now = _utcnow()
    if (
        invite is None
        or invite.accepted_at is not None
        or invite.revoked_at is not None
        or _as_utc(invite.expires_at) <= now
    ):
        raise AppError(
            status_code=410,
            code="TOKEN_INVALID_OR_EXPIRED",
            message="Staff invitation token is invalid, expired, or already used.",
        )

    school = school_repo.get_school_by_id(db, school_id=invite.school_id)
    if school is None or school.status != "active":
        raise AppError(
            status_code=403,
            code="SCHOOL_INACTIVE",
            message="This school is not currently active.",
        )

    user = user_repo.get_user_by_email(db, email=invite.email)
    if user is None:
        user = user_repo.create_user(
            db,
            email=invite.email,
            full_name=invite.full_name,
            password_hash=hash_password(payload.password),
            is_platform_admin=False,
            is_active=True,
        )
        db.flush()
    else:
        # Existing user (e.g., parent account): verify their existing password so account cannot be hijacked
        if not verify_password(user.password_hash, payload.password):
            raise AppError(
                status_code=401,
                code="INVALID_CREDENTIALS",
                message="An account with this email already exists. Provide your existing password to accept.",
            )
        if membership_repo.get_user_membership_in_school(
            db, user_id=user.id, school_id=invite.school_id
        ):
            raise AppError(
                status_code=409,
                code="MEMBERSHIP_EXISTS",
                message="This user already has a membership in this school.",
            )

    if invite.role == "teacher":
        other_teacher = membership_repo.get_active_teacher_membership_elsewhere(
            db, user_id=user.id, exclude_school_id=invite.school_id
        )
        if other_teacher is not None:
            raise AppError(
                status_code=409,
                code="TEACHER_SINGLE_SCHOOL_VIOLATION",
                message="A teacher can only be actively associated with one school.",
            )

    membership = membership_repo.create_membership(
        db,
        user_id=user.id,
        school_id=invite.school_id,
        role=invite.role,
        status="active",
    )
    invite.accepted_at = now
    db.flush()

    assigned_offering_ids: list[uuid.UUID] = []
    if invite.role == "teacher":
        for offering_id in parse_invite_offering_ids(invite):
            offering = academic_repo.get_subject_offering(
                db, school_id=invite.school_id, offering_id=offering_id
            )
            if offering is None:
                continue
            existing_assignment = academic_repo.get_offering_teacher(
                db,
                school_id=invite.school_id,
                subject_offering_id=offering.id,
                teacher_user_id=user.id,
            )
            if existing_assignment is None:
                db.add(
                    OfferingTeacher(
                        school_id=invite.school_id,
                        subject_offering_id=offering.id,
                        teacher_user_id=user.id,
                    )
                )
                assigned_offering_ids.append(offering.id)

    record_audit_event(
        db,
        action="staff_invitation.accepted",
        target_type="school_membership",
        target_id=membership.id,
        actor_user_id=user.id,
        school_id=invite.school_id,
        metadata={
            "invite_id": str(invite.id),
            "role": invite.role,
            "assigned_offering_ids": [str(oid) for oid in assigned_offering_ids],
        },
    )
    db.commit()
    db.refresh(user)
    db.refresh(membership)
    return user, membership, len(assigned_offering_ids)
