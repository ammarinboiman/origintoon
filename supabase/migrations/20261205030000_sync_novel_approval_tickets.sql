-- ปิด Ticket คำขอเผยแพร่นิยายที่ยัง pending ให้ตรงกับสถานะนิยายปัจจุบัน
UPDATE public.tickets AS ticket
SET
  status = novel.approval_status,
  admin_note = CASE
    WHEN novel.approval_status = 'approved' THEN NULL
    ELSE ticket.admin_note
  END,
  updated_at = now()
FROM public.novels AS novel
WHERE ticket.type = 'publish_novel'
  AND ticket.target_id::text = novel.id::text
  AND ticket.status = 'pending'
  AND novel.approval_status IN ('approved', 'rejected');

-- ปิด Ticket pending ที่อ้างถึงนิยายซึ่งไม่มีอยู่แล้ว
UPDATE public.tickets AS ticket
SET
  status = 'rejected',
  admin_note = COALESCE(
    ticket.admin_note,
    'ปิดคำขอเนื่องจากไม่พบผลงานที่เกี่ยวข้อง'
  ),
  updated_at = now()
WHERE ticket.type = 'publish_novel'
  AND ticket.target_id IS NOT NULL
  AND ticket.status = 'pending'
  AND NOT EXISTS (
    SELECT 1
    FROM public.novels AS novel
    WHERE novel.id::text = ticket.target_id::text
  );
