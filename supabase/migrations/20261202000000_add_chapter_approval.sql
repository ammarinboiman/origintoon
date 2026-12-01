ALTER TABLE public.chapters
ADD COLUMN approval_status text NOT NULL DEFAULT 'approved'
CHECK (approval_status IN ('pending', 'approved', 'rejected'));

CREATE POLICY chapters_approved_read_restriction
ON public.chapters
AS RESTRICTIVE
FOR SELECT
TO anon, authenticated
USING (
  (
    approval_status = 'approved'
    AND EXISTS (
      SELECT 1
      FROM public.novels AS n
      WHERE n.id = chapters.novel_id
        AND n.approval_status = 'approved'
    )
  )
  OR EXISTS (
    SELECT 1
    FROM public.novels AS n
    JOIN public.providers AS p ON p.id = n.provider_id
    WHERE n.id = chapters.novel_id
      AND p.owner_id = auth.uid()
  )
);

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

CREATE TRIGGER chapters_require_review
BEFORE INSERT OR UPDATE OF
  id, novel_id, approval_status, chapter_number, title, content, published_at
ON public.chapters
FOR EACH ROW
EXECUTE FUNCTION public.require_chapter_review();

CREATE OR REPLACE FUNCTION public.record_chapter_view(p_chapter_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  target_novel_id uuid;
  updated_chapter_views bigint;
  updated_novel_views bigint;
BEGIN
  UPDATE public.chapters AS c
  SET views = COALESCE(c.views, 0) + 1
  FROM public.novels AS n
  WHERE c.id = p_chapter_id
    AND n.id = c.novel_id
    AND n.approval_status = 'approved'
    AND c.approval_status = 'approved'
  RETURNING c.novel_id, c.views
  INTO target_novel_id, updated_chapter_views;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.novels
  SET views_total = COALESCE(views_total, 0) + 1
  WHERE id = target_novel_id
  RETURNING views_total INTO updated_novel_views;

  RETURN jsonb_build_object(
    'chapter_views', updated_chapter_views,
    'novel_views', updated_novel_views
  );
END;
$function$;
