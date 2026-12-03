"""Add school_announcements, notifications, and direct_messages tables.

Revision ID: 0023_communications_suite
Revises: 0022_timetable_planner
Create Date: 2026-12-03 14:55:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0023_communications_suite"
down_revision = "0022_timetable_planner"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "school_announcements",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "author_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("audience", sa.String(30), nullable=False, server_default="all"),
        sa.Column("is_pinned", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("event_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_school_announcements_school_id", "school_announcements", ["school_id"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("link_url", sa.String(300), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])

    op.create_table(
        "direct_messages",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recipient_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_direct_messages_school_id", "direct_messages", ["school_id"])
    op.create_index("ix_direct_messages_sender_user_id", "direct_messages", ["sender_user_id"])
    op.create_index("ix_direct_messages_recipient_user_id", "direct_messages", ["recipient_user_id"])

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.school_announcements ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    op.drop_table("direct_messages")
    op.drop_table("notifications")
    op.drop_table("school_announcements")
