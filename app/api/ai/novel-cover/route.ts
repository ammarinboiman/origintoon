import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

function extractBearerToken(authorization: string | null): string {
  if (!authorization) return "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!apiKey || !supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { message: "ระบบยังตั้งค่าไม่ครบถ้วน" },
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
    return NextResponse.json({ message: "เซสชันหมดอายุ" }, { status: 401 });
  }

  let body: {
    title?: string;
    synopsis?: string;
    premise?: string;
    style?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  const synopsis = (body.synopsis ?? "").trim();
  const premise = (body.premise ?? "").trim();
  const style = (body.style ?? "anime web novel illustration").trim();

  if (!title && !synopsis && !premise) {
    return NextResponse.json(
      { message: "กรุณากรอกแนวคิด ชื่อเรื่อง หรือเรื่องย่อก่อนสร้างภาพปก" },
      { status: 400 }
    );
  }

  const storyContext = [
    title ? `Title: "${title}"` : "",
    synopsis ? `Synopsis: "${synopsis.slice(0, 600)}"` : "",
    !synopsis && premise ? `Concept: "${premise.slice(0, 500)}"` : "",
  ]
    .filter(Boolean)
    .join(". ");

  const imagePrompt = `Create a vertical 3:4 web novel book cover illustration.
Art style: ${style}, high quality digital painting, cinematic lighting, rich atmosphere, clean composition suitable for a novel cover.
Important: Do NOT include any text, letters, titles, or watermarks on the image.
Story context - ${storyContext}`;

  const imageModel =
    process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imageModel)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: imagePrompt }] }],
          generationConfig: {
            responseModalities: ["IMAGE"],
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("Gemini image generation failed:", {
        status: response.status,
        model: imageModel,
        errorBody: errText.slice(0, 600),
      });

      if (response.status === 400) {
        return NextResponse.json(
          {
            message:
              "คำขอสร้างภาพปกไม่ถูกต้อง (400) กรุณาตรวจ log ในเซิร์ฟเวอร์หรือลองเปลี่ยน GEMINI_IMAGE_MODEL",
          },
          { status: 400 }
        );
      }

      if (response.status === 403 || response.status === 404) {
        return NextResponse.json(
          {
            message:
              "โมเดลสร้างภาพปกไม่รองรับในโปรเจกต์/บัญชีนี้ หรือต้องตั้งค่า GEMINI_IMAGE_MODEL / Billing",
          },
          { status: response.status }
        );
      }

      return NextResponse.json(
        {
          message:
            "สร้างภาพปกไม่สำเร็จ (โมเดลอาจไม่รองรับในแพ็กเกจฟรีหรือโควตาเต็ม)",
        },
        { status: 502 }
      );
    }

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find(
      (p: { inlineData?: { data?: string; mimeType?: string } }) =>
        p.inlineData?.data
    );

    if (!imagePart?.inlineData?.data) {
      return NextResponse.json(
        { message: "AI ไม่ได้ส่งข้อมูลรูปภาพกลับมา กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      base64: imagePart.inlineData.data,
      mimeType: imagePart.inlineData.mimeType || "image/png",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json(
        { message: "AI ใช้เวลาสร้างภาพนานเกินไป กรุณาลองใหม่" },
        { status: 504 }
      );
    }
    console.error("Cover generation error:", error);
    return NextResponse.json(
      { message: "เกิดข้อผิดพลาดระหว่างสร้างภาพปก" },
      { status: 502 }
    );
  }
}