import { NextResponse, type NextRequest } from "next/server";
import { authorizeAdminRequest } from "@/lib/adminServer";
import { parseTicketRequestDetails } from "@/lib/ticketRequests";

export type AiRiskLevel = "low" | "medium" | "high";

export interface AiScreeningResult {
  riskLevel: AiRiskLevel;
  copyrightSummary: string;
  legalRiskSummary: string;
  flags: string[];
  summary: string;
  checkedAt: string;
}

function firstRelation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function normalizeRiskLevel(value: unknown): AiRiskLevel {
  return value === "high" || value === "medium" || value === "low"
    ? value
    : "medium";
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const startIndex = cleaned.indexOf("{");
  const endIndex = cleaned.lastIndexOf("}");
  const jsonSlice =
    startIndex !== -1 && endIndex !== -1 && endIndex > startIndex
      ? cleaned.slice(startIndex, endIndex + 1)
      : cleaned;

  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

function parseAiScreening(rawText: string): AiScreeningResult {
  const parsed = extractJsonObject(rawText);
  const flags = Array.isArray(parsed.flags)
    ? parsed.flags
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    riskLevel: normalizeRiskLevel(parsed.riskLevel),
    copyrightSummary:
      typeof parsed.copyrightSummary === "string" && parsed.copyrightSummary.trim()
        ? parsed.copyrightSummary.trim()
        : "ไม่พบจุดเด่นชัดเบื้องต้น แต่ควรให้แอดมินตรวจสอบซ้ำ",
    legalRiskSummary:
      typeof parsed.legalRiskSummary === "string" && parsed.legalRiskSummary.trim()
        ? parsed.legalRiskSummary.trim()
        : "ไม่พบคำสุ่มเสี่ยงรุนแรงเบื้องต้น แต่ควรตรวจสอบบริบทเพิ่มเติม",
    flags,
    summary:
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : "AI ตรวจกรองเบื้องต้นเสร็จสิ้น กรุณาให้แอดมินตัดสินใจขั้นสุดท้าย",
    checkedAt: new Date().toISOString(),
  };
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

  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : null;
  const targetType = payload?.targetType;
  const targetId =
    typeof payload?.targetId === "string" ? payload.targetId.trim() : "";

  if (
    !targetId ||
    targetId.length > 200 ||
    (targetType !== "novel" &&
      targetType !== "chapter" &&
      targetType !== "chapter_ticket")
  ) {
    return NextResponse.json(
      { message: "พารามิเตอร์สำหรับตรวจกรองไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { message: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const client = authorization.client;
  let contentToReview = "";

  if (targetType === "novel") {
    const { data: novel, error } = await client
      .from("novels")
      .select("id, title, author, synopsis, is_nsfw, providers(name)")
      .eq("id", targetId)
      .maybeSingle();

    if (error || !novel) {
      return NextResponse.json(
        { message: "ไม่พบข้อมูลนิยายสำหรับตรวจกรอง" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    contentToReview = [
      "ประเภท: ข้อมูลผลงานนิยาย (ชื่อเรื่องและเรื่องย่อ)",
      `ชื่อเรื่อง: ${novel.title}`,
      `ผู้เขียน/นามปากกา: ${novel.author || firstRelation(novel.providers)?.name || "-"}`,
      `ป้าย 18+: ${novel.is_nsfw ? "ใช่" : "ไม่ใช่"}`,
      `เรื่องย่อ:\n${(novel.synopsis || "(ไม่มีเรื่องย่อ)").slice(0, 8000)}`,
    ].join("\n");
  } else if (targetType === "chapter") {
    const { data: chapter, error } = await client
      .from("chapters")
      .select("id, chapter_number, title, content, novels(title)")
      .eq("id", targetId)
      .maybeSingle();

    if (error || !chapter) {
      return NextResponse.json(
        { message: "ไม่พบข้อมูลตอนสำหรับตรวจกรอง" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    contentToReview = [
      "ประเภท: เนื้อหาตอนนิยาย",
      `ชื่อเรื่อง: ${firstRelation(chapter.novels)?.title || "-"}`,
      `ตอนที่: ${chapter.chapter_number}`,
      `ชื่อตอน: ${chapter.title || "-"}`,
      `เนื้อหา:\n${(chapter.content || "").slice(0, 18000)}`,
    ].join("\n");
  } else {
    const { data: ticket, error } = await client
      .from("tickets")
      .select("id, title, details")
      .eq("id", targetId)
      .maybeSingle();

    if (error || !ticket) {
      return NextResponse.json(
        { message: "ไม่พบ Ticket สำหรับตรวจกรอง" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsedRequest = parseTicketRequestDetails(ticket.details);
    if (parsedRequest?.kind === "manage_chapter") {
      contentToReview = [
        `ประเภท: คำขอ${parsedRequest.operation === "add" ? "เพิ่มตอน" : "แก้ไขตอน"}`,
        `ชื่อเรื่อง: ${parsedRequest.novelTitle}`,
        `ตอนที่: ${parsedRequest.chapterNumber}`,
        `ชื่อตอน: ${parsedRequest.chapterTitle || "-"}`,
        `เนื้อหา:\n${parsedRequest.content.slice(0, 18000)}`,
      ].join("\n");
    } else {
      contentToReview = [
        `หัวข้อ Ticket: ${ticket.title}`,
        `รายละเอียด:\n${(ticket.details || "").slice(0, 18000)}`,
      ].join("\n");
    }
  }

  const prompt = [
    "คุณเป็นผู้ช่วยคัดกรองเบื้องต้นให้แอดมินแพลตฟอร์มนิยาย (ทำหน้าที่แจ้งเตือนและชี้จุดเสี่ยง ไม่ใช่ผู้ตัดสินทางกฎหมายขั้นสุดท้าย)",
    "จงประเมินความเสี่ยง 2 ด้านหลัก:",
    "1. copyrightSummary: แนวโน้มการคัดลอก/ละเมิดลิขสิทธิ์ เช่น คำพูด โครงเรื่อง ฉากสำคัญ หรือชื่อตัวละคร/สถานที่เฉพาะที่คล้ายผลงานที่มีอยู่ผิดปกติ",
    "2. legalRiskSummary: คำสุ่มเสี่ยง หมิ่นประมาท การพาดพิงบุคคล/องค์กร/เหตุการณ์จริง หรือเนื้อหาที่อาจมีผลทางกฎหมาย/นโยบายแพลตฟอร์ม",
    "กำหนด riskLevel เป็น 'low' (ความเสี่ยงต่ำ/ไม่พบจุดเด่นชัด), 'medium' (มีจุดควรตรวจสอบเพิ่มเติม), หรือ 'high' (พบจุดสุ่มเสี่ยงสูงด้านลิขสิทธิ์หรือกฎหมาย)",
    "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
    '{"riskLevel":"low|medium|high","copyrightSummary":"...","legalRiskSummary":"...","flags":["..."],"summary":"..."}',
    "เขียนคำอธิบายทั้งหมดเป็นภาษาไทยที่กระชับ ชัดเจน และนำไปใช้ตรวจต่อได้จริง",
    "",
    contentToReview,
  ].join("\n");

  const geminiRes = await fetch(
    `[https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$](https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$){encodeURIComponent(
      apiKey
    )}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
      cache: "no-store",
    }
  );

  if (!geminiRes.ok) {
    return NextResponse.json(
      { message: "เรียกใช้งานบริการ AI ตรวจกรองไม่สำเร็จ" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  const geminiJson = (await geminiRes.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText =
    geminiJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";

  if (!rawText) {
    return NextResponse.json(
      { message: "AI ไม่ส่งผลลัพธ์กลับมา" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const screening = parseAiScreening(rawText);
    return NextResponse.json(
      { screening },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { message: "แปลงผลลัพธ์จาก AI ไม่สำเร็จ" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}