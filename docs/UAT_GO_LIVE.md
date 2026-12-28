# UAT และการเตรียมเปิดใช้งานจริง

เอกสารนี้แบ่งการเปิดระบบออกเป็นขั้น เพื่อให้กรอกและทดสอบข้อมูลจริงในโน้ตบุ๊กได้โดยไม่ส่งข้อความออกไปยัง LINE โดยไม่ตั้งใจ

## ระยะที่ 1 — Local UAT (สถานะปัจจุบัน)

ใช้ SQL Server `BA_PMnotification` เป็นฐานข้อมูลหลัก และคงค่าต่อไปนี้ใน `backend/.env`

```dotenv
APP_ENV=development
NOTIFICATIONS_ENABLED=false
NOTIFICATION_KILL_SWITCH=true
GOOGLE_USE_REAL_PROVIDER=false
```

ตรวจหน้า `ตั้งค่าและความพร้อม` ให้ SQL Server เป็น `ok` และแถบ `โหมด UAT ปลอดภัย` แสดงขึ้นมา ในระยะนี้สามารถทดสอบโรงพยาบาล อุปกรณ์ แผน PM ตารางจากช่าง นัดหมาย สิทธิ์ผู้ใช้ และ Audit log ได้ แต่ Worker จะไม่ส่ง LINE จริง

## ระยะที่ 2 — เตรียม credentials โดยยังไม่ส่งจริง

1. สร้าง LINE Messaging API channel สำหรับระบบนี้
2. ใส่ `LINE_CHANNEL_SECRET` และ `LINE_CHANNEL_ACCESS_TOKEN` ใน `backend/.env` เท่านั้น
3. ลงทะเบียน Group ID ในหน้า `LINE Groups` และใส่เฉพาะ Group ID ที่อนุญาตใน `LINE_DESTINATION_ALLOWLIST`
4. หากใช้ Google ให้กำหนดไฟล์ Service Account และ Spreadsheet/Drive ID ตาม `docs/INTEGRATIONS.md`
5. ยังคง `NOTIFICATIONS_ENABLED=false` และ `NOTIFICATION_KILL_SWITCH=true`
6. เปิดหน้า `ตั้งค่าและความพร้อม` เพื่อตรวจว่า credentials/targets ถูกตรวจพบ โดยระบบจะไม่แสดงค่ารหัสลับ

## ระยะที่ 3 — ติดตั้ง Local Server

ก่อนย้ายขึ้นเครื่อง Server ต้องมี:

- SQL Server และฐาน `BA_PMnotification` พร้อม backup ที่กู้คืนทดสอบแล้ว
- Backend, Frontend, Worker และ Scheduler ทำงานเป็น service และเริ่มใหม่อัตโนมัติหลัง reboot
- Public HTTPS reverse proxy ที่ส่งเฉพาะ `/api/v1/line/webhook` ไป Backend
- Firewall, certificate, log rotation และการสำรองฐานข้อมูลรายวัน
- Secret ทั้งหมดอยู่ใน `.env`/secret store ของ Server และไม่อยู่ใน GitHub

## ระยะที่ 4 — Go-live (ทำเมื่อได้รับอนุมัติเท่านั้น)

1. ทดสอบ LINE Verify Webhook ผ่าน Public HTTPS
2. ตรวจ Group ID และ allowlist ทีละโรงพยาบาล
3. สำรองฐานข้อมูลก่อนเปิด
4. ตั้ง `NOTIFICATIONS_ENABLED=true` โดยยังคง Kill switch เพื่อทบทวนค่าอีกครั้ง
5. เมื่ออนุมัติการส่งจริงแล้วจึงตั้ง `NOTIFICATION_KILL_SWITCH=false`
6. ส่งข้อความทดสอบไปยังกลุ่มทดสอบที่อยู่ใน allowlist ก่อนเปิดกลุ่มโรงพยาบาล

สำหรับเวอร์ชันที่ใช้ LINE retry key ให้รัน `python -m alembic upgrade head` จากโฟลเดอร์ `backend` ก่อนเปิด Backend และ Worker เวอร์ชันใหม่
ระบุ Group ID ใน `LINE_DESTINATION_ALLOWLIST` ให้ครบ รวมกลุ่มที่ต้องการให้บอททักทายตอนเข้ากลุ่ม
Worker จะพักงานที่เคยลองส่งก่อนอัปเดตและยังไม่ทราบผล รวมถึงงานที่หมดช่วงเวลาของ retry key ให้ตรวจข้อความในกลุ่มและหน้า “งานส่ง LINE” ก่อนดำเนินการต่อ

หากพบข้อความผิดปลายทาง งานค้าง หรือข้อมูลไม่ตรง ให้เปิด Kill switch ทันที แล้วตรวจ Notification jobs และ Audit log ก่อนเปิดใหม่
