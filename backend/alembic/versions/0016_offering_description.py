"""Add optional description to subject_offerings.

Revision ID: 0016_offering_description
Revises: 0015_course_modules
Create Date: 2026-12-01
"""

from alembic import op
import sqlalchemy as sa

revision = "0016_offering_description"
down_revision = "0015_course_modules"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "subject_offerings",
        sa.Column("description", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("subject_offerings", "description")
