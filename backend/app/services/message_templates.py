from dataclasses import dataclass
from datetime import date
from string import Formatter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.models import MessageTemplate


@dataclass(frozen=True)
class TemplateDefinition:
    label: str
    default_content: str
    variables: tuple[str, ...] = ()


MESSAGE_TEMPLATE_DEFINITIONS: dict[str, TemplateDefinition] = {
    "GROUP_WELCOME": TemplateDefinition(
        label="ข้อความแนะนำตัวเมื่อบอทเข้ากลุ่ม",
        default_content=(
            "สวัสดีครับ ผมคือ BA_PMnotification\n"
            "ผู้ช่วยจัดการแผน PM และนัดหมายงานบริการ\n\n"
            "ระบบบันทึกกลุ่มนี้แล้ว กรุณาให้ผู้ดูแลระบบเข้าเมนู LINE Groups "
            "เพื่อกำหนดประเภทกลุ่มและผูกโรงพยาบาลก่อนเริ่มใช้งานครับ"
        ),
    ),
    "APPOINTMENT_PROPOSAL": TemplateDefinition(
        label="ข้อความเสนอวันนัดหมาย",
        default_content=(
            "ขออนุญาตแจ้งวันเข้า {service_type} {equipment_name}\n"
            "{room_location} - {scheduled_date}\n"
            "ไม่ทราบว่าสะดวกไหมครับ"
        ),
        variables=("service_type", "equipment_name", "room_location", "scheduled_date", "reference"),
    ),
    "APPOINTMENT_CONFIRMED": TemplateDefinition(
        label="ข้อความตอบกลับเมื่อยืนยันนัด",
        default_content="ระบบได้รับการยืนยันนัดหมายเรียบร้อยแล้ว ขอบคุณครับ",
    ),
    "RESCHEDULE_REQUESTED": TemplateDefinition(
        label="ข้อความตอบกลับเมื่อขอเลื่อนนัด",
        default_content="ระบบได้รับคำขอเลื่อนนัดแล้ว ไม่ทราบว่าสะดวกเป็นวันไหนครับ",
    ),
    "TECHNICIAN_DATE_CHANGE": TemplateDefinition(
        label="ข้อความแจ้งเปลี่ยนวันนัดหมาย",
        default_content=(
            "แจ้งเปลี่ยนวันนัดหมาย {service_type} {equipment_name}\n"
            "{room_location} - {scheduled_date}\n"
            "กรุณาตรวจสอบวันนัดใหม่ครับ"
        ),
        variables=("service_type", "equipment_name", "room_location", "scheduled_date", "reference"),
    ),
}


def ensure_message_templates(db: Session) -> list[MessageTemplate]:
    existing = {
        row.template_key: row
        for row in db.scalars(select(MessageTemplate)).all()
    }
    for key, definition in MESSAGE_TEMPLATE_DEFINITIONS.items():
        if key not in existing:
            row = MessageTemplate(template_key=key, content=definition.default_content)
            db.add(row)
            existing[key] = row
    db.flush()
    return [existing[key] for key in MESSAGE_TEMPLATE_DEFINITIONS]


def validate_template_content(template_key: str, content: str) -> str:
    definition = MESSAGE_TEMPLATE_DEFINITIONS.get(template_key)
    if definition is None:
        raise ValueError("ไม่พบ Template ที่ระบุ")
    normalized = content.strip()
    if not normalized:
        raise ValueError("ข้อความ Template ต้องไม่ว่าง")
    try:
        fields = {
            field_name
            for _, field_name, _, _ in Formatter().parse(normalized)
            if field_name
        }
    except ValueError as exc:
        raise ValueError("รูปแบบวงเล็บปีกกาใน Template ไม่ถูกต้อง") from exc
    unknown = fields.difference(definition.variables)
    if unknown:
        raise ValueError(f"ตัวแปรที่ไม่รองรับ: {', '.join(sorted(unknown))}")
    return normalized


def get_template_content(db: Session, template_key: str) -> str:
    row = db.scalar(select(MessageTemplate).where(MessageTemplate.template_key == template_key))
    if row is not None:
        return row.content
    definition = MESSAGE_TEMPLATE_DEFINITIONS.get(template_key)
    if definition is None:
        raise ValueError("ไม่พบ Template ที่ระบุ")
    return definition.default_content


def render_message_template(db: Session, template_key: str, values: dict[str, str] | None = None) -> str:
    content = get_template_content(db, template_key)
    validate_template_content(template_key, content)
    return content.format(**(values or {}))


def format_thai_short_date(value: date) -> str:
    return f"{value.day:02d}/{value.month:02d}/{(value.year + 543) % 100:02d}"
