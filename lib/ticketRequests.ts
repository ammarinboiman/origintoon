export interface ManageChapterTicketRequest {
  kind: "manage_chapter";
  operation: "add" | "edit";
  novelId: string;
  novelTitle: string;
  chapterId: string | null;
  chapterNumber: number;
  chapterTitle: string | null;
  content: string;
}

export interface DeleteChapterTicketRequest {
  kind: "delete_chapter";
  novelId: string;
  novelTitle: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string | null;
  reason: string;
}

export interface DeleteNovelTicketRequest {
  kind: "delete_novel";
  novelId: string;
  novelTitle: string;
  reason: string;
}

export interface EditNovelTicketRequest {
  kind: "edit_novel";
  novelId: string;
  novelTitle: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  synopsis?: string | null;
}

export type TicketRequest =
  | ManageChapterTicketRequest
  | DeleteChapterTicketRequest
  | DeleteNovelTicketRequest
  | EditNovelTicketRequest;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function boundedString(value: unknown, maximum: number): string | null {
  const text = nonEmptyString(value);
  return text && text.length <= maximum ? text : null;
}

function optionalString(
  value: unknown,
  maximum = 200
): string | null | undefined {
  if (value === null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text.length <= maximum ? text || null : undefined;
  }
  return undefined;
}

function positiveInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function parseTicketRequestDetails(
  details: string | null
): TicketRequest | null {
  if (!details || details.length > 110_000) return null;

  let value: unknown;
  try {
    value = JSON.parse(details);
  } catch {
    return null;
  }

  if (!isRecord(value)) return null;

  const novelId = boundedString(value.novelId, 200);
  const novelTitle = boundedString(value.novelTitle, 200);
  if (!novelId || !novelTitle) return null;

  if (value.kind === "manage_chapter") {
    const operation = value.operation;
    const rawChapterId = optionalString(value.chapterId);
    const chapterId =
      typeof rawChapterId === "string" && rawChapterId.length > 200
        ? undefined
        : rawChapterId;
    const chapterNumber = positiveInteger(value.chapterNumber);
    const chapterTitle = optionalString(value.chapterTitle);
    const content = boundedString(value.content, 100_000);
    if (
      (operation !== "add" && operation !== "edit") ||
      chapterId === undefined ||
      !chapterNumber ||
      chapterTitle === undefined ||
      !content
    ) {
      return null;
    }

    return {
      kind: "manage_chapter",
      operation,
      novelId,
      novelTitle,
      chapterId,
      chapterNumber,
      chapterTitle,
      content,
    };
  }

  if (value.kind === "delete_chapter") {
    const chapterId = boundedString(value.chapterId, 200);
    const chapterNumber = positiveInteger(value.chapterNumber);
    const chapterTitle = optionalString(value.chapterTitle);
    const reason = boundedString(value.reason, 2000);
    if (!chapterId || !chapterNumber || chapterTitle === undefined || !reason) {
      return null;
    }

    return {
      kind: "delete_chapter",
      novelId,
      novelTitle,
      chapterId,
      chapterNumber,
      chapterTitle,
      reason,
    };
  }

  if (value.kind === "delete_novel") {
    const reason = boundedString(value.reason, 2000);
    if (!reason) return null;
    return { kind: "delete_novel", novelId, novelTitle, reason };
  }

  if (value.kind === "edit_novel") {
    const title = boundedString(value.title, 200);
    const author = optionalString(value.author);
    const coverUrl = optionalString(value.coverUrl, 2000);
    const synopsis =
      value.synopsis === undefined
        ? undefined
        : optionalString(value.synopsis, 20_000);
    if (
      !title ||
      author === undefined ||
      coverUrl === undefined ||
      coverUrl === null ||
      (value.synopsis !== undefined && synopsis === undefined) ||
      (coverUrl !== null && !/^(https?:\/\/|\/(?!\/))/i.test(coverUrl))
    ) {
      return null;
    }

    return {
      kind: "edit_novel",
      novelId,
      novelTitle,
      title,
      author,
      coverUrl,
      synopsis,
    };
  }

  return null;
}

export function formatTicketRequestDetails(request: TicketRequest): string {
  if (request.kind === "manage_chapter") {
    return [
      `คำขอ: ${request.operation === "add" ? "เพิ่มตอน" : "แก้ไขตอน"}`,
      `เรื่อง: ${request.novelTitle}`,
      `ตอนที่: ${request.chapterNumber}`,
      `ชื่อตอน: ${request.chapterTitle || "-"}`,
      `เนื้อหา:\n${request.content}`,
    ].join("\n");
  }

  if (request.kind === "delete_chapter") {
    return [
      "คำขอ: ลบตอน",
      `เรื่อง: ${request.novelTitle}`,
      `ตอนที่: ${request.chapterNumber}${request.chapterTitle ? ` - ${request.chapterTitle}` : ""}`,
      `เหตุผล: ${request.reason}`,
    ].join("\n");
  }

  if (request.kind === "edit_novel") {
    return [
      "คำขอ: แก้ไขข้อมูลนิยาย",
      `เรื่องเดิม: ${request.novelTitle}`,
      `ชื่อเรื่องใหม่: ${request.title}`,
      `ผู้แต่ง: ${request.author || "-"}`,
      ...(request.synopsis === undefined
        ? []
        : [`เรื่องย่อ: ${request.synopsis || "-"}`]),
    ].join("\n");
  }

  return [
    "คำขอ: ลบผลงาน",
    `เรื่อง: ${request.novelTitle}`,
    `เหตุผล: ${request.reason}`,
  ].join("\n");
}

export function ticketRequestLabelFromTitle(title: string): string | null {
  if (
    title.startsWith("คำขอจัดการตอน:") ||
    title.startsWith("คำขอแก้ไขตอน:") ||
    title.startsWith("คำขอเพิ่มตอน:")
  ) {
    return "จัดการตอน";
  }
  if (title.startsWith("คำขอลบตอน:")) return "ลบตอน";
  if (title.startsWith("คำขอแก้ไขข้อมูลนิยาย:")) return "แก้ไขข้อมูลนิยาย";
  if (title.startsWith("คำขอลบผลงาน:")) return "ลบผลงาน";
  return null;
}
/** คีย์ระบุว่า "คำขอนี้ขอทำอะไรกับอะไร" ใช้เทียบหาคำขอซ้ำที่ยังรอตรวจ */
export function ticketRequestDuplicateKey(request: TicketRequest): string {
  switch (request.kind) {
    case "manage_chapter":
      return `manage_chapter:${request.operation}:${request.novelId}:${request.chapterNumber}`;
    case "delete_chapter":
      return `delete_chapter:${request.novelId}:${request.chapterNumber}`;
    case "delete_novel":
      return `delete_novel:${request.novelId}`;
    case "edit_novel":
      return `edit_novel:${request.novelId}`;
  }
}

interface PendingTicketLookupClient {
  from: (table: "tickets") => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          like: (
            column: string,
            pattern: string
          ) => PromiseLike<{
            data: Array<{
              id: string;
              title: string;
              details: string | null;
              created_at: string;
              changes_requested_at: string | null;
            }> | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
}

/**
 * หาคำขอที่ "ส่งไปแล้วและยังรอตรวจ (pending)" ของผู้ใช้คนนี้ ที่ขอเรื่องเดียวกัน
 * เช่น เพิ่มตอนที่ 1 ของนิยายเรื่องเดิมซ้ำ → คืนรายการเดิมเพื่อบอกผู้ใช้ ไม่ให้ส่งซ้ำ
 * ถ้าตรวจไม่สำเร็จ (เช่น เน็ตหลุด) คืน null เพื่อไม่ขวางผู้ใช้ — ฝั่งแอดมินยังเห็นคำขอซ้ำได้
 */
export async function findPendingDuplicateTicket(
  client: unknown,
  userId: string,
  request: TicketRequest
): Promise<{ id: string; title: string; created_at: string } | null> {
  const key = ticketRequestDuplicateKey(request);
  const { data, error } = await (client as PendingTicketLookupClient)
    .from("tickets")
    .select("id, title, details, created_at, changes_requested_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    .like("details", `%"novelId":${JSON.stringify(request.novelId)}%`);

  if (error || !data) return null;

  for (const row of data) {
    // Ticket ที่แอดมินขอให้แก้ไข ไม่ใช่คำขอซ้ำ — ผู้เขียนส่งฉบับแก้ไขเข้า Ticket เดิมได้
    // (ดู resubmitChangesRequestedTicket)
    if (row.changes_requested_at) continue;
    const existing = parseTicketRequestDetails(row.details);
    if (existing && ticketRequestDuplicateKey(existing) === key) {
      return { id: row.id, title: row.title, created_at: row.created_at };
    }
  }
  return null;
}

export function duplicateTicketMessage(existing: {
  title: string;
  created_at: string;
}): string {
  const sentAt = new Date(existing.created_at).toLocaleString("th-TH");
  return `คุณส่งคำขอนี้ไปแล้วและยังรอแอดมินตรวจสอบอยู่ ("${existing.title}" ส่งเมื่อ ${sentAt}) ไม่ต้องส่งซ้ำ ถ้าต้องการแก้ไขให้รอผลก่อน`;
}

/**
 * ถ้ามี Ticket เดิมที่แอดมินขอให้แก้ไข → ส่งฉบับแก้ไขเข้า Ticket เดิม (ไม่เปิดใหม่)
 * คืน "resubmitted" เมื่ออัปเดต Ticket เดิมสำเร็จ, "none" เมื่อไม่มี Ticket ที่รอแก้ (ให้เปิดใหม่ตามปกติ)
 * โยน Error พร้อมข้อความภาษาไทยเมื่อยังไม่ได้แก้เนื้อหา
 */
export async function resubmitChangesRequestedTicket(
  client: unknown,
  request: TicketRequest,
  title: string,
  ticketId?: string | null
): Promise<"resubmitted" | "none"> {
  const auth = (
    client as {
      auth: {
        getSession: () => Promise<{
          data: { session: { access_token: string } | null };
        }>;
      };
    }
  ).auth;
  const { data } = await auth.getSession();
  const token = data.session?.access_token;
  if (!token) return "none";

  const response = await fetch("/api/tickets/resubmit", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      title,
      details: JSON.stringify(request),
      ...(ticketId ? { ticketId } : {}),
    }),
    cache: "no-store",
  });
  const result = (await response.json().catch(() => null)) as {
    resubmitted?: boolean;
    message?: string;
  } | null;
  if (!response.ok) {
    throw new Error(result?.message || "ส่งฉบับแก้ไขไม่สำเร็จ");
  }
  return result?.resubmitted ? "resubmitted" : "none";
}

export interface ChangesRequestedTicket {
  id: string;
  title: string;
  request: TicketRequest;
  note: string | null;
}

/**
 * โหลด Ticket ที่แอดมินขอให้แก้ไข เพื่อนำเนื้อหาในฉบับที่ถูกตีกลับมาเติมฟอร์ม
 * (ใช้กับ ?ticket=<id> ในหน้า Edit / Manage) คืน null ถ้าไม่ใช่ Ticket ของผู้ใช้,
 * ปิดไปแล้ว, ไม่ได้ถูกขอให้แก้ หรือเป็นคนละนิยาย
 */
export async function loadChangesRequestedTicket(
  client: unknown,
  userId: string,
  ticketId: string,
  novelId: string
): Promise<ChangesRequestedTicket | null> {
  const { data, error } = await (
    client as {
      from: (table: string) => {
        select: (columns: string) => {
          eq: (column: string, value: string) => {
            eq: (column: string, value: string) => {
              eq: (column: string, value: string) => {
                not: (
                  column: string,
                  operator: string,
                  value: null
                ) => {
                  maybeSingle: () => PromiseLike<{
                    data: {
                      id: string;
                      title: string;
                      details: string | null;
                      changes_requested_note: string | null;
                      admin_note: string | null;
                      changes_resubmitted_at: string | null;
                    } | null;
                    error: { message: string } | null;
                  }>;
                };
              };
            };
          };
        };
      };
    }
  )
    .from("tickets")
    .select(
      "id, title, details, changes_requested_note, admin_note, changes_resubmitted_at"
    )
    .eq("id", ticketId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .not("changes_requested_at", "is", null)
    .maybeSingle();

  // ส่งฉบับแก้ไขไปแล้ว → รอแอดมินตัดสิน ไม่เปิดให้แก้/ส่งซ้ำ
  if (error || !data || data.changes_resubmitted_at) return null;
  const request = parseTicketRequestDetails(data.details);
  if (!request || request.novelId !== novelId) return null;
  return {
    id: data.id,
    title: data.title,
    request,
    note: data.changes_requested_note || data.admin_note || null,
  };
}

/**
 * โหลด Ticket "ขอเผยแพร่นิยาย" (publish_novel) ที่แอดมินขอให้แก้ไข (ใช้กับ ?ticket=<id> ในหน้า Edit)
 * ข้อมูลนิยายที่ถูกตีกลับอยู่ในแถวนิยายเอง จึงคืนแค่ข้อความจากแอดมิน
 * คืน null ถ้าไม่ใช่ Ticket ของผู้ใช้, ปิดไปแล้ว, ไม่ได้ถูกขอให้แก้ หรือเป็นคนละนิยาย
 */
export async function loadChangesRequestedNovelTicket(
  client: unknown,
  userId: string,
  ticketId: string,
  novelId: string
): Promise<{ id: string; note: string | null } | null> {
  const { data, error } = await (
    client as {
      from: (table: string) => {
        select: (columns: string) => {
          eq: (column: string, value: string) => {
            eq: (column: string, value: string) => {
              eq: (column: string, value: string) => {
                eq: (column: string, value: string) => {
                  not: (
                    column: string,
                    operator: string,
                    value: null
                  ) => {
                    maybeSingle: () => PromiseLike<{
                      data: {
                        id: string;
                        target_id: string | null;
                        changes_requested_note: string | null;
                        admin_note: string | null;
                        changes_resubmitted_at: string | null;
                      } | null;
                      error: { message: string } | null;
                    }>;
                  };
                };
              };
            };
          };
        };
      };
    }
  )
    .from("tickets")
    .select(
      "id, target_id, changes_requested_note, admin_note, changes_resubmitted_at"
    )
    .eq("id", ticketId)
    .eq("user_id", userId)
    .eq("type", "publish_novel")
    .eq("status", "pending")
    .not("changes_requested_at", "is", null)
    .maybeSingle();

  if (
    error ||
    !data ||
    data.changes_resubmitted_at ||
    String(data.target_id) !== novelId
  ) {
    return null;
  }
  return {
    id: data.id,
    note: data.changes_requested_note || data.admin_note || null,
  };
}

/**
 * ส่งฉบับแก้ไขของนิยายที่ขอเผยแพร่เข้า Ticket publish_novel เดิม (ไม่เปิด Ticket ใหม่)
 * โยน Error พร้อมข้อความภาษาไทยเมื่อยังไม่ได้แก้เนื้อหา หรือส่งไม่สำเร็จ
 */
export async function resubmitChangesRequestedNovel(
  client: unknown,
  input: {
    ticketId: string;
    title: string;
    author: string | null;
    synopsis: string | null;
    coverUrl: string;
  }
): Promise<void> {
  const auth = (
    client as {
      auth: {
        getSession: () => Promise<{
          data: { session: { access_token: string } | null };
        }>;
      };
    }
  ).auth;
  const { data } = await auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("กรุณาเข้าสู่ระบบอีกครั้ง");

  const response = await fetch("/api/tickets/resubmit-novel", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  const result = (await response.json().catch(() => null)) as {
    resubmitted?: boolean;
    message?: string;
  } | null;
  if (!response.ok) {
    throw new Error(result?.message || "ส่งฉบับแก้ไขไม่สำเร็จ");
  }
  if (!result?.resubmitted) {
    throw new Error("ไม่พบ Ticket ที่รอแก้ไข (อาจถูกดำเนินการแล้ว)");
  }
}
