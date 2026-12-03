import uuid

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    SchoolAuthContext,
    get_app_settings,
    get_email_provider,
    require_platform_admin,
    require_school_role,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import Subject, YearLevel
from app.models.school import School
from app.services.email import EmailProvider
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)
from app.schemas.school import (
    PublicSchoolProfileResponse,
    SchoolCreateRequest,
    SchoolCreateResponse,
    SchoolResponse,
    SchoolUpdateRequest,
)
from app.services.school import (
    create_school_with_admin,
    delete_school,
    list_schools,
    update_school,
)

router = APIRouter(prefix="/schools", tags=["schools"])


@router.get(
    "/public/{slug}",
    response_model=PublicSchoolProfileResponse,
    summary="Public school landing page profile & branding by slug (Active schools only)",
)
def get_public_school_profile_endpoint(
    slug: str,
    db: Session = Depends(get_db),
) -> PublicSchoolProfileResponse:
    normalized_slug = slug.strip().lower()
    school = db.scalar(
        select(School).where(School.slug == normalized_slug, School.status == "active")
    )
    if school is None:
        raise AppError(404, "SCHOOL_NOT_FOUND", "School not found.")

    cfg = school.terminology_config or {}
    levels = list(
        db.scalars(
            select(YearLevel.name)
            .where(YearLevel.school_id == school.id)
            .order_by(YearLevel.display_order.asc(), YearLevel.name.asc())
        ).all()
    )
    subject_count = int(
        db.scalar(
            select(func.count()).select_from(Subject).where(Subject.school_id == school.id)
        )
        or 0
    )
    raw_gallery = cfg.get("gallery_images", "")
    gallery = [
        u.strip()
        for u in raw_gallery.split(",")
        if u.strip() and (u.strip().startswith("/") or u.strip().startswith("https://"))
    ]
    brand_color = cfg.get("brand_color", "#059669")
    if not (isinstance(brand_color, str) and len(brand_color) == 7 and brand_color.startswith("#")):
        brand_color = "#059669"

    return PublicSchoolProfileResponse(
        name=school.name,
        slug=school.slug,
        school_type=cfg.get("school_type") or "secondary",
        motto=cfg.get("motto") or "",
        about_text=cfg.get("about_text") or "",
        admissions_note=cfg.get("admissions_note") or "",
        brand_color=brand_color,
        logo_url=cfg.get("logo_url") or "",
        hero_image_url=cfg.get("hero_image_url") or "",
        gallery_images=gallery,
        contact_email=cfg.get("contact_email") or "",
        contact_phone=cfg.get("contact_phone") or "",
        address=cfg.get("address") or "",
        year_level_label=cfg.get("year_level_label") or "Year Level",
        term_label=cfg.get("term_label") or "Term",
        class_group_label=cfg.get("class_group_label") or "Class Group",
        year_levels=levels,
        subject_count=subject_count,
    )


@router.post(
    "",
    response_model=SchoolCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a school and its initial school administrator (Platform Admin)",
)
def create_school_endpoint(
    payload: SchoolCreateRequest,
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    email_provider: EmailProvider = Depends(get_email_provider),
) -> SchoolCreateResponse:
    school, admin_user, membership = create_school_with_admin(
        db,
        payload=payload,
        actor_user_id=auth.user.id,
        email_provider=email_provider,
        frontend_base_url=settings.frontend_base_url,
    )
    return SchoolCreateResponse(
        school=SchoolResponse.model_validate(school),
        initial_admin_user_id=admin_user.id,
        initial_admin_membership_id=membership.id,
    )


@router.get(
    "",
    response_model=PaginatedResponse[SchoolResponse],
    summary="List all schools with pagination and filtering (Platform Admin)",
)
def list_schools_endpoint(
    school_status: str | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=100, description="Search by name or slug"),
    pagination: PaginationParams = Depends(get_pagination_params),
    _auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> PaginatedResponse[SchoolResponse]:
    schools, total = list_schools(
        db,
        status=school_status,
        q=q,
        offset=pagination.offset,
        limit=pagination.page_size,
    )
    return build_paginated_response(
        [SchoolResponse.model_validate(s) for s in schools],
        total=total,
        pagination=pagination,
    )


@router.patch(
    "/{school_id}",
    response_model=SchoolResponse,
    summary="Update a school's name or status (Platform Admin)",
)
def update_school_endpoint(
    school_id: uuid.UUID,
    payload: SchoolUpdateRequest,
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> SchoolResponse:
    school = update_school(
        db, school_id=school_id, payload=payload, actor_user_id=auth.user.id
    )
    return SchoolResponse.model_validate(school)


@router.delete(
    "/{school_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Permanently delete a suspended school after slug confirmation (Platform Admin)",
)
def delete_school_endpoint(
    school_id: uuid.UUID,
    confirm_slug: str = Query(..., min_length=2, max_length=100),
    auth: AuthContext = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> Response:
    delete_school(
        db,
        school_id=school_id,
        confirm_slug=confirm_slug,
        actor_user_id=auth.user.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


require_school_admin = require_school_role({"school_admin"})


@router.get(
    "/{school_id}/profile",
    response_model=SchoolResponse,
    summary="Get school profile and terminology settings (School Admin)",
)
def get_school_profile_endpoint(
    school_auth: SchoolAuthContext = Depends(require_school_admin),
) -> SchoolResponse:
    return SchoolResponse.model_validate(school_auth.school)


@router.patch(
    "/{school_id}/profile",
    response_model=SchoolResponse,
    summary="Update school name, contact details, and terminology settings (School Admin)",
)
def update_school_profile_endpoint(
    payload: SchoolUpdateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_admin),
    db: Session = Depends(get_db),
) -> SchoolResponse:
    # School Admins cannot change platform status (only name + terminology/profile config)
    safe_payload = SchoolUpdateRequest(
        name=payload.name,
        status=None,
        terminology_config=payload.terminology_config,
    )
    school = update_school(
        db,
        school_id=school_auth.school.id,
        payload=safe_payload,
        actor_user_id=school_auth.user.id,
    )
    return SchoolResponse.model_validate(school)
