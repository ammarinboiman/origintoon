import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  checkDailyAiQuota,
  NOVEL_AI_DAILY_LIMIT,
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

function extractBearerToken(authorization: string | null): string {
  if (!authorization) return "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function resolveFallbackApiKey(): string {
  const dedicatedFallback = process.env.GEMINI_FALLBACK_API_KEY?.trim() || "";
  if (dedicatedFallback) return dedicatedFallback;

  // เผื่อกรณีใส่ API Key สำรองไว้ในตัวแปร GEMINI_FALLBACK_MODEL (ขึ้นต้นด้วย AIza)
  const legacyEnv = process.env.GEMINI_FALLBACK_MODEL?.trim() || "";
  if (legacyEnv.startsWith("AIza")) return legacyEnv;

  return "";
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "ข้อมูลคำขอไม่ถูกต้อง" },
      { status: 400 }
    );
  }

  const premise =
    typeof body === "object" &&
    body !== null &&
    "premise" in body &&
    typeof body.premise === "string"
      ? body.premise.trim()
      : "";

  if (premise.length < 10 || premise.length > 2000) {
    return NextResponse.json(
      { message: "แนวคิดนิยายต้องมีความยาว 10 ถึง 2,000 ตัวอักษร" },
      { status: 400 }
    );
  }

  const quota = await checkDailyAiQuota(authData.user.id, {
    feature: "novel_draft",
    limit: NOVEL_AI_DAILY_LIMIT,
  });
  if (quota.errorMessage) {
    return NextResponse.json({ message: quota.errorMessage }, { status: 503 });
  }
  if (!quota.allowed) {
    return NextResponse.json(
      {
        message: `คุณใช้โควตาสร้างนิยายด้วย AI ครบ ${NOVEL_AI_DAILY_LIMIT} ครั้งต่อวันแล้ว กรุณาลองใหม่วันพรุ่งนี้`,
        used: quota.used,
        limit: NOVEL_AI_DAILY_LIMIT,
        remaining: 0,
      },
      { status: 429 }
    );
  }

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
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: "คุณเป็นผู้ช่วยบรรณาธิการนิยายภาษาไทย สร้างชื่อเรื่องภาษาไทยที่น่าสนใจและเรื่องย่อกระชับ 1-2 ย่อหน้า อ้างอิงแนวคิดของผู้ใช้เท่านั้น ห้ามอ้างว่าเป็นผลงานที่มีอยู่แล้ว พร้อมประเมิน isNsfw (boolean) ว่าเข้าข่ายเนื้อหาผู้ใหญ่ 18+ หรือไม่ เช่น เนื้อหาทางเพศ/วาบหวิวชัดเจน ความรุนแรงหรือเลือดสาดรุนแรง หรือธีมเฉพาะผู้ใหญ่ หากใช่ให้เป็น true หากไม่ใช่ให้เป็น false ตอบเป็น JSON object ที่มี title, synopsis และ isNsfw เท่านั้น",
              },
            ],
          },
          contents: [{ role: "user", parts: [{ text: premise }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                title: { type: "STRING" },
                synopsis: { type: "STRING" },
                isNsfw: { type: "BOOLEAN" },
              },
              required: ["title", "synopsis", "isNsfw"],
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
      console.warn("Primary API key failed, retrying with fallback API key:", {
        status: geminiResponse.status,
        model,
      });
      usedKeyLabel = "fallback";
      geminiResponse = await callModel(fallbackApiKey);
    }

    if (!geminiResponse.ok) {
      const errorBody = await geminiResponse.text().catch(() => "");
      console.error("Gemini draft request failed:", {
        status: geminiResponse.status,
        model,
        keyUsed: usedKeyLabel,
        errorBody: errorBody.slice(0, 500),
      });

      if (geminiResponse.status === 403) {
        return NextResponse.json(
          {
            message:
              "โปรเจกต์หรือ API Key นี้ไม่รองรับ Free Tier กรุณาเปลี่ยน API Key ของโปรเจกต์/บัญชีที่เปิดใช้งานได้ หรือตั้งค่า Billing",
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
        {
          message:
            "เรียกใช้ Gemini ไม่สำเร็จ กรุณาตรวจ API key โมเดล หรือโควตา",
        },
        { status: 502 }
      );
    }

    const result = (await geminiResponse.json()) as GeminiGenerateResponse;
    const generatedText =
      result.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim() ?? "";

    if (!generatedText) {
      console.error("Gemini returned empty text:", {
        model,
        keyUsed: usedKeyLabel,
        finishReason: result.candidates?.[0]?.finishReason,
      });
      return NextResponse.json(
        {
          message:
            "AI ไม่สามารถสร้างร่างนิยายจากแนวคิดนี้ได้ กรุณาปรับคำอธิบาย",
        },
        { status: 422 }
      );
    }

    let draft: { title?: unknown; synopsis?: unknown; isNsfw?: unknown };
    try {
      draft = JSON.parse(generatedText) as {
        title?: unknown;
        synopsis?: unknown;
        isNsfw?: unknown;
      };
    } catch (parseError) {
      console.error("Failed to parse Gemini JSON:", parseError, generatedText);
      return NextResponse.json(
        { message: "รูปแบบข้อมูลที่ได้จาก AI ไม่ถูกต้อง กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    const title = typeof draft.title === "string" ? draft.title.trim() : "";
    const synopsis =
      typeof draft.synopsis === "string" ? draft.synopsis.trim() : "";
    const isNsfw = draft.isNsfw === true;

    if (!title || !synopsis) {
      return NextResponse.json(
        { message: "AI สร้างชื่อเรื่องหรือเรื่องย่อไม่ครบ กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    await recordAiGenerationUsage(authData.user.id, "novel_draft");

    return NextResponse.json({
      title: title.slice(0, 120),
      synopsis: synopsis.slice(0, 4000),
      isNsfw,
      modelUsed: model,
      keyUsed: usedKeyLabel,
      remaining: Math.max(0, quota.remaining - 1),
      limit: NOVEL_AI_DAILY_LIMIT,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      console.error("Gemini draft request timed out:", { model });
      return NextResponse.json(
        { message: "AI ใช้เวลาประมวลผลนานเกินไป กรุณาลองใหม่อีกครั้ง" },
        { status: 504 }
      );
    }

    console.error("Failed to generate novel draft:", error);
    return NextResponse.json(
      { message: "AI ช่วยร่างข้อมูลไม่สำเร็จ กรุณาลองใหม่" },
      { status: 502 }
    );
  }
}