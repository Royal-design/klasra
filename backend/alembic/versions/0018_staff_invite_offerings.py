"""Add optional subject_offering_ids_json to staff_invitations.

Revision ID: 0018_staff_invite_offerings
Revises: 0017_invite_class_group
Create Date: 2026-12-01
"""

from alembic import op
import sqlalchemy as sa

revision = "0018_staff_invite_offerings"
down_revision = "0017_invite_class_group"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "staff_invitations",
        sa.Column("subject_offering_ids_json", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("staff_invitations", "subject_offering_ids_json")
