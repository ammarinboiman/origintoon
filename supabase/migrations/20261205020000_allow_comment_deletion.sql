-- ตรวจสิทธิ์ลบจากเจ้าของคอมเมนต์ เจ้าของผลงาน หรือแอดมิน โดยอ่านข้อมูลข้าม RLS
CREATE OR REPLACE FUNCTION public.can_delete_comment(p_comment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.comments AS c
    LEFT JOIN public.novels AS n ON n.id = c.novel_id
    LEFT JOIN public.providers AS p ON p.id = n.provider_id
    WHERE c.id = p_comment_id
      AND (
        c.user_id = auth.uid()
        OR p.owner_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.profiles AS profile
          WHERE profile.id = auth.uid()
            AND profile.role = 'admin'
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.can_delete_comment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_delete_comment(uuid) TO authenticated;

-- เปิด RLS และคงการอ่านคอมเมนต์สาธารณะกับการเพิ่มคอมเมนต์ของผู้ใช้ที่ล็อกอิน
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.comments TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'comments'
      AND policyname = 'comments_select_public'
  ) THEN
    CREATE POLICY comments_select_public
      ON public.comments
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'comments'
      AND policyname = 'comments_insert_own'
  ) THEN
    CREATE POLICY comments_insert_own
      ON public.comments
      FOR INSERT
      TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'comments'
      AND policyname = 'comments_delete_authorized'
  ) THEN
    CREATE POLICY comments_delete_authorized
      ON public.comments
      AS PERMISSIVE
      FOR DELETE
      TO authenticated
      USING (public.can_delete_comment(id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'comments'
      AND policyname = 'comments_delete_authorized_restrict'
  ) THEN
    CREATE POLICY comments_delete_authorized_restrict
      ON public.comments
      AS RESTRICTIVE
      FOR DELETE
      TO authenticated
      USING (public.can_delete_comment(id));
  END IF;
END
$$;
