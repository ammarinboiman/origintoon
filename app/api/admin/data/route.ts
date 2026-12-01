import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminRequest } from "@/lib/adminServer";

type ApprovalStatus = "pending" | "approved" | "rejected";

type AdminAction =
  | { action: "approve_novel"; novelId: string }
  | { action: "reject_novel"; novelId: string; note: string }
  | { action: "approve_chapter"; chapterId: string }
  | { action: "reject_chapter"; chapterId: string; note: string }
  | { action: "delete_chapter"; chapterId: string; note: string }
  | { action: "delete_novel"; novelId: string; note: string }
  | { action: "delete_comment"; commentId: string; note: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
}

function actionNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 2000 ? trimmed : null;
}

function firstRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function parseAction(value: unknown): AdminAction | null {
  if (!isRecord(value) || typeof value.action !== "string") return null;

  switch (value.action) {
    case "approve_novel": {
      const novelId = nonEmptyString(value.novelId);
      return novelId ? { action: value.action, novelId } : null;
    }
    case "approve_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      return chapterId ? { action: value.action, chapterId } : null;
    }
    case "reject_novel":
    case "delete_novel": {
      const novelId = nonEmptyString(value.novelId);
      const note = actionNote(value.note);
      return novelId && note
        ? { action: value.action, novelId, note }
        : null;
    }
    case "reject_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      const note = actionNote(value.note);
      return chapterId && note
        ? { action: value.action, chapterId, note }
        : null;
    }
    case "delete_chapter": {
      const chapterId = nonEmptyString(value.chapterId);
      const note = actionNote(value.note);
      return chapterId && note
        ? { action: value.action, chapterId, note }
        : null;
    }
    case "delete_comment": {
      const commentId = nonEmptyString(value.commentId);
      const note = actionNote(value.note);
      return commentId && note
        ? { action: value.action, commentId, note }
        : null;
    }
    default:
      return null;
  }
}

function databaseError(message: string) {
  return NextResponse.json(
    { message: `ดำเนินการกับฐานข้อมูลไม่สำเร็จ: ${message}` },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

async function sendOneWayAdminNotice(
  client: SupabaseClient,
  params: {
    recipientUserId: string;
    targetId?: string | null;
    title: string;
    adminNote: string;
    status?: ApprovalStatus;
  }
): Promise<string | null> {
  if (params.targetId) {
    const { data: existingTickets, error: selectError } = await client
      .from("tickets")
      .select("id")
      .eq("target_id", params.targetId)
      .eq("status", "pending");

    if (selectError) return selectError.message;

    if (existingTickets && existingTickets.length > 0) {
      const ids = existingTickets.map((ticket) => ticket.id);
      const { error: updateError } = await client
        .from("tickets")
        .update({
          status: params.status || "rejected",
          admin_note: params.adminNote,
          updated_at: new Date().toISOString(),
        })
        .in("id", ids);

      return updateError?.message ?? null;
    }
  }

  const { error: insertError } = await client.from("tickets").insert({
    user_id: params.recipientUserId,
    type: "admin_notice",
    target_id: params.targetId ?? null,
    title: params.title,
    details: "ข้อความแจ้งเตือนทางเดียวจากผู้ดูแลระบบ",
    status: params.status || "rejected",
    admin_note: params.adminNote,
  });

  return insertError?.message ?? null;
}

export async function GET(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const [novelsRes, chaptersRes, ticketsRes, commentsRes, usersRes] =
    await Promise.all([
      authorization.client
        .from("novels")
        .select(
          "id, provider_id, title, author, synopsis, cover_url, status, approval_status, is_nsfw, created_at, providers(name, owner_id)"
        )
        .order("created_at", { ascending: false }),
      authorization.client
        .from("chapters")
        .select(
          "id, novel_id, chapter_number, title, approval_status, views, published_at, novels(title)"
        )
        .order("published_at", { ascending: false }),
      authorization.client
        .from("tickets")
        .select(
          "id, user_id, type, target_id, title, details, status, admin_note, created_at, profiles!tickets_user_id_fkey(display_name)"
        )
        .order("created_at", { ascending: false }),
      authorization.client
        .from("comments")
        .select(
          "id, user_id, novel_id, content, created_at, profiles(display_name), novels(title)"
        )
        .order("created_at", { ascending: false })
        .limit(50),
      authorization.client
        .from("profiles")
        .select("id, display_name, avatar_url, role, created_at")
        .order("created_at", { ascending: false }),
    ]);

  const error =
    novelsRes.error ??
    chaptersRes.error ??
    ticketsRes.error ??
    commentsRes.error ??
    usersRes.error;
  if (error) return databaseError(error.message);

  return NextResponse.json(
    {
      novels: (novelsRes.data ?? []).map((novel) => ({
        ...novel,
        providers: firstRelation(novel.providers),
      })),
      chapters: (chaptersRes.data ?? []).map((chapter) => ({
        ...chapter,
        novels: firstRelation(chapter.novels),
      })),
      tickets: (ticketsRes.data ?? []).map((ticket) => ({
        ...ticket,
        profiles: firstRelation(ticket.profiles),
      })),
      comments: (commentsRes.data ?? []).map((comment) => ({
        ...comment,
        profiles: firstRelation(comment.profiles),
        novels: firstRelation(comment.novels),
      })),
      users: usersRes.data ?? [],
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json(
      { message: "รูปแบบคำขอไม่ถูกต้อง" },
      { status: 415, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "รูปแบบคำขอไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const action = parseAction(body);
  if (!action) {
    return NextResponse.json(
      { message: "ข้อมูลคำสั่งไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const client = authorization.client;

  if (action.action === "approve_novel" || action.action === "reject_novel") {
    const { data: novel, error: novelError } = await client
      .from("novels")
      .select("id, title, providers(owner_id)")
      .eq("id", action.novelId)
      .maybeSingle();

    if (novelError) return databaseError(novelError.message);
    if (!novel) {
      return NextResponse.json(
        { message: "ไม่พบนิยายที่ต้องการดำเนินการ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const status =
      action.action === "approve_novel" ? "approved" : "rejected";
    const { error: updateError } = await client
      .from("novels")
      .update({
        approval_status: status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", action.novelId);

    if (updateError) return databaseError(updateError.message);

    const ownerId = firstRelation(novel.providers)?.owner_id;
    if (ownerId) {
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: ownerId,
        targetId: novel.id,
        title:
          action.action === "approve_novel"
            ? `อนุมัติเรื่อง: ${novel.title}`
            : `ไม่อนุมัติเรื่อง: ${novel.title}`,
        adminNote:
          action.action === "approve_novel"
            ? "ผลงานของคุณผ่านการตรวจสอบและเผยแพร่บน OriginTOON เรียบร้อยแล้ว"
            : `เหตุผลที่ไม่ผ่านการอนุมัติ: ${action.note}`,
        status,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (
    action.action === "approve_chapter" ||
    action.action === "reject_chapter"
  ) {
    const { data: chapter, error: chapterError } = await client
      .from("chapters")
      .select(
        "id, novel_id, chapter_number, title, novels(title, providers(owner_id))"
      )
      .eq("id", action.chapterId)
      .maybeSingle();

    if (chapterError) return databaseError(chapterError.message);
    if (!chapter) {
      return NextResponse.json(
        { message: "ไม่พบตอนที่ต้องการดำเนินการ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const status =
      action.action === "approve_chapter" ? "approved" : "rejected";
    const { error: updateError } = await client
      .from("chapters")
      .update({
        approval_status: status,
        ...(status === "approved"
          ? { published_at: new Date().toISOString() }
          : {}),
      })
      .eq("id", action.chapterId);

    if (updateError) return databaseError(updateError.message);

    const novel = firstRelation(chapter.novels);
    const provider = novel ? firstRelation(novel.providers) : null;
    if (provider?.owner_id) {
      const chapterLabel = `ตอนที่ ${chapter.chapter_number}${
        chapter.title ? ` - ${chapter.title}` : ""
      }`;
      const novelTitle = novel?.title || "นิยาย";
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: provider.owner_id,
        title:
          action.action === "approve_chapter"
            ? `อนุมัติตอน: ${chapterLabel}`
            : `ไม่อนุมัติตอน: ${chapterLabel}`,
        adminNote:
          action.action === "approve_chapter"
            ? `ตอน "${chapterLabel}" ในเรื่อง "${novelTitle}" ผ่านการตรวจสอบและเผยแพร่แล้ว`
            : `ตอน "${chapterLabel}" ในเรื่อง "${novelTitle}" ไม่ผ่านการอนุมัติ: ${action.note}`,
        status,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_chapter") {
    const { data: chapter, error: chapterError } = await client
      .from("chapters")
      .select(
        "id, novel_id, chapter_number, title, novels(title, providers(owner_id))"
      )
      .eq("id", action.chapterId)
      .maybeSingle();

    if (chapterError) return databaseError(chapterError.message);
    if (!chapter) {
      return NextResponse.json(
        { message: "ไม่พบตอนที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("chapters")
      .delete()
      .eq("id", action.chapterId);

    if (deleteError) return databaseError(deleteError.message);

    const novel = firstRelation(chapter.novels);
    const provider = novel ? firstRelation(novel.providers) : null;
    if (provider?.owner_id) {
      const chapterLabel = `ตอนที่ ${chapter.chapter_number}${
        chapter.title ? ` - ${chapter.title}` : ""
      }`;
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: provider.owner_id,
        title: `แจ้งลบตอน: ${chapterLabel}`,
        adminNote: `ตอน "${chapterLabel}" ในเรื่อง "${novel?.title || "นิยาย"}" ถูกลบโดยแอดมิน: ${action.note}`,
      });

      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_novel") {
    const { data: novel, error: novelError } = await client
      .from("novels")
      .select("id, title, providers(owner_id)")
      .eq("id", action.novelId)
      .maybeSingle();

    if (novelError) return databaseError(novelError.message);
    if (!novel) {
      return NextResponse.json(
        { message: "ไม่พบนิยายที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("novels")
      .delete()
      .eq("id", action.novelId);

    if (deleteError) return databaseError(deleteError.message);

    const ownerId = firstRelation(novel.providers)?.owner_id;
    if (ownerId) {
      const noticeError = await sendOneWayAdminNotice(client, {
        recipientUserId: ownerId,
        title: `แจ้งลบนิยายเรื่อง: ${novel.title}`,
        adminNote: `ผลงานของคุณถูกลบออกจากระบบ เนื่องจาก: ${action.note}`,
      });
      if (noticeError) return databaseError(noticeError);
    }
  } else if (action.action === "delete_comment") {
    const { data: comment, error: commentError } = await client
      .from("comments")
      .select("id, user_id, novel_id, content, novels(title)")
      .eq("id", action.commentId)
      .maybeSingle();

    if (commentError) return databaseError(commentError.message);
    if (!comment) {
      return NextResponse.json(
        { message: "ไม่พบความคิดเห็นที่ต้องการลบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: deleteError } = await client
      .from("comments")
      .delete()
      .eq("id", action.commentId);

    if (deleteError) return databaseError(deleteError.message);

    const noticeError = await sendOneWayAdminNotice(client, {
      recipientUserId: comment.user_id,
      targetId: comment.novel_id,
      title: `แจ้งลบความคิดเห็นในเรื่อง: ${
        firstRelation(comment.novels)?.title || "นิยาย"
      }`,
      adminNote: `ความคิดเห็นของคุณ ("${comment.content.slice(0, 60)}...") ถูกลบเนื่องจาก: ${action.note}`,
    });
    if (noticeError) return databaseError(noticeError);
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
