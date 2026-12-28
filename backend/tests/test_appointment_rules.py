from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.db import get_db
from app.core.security import create_access_token
from app.domain.enums import AppointmentStatus, ChangeSource, PlanningMode, Role
from app.domain.models import (
    ActionToken,
    AnnualPlan,
    Appointment,
    AppointmentRevision,
    Equipment,
    Hospital,
    LineGroupMapping,
    NotificationJob,
    PMSlot,
    RescheduleRequest,
    User,
)
from app.domain.schemas import AppointmentApproveRequest, DateChangeRequest, RescheduleApprovalRequest
from app.main import app
from app.services.appointments import (
    AppointmentError,
    approve_appointment,
    approve_reschedule_request,
    confirm_appointment,
    request_reschedule,
    reschedule_cutoff,
    technician_date_change,
)


def test_reschedule_cutoff_changes_at_bangkok_midnight() -> None:
    assert reschedule_cutoff(datetime(2026, 12, 10, 16, 59, tzinfo=UTC)) == date(2026, 11, 10)
    assert reschedule_cutoff(datetime(2026, 12, 10, 17, tzinfo=UTC)) == date(2026, 11, 11)


def seed(db):
    admin = User(email="workflow@example.com", password_hash="x", display_name="Admin", role=Role.ADMIN)
    hospital = Hospital(hospital_code="WF-H", hospital_name="โรงพยาบาล Workflow")
    equipment = Equipment(equipment_code="WF-E", hospital=hospital, equipment_name="Chiller Workflow")
    db.add_all([admin, hospital, equipment])
    db.flush()
    plan = AnnualPlan(
        equipment_id=equipment.id,
        plan_year=2027,
        annual_frequency=1,
        planning_mode=PlanningMode.AUTOMATIC,
        start_month=1,
        planned_months=[1],
        approved_by_id=admin.id,
    )
    slot = PMSlot(plan=plan, equipment_id=equipment.id, plan_year=2027, planned_month=1)
    mapping = LineGroupMapping(line_group_id="hospital-group", group_type="HOSPITAL", hospital_id=hospital.id)
    db.add_all([plan, slot, mapping])
    db.flush()
    return admin, hospital, equipment, slot


def test_confirmation_and_technician_change_preserve_original_confirmation(db) -> None:
    admin, hospital, equipment, slot = seed(db)
    appointment, token = approve_appointment(
        db,
        AppointmentApproveRequest(
            pm_slot_id=slot.id,
            scheduled_date=date(2027, 1, 15),
            hospital_id=hospital.id,
            equipment_id=equipment.id,
            service_type="PM",
            expected_slot_version=slot.version,
        ),
        admin,
    )
    db.flush()
    original_revision_id = appointment.current_revision_id
    confirmed = confirm_appointment(db, token, "hospital-group")
    db.flush()
    assert confirmed.status == AppointmentStatus.CONFIRMED
    assert confirmed.confirmed_revision_id == original_revision_id

    changed = technician_date_change(
        db,
        appointment.id,
        DateChangeRequest(
            scheduled_date=date(2027, 1, 20),
            expected_appointment_version=appointment.version,
            reason="ช่างติดภารกิจ",
            requested_by="ช่างหนึ่ง",
        ),
        admin,
    )
    db.flush()
    assert changed.revision_number == 2
    assert changed.change_source == ChangeSource.TECHNICIAN
    assert appointment.current_revision_id == changed.id
    assert appointment.confirmed_revision_id == original_revision_id
    assert appointment.status == AppointmentStatus.CONFIRMED
    assert appointment.pm_slot_id == slot.id
    action_token = db.scalar(select(ActionToken).where(ActionToken.revision_id == changed.id))
    notification = db.scalar(select(NotificationJob).where(NotificationJob.revision_id == changed.id))
    assert action_token.action == "RESCHEDULE_ONLY"
    assert notification.payload["actions"]["reschedule"].startswith("action=reschedule&token=")


def test_duplicate_active_appointment_is_rejected(db) -> None:
    admin, hospital, equipment, slot = seed(db)
    request = AppointmentApproveRequest(
        pm_slot_id=slot.id,
        scheduled_date=date(2027, 1, 15),
        hospital_id=hospital.id,
        equipment_id=equipment.id,
        service_type="PM",
        expected_slot_version=slot.version,
    )
    approve_appointment(db, request, admin)
    db.flush()
    with pytest.raises(AppointmentError, match="มีนัดอยู่แล้ว"):
        approve_appointment(db, request, admin)


def test_admin_can_approve_hospital_reschedule_request(db) -> None:
    admin, hospital, equipment, slot = seed(db)
    appointment, token = approve_appointment(
        db,
        AppointmentApproveRequest(
            pm_slot_id=slot.id,
            scheduled_date=date(2027, 1, 15),
            hospital_id=hospital.id,
            equipment_id=equipment.id,
            service_type="PM",
            expected_slot_version=slot.version,
        ),
        admin,
    )
    db.flush()
    request_reschedule(db, token, "hospital-group", date(2027, 1, 22), "ขอเป็นวันที่ 22")
    db.flush()
    reschedule = db.scalar(select(RescheduleRequest).where(RescheduleRequest.appointment_id == appointment.id))

    with pytest.raises(AppointmentError, match="ย้อนหลังเกิน 30 วัน"):
        approve_reschedule_request(
            db,
            reschedule.id,
            RescheduleApprovalRequest(
                scheduled_date=reschedule.created_at.date() - timedelta(days=31),
                expected_appointment_version=appointment.version,
            ),
            admin,
        )

    revision = approve_reschedule_request(
        db,
        reschedule.id,
        RescheduleApprovalRequest(
            scheduled_date=date(2027, 1, 22),
            expected_appointment_version=appointment.version,
            reason="โรงพยาบาลขอเปลี่ยนวัน",
        ),
        admin,
    )
    db.flush()

    assert revision.revision_number == 2
    assert revision.change_source == ChangeSource.HOSPITAL
    assert appointment.current_revision_id == revision.id
    assert appointment.status == AppointmentStatus.PENDING_CONFIRMATION
    assert reschedule.resolved_at is not None
    notification = db.scalar(select(NotificationJob).where(NotificationJob.revision_id == revision.id))
    assert notification.destination_id == "hospital-group"
    assert notification.payload["actions"]["confirm"].startswith("action=confirm&token=")


def test_appointment_must_be_archived_before_permanent_delete(db) -> None:
    admin, hospital, equipment, slot = seed(db)
    appointment, _ = approve_appointment(
        db,
        AppointmentApproveRequest(
            pm_slot_id=slot.id,
            scheduled_date=date(2027, 1, 15),
            hospital_id=hospital.id,
            equipment_id=equipment.id,
            service_type="PM",
            expected_slot_version=slot.version,
        ),
        admin,
    )
    db.flush()

    def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        with TestClient(app) as client:
            assert client.delete(f"/api/v1/appointments/{appointment.id}/permanent", headers=headers).status_code == 409
            archived = client.delete(f"/api/v1/appointments/{appointment.id}", headers=headers)
            assert archived.status_code == 200
            assert archived.json()["status"] == "CANCELLED"
            deleted = client.delete(f"/api/v1/appointments/{appointment.id}/permanent", headers=headers)
            assert deleted.status_code == 200, deleted.text
        assert db.get(Appointment, appointment.id) is None
        assert db.scalar(select(AppointmentRevision).where(AppointmentRevision.appointment_id == appointment.id)) is None
        assert db.scalar(select(NotificationJob).where(NotificationJob.appointment_id == appointment.id)) is None
    finally:
        app.dependency_overrides.clear()


def test_models_have_no_completed_status() -> None:
    assert "COMPLETED" not in {status.value for status in AppointmentStatus}

