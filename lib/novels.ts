import { supabase } from "./supabase";
import type { Novel } from "@/types/novel";

// ดึงนิยายที่อนุมัติแล้ว + เรียงตาม updated_at (ล่าสุดขึ้นก่อน)
export async function getPublishedNovels(options?: {
  status?: "ongoing" | "completed";
  limit?: number;
  offset?: number;
}) {
  const { status, limit = 20, offset = 0 } = options ?? {};

  let query = supabase
    .from("novels")
    .select(`
      *,
      provider:providers(name)
    `)
    .eq("approval_status", "approved")
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data as Novel[];
}

// ดึงนิยายล่าสุด 5 เรื่องสำหรับ Banner
export async function getFeaturedNovels() {
  const { data, error } = await supabase
    .from("novels")
    .select(`
      *,
      provider:providers(name)
    `)
    .eq("approval_status", "approved")
    .order("updated_at", { ascending: false })
    .limit(5);

  if (error) throw error;
  return data as Novel[];
}

// นับจำนวนนิยายทั้งหมด (สำหรับ pagination)
export async function countPublishedNovels(status?: "ongoing" | "completed") {
  let query = supabase
    .from("novels")
    .select("*", { count: "exact", head: true })
    .eq("approval_status", "approved");

  if (status) {
    query = query.eq("status", status);
  }

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}