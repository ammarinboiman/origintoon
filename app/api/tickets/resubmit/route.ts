import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  parseTicketRequestDetails,
  ticketRequestDuplicateKey,
} from "@/lib/ticketRequests";
import { ticketDetailsDigest } from "@/lib/ticketDigest";

const headers = { "Cache-Control": "no-store" };

function fail(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers });
}

/**
 * ผู้เขียนส่งฉบับแก้ไขเข้า Ticket เดิมที่แอดมินขอให้แก้ (ไม่เปิด Ticket ใหม่)
 * - ยืนยันตัวตนจาก Bearer token ของผู้ใช้
 * - แก้ได้เฉพาะ Ticket ของตัวเองที่ยัง pending และถูกขอให้แก้เท่านั้น
 * - ถ้าเนื้อหาไม่ได้เปลี่ยนจากฉบับที่ถูกขอให้แก้ จะไม่รับ
 * ตอบ { resubmitted: false } เมื่อไม่มี Ticket ที่รอแก้ → ฝั่งหน้าเว็บเปิด Ticket ใหม่ตามปกติ
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return fail("ระบบยังตั้งค่าไม่ครบ", 503);
  }

  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(.+)$/i)?.[1]
    ?.trim();
  if (!token) return fail("กรุณาเข้าสู่ระบบ", 401);

  const options = {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  };
  const { data: authData, error: authError } = await createClient(
    supabaseUrl,
    anonKey,
    options
  ).auth.getUser(token);
  if (authError || !authData.user) return fail("กรุณาเข้าสู่ระบบ", 401);
  const userId = authData.user.id;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("รูปแบบคำขอไม่ถูกต้อง", 400);
  }
  const record = (body ?? {}) as {
    title?: unknown;
    details?: unknown;
    ticketId?: unknown;
  };
  const explicitTicketId =
    typeof record.ticketId === "string" && record.ticketId.trim()
      ? record.ticketId.trim()
      : null;
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const details = typeof record.details === "string" ? record.details : "";
  const parsed = parseTicketRequestDetails(details);
  if (!title || title.length > 300 || !parsed) {
    return fail("ข้อมูลคำขอไม่ถูกต้อง", 400);
  }
  if (parsed.kind !== "manage_chapter" && parsed.kind !== "edit_novel") {
    return NextResponse.json({ resubmitted: false }, { headers });
  }

  const admin = createClient(supabaseUrl, serviceKey, options);
  const { data: rows, error } = await admin
    .from("tickets")
    .select("id, details, changes_requested_digest, changes_resubmitted_at")
    .eq("user_id", userId)
    .eq("type", "general")
    .eq("status", "pending")
    .not("changes_requested_at", "is", null)
    .like("details", `%"novelId":${JSON.stringify(parsed.novelId)}%`);
  if (error) return fail(error.message, 500);

  let target:
    | {
        id: string;
        details: string | null;
        changes_requested_digest: string | null;
        changes_resubmitted_at: string | null;
      }
    | undefined;
  if (explicitTicketId) {
    // เปิดมาจาก Ticket ที่ถูกขอให้แก้ → ส่งเข้า Ticket นั้นเสมอ แม้ผู้เขียนแก้เลขตอน
    // (เลขตอนอยู่ในคีย์จับคู่ ถ้าไม่ระบุ Ticket จะหา Ticket เดิมไม่เจอแล้วเปิดใบใหม่)
    target = (rows ?? []).find((row) => row.id === explicitTicketId);
    if (!target) {
      return fail("ไม่พบ Ticket ที่รอแก้ไข (อาจถูกดำเนินการแล้ว)", 409);
    }
    const existing = parseTicketRequestDetails(target.details);
    const sameKind =
      existing?.kind === parsed.kind &&
      (existing.kind !== "manage_chapter" ||
        (parsed.kind === "manage_chapter" &&
          existing.operation === parsed.operation &&
          (existing.operation === "add" ||
            existing.chapterId === parsed.chapterId)));
    if (!sameKind) {
      return fail(
        "คำขอนี้ไม่ตรงกับ Ticket เดิมที่ถูกขอให้แก้ (ประเภทหรือตอนที่แก้ต้องเป็นตอนเดิม)",
        409
      );
    }
  } else {
    const key = ticketRequestDuplicateKey(parsed);
    target = (rows ?? []).find((row) => {
      const existing = parseTicketRequestDetails(row.details);
      return existing ? ticketRequestDuplicateKey(existing) === key : false;
    });
    if (!target) return NextResponse.json({ resubmitted: false }, { headers });
  }

  // ส่งฉบับแก้ไขไปแล้ว → รอแอดมินตัดสิน (อนุมัติ/ปฏิเสธ/ขอแก้อีกรอบ) ไม่รับส่งซ้ำ
  if (target.changes_resubmitted_at) {
    return fail(
      "คุณส่งฉบับแก้ไขไปแล้ว รอแอดมินตรวจสอบ ไม่ต้องส่งซ้ำ",
      409
    );
  }

  const digest = ticketDetailsDigest(details);
  if (!target.changes_requested_digest || target.changes_requested_digest === digest) {
    return fail(
      "ยังไม่ได้แก้ไขเนื้อหาจากฉบับที่แอดมินขอให้แก้ กรุณาแก้ไขตามข้อเสนอแนะก่อนส่งอีกครั้ง",
      409
    );
  }

  // ส่งฉบับนี้เข้า Ticket ไปแล้ว (กดส่งซ้ำ/เปิดสองแท็บ) → ไม่อัปเดตซ้ำ
  if (ticketDetailsDigest(target.details) === digest) {
    return fail(
      "คุณส่งฉบับนี้เข้า Ticket ไปแล้ว รอแอดมินตรวจสอบอีกครั้ง ไม่ต้องส่งซ้ำ",
      409
    );
  }

  const { data: updated, error: updateError } = await admin
    .from("tickets")
    .update({
      title,
      details,
      changes_resubmitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", target.id)
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (updateError) return fail(updateError.message, 500);
  if (!updated) return fail("Ticket นี้ถูกดำเนินการแล้ว", 409);

  return NextResponse.json({ resubmitted: true }, { headers });
}
