import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_current_auth, verify_csrf
from app.db.session import get_db
from app.schemas.module import (
    CourseModuleCreateRequest,
    CourseModuleReorderRequest,
    CourseModuleResponse,
    CourseModuleUpdateRequest,
    LessonCopyRequest,
    LessonCopyResponse,
)
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)
from app.services import module as module_service

router = APIRouter(tags=["course-modules"])


@router.get(
    "/offerings/{offering_id}/modules",
    response_model=PaginatedResponse[CourseModuleResponse],
    summary="List course modules (weeks/topics) for a subject offering",
)
def list_modules_endpoint(
    offering_id: uuid.UUID,
    q: str | None = Query(default=None, max_length=100),
    pagination: PaginationParams = Depends(get_pagination_params),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> PaginatedResponse[CourseModuleResponse]:
    items, total = module_service.list_modules(
        db,
        offering_id=offering_id,
        actor_user_id=auth.user.id,
        q=q,
        offset=pagination.offset,
        limit=pagination.page_size,
    )
    return build_paginated_response(
        [CourseModuleResponse.model_validate(m) for m in items],
        total=total,
        pagination=pagination,
    )


@router.post(
    "/offerings/{offering_id}/modules",
    response_model=CourseModuleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a course module (week/topic) for a subject offering (Assigned Teacher)",
)
def create_module_endpoint(
    offering_id: uuid.UUID,
    payload: CourseModuleCreateRequest,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> CourseModuleResponse:
    module = module_service.create_module(
        db,
        offering_id=offering_id,
        payload=payload,
        actor_user_id=auth.user.id,
    )
    return CourseModuleResponse.model_validate(module)


@router.put(
    "/offerings/{offering_id}/modules/reorder",
    response_model=list[CourseModuleResponse],
    summary="Reorder course modules atomically (Assigned Teacher)",
)
def reorder_modules_endpoint(
    offering_id: uuid.UUID,
    payload: CourseModuleReorderRequest,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> list[CourseModuleResponse]:
    modules = module_service.reorder_modules(
        db,
        offering_id=offering_id,
        ordered_ids=payload.ordered_ids,
        actor_user_id=auth.user.id,
    )
    return [CourseModuleResponse.model_validate(m) for m in modules]


@router.patch(
    "/offerings/{offering_id}/modules/{module_id}",
    response_model=CourseModuleResponse,
    summary="Update a course module (Assigned Teacher)",
)
def update_module_endpoint(
    offering_id: uuid.UUID,
    module_id: uuid.UUID,
    payload: CourseModuleUpdateRequest,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> CourseModuleResponse:
    module = module_service.update_module(
        db,
        offering_id=offering_id,
        module_id=module_id,
        payload=payload,
        actor_user_id=auth.user.id,
    )
    return CourseModuleResponse.model_validate(module)


@router.delete(
    "/offerings/{offering_id}/modules/{module_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a course module safely (Assigned Teacher; lessons remain ungrouped)",
)
def delete_module_endpoint(
    offering_id: uuid.UUID,
    module_id: uuid.UUID,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> None:
    module_service.delete_module(
        db,
        offering_id=offering_id,
        module_id=module_id,
        actor_user_id=auth.user.id,
    )


@router.post(
    "/offerings/{offering_id}/lessons/{lesson_id}/copy",
    response_model=LessonCopyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Copy a lesson to one or more other assigned class arms (Assigned Teacher)",
)
def copy_lesson_endpoint(
    offering_id: uuid.UUID,
    lesson_id: uuid.UUID,
    payload: LessonCopyRequest,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> LessonCopyResponse:
    created = module_service.copy_lesson_to_offerings(
        db,
        source_offering_id=offering_id,
        lesson_id=lesson_id,
        target_offering_ids=payload.target_offering_ids,
        actor_user_id=auth.user.id,
    )
    return LessonCopyResponse(
        copied_count=len(created),
        created_lesson_ids=[c.id for c in created],
    )
