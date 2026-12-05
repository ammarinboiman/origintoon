-- เพิ่มคอลัมน์เชื่อมคำตอบกับคอมเมนต์หลัก โดยคอมเมนต์เดิมยังเป็นคอมเมนต์หลัก
ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS parent_comment_id uuid
  REFERENCES public.comments(id)
  ON DELETE CASCADE;

-- เพิ่มดัชนีเพื่อให้ค้นหาคำตอบของแต่ละคอมเมนต์หลักได้เร็วขึ้น และข้ามหากมีอยู่แล้ว
CREATE INDEX IF NOT EXISTS comments_parent_comment_id_idx
  ON public.comments(parent_comment_id)
  WHERE parent_comment_id IS NOT NULL;
