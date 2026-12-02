"""Add optional assessment_id to stored_files for exam papers and diagrams.

Revision ID: 0019_assessment_attachments
Revises: 0018_staff_invite_offerings
Create Date: 2026-12-02 15:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0019_assessment_attachments"
down_revision = "0018_staff_invite_offerings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "stored_files",
        sa.Column("assessment_id", sa.Uuid(), nullable=True),
    )
    op.create_foreign_key(
        "fk_stored_files_assessment_id",
        "stored_files",
        "assessments",
        ["assessment_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(
        "ix_stored_files_assessment_id",
        "stored_files",
        ["assessment_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_stored_files_assessment_id", table_name="stored_files")
    op.drop_constraint(
        "fk_stored_files_assessment_id", "stored_files", type_="foreignkey"
    )
    op.drop_column("stored_files", "assessment_id")
