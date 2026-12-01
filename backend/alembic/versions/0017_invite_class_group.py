"""Add optional class_group_id to student_invites and student_registration_requests.

Revision ID: 0017_invite_class_group
Revises: 0016_offering_description
Create Date: 2026-12-01
"""

from alembic import op
import sqlalchemy as sa

revision = "0017_invite_class_group"
down_revision = "0016_offering_description"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "student_invites",
        sa.Column(
            "class_group_id",
            sa.Uuid(),
            sa.ForeignKey("class_groups.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_student_invites_class_group_id",
        "student_invites",
        ["class_group_id"],
    )

    op.add_column(
        "student_registration_requests",
        sa.Column(
            "class_group_id",
            sa.Uuid(),
            sa.ForeignKey("class_groups.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index(
        "ix_student_registration_requests_class_group_id",
        "student_registration_requests",
        ["class_group_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_student_registration_requests_class_group_id",
        table_name="student_registration_requests",
    )
    op.drop_column("student_registration_requests", "class_group_id")

    op.drop_index(
        "ix_student_invites_class_group_id",
        table_name="student_invites",
    )
    op.drop_column("student_invites", "class_group_id")
