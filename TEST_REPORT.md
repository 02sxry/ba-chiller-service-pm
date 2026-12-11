# Test Report

## Technician fuzzy hospital matching — 11 ธันวาคม 2026

| ชุดทดสอบ | ผล |
|---|---|
| ชื่อโรงพยาบาลสะกดคลาดเคลื่อนถูกเสนอและเลือกอัตโนมัติเมื่อคะแนนชัดเจน | ผ่าน |
| วันที่ช่างไม่ระบุปีใช้ปีปัจจุบันตามเวลา Asia/Bangkok แม้วันนั้นผ่านมาแล้ว | ผ่าน |
| เก็บข้อความต้นฉบับและให้ Admin เปลี่ยนตัวเลือกก่อนอนุมัติได้ | ผ่าน |
| Backend regression | ผ่าน 83 รายการ |
| Ruff และ TypeScript/Vite production build | ผ่าน |

## Message Template และ LINE join — 11 ธันวาคม 2026

| ชุดทดสอบ | ผล |
|---|---|
| Webhook `join` ตรวจ signature, ค้นพบกลุ่ม และสร้างคิวแนะนำตัว | ผ่าน |
| Admin อ่าน/แก้ Template, ตรวจตัวแปร และบันทึก Audit log | ผ่าน |
| Backend regression บนฐานทดสอบแยก | ผ่าน 81 รายการ |
| Ruff | ผ่าน |
| Alembic upgrade จากฐานว่างถึง head | ผ่าน |
| TypeScript และ Vite production build | ผ่าน |

การทดสอบกับ SQL Server จริงและ LINE จริงต้องรันซ้ำบนเครื่องปลายทางที่มี ODBC Driver และ credentials; ชุดทดสอบนี้ไม่ส่งข้อความออกภายนอก

## Local UAT — 27 พฤศจิกายน 2026

ทดสอบกับ SQL Server 2022 Developer 16.0.4205.1, ODBC Driver 18 และฐานทดสอบที่ตั้ง compatibility level 110 โดยใช้ข้อมูลจำลอง

| เส้นทางทดสอบ | ผล |
|---|---|
| อัปเกรดฐานเดิมจากก่อนแก้ Unicode | ทำ error 5074 ซ้ำได้ด้วย migration เดิม ฉบับแก้อัปเกรดผ่าน ข้อมูลเดิมและดัชนีอยู่ครบ |
| สร้างฐานว่างแล้วรันถึง Alembic head | ผ่าน และ `alembic check` ไม่พบ schema drift |
| Backend pytest และ Ruff | ผ่าน 64 รายการ และ lint ผ่าน |
| TypeScript และ Vite build | ผ่าน |
| Chromium ผ่าน Dashboard | เข้าสู่ระบบ เพิ่มโรงพยาบาลและสถานที่ภาษาไทย เพิ่ม Chiller โดยเว้นรุ่น สร้างแผน PM และออกจากระบบได้ |
| Chromium ผ่านคิวอนุมัติ | รับ Webhook จำลองจากกลุ่มช่าง แสดงข้อความก่อนส่ง อนุมัตินัด เห็นในปฏิทิน และ Archive แล้วปิดรอบกับยกเลิกนัดที่เกี่ยวข้อง |
| Notification worker | ผ่านการดึงงานจาก SQL Server และส่งด้วย mock provider |

การยืนยันบน SQLEXPRESS 2012 ของผู้ใช้และการเชื่อม LINE จริงยังรอทดสอบ รายละเอียดอัปเกรดฐานเดิมอยู่ใน `docs/SQL_SERVER.md`

วันที่ทดสอบ 23 พฤศจิกายน 2026

## ผลที่ผ่าน

| ชุดทดสอบ | ผล | หลักฐาน |
|---|---:|---|
| Backend business rules/API | pending | ต้องรัน pytest กับ SQL Server/ODBC Driver 18 ของเครื่องปลายทาง |
| Python lint | ผ่าน | Ruff ตรวจ app, tests และ Alembic environment |
| SQL Server migration | ผ่านด้าน schema compile | Alembic ใช้ metadata แบบ SQL Server และต้องทดสอบกับ instance จริง |
| Schema drift | ผ่าน | Alembic check รายงาน `No new upgrade operations detected` |
| Frontend type/build | ผ่าน | TypeScript build และ Vite production bundle |
| API startup | ผ่าน | Uvicorn start สำเร็จ |
| Health endpoint | ผ่าน | database `ok`, LINE/Google `mock`, Gemini/notifications disabled |
| OpenAPI | ผ่าน | HTTP 200, schema 29,311 bytes ณ เวลาทดสอบ |
| Backend Docker image | pending | Python 3.12 + ODBC Driver 18 + uv lockfile |
| Frontend Docker image | ผ่าน | Node 24 build + Nginx runtime, image `BA_PMnotification-frontend:test` |
| Container smoke checks | ผ่าน | Backend import สำเร็จ และ Nginx config syntax ผ่านเมื่อมี Compose service hostname |
| Production Compose config | ผ่าน | `docker compose --env-file .env ... config --quiet` |
| Full Compose cold start | pending | ต้องมี SQL Server reachable ก่อน migration/backend health |
| HTTPS reverse proxy | ผ่าน | HTTP redirect, HTTPS 200, security headers และ `/api/v1/health` ผ่าน Caddy |
| Admin bootstrap/login | ผ่าน | สร้าง Admin แบบ interactive ใน container, รับ bearer token และเรียก protected API HTTP 200 |
| Backup/restore rehearsal | ผ่าน | custom-format dump + SHA-256, restore เข้า isolated database และ counts/ข้อมูลตรงต้นทาง |
| Restore safety guard | ผ่าน | สคริปต์ปฏิเสธ target ที่ไม่ขึ้นต้นด้วย `BA_PMnotification_restore` |
| Database outage recovery | pending | ต้องทดสอบกับ SQL Server จริง; worker/scheduler มี retry handling |
| Scheduler fast retry | ผ่าน | หลัง outage scheduler retry สำเร็จใน 30 วินาที ไม่รอรอบปกติ 1 ชั่วโมง |
| Production secret guard | ผ่าน | production ปฏิเสธ generated development secret และยอมรับ explicit secret ที่ยาวตามเกณฑ์ |
| Webhook relay controls | ผ่าน | wrong path 404, wrong method 403, body เกิน 1 MiB 413 และ burst เกิน limit 429 |
| Webhook HMAC/dedup | ผ่าน | valid signature accepted 1 ครั้ง, duplicate accepted 0 และ invalid signature 401 |
| Relay backend recovery | ผ่าน | relay resolve Docker DNS ใหม่หลัง backend recreate และกลับมาส่งต่อ HTTP 200 |
| Frontend proxy recovery | ผ่าน | recreate backend container แล้ว HTTPS frontend/API กลับ HTTP 200 โดยไม่ recreate frontend |

## Business rules ที่ทดสอบ

- Automatic frequency 1, 2, 3, 4, 6 และ 12 ครั้งต่อปี
- Start month ที่วนข้ามปีและเรียงเดือนตามปฏิทิน
- Manual months ปฏิเสธเดือนซ้ำ
- Plan approval สร้าง Slots ครบใน transaction และ duplicate yearly plan ถูกปฏิเสธ
- Thai numeric/named date, Buddhist Era และ relative date ใน Asia/Bangkok
- XLSX row validation
- Hospital normalization และ circular month distance
- LINE HMAC signature ถูก/ผิด
- Unknown hospital สร้าง reviewable Draft
- Draft อนุมัติเป็น hospital ใหม่หรือ match พร้อม alias ได้
- Dependent Draft ปฏิเสธการอนุมัติผิดลำดับ และอนุมัติ Hospital -> Equipment -> PM Plan ได้ครบ
- Hospital confirmation เก็บ revision ที่ยืนยัน
- Technician date change สร้าง revision 2, คง Slot และ confirmed revision เดิม
- Duplicate appointment ใน Slot เดิมถูกปฏิเสธ
- Appointment enum ไม่มี `COMPLETED`
- LINE Flex Message มี confirm/reschedule actions ตามชนิด token
- Technician date change ออก token ที่อนุญาตเฉพาะ reschedule
- Google hospital staging import ทำซ้ำได้โดยไม่สร้างซ้ำ
- Google stale version ถูกเก็บเป็น conflict โดยไม่ทับข้อมูลจริง
- Google outbound mock retry ถูกจำกัดจำนวนครั้ง และ duplicate hospital code ถูกเก็บเป็น failed event
- Anonymous ถูกปฏิเสธ, Viewer อ่านได้แต่แก้ master data ไม่ได้ และ Admin สร้างได้
- Admin bootstrap ปฏิเสธอีเมลสงวน/รหัสผ่านสั้น, normalize อีเมล และ hash รหัสผ่าน

## ไม่ผ่านหรือยังรันไม่ได้

- Cloud Desktop เปิด browser ไม่ได้เพราะ browser runtime unavailable
- Playwright ดาวน์โหลด Chromium ไม่ได้เพราะ CDN ตอบ HTTP 403 จึงยังไม่มี visual/E2E browser result
- Real LINE, Google Sheets, Google Drive และ Gemini ไม่ได้ทดสอบเพราะไม่มี credentials และไม่มีสิทธิ์ส่งจริง
- Public internet/TLS tunnel และ LINE Verify Webhook จริงยังไม่ได้ทดสอบ

Docker build ครั้งแรกใน execution environment ติด proxy CA แบบ self-signed ทั้ง PyPI และ npm registry จากนั้น build ผ่านเมื่อส่ง CA เป็น BuildKit secret; certificate ไม่ถูก copy หรือฝังใน image

ไม่มีการนับรายการที่ไม่ได้รันเป็น test ผ่าน

# รายงานการทดสอบล่าสุด — 23 พฤศจิกายน 2026

## ผลการตรวจหลังเพิ่ม Google production adapter

- SQL Server/ODBC Driver 18: รอทดสอบบนเครื่องปลายทาง
- Ruff: ผ่าน `ruff check app tests alembic --exclude alembic/versions`
- Frontend: ผ่าน `npm ci && npm run build`
- Alembic: migration `upgrade head` ผ่าน
- Google operations retry action: ผ่าน backend regression และ frontend TypeScript/Vite build
- LINE Q&A parser และ bounded reply payload: ผ่าน
- Google Sheets stable row update: ผ่าน provider contract test สำหรับ existing row และไม่เพิ่มข้อมูลซ้ำเมื่อ retry
- Google Drive folder routing: ผ่าน missing-folder safety test
- LINE Messaging API adapter: ผ่าน provider contract tests ด้วย fake HTTP client; ไม่มีการเรียก endpoint จริง
- Gemini adapter: ผ่าน JSON contract/fallback tests ด้วย fake HTTP client; ไม่มีการเรียก endpoint จริง
- Intake AI suggestion: เก็บเป็น review-only ใน `parsed_data.ai_suggestion` และไม่อนุมัติอัตโนมัติ
- Full local Compose: migration สำเร็จ, ทุก service healthy, HTTPS health/login/dashboard ผ่าน HTTP 200
- OpenAPI proxy: `/api/docs` และ `/openapi.json` ส่งถึง backend ได้ถูกต้อง

การทดสอบครั้งนี้ไม่ใช้ Google credentials และไม่มีการส่งข้อมูลออกไปยัง Google Workspace จริง

คู่มือทดลองบนโน้ตบุ๊กถูกเพิ่มใน `docs/LAPTOP_TEST.md` พร้อมคำสั่ง Windows PowerShell และ macOS/Linux

การเปลี่ยน Login เป็น User ID/Password ผ่าน frontend build และ Python compile check แล้ว; integration test ต้องรันกับ SQL Server ของเครื่องปลายทาง

การสร้าง Google Sheets workbook template รอบล่าสุดผ่าน: สร้างไฟล์ `output/BA_PMnotification_MASTER.xlsx` สำเร็จ ตรวจสอบชื่อชีต 17 ชีตและหัวคอลัมน์ของ Input tabs แล้ว; ยังไม่ได้ทดสอบกับ Google credentials จริง

หลังเพิ่มหน้า Admin กรอกข้อมูลฐานข้อมูล: `python -m compileall -q backend/app`, `git diff --check` และ `npm run build` ผ่าน; ยังไม่ได้รัน integration test ที่ต้องใช้ SQL Server จริงในรอบนี้

หลังปรับ local password policy และ Admin repair command: backend compile, `git diff --check` และ frontend build ผ่าน; ยังไม่ได้ทดสอบสิทธิ์กับฐานข้อมูลของผู้ใช้โดยตรง

หลังเพิ่ม User management endpoints และ UI: backend compile, `git diff --check` และ frontend production build ผ่าน; ยังไม่ได้รัน integration test ที่ต้องใช้ SQL Server จริง

## ตรวจการซ่อนโรงพยาบาลที่ปิดใช้งาน — 27 พฤศจิกายน 2026

- หน้าโรงพยาบาลเรียก `/hospitals?active=true` จึงไม่แสดงรายการที่ปิดใช้งานแล้ว
- แยก React Query key ระหว่างรายการ `active` และ `all` ป้องกัน cache จากหน้าประวัติทำให้รายการปิดใช้งานกลับมาแสดง
- `git diff --check` ผ่าน
- `npm run build` ผ่าน TypeScript และ Vite production build

## ตรวจข้อมูลระบุตัวอุปกรณ์ในแผน PM — 27 พฤศจิกายน 2026

- ตัวเลือกสร้างแผน PM ทั้งสองหน้าแสดงโรงพยาบาล ชื่ออุปกรณ์ รุ่น เลขเครื่อง และสถานที่ติดตั้ง
- แสดงเฉพาะอุปกรณ์ที่ยังใช้งานอยู่ในหน้าวางแผน PM
- หน้าฐานข้อมูลอุปกรณ์และรายการในหน้า Admin แสดงเลขเครื่องและสถานที่ติดตั้ง
- `git diff --check` ผ่าน
- `npm run build` ผ่าน TypeScript และ Vite production build

## ตรวจรอบ PM ข้ามปีและตัวเลือกข้อมูลที่ใช้งาน — 27 พฤศจิกายน 2026

- ปีแผน 2569 เดือนเริ่มต้นตุลาคม ความถี่ 4 ครั้ง แสดง `ตุลาคม 2569`, `มกราคม 2570`, `เมษายน 2570`, `กรกฎาคม 2570`
- PM Slot ใช้ปีจริงของแต่ละรอบเมื่อข้ามปี ไม่บังคับทุกรอบให้อยู่ในปีเริ่มต้น
- Backend ปฏิเสธการสร้างแผนใหม่ให้อุปกรณ์ของโรงพยาบาลที่ปิดใช้งาน
- Dropdown ในหน้าวางแผน รอบ PM ปฏิทินนัดหมาย และอนุมัติข้อมูลช่าง ตัดโรงพยาบาล/อุปกรณ์ที่ปิดใช้งาน
- รายการประวัติยังใช้ข้อมูลโรงพยาบาลทั้งหมดเพื่อรักษาชื่ออ้างอิงเดิม
- Unit tests ที่ไม่ใช้ฐานข้อมูลผ่าน 10 tests และ Preview API แสดงปี พ.ศ. ข้ามปีถูกต้อง
- Ruff ผ่าน และ `npm run build` ผ่าน TypeScript/Vite
- SQL Server integration tests รอบนี้ยังไม่ได้รันใน execution host เพราะไม่มี ODBC Driver 18; ต้องยืนยันซ้ำบน SQLEXPRESS ของเครื่องทดสอบ

## ตรวจการซ่อมแผนเดิม — 27 พฤศจิกายน 2026

- เพิ่มคำสั่งคำนวณแผนเดิมใหม่โดยคง `annual_plan` เดิมและแทนที่เฉพาะ PM Slot
- ปฏิเสธการคำนวณใหม่เมื่อมีนัดหมายอ้างถึงรอบเดิม เพื่อรักษาประวัติ
- Service smoke test ยืนยันว่าแผนเริ่มมกราคมเปลี่ยนเป็นรอบ `ตุลาคม 2569`, `มกราคม 2570`, `เมษายน 2570`, `กรกฎาคม 2570` ได้
- Frontend มีปุ่ม `คำนวณแผนเดิมใหม่` พร้อมข้อความยืนยันก่อนดำเนินการ

## ตรวจ Planner แบบเลือกเป็นลำดับ — 27 พฤศจิกายน 2026

- แยก dropdown เป็น `โรงพยาบาล` และ `อุปกรณ์` โดยอุปกรณ์แสดงเฉพาะโรงพยาบาลที่เลือก
- เปลี่ยนปี จำนวนครั้ง หรือเดือนเริ่มต้นแล้ว Preview เรียกคำนวณใหม่ด้วย query key ใหม่ทันที
- สถานะสำเร็จ/ผิดพลาดจากการสร้างหรือคำนวณแผนเดิมถูกล้างเมื่อเปลี่ยนข้อมูล
- `git diff --check` และ `npm run build` ผ่าน

## ตรวจค่าเริ่มต้นวันที่ประเทศไทย — 27 พฤศจิกายน 2026

- คำนวณปีและเดือนปัจจุบันด้วยเขตเวลา `Asia/Bangkok` ไม่ขึ้นกับเขตเวลาของเครื่องที่รันระบบ
- หน้า Planner และหน้า Admin กรอกฐานข้อมูลเริ่มที่ปี พ.ศ. และเดือนปัจจุบัน แทนการบวกหนึ่งปีและบังคับเดือนมกราคม
- วันที่อนุมัตินัดใช้วันที่ที่ช่างเสนอ และคงช่องว่างไว้เมื่อรายการจากช่างไม่มีวันที่ เพื่อไม่สร้างวันนัดโดยการคาดเดา
- ทดสอบเส้นแบ่งวันไทย: `2026-12-31T16:59:59Z` ยังเป็น 31 ธันวาคม 2026 และ `17:00:00Z` เปลี่ยนเป็น 1 มกราคม 2027 ถูกต้อง
- `git diff --check` และ `npm run build` ผ่าน
- `npm run lint` ยังรันไม่ได้เพราะ repository ไม่มี `eslint.config.js`; ไม่ได้นับเป็นผลผ่าน

## ตรวจไฟล์คำสั่งเปิดระบบ — 28 พฤศจิกายน 2026

- เพิ่ม `RUN_COMMANDS.txt` สำหรับ Git Bash บน Windows โดยใช้ path ของ repository ปัจจุบัน
- แยกคำสั่งรันปกติ คำสั่งหลัง `git pull` การตรวจ health การซ่อม Admin และ Worker/Scheduler ชัดเจน
- ไม่ฝังรหัสผ่านฐานข้อมูลหรือ secret ลงในไฟล์

## ตรวจการเพิ่มโรงพยาบาลต่อเนื่อง — 28 พฤศจิกายน 2026

- เพิ่ม regression test สำหรับสร้างโรงพยาบาลสองรายการต่อเนื่อง โดยให้ Backend สร้างรหัสภายในคนละค่า
- Backend ตัดช่องว่างหัวท้ายชื่อโรงพยาบาล และ rollback transaction เมื่อรหัสชนกัน
- หน้าโรงพยาบาลและหน้า Admin ล้างช่องและโฟกัสกลับหลังบันทึก พร้อมแสดงข้อความว่าสามารถกรอกรายการถัดไปได้
- หน้า Admin เลือกโรงพยาบาลที่เพิ่งสร้างในฟอร์มเพิ่มอุปกรณ์ให้อัตโนมัติ
- `ruff check app tests alembic --exclude alembic/versions`, Python compile และ Frontend production build ผ่าน
- SQL Server integration test ยังรันไม่ได้ใน execution host เพราะไม่มี Microsoft ODBC Driver 18; เพิ่ม test ไว้ให้รันซ้ำบนเครื่อง SQLEXPRESS ของผู้ใช้

## ตรวจแผน PM ของโรงพยาบาลใหม่ — 29 พฤศจิกายน 2026

- เพิ่ม regression test ครบเส้นทางสร้างโรงพยาบาล อุปกรณ์ แผน และตรวจว่า `/slots` คืนรอบของอุปกรณ์ใหม่ครบ
- หน้า Admin เลือกอุปกรณ์ที่เพิ่งบันทึกให้ขั้นสร้างแผน PM โดยอัตโนมัติ
- เปลี่ยนข้อความปุ่ม Preview ให้ระบุว่ายังไม่บันทึก และแสดงคำเตือนให้กดปุ่มสร้างรอบ PM จริง
- หลังบันทึกแผนสำเร็จมีลิงก์เปิดหน้ารอบ PM; หน้ารอบ PM บังคับโหลดข้อมูลใหม่เมื่อเปิดและมีปุ่มอัปเดตรายการ
- Python compile, Ruff และ Frontend production build ผ่าน; SQL Server integration test รอรันบนเครื่องที่มี ODBC Driver 18

## ตรวจจำนวนรายการและเสถียรภาพหน้าจอ — 30 พฤศจิกายน 2026

- หน้ารายการแสดงจำนวนทั้งหมด และหน้าที่มีตัวกรองแสดงจำนวนที่เห็นเทียบกับทั้งหมด
- ระหว่าง refetch แสดงสถานะ `กำลังอัปเดต` โดยยังคงข้อมูลเดิมบนหน้าจอ
- React Query เก็บข้อมูลสด 15 วินาที รีเฟรชเมื่อกลับเข้าแท็บ/เชื่อมต่อใหม่ และเก็บ cache ที่ไม่ได้ใช้งานไม่เกิน 10 นาที
- Frontend API ยกเลิกคำขอที่ค้างเกิน 20 วินาทีและแสดงข้อความแยกระหว่าง Backend ช้ากับเชื่อมต่อไม่ได้
- SQLAlchemy ตรวจ connection ก่อนใช้, recycle ทุก 30 นาที และหยุดรอ pool ภายใน 10 วินาที
- Python compile, Ruff, `git diff --check` และ Frontend production build ผ่าน

## ตรวจ Dashboard, เมนู และความพร้อม UAT — 30 พฤศจิกายน 2026

- Dashboard นับอุปกรณ์จาก current appointment revision ตามปีปฏิทินของวันนัด ไม่รวมสถานะยกเลิก และนับ equipment ID ไม่ซ้ำภายในเดือน
- กราฟแสดง 12 เดือน แยกสีตามชื่ออุปกรณ์ พร้อมยอดเครื่อง-เดือนและ empty state
- Sidebar จัดเป็น 5 หมวดแบบยุบ/ขยาย และเปิดหมวดของหน้าปัจจุบันอัตโนมัติ; route ภายในเดิมยังอยู่ครบ
- Topbar อ่านชื่อ/สิทธิ์จาก `/auth/me` และแสดงวันเวลา `Asia/Bangkok` อัปเดตทุกวินาที
- `/health` เพิ่ม readiness flags ที่ไม่เปิดเผย credentials; หน้า Settings แสดง checklist สำหรับ LINE/Google และยืนยัน UAT kill switch
- `ruff check app tests` ผ่าน
- Backend regression suite ผ่าน `69 tests` บน SQLite test schema ชั่วคราว
- Frontend `npm run build` ผ่าน TypeScript และ Vite production build
- ชุด integration ที่ชี้ SQL Server จริงยังต้องรันบนเครื่อง SQLEXPRESS เพราะ execution host ไม่มี Microsoft ODBC Driver 18

## ตรวจแก้ Sidebar และรายละเอียด Monthly Appointments — 30 พฤศจิกายน 2026

- เมนู `ภาพรวม` เป็นลิงก์หน้าเดียวโดยไม่สร้างหัวข้อแม่ชื่อซ้ำ
- เมื่อย่อ Sidebar ระบบ flatten เมนูทุกหมวดเป็นไอคอนหน้าจริงครบ 17 หน้า พร้อม title และ active state
- ซ่อนข้อความเมนูออกจาก layout ในโหมดย่อและปิด horizontal overflow ป้องกันไอคอนถูกดันหรือตัดครึ่ง
- Dashboard API ส่งแผนนัดหมายปัจจุบันแยกตามเดือน โดยไม่รวมรายการยกเลิก
- รายการนัดแสดงโรงพยาบาล ชื่อเครื่อง รุ่น เลขเครื่อง และสถานที่ พร้อม dropdown เลือกเดือน
- ตรวจผ่าน Browser UAT ด้วยข้อมูลจำลองสองโรงพยาบาล และยืนยันว่าเมนูย่อเข้าถึงลิงก์หน้าจริงทั้งหมด
- Backend regression suite ผ่าน 69 tests, Ruff ผ่าน และ Frontend production build ผ่าน

## ตรวจ Dashboard ให้ยึดแผน PM — 30 พฤศจิกายน 2026

- เปลี่ยนแหล่งข้อมูลกราฟรายเดือนจากวันใน Appointment revision เป็น `PMSlot.plan_year` และ `PMSlot.planned_month`
- เครื่องที่อยู่ในแผนแต่ยังไม่มี Appointment ถูกนับในกราฟและแสดงเป็น `ยังไม่กำหนดวัน`
- Appointment ที่ถูกยกเลิกไม่ลบรอบออกจากแผน แต่กลับไปแสดงเป็นรอวันนัด
- Regression test สร้างแผน Chiller 4 รอบในเดือน 2, 5, 8, 11 โดยไม่มี Appointment และยืนยันว่ากราฟ/รายการแผนแสดงครบ
- Backend tests ผ่าน 69 tests, Ruff ผ่าน และ Frontend production build ผ่าน

# ผลทดสอบ 1 ธันวาคม 2569 — LINE group discovery

- Backend regression ผ่าน 70 รายการบนฐานทดสอบ SQLite
- Ruff ผ่าน ไม่มี lint error
- Frontend TypeScript และ production build ผ่าน
- ทดสอบ LINE provider ดึงชื่อกลุ่มจาก Group Summary API และทดสอบ webhook บันทึกกลุ่มที่ตรวจพบแล้ว
- ชุด SQL Server บน Cloud รันไม่ได้เพราะไม่มี Microsoft ODBC Driver 18; ต้องรัน `python -m alembic upgrade head` และ UAT ซ้ำบนเครื่อง Windows ที่มี SQL Server

# ผลทดสอบ 1 ธันวาคม 2569 — วันที่และการจับคู่ข้อมูลช่าง

- Backend regression ผ่าน 73 รายการบนฐานทดสอบ SQLite
- ยืนยัน `12/12/69 → 2026-12-12`, `12/12/70 → 2027-12-12`, พ.ศ. 4 หลักและ ค.ศ. 4 หลัก
- ยืนยันว่าปี 3 หลักไม่ถูกตีความเป็นวันที่ และ alias โรงพยาบาลถูกจัดเป็นผลจับคู่อันดับแรก 100%
- Ruff และ Frontend production build ผ่าน

# ผลทดสอบ 1 ธันวาคม 2569 — LINE notification outbox

- หน้า Admin แสดงสถานะและสาเหตุของงานส่ง LINE พร้อมรีเฟรชทุก 5 วินาที
- ทดสอบ API รายการงานและเปลี่ยน `REVIEW_REQUIRED → PENDING` ผ่านปุ่มส่งซ้ำ
- ต้องเปิด Worker และเปลี่ยน kill switch ใน `.env` ก่อนส่งออก LINE จริง

# ผลทดสอบ 1 ธันวาคม 2569 — Archive และลบถาวร

- ทดสอบโรงพยาบาลและกลุ่ม LINE ว่าห้ามลบถาวรก่อน Archive
- ทดสอบ Archive แล้วจึงลบถาวรสำเร็จ พร้อมคงข้อจำกัดข้อมูลอ้างอิง
- อุปกรณ์และผู้ใช้ยังใช้ flow Archive/ปิดใช้งานก่อนลบตามเดิม

# ผลทดสอบ 1 ธันวาคม 2569 — แก้ข้อความก่อนส่ง LINE

- ทดสอบ Admin แก้ข้อความใน notification job และ API ส่งค่าข้อความใหม่กลับถูกต้อง
- ทดสอบ Flex message ใช้ข้อความใหม่โดยยังมีปุ่ม “ยืนยันนัดหมาย” และ “ขอเลื่อนนัด” ครบ
- LINE text reply ใช้ custom message เช่นเดียวกันเมื่อมีการแก้ไข

# ผลทดสอบ 1 ธันวาคม 2569 — เดาชื่อโรงพยาบาล

- ทดสอบชื่อพิมพ์คลาดเคลื่อน `ภูมพล` จับคู่กับ `โรงพยาบาลภูมิพลอดุลยเดช` ได้เหนือเกณฑ์อัตโนมัติ
- ทดสอบข้อความชื่อจากช่างถูกบันทึกเป็น alias หลัง Admin เลือกและอนุมัตินัด
- ยังคงแสดงตัวเลือก 3 อันดับเพื่อให้ Admin แก้เมื่อผลลัพธ์สูสีกัน ลดความเสี่ยงส่งผิดโรงพยาบาล

# ผลทดสอบ 1 ธันวาคม 2569 — Archive นัดหมาย

- ทดสอบห้ามลบถาวรหากนัดยังไม่ถูกยกเลิก
- ทดสอบยกเลิก/Archive แล้วลบถาวรสำเร็จ
- ยืนยันว่า appointment revision และ notification job ที่อ้างถึงนัดถูกลบตาม ไม่เหลือ foreign-key ค้าง

# ผลทดสอบ 1 ธันวาคม 2569 — งาน LINE ค้าง PENDING

- ทดสอบปลดงาน `REVIEW_REQUIRED → PENDING` และกด “ส่งตอนนี้” ซ้ำขณะเป็น PENDING ได้
- ยืนยันงานใหม่ใช้เวลา UTC จากแอป ไม่รอคลาดเคลื่อนตาม timezone ของ SQL Server

# ผลทดสอบ 1 ธันวาคม 2569 — LINE postback ยืนยันนัด

- จำลอง signed webhook จากกลุ่มโรงพยาบาล กด postback ยืนยันนัด และตรวจสถานะเปลี่ยนเป็น CONFIRMED
- ยืนยันว่าระบบสร้าง `LINE_TEXT_REPLY` กลับไปยัง group ID เดิม พร้อมข้อความยืนยันสำเร็จ
- ตรวจข้อความตอบกลับการขอเลื่อนนัดให้ถามวันที่สะดวกจากโรงพยาบาลโดยตรง

# ผลทดสอบ 1 ธันวาคม 2569 — ลบรายการจากตารางช่าง

- ทดสอบลบ intake ที่ยังไม่สร้างนัดสำเร็จและหายจากฐานข้อมูล
- ทดสอบป้องกันการลบรายการที่แปลงเป็นนัดหมายแล้วด้วยสถานะ 409

# ผลทดสอบ 11 ธันวาคม 2569 — อนุมัติเลื่อนนัดและปรับ UX

- เพิ่มขั้นตอน Admin อนุมัติคำขอเลื่อนนัด สร้าง Revision ใหม่ และส่งข้อเสนอวันใหม่กลับกลุ่ม LINE เดิม
- ทดสอบสถานะเปลี่ยนจาก `RESCHEDULE_REQUESTED` เป็น `PENDING_CONFIRMATION` พร้อม action ยืนยันและขอเลื่อนนัด
- ปรับปฏิทินเป็นมุมมองวาระรายเดือน พร้อมค้นหา กรองโรงพยาบาล อุปกรณ์ เดือน และสถานะ
- เพิ่มข้อความกลางสำหรับกำลังดำเนินการ สำเร็จ และไม่สำเร็จ รวมถึงหน้าเข้าสู่ระบบ
- Backend ผ่าน 84 tests และ Ruff; Frontend production build ผ่าน

# ผลทดสอบ 11 ธันวาคม 2569 — จับวันที่ตอบกลับสำหรับเลื่อนนัด

- จำลองโรงพยาบาลกดขอเลื่อนนัดและพิมพ์ `สะดวกวันที่ 20/12/69` ระบบบันทึกวันที่เสนอใหม่โดยยังรอ Admin อนุมัติ
- ทดสอบปฏิเสธวันที่ย้อนหลังเกิน 30 วันทั้งตอนรับข้อความ LINE และตอน Admin อนุมัติ
- ยืนยันว่าคำขอที่ถูกปฏิเสธไม่เขียนทับวันที่เสนอเดิม
- Backend ผ่าน 85 tests และ Ruff; Frontend production build ผ่าน

