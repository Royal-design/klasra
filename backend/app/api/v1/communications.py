"""Announcements, School Calendar, In-App Notifications & Audited Parent-Teacher Messaging (Slice F)."""

import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    SchoolAuthContext,
    get_current_auth,
    require_school_role,
    verify_csrf,
)
from app.core.errors import AppError
from app.db.session import get_db
from app.models.academic import Enrollment, OfferingTeacher, SubjectOffering
from app.models.communication import DirectMessage, Notification, SchoolAnnouncement
from app.models.guardian import GuardianLink
from app.models.membership import SchoolMembership
from app.models.user import User
from app.repositories.pagination import count_and_paginate_scalars
from app.schemas.pagination import (
    PaginatedResponse,
    PaginationParams,
    build_paginated_response,
    get_pagination_params,
)
from app.services.audit import record_audit_event

router = APIRouter(tags=["communications"])
require_school_staff = require_school_role({"school_admin", "teacher"})


class AnnouncementCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=2, max_length=10000)
    audience: Literal["all", "teachers", "students", "parents"] = "all"
    is_pinned: bool = False
    event_date: date | None = None


class AnnouncementResponse(BaseModel):
    id: uuid.UUID
    school_id: uuid.UUID
    school_name: str | None = None
    author_user_id: uuid.UUID | None
    author_name: str | None = None
    title: str
    body: str
    audience: str
    is_pinned: bool
    event_date: date | None
    created_at: datetime


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    body: str
    link_url: str | None
    is_read: bool
    created_at: datetime


class NotificationInboxResponse(BaseModel):
    unread_count: int
    items: list[NotificationResponse]


class MessageContactResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    role_label: str
    school_id: uuid.UUID
    school_name: str


class DirectMessageCreateRequest(BaseModel):
    school_id: uuid.UUID
    recipient_user_id: uuid.UUID
    body: str = Field(min_length=1, max_length=4000)


class DirectMessageResponse(BaseModel):
    id: uuid.UUID
    school_id: uuid.UUID
    sender_user_id: uuid.UUID
    sender_name: str | None = None
    recipient_user_id: uuid.UUID
    recipient_name: str | None = None
    body: str
    is_read: bool
    created_at: datetime


def _to_ann_response(a: SchoolAnnouncement) -> AnnouncementResponse:
    return AnnouncementResponse(
        id=a.id,
        school_id=a.school_id,
        school_name=a.school.name if a.school else None,
        author_user_id=a.author_user_id,
        author_name=a.author.full_name if a.author else None,
        title=a.title,
        body=a.body,
        audience=a.audience,
        is_pinned=a.is_pinned,
        event_date=a.event_date,
        created_at=a.created_at,
    )


def _to_msg_response(m: DirectMessage) -> DirectMessageResponse:
    return DirectMessageResponse(
        id=m.id,
        school_id=m.school_id,
        sender_user_id=m.sender_user_id,
        sender_name=m.sender.full_name if m.sender else None,
        recipient_user_id=m.recipient_user_id,
        recipient_name=m.recipient.full_name if m.recipient else None,
        body=m.body,
        is_read=m.is_read,
        created_at=m.created_at,
    )


@router.post(
    "/schools/{school_id}/announcements",
    response_model=AnnouncementResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Post a school announcement or calendar event (School Admin or Teacher)",
)
def create_announcement_endpoint(
    payload: AnnouncementCreateRequest,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> AnnouncementResponse:
    ann = SchoolAnnouncement(
        school_id=school_auth.school.id,
        author_user_id=school_auth.user.id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        audience=payload.audience,
        is_pinned=payload.is_pinned,
        event_date=payload.event_date,
    )
    db.add(ann)
    db.flush()

    # Fan out in-app notifications to target audience (capped at 200 per post)
    recipient_ids: set[uuid.UUID] = set()
    if payload.audience in {"all", "teachers", "students"}:
        role_filter = (
            ("teacher",)
            if payload.audience == "teachers"
            else ("student",)
            if payload.audience == "students"
            else ("school_admin", "teacher", "student")
        )
        m_ids = list(
            db.scalars(
                select(SchoolMembership.user_id).where(
                    SchoolMembership.school_id == school_auth.school.id,
                    SchoolMembership.status == "active",
                    SchoolMembership.role.in_(role_filter),
                ).limit(200)
            ).all()
        )
        recipient_ids.update(m_ids)
    if payload.audience in {"all", "parents"}:
        p_ids = list(
            db.scalars(
                select(GuardianLink.parent_user_id).where(
                    GuardianLink.school_id == school_auth.school.id,
                    GuardianLink.status == "approved",
                    GuardianLink.parent_user_id.is_not(None),
                ).limit(200)
            ).all()
        )
        recipient_ids.update(pid for pid in p_ids if pid is not None)

    recipient_ids.discard(school_auth.user.id)
    for uid in recipient_ids:
        db.add(
            Notification(
                school_id=school_auth.school.id,
                user_id=uid,
                title=ann.title,
                body=ann.body[:240],
                link_url="/announcements",
            )
        )

    record_audit_event(
        db,
        action="announcement.created",
        target_type="school_announcement",
        target_id=ann.id,
        actor_user_id=school_auth.user.id,
        school_id=school_auth.school.id,
        metadata={"audience": ann.audience, "event_date": str(ann.event_date)},
    )
    db.commit()
    db.refresh(ann)
    return _to_ann_response(ann)


@router.get(
    "/me/announcements",
    response_model=PaginatedResponse[AnnouncementResponse],
    summary="List school announcements & calendar events visible to the signed-in user",
)
def list_my_announcements_endpoint(
    calendar_only: bool = Query(default=False),
    pagination: PaginationParams = Depends(get_pagination_params),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> PaginatedResponse[AnnouncementResponse]:
    memberships = list(
        db.scalars(
            select(SchoolMembership).where(
                SchoolMembership.user_id == auth.user.id,
                SchoolMembership.status == "active",
            )
        ).all()
    )
    parent_links = list(
        db.scalars(
            select(GuardianLink).where(
                GuardianLink.parent_user_id == auth.user.id,
                GuardianLink.status == "approved",
            )
        ).all()
    )

    school_ids: set[uuid.UUID] = {m.school_id for m in memberships} | {
        l.school_id for l in parent_links
    }
    if not school_ids:
        return build_paginated_response([], total=0, pagination=pagination)

    allowed_audiences = {"all"}
    for m in memberships:
        if m.role == "school_admin":
            allowed_audiences.update({"teachers", "students", "parents"})
        elif m.role == "teacher":
            allowed_audiences.add("teachers")
        elif m.role == "student":
            allowed_audiences.add("students")
    if parent_links:
        allowed_audiences.add("parents")

    stmt = select(SchoolAnnouncement).where(
        SchoolAnnouncement.school_id.in_(school_ids),
        SchoolAnnouncement.audience.in_(allowed_audiences),
    )
    if calendar_only:
        stmt = stmt.where(SchoolAnnouncement.event_date.is_not(None))
    stmt = stmt.order_by(
        SchoolAnnouncement.is_pinned.desc(),
        SchoolAnnouncement.event_date.asc().nullslast(),
        SchoolAnnouncement.created_at.desc(),
    )
    rows, total = count_and_paginate_scalars(
        db, stmt, offset=pagination.offset, limit=pagination.page_size
    )
    return build_paginated_response(
        [_to_ann_response(a) for a in rows], total=total, pagination=pagination
    )


@router.delete(
    "/schools/{school_id}/announcements/{announcement_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a school announcement (School Admin or Author)",
)
def delete_announcement_endpoint(
    announcement_id: uuid.UUID,
    school_auth: SchoolAuthContext = Depends(require_school_staff),
    db: Session = Depends(get_db),
) -> Response:
    ann = db.scalar(
        select(SchoolAnnouncement).where(
            SchoolAnnouncement.id == announcement_id,
            SchoolAnnouncement.school_id == school_auth.school.id,
        )
    )
    if ann is None:
        raise AppError(404, "ANNOUNCEMENT_NOT_FOUND", "Announcement not found.")
    if (
        school_auth.membership.role != "school_admin"
        and ann.author_user_id != school_auth.user.id
    ):
        raise AppError(403, "FORBIDDEN", "Only School Admins or the author can delete this notice.")
    db.delete(ann)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/me/notifications",
    response_model=NotificationInboxResponse,
    summary="Get signed-in user's recent in-app notifications and unread count",
)
def list_my_notifications_endpoint(
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> NotificationInboxResponse:
    rows = list(
        db.scalars(
            select(Notification)
            .where(Notification.user_id == auth.user.id)
            .order_by(Notification.created_at.desc())
            .limit(30)
        ).all()
    )
    unread = sum(1 for n in rows if not n.is_read)
    return NotificationInboxResponse(
        unread_count=unread,
        items=[NotificationResponse.model_validate(n) for n in rows],
    )


@router.post(
    "/me/notifications/mark-read",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Mark all in-app notifications as read for the signed-in user",
)
def mark_notifications_read_endpoint(
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> Response:
    unread_rows = list(
        db.scalars(
            select(Notification).where(
                Notification.user_id == auth.user.id,
                Notification.is_read.is_(False),
            )
        ).all()
    )
    for n in unread_rows:
        n.is_read = True
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _get_authorized_contacts(
    db: Session, *, user_id: uuid.UUID
) -> list[MessageContactResponse]:
    contacts: dict[tuple[uuid.UUID, uuid.UUID], MessageContactResponse] = {}

    memberships = list(
        db.scalars(
            select(SchoolMembership).where(
                SchoolMembership.user_id == user_id,
                SchoolMembership.status == "active",
            )
        ).all()
    )
    for m in memberships:
        sname = m.school.name if m.school else "School"
        if m.role in {"school_admin", "teacher"}:
            # School staff can message approved parents & colleagues in their school
            links = list(
                db.scalars(
                    select(GuardianLink).where(
                        GuardianLink.school_id == m.school_id,
                        GuardianLink.status == "approved",
                        GuardianLink.parent_user_id.is_not(None),
                    )
                ).all()
            )
            for l in links:
                if l.parent_user_id and l.parent_user_id != user_id:
                    student_name = l.student.full_name if l.student else "Student"
                    contacts[(m.school_id, l.parent_user_id)] = MessageContactResponse(
                        user_id=l.parent_user_id,
                        full_name=l.guardian_full_name,
                        role_label=f"Parent of {student_name}",
                        school_id=m.school_id,
                        school_name=sname,
                    )
            staff = list(
                db.scalars(
                    select(SchoolMembership).where(
                        SchoolMembership.school_id == m.school_id,
                        SchoolMembership.status == "active",
                        SchoolMembership.role.in_(("school_admin", "teacher")),
                        SchoolMembership.user_id != user_id,
                    )
                ).all()
            )
            for sm in staff:
                if sm.user:
                    contacts[(m.school_id, sm.user_id)] = MessageContactResponse(
                        user_id=sm.user_id,
                        full_name=sm.user.full_name,
                        role_label=sm.role.replace("_", " ").title(),
                        school_id=m.school_id,
                        school_name=sname,
                    )

    # Approved parents can message teachers assigned to their child's class & school admins
    parent_links = list(
        db.scalars(
            select(GuardianLink).where(
                GuardianLink.parent_user_id == user_id,
                GuardianLink.status == "approved",
            )
        ).all()
    )
    for l in parent_links:
        sname = l.school.name if l.school else "School"
        enr = db.scalar(
            select(Enrollment)
            .where(
                Enrollment.school_id == l.school_id,
                Enrollment.student_user_id == l.student_user_id,
                Enrollment.status == "active",
            )
            .limit(1)
        )
        if enr is not None:
            offerings = list(
                db.scalars(
                    select(SubjectOffering).where(
                        SubjectOffering.school_id == l.school_id,
                        SubjectOffering.class_group_id == enr.class_group_id,
                    )
                ).all()
            )
            off_ids = [o.id for o in offerings]
            if off_ids:
                ots = list(
                    db.scalars(
                        select(OfferingTeacher).where(
                            OfferingTeacher.subject_offering_id.in_(off_ids)
                        )
                    ).all()
                )
                for ot in ots:
                    t_user = db.get(User, ot.teacher_user_id)
                    if t_user and t_user.id != user_id:
                        contacts[(l.school_id, t_user.id)] = MessageContactResponse(
                            user_id=t_user.id,
                            full_name=t_user.full_name,
                            role_label="Teacher",
                            school_id=l.school_id,
                            school_name=sname,
                        )
        admins = list(
            db.scalars(
                select(SchoolMembership).where(
                    SchoolMembership.school_id == l.school_id,
                    SchoolMembership.role == "school_admin",
                    SchoolMembership.status == "active",
                )
            ).all()
        )
        for adm in admins:
            if adm.user and adm.user_id != user_id:
                contacts[(l.school_id, adm.user_id)] = MessageContactResponse(
                    user_id=adm.user_id,
                    full_name=adm.user.full_name,
                    role_label="School Admin",
                    school_id=l.school_id,
                    school_name=sname,
                )

    return sorted(contacts.values(), key=lambda c: c.full_name.lower())


@router.get(
    "/me/messages/contacts",
    response_model=list[MessageContactResponse],
    summary="List authorized Parent-Teacher messaging contacts",
)
def list_message_contacts_endpoint(
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> list[MessageContactResponse]:
    return _get_authorized_contacts(db, user_id=auth.user.id)


@router.get(
    "/me/messages",
    response_model=list[DirectMessageResponse],
    summary="Get audited message thread with an authorized contact",
)
def list_thread_messages_endpoint(
    peer_user_id: uuid.UUID = Query(...),
    school_id: uuid.UUID = Query(...),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> list[DirectMessageResponse]:
    rows = list(
        db.scalars(
            select(DirectMessage)
            .where(
                DirectMessage.school_id == school_id,
                or_(
                    (DirectMessage.sender_user_id == auth.user.id)
                    & (DirectMessage.recipient_user_id == peer_user_id),
                    (DirectMessage.sender_user_id == peer_user_id)
                    & (DirectMessage.recipient_user_id == auth.user.id),
                ),
            )
            .order_by(DirectMessage.created_at.asc())
            .limit(100)
        ).all()
    )
    dirty = False
    for m in rows:
        if m.recipient_user_id == auth.user.id and not m.is_read:
            m.is_read = True
            dirty = True
    if dirty:
        db.commit()
    return [_to_msg_response(m) for m in rows]


@router.post(
    "/me/messages",
    response_model=DirectMessageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send an audited message to an authorized parent, teacher, or school admin",
)
def send_direct_message_endpoint(
    payload: DirectMessageCreateRequest,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
) -> DirectMessageResponse:
    contacts = _get_authorized_contacts(db, user_id=auth.user.id)
    allowed = any(
        c.user_id == payload.recipient_user_id and c.school_id == payload.school_id
        for c in contacts
    )
    if not allowed:
        raise AppError(
            403,
            "FORBIDDEN",
            "You can only message authorized teachers, school admins, or approved parents in your school.",
        )

    msg = DirectMessage(
        school_id=payload.school_id,
        sender_user_id=auth.user.id,
        recipient_user_id=payload.recipient_user_id,
        body=payload.body.strip(),
    )
    db.add(msg)
    db.flush()

    db.add(
        Notification(
            school_id=payload.school_id,
            user_id=payload.recipient_user_id,
            title=f"New message from {auth.user.full_name}",
            body=msg.body[:200],
            link_url="/messages",
        )
    )
    record_audit_event(
        db,
        action="direct_message.sent",
        target_type="direct_message",
        target_id=msg.id,
        actor_user_id=auth.user.id,
        school_id=payload.school_id,
        metadata={"recipient_user_id": str(payload.recipient_user_id)},
    )
    db.commit()
    db.refresh(msg)
    return _to_msg_response(msg)
