import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ADMIN_PASS_COOKIE_NAME,
  verifyAdminPassToken,
} from "@/lib/adminToken";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/Admin" || pathname.startsWith("/Admin/")) {
    const token = request.cookies.get(ADMIN_PASS_COOKIE_NAME)?.value;
    const ok = await verifyAdminPassToken(
      token,
      process.env.ADMIN_ACCESS_CODE?.trim()
    );

    if (!ok) {
      const loginUrl = new URL("/Login", request.url);
      loginUrl.searchParams.set("admin_required", "1");
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/Admin", "/Admin/:path*"],
};
