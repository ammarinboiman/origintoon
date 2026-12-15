-- เวลาที่ผู้เขียนส่งฉบับแก้ไขเข้า Ticket เดิมแล้ว (รอแอดมินตรวจอีกครั้ง)
-- มีค่า  = ผู้เขียนส่งแล้ว → ซ่อนปุ่ม "แก้ไขและส่งใหม่" และไม่รับส่งซ้ำ จนกว่าแอดมินจะอนุมัติ/ปฏิเสธ/ขอให้แก้อีกรอบ
-- เป็น null = ยังรอผู้เขียนแก้ (แอดมินขอให้แก้รอบล่าสุดแล้วยังไม่ได้ส่ง)
-- ต้องรันหลัง 20261215000000_add_changes_requested.sql
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS changes_resubmitted_at timestamptz;

-- ย้อนใส่ให้ Ticket คำขอ (general) ที่ผู้เขียนส่งฉบับแก้ไขไปแล้วก่อนอัปเดตนี้
-- (เนื้อหาปัจจุบันต่างจาก digest ตอนที่แอดมินขอให้แก้ — สูตรเดียวกับ lib/ticketDigest.ts: sha256 hex 16 ตัวแรก)
UPDATE public.tickets
SET changes_resubmitted_at = updated_at
WHERE type = 'general'
  AND status = 'pending'
  AND changes_requested_at IS NOT NULL
  AND changes_resubmitted_at IS NULL
  AND changes_requested_digest IS DISTINCT FROM
      substr(encode(sha256(convert_to(coalesce(details, ''), 'UTF8')), 'hex'), 1, 16);
