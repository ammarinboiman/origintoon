CREATE OR REPLACE FUNCTION public.require_chapter_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.role() = 'authenticated' THEN
    IF EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE id = auth.uid()
        AND role = 'admin'
    ) THEN
      RAISE EXCEPTION 'ผู้ดูแลระบบไม่สามารถสร้างหรือแก้ไขตอนได้';
    END IF;

    IF TG_OP = 'INSERT' THEN
      NEW.approval_status := 'pending';
    ELSIF OLD.approval_status = 'approved' THEN
      NEW.approval_status := 'approved';
    ELSE
      NEW.approval_status := 'pending';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS chapters_require_review ON public.chapters;

CREATE TRIGGER chapters_require_review
BEFORE INSERT OR UPDATE OF
  id, novel_id, approval_status, chapter_number, title, content, published_at
ON public.chapters
FOR EACH ROW
EXECUTE FUNCTION public.require_chapter_review();
