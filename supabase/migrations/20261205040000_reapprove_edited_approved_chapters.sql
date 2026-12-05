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

    NEW.approval_status := 'pending';
  END IF;
  RETURN NEW;
END;
$function$;
