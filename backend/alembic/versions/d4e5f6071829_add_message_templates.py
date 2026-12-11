"""Add editable LINE message templates.

Revision ID: d4e5f6071829
Revises: c3d4e5f60718
"""

import sqlalchemy as sa
from alembic import op

revision = "d4e5f6071829"
down_revision = "c3d4e5f60718"


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("message_templates"):
        return
    op.create_table(
        "message_templates",
        sa.Column("template_key", sa.String(length=80), nullable=False),
        sa.Column("content", sa.UnicodeText(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("template_key"),
    )
    op.create_index("ix_message_templates_template_key", "message_templates", ["template_key"])


def downgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("message_templates"):
        return
    op.drop_index("ix_message_templates_template_key", table_name="message_templates")
    op.drop_table("message_templates")
