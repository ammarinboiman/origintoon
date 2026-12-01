import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_PASS_COOKIE_NAME,
  ADMIN_PASS_MAX_AGE_SECONDS,
  createAdminPassToken,
  verifyAdminPassToken,
} from "@/lib/adminToken";
import type { NextRequest } from "next/server";

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest) {
  const verified = await verifyAdminPassToken(
    request.cookies.get(ADMIN_PASS_COOKIE_NAME)?.value,
    process.env.ADMIN_ACCESS_CODE?.trim()
  );

  return NextResponse.json(
    { verified },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const expectedCode = process.env.ADMIN_ACCESS_CODE?.trim();

    if (!expectedCode) {
      return NextResponse.json(
        { message: "ยังไม่ได้ตั้งค่า ADMIN_ACCESS_CODE บนเซิร์ฟเวอร์" },
        { status: 500 }
      );
    }

    if (!code || !safeEquals(code, expectedCode)) {
      return NextResponse.json(
        { message: "รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง" },
        { status: 401 }
      );
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      ADMIN_PASS_COOKIE_NAME,
      await createAdminPassToken(expectedCode),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: ADMIN_PASS_MAX_AGE_SECONDS,
      }
    );

    return response;
  } catch {
    return NextResponse.json(
      { message: "รูปแบบคำขอไม่ถูกต้อง" },
      { status: 400 }
    );
  }
}
