import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.normalizers import normalize_required_text


class CourseModuleCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    display_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return normalize_required_text(value)


class CourseModuleUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    display_order: int | None = Field(default=None, ge=0, le=1000)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        return normalize_required_text(value) if value is not None else None


class CourseModuleReorderRequest(BaseModel):
    ordered_ids: list[uuid.UUID] = Field(min_length=1)


class CourseModuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    subject_offering_id: uuid.UUID
    title: str
    description: str | None
    display_order: int
    created_at: datetime
    updated_at: datetime


class LessonCopyRequest(BaseModel):
    target_offering_ids: list[uuid.UUID] = Field(min_length=1, max_length=20)


class LessonCopyResponse(BaseModel):
    copied_count: int
    created_lesson_ids: list[uuid.UUID]
