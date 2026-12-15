# แก้ให้ผู้เขียนแก้ใน Ticket เดิมที่ถูกตีกลับได้ (ฝั่งผู้ใช้)

วางทับไฟล์ตามพาธเดิม ไม่ต้องรัน migration เพิ่ม (ใช้ของ 20261215000000_add_changes_requested.sql เดิม)

- app/Profile/page.tsx — ดึง changes_requested_at/note, ปุ่ม "แก้ไขและส่งใหม่ (Ticket เดิม)" ใน modal
- app/Novels/[id]/Edit/page.tsx — รับ ?ticket=<id> เติมฟอร์มจากฉบับที่ถูกตีกลับ + แสดงข้อความแอดมิน
- app/Novels/[id]/Manage/page.tsx — รับ ?ticket=<id> เติมฟอร์ม (เพิ่ม/แก้ตอน) + แสดงข้อความแอดมิน ส่งสำเร็จแล้วล้าง ?ticket
- lib/ticketRequests.ts — เพิ่ม loadChangesRequestedTicket()

การส่งยังผ่าน resubmitChangesRequestedTicket → /api/tickets/resubmit (UPDATE Ticket เดิม, เนื้อหาไม่เปลี่ยนจะตอบ 409)

สถานะ Ticket มีแค่ "เปิด" / "ปิดแล้ว" เท่านั้น (ไม่มีป้ายสถานะเพิ่ม) ปุ่ม "แก้ไขและส่งใหม่" แสดงเมื่อ Ticket เปิดและถูกขอให้แก้
