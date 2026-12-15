import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { novelContentDigest } from "@/lib/novelDigest";

const headers = { "Cache-Control": "no-store" };

function fail(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers });
}

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

/**
 * ผู้เขียนส่งฉบับแก้ไขของ "นิยายที่ขอเผยแพร่" ที่แอดมินขอให้แก้ (Ticket publish_novel เดิม ไม่เปิด Ticket ใหม่)
 * - ยืนยันตัวตนจาก Bearer token ของผู้ใช้
 * - แก้ได้เฉพาะนิยายของตัวเองที่ยัง pending และถูกขอให้แก้ + Ticket publish_novel ที่ยังเปิดและถูกขอให้แก้เท่านั้น
 * - ถ้าเนื้อหาไม่ได้เปลี่ยนจากฉบับที่ถูกขอให้แก้ จะไม่รับ (409)
 * - อัปเดตแถวนิยายตรง ๆ ผ่าน service role (ไม่พึ่ง RLS) แล้วแอดมินจะเห็นป้าย "ผู้เขียนแก้ไขแล้ว" จากการเทียบ digest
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
  const record = (body ?? {}) as Record<string, unknown>;
  const ticketId = typeof record.ticketId === "string" ? record.ticketId.trim() : "";
  const title = typeof record.title === "string" ? record.title.trim() : "";
  const synopsis =
    typeof record.synopsis === "string" && record.synopsis.trim()
      ? record.synopsis.trim()
      : null;
  const coverUrl =
    typeof record.coverUrl === "string" ? record.coverUrl.trim() : "";

  if (
    !ticketId ||
    !title ||
    title.length > 200 ||
    (synopsis?.length ?? 0) > 20_000 ||
    !coverUrl
  ) {
    return fail("ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบชื่อเรื่อง เรื่องย่อ และภาพปก", 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, options);

  // 1) Ticket ต้องเป็นของผู้ใช้ ยังเปิดอยู่ และถูกขอให้แก้
  const { data: ticket, error: ticketError } = await admin
    .from("tickets")
    .select("id, target_id, changes_resubmitted_at")
    .eq("id", ticketId)
    .eq("user_id", userId)
    .eq("type", "publish_novel")
    .eq("status", "pending")
    .not("changes_requested_at", "is", null)
    .maybeSingle();
  if (ticketError) return fail(ticketError.message, 500);
  if (!ticket?.target_id) {
    return NextResponse.json({ resubmitted: false }, { headers });
  }
  // ส่งฉบับแก้ไขไปแล้ว → รอแอดมินตัดสิน (อนุมัติ/ปฏิเสธ/ขอแก้อีกรอบ) ไม่รับส่งซ้ำ
  if (ticket.changes_resubmitted_at) {
    return fail(
      "คุณส่งฉบับแก้ไขไปแล้ว รอแอดมินตรวจสอบ ไม่ต้องส่งซ้ำ",
      409
    );
  }

  // 2) นิยายต้องเป็นของผู้ใช้ ยัง pending และถูกขอให้แก้
  const { data: novel, error: novelError } = await admin
    .from("novels")
    .select(
      "id, title, author, synopsis, cover_url, is_nsfw, approval_status, changes_requested_at, changes_requested_digest, providers(owner_id)"
    )
    .eq("id", ticket.target_id)
    .maybeSingle();
  if (novelError) return fail(novelError.message, 500);
  if (!novel) return fail("ไม่พบนิยายที่เกี่ยวข้องกับ Ticket นี้", 404);
  if (firstRelation(novel.providers)?.owner_id !== userId) {
    return fail("คุณไม่มีสิทธิ์แก้ไขนิยายเรื่องนี้", 403);
  }
  if (novel.approval_status !== "pending" || !novel.changes_requested_at) {
    return fail("นิยายนี้ไม่ได้อยู่ในสถานะรอแก้ไข (อาจถูกดำเนินการแล้ว)", 409);
  }

  // ผู้แต่งแก้ผ่าน Ticket ไม่ได้ → ใช้ค่าเดิมในฐานข้อมูลเสมอ ไม่รับจากคำขอ
  const author = novel.author;

  // 3) ปกต้องเป็นปกเดิม หรือไฟล์ในที่เก็บปกของระบบเท่านั้น
  const coverPrefix = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/covers/`;
  if (coverUrl !== novel.cover_url && !coverUrl.startsWith(coverPrefix)) {
    return fail("ที่อยู่ภาพปกไม่ถูกต้อง", 400);
  }

  // 4) ต้องแก้เนื้อหาจากฉบับที่ถูกขอให้แก้จริง
  const nextDigest = novelContentDigest({
    title,
    author,
    synopsis,
    cover_url: coverUrl,
    is_nsfw: novel.is_nsfw,
  });
  if (
    !novel.changes_requested_digest ||
    novel.changes_requested_digest === nextDigest
  ) {
    return fail(
      "ยังไม่ได้แก้ไขข้อมูลจากฉบับที่แอดมินขอให้แก้ กรุณาแก้ไขตามข้อเสนอแนะก่อนส่งอีกครั้ง",
      409
    );
  }

  // ส่งฉบับนี้ไปแล้ว (กดส่งซ้ำ/เปิดสองแท็บ) → ไม่อัปเดตซ้ำ
  if (novelContentDigest(novel) === nextDigest) {
    return fail(
      "คุณส่งฉบับนี้ไปแล้ว รอแอดมินตรวจสอบอีกครั้ง ไม่ต้องส่งซ้ำ",
      409
    );
  }

  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await admin
    .from("novels")
    .update({
      title,
      synopsis,
      cover_url: coverUrl,
      updated_at: now,
    })
    .eq("id", novel.id)
    .eq("approval_status", "pending")
    .not("changes_requested_at", "is", null)
    .select("id")
    .maybeSingle();
  if (updateError) return fail(updateError.message, 500);
  if (!updated) return fail("นิยายนี้ถูกดำเนินการแล้ว", 409);

  // Ticket เดิมยังเปิดอยู่ (ไม่เปลี่ยนสถานะ) แค่บันทึกว่าผู้เขียนส่งฉบับแก้ไขแล้ว
  const { error: touchError } = await admin
    .from("tickets")
    .update({ updated_at: now, changes_resubmitted_at: now })
    .eq("id", ticket.id)
    .eq("status", "pending");
  if (touchError) return fail(touchError.message, 500);

  return NextResponse.json({ resubmitted: true }, { headers });
}
