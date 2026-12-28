import time
import uuid
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import SessionLocal, bool_filter, lock_query
from app.domain.enums import AppointmentStatus, NotificationStatus
from app.domain.models import Appointment, LineGroupMapping, NotificationJob
from app.integrations.line import LineProvider, build_flex_message, build_line_provider, build_text_message

log = structlog.get_logger()


def _send_block_reason(db: Session, job: NotificationJob, settings: Settings) -> str | None:
    if not settings.notifications_enabled or settings.notification_kill_switch:
        return "การส่ง notification ถูกปิด"
    if settings.app_env == "production" and not settings.line_channel_access_token:
        return "ยังไม่ได้ตั้ง LINE channel access token สำหรับ production"
    if job.destination_id not in settings.line_allowlist:
        return "ปลายทางไม่อยู่ใน allowlist"
    if job.payload.get("source") == "LINE_GROUP_JOIN" and job.kind == "LINE_TEXT_REPLY" and not job.appointment_id:
        return None
    mapping = db.scalar(lock_query(select(LineGroupMapping).where(
        LineGroupMapping.line_group_id == job.destination_id,
        LineGroupMapping.group_type == "HOSPITAL",
        bool_filter(LineGroupMapping.active, True),
    ), LineGroupMapping, db))
    if not mapping or not mapping.hospital_id:
        return "ปลายทางไม่ได้ผูกกับโรงพยาบาลที่ใช้งานอยู่"
    if job.appointment_id:
        appointment = db.get(Appointment, job.appointment_id)
        if not appointment or appointment.hospital_id != mapping.hospital_id:
            return "กลุ่ม LINE ไม่ตรงกับโรงพยาบาลของนัด"
        if appointment.current_revision_id != job.revision_id or appointment.status == AppointmentStatus.CANCELLED:
            return "นัดหมายถูกยกเลิกหรือมีวันนัดฉบับใหม่แล้ว"
    elif job.payload.get("hospital_id") != str(mapping.hospital_id):
        return "ข้อความไม่มีโรงพยาบาลที่ตรงกับกลุ่ม LINE ปัจจุบัน"
    return None


def _pending_job(db: Session, job_id: uuid.UUID) -> NotificationJob | None:
    return db.scalar(lock_query(select(NotificationJob).where(
        NotificationJob.id == job_id,
        NotificationJob.status == NotificationStatus.PENDING,
        NotificationJob.available_at <= datetime.now(UTC),
    ), NotificationJob, db, skip_locked=True))


def _needs_review(job: NotificationJob, reason: str) -> None:
    job.status = NotificationStatus.REVIEW_REQUIRED
    job.last_error = reason


def _send_job(job_id: uuid.UUID, settings: Settings, provider: LineProvider) -> bool:
    # Commit the retry window before any HTTP call, even if the worker later crashes.
    with SessionLocal.begin() as db:
        job = _pending_job(db, job_id)
        if not job:
            return False
        reason = _send_block_reason(db, job, settings)
        if reason:
            _needs_review(job, reason)
            return False
        if job.first_push_at is None:
            if job.attempts:
                _needs_review(job, "งานเก่าเคยลองส่งโดยไม่มี retry key กรุณาตรวจในกลุ่ม LINE")
                return False
            job.first_push_at = datetime.now(UTC)

    with SessionLocal.begin() as db:
        job = _pending_job(db, job_id)
        if not job:
            return False
        reason = _send_block_reason(db, job, settings)
        if reason:
            _needs_review(job, reason)
            return False
        started = job.first_push_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=UTC)
        # LINE retains retry keys for 24 hours. Stop early to leave a safety margin.
        if datetime.now(UTC) >= started + timedelta(hours=23):
            _needs_review(job, "หมดช่วงเวลาส่งซ้ำอัตโนมัติ กรุณาตรวจในกลุ่ม LINE")
            return False
        if job.kind == "LINE_TEXT_REPLY":
            message = build_text_message(job.payload.get("custom_message") or job.payload["text"])
        else:
            message = build_flex_message(job.kind, job.payload)
        job.attempts += 1
        result = provider.push(job.destination_id, message, retry_key=str(job.id))
        if result.accepted:
            job.status = NotificationStatus.ACCEPTED
            job.provider_message_id = result.provider_message_id
            job.last_error = None
        else:
            job.status = NotificationStatus.FAILED if job.attempts >= 5 else NotificationStatus.PENDING
            job.last_error = result.error
            job.available_at = datetime.now(UTC) + timedelta(minutes=2 ** min(5, job.attempts))
        return True


def process_once() -> int:
    settings = get_settings()
    provider = build_line_provider(settings)
    with SessionLocal.begin() as db:
        jobs_query = select(NotificationJob.id).where(
            NotificationJob.status == NotificationStatus.PENDING, NotificationJob.available_at <= datetime.now(UTC)
        ).order_by(NotificationJob.available_at, NotificationJob.id).limit(20)
        job_ids = db.scalars(jobs_query).all()
    processed = 0
    for job_id in job_ids:
        try:
            processed += _send_job(job_id, settings, provider)
        except Exception:
            log.exception("line_job_failed", job_id=str(job_id))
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

