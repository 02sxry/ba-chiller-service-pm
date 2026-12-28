from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import httpx

from app import worker
from app.core.config import Settings
from app.domain.enums import NotificationStatus
from app.domain.models import Hospital, LineGroupMapping, NotificationJob
from app.integrations.line import LineMessagingApiProvider


def test_outbox_reuses_retry_key_after_timeout_and_checks_group_binding(db, monkeypatch) -> None:
    settings = Settings(
        _env_file=None, notifications_enabled=True, notification_kill_switch=False,
        line_channel_access_token="test-token",
    )
    hospital = Hospital(hospital_code="LINE-TEST", hospital_name="โรงพยาบาลจำลอง")
    db.add(hospital)
    db.flush()
    db.add(LineGroupMapping(line_group_id="simulation", hospital_id=hospital.id, group_type="HOSPITAL"))

    @contextmanager
    def transaction():
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise

    def queue(key, group, payload, **kwargs):
        job = NotificationJob(
            idempotency_key=key, kind="LINE_TEXT_REPLY", destination_id=group, payload=payload, **kwargs,
        )
        db.add(job)
        db.flush()
        return job

    accepted = {}
    deliveries = []

    def line(request):
        retry_key = request.headers["X-Line-Retry-Key"]
        deliveries.append(retry_key)
        if retry_key in accepted:
            return httpx.Response(409, headers={"X-Line-Accepted-Request-Id": accepted[retry_key]})
        accepted[retry_key] = "simulation-request"
        raise httpx.ReadTimeout("response lost after accepting message", request=request)

    with httpx.Client(transport=httpx.MockTransport(line)) as client:
        provider = LineMessagingApiProvider(settings, client=client)
        monkeypatch.setattr(worker, "SessionLocal", SimpleNamespace(begin=transaction))
        monkeypatch.setattr(worker, "get_settings", lambda: settings)
        monkeypatch.setattr(worker, "build_line_provider", lambda _: provider)

        welcome = queue("simulation-welcome", "unknown", {"text": "ยินดีต้อนรับ", "source": "LINE_GROUP_JOIN"})
        assert not worker._send_job(welcome.id, settings, provider)
        assert welcome.status == NotificationStatus.REVIEW_REQUIRED
        settings.line_destination_allowlist = "simulation"
        assert not worker._send_job(welcome.id, settings, provider)
        wrong = queue("simulation-wrong", "simulation", {"text": "ผิดโรงพยาบาล", "hospital_id": "wrong"})
        assert not worker._send_job(wrong.id, settings, provider)
        assert wrong.status == NotificationStatus.REVIEW_REQUIRED
        assert deliveries == []

        payload = {"text": "ได้รับวันที่เสนอใหม่แล้ว", "hospital_id": str(hospital.id)}
        job = queue("simulation-retry", "simulation", payload)
        assert worker._send_job(job.id, settings, provider)
        assert job.status == NotificationStatus.PENDING and job.first_push_at is not None
        job.available_at = datetime.now(UTC)
        db.commit()
        assert worker._send_job(job.id, settings, provider)
        assert job.status == NotificationStatus.ACCEPTED
        assert job.provider_message_id == "simulation-request"
        assert deliveries == [str(job.id), str(job.id)]
        assert len(accepted) == 1
        assert not worker._send_job(job.id, settings, provider)

        expired = queue("simulation-expired", "simulation", payload, first_push_at=datetime.now(UTC) - timedelta(hours=24))
        assert not worker._send_job(expired.id, settings, provider)
        assert expired.status == NotificationStatus.REVIEW_REQUIRED
        assert len(deliveries) == 2
