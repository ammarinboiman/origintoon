-- 1. เปิดใช้งาน Row Level Security บนตาราง ai_generation_logs
alter table public.ai_generation_logs enable row level security;

-- 2. ปิดการเข้าถึงโดยตรงจากฝั่ง client (anon / authenticated)
-- ปล่อยให้เฉพาะ service_role (ฝั่ง Next.js API Route) จัดการตารางนี้ผ่าน SUPABASE_SERVICE_ROLE_KEY
revoke all on table public.ai_generation_logs from anon, authenticated;