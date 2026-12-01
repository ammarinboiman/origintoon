CREATE OR REPLACE FUNCTION public.record_novel_view(p_novel_id uuid)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  updated_total bigint;
BEGIN
  UPDATE public.novels
  SET views_total = COALESCE(views_total, 0) + 1
  WHERE id = p_novel_id
    AND approval_status = 'approved'
  RETURNING views_total INTO updated_total;

  RETURN updated_total;
END;
$function$;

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

REVOKE ALL ON FUNCTION public.record_novel_view(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_chapter_view(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_novel_view(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_chapter_view(uuid) TO anon, authenticated;
