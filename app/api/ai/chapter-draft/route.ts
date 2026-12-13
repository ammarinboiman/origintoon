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

interface NovelRow {
  id: string;
  title: string;
  synopsis: string | null;
  provider_id: string;
}

interface ChapterRow {
  chapter_number: number;
  title: string | null;
  content: string | null;
}

const PARAGRAPH_INDENT = "        ";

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
    .replace(/^(บทที่|ตอนที่)\s*\d+\s*[:：\-–—]?\s*/i, "")
    .trim();
}

function formatNovelContent(rawContent: string): string {
  let text = rawContent.replace(/\r\n/g, "\n").trim();

  if (!text.includes("\n")) {
    text = text
      .replace(/\s+("[^"]+")\s+/g, "\n\n$1\n\n")
      .replace(
        /([ๆฯ\u0E00-\u0E7F])\s+(?=[ก-ฮเแโใไ])/g,
        (match, prevChar, offset, full) => {
          const lastBreak = full.lastIndexOf("\n", offset);
          const distance = offset - lastBreak;
          return distance > 450 ? `${prevChar}\n\n` : match;
        }
      );
  }

  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.replace(/^[\s\u00A0\u3000]+/, "").trim())
    .filter(Boolean)
    .map((p) => `${PARAGRAPH_INDENT}${p}`);

  return paragraphs.join("\n\n");
}

function buildPreviousChaptersContext(chapters: ChapterRow[]): string {
  if (chapters.length === 0) {
    return "ยังไม่มีตอนก่อนหน้า (นี่คือตอนเปิดเรื่องตอนที่ 1 ให้เริ่มเรื่องจากชื่อเรื่องและเรื่องย่อ)";
  }

  const MAX_TOTAL_CHARS = 35000;
  const recentChapters = chapters.slice(-5);
  const olderChapters = chapters.slice(0, -5);

  const parts: string[] = [];

  for (const ch of olderChapters) {
    const raw = (ch.content ?? "").trim();
    const condensed =
      raw.length > 1200
        ? `${raw.slice(0, 700)}\n...(สรุปข้ามช่วงกลาง)...\n${raw.slice(-400)}`
        : raw;
    parts.push(
      `=== ตอนที่ ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ""} ===\n${condensed}`
    );
  }

  for (const ch of recentChapters) {
    const raw = (ch.content ?? "").trim();
    const trimmed = raw.length > 5000 ? raw.slice(-5000) : raw;
    parts.push(
      `=== ตอนที่ ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ""} ===\n${trimmed}`
    );
  }

  const combined = parts.join("\n\n");
  return combined.length > MAX_TOTAL_CHARS
    ? combined.slice(-MAX_TOTAL_CHARS)
    : combined;
}

export async function POST(request: Request) {
  const primaryApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const fallbackApiKey = resolveFallbackApiKey();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!primaryApiKey) {
    return NextResponse.json(
      { message: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์" },
      { status: 503 }
    );
  }
  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return NextResponse.json(
      { message: "ระบบยืนยันบัญชีหรือฐานข้อมูลยังตั้งค่าไม่ครบ" },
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
      { message: "ไม่พบรหัสนิยาย (novelId)" },
      { status: 400 }
    );
  }

  const quota = await checkDailyAiQuota(authData.user.id);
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

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { data: novelData, error: novelError } = await adminClient
    .from("novels")
    .select("id, title, synopsis, provider_id")
    .eq("id", novelId)
    .maybeSingle();

  if (novelError || !novelData) {
    return NextResponse.json(
      { message: "ไม่พบข้อมูลนิยายเรื่องนี้" },
      { status: 404 }
    );
  }

  const novel = novelData as NovelRow;

  const { data: providerData, error: providerError } = await adminClient
    .from("providers")
    .select("id")
    .eq("id", novel.provider_id)
    .eq("owner_id", authData.user.id)
    .maybeSingle();

  if (providerError || !providerData) {
    return NextResponse.json(
      { message: "คุณไม่มีสิทธิ์สร้างตอนให้นิยายเรื่องนี้" },
      { status: 403 }
    );
  }

  let chaptersQuery = adminClient
    .from("chapters")
    .select("chapter_number, title, content")
    .eq("novel_id", novelId)
    .order("chapter_number", { ascending: true });

  const targetChapterNumber =
    typeof body.targetChapterNumber === "number" &&
    body.targetChapterNumber > 0
      ? Math.floor(body.targetChapterNumber)
      : null;

  if (targetChapterNumber !== null) {
    chaptersQuery = chaptersQuery.lt("chapter_number", targetChapterNumber);
  }

  const { data: chaptersData, error: chaptersError } = await chaptersQuery;
  if (chaptersError) {
    console.error("Failed to fetch previous chapters:", chaptersError);
    return NextResponse.json(
      { message: "ไม่สามารถดึงเนื้อหาตอนก่อนหน้าได้" },
      { status: 500 }
    );
  }

  const previousChapters = (chaptersData ?? []) as ChapterRow[];
  const nextChapterNumber =
    targetChapterNumber ??
    previousChapters.reduce(
      (max, ch) => Math.max(max, ch.chapter_number),
      0
    ) + 1;

  const previousContext = buildPreviousChaptersContext(previousChapters);

  const systemPrompt = [
    "คุณเป็นนักเขียนนิยายภาษาไทยมืออาชีพที่เขียนด้วยสำนวนสละสลวยและจัดรูปแบบเหมือนนิยายตีพิมพ์/นิยายเว็บคุณภาพสูง",
    "หน้าที่ของคุณคืออ่านข้อมูลเรื่องย่อและเนื้อหาตอนก่อนหน้าทั้งหมด แล้วเขียน 'ตอนถัดไป' ให้ต่อเนื่องเป็นธรรมชาติ รักษาบุคลิกตัวละครและปมเรื่องเดิม",
    "กติกาการจัดรูปแบบและความยาว (สำคัญมาก ต้องทำตามทุกข้อ):",
    "1. เขียนเนื้อหาตอนนี้ให้ยาวและละเอียดขึ้น โดยมีความยาวรวมประมาณ 4,500 - 7,500 ตัวอักษร (ไม่รวบรัดหรือตัดจบไวเกินไป)",
    "2. แบ่งเนื้อหาออกเป็นหลายย่อหน้า (ประมาณ 10-15 ย่อหน้า) โดยแต่ละย่อหน้ามีความยาวพอเหมาะประมาณ 4-7 บรรทัด (ราว 350-550 ตัวอักษร) ถ่ายทอดทั้งบรรยากาศ ความรู้สึกนึกคิดของตัวละคร การดำเนินเหตุการณ์ และบทสนทนาให้ครบถ้วน",
    "3. คั่นระหว่างแต่ละย่อหน้าด้วยการขึ้นบรรทัดใหม่ 2 ครั้ง (\\n\\n) เสมอ",
    "4. หากมีบทสนทนาในเครื่องหมายคำพูด (\"...\") ให้แยกขึ้นย่อหน้าใหม่เสมอ ไม่ฝังบทพูดปนอยู่กลางย่อหน้าบรรยายยาวๆ",
    "5. ชื่อตอน (chapterTitle) ให้ใส่เฉพาะชื่อตอน ห้ามใส่คำว่า 'บทที่ 1:' หรือ 'ตอนที่ 1:' นำหน้า",
    "6. ประเมิน isNsfw (boolean) ว่าเนื้อหาตอนนี้เข้าข่ายเนื้อหาผู้ใหญ่ 18+ หรือไม่",
    'ตอบเป็น JSON object ที่มี "chapterTitle", "content" และ "isNsfw" เท่านั้น',
  ].join("\n");

  const userPrompt = [
    `ชื่อเรื่อง: ${novel.title}`,
    novel.synopsis ? `เรื่องย่อ: ${novel.synopsis}` : "",
    `จำนวนตอนก่อนหน้าที่มี: ${previousChapters.length} ตอน`,
    `=== เนื้อหาตอนก่อนหน้าทั้งหมด ===\n${previousContext}`,
    `=== คำสั่ง ===\nกรุณาเขียนเนื้อหา "ตอนที่ ${nextChapterNumber}" ต่อเนื่องจากเหตุการณ์ล่าสุดข้างต้น ให้ยาวและละเอียดขึ้น (ประมาณ 4,500 - 7,500 ตัวอักษร) โดยแบ่งย่อหน้าให้สวยงามอ่านง่าย`,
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
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            maxOutputTokens: 8192,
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
      console.warn(
        "Primary API key failed on chapter-draft, retrying fallback:",
        {
          status: geminiResponse.status,
          model,
        }
      );
      usedKeyLabel = "fallback";
      geminiResponse = await callModel(fallbackApiKey);
    }

    if (!geminiResponse.ok) {
      const errorBody = await geminiResponse.text().catch(() => "");
      console.error("Gemini chapter draft failed:", {
        status: geminiResponse.status,
        model,
        keyUsed: usedKeyLabel,
        errorBody: errorBody.slice(0, 500),
      });

      if (geminiResponse.status === 403) {
        return NextResponse.json(
          {
            message:
              "โปรเจกต์หรือ API Key นี้ไม่รองรับ Free Tier กรุณาเปลี่ยน API Key หรือตั้งค่า Billing",
          },
          { status: 403 }
        );
      }

      if (geminiResponse.status === 429 || geminiResponse.status === 503) {
        return NextResponse.json(
          {
            message:
              "ระบบ AI มีผู้ใช้งานหนาแน่นชั่วคราวหรือโควตาเต็ม กรุณาลองใหม่อีกครั้ง",
          },
          { status: geminiResponse.status }
        );
      }

      return NextResponse.json(
        { message: "เรียกใช้ Gemini เพื่อเจนตอนไม่สำเร็จ" },
        { status: 502 }
      );
    }

    const result = (await geminiResponse.json()) as GeminiGenerateResponse;
    const rawText =
      result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim() ?? "";

    if (!rawText) {
      return NextResponse.json(
        { message: "AI ไม่สามารถสร้างเนื้อหาตอนนี้ได้ กรุณาลองใหม่" },
        { status: 422 }
      );
    }

    let parsed: {
      chapterTitle?: unknown;
      content?: unknown;
      isNsfw?: unknown;
    };
    try {
      parsed = JSON.parse(rawText) as {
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
      typeof parsed.chapterTitle === "string"
        ? cleanChapterTitle(parsed.chapterTitle)
        : "";
    const content =
      typeof parsed.content === "string"
        ? formatNovelContent(parsed.content)
        : "";
    const isNsfw = parsed.isNsfw === true;

    if (!chapterTitle || !content) {
      return NextResponse.json(
        { message: "AI สร้างชื่อตอนหรือเนื้อหาไม่ครบ กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    await recordAiGenerationUsage(authData.user.id, "chapter_draft");

    return NextResponse.json({
      chapterNumber: nextChapterNumber,
      chapterTitle: chapterTitle.slice(0, 150),
      content: content.slice(0, 40000),
      isNsfw,
      readChaptersCount: previousChapters.length,
      modelUsed: model,
      keyUsed: usedKeyLabel,
      remaining: Math.max(0, quota.remaining - 1),
      limit: DAILY_AI_LIMIT,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json(
        { message: "AI ใช้เวลาเขียนตอนนานเกินไป กรุณาลองใหม่อีกครั้ง" },
        { status: 504 }
      );
    }

    console.error("Failed to generate chapter draft:", error);
    return NextResponse.json(
      { message: "เกิดข้อผิดพลาดระหว่างเจนตอนด้วย AI" },
      { status: 502 }
    );
  }
}