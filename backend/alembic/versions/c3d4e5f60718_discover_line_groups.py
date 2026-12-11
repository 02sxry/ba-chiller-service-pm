"""Store LINE groups observed through verified webhooks.

Revision ID: c3d4e5f60718
Revises: a1c2d3e4f570
"""

import sqlalchemy as sa
from alembic import op

revision = "c3d4e5f60718"
down_revision = "a1c2d3e4f570"


def upgrade() -> None:
    # The original base migration calls Base.metadata.create_all(), which may
    # already create newer tables on a brand-new installation.
    if sa.inspect(op.get_bind()).has_table("discovered_line_groups"):
        return
    op.create_table(
        "discovered_line_groups",
        sa.Column("line_group_id", sa.String(length=255), nullable=False),
        sa.Column("group_name", sa.Unicode(length=255), nullable=True),
        sa.Column("picture_url", sa.String(length=1000), nullable=True),
        sa.Column("last_event_type", sa.String(length=50), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("line_group_id"),
    )
    op.create_index("ix_discovered_line_groups_line_group_id", "discovered_line_groups", ["line_group_id"])


def downgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("discovered_line_groups"):
        return
    op.drop_index("ix_discovered_line_groups_line_group_id", table_name="discovered_line_groups")
    op.drop_table("discovered_line_groups")
