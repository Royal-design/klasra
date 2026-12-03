"""Add Pro CBT fields (proctoring, calculator, tab switch tracking).

Revision ID: 0020_pro_cbt_features
Revises: 0019_assessment_attachments
Create Date: 2026-12-03 14:20:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0020_pro_cbt_features"
down_revision = "0019_assessment_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "assessments",
        sa.Column(
            "enable_proctoring",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "assessments",
        sa.Column("max_tab_switches", sa.Integer(), nullable=True),
    )
    op.add_column(
        "assessments",
        sa.Column(
            "allow_calculator",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column(
            "tab_switch_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )


def downgrade() -> None:
    op.drop_column("assessment_attempts", "tab_switch_count")
    op.drop_column("assessments", "allow_calculator")
    op.drop_column("assessments", "max_tab_switches")
    op.drop_column("assessments", "enable_proctoring")
