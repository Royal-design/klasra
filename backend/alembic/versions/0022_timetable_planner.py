"""Add timetable_periods, timetable_entries, and exam_timetable_entries tables.

Revision ID: 0022_timetable_planner
Revises: 0021_report_cards
Create Date: 2026-12-03 14:45:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0022_timetable_planner"
down_revision = "0021_report_cards"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "timetable_periods",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("label", sa.String(60), nullable=False),
        sa.Column("start_time", sa.String(10), nullable=False),
        sa.Column("end_time", sa.String(10), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_break", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_timetable_periods_school_id", "timetable_periods", ["school_id"])

    op.create_table(
        "timetable_entries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "class_group_id",
            sa.Uuid(),
            sa.ForeignKey("class_groups.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "period_id",
            sa.Uuid(),
            sa.ForeignKey("timetable_periods.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column(
            "subject_offering_id",
            sa.Uuid(),
            sa.ForeignKey("subject_offerings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "teacher_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("room_label", sa.String(80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "school_id",
            "class_group_id",
            "period_id",
            "day_of_week",
            name="uq_timetable_class_slot",
        ),
    )
    op.create_index("ix_timetable_entries_school_id", "timetable_entries", ["school_id"])
    op.create_index("ix_timetable_entries_class_group_id", "timetable_entries", ["class_group_id"])
    op.create_index("ix_timetable_entries_teacher_user_id", "timetable_entries", ["teacher_user_id"])

    op.create_table(
        "exam_timetable_entries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "class_group_id",
            sa.Uuid(),
            sa.ForeignKey("class_groups.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("subject_name", sa.String(150), nullable=False),
        sa.Column("exam_date", sa.Date(), nullable=False),
        sa.Column("start_time", sa.String(10), nullable=False),
        sa.Column("end_time", sa.String(10), nullable=False),
        sa.Column("hall_name", sa.String(100), nullable=True),
        sa.Column("invigilator_name", sa.String(150), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_exam_timetable_school_id", "exam_timetable_entries", ["school_id"])
    op.create_index("ix_exam_timetable_class_group_id", "exam_timetable_entries", ["class_group_id"])

    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.timetable_periods ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;")
        op.execute("ALTER TABLE public.exam_timetable_entries ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    op.drop_table("exam_timetable_entries")
    op.drop_table("timetable_entries")
    op.drop_table("timetable_periods")
