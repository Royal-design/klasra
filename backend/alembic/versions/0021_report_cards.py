"""Add report_card_remarks table for term report cards & affective ratings.

Revision ID: 0021_report_cards
Revises: 0020_pro_cbt_features
Create Date: 2026-12-03 14:40:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0021_report_cards"
down_revision = "0020_pro_cbt_features"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "report_card_remarks",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "school_id",
            sa.Uuid(),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "term_id",
            sa.Uuid(),
            sa.ForeignKey("terms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "student_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("class_teacher_remark", sa.Text(), nullable=True),
        sa.Column("principal_remark", sa.Text(), nullable=True),
        sa.Column("affective_ratings", sa.JSON(), nullable=False),
        sa.Column(
            "updated_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "school_id",
            "term_id",
            "student_user_id",
            name="uq_report_card_remark_student_term",
        ),
    )
    op.create_index(
        "ix_report_card_remarks_school_id", "report_card_remarks", ["school_id"]
    )
    op.create_index(
        "ix_report_card_remarks_term_id", "report_card_remarks", ["term_id"]
    )
    op.create_index(
        "ix_report_card_remarks_student_user_id",
        "report_card_remarks",
        ["student_user_id"],
    )
    if op.get_bind().dialect.name == "postgresql":
        op.execute("ALTER TABLE public.report_card_remarks ENABLE ROW LEVEL SECURITY;")


def downgrade() -> None:
    op.drop_index("ix_report_card_remarks_student_user_id", table_name="report_card_remarks")
    op.drop_index("ix_report_card_remarks_term_id", table_name="report_card_remarks")
    op.drop_index("ix_report_card_remarks_school_id", table_name="report_card_remarks")
    op.drop_table("report_card_remarks")
