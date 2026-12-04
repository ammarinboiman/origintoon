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

export type TicketRequest =
  | ManageChapterTicketRequest
  | DeleteChapterTicketRequest
  | DeleteNovelTicketRequest;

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

function optionalString(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text.length <= 200 ? text || null : undefined;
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
      (operation === "edit" && !chapterId) ||
      (operation === "add" && chapterId) ||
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

  return [
    "คำขอ: ลบผลงาน",
    `เรื่อง: ${request.novelTitle}`,
    `เหตุผล: ${request.reason}`,
  ].join("\n");
}

export function ticketRequestLabelFromTitle(title: string): string | null {
  if (title.startsWith("คำขอจัดการตอน:")) return "จัดการตอน";
  if (title.startsWith("คำขอลบตอน:")) return "ลบตอน";
  if (title.startsWith("คำขอลบผลงาน:")) return "ลบผลงาน";
  return null;
}
