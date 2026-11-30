"""Add course_modules table and optional module_id on lessons, assignments, assessments.

Revision ID: 0015_course_modules
Revises: 0014_platform_admin_invites
Create Date: 2026-11-30 15:50:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015_course_modules"
down_revision: str | None = "0014_platform_admin_invites"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "course_modules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("school_id", sa.Uuid(), nullable=False),
        sa.Column("subject_offering_id", sa.Uuid(), nullable=False),
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["subject_offering_id"], ["subject_offerings.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["created_by_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_course_modules_school_id", "course_modules", ["school_id"])
    op.create_index(
        "ix_course_modules_subject_offering_id",
        "course_modules",
        ["subject_offering_id"],
    )

    for table in ("lessons", "assignments", "assessments"):
        op.add_column(table, sa.Column("module_id", sa.Uuid(), nullable=True))
        op.create_foreign_key(
            f"fk_{table}_module_id",
            table,
            "course_modules",
            ["module_id"],
            ["id"],
            ondelete="SET NULL",
        )
        op.create_index(f"ix_{table}_module_id", table, ["module_id"])


def downgrade() -> None:
    for table in ("assessments", "assignments", "lessons"):
        op.drop_index(f"ix_{table}_module_id", table_name=table)
        op.drop_constraint(f"fk_{table}_module_id", table, type_="foreignkey")
        op.drop_column(table, "module_id")

    op.drop_index("ix_course_modules_subject_offering_id", table_name="course_modules")
    op.drop_index("ix_course_modules_school_id", table_name="course_modules")
    op.drop_table("course_modules")
