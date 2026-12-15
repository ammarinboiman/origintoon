-- เก็บสถานะ "แอดมินขอให้แก้ไขแล้ว" โดยคงสถานะ pending และเปิด Ticket ค้างไว้
-- digest = ลายนิ้วมือของเนื้อหาตอนที่ขอให้แก้ ใช้เทียบว่าผู้เขียนแก้แล้วหรือยัง (ไม่ต้องใช้ AI)
ALTER TABLE public.novels
  ADD COLUMN IF NOT EXISTS changes_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS changes_requested_note text,
  ADD COLUMN IF NOT EXISTS changes_requested_digest text;

ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS changes_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS changes_requested_note text,
  ADD COLUMN IF NOT EXISTS changes_requested_digest text;

ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS changes_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS changes_requested_note text,
  ADD COLUMN IF NOT EXISTS changes_requested_digest text;
