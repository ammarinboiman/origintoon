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
  id: string;
  chapter_number: number;
  title: string | null;
  content: string;
  approval_status: string;
  summary: string | null;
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

// จำนวนตอนล่าสุดที่ส่งให้ AI เป็นบริบท (ตอนเก่ากว่านี้ไม่ส่ง — เรื่องย่อของผู้เขียนครอบคลุมภาพรวมแล้ว)
const RECENT_CHAPTER_LIMIT = 3;
// ความยาวสูงสุดของสรุปต่อตอนที่เก็บลงฐานข้อมูล
const SUMMARY_MAX_CHARS = 900;
// เนื้อหาตอนที่ส่งไปให้ AI สรุป (ตอนยาวมากให้ตัดกลางออก เหลือต้น+ท้าย)
const SUMMARY_INPUT_MAX_CHARS = 12000;
// ท้ายตอนล่าสุดแบบคัดลอกตรงๆ เพื่อให้ต่อฉากได้ลื่น
const LAST_CHAPTER_TAIL_CHARS = 400;
// ใช้เมื่อสรุปด้วย AI ไม่สำเร็จ: ตัดต้นตอน + ท้ายตอนแทน
const FALLBACK_HEAD_CHARS = 300;
const FALLBACK_TAIL_CHARS = 600;

interface GeminiCallOptions {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  responseSchema: Record<string, unknown>;
  timeoutMs: number;
}

function callGeminiOnce(apiKey: string, options: GeminiCallOptions) {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(options.timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: options.userPrompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: options.responseSchema,
        },
      }),
    }
  );
}

/** เรียก Gemini ด้วย key หลัก และสลับไป key สำรองเมื่อ 429/503/403 */
async function callGeminiWithFallback(
  primaryKey: string,
  fallbackKey: string,
  options: GeminiCallOptions
): Promise<{ response: Response; keyUsed: "primary" | "fallback" }> {
  let keyUsed: "primary" | "fallback" = "primary";
  let response = await callGeminiOnce(primaryKey, options);

  if (
    (response.status === 503 ||
      response.status === 429 ||
      response.status === 403) &&
    fallbackKey &&
    fallbackKey !== primaryKey
  ) {
    keyUsed = "fallback";
    response = await callGeminiOnce(fallbackKey, options);
  }
  return { response, keyUsed };
}

function trimForSummary(content: string): string {
  const clean = content.replace(/\s+/g, " ").trim();
  if (clean.length <= SUMMARY_INPUT_MAX_CHARS) return clean;
  const half = Math.floor(SUMMARY_INPUT_MAX_CHARS / 2);
  return `${clean.slice(0, half)} [... ตัดช่วงกลางตอนออก ...] ${clean.slice(-half)}`;
}

/**
 * ให้ AI สรุปหลายตอนในคำขอเดียว (ประหยัดกว่าเรียกทีละตอน)
 * คืนค่า Map เลขตอน -> สรุป เฉพาะตอนที่สรุปสำเร็จ
 */
async function summarizeChaptersWithAi(
  chapters: PreviousChapterRow[],
  novelTitle: string,
  keys: { primary: string; fallback: string },
  model: string
): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  if (chapters.length === 0) return result;

  const systemPrompt = [
    "คุณเป็นบรรณาธิการนิยายที่สรุปเนื้อหาตอนให้นักเขียนใช้เป็นบันทึกต่อเรื่อง",
    "สรุปแต่ละตอนเป็นภาษาไทย ไม่เกิน 5-6 ประโยค ครอบคลุม: เหตุการณ์สำคัญตามลำดับ สถานะ/ความสัมพันธ์/อารมณ์ของตัวละครหลักตอนจบ และปมที่ยังค้างอยู่",
    "ใช้เฉพาะข้อมูลที่อยู่ในเนื้อหาตอน ห้ามแต่งเพิ่ม ห้ามใส่ความเห็น",
    'ตอบเป็น JSON object ที่มี "summaries" เป็น array ของ {"chapterNumber": number, "summary": string} ครบทุกตอนที่ให้มา',
  ].join("\n");

  const userPrompt = [
    `ชื่อเรื่อง: ${novelTitle}`,
    ...chapters.map(
      (ch) =>
        `=== ตอนที่ ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ""} ===\n${trimForSummary(ch.content)}`
    ),
  ].join("\n\n");

  try {
    const { response } = await callGeminiWithFallback(keys.primary, keys.fallback, {
      model,
      systemPrompt,
      userPrompt,
      timeoutMs: 20000,
      responseSchema: {
        type: "OBJECT",
        properties: {
          summaries: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                chapterNumber: { type: "NUMBER" },
                summary: { type: "STRING" },
              },
              required: ["chapterNumber", "summary"],
            },
          },
        },
        required: ["summaries"],
      },
    });

    if (!response.ok) {
      console.error("Gemini chapter summary request failed:", response.status);
      return result;
    }

    const json = (await response.json()) as GeminiGenerateResponse;
    const text =
      json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
    if (!text) return result;

    const parsed = JSON.parse(text) as {
      summaries?: Array<{ chapterNumber?: unknown; summary?: unknown }>;
    };
    for (const item of parsed.summaries ?? []) {
      if (
        typeof item.chapterNumber === "number" &&
        typeof item.summary === "string" &&
        item.summary.trim()
      ) {
        result.set(
          item.chapterNumber,
          item.summary.replace(/\s+/g, " ").trim().slice(0, SUMMARY_MAX_CHARS)
        );
      }
    }
  } catch (error) {
    // สรุปไม่สำเร็จไม่ควรทำให้การสร้างตอนล้มเหลว — ใช้ข้อความตัดต้น/ท้ายแทน
    console.error("Failed to summarize chapters:", error);
  }

  return result;
}

/** เก็บสรุปลงตาราง chapters (ใช้ service role; เขียนเฉพาะคอลัมน์ summary จึงไม่กระทบสถานะอนุมัติ) */
async function saveChapterSummaries(
  novelId: string,
  summaries: Array<{ id: string; summary: string }>
): Promise<void> {
  if (summaries.length === 0) return;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) return;

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const now = new Date().toISOString();
  await Promise.all(
    summaries.map(async ({ id, summary }) => {
      const { error } = await adminClient
        .from("chapters")
        .update({ summary, summary_updated_at: now })
        .eq("id", id)
        .eq("novel_id", novelId);
      if (error) {
        // เช่น ยังไม่ได้รัน migration เพิ่มคอลัมน์ summary — ข้ามไปได้ ไม่กระทบการสร้างตอน
        console.error("Failed to save chapter summary:", error.message);
      }
    })
  );
}

function fallbackDigest(content: string): string {
  const clean = content.replace(/\s+/g, " ").trim();
  if (clean.length <= FALLBACK_HEAD_CHARS + FALLBACK_TAIL_CHARS) return clean;
  return `${clean.slice(0, FALLBACK_HEAD_CHARS).trimEnd()} [... ข้ามช่วงกลางตอน ...] ${clean.slice(-FALLBACK_TAIL_CHARS).trimStart()}`;
}

/**
 * บริบทตอนก่อนหน้า: สรุปของ RECENT_CHAPTER_LIMIT ตอนล่าสุด + ท้ายตอนล่าสุดแบบคัดลอก
 * ขนาด prompt จึงคงที่ ไม่โตตามจำนวนตอนหรือความยาวของตอน
 */
function buildRecentChaptersContext(
  recentChapters: PreviousChapterRow[],
  summaryByNumber: Map<number, string>,
  totalPriorCount: number
): string {
  if (totalPriorCount === 0) {
    return "ยังไม่มีตอนก่อนหน้านี้ (นี่คือตอนเปิดเรื่อง)";
  }

  const sections = recentChapters.map((ch) => {
    const header = `--- สรุปตอนที่ ${ch.chapter_number}${ch.title ? `: ${ch.title}` : ""} ---`;
    const body =
      summaryByNumber.get(ch.chapter_number) ?? fallbackDigest(ch.content);
    return `${header}\n${body}`;
  });

  const last = recentChapters[recentChapters.length - 1];
  if (last) {
    const tail = last.content.replace(/\s+/g, " ").trim().slice(-LAST_CHAPTER_TAIL_CHARS);
    sections.push(
      `--- ท้ายตอนที่ ${last.chapter_number} (คัดลอกจากต้นฉบับ ใช้ต่อฉากให้ลื่นไหล) ---\n...${tail}`
    );
  }

  const omitted = totalPriorCount - recentChapters.length;
  if (omitted > 0) {
    sections.unshift(
      `[หมายเหตุ: มีตอนก่อนหน้าทั้งหมด ${totalPriorCount} ตอน ส่งมาเฉพาะสรุปของ ${recentChapters.length} ตอนล่าสุด อีก ${omitted} ตอนก่อนหน้านั้นให้ยึดตามเรื่องย่อ]`
    );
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

  // client ที่ทำงานในนามผู้ใช้ (ส่ง token ไปด้วย) เพื่อให้ RLS ตัดสินสิทธิ์อ่านข้อมูลจริง
  // authClient ด้านบนไม่มี session จึงถูกมองเป็น anon และเห็นเฉพาะตอนที่อนุมัติแล้ว
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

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

  const { data: novel, error: novelError } = await userClient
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

  // ต้องเป็นเจ้าของนิยายเท่านั้น (กันคนอื่นสั่ง AI/เขียนสรุปลงนิยายของคนอื่น)
  const { data: provider, error: providerError } = novel.provider_id
    ? await userClient
        .from("providers")
        .select("owner_id")
        .eq("id", novel.provider_id)
        .maybeSingle()
    : { data: null, error: null };

  if (providerError) {
    return NextResponse.json(
      { message: "ตรวจสอบสิทธิ์เจ้าของนิยายไม่สำเร็จ" },
      { status: 500 }
    );
  }
  if (!provider || provider.owner_id !== authData.user.id) {
    return NextResponse.json(
      { message: "คุณไม่มีสิทธิ์สร้างตอนให้นิยายเรื่องนี้" },
      { status: 403 }
    );
  }

  // ดึงเฉพาะเลขตอน/ชื่อตอนก่อน (เบา) เพื่อหาเลขตอนถัดไปและจำนวนตอนก่อนหน้า
  const { data: chapterIndex, error: chaptersError } = await userClient
    .from("chapters")
    .select("chapter_number")
    .eq("novel_id", novelId)
    .order("chapter_number", { ascending: true });

  if (chaptersError) {
    return NextResponse.json(
      { message: chaptersError.message || "โหลดตอนก่อนหน้าไม่สำเร็จ" },
      { status: 500 }
    );
  }

  const chapterNumbers = (chapterIndex ?? []).map(
    (row: { chapter_number: number }) => row.chapter_number
  );
  const highestChapterNumber = chapterNumbers.reduce(
    (max, n) => Math.max(max, n),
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

  const priorChapterNumbers = chapterNumbers.filter(
    (n) => n < targetChapterNumber
  );

  // ดึงเนื้อหาเต็มเฉพาะ RECENT_CHAPTER_LIMIT ตอนล่าสุดก่อนตอนเป้าหมาย
  const recentNumbers = priorChapterNumbers.slice(-RECENT_CHAPTER_LIMIT);
  let recentChapters: PreviousChapterRow[] = [];
  if (recentNumbers.length > 0) {
    const { data: recentRows, error: recentError } = await userClient
      .from("chapters")
      .select("id, chapter_number, title, content, approval_status, summary")
      .eq("novel_id", novelId)
      .in("chapter_number", recentNumbers)
      .order("chapter_number", { ascending: true });

    if (recentError) {
      return NextResponse.json(
        { message: recentError.message || "โหลดตอนก่อนหน้าไม่สำเร็จ" },
        { status: 500 }
      );
    }
    recentChapters = (recentRows ?? []) as PreviousChapterRow[];
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  // ตอนไหนยังไม่มีสรุป ให้ AI สรุป "ครั้งเดียว" แล้วเก็บลงฐานข้อมูล ครั้งต่อไปใช้ซ้ำ
  const summaryByNumber = new Map<number, string>();
  for (const ch of recentChapters) {
    if (ch.summary && ch.summary.trim()) {
      summaryByNumber.set(ch.chapter_number, ch.summary.trim());
    }
  }

  const missingSummaries = recentChapters.filter(
    (ch) => !summaryByNumber.has(ch.chapter_number) && ch.content.trim()
  );
  if (missingSummaries.length > 0) {
    const created = await summarizeChaptersWithAi(
      missingSummaries,
      novel.title,
      { primary: primaryApiKey, fallback: fallbackApiKey },
      model
    );
    const toSave: Array<{ id: string; summary: string }> = [];
    for (const ch of missingSummaries) {
      const summary = created.get(ch.chapter_number);
      if (summary) {
        summaryByNumber.set(ch.chapter_number, summary);
        toSave.push({ id: ch.id, summary });
      }
    }
    await saveChapterSummaries(novelId, toSave);
  }

  const previousChaptersContext = buildRecentChaptersContext(
    recentChapters,
    summaryByNumber,
    priorChapterNumbers.length
  );

  const systemPrompt = [
    "คุณเป็นนักเขียนนิยายภาษาไทยมืออาชีพที่สานต่อเรื่องราวได้ลื่นไหล คงคาแรกเตอร์ตัวละครและโทนเรื่องเดิมไว้อย่างเหนียวแน่น",
    "กติกาสำคัญ:",
    "1. ยึดโครงเรื่อง เรื่องย่อ และสรุปตอนล่าสุดเป็นหลัก ห้ามขัดแย้งกับเหตุการณ์หรือบุคลิกตัวละครที่มีอยู่แล้ว (บริบทตอนก่อนหน้าเป็นสรุปเนื้อหา ไม่ใช่เนื้อหาเต็ม พร้อมท้ายตอนล่าสุดที่คัดลอกมา ให้ต่อเหตุการณ์จากท้ายตอนนั้นอย่างเป็นธรรมชาติ)",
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
    `=== บริบทตอนก่อนหน้า (สรุป ${recentChapters.length} ตอนล่าสุด จากทั้งหมด ${priorChapterNumbers.length} ตอน) ===\n${previousChaptersContext}`,
  ]
    .filter(Boolean)
    .join("\n\n");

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
      readChaptersCount: recentChapters.length,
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