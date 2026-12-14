import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_PASS_COOKIE_NAME,
  ADMIN_PASS_MAX_AGE_SECONDS,
  createAdminPassToken,
  verifyAdminPassToken,
} from "@/lib/adminToken";
import type { NextRequest } from "next/server";

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 10 * 60 * 1000; // ล็อก 10 นาที

interface AttemptRecord {
  count: number;
  lockedUntil: number | null;
}

// เก็บประวัติการเดารหัสตาม IP (ใช้ globalThis เพื่อไม่ให้หายตอน Hot Reload ใน Dev)
const globalForRateLimit = globalThis as typeof globalThis & {
  __adminLoginAttempts?: Map<string, AttemptRecord>;
};
const attemptStore =
  globalForRateLimit.__adminLoginAttempts ??
  (globalForRateLimit.__adminLoginAttempts = new Map<string, AttemptRecord>());

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "unknown-ip";
}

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
    const ip = getClientIp(request);
    const now = Date.now();
    const record = attemptStore.get(ip);

    // 1. ตรวจสอบว่า IP นี้กำลังถูกล็อกอยู่หรือไม่
    if (record?.lockedUntil) {
      if (now < record.lockedUntil) {
        const remainingMinutes = Math.ceil((record.lockedUntil - now) / 60000);
        return NextResponse.json(
          {
            message: `ใส่รหัสผ่านผิดเกินกำหนด กรุณารออีก ${remainingMinutes} นาทีแล้วลองใหม่`,
            locked: true,
          },
          { status: 429 }
        );
      } else {
        // หมดเวลาล็อกแล้ว รีเซ็ตตัวนับ
        attemptStore.delete(ip);
      }
    }

    const body = await request.json();
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const expectedCode = process.env.ADMIN_ACCESS_CODE?.trim();

    if (!expectedCode) {
      return NextResponse.json(
        { message: "ยังไม่ได้ตั้งค่า ADMIN_ACCESS_CODE บนเซิร์ฟเวอร์" },
        { status: 500 }
      );
    }

    // 2. หากรหัสผิด -> นับจำนวนครั้งและล็อกเมื่อครบ MAX_ATTEMPTS
    if (!code || !safeEquals(code, expectedCode)) {
      const currentCount = (attemptStore.get(ip)?.count ?? 0) + 1;
      const remaining = MAX_ATTEMPTS - currentCount;

      if (remaining <= 0) {
        attemptStore.set(ip, {
          count: currentCount,
          lockedUntil: now + LOCK_DURATION_MS,
        });
        return NextResponse.json(
          {
            message: "ใส่รหัสผ่านผิดครบ 5 ครั้ง ระบบถูกล็อกชั่วคราว 10 นาที",
            locked: true,
          },
          { status: 429 }
        );
      }

      attemptStore.set(ip, {
        count: currentCount,
        lockedUntil: null,
      });

      return NextResponse.json(
        {
          message: `รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง (เหลือโอกาสอีก ${remaining} ครั้ง)`,
          remainingAttempts: remaining,
        },
        { status: 401 }
      );
    }

    // 3. ใส่รหัสถูกต้อง -> ล้างประวัติการใส่ผิดออกทันที
    attemptStore.delete(ip);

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