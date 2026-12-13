import { supabase } from "@/lib/supabase";

export type ChapterStatusType = "reading" | "completed";

export interface ChapterReadStatusRow {
  chapter_id: string;
  status: ChapterStatusType;
  progress_percent: number;
  completed_at: string | null;
  updated_at: string;
}

export interface ReadingHistoryRow {
  user_id: string;
  novel_id: string;
  last_chapter_id: string | null;
  scroll_percent: number;
  marked_chapter_id: string | null;
  marked_line_index: number | null;
  updated_at: string;
}

export function clampPercent(value: number): number {
  if (Number.isNaN(value) || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Number(value.toFixed(2))));
}

export async function getNovelReadingState(userId: string, novelId: string) {
  const [{ data: history }, { data: statuses }] = await Promise.all([
    supabase
      .from("reading_history")
      .select(
        "user_id, novel_id, last_chapter_id, scroll_percent, marked_chapter_id, marked_line_index, updated_at"
      )
      .eq("user_id", userId)
      .eq("novel_id", novelId)
      .maybeSingle<ReadingHistoryRow>(),
    supabase
      .from("chapter_read_status")
      .select("chapter_id, status, progress_percent, completed_at, updated_at")
      .eq("user_id", userId)
      .eq("novel_id", novelId),
  ]);

  const statusMap = new Map<string, ChapterReadStatusRow>();
  for (const row of (statuses ?? []) as ChapterReadStatusRow[]) {
    statusMap.set(row.chapter_id, row);
  }

  return {
    history: history ?? null,
    statusMap,
  };
}

export async function saveReadingProgress(params: {
  userId: string;
  novelId: string;
  chapterId: string;
  scrollPercent: number;
  isCompleted: boolean;
}) {
  const safePercent = clampPercent(params.scrollPercent);
  const nowIso = new Date().toISOString();

  const { error: historyError } = await supabase
    .from("reading_history")
    .upsert(
      {
        user_id: params.userId,
        novel_id: params.novelId,
        last_chapter_id: params.chapterId,
        scroll_percent: safePercent,
        updated_at: nowIso,
      },
      { onConflict: "user_id,novel_id" }
    );

  if (historyError) {
    console.error("Failed to save reading_history:", historyError);
  }

  const { data: existing } = await supabase
    .from("chapter_read_status")
    .select("status, progress_percent, completed_at")
    .eq("user_id", params.userId)
    .eq("chapter_id", params.chapterId)
    .maybeSingle<{
      status: ChapterStatusType;
      progress_percent: number;
      completed_at: string | null;
    }>();

  const completed = existing?.status === "completed" || params.isCompleted;
  const nextStatus: ChapterStatusType = completed ? "completed" : "reading";

  const { error: statusError } = await supabase
    .from("chapter_read_status")
    .upsert(
      {
        user_id: params.userId,
        novel_id: params.novelId,
        chapter_id: params.chapterId,
        status: nextStatus,
        progress_percent: completed ? 100 : safePercent,
        completed_at: completed ? existing?.completed_at ?? nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,chapter_id" }
    );

  if (statusError) {
    console.error("Failed to save chapter_read_status:", statusError);
  }
}

export async function setMarkedLine(params: {
  userId: string;
  novelId: string;
  chapterId: string;
  lineIndex: number;
}) {
  const safeIndex = Math.max(0, Math.floor(params.lineIndex));
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from("reading_history").upsert(
    {
      user_id: params.userId,
      novel_id: params.novelId,
      marked_chapter_id: params.chapterId,
      marked_line_index: safeIndex,
      updated_at: nowIso,
    },
    { onConflict: "user_id,novel_id" }
  );

  if (error) {
    throw error;
  }
}

export async function clearMarkedLine(userId: string, novelId: string) {
  const { error } = await supabase
    .from("reading_history")
    .update({
      marked_chapter_id: null,
      marked_line_index: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("novel_id", novelId);

  if (error) {
    throw error;
  }
}