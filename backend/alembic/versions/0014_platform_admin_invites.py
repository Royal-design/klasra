"""Add platform_admin_invitations table.

Revision ID: 0014_platform_admin_invites
Revises: 0013_class_group_level_uq
Create Date: 2026-11-30 15:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_platform_admin_invites"
down_revision: str | None = "0013_class_group_level_uq"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "platform_admin_invitations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=200), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("invited_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["invited_by_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index(
        "ix_platform_admin_invitations_email",
        "platform_admin_invitations",
        ["email"],
    )
    op.create_index(
        "ix_platform_admin_invitations_token_hash",
        "platform_admin_invitations",
        ["token_hash"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_platform_admin_invitations_token_hash",
        table_name="platform_admin_invitations",
    )
    op.drop_index(
        "ix_platform_admin_invitations_email",
        table_name="platform_admin_invitations",
    )
    op.drop_table("platform_admin_invitations")
