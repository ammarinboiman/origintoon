import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  checkDailyAiQuota,
  DAILY_AI_LIMIT,
  recordAiGenerationUsage,
} from "@/lib/aiQuota";

interface GeminiGenerateResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface PreviousChapterRow {
  chapter_number: number;
  title: string | null;
  content: string;
  approval_status: string;
}

function extractBearerToken(authorization: string | null): string {
  if (!authorization) return "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function resolveFallbackApiKey(): string {
  const dedicatedFallback = process.env.GEMINI_FALLBACK_API_KEY?.trim() || "";
  if (dedicatedFallback) return dedicatedFallback;

  const legacyEnv = process.env.GEMINI_FALLBACK_MODEL?.trim() || "";
  if (legacyEnv.startsWith("AIza")) return legacyEnv;

  return "";
}

function cleanChapterTitle(rawTitle: string): string {
  return rawTitle
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/^(ชื่อตอน|ตอนที่\s*\d+\s*[:：\-–—]?)\s*/i, "")
    .trim();
}

function formatChapterContent(rawContent: string): string {
  return rawContent
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((paragraph) => paragraph.replace(/^[\s\u00A0\u3000]+/, "").trim())
    .filter(Boolean)
    .join("\n\n");
}

function summarizePreviousChapters(
  chapters: PreviousChapterRow[],
  maxCharsPerChapter = 1800,
  maxTotalChars = 12000
): string {
  if (chapters.length === 0) {
    return "ยังไม่มีตอนก่อนหน้านี้ (นี่คือตอนเปิดเรื่อง)";
  }

  let totalChars = 0;
  const sections: string[] = [];

  for (const ch of chapters) {
    const cleanText = ch.content.replace(/\s+/g, " ").trim();
    const excerpt =
      cleanText.length > maxCharsPerChapter
        ? `${cleanText.slice(0, maxCharsPerChapter)}... [ตัดทอนบางส่วน]`
        : cleanText;

    const header = `--- ตอนที่ ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ""} ---`;
    const block = `${header}\n${excerpt}`;

    if (totalChars + block.length > maxTotalChars && sections.length > 0) {
      sections.unshift(
        `[หมายเหตุ: มีตอนก่อนหน้าทั้งหมด ${chapters.length} ตอน แสดงเฉพาะตอนล่าสุดเพื่อให้อยู่ในกรอบบริบท]`
      );
      break;
    }

    sections.push(block);
    totalChars += block.length;
  }

  return sections.join("\n\n");
}

export async function POST(request: Request) {
  const primaryApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const fallbackApiKey = resolveFallbackApiKey();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!primaryApiKey) {
    return NextResponse.json(
      { message: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์" },
      { status: 503 }
    );
  }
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

  let body: { novelId?: unknown; targetChapterNumber?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "ข้อมูลคำขอไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const novelId = typeof body.novelId === "string" ? body.novelId.trim() : "";
  if (!novelId) {
    return NextResponse.json(
      { message: "ไม่พบรหัสนิยาย" },
      { status: 400 }
    );
  }

  const quota = await checkDailyAiQuota(authData.user.id, {
    feature: "chapter_draft",
    limit: DAILY_AI_LIMIT,
  });
  if (quota.errorMessage) {
    return NextResponse.json({ message: quota.errorMessage }, { status: 503 });
  }
  if (!quota.allowed) {
    return NextResponse.json(
      {
        message: `คุณใช้โควตาสร้างด้วย AI ครบ ${DAILY_AI_LIMIT} ครั้งต่อวันแล้ว กรุณาลองใหม่วันพรุ่งนี้`,
        used: quota.used,
        limit: DAILY_AI_LIMIT,
        remaining: 0,
      },
      { status: 429 }
    );
  }

  const { data: novel, error: novelError } = await authClient
    .from("novels")
    .select("id, title, synopsis, status, provider_id")
    .eq("id", novelId)
    .maybeSingle();

  if (novelError) {
    return NextResponse.json(
      { message: novelError.message || "โหลดข้อมูลนิยายไม่สำเร็จ" },
      { status: 500 }
    );
  }
  if (!novel) {
    return NextResponse.json({ message: "ไม่พบเรื่องนิยายนี้" }, { status: 404 });
  }

  const { data: existingChapters, error: chaptersError } = await authClient
    .from("chapters")
    .select("chapter_number, title, content, approval_status")
    .eq("novel_id", novelId)
    .order("chapter_number", { ascending: true });

  if (chaptersError) {
    return NextResponse.json(
      { message: chaptersError.message || "โหลดตอนก่อนหน้าไม่สำเร็จ" },
      { status: 500 }
    );
  }

  const chapterList = (existingChapters ?? []) as PreviousChapterRow[];
  const highestChapterNumber = chapterList.reduce(
    (max, ch) => Math.max(max, ch.chapter_number),
    0
  );

  const requestedTargetNumber =
    typeof body.targetChapterNumber === "number" &&
    Number.isInteger(body.targetChapterNumber) &&
    body.targetChapterNumber >= 1
      ? body.targetChapterNumber
      : null;

  const isRewriteExisting = requestedTargetNumber !== null;
  const targetChapterNumber = requestedTargetNumber ?? highestChapterNumber + 1;

  const priorChapters = isRewriteExisting
    ? chapterList.filter((ch) => ch.chapter_number < targetChapterNumber)
    : chapterList;

  const previousChaptersContext = summarizePreviousChapters(priorChapters);

  const systemPrompt = [
    "คุณเป็นนักเขียนนิยายภาษาไทยมืออาชีพที่สานต่อเรื่องราวได้ลื่นไหล คงคาแรกเตอร์ตัวละครและโทนเรื่องเดิมไว้อย่างเหนียวแน่น",
    "กติกาสำคัญ:",
    "1. ยึดโครงเรื่อง เรื่องย่อ และเนื้อหาตอนก่อนหน้าเป็นหลัก ห้ามขัดแย้งกับเหตุการณ์หรือบุคลิกตัวละครที่มีอยู่แล้ว",
    "2. เขียนเนื้อหาตอนให้อ่านสนุก มีฉาก บทสนทนา และจังหวะดำเนินเรื่องชัดเจน พร้อมทิ้งปมหรือจุดชวนติดตามตอนถัดไปตามธรรมชาติ (คั่นย่อหน้าด้วย \\n\\n)",
    "3. ตั้งชื่อตอน (chapterTitle) ให้กระชับ น่าสนใจ และสอดคล้องกับเนื้อหาในตอนนี้ โดยไม่ต้องใส่คำว่า 'ตอนที่ X:' นำหน้า",
    "4. ประเมิน isNsfw (boolean) ว่าตอนนี้มีเนื้อหาสำหรับผู้ใหญ่ 18+ / NSFW หรือไม่",
    'ตอบเป็น JSON object ที่มี "chapterTitle", "content" และ "isNsfw" เท่านั้น',
  ].join("\n");

  const userPrompt = [
    `ชื่อเรื่อง: ${novel.title}`,
    novel.synopsis ? `เรื่องย่อ:\n${novel.synopsis}` : "",
    isRewriteExisting
      ? `คำสั่ง: เขียนร่างใหม่สำหรับ "ตอนที่ ${targetChapterNumber}" โดยอ้างอิงเหตุการณ์ก่อนหน้านี้`
      : targetChapterNumber === 1
        ? 'คำสั่ง: เขียนร่าง "ตอนที่ 1" (ตอนเปิดเรื่อง) ให้น่าติดตามและวางปมเริ่มต้นได้ดี'
        : `คำสั่ง: เขียนร่างสานต่อเป็น "ตอนที่ ${targetChapterNumber}" ต่อจากตอนก่อนหน้า`,
    `=== บริบทตอนก่อนหน้า (${priorChapters.length} ตอน) ===\n${previousChaptersContext}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  async function callModel(apiKeyToUse: string) {
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKeyToUse,
        },
        signal: AbortSignal.timeout(35000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                chapterTitle: { type: "STRING" },
                content: { type: "STRING" },
                isNsfw: { type: "BOOLEAN" },
              },
              required: ["chapterTitle", "content", "isNsfw"],
            },
          },
        }),
      }
    );
  }

  try {
    let usedKeyLabel: "primary" | "fallback" = "primary";
    let geminiResponse = await callModel(primaryApiKey);

    if (
      (geminiResponse.status === 503 ||
        geminiResponse.status === 429 ||
        geminiResponse.status === 403) &&
      fallbackApiKey &&
      fallbackApiKey !== primaryApiKey
    ) {
      usedKeyLabel = "fallback";
      geminiResponse = await callModel(fallbackApiKey);
    }

    if (!geminiResponse.ok) {
      const errorBody = await geminiResponse.text().catch(() => "");
      console.error("Gemini chapter draft request failed:", {
        status: geminiResponse.status,
        model,
        keyUsed: usedKeyLabel,
        errorBody: errorBody.slice(0, 500),
      });

      return NextResponse.json(
        {
          message:
            geminiResponse.status === 429 || geminiResponse.status === 503
              ? "ระบบ AI มีผู้ใช้งานหนาแน่นชั่วคราวหรือโควตาเต็ม กรุณาลองใหม่อีกครั้ง"
              : "เรียกใช้ Gemini ไม่สำเร็จ กรุณาตรวจ API key โมเดล หรือโควตา",
        },
        { status: geminiResponse.status === 429 || geminiResponse.status === 503 ? geminiResponse.status : 502 }
      );
    }

    const result = (await geminiResponse.json()) as GeminiGenerateResponse;
    const generatedText =
      result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim() ?? "";

    if (!generatedText) {
      return NextResponse.json(
        { message: "AI ไม่สามารถสร้างเนื้อหาตอนนี้ได้ กรุณาลองใหม่อีกครั้ง" },
        { status: 422 }
      );
    }

    let draft: {
      chapterTitle?: unknown;
      content?: unknown;
      isNsfw?: unknown;
    };
    try {
      draft = JSON.parse(generatedText) as {
        chapterTitle?: unknown;
        content?: unknown;
        isNsfw?: unknown;
      };
    } catch {
      return NextResponse.json(
        { message: "รูปแบบข้อมูลที่ได้จาก AI ไม่ถูกต้อง กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    const chapterTitle =
      typeof draft.chapterTitle === "string"
        ? cleanChapterTitle(draft.chapterTitle)
        : "";
    const content =
      typeof draft.content === "string" ? formatChapterContent(draft.content) : "";
    const isNsfw = draft.isNsfw === true;

    if (!content) {
      return NextResponse.json(
        { message: "AI สร้างเนื้อหาตอนไม่สำเร็จ กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    await recordAiGenerationUsage(authData.user.id, "chapter_draft");

    const nextUsed = quota.used + 1;
    const nextRemaining = Math.max(0, DAILY_AI_LIMIT - nextUsed);

    return NextResponse.json({
      chapterNumber: targetChapterNumber,
      chapterTitle: chapterTitle.slice(0, 160),
      content: content.slice(0, 30000),
      isNsfw,
      readChaptersCount: priorChapters.length,
      modelUsed: model,
      keyUsed: usedKeyLabel,
      used: nextUsed,
      remaining: nextRemaining,
      limit: DAILY_AI_LIMIT,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json(
        { message: "AI ใช้เวลาประมวลผลนานเกินไป กรุณาลองใหม่อีกครั้ง" },
        { status: 504 }
      );
    }

    console.error("Failed to generate chapter draft:", error);
    return NextResponse.json(
      { message: "AI สร้างตอนไม่สำเร็จ กรุณาลองใหม่" },
      { status: 502 }
    );
  }
}