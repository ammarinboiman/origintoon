import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/Admin" || pathname.startsWith("/Admin/")) {
    const passVerified = request.cookies.get("admin_pass_verified")?.value;

    if (passVerified !== "true") {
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