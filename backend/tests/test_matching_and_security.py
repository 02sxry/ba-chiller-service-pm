import base64
import hashlib
import hmac
from datetime import UTC, date, datetime

from app.domain.models import Hospital, HospitalAlias
from app.integrations.line import build_flex_message, verify_signature
from app.services.intake import create_text_intake
from app.services.matching import circular_month_distance, match_hospitals, normalize_name


def test_hospital_normalization() -> None:
    assert normalize_name(" รพ. กรุงเทพ-เหนือ ") == normalize_name("โรงพยาบาลกรุงเทพ เหนือ")


def test_hospital_alias_is_selected_as_best_match(db) -> None:
    hospital = Hospital(hospital_code="MATCH-H1", hospital_name="ศูนย์การแพทย์ภาคอีสาน")
    hospital.aliases.append(HospitalAlias(alias="นามแฝงทดสอบเฉพาะ", normalized_alias="นามแฝงทดสอบเฉพาะ"))
    db.add(hospital)
    db.flush()
    best = match_hospitals(db, "นามแฝงทดสอบเฉพาะ")[0]
    assert best.record_id == hospital.id
    assert best.score == 100


def test_hospital_typo_still_produces_confident_suggestion(db) -> None:
    hospital = Hospital(hospital_code="MATCH-H2", hospital_name="โรงพยาบาลภูมิพลอดุลยเดช")
    db.add(hospital)
    db.flush()
    best = match_hospitals(db, "ภูมพล")[0]
    assert best.record_id == hospital.id
    assert best.score >= 65


def test_intake_stores_confident_hospital_typo_match_and_current_year(db) -> None:
    hospital = Hospital(hospital_code="MATCH-H3", hospital_name="โรงพยาบาลภูมิพลอดุลยเดช")
    db.add(hospital)
    db.flush()
    intake = create_text_intake(
        db,
        "typo-hospital-current-year",
        "ภูมพล Xstrahl # 1/11",
        datetime(2026, 12, 11, tzinfo=UTC),
    )
    assert intake.parsed_data["hospital_text"] == "ภูมพล"
    assert intake.parsed_data["hospital_match_id"] == str(hospital.id)
    assert intake.parsed_data["hospital_match_label"] == hospital.hospital_name
    assert intake.parsed_data["hospital_match_score"] >= 65
    assert intake.parsed_data["proposed_date"] == date(2026, 11, 1).isoformat()


def test_circular_month_distance() -> None:
    assert circular_month_distance(12, 1) == 1
    assert circular_month_distance(10, 1) == 3


def test_line_signature_validation() -> None:
    body = b'{"events":[]}'
    secret = "secret"
    signature = base64.b64encode(hmac.new(secret.encode(), body, hashlib.sha256).digest()).decode()
    assert verify_signature(body, signature, secret)
    assert not verify_signature(body + b"x", signature, secret)


def test_flex_proposal_contains_confirm_and_reschedule_actions() -> None:
    message = build_flex_message(
        "APPOINTMENT_PROPOSAL",
        {
            "appointment_id": "12345678-1234-1234-1234-123456789012",
            "scheduled_date": "2027-01-15",
            "service_type": "PM",
            "actions": {
                "confirm": "action=confirm&token=one-time-token",
                "reschedule": "action=reschedule&token=one-time-token",
            },
        },
    )
    assert message["type"] == "flex"
    buttons = message["contents"]["footer"]["contents"]
    assert [button["action"]["label"] for button in buttons] == ["ยืนยันนัดหมาย", "ขอเลื่อนนัด"]


def test_technician_change_flex_only_offers_reschedule() -> None:
    message = build_flex_message(
        "TECHNICIAN_DATE_CHANGE",
        {
            "appointment_id": "12345678-1234-1234-1234-123456789012",
            "scheduled_date": "2027-01-20",
            "service_type": "PM",
            "actions": {
                "confirm": "action=confirm&token=token",
                "reschedule": "action=reschedule&token=token",
            },
        },
    )
    buttons = message["contents"]["footer"]["contents"]
    assert [button["action"]["label"] for button in buttons] == ["ขอเลื่อนนัด"]

