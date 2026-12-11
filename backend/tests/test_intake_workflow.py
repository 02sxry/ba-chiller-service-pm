import base64
import hashlib
import hmac
import json
import uuid
from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token
from app.domain.enums import AppointmentStatus, PlanningMode, Role
from app.domain.models import (
    AnnualPlan,
    DiscoveredLineGroup,
    Equipment,
    Hospital,
    HospitalAlias,
    LineGroupMapping,
    NotificationJob,
    PMSlot,
    RescheduleRequest,
    ScheduleIntake,
    User,
)
from app.domain.schemas import AppointmentApproveRequest
from app.main import app
from app.services.appointments import approve_appointment


def test_signed_technician_intake_can_be_approved_once(db, monkeypatch) -> None:
    secret = "test-line-channel-secret"
    monkeypatch.setattr(get_settings(), "line_channel_secret", secret)
    admin = User(username="uat", email="uat@local.dev", password_hash="unused", display_name="ผู้ตรวจสอบ", role=Role.ADMIN)
    hospital = Hospital(hospital_code="INTAKE-H1", hospital_name="โรงพยาบาลศูนย์รังสีขอนแก่น")
    equipment = Equipment(equipment_code="INTAKE-E1", hospital=hospital, equipment_name="Xstrahl", room_location="ตึก 72 ปี")
    db.add_all([admin, hospital, equipment])
    db.flush()
    plan = AnnualPlan(
        equipment_id=equipment.id, plan_year=2026, annual_frequency=1, planning_mode=PlanningMode.AUTOMATIC,
        start_month=12, planned_months=[12], approved_by_id=admin.id,
    )
    slot = PMSlot(plan=plan, equipment_id=equipment.id, plan_year=2026, planned_month=12)
    db.add_all([
        slot, LineGroupMapping(line_group_id="uat-tech", group_type="TECHNICIAN"),
        LineGroupMapping(line_group_id="uat-hospital", group_type="HOSPITAL", hospital_id=hospital.id),
    ])
    db.flush()

    def override_db():
        yield db

    raw_text = "ขอนแก่นXstrahl 19/12/69"
    body = json.dumps({"events": [{
        "webhookEventId": "uat-tech-event", "type": "message",
        "timestamp": int(datetime(2026, 11, 27, tzinfo=UTC).timestamp() * 1000),
        "source": {"type": "group", "groupId": "uat-tech"},
        "message": {"type": "text", "text": raw_text},
    }]}, ensure_ascii=False).encode()
    signature = base64.b64encode(hmac.new(secret.encode(), body, hashlib.sha256).digest()).decode()
    webhook_headers = {"X-Line-Signature": signature, "Content-Type": "application/json"}
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            webhook = client.post("/api/v1/line/webhook", headers=webhook_headers, content=body)
            assert webhook.json()["actions"][0]["result"] == "TECHNICIAN_INTAKE_PARSED"
            assert db.scalar(select(DiscoveredLineGroup).where(DiscoveredLineGroup.line_group_id == "uat-tech")) is not None
            assert client.post("/api/v1/line/webhook", headers=webhook_headers, content=body).json()["accepted_events"] == 0
            intake, = client.get("/api/v1/intakes", headers=headers).json()
            assert intake["raw_text"] == raw_text
            assert intake["parsed_data"]["proposed_date"] == "2026-12-19"
            assert db.scalar(select(NotificationJob).where(NotificationJob.kind == "APPOINTMENT_PROPOSAL")) is None
            approval_path = f"/api/v1/intakes/{intake['id']}/items/0/approve"
            approval_input = {
                "pm_slot_id": str(slot.id), "scheduled_date": "2026-12-19",
                "hospital_id": str(hospital.id), "equipment_id": str(equipment.id),
                "expected_slot_version": slot.version,
            }
            approved = client.post(approval_path, headers=headers, json=approval_input)
            assert approved.status_code == 201, approved.text
            assert approved.json()["status"] == "PENDING_CONFIRMATION"
            assert client.post(approval_path, headers=headers, json=approval_input).status_code == 409
            assert client.get("/api/v1/intakes", headers=headers).json()[0]["state"] == "CONVERTED_TO_APPOINTMENT"
            calendar, = client.get("/api/v1/appointments", headers=headers).json()
            assert calendar["hospital_name"] == hospital.hospital_name
            assert calendar["scheduled_date"] == "2026-12-19"
            learned_alias = db.scalar(select(HospitalAlias).where(HospitalAlias.hospital_id == hospital.id))
            assert learned_alias.alias == "ขอนแก่น"
            notification = db.scalar(select(NotificationJob).where(NotificationJob.kind == "APPOINTMENT_PROPOSAL"))
            assert notification.destination_id == "uat-hospital"
            assert notification.payload["room_location"] == "ตึก 72 ปี"
            confirm_body = json.dumps({"events": [{
                "webhookEventId": "uat-confirm-event", "type": "postback",
                "source": {"type": "group", "groupId": "uat-hospital"},
                "postback": {"data": notification.payload["actions"]["confirm"]},
            }]}).encode()
            confirm_signature = base64.b64encode(
                hmac.new(secret.encode(), confirm_body, hashlib.sha256).digest()
            ).decode()
            confirmed = client.post(
                "/api/v1/line/webhook",
                headers={"X-Line-Signature": confirm_signature, "Content-Type": "application/json"},
                content=confirm_body,
            )
            assert confirmed.status_code == 200, confirmed.text
            assert confirmed.json()["actions"][0]["result"] == "CONFIRMED"
            assert client.get("/api/v1/appointments", headers=headers).json()[0]["status"] == "CONFIRMED"
            reply = db.scalar(select(NotificationJob).where(
                NotificationJob.idempotency_key == "LINE_POSTBACK_REPLY:uat-confirm-event"
            ))
            assert reply is not None
            assert reply.destination_id == "uat-hospital"
            assert "ยืนยันนัดหมายเรียบร้อย" in reply.payload["text"]
            cannot_delete = client.delete(f"/api/v1/intakes/{intake['id']}/items/0", headers=headers)
            assert cannot_delete.status_code == 409
            created_for_delete = client.post(
                "/api/v1/intakes/text",
                headers=headers,
                json={
                    "source_event_id": "uat-delete-intake",
                    "text": "ขอนแก่น Xstrahl 20/12/69",
                    "received_at": "2026-12-01T06:30:00Z",
                },
            )
            assert created_for_delete.status_code == 201, created_for_delete.text
            intake_to_delete = created_for_delete.json()["id"]
            deleted = client.delete(f"/api/v1/intakes/{intake_to_delete}/items/0", headers=headers)
            assert deleted.status_code == 200, deleted.text
            assert deleted.json() == {"deleted": True, "deleted_intake": True}
            assert db.get(ScheduleIntake, uuid.UUID(intake_to_delete)) is None
    finally:
        app.dependency_overrides.clear()


def test_verified_join_event_discovers_group_and_queues_welcome(db, monkeypatch) -> None:
    secret = "test-line-channel-secret"
    monkeypatch.setattr(get_settings(), "line_channel_secret", secret)

    def override_db():
        yield db

    body = json.dumps({"events": [{
        "webhookEventId": "uat-join-event",
        "type": "join",
        "timestamp": int(datetime.now(UTC).timestamp() * 1000),
        "source": {"type": "group", "groupId": "uat-new-group"},
    }]}).encode()
    signature = base64.b64encode(hmac.new(secret.encode(), body, hashlib.sha256).digest()).decode()
    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/line/webhook",
                headers={"X-Line-Signature": signature, "Content-Type": "application/json"},
                content=body,
            )
            assert response.status_code == 200, response.text
            assert response.json()["actions"] == [{"event_id": "uat-join-event", "result": "WELCOME_QUEUED"}]
            discovered = db.scalar(select(DiscoveredLineGroup).where(
                DiscoveredLineGroup.line_group_id == "uat-new-group"
            ))
            assert discovered is not None
            assert discovered.last_event_type == "join"
            welcome = db.scalar(select(NotificationJob).where(
                NotificationJob.idempotency_key == "LINE_GROUP_WELCOME:uat-join-event"
            ))
            assert welcome is not None
            assert welcome.destination_id == "uat-new-group"
            assert welcome.payload["source"] == "LINE_GROUP_JOIN"
            assert "BA_PMnotification" in welcome.payload["text"]
    finally:
        app.dependency_overrides.clear()


def test_hospital_message_captures_reschedule_date_but_keeps_admin_approval(db, monkeypatch) -> None:
    secret = "test-line-reschedule-secret"
    monkeypatch.setattr(get_settings(), "line_channel_secret", secret)
    admin = User(username="reschedule-admin", email="reschedule@local.dev", password_hash="unused", display_name="Admin", role=Role.ADMIN)
    hospital = Hospital(hospital_code="RES-H1", hospital_name="โรงพยาบาลทดสอบเลื่อนนัด")
    equipment = Equipment(equipment_code="RES-E1", hospital=hospital, equipment_name="Chiller")
    db.add_all([admin, hospital, equipment])
    db.flush()
    plan = AnnualPlan(
        equipment_id=equipment.id,
        plan_year=2026,
        annual_frequency=1,
        planning_mode=PlanningMode.AUTOMATIC,
        start_month=12,
        planned_months=[12],
        approved_by_id=admin.id,
    )
    slot = PMSlot(plan=plan, equipment_id=equipment.id, plan_year=2026, planned_month=12)
    db.add_all([slot, LineGroupMapping(line_group_id="reschedule-hospital", group_type="HOSPITAL", hospital_id=hospital.id)])
    db.flush()
    appointment, token = approve_appointment(
        db,
        AppointmentApproveRequest(
            pm_slot_id=slot.id,
            scheduled_date="2026-12-15",
            hospital_id=hospital.id,
            equipment_id=equipment.id,
            expected_slot_version=slot.version,
        ),
        admin,
    )
    db.flush()

    def override_db():
        yield db

    def send(client: TestClient, event: dict) -> dict:
        body = json.dumps({"events": [event]}, ensure_ascii=False).encode()
        signature = base64.b64encode(hmac.new(secret.encode(), body, hashlib.sha256).digest()).decode()
        response = client.post(
            "/api/v1/line/webhook",
            headers={"X-Line-Signature": signature, "Content-Type": "application/json"},
            content=body,
        )
        assert response.status_code == 200, response.text
        return response.json()

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            requested = send(client, {
                "webhookEventId": "reschedule-click",
                "type": "postback",
                "timestamp": int(datetime(2026, 12, 11, tzinfo=UTC).timestamp() * 1000),
                "source": {"type": "group", "groupId": "reschedule-hospital"},
                "postback": {"data": f"action=reschedule&token={token}"},
            })
            assert requested["actions"][0]["result"] == "RESCHEDULE_REQUESTED"

            captured = send(client, {
                "webhookEventId": "reschedule-date",
                "type": "message",
                "timestamp": int(datetime(2026, 12, 11, 8, tzinfo=UTC).timestamp() * 1000),
                "source": {"type": "group", "groupId": "reschedule-hospital"},
                "message": {"type": "text", "text": "สะดวกวันที่ 20/12/69 ครับ"},
            })
            assert captured["actions"][0]["result"] == "RESCHEDULE_DATE_CAPTURED"
            reschedule = db.scalar(select(RescheduleRequest).where(RescheduleRequest.appointment_id == appointment.id))
            assert reschedule.preferred_date.isoformat() == "2026-12-20"
            assert appointment.status == AppointmentStatus.RESCHEDULE_REQUESTED

            rejected = send(client, {
                "webhookEventId": "reschedule-date-too-old",
                "type": "message",
                "timestamp": int(datetime(2026, 12, 11, 8, 5, tzinfo=UTC).timestamp() * 1000),
                "source": {"type": "group", "groupId": "reschedule-hospital"},
                "message": {"type": "text", "text": "เปลี่ยนเป็น 1/10/69"},
            })
            assert rejected["actions"][0]["result"].startswith("RESCHEDULE_DATE_REJECTED")
            assert reschedule.preferred_date.isoformat() == "2026-12-20"
    finally:
        app.dependency_overrides.clear()
