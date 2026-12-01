import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.normalizers import normalize_enum_str, normalize_required_text

StaffRole = Literal["teacher", "school_admin"]


class StaffInviteCreateRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    role: StaffRole = "teacher"
    subject_offering_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    expires_in_hours: int = Field(default=72, ge=1, le=720)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        return normalize_required_text(value)

    @field_validator("role", mode="before")
    @classmethod
    def clean_role(cls, value: object) -> object:
        return normalize_enum_str(value)


class BulkStaffInviteItem(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    role: StaffRole = "teacher"

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str) -> str:
        return normalize_required_text(value)

    @field_validator("role", mode="before")
    @classmethod
    def clean_role(cls, value: object) -> object:
        return normalize_enum_str(value)


class BulkStaffInviteRequest(BaseModel):
    items: list[BulkStaffInviteItem] = Field(min_length=1, max_length=100)
    expires_in_hours: int = Field(default=72, ge=1, le=720)


class StaffInviteAcceptRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    password: str = Field(min_length=12, max_length=128)


class StaffInviteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    school_id: uuid.UUID
    school_name: str | None = None
    email: str
    full_name: str
    role: str
    status: str
    subject_offering_ids: list[uuid.UUID] = Field(default_factory=list)
    expires_at: datetime
    accepted_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class BulkStaffInviteSkipped(BaseModel):
    email: str
    reason: str


class BulkStaffInviteResponse(BaseModel):
    created_count: int
    skipped_count: int
    items: list[StaffInviteResponse]
    skipped: list[BulkStaffInviteSkipped]


class StaffInviteAcceptResponse(BaseModel):
    user_id: uuid.UUID
    membership_id: uuid.UUID
    school_id: uuid.UUID
    role: str
    status: str
    assigned_offerings_count: int = 0
