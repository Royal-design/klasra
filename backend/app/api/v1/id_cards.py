"""Digital School ID Cards & Public QR Verification (Slice C)."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    SchoolAuthContext,
    get_app_settings,
    get_current_auth,
    require_school_role,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import Enrollment
from app.models.membership import SchoolMembership
from app.models.user import User
from app.repositories.pagination import count_and_paginate_scalars
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)

router = APIRouter(tags=["id-cards"])
require_school_admin = require_school_role({"school_admin"})


class IdCardResponse(BaseModel):
    membership_id: uuid.UUID
    user_id: uuid.UUID
    card_number: str
    full_name: str
    role: str
    status: str
    school_id: uuid.UUID
    school_name: str
    school_slug: str
    school_motto: str = ""
    brand_color: str = "#059669"
    logo_url: str = ""
    class_group_name: str | None = None
    year_level_name: str | None = None
    verify_url: str
    issued_at: datetime


class PublicVerifyIdResponse(BaseModel):
    valid: bool
    status: str
    card_number: str
    full_name: str
    role: str
    school_name: str
    school_slug: str
    brand_color: str = "#059669"
    logo_url: str = ""
    class_group_name: str | None = None
    year_level_name: str | None = None


def _card_number(slug: str, membership_id: uuid.UUID) -> str:
    prefix = "".join(ch for ch in slug.upper() if ch.isalnum())[:4] or "KLSR"
    short = str(membership_id).replace("-", "").upper()[:8]
    return f"{prefix}-{short}"


def _resolve_class_info(
    db: Session, *, user_id: uuid.UUID, school_id: uuid.UUID, role: str
) -> tuple[str | None, str | None]:
    if role != "student":
        return None, None
    enr = db.scalar(
        select(Enrollment)
        .where(
            Enrollment.school_id == school_id,
            Enrollment.student_user_id == user_id,
            Enrollment.status == "active",
        )
        .order_by(Enrollment.effective_from.desc(), Enrollment.created_at.desc())
        .limit(1)
    )
    if enr is None or enr.class_group is None:
        return None, None
    cg = enr.class_group
    yl = cg.year_level
    return cg.name, (yl.name if yl else None)


def _build_card(
    db: Session, m: SchoolMembership, *, frontend_base_url: str
) -> IdCardResponse:
    school = m.school
    user = m.user
    cfg = (school.terminology_config or {}) if school else {}
    brand = cfg.get("brand_color", "#059669")
    if not (isinstance(brand, str) and len(brand) == 7 and brand.startswith("#")):
        brand = "#059669"
    cg_name, yl_name = _resolve_class_info(
        db, user_id=m.user_id, school_id=m.school_id, role=m.role
    )
    slug = school.slug if school else "school"
    base = frontend_base_url.rstrip("/")
    return IdCardResponse(
        membership_id=m.id,
        user_id=m.user_id,
        card_number=_card_number(slug, m.id),
        full_name=user.full_name if user else "Member",
        role=m.role,
        status=m.status,
        school_id=m.school_id,
        school_name=school.name if school else "School",
        school_slug=slug,
        school_motto=cfg.get("motto") or "",
        brand_color=brand,
        logo_url=cfg.get("logo_url") or "",
        class_group_name=cg_name,
        year_level_name=yl_name,
        verify_url=f"{base}/verify-id/{m.id}",
        issued_at=m.created_at,
    )


@router.get(
    "/schools/{school_id}/id-cards",
    response_model=PaginatedResponse[IdCardResponse],
    summary="List printable digital ID cards for active school members (School Admin)",
)
def list_school_id_cards_endpoint(
    role: str | None = Query(default=None),
    class_group_id: uuid.UUID | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    settings: Settings = Depends(get_app_settings),
    db: Session = Depends(get_db),
) -> PaginatedResponse[IdCardResponse]:
    stmt = (
        select(SchoolMembership)
        .join(User, SchoolMembership.user_id == User.id)
        .where(
            SchoolMembership.school_id == school_auth.school.id,
            SchoolMembership.status == "active",
        )
    )
    if role:
        stmt = stmt.where(SchoolMembership.role == role.strip().lower())
    if class_group_id is not None:
        enrolled_ids = select(Enrollment.student_user_id).where(
            Enrollment.school_id == school_auth.school.id,
            Enrollment.class_group_id == class_group_id,
            Enrollment.status == "active",
        )
        stmt = stmt.where(SchoolMembership.user_id.in_(enrolled_ids))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(User.full_name.ilike(pattern) | User.email.ilike(pattern))

    stmt = stmt.order_by(User.full_name.asc())
    memberships, total = count_and_paginate_scalars(
        db, stmt, offset=pagination.offset, limit=pagination.page_size
    )
    items = [
        _build_card(db, m, frontend_base_url=settings.frontend_base_url)
        for m in memberships
    ]
    return build_paginated_response(items, total=total, pagination=pagination)


@router.get(
    "/me/id-card",
    response_model=IdCardResponse,
    summary="Get the signed-in student/staff member's own Digital ID Card",
)
def get_my_id_card_endpoint(
    school_id: uuid.UUID | None = Query(default=None),
    auth: AuthContext = Depends(get_current_auth),
    settings: Settings = Depends(get_app_settings),
    db: Session = Depends(get_db),
) -> IdCardResponse:
    stmt = select(SchoolMembership).where(
        SchoolMembership.user_id == auth.user.id,
        SchoolMembership.status == "active",
    )
    if school_id is not None:
        stmt = stmt.where(SchoolMembership.school_id == school_id)
    membership = db.scalar(stmt.order_by(SchoolMembership.created_at.asc()).limit(1))
    if membership is None:
        raise AppError(404, "ID_CARD_NOT_FOUND", "No active school membership found.")
    return _build_card(db, membership, frontend_base_url=settings.frontend_base_url)


@router.get(
    "/public/verify-id/{membership_id}",
    response_model=PublicVerifyIdResponse,
    summary="Public QR code verification for a Klasra Digital School ID Card",
)
def public_verify_id_card_endpoint(
    membership_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> PublicVerifyIdResponse:
    m = db.get(SchoolMembership, membership_id)
    if m is None or m.school is None or m.user is None:
        raise AppError(404, "ID_CARD_NOT_FOUND", "ID card record not found.")

    cfg = m.school.terminology_config or {}
    brand = cfg.get("brand_color", "#059669")
    if not (isinstance(brand, str) and len(brand) == 7 and brand.startswith("#")):
        brand = "#059669"

    is_valid = (
        m.status == "active"
        and m.user.is_active
        and m.school.status == "active"
    )
    cg_name, yl_name = _resolve_class_info(
        db, user_id=m.user_id, school_id=m.school_id, role=m.role
    )
    return PublicVerifyIdResponse(
        valid=is_valid,
        status=m.status if m.school.status == "active" else "school_suspended",
        card_number=_card_number(m.school.slug, m.id),
        full_name=m.user.full_name,
        role=m.role,
        school_name=m.school.name,
        school_slug=m.school.slug,
        brand_color=brand,
        logo_url=cfg.get("logo_url") or "",
        class_group_name=cg_name,
        year_level_name=yl_name,
    )
