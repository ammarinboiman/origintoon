import { supabase } from "./supabase";
import type { Novel } from "@/types/novel";

type StatusFilter = "ongoing" | "completed";

// ดึงชื่อค่ายแปล (providers) + จำนวนตอน (chapters) มาพร้อมกันในคำสั่งเดียว
const NOVEL_SELECT = `*, provider:providers(name), chapters(count)`;

type NovelRow = Omit<Novel, "chapter_count"> & {
  chapters?: { count: number }[];
};

function normalize(rows: unknown): Novel[] {
  return ((rows ?? []) as NovelRow[]).map(({ chapters, ...novel }) => ({
    ...novel,
    chapter_count: chapters?.[0]?.count ?? 0,
  }));
}

// นิยายที่อนุมัติแล้ว เรียงตาม updated_at (อัปเดตล่าสุดขึ้นก่อน) ตามสเปก DB
export async function getPublishedNovels(options?: {
  status?: StatusFilter;
  limit?: number;
  offset?: number;
}) {
  const { status, limit = 20, offset = 0 } = options ?? {};

  let query = supabase
    .from("novels")
    .select(NOVEL_SELECT)
    .eq("approval_status", "approved")
    .eq("chapters.approval_status", "approved")
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) query = query.eq("status", status);

  const { data, error } = await query;
  if (error) throw error;
  return normalize(data);
}

// นิยายลงใหม่ = เรื่องที่ถูกสร้างล่าสุด (created_at) และผ่านการอนุมัติแล้ว
export async function getNewestNovels(limit = 6) {
  const { data, error } = await supabase
    .from("novels")
    .select(NOVEL_SELECT)
    .eq("approval_status", "approved")
    .eq("chapters.approval_status", "approved")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return normalize(data);
}

// นับจำนวนนิยายทั้งหมด (สำหรับ pagination)
export async function countPublishedNovels(status?: StatusFilter) {
  let query = supabase
    .from("novels")
    .select("id", { count: "exact", head: true })
    .eq("approval_status", "approved");

  if (status) query = query.eq("status", status);

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

// ชุดข้อมูลสำหรับ SearchModal (ค้นหาทุกเรื่องที่อนุมัติแล้ว ไม่ใช่แค่หน้าปัจจุบัน)
export async function getSearchableNovels(limit = 500) {
  const { data, error } = await supabase
    .from("novels")
    .select(NOVEL_SELECT)
    .eq("approval_status", "approved")
    .eq("chapters.approval_status", "approved")
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return normalize(data);
}
