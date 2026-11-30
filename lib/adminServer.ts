import "server-only";

import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_PASS_COOKIE_NAME,
  verifyAdminPassToken,
} from "@/lib/adminToken";

export async function authorizeAdminRequest(request: NextRequest) {
  const adminCode = process.env.ADMIN_ACCESS_CODE?.trim();
  if (!adminCode) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { message: "ยังไม่ได้ตั้งค่า ADMIN_ACCESS_CODE บนเซิร์ฟเวอร์" },
        { status: 503 }
      ),
    };
  }

  const token = request.cookies.get(ADMIN_PASS_COOKIE_NAME)?.value;
  if (!(await verifyAdminPassToken(token, adminCode))) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { message: "กรุณายืนยันรหัสผ่านผู้ดูแลระบบอีกครั้ง" },
        { status: 401 }
      ),
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          message:
            "ระบบหลังบ้านยังไม่ได้ตั้งค่า Supabase URL และ service-role key ฝั่งเซิร์ฟเวอร์",
        },
        { status: 503 }
      ),
    };
  }

  return {
    ok: true as const,
    client: createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    }),
  };
}
