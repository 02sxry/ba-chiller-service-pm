import uuid
from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy import select, true

from app.core.db import get_db
from app.core.security import create_access_token
from app.domain.enums import AppointmentStatus, NotificationStatus, PlanningMode, Role
from app.domain.models import AnnualPlan, Appointment, AuditLog, Hospital, LineGroupMapping, MessageTemplate, NextYearPlanDraft, NotificationJob, PMSlot, User
from app.main import app


def make_user(db, email: str, role: Role) -> User:
    user = User(username=email.partition("@")[0], email=email, password_hash="unused", display_name=email, role=role)
    db.add(user)
    db.flush()
    return user


def client_for(db) -> TestClient:
    def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    return TestClient(app, raise_server_exceptions=True)


def test_anonymous_request_is_denied(db) -> None:
    client = client_for(db)
    try:
        response = client.get("/api/v1/hospitals")
        assert response.status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_viewer_can_read_but_cannot_create_hospital(db) -> None:
    viewer = make_user(db, "viewer-auth@example.com", Role.VIEWER)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(viewer)}"}
    try:
        assert client.get("/api/v1/hospitals", headers=headers).status_code == 200
        response = client.post(
            "/api/v1/hospitals",
            headers=headers,
            json={"hospital_code": "AUTH-H1", "hospital_name": "โรงพยาบาลไม่มีสิทธิ์"},
        )
        assert response.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_admin_can_create_hospital(db) -> None:
    admin = make_user(db, "admin-auth@example.com", Role.ADMIN)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        response = client.post(
            "/api/v1/hospitals",
            headers=headers,
            json={"hospital_code": "", "hospital_name": "โรงพยาบาลมีสิทธิ์"},
        )
        assert response.status_code == 201
        hospital = response.json()
        assert hospital["hospital_code"].startswith("HOSP-")
        assert hospital["hospital_name"] == "โรงพยาบาลมีสิทธิ์"
        event = db.scalar(select(AuditLog).where(AuditLog.entity_id == uuid.UUID(hospital["id"])))
        assert event.new_values["hospital_name"] == hospital["hospital_name"]
    finally:
        app.dependency_overrides.clear()


def test_admin_can_review_and_retry_blocked_notification(db) -> None:
    admin = make_user(db, "admin-notification@example.com", Role.ADMIN)
    job = NotificationJob(
        idempotency_key="test-blocked-notification",
        kind="LINE_TEXT_REPLY",
        destination_id="line-group-test",
        payload={"text": "ทดสอบ"},
        status=NotificationStatus.REVIEW_REQUIRED,
        attempts=1,
        available_at=datetime.now(UTC),
        last_error="การส่ง notification ถูกปิดตามค่าเริ่มต้น",
    )
    db.add(job)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        listed = client.get("/api/v1/notifications", headers=headers)
        assert listed.status_code == 200
        listed_job = next(item for item in listed.json() if item["id"] == str(job.id))
        assert listed_job["last_error"] == job.last_error
        updated = client.patch(
            f"/api/v1/notifications/{job.id}/message",
            headers=headers,
            json={"message_text": "แก้ข้อความก่อนส่ง"},
        )
        assert updated.status_code == 200
        assert updated.json()["message_text"] == "แก้ข้อความก่อนส่ง"
        retried = client.post(f"/api/v1/notifications/{job.id}/retry", headers=headers)
        assert retried.status_code == 200
        assert retried.json()["status"] == "PENDING"
        assert retried.json()["last_error"] is None
        retried_pending = client.post(f"/api/v1/notifications/{job.id}/retry", headers=headers)
        assert retried_pending.status_code == 200
        assert retried_pending.json()["status"] == "PENDING"
        issues = client.get("/api/v1/notifications?issues_only=true", headers=headers)
        assert issues.status_code == 200
        assert all(item["status"] in {"FAILED", "REVIEW_REQUIRED"} for item in issues.json())
        assert all(item["id"] != str(job.id) for item in issues.json())
    finally:
        app.dependency_overrides.clear()


def test_admin_can_edit_message_template_with_supported_variables(db) -> None:
    admin = make_user(db, "admin-template@example.com", Role.ADMIN)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        listed = client.get("/api/v1/message-templates", headers=headers)
        assert listed.status_code == 200, listed.text
        proposal = next(item for item in listed.json() if item["template_key"] == "APPOINTMENT_PROPOSAL")
        content = "แจ้ง {service_type} {equipment_name}\nวันที่ {scheduled_date}"
        updated = client.patch(
            "/api/v1/message-templates/APPOINTMENT_PROPOSAL",
            headers=headers,
            json={"content": content, "expected_version": proposal["version"]},
        )
        assert updated.status_code == 200, updated.text
        assert updated.json()["content"] == content
        stored = db.scalar(select(MessageTemplate).where(
            MessageTemplate.template_key == "APPOINTMENT_PROPOSAL"
        ))
        assert stored.content == content
        audit = db.scalar(select(AuditLog).where(AuditLog.action == "MESSAGE_TEMPLATE_UPDATED"))
        assert audit is not None

        invalid = client.patch(
            "/api/v1/message-templates/APPOINTMENT_PROPOSAL",
            headers=headers,
            json={"content": "ทดสอบ {unknown}", "expected_version": updated.json()["version"]},
        )
        assert invalid.status_code == 422
        assert "unknown" in invalid.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_hospital_must_be_archived_before_permanent_delete(db) -> None:
    admin = make_user(db, "admin-hospital-archive@example.com", Role.ADMIN)
    hospital = Hospital(hospital_code="ARCHIVE-H1", hospital_name="โรงพยาบาลทดสอบ Archive")
    db.add(hospital)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        assert client.delete(f"/api/v1/hospitals/{hospital.id}/permanent", headers=headers).status_code == 409
        archived = client.delete(f"/api/v1/hospitals/{hospital.id}", headers=headers)
        assert archived.status_code == 200
        assert archived.json()["active"] is False
        deleted = client.delete(f"/api/v1/hospitals/{hospital.id}/permanent", headers=headers)
        assert deleted.status_code == 200
        assert db.get(Hospital, hospital.id) is None
    finally:
        app.dependency_overrides.clear()


def test_line_group_must_be_archived_before_permanent_delete(db) -> None:
    admin = make_user(db, "admin-line-archive@example.com", Role.ADMIN)
    mapping = LineGroupMapping(line_group_id="archive-line-group", group_type="TECHNICIAN")
    db.add(mapping)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        assert client.delete(f"/api/v1/line-groups/{mapping.id}/permanent", headers=headers).status_code == 409
        archived = client.delete(f"/api/v1/line-groups/{mapping.id}", headers=headers)
        assert archived.status_code == 200
        assert archived.json()["active"] is False
        deleted = client.delete(f"/api/v1/line-groups/{mapping.id}/permanent", headers=headers)
        assert deleted.status_code == 200
        assert db.get(LineGroupMapping, mapping.id) is None
    finally:
        app.dependency_overrides.clear()


def test_admin_can_create_multiple_hospitals_in_sequence(db) -> None:
    admin = make_user(db, "admin-multiple-hospitals@example.com", Role.ADMIN)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        first = client.post(
            "/api/v1/hospitals",
            headers=headers,
            json={"hospital_name": " โรงพยาบาลลำดับหนึ่ง "},
        )
        second = client.post(
            "/api/v1/hospitals",
            headers=headers,
            json={"hospital_name": "โรงพยาบาลลำดับสอง"},
        )

        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["hospital_name"] == "โรงพยาบาลลำดับหนึ่ง"
        assert second.json()["hospital_name"] == "โรงพยาบาลลำดับสอง"
        assert first.json()["hospital_code"] != second.json()["hospital_code"]
    finally:
        app.dependency_overrides.clear()


def test_plan_for_new_hospital_is_visible_in_slots(db) -> None:
    admin = make_user(db, "admin-new-hospital-plan@example.com", Role.ADMIN)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        hospital = client.post(
            "/api/v1/hospitals",
            headers=headers,
            json={"hospital_name": "โรงพยาบาลแผนใหม่"},
        )
        assert hospital.status_code == 201
        equipment = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "hospital_id": hospital.json()["id"],
                "equipment_name": "Chiller",
                "serial_number": "NEW-001-CH",
            },
        )
        assert equipment.status_code == 201
        plan = client.post(
            "/api/v1/plans/approve",
            headers=headers,
            json={
                "equipment_id": equipment.json()["id"],
                "plan_year": 2038,
                "annual_frequency": 4,
                "planning_mode": PlanningMode.AUTOMATIC.value,
                "start_month": 2,
            },
        )
        assert plan.status_code == 201

        slots = client.get("/api/v1/slots", headers=headers)
        assert slots.status_code == 200
        new_equipment_slots = [
            slot for slot in slots.json()
            if slot["equipment_id"] == equipment.json()["id"]
        ]
        assert [(slot["plan_year"], slot["planned_month"]) for slot in new_equipment_slots] == [
            (2038, 2),
            (2038, 5),
            (2038, 8),
            (2038, 11),
        ]

        dashboard = client.get("/api/v1/dashboard?year=2038", headers=headers)
        assert dashboard.status_code == 200
        chiller_series = next(
            item for item in dashboard.json()["monthly_equipment_appointments"]
            if item["equipment_name"] == "Chiller"
        )
        assert chiller_series["monthly_counts"] == [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]
        plan_groups = dashboard.json()["monthly_appointment_plans"]
        assert [group["month"] for group in plan_groups] == [2, 5, 8, 11]
        assert all(
            item["status"] == "UNSCHEDULED" and item["scheduled_date"] is None
            for group in plan_groups for item in group["appointments"]
        )
    finally:
        app.dependency_overrides.clear()


def test_admin_me_accepts_internal_legacy_email(db) -> None:
    admin = User(
        username="admin",
        email="admin@local.invalid",
        password_hash="unused",
        display_name="Admin",
        role=Role.ADMIN,
    )
    db.add(admin)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        response = client.get("/api/v1/auth/me", headers=headers)
        assert response.status_code == 200
        assert response.json()["username"] == "admin"
    finally:
        app.dependency_overrides.clear()


def test_admin_can_delete_unused_user_permanently(db) -> None:
    admin = make_user(db, "admin-delete@example.com", Role.ADMIN)
    target = make_user(db, "delete-me@example.com", Role.VIEWER)
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        response = client.delete(f"/api/v1/users/{target.id}/permanent", headers=headers)
        assert response.status_code == 200
        assert response.json()["email"] == "delete-me@example.com"
        assert client.get("/api/v1/users", headers=headers).json()
    finally:
        app.dependency_overrides.clear()


def test_equipment_archive_then_permanent_delete(db) -> None:
    admin = make_user(db, "admin-equipment@example.com", Role.ADMIN)
    hospital = Hospital(hospital_code="ARCH-H1", hospital_name="โรงพยาบาล Archive")
    db.add(hospital)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        created = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"hospital_id": str(hospital.id), "equipment_code": "ARCH-E1", "equipment_name": "เครื่อง Archive"},
        )
        assert created.status_code == 201
        equipment_id = created.json()["id"]
        archived = client.delete(f"/api/v1/equipment/{equipment_id}", headers=headers)
        assert archived.status_code == 200
        archive_list = client.get("/api/v1/equipment/archive", headers=headers)
        assert archive_list.status_code == 200
        assert archive_list.json()[0]["equipment_name"] == "เครื่อง Archive"
        deleted = client.delete(f"/api/v1/equipment/{equipment_id}/permanent", headers=headers)
        assert deleted.status_code == 200
        assert client.get("/api/v1/equipment/archive", headers=headers).json() == []
    finally:
        app.dependency_overrides.clear()


def test_archiving_equipment_closes_linked_pm_data(db) -> None:
    admin = make_user(db, "admin-cascade@example.com", Role.ADMIN)
    hospital = Hospital(hospital_code="CAS-H1", hospital_name="โรงพยาบาล Cascade")
    db.add(hospital)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        created = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"hospital_id": str(hospital.id), "equipment_code": "CAS-E1", "equipment_name": "เครื่อง Cascade"},
        )
        assert created.status_code == 201
        equipment_id = uuid.UUID(created.json()["id"])

        plan_response = client.post(
            "/api/v1/plans/approve",
            headers=headers,
            json={
                "equipment_id": str(equipment_id),
                "plan_year": 2035,
                "annual_frequency": 2,
                "planning_mode": PlanningMode.AUTOMATIC.value,
                "start_month": 1,
            },
        )
        assert plan_response.status_code == 201
        plan_id = uuid.UUID(plan_response.json()["id"])
        slot = db.scalar(select(PMSlot).where(PMSlot.yearly_plan_id == plan_id))
        assert slot is not None
        db.add(Appointment(
            pm_slot_id=slot.id,
            hospital_id=hospital.id,
            equipment_id=equipment_id,
            status=AppointmentStatus.PENDING_CONFIRMATION,
        ))
        db.flush()

        draft_response = client.post(
            "/api/v1/next-year-drafts/generate?source_year=2035&target_year=2036",
            headers=headers,
        )
        assert draft_response.status_code == 200

        archived = client.delete(f"/api/v1/equipment/{equipment_id}", headers=headers)
        assert archived.status_code == 200
        db.expire_all()

        plan = db.get(AnnualPlan, plan_id)
        assert plan is not None and plan.active is False
        assert db.scalars(
            select(PMSlot).where(PMSlot.equipment_id == equipment_id, PMSlot.active == true())
        ).all() == []
        draft = db.scalar(select(NextYearPlanDraft).where(NextYearPlanDraft.equipment_id == equipment_id))
        assert draft is not None and draft.excluded is True
        appointment = db.scalar(select(Appointment).where(Appointment.equipment_id == equipment_id))
        assert appointment is not None and appointment.status == AppointmentStatus.CANCELLED
        assert client.get("/api/v1/slots?plan_year=2035", headers=headers).json() == []
    finally:
        app.dependency_overrides.clear()


def test_archived_equipment_with_closed_plan_can_be_deleted_permanently(db) -> None:
    admin = make_user(db, "admin-delete-equipment@example.com", Role.ADMIN)
    hospital = Hospital(hospital_code="DEL-H1", hospital_name="โรงพยาบาล Delete")
    db.add(hospital)
    db.flush()
    client = client_for(db)
    headers = {"Authorization": f"Bearer {create_access_token(admin)}"}
    try:
        created = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "hospital_id": str(hospital.id),
                "equipment_code": "DEL-E1",
                "equipment_name": "Chiller",
                "model": "5445435435",
                "serial_number": "001",
            },
        )
        assert created.status_code == 201
        assert created.json()["serial_number"] == "001-CH"
        equipment_id = created.json()["id"]
        plan_response = client.post(
            "/api/v1/plans/approve",
            headers=headers,
            json={
                "equipment_id": equipment_id,
                "plan_year": 2037,
                "annual_frequency": 1,
                "planning_mode": PlanningMode.AUTOMATIC.value,
                "start_month": 1,
            },
        )
        assert plan_response.status_code == 201
        assert client.delete(f"/api/v1/equipment/{equipment_id}", headers=headers).status_code == 200
        deleted = client.delete(f"/api/v1/equipment/{equipment_id}/permanent", headers=headers)
        assert deleted.status_code == 200
        assert all(item["id"] != equipment_id for item in client.get("/api/v1/equipment/archive", headers=headers).json())
    finally:
        app.dependency_overrides.clear()
