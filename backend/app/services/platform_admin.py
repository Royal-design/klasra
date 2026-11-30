import html
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import (
    generate_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.platform_admin_invite import PlatformAdminInvitation
from app.models.user import User
from app.repositories import session_repo, user_repo
from app.repositories.pagination import count_and_paginate_scalars, escape_like
from app.schemas.platform_admin import PlatformAdminInviteCreateRequest
from app.services.audit import record_audit_event
from app.services.email import EmailMessage, EmailProvider


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_invite_status(invite: PlatformAdminInvitation) -> str:
    if invite.accepted_at is not None:
        return "accepted"
    if invite.revoked_at is not None:
        return "revoked"
    if _as_utc(invite.expires_at) <= datetime.now(timezone.utc):
        return "expired"
    return "pending"


def list_platform_admins(
    db: Session,
    *,
    q: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[User], int]:
    stmt = select(User).where(User.is_platform_admin.is_(True))
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )
    stmt = stmt.order_by(User.created_at.asc())
    return count_and_paginate_scalars(db, stmt, offset=offset, limit=limit)


def list_platform_admin_invitations(
    db: Session,
    *,
    q: str | None = None,
    offset: int = 0,
    limit: int = 20,
) -> tuple[list[PlatformAdminInvitation], int]:
    stmt = select(PlatformAdminInvitation)
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                PlatformAdminInvitation.full_name.ilike(pattern, escape="\\"),
                PlatformAdminInvitation.email.ilike(pattern, escape="\\"),
            )
        )
    stmt = stmt.order_by(PlatformAdminInvitation.created_at.desc())
    return count_and_paginate_scalars(db, stmt, offset=offset, limit=limit)


def create_platform_admin_invitation(
    db: Session,
    *,
    payload: PlatformAdminInviteCreateRequest,
    actor_user_id: uuid.UUID,
    frontend_base_url: str,
    email_provider: EmailProvider,
) -> PlatformAdminInvitation:
    normalized_email = str(payload.email).strip().lower()
    existing_user = user_repo.get_user_by_email(db, email=normalized_email)
    if existing_user is not None and existing_user.is_platform_admin:
        raise AppError(
            status_code=409,
            code="ALREADY_PLATFORM_ADMIN",
            message="This email already belongs to an active Platform Administrator.",
        )

    # Revoke any prior pending invites for this email to prevent multiple active links
    now = datetime.now(timezone.utc)
    prior_invites = list(
        db.scalars(
            select(PlatformAdminInvitation).where(
                PlatformAdminInvitation.email == normalized_email,
                PlatformAdminInvitation.accepted_at.is_(None),
                PlatformAdminInvitation.revoked_at.is_(None),
            )
        ).all()
    )
    for prior in prior_invites:
        prior.revoked_at = now

    raw_token = generate_token()
    invite = PlatformAdminInvitation(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(hours=payload.expires_in_hours),
        invited_by_user_id=actor_user_id,
    )
    db.add(invite)
    db.flush()

    record_audit_event(
        db,
        action="platform_admin_invitation.created",
        target_type="platform_admin_invitation",
        target_id=invite.id,
        actor_user_id=actor_user_id,
        school_id=None,
        metadata={"email": invite.email, "full_name": invite.full_name},
    )
    db.commit()
    db.refresh(invite)

    accept_url = f"{frontend_base_url.rstrip('/')}/platform/accept?token={raw_token}"
    safe_name = html.escape(invite.full_name)
    email_provider.send_email(
        EmailMessage(
            to=invite.email,
            subject="You're invited to be a Klasra Platform Administrator",
            text=(
                f"Hello {invite.full_name},\n\n"
                "You have been invited to join Klasra as a Platform Administrator.\n"
                f"Accept your invitation and set your password (expires in {payload.expires_in_hours} hours):\n"
                f"{accept_url}\n"
            ),
            html=(
                f"<p>Hello {safe_name},</p>"
                "<p>You have been invited to join <strong>Klasra</strong> as a "
                "<strong>Platform Administrator</strong>.</p>"
                f'<p><a href="{accept_url}">Accept Platform Admin Invitation</a></p>'
                f"<p>This link expires in {payload.expires_in_hours} hours.</p>"
            ),
        )
    )
    return invite


def revoke_platform_admin_invitation(
    db: Session,
    *,
    invitation_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> PlatformAdminInvitation:
    invite = db.scalar(
        select(PlatformAdminInvitation).where(
            PlatformAdminInvitation.id == invitation_id
        )
    )
    if invite is None:
        raise AppError(404, "INVITATION_NOT_FOUND", "Invitation not found.")
    if invite.accepted_at is not None:
        raise AppError(
            409,
            "INVITATION_ALREADY_ACCEPTED",
            "Cannot revoke an invitation that has already been accepted.",
        )
    if invite.revoked_at is None:
        invite.revoked_at = datetime.now(timezone.utc)
        record_audit_event(
            db,
            action="platform_admin_invitation.revoked",
            target_type="platform_admin_invitation",
            target_id=invite.id,
            actor_user_id=actor_user_id,
            school_id=None,
            metadata={"email": invite.email},
        )
        db.commit()
        db.refresh(invite)
    return invite


def accept_platform_admin_invitation(
    db: Session,
    *,
    token: str,
    password: str,
) -> User:
    token_digest = hash_token(token.strip())
    invite = db.scalar(
        select(PlatformAdminInvitation).where(
            PlatformAdminInvitation.token_hash == token_digest
        )
    )
    if invite is None:
        raise AppError(404, "INVALID_INVITATION", "Invalid or expired invitation link.")

    now = datetime.now(timezone.utc)
    if (
        invite.accepted_at is not None
        or invite.revoked_at is not None
        or _as_utc(invite.expires_at) <= now
    ):
        raise AppError(
            410,
            "INVITATION_EXPIRED",
            "This invitation link has already been used, revoked, or expired.",
        )

    user = user_repo.get_user_by_email(db, email=invite.email)
    if user is None:
        user = User(
            email=invite.email,
            full_name=invite.full_name,
            password_hash=hash_password(password),
            is_platform_admin=True,
            is_active=True,
        )
        db.add(user)
        db.flush()
    else:
        if not verify_password(user.password_hash, password):
            raise AppError(
                401,
                "INVALID_EXISTING_PASSWORD",
                "An account with this email already exists. Enter your existing password to accept.",
            )
        user.is_platform_admin = True
        user.is_active = True

    invite.accepted_at = now
    record_audit_event(
        db,
        action="platform_admin.granted",
        target_type="user",
        target_id=user.id,
        actor_user_id=invite.invited_by_user_id or user.id,
        school_id=None,
        metadata={"email": user.email, "invitation_id": str(invite.id)},
    )
    db.commit()
    db.refresh(user)
    return user


def revoke_platform_admin(
    db: Session,
    *,
    target_user_id: uuid.UUID,
    actor_user_id: uuid.UUID,
) -> User:
    if target_user_id == actor_user_id:
        raise AppError(
            409,
            "CANNOT_REVOKE_SELF",
            "You cannot revoke your own Platform Administrator access.",
        )

    user = user_repo.get_user_by_id(db, user_id=target_user_id)
    if user is None or not user.is_platform_admin:
        raise AppError(404, "PLATFORM_ADMIN_NOT_FOUND", "Platform Administrator not found.")

    active_admin_count = (
        db.scalar(
            select(func.count(User.id)).where(
                User.is_platform_admin.is_(True), User.is_active.is_(True)
            )
        )
        or 0
    )
    if active_admin_count <= 1:
        raise AppError(
            409,
            "LAST_PLATFORM_ADMIN",
            "Cannot revoke the last active Platform Administrator.",
        )

    user.is_platform_admin = False
    session_repo.revoke_active_sessions_for_user(
        db, user_id=user.id, revoked_at=datetime.now(timezone.utc)
    )
    record_audit_event(
        db,
        action="platform_admin.revoked",
        target_type="user",
        target_id=user.id,
        actor_user_id=actor_user_id,
        school_id=None,
        metadata={"email": user.email},
    )
    db.commit()
    db.refresh(user)
    return user
