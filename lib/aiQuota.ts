import { createClient } from "@supabase/supabase-js";

export const DAILY_AI_LIMIT = 5;
export const NOVEL_AI_DAILY_LIMIT = 5;

export type AiGenerationFeature = "novel_draft" | "chapter_draft";

function getBangkokDayStartIso(now = new Date()): string {
  const bangkokOffsetMs = 7 * 60 * 60 * 1000;
  const bangkokNow = new Date(now.getTime() + bangkokOffsetMs);
  const startOfBangkokDayUtcMs =
    Date.UTC(
      bangkokNow.getUTCFullYear(),
      bangkokNow.getUTCMonth(),
      bangkokNow.getUTCDate(),
      0,
      0,
      0,
      0
    ) - bangkokOffsetMs;

  return new Date(startOfBangkokDayUtcMs).toISOString();
}

function getQuotaAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export async function checkDailyAiQuota(
  userId: string,
  options?: {
    feature?: AiGenerationFeature;
    limit?: number;
  }
): Promise<{
  allowed: boolean;
  used: number;
  remaining: number;
  limit: number;
  errorMessage?: string;
}> {
  const limit = options?.limit ?? DAILY_AI_LIMIT;
  const adminClient = getQuotaAdminClient();
  if (!adminClient) {
    return {
      allowed: false,
      used: 0,
      remaining: 0,
      limit,
      errorMessage:
        "ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY สำหรับตรวจโควตา AI",
    };
  }

  const dayStartIso = getBangkokDayStartIso();

  let query = adminClient
    .from("ai_generation_logs")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", dayStartIso);

  if (options?.feature) {
    query = query.eq("feature", options.feature);
  }

  const { count, error } = await query;

  if (error) {
    console.error("Failed to check daily AI quota:", error);
    return {
      allowed: false,
      used: 0,
      remaining: 0,
      limit,
      errorMessage: "ไม่สามารถตรวจสอบโควตาการใช้งาน AI รายวันได้",
    };
  }

  const used = count ?? 0;
  const remaining = Math.max(0, limit - used);

  return {
    allowed: used < limit,
    used,
    remaining,
    limit,
  };
}

export async function recordAiGenerationUsage(
  userId: string,
  feature: AiGenerationFeature
): Promise<void> {
  const adminClient = getQuotaAdminClient();
  if (!adminClient) return;

  const { error } = await adminClient.from("ai_generation_logs").insert({
    user_id: userId,
    feature,
  });

  if (error) {
    console.error("Failed to record AI generation usage:", error);
  }
}