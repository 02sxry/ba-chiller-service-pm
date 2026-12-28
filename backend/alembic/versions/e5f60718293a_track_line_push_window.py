"""Track the first attempt for LINE retry-key expiry."""

import sqlalchemy as sa
from alembic import op

revision = "e5f60718293a"
down_revision = "d4e5f6071829"
branch_labels = None
depends_on = None


def upgrade() -> None:
    context = op.get_context()
    if context.dialect.name == "mssql":
        op.execute(
            "IF COL_LENGTH('notification_jobs', 'first_push_at') IS NULL "
            "ALTER TABLE notification_jobs ADD first_push_at DATETIMEOFFSET NULL"
        )
        return
    # The initial revision creates tables from current metadata on a fresh database.
    if not context.as_sql and any(
        column["name"] == "first_push_at" for column in sa.inspect(op.get_bind()).get_columns("notification_jobs")
    ):
        return
    op.add_column("notification_jobs", sa.Column("first_push_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("notification_jobs", "first_push_at")
