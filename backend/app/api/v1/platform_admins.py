import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_settings,
    get_email_provider,
    require_platform_admin,
)
from app.core.config import Settings
from app.db.session import get_db
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)
from app.schemas.platform_admin import (
    PlatformAdminInviteAcceptRequest,
    PlatformAdminInviteCreateRequest,
    PlatformAdminInviteResponse,
    PlatformAdminSummary,
)
from app.services import platform_admin as platform_admin_service
from app.services.email import EmailProvider

router = APIRouter(prefix="/platform/admins", tags=["platform-admins"])


def _to_invite_response(invite) -> PlatformAdminInviteResponse:
    return PlatformAdminInviteResponse(
        id=invite.id,
        email=invite.email,
        full_name=invite.full_name,
        status=platform_admin_service.compute_invite_status(invite),
        expires_at=invite.expires_at,
        accepted_at=invite.accepted_at,
        revoked_at=invite.revoked_at,
        created_at=invite.created_at,
    )


@router.get(
    "",
    response_model=PaginatedResponse[PlatformAdminSummary],
    summary="List active Platform Administrators (Platform Admin)",
)
def list_platform_admins_endpoint(
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    _auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PlatformAdminSummary]:
    admins, total = platform_admin_service.list_platform_admins(
        db, q=q, offset=pagination.offset, limit=pagination.page_size
    )
    return build_paginated_response(
        [PlatformAdminSummary.model_validate(a) for a in admins],
        total=total,
        pagination=pagination,
    )


@router.delete(
    "/{user_id}",
    response_model=PlatformAdminSummary,
    summary="Revoke Platform Administrator access from another admin (Platform Admin)",
)
def revoke_platform_admin_endpoint(
    user_id: uuid.UUID,
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> PlatformAdminSummary:
    user = platform_admin_service.revoke_platform_admin(
        db, target_user_id=user_id, actor_user_id=auth.user.id
    )
    return PlatformAdminSummary.model_validate(user)


@router.post(
    "/invitations",
    response_model=PlatformAdminInviteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a new Platform Administrator by email (Platform Admin)",
)
def create_platform_admin_invitation_endpoint(
    payload: PlatformAdminInviteCreateRequest,
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    email_provider: EmailProvider = Depends(get_email_provider),
) -> PlatformAdminInviteResponse:
    invite = platform_admin_service.create_platform_admin_invitation(
        db,
        payload=payload,
        actor_user_id=auth.user.id,
        frontend_base_url=settings.frontend_base_url,
        email_provider=email_provider,
    )
    return _to_invite_response(invite)


@router.get(
    "/invitations",
    response_model=PaginatedResponse[PlatformAdminInviteResponse],
    summary="List Platform Administrator email invitations (Platform Admin)",
)
def list_platform_admin_invitations_endpoint(
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    _auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PlatformAdminInviteResponse]:
    invites, total = platform_admin_service.list_platform_admin_invitations(
        db, q=q, offset=pagination.offset, limit=pagination.page_size
    )
    return build_paginated_response(
        [_to_invite_response(inv) for inv in invites],
        total=total,
        pagination=pagination,
    )


@router.delete(
    "/invitations/{invitation_id}",
    response_model=PlatformAdminInviteResponse,
    summary="Revoke a pending Platform Administrator invitation (Platform Admin)",
)
def revoke_platform_admin_invitation_endpoint(
    invitation_id: uuid.UUID,
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> PlatformAdminInviteResponse:
    invite = platform_admin_service.revoke_platform_admin_invitation(
        db, invitation_id=invitation_id, actor_user_id=auth.user.id
    )
    return _to_invite_response(invite)


@router.post(
    "/invitations/accept",
    response_model=PlatformAdminSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Accept a Platform Administrator invitation and set password (Public)",
)
def accept_platform_admin_invitation_endpoint(
    payload: PlatformAdminInviteAcceptRequest,
    db: Session = Depends(get_db),
) -> PlatformAdminSummary:
    user = platform_admin_service.accept_platform_admin_invitation(
        db, token=payload.token, password=payload.password
    )
    return PlatformAdminSummary.model_validate(user)
