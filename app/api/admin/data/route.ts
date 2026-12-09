import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminRequest } from "@/lib/adminServer";
import {
  parseTicketRequestDetails,
  ticketRequestLabelFromTitle,
} from "@/lib/ticketRequests";

type ApprovalStatus = "pending" | "approved" | "rejected";

type AdminAction =
  | { action: "approve_novel"; novelId: string }
  | { action: "reject_novel"; novelId: string; note: string }
  | { action: "approve_chapter"; chapterId: string }
  | { action: "reject_chapter"; chapterId: string; note: string }
  | { action: "delete_chapter"; chapterId: string; note: string }
  | { action: "delete_novel"; novelId: string; note: string }
  | { action: "delete_comment"; commentId: string; note: string }
  | { action: "reply_ticket"; ticketId: string; note: string }
  | {
      action: "process_ticket_request";
      ticketId: string;
      decision: "approve" | "reject";
      note: string | null;
    };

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

function optionalActionNote(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length > 2000) return undefined;
  return trimmed || null;
}

function firstRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

async function syncNovelApprovalTicket(
  client: SupabaseClient,
  novelId: string,
  status: "approved" | "rejected",
  adminNote: string | null
) {
  const { error } = await client
    .from("tickets")
    .update({
      status,
      admin_note: adminNote,
      updated_at: new Date().toISOString(),
    })
    .eq("type", "publish_novel")
    .eq("target_id", novelId);

  return error;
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
    case "reply_ticket": {
      const ticketId = nonEmptyString(value.ticketId);
      const note = actionNote(value.note);
      return ticketId && note
        ? { action: value.action, ticketId, note }
        : null;
    }
    case "process_ticket_request": {
      const ticketId = nonEmptyString(value.ticketId);
      const note = optionalActionNote(value.note);
      const decision = value.decision;
      return ticketId &&
        note !== undefined &&
        (decision === "approve" || decision === "reject") &&
        (decision === "approve" || note !== null)
        ? { action: value.action, ticketId, decision, note }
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

    const ticketSyncError = await syncNovelApprovalTicket(
      client,
      novel.id,
      status,
      action.action === "reject_novel" ? action.note : null
    );
    if (ticketSyncError) return databaseError(ticketSyncError.message);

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

    const ticketSyncError = await syncNovelApprovalTicket(
      client,
      novel.id,
      "rejected",
      `ปิดคำขอเนื่องจากลบผลงาน: ${action.note}`
    );
    if (ticketSyncError) return databaseError(ticketSyncError.message);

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
  } else if (action.action === "reply_ticket") {
    const { data: ticket, error: ticketError } = await client
      .from("tickets")
      .select("id")
      .eq("id", action.ticketId)
      .eq("type", "general")
      .eq("status", "pending")
      .maybeSingle();

    if (ticketError) return databaseError(ticketError.message);
    if (!ticket) {
      return NextResponse.json(
        { message: "ไม่พบ Ticket ที่เปิดอยู่หรือ Ticket นี้ดำเนินการแล้ว" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: updatedTicket, error: updateError } = await client
      .from("tickets")
      .update({
        status: "approved",
        admin_note: action.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError) return databaseError(updateError.message);
    if (!updatedTicket) {
      return NextResponse.json(
        { message: "Ticket นี้ถูกดำเนินการโดยผู้ดูแลท่านอื่นแล้ว" },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
  } else if (action.action === "process_ticket_request") {
    const { data: ticket, error: ticketError } = await client
      .from("tickets")
      .select("id, user_id, type, status, title, details")
      .eq("id", action.ticketId)
      .maybeSingle();

    if (ticketError) return databaseError(ticketError.message);
    if (!ticket || ticket.type !== "general" || ticket.status !== "pending") {
      return NextResponse.json(
        { message: "ไม่พบ Ticket ที่เปิดอยู่หรือ Ticket นี้ดำเนินการแล้ว" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const request = parseTicketRequestDetails(ticket.details);
    const requestLabel = ticketRequestLabelFromTitle(ticket.title);
    const expectedRequestLabel = request
      ? request.kind === "manage_chapter"
        ? "จัดการตอน"
        : request.kind === "delete_chapter"
          ? "ลบตอน"
          : request.kind === "delete_novel"
            ? "ลบผลงาน"
            : "แก้ไขข้อมูลนิยาย"
      : null;
    if (!request || requestLabel !== expectedRequestLabel) {
      return NextResponse.json(
        { message: "ข้อมูลคำขอใน Ticket ไม่ถูกต้อง" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (action.decision === "approve") {
      const { data: novel, error: novelError } = await client
        .from("novels")
        .select("id, title, synopsis, providers(owner_id)")
        .eq("id", request.novelId)
        .maybeSingle();

      if (novelError) return databaseError(novelError.message);
      if (!novel) {
        return NextResponse.json(
          { message: "ไม่พบนิยายที่เกี่ยวข้องกับคำขอนี้" },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }

      const provider = firstRelation(novel.providers);
      if (provider?.owner_id !== ticket.user_id) {
        return NextResponse.json(
          { message: "Ticket นี้ไม่ได้เป็นคำขอของเจ้าของนิยาย" },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (request.kind === "manage_chapter") {
        const now = new Date().toISOString();
        if (request.operation === "add") {
          const { data: existingChapter, error: existingChapterError } =
            await client
              .from("chapters")
              .select("id")
              .eq("novel_id", novel.id)
              .eq("chapter_number", request.chapterNumber)
              .maybeSingle();

          if (existingChapterError) {
            return databaseError(existingChapterError.message);
          }
          if (existingChapter) {
            return NextResponse.json(
              { message: "หมายเลขตอนนี้มีอยู่แล้ว กรุณาตรวจสอบก่อนดำเนินการ" },
              { status: 409, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { error: insertError } = await client.from("chapters").insert({
            novel_id: novel.id,
            chapter_number: request.chapterNumber,
            title: request.chapterTitle,
            content: request.content,
            approval_status: "approved",
            published_at: now,
            views: 0,
          });
          if (insertError) return databaseError(insertError.message);
        } else {
          const { data: chapter, error: chapterError } = await client
            .from("chapters")
            .select("id")
            .eq("id", request.chapterId)
            .eq("novel_id", novel.id)
            .maybeSingle();

          if (chapterError) return databaseError(chapterError.message);
          if (!chapter) {
            return NextResponse.json(
              { message: "ไม่พบตอนที่ต้องการแก้ไข" },
              { status: 404, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { data: duplicateChapter, error: duplicateError } =
            await client
              .from("chapters")
              .select("id")
              .eq("novel_id", novel.id)
              .eq("chapter_number", request.chapterNumber)
              .neq("id", chapter.id)
              .maybeSingle();

          if (duplicateError) return databaseError(duplicateError.message);
          if (duplicateChapter) {
            return NextResponse.json(
              { message: "หมายเลขตอนนี้มีอยู่แล้ว กรุณาตรวจสอบก่อนดำเนินการ" },
              { status: 409, headers: { "Cache-Control": "no-store" } }
            );
          }

          const { error: updateChapterError } = await client
            .from("chapters")
            .update({
              chapter_number: request.chapterNumber,
              title: request.chapterTitle,
              content: request.content,
              approval_status: "approved",
              published_at: now,
            })
            .eq("id", chapter.id)
            .eq("novel_id", novel.id);

          if (updateChapterError) {
            return databaseError(updateChapterError.message);
          }
        }
      } else if (request.kind === "delete_chapter") {
        const { data: chapter, error: chapterError } = await client
          .from("chapters")
          .select("id")
          .eq("id", request.chapterId)
          .eq("novel_id", novel.id)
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
          .eq("id", chapter.id)
          .eq("novel_id", novel.id);
        if (deleteError) return databaseError(deleteError.message);
      } else if (request.kind === "edit_novel") {
        const { error: updateNovelError } = await client
          .from("novels")
          .update({
            title: request.title,
            author: request.author,
            cover_url: request.coverUrl,
            synopsis:
              request.synopsis === undefined
                ? novel.synopsis
                : request.synopsis,
            updated_at: new Date().toISOString(),
          })
          .eq("id", novel.id);

        if (updateNovelError) return databaseError(updateNovelError.message);
      } else {
        const { error: deleteError } = await client
          .from("novels")
          .delete()
          .eq("id", novel.id);
        if (deleteError) return databaseError(deleteError.message);
      }
    }

    const { data: updatedTicket, error: updateTicketError } = await client
      .from("tickets")
      .update({
        status: action.decision === "approve" ? "approved" : "rejected",
        admin_note: action.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateTicketError) return databaseError(updateTicketError.message);
    if (!updatedTicket) {
      return NextResponse.json(
        { message: "Ticket นี้ถูกดำเนินการโดยผู้ดูแลท่านอื่นแล้ว" },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );
}
