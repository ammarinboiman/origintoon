import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ADMIN_PASS_COOKIE_NAME,
  verifyAdminPassToken,
} from "@/lib/adminToken";

const AUTH_PATHS = ["/Login", "/Register", "/ResetPassword"];

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const lowerPath = pathname.toLowerCase();

  const token = request.cookies.get(ADMIN_PASS_COOKIE_NAME)?.value;
  const isAdmin = await verifyAdminPassToken(
    token,
    process.env.ADMIN_ACCESS_CODE?.trim()
  );

  // 1. ป้องกันหน้า /Admin หากยังไม่ได้ยืนยันตัวตนแอดมิน
  if (lowerPath === "/admin" || lowerPath.startsWith("/admin/")) {
    if (!isAdmin) {
      const loginUrl = new URL("/Login", request.url);
      loginUrl.searchParams.set("admin_required", "1");
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  // 2. ถ้าล็อกอินแอดมินอยู่แล้ว ห้ามเข้าหน้า /Login, /Register, /ResetPassword -> ดีดกลับ /Admin
  const isAuthPage = AUTH_PATHS.some(
    (route) =>
      lowerPath === route.toLowerCase() ||
      lowerPath.startsWith(`${route.toLowerCase()}/`)
  );
  if (isAdmin && isAuthPage) {
    return NextResponse.redirect(new URL("/Admin", request.url));
  }

  // 3. ถ้าล็อกอินแอดมินอยู่ แล้วกดเข้า /Profile (ไม่มี ?userId=...) -> ดีดกลับ /Admin ทันที
  if (isAdmin && lowerPath === "/profile" && !searchParams.get("userId")) {
    return NextResponse.redirect(new URL("/Admin", request.url));
  }

  // 4. ถ้าล็อกอินแอดมินอยู่ แล้วเข้าหน้า /messages -> ดีดกลับ /Admin ทันที
  if (
    isAdmin &&
    (lowerPath === "/messages" || lowerPath.startsWith("/messages/"))
  ) {
    return NextResponse.redirect(new URL("/Admin", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/Admin",
    "/Admin/:path*",
    "/Login",
    "/Login/:path*",
    "/Register",
    "/Register/:path*",
    "/ResetPassword",
    "/ResetPassword/:path*",
    "/Profile",
    "/messages",
    "/messages/:path*",
  ],
};