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
