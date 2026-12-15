-- (ไม่บังคับ) ย้อนใส่สถานะ "ถูกขอให้แก้" ให้ Ticket ขอเผยแพร่นิยาย (publish_novel) ที่แอดมินขอให้แก้ไว้ก่อนอัปเดตนี้
-- เพื่อให้ผู้เขียนเห็นปุ่ม "แก้ไขและส่งใหม่ (Ticket เดิม)" กับ Ticket เก่าด้วย
-- ต้องรัน 20261215000000_add_changes_requested.sql ก่อน
UPDATE public.tickets AS ticket
SET
  changes_requested_at = novel.changes_requested_at,
  changes_requested_note = novel.changes_requested_note
FROM public.novels AS novel
WHERE ticket.type = 'publish_novel'
  AND ticket.target_id::text = novel.id::text
  AND ticket.status = 'pending'
  AND ticket.changes_requested_at IS NULL
  AND novel.approval_status = 'pending'
  AND novel.changes_requested_at IS NOT NULL;
