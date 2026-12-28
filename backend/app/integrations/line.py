import base64
import hashlib
import hmac
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from typing import Any, Protocol

import httpx

from app.core.config import Settings


def verify_signature(raw_body: bytes, signature: str, channel_secret: str) -> bool:
    digest = hmac.new(channel_secret.encode(), raw_body, hashlib.sha256).digest()
    expected = base64.b64encode(digest).decode()
    return hmac.compare_digest(expected, signature)


@dataclass
class ProviderResult:
    accepted: bool
    provider_message_id: str | None = None
    error: str | None = None


@dataclass
class LineGroupSummary:
    group_id: str
    group_name: str | None = None
    picture_url: str | None = None


class LineQuestionIntent(StrEnum):
    HELP = "HELP"
    APPOINTMENTS = "APPOINTMENTS"
    UNKNOWN = "UNKNOWN"


def parse_line_question(text: str) -> LineQuestionIntent:
    normalized = " ".join(text.strip().lower().split())
    if not normalized:
        return LineQuestionIntent.UNKNOWN
    if any(keyword in normalized for keyword in ("ช่วยเหลือ", "เมนู", "คำสั่ง", "help")):
        return LineQuestionIntent.HELP
    if any(keyword in normalized for keyword in ("นัด", "วันไหน", "กำหนดการ", "appointment", "schedule")):
        return LineQuestionIntent.APPOINTMENTS
    return LineQuestionIntent.UNKNOWN


class LineProvider(Protocol):
    def push(self, destination_id: str, payload: dict[str, Any], *, retry_key: str | None = None) -> ProviderResult: ...


class MockLineProvider:
    def push(self, destination_id: str, payload: dict[str, Any], *, retry_key: str | None = None) -> ProviderResult:
        digest = hashlib.sha256(f"{destination_id}:{payload}".encode()).hexdigest()[:20]
        return ProviderResult(accepted=True, provider_message_id=f"mock-{digest}")


class LineMessagingApiProvider:
    """Opt-in LINE push adapter; no network call is made by the mock provider."""

    endpoint = "https://api.line.me/v2/bot/message/push"

    def __init__(self, settings: Settings, *, client: httpx.Client | None = None) -> None:
        if not settings.line_channel_access_token:
            raise ValueError("ต้องกำหนด LINE_CHANNEL_ACCESS_TOKEN เมื่อเปิด LINE provider")
        self.access_token = settings.line_channel_access_token
        self.client = client or httpx.Client(timeout=10.0)

    def push(self, destination_id: str, payload: dict[str, Any], *, retry_key: str | None = None) -> ProviderResult:
        headers = {"Authorization": f"Bearer {self.access_token}"}
        if retry_key:
            headers["X-Line-Retry-Key"] = retry_key
        try:
            response = self.client.post(
                self.endpoint,
                headers=headers,
                json={"to": destination_id, "messages": [payload]},
            )
            if 200 <= response.status_code < 300:
                return ProviderResult(accepted=True)
            if response.status_code == 409 and retry_key:
                accepted_id = response.headers.get("X-Line-Accepted-Request-Id")
                if accepted_id:
                    return ProviderResult(accepted=True, provider_message_id=accepted_id)
            return ProviderResult(False, error=f"LINE API HTTP {response.status_code}: {response.text[:300]}")
        except httpx.HTTPError as exc:
            return ProviderResult(False, error=f"LINE API request failed: {type(exc).__name__}: {exc}")

    def get_group_summary(self, group_id: str) -> LineGroupSummary | None:
        try:
            response = self.client.get(
                f"https://api.line.me/v2/bot/group/{group_id}/summary",
                headers={"Authorization": f"Bearer {self.access_token}"},
            )
            if not 200 <= response.status_code < 300:
                return None
            payload = response.json()
            return LineGroupSummary(
                group_id=group_id,
                group_name=payload.get("groupName"),
                picture_url=payload.get("pictureUrl"),
            )
        except (httpx.HTTPError, ValueError, TypeError):
            return None


def fetch_line_group_summary(settings: Settings, group_id: str) -> LineGroupSummary | None:
    """Resolve a verified webhook group without exposing credentials to the caller."""
    if not settings.line_channel_access_token:
        return None
    with httpx.Client(timeout=5.0) as client:
        return LineMessagingApiProvider(settings, client=client).get_group_summary(group_id)


def build_line_provider(settings: Settings) -> LineProvider:
    if not settings.line_channel_access_token:
        return MockLineProvider()
    return LineMessagingApiProvider(settings)


def build_flex_message(kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    date_value = date.fromisoformat(payload["scheduled_date"])
    date_text = f"{date_value.day:02d}/{date_value.month:02d}/{(date_value.year + 543) % 100:02d}"
    action_data = payload.get("actions") or {}
    title = "ข้อเสนอนัดหมาย PM" if kind == "APPOINTMENT_PROPOSAL" else "แจ้งเปลี่ยนวันนัดหมาย"
    custom_message = payload.get("custom_message")
    if custom_message:
        body_contents = [
            {"type": "text", "text": str(custom_message)[:4000], "weight": "bold", "size": "md", "color": "#0D756D", "wrap": True},
            {"type": "text", "text": f"อ้างอิง: {payload['appointment_id'][:8].upper()}", "size": "xs", "color": "#8899AA", "margin": "md"},
        ]
    elif kind == "APPOINTMENT_PROPOSAL":
        service_type = payload.get("service_type", "PM")
        equipment_name = payload.get("equipment_name") or "Chiller"
        location = payload.get("room_location") or "สถานที่ติดตั้ง"
        body_contents: list[dict[str, Any]] = [
            {"type": "text", "text": f"ขออนุญาตแจ้งวันเข้า {service_type} {equipment_name}", "weight": "bold", "size": "md", "color": "#0D756D", "wrap": True},
            {"type": "text", "text": f"{location} - {date_text}", "margin": "md", "wrap": True},
            {"type": "text", "text": "ไม่ทราบว่าสะดวกไหมครับ", "size": "sm", "color": "#667788", "margin": "md", "wrap": True},
            {"type": "text", "text": f"อ้างอิง: {payload['appointment_id'][:8].upper()}", "size": "xs", "color": "#8899AA", "margin": "md"},
        ]
    else:
        body_contents = [
            {"type": "text", "text": title, "weight": "bold", "size": "lg", "color": "#0D756D"},
            {"type": "text", "text": f"วันที่นัด: {date_text}", "margin": "md", "wrap": True},
            {"type": "text", "text": f"ประเภทบริการ: {payload.get('service_type', 'PM')}", "size": "sm", "color": "#667788"},
            {"type": "text", "text": f"อ้างอิง: {payload['appointment_id'][:8].upper()}", "size": "xs", "color": "#8899AA", "margin": "md"},
        ]
    buttons: list[dict[str, Any]] = []
    if kind == "APPOINTMENT_PROPOSAL" and action_data.get("confirm"):
        buttons.append({
            "type": "button",
            "style": "primary",
            "color": "#0D756D",
            "action": {"type": "postback", "label": "ยืนยันนัดหมาย", "data": action_data["confirm"], "displayText": "ยืนยันนัดหมาย"},
        })
    if action_data.get("reschedule"):
        buttons.append({
            "type": "button",
            "action": {"type": "postback", "label": "ขอเลื่อนนัด", "data": action_data["reschedule"], "displayText": "ขอเลื่อนนัด"},
        })
    bubble: dict[str, Any] = {
        "type": "bubble",
        "body": {"type": "box", "layout": "vertical", "contents": body_contents},
    }
    if buttons:
        bubble["footer"] = {"type": "box", "layout": "vertical", "spacing": "sm", "contents": buttons}
    return {"type": "flex", "altText": f"{title} วันที่ {date_text}", "contents": bubble}


def notification_message_text(kind: str, payload: dict[str, Any]) -> str:
    if payload.get("custom_message"):
        return str(payload["custom_message"])
    if kind == "LINE_TEXT_REPLY":
        return str(payload.get("text", ""))
    date_value = date.fromisoformat(payload["scheduled_date"])
    date_text = f"{date_value.day:02d}/{date_value.month:02d}/{(date_value.year + 543) % 100:02d}"
    if kind == "APPOINTMENT_PROPOSAL":
        return "\n".join([
            f"ขออนุญาตแจ้งวันเข้า {payload.get('service_type', 'PM')} {payload.get('equipment_name') or 'Chiller'}",
            f"{payload.get('room_location') or 'สถานที่ติดตั้ง'} - {date_text}",
            "ไม่ทราบว่าสะดวกไหมครับ",
        ])
    return f"แจ้งเปลี่ยนวันนัดหมาย\nวันที่นัด: {date_text}\nประเภทบริการ: {payload.get('service_type', 'PM')}"


def build_text_message(text: str) -> dict[str, Any]:
    return {"type": "text", "text": text[:5000]}

