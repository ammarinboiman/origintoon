import { NextResponse, type NextRequest } from "next/server";
import { authorizeAdminRequest } from "@/lib/adminServer";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET(request: NextRequest) {
  const authorization = await authorizeAdminRequest(request);
  if (!authorization.ok) return authorization.response;

  const novelId = request.nextUrl.searchParams.get("novelId")?.trim();
  const chapterNumberParam =
    request.nextUrl.searchParams.get("chapterNumber");
  if (!novelId || novelId.length > 200) {
    return errorResponse("ไม่ได้ระบุเรื่องนิยายที่ต้องการดู", 400);
  }

  let chapterNumber: number | null = null;
  if (chapterNumberParam !== null) {
    chapterNumber = Number(chapterNumberParam);
    if (!Number.isSafeInteger(chapterNumber) || chapterNumber < 1) {
      return errorResponse("หมายเลขตอนไม่ถูกต้อง", 400);
    }
  }

  const client = authorization.client;
  const novelQuery = client
    .from("novels")
    .select(
      "id, title, synopsis, cover_url, author, provider:providers(name, owner_id), status, approval_status, is_nsfw"
    )
    .eq("id", novelId)
    .maybeSingle();

  if (chapterNumber === null) {
    const [novelResult, chaptersResult] = await Promise.all([
      novelQuery,
      client
        .from("chapters")
        .select("id, chapter_number, title, views, published_at")
        .eq("novel_id", novelId)
        .order("chapter_number", { ascending: true }),
    ]);

    if (novelResult.error) return errorResponse(novelResult.error.message, 500);
    if (chaptersResult.error) {
      return errorResponse(chaptersResult.error.message, 500);
    }
    if (!novelResult.data) {
      return errorResponse("ไม่พบนิยายที่ต้องการดู", 404);
    }

    return NextResponse.json(
      { novel: novelResult.data, chapters: chaptersResult.data ?? [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const [novelResult, chapterResult, previousResult, nextResult] =
    await Promise.all([
      novelQuery,
      client
        .from("chapters")
        .select("id, novel_id, chapter_number, title, content, views")
        .eq("novel_id", novelId)
        .eq("chapter_number", chapterNumber)
        .maybeSingle(),
      client
        .from("chapters")
        .select("chapter_number")
        .eq("novel_id", novelId)
        .lt("chapter_number", chapterNumber)
        .order("chapter_number", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("chapters")
        .select("chapter_number")
        .eq("novel_id", novelId)
        .gt("chapter_number", chapterNumber)
        .order("chapter_number", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

  const queryError =
    novelResult.error ??
    chapterResult.error ??
    previousResult.error ??
    nextResult.error;
  if (queryError) return errorResponse(queryError.message, 500);
  if (!novelResult.data || !chapterResult.data) {
    return errorResponse("ไม่พบตอนที่ต้องการดู", 404);
  }

  return NextResponse.json(
    {
      novel: novelResult.data,
      chapter: chapterResult.data,
      previousChapterNumber: previousResult.data?.chapter_number ?? null,
      nextChapterNumber: nextResult.data?.chapter_number ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
