"""Add lesson_completions, live_class_sessions, library_resources, and behavior_records.

Revision ID: 0024_campus_and_academic_tools
Revises: 0023_communications_suite
Create Date: 2026-12-03 15:05:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0024_campus_and_academic_tools"
down_revision = "0023_communications_suite"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "lesson_completions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("schools.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lesson_id", sa.Uuid(), sa.ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("lesson_id", "student_user_id", name="uq_lesson_student_completion"),
    )
    op.create_index("ix_lesson_completions_school_id", "lesson_completions", ["school_id"])

    op.create_table(
        "live_class_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("schools.id", ondelete="CASCADE"), nullable=False),
        sa.Column("subject_offering_id", sa.Uuid(), sa.ForeignKey("subject_offerings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("meeting_url", sa.String(500), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="45"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_live_class_sessions_school_id", "live_class_sessions", ["school_id"])

    op.create_table(
        "library_resources",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("schools.id", ondelete="CASCADE"), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("category", sa.String(40), nullable=False, server_default="past_question"),
        sa.Column("subject_label", sa.String(100), nullable=True),
        sa.Column("level_label", sa.String(80), nullable=True),
        sa.Column("resource_url", sa.String(500), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_library_resources_school_id", "library_resources", ["school_id"])

    op.create_table(
        "behavior_records",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("school_id", sa.Uuid(), sa.ForeignKey("schools.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recorded_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("record_type", sa.String(20), nullable=False, server_default="merit"),
        sa.Column("badge_label", sa.String(100), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_behavior_records_school_id", "behavior_records", ["school_id"])
    op.create_index("ix_behavior_records_student_user_id", "behavior_records", ["student_user_id"])

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.lesson_completions ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.live_class_sessions ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.library_resources ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.behavior_records ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    op.drop_table("behavior_records")
    op.drop_table("library_resources")
    op.drop_table("live_class_sessions")
    op.drop_table("lesson_completions")
