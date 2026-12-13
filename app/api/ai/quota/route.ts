import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  checkDailyAiQuota,
  DAILY_AI_LIMIT,
  NOVEL_AI_DAILY_LIMIT,
} from "@/lib/aiQuota";

function extractBearerToken(authorization: string | null): string {
  if (!authorization) return "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

export async function GET(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { message: "ระบบยืนยันบัญชียังตั้งค่าไม่ครบ" },
      { status: 503 }
    );
  }

  const accessToken = extractBearerToken(request.headers.get("authorization"));
  if (!accessToken) {
    return NextResponse.json({ message: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { data: authData, error: authError } =
    await authClient.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return NextResponse.json(
      { message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const featureParam = searchParams.get("feature");
  const isNovelDraft = featureParam === "novel_draft";
  const feature = isNovelDraft ? "novel_draft" : "chapter_draft";
  const limit = isNovelDraft ? NOVEL_AI_DAILY_LIMIT : DAILY_AI_LIMIT;

  const quota = await checkDailyAiQuota(authData.user.id, {
    feature,
    limit,
  });

  if (quota.errorMessage) {
    return NextResponse.json({ message: quota.errorMessage }, { status: 503 });
  }

  return NextResponse.json({
    used: quota.used,
    limit,
    remaining: Math.max(0, quota.remaining),
  });
}