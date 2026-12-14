-- เก็บสรุปเนื้อหาตอน เพื่อใช้เป็นบริบทให้ AI สร้างตอนถัดไป
-- (สรุปครั้งเดียวต่อเนื้อหาหนึ่งเวอร์ชัน แล้วใช้ซ้ำ ไม่ต้องส่งเนื้อหาเต็มทุกครั้ง)
ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS summary text,
  ADD COLUMN IF NOT EXISTS summary_updated_at timestamp with time zone;

-- ถ้าเนื้อหาตอนถูกแก้ ให้ล้างสรุปเดิมทิ้ง เพื่อให้ระบบสรุปใหม่ในครั้งถัดไป
-- (ไม่ผูกกับ trigger chapters_require_review: การเขียนเฉพาะคอลัมน์ summary
--  ไม่ทำให้สถานะอนุมัติของตอนเปลี่ยน เพราะ trigger นั้นฟังเฉพาะคอลัมน์ id/novel_id/
--  approval_status/chapter_number/title/content/published_at)
CREATE OR REPLACE FUNCTION public.clear_chapter_summary_on_content_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.content IS DISTINCT FROM OLD.content THEN
    NEW.summary := NULL;
    NEW.summary_updated_at := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS chapters_clear_summary ON public.chapters;

CREATE TRIGGER chapters_clear_summary
BEFORE UPDATE OF content
ON public.chapters
FOR EACH ROW
EXECUTE FUNCTION public.clear_chapter_summary_on_content_change();
