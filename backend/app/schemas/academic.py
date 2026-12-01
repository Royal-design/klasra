import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.normalizers import (
    normalize_enum_str,
    normalize_required_text,
    normalize_upper_code,
)


# --- Academic Years ---
class AcademicYearCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def check_dates(self) -> "AcademicYearCreateRequest":
        if self.end_date <= self.start_date:
            raise ValueError("end_date must be after start_date.")
        return self


class AcademicYearUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    start_date: date | None = None
    end_date: date | None = None
    status: Literal["active", "archived"] | None = None

    @field_validator("status", mode="before")
    @classmethod
    def clean_status(cls, value: object) -> object:
        return normalize_enum_str(value)


class AcademicYearResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    name: str
    start_date: date
    end_date: date
    status: str
    created_at: datetime
    updated_at: datetime


# --- Terms ---
class TermCreateRequest(BaseModel):
    academic_year_id: uuid.UUID
    name: str = Field(min_length=2, max_length=100)
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def check_dates(self) -> "TermCreateRequest":
        if self.end_date <= self.start_date:
            raise ValueError("end_date must be after start_date.")
        return self


class TermUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    start_date: date | None = None
    end_date: date | None = None


class TermResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    academic_year_id: uuid.UUID
    academic_year_name: str | None = None
    name: str
    start_date: date
    end_date: date
    created_at: datetime
    updated_at: datetime


# --- Year Levels ---
class YearLevelCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    display_order: int = Field(default=0, ge=0, le=1000)


class YearLevelUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    display_order: int | None = Field(default=None, ge=0, le=1000)


class YearLevelReorderRequest(BaseModel):
    ordered_ids: list[uuid.UUID] = Field(min_length=1)


class YearLevelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    name: str
    display_order: int
    created_at: datetime
    updated_at: datetime


# --- Class Groups ---
class ClassGroupCreateRequest(BaseModel):
    academic_year_id: uuid.UUID
    year_level_id: uuid.UUID
    name: str = Field(min_length=1, max_length=100)


class ClassGroupBulkCreateRequest(BaseModel):
    academic_year_id: uuid.UUID
    year_level_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)
    names: list[str] = Field(min_length=1, max_length=30)


class ClassGroupUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    year_level_id: uuid.UUID | None = None


class ClassGroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    academic_year_id: uuid.UUID
    academic_year_name: str | None = None
    year_level_id: uuid.UUID
    year_level_name: str | None = None
    name: str
    created_at: datetime
    updated_at: datetime


class ClassGroupBulkCreateResponse(BaseModel):
    created: list[ClassGroupResponse]
    skipped_existing: int


# --- Subjects ---
class SubjectCreateRequest(BaseModel):
    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=2, max_length=150)

    @field_validator("code")
    @classmethod
    def clean_code(cls, value: str) -> str:
        return normalize_upper_code(value)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return normalize_required_text(value)


class SubjectUpdateRequest(BaseModel):
    code: str | None = Field(default=None, min_length=1, max_length=30)
    name: str | None = Field(default=None, min_length=2, max_length=150)

    @field_validator("code")
    @classmethod
    def clean_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_upper_code(value)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return normalize_required_text(value)


class SubjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    code: str
    name: str
    created_at: datetime
    updated_at: datetime


# --- Subject Offerings ---
def _clean_optional_description(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class SubjectOfferingCreateRequest(BaseModel):
    class_group_id: uuid.UUID
    subject_id: uuid.UUID
    term_id: uuid.UUID | None = None
    description: str | None = Field(default=None, max_length=2000)
    teacher_user_ids: list[uuid.UUID] = Field(default_factory=list)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_description(value)


class SubjectOfferingUpdateRequest(BaseModel):
    class_group_id: uuid.UUID | None = None
    subject_id: uuid.UUID | None = None
    term_id: uuid.UUID | None = None
    status: Literal["active", "archived"] | None = None
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("status", mode="before")
    @classmethod
    def clean_status(cls, value: object) -> object:
        return normalize_enum_str(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_description(value)


class TeacherOfferingUpdateRequest(BaseModel):
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_description(value)


class OfferingTeacherAssignRequest(BaseModel):
    teacher_user_id: uuid.UUID


class OfferingTeacherSummary(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str


class OfferingStudentSummary(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    enrollment_id: uuid.UUID
    effective_from: date


class SubjectOfferingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    class_group_id: uuid.UUID
    class_group_name: str | None = None
    year_level_name: str | None = None
    subject_id: uuid.UUID
    subject_code: str | None = None
    subject_name: str | None = None
    term_id: uuid.UUID | None
    term_name: str | None = None
    description: str | None = None
    status: str
    teacher_user_ids: list[uuid.UUID] = []
    teachers: list[OfferingTeacherSummary] = []
    created_at: datetime
    updated_at: datetime


# --- Enrollments ---
class EnrollmentCreateRequest(BaseModel):
    student_user_id: uuid.UUID
    class_group_id: uuid.UUID
    subject_offering_id: uuid.UUID | None = None
    effective_from: date


class EnrollmentTransferRequest(BaseModel):
    target_class_group_id: uuid.UUID
    target_subject_offering_id: uuid.UUID | None = None
    effective_date: date


class EnrollmentWithdrawRequest(BaseModel):
    effective_date: date


class EnrollmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    student_user_id: uuid.UUID
    student_full_name: str | None = None
    student_email: str | None = None
    academic_year_id: uuid.UUID
    academic_year_name: str | None = None
    class_group_id: uuid.UUID
    class_group_name: str | None = None
    subject_offering_id: uuid.UUID | None
    subject_name: str | None = None
    status: str
    effective_from: date
    effective_to: date | None
    created_at: datetime
    updated_at: datetime


class EnrollmentTransferResponse(BaseModel):
    previous_enrollment: EnrollmentResponse
    new_enrollment: EnrollmentResponse
