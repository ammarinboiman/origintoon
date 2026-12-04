import { NextResponse, type NextRequest } from "next/server";
import { authorizeAdminRequest } from "@/lib/adminServer";

export async function GET(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const [ticketsResult, chaptersResult] = await Promise.all([
    authorization.client
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    authorization.client
      .from("chapters")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "pending"),
  ]);

  const error = ticketsResult.error ?? chaptersResult.error;
  if (error) {
    console.error("Failed to count admin requests:", error);
    return NextResponse.json(
      { message: "โหลดจำนวนคำขอไม่สำเร็จ" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      pendingRequestsCount:
        (ticketsResult.count ?? 0) + (chaptersResult.count ?? 0),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
