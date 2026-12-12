import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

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

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!apiKey) {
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

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  try {
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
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

    if (!geminiResponse.ok) {
      const errorBody = await geminiResponse.text().catch(() => "");
      console.error("Gemini draft request failed:", {
        status: geminiResponse.status,
        model,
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

    return NextResponse.json({
      title: title.slice(0, 120),
      synopsis: synopsis.slice(0, 4000),
      isNsfw,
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