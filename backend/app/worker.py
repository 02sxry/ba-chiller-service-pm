import time
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import SessionLocal, lock_query
from app.domain.enums import NotificationStatus
from app.domain.models import NotificationJob
from app.integrations.line import build_flex_message, build_line_provider, build_text_message

log = structlog.get_logger()


def process_once() -> int:
    settings = get_settings()
    provider = build_line_provider(settings)
    processed = 0
    with SessionLocal.begin() as db:
        jobs_query = select(NotificationJob).where(
            NotificationJob.status == NotificationStatus.PENDING, NotificationJob.available_at <= datetime.now(UTC)
        )
        jobs = db.scalars(lock_query(jobs_query, NotificationJob, db, skip_locked=True).limit(20)).all()
        for job in jobs:
            job.status = NotificationStatus.SENDING
            job.attempts += 1
            if not settings.notifications_enabled or settings.notification_kill_switch:
                job.status = NotificationStatus.REVIEW_REQUIRED
                job.last_error = "การส่ง notification ถูกปิดตามค่าเริ่มต้น"
                continue
            is_verified_join_welcome = (
                job.kind == "LINE_TEXT_REPLY"
                and job.payload.get("source") == "LINE_GROUP_JOIN"
            )
            if settings.line_allowlist and job.destination_id not in settings.line_allowlist and not is_verified_join_welcome:
                job.status = NotificationStatus.REVIEW_REQUIRED
                job.last_error = "ปลายทางไม่อยู่ใน allowlist"
                continue
            message = build_text_message(job.payload.get("custom_message") or job.payload["text"]) if job.kind == "LINE_TEXT_REPLY" else build_flex_message(job.kind, job.payload)
            result = provider.push(job.destination_id, message)
            if result.accepted:
                job.status = NotificationStatus.ACCEPTED
                job.provider_message_id = result.provider_message_id
            else:
                job.status = NotificationStatus.FAILED if job.attempts >= 5 else NotificationStatus.PENDING
                job.last_error = result.error
                job.available_at = datetime.now(UTC) + timedelta(minutes=2 ** job.attempts)
            processed += 1
    return processed


def main() -> None:
    settings = get_settings()
    while True:
        try:
            process_once()
        except Exception as exc:
            log.exception("worker_cycle_failed", error_type=type(exc).__name__)
        time.sleep(settings.worker_poll_seconds)


if __name__ == "__main__":
    main()

