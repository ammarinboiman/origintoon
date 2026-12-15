# นิยายที่ขอเผยแพร่แล้วถูกตีกลับ → แก้ใน Ticket เดิมได้ (ฝั่งผู้ใช้ + แอดมิน)

วางทับไฟล์ตามพาธเดิม

- app/api/admin/data/route.ts — ตอนกด "ขอให้แก้ไขนิยาย" ตั้ง changes_requested_at/note ที่ Ticket publish_novel ด้วย (อนุมัติ/ปฏิเสธจะล้างค่านี้) และใช้ digest นิยายจากไฟล์กลาง
- lib/novelDigest.ts — (ไฟล์ใหม่) novelContentDigest ใช้ร่วมกันทั้งแอดมินและ API ผู้เขียน
- app/api/tickets/resubmit-novel/route.ts — (ไฟล์ใหม่) ผู้เขียนส่งฉบับแก้ไข: ตรวจสิทธิ์/สถานะ/ปก, ไม่รับถ้าเนื้อหาไม่เปลี่ยน (409), อัปเดตแถวนิยายผ่าน service role (ไม่พึ่ง RLS) แล้วคง Ticket เดิมไว้เป็น "เปิด"
- lib/ticketRequests.ts — เพิ่ม loadChangesRequestedNovelTicket() และ resubmitChangesRequestedNovel()
- app/Novels/[id]/Edit/page.tsx — รับ ?ticket=<id> ของ Ticket นิยาย แสดงข้อความแอดมิน และส่งเข้า Ticket เดิม
- app/Profile/page.tsx — Ticket publish_novel ที่ถูกขอให้แก้ มีปุ่ม "แก้ไขและส่งใหม่ (Ticket เดิม)"
- supabase/migrations/20261215010000_backfill_novel_ticket_changes_requested.sql — (ไม่บังคับ) ย้อนใส่สถานะให้ Ticket เก่าที่ถูกขอแก้ไว้แล้ว

ไม่ต้องเพิ่มสถานะใหม่: ยังมีแค่ "เปิด" / "ปิดแล้ว" ฝั่งแอดมินรู้ว่าแก้แล้วจากการเทียบ digest ที่มีอยู่แล้ว
ยังไม่ได้ครอบคลุม: ตอนที่ถูกตีกลับโดยตรง (ตาราง chapters) ที่ไม่ได้มาจากคำขอ manage_chapter

---

# กันกดส่ง Ticket ซ้ำ (ฝั่งสมาชิก)

- app/api/tickets/resubmit/route.ts และ app/api/tickets/resubmit-novel/route.ts — ส่งฉบับเดียวกับที่ส่งเข้า Ticket ไปแล้วอีกครั้ง ตอบ 409 "ส่งฉบับนี้ไปแล้ว รอแอดมินตรวจสอบ" (เดิมรับเงียบ ๆ แล้วเขียนทับซ้ำ)
- app/Novels/[id]/Edit/page.tsx — หลังส่งสำเร็จ กด Enter ซ้ำระหว่างรอเปลี่ยนหน้าไม่ได้แล้ว
- components/NovelCreateForm.tsx — เพิ่ม ref lock กันกดส่งซ้ำตอนสร้างนิยาย (เดิมใช้ state อย่างเดียว กดเร็วอาจได้นิยายและ Ticket ซ้ำ)

---

# ตรวจฝั่งตอนที่ถูกขอให้แก้ (manage_chapter) — แก้บั๊กเปิด Ticket ใหม่เมื่อเปลี่ยนเลขตอน

ปัญหา: การจับคู่ Ticket เดิมใช้คีย์ `manage_chapter:<operation>:<novelId>:<เลขตอน>` ถ้าผู้เขียนแก้เลขตอนตามที่แอดมินขอ (มีพรีเซ็ต "ชื่อตอน/เลขตอน") ระบบหา Ticket เดิมไม่เจอ แล้วเปิด Ticket ใหม่ ปล่อยใบเดิมค้างเป็น "รอผู้เขียนแก้"

แก้:
- app/api/tickets/resubmit/route.ts — รับ `ticketId` ระบุ Ticket ที่จะส่งเข้า (ต้องเป็นของผู้ใช้ ยังเปิด ถูกขอให้แก้ และประเภท/ตอนที่แก้ตรงกับของเดิม ไม่งั้นตอบ 409 ไม่เปิดใบใหม่) ถ้าไม่ส่ง `ticketId` ใช้การจับคู่ด้วยคีย์แบบเดิม
- lib/ticketRequests.ts — resubmitChangesRequestedTicket รับ ticketId เพิ่ม
- app/Novels/[id]/Manage/page.tsx, app/Novels/[id]/Edit/page.tsx — ส่ง ticketId ของ Ticket ที่เปิดมาแก้
- app/api/admin/data/route.ts — อนุมัติคำขอแก้ตอน ล้างสถานะ "ขอให้แก้" ที่ค้างในแถวตอนด้วย

---

# วนลูป ขอแก้ → ผู้เขียนแก้แล้วส่ง → ล็อกปุ่มรอแอดมิน → (อนุมัติ/ปฏิเสธ/ขอแก้อีกรอบ)

**ต้องรัน migration ก่อนวางโค้ด:** `supabase/migrations/20261215020000_add_changes_resubmitted.sql`
(เพิ่มคอลัมน์ `tickets.changes_resubmitted_at` และย้อนใส่ค่าให้ Ticket คำขอที่ส่งฉบับแก้ไขไปแล้ว — ถ้าไม่รัน หน้า Profile จะโหลด Ticket ไม่ขึ้นเพราะ select คอลัมน์นี้)
ลำดับรัน: 20261215000000 → 20261215010000 (ไม่บังคับ) → 20261215020000

สถานะต่อ Ticket (ผู้ใช้เห็นแค่ เปิด/ปิดแล้ว):
1. แอดมินกด "ขอให้แก้ไข" → changes_requested_at ตั้งค่า, changes_resubmitted_at = null → สมาชิกเห็นปุ่ม "แก้ไขและส่งใหม่"
2. สมาชิกแก้แล้วส่ง → API ตั้ง changes_resubmitted_at → ปุ่มหายจากหน้า Profile, เปิดหน้าแก้ซ้ำไม่ได้, API ตอบ 409 ถ้าส่งซ้ำ
3. แอดมินเห็นป้าย "ผู้เขียนแก้ไขแล้ว" (เทียบ digest) แล้วเลือก:
   - อนุมัติ/ปฏิเสธ/ลบ → Ticket ปิด วนลูปจบ
   - ขอให้แก้ไขอีก → changes_resubmitted_at = null, digest ใหม่ → กลับไปข้อ 1 (วนซ้ำได้ไม่จำกัด)
4. ระหว่างข้อ 1 (รอสมาชิกแก้) แอดมินอนุมัติหรือขอแก้ซ้ำไม่ได้ (409) ปฏิเสธ/ลบเพื่อปิด Ticket ได้เท่านั้น

ไฟล์ที่เกี่ยวข้อง: app/api/admin/data/route.ts, app/api/tickets/resubmit/route.ts, app/api/tickets/resubmit-novel/route.ts, lib/ticketRequests.ts, app/Profile/page.tsx, app/Novels/[id]/Edit/page.tsx, app/Novels/[id]/Manage/page.tsx

---

# ไม่เปิดใบแจ้งเตือนซ้ำตอนแอดมินกด "ขอให้แก้ไข"

ปัญหา: ตอนขอให้แก้ ระบบอัปเดต Ticket เดิม แล้วยังสร้างใบ `admin_notice` ใหม่ ("กรุณาแก้ไขคำขอ: ...") สถานะ "ปิดแล้ว" อีกใบ → สมาชิกเห็น Ticket ซ้ำ และกล่องข้อความขึ้นข้อความเดียวกันสองที่

แก้ใน app/api/admin/data/route.ts:
- คำขอ (แก้นิยาย/เพิ่ม-แก้ตอน): ข้อความไปอยู่ที่ Ticket เดิม (admin_note) อย่างเดียว ไม่สร้างใบแจ้งเตือนใหม่ ป้ายแจ้งเตือนที่ Navbar และกล่องข้อความยังทำงาน เพราะดูจาก admin_note + updated_at ของ Ticket เดิม
- นิยายที่ขอเผยแพร่: ถ้ามี Ticket publish_novel เดิมที่ถูกอัปเดตแล้ว จะไม่สร้างใบแจ้งเตือนซ้ำ (และไม่เขียนทับ admin_note ด้วยข้อความ "เหตุผลที่ไม่ผ่านการอนุมัติ")
- ใบแจ้งเตือนเก่าที่เคยถูกสร้างไว้ยังอยู่ในฐานข้อมูล (ดูสคริปต์ลบแบบเลือกได้ในคำตอบ)
