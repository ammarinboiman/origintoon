"use client";

import React, { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CalendarDays,
  Eye,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  getNovelReadingState,
  type ChapterReadStatusRow,
  type ReadingHistoryRow,
} from "@/lib/readingProgress";
import { STATUS_LABEL, type NovelStatus } from "@/types/novel";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ExpandableSynopsis from "@/components/ExpandableSynopsis";
import FlaggedText from "@/components/FlaggedText";

interface NovelDetail {
  id: string;
  title: string;
  synopsis: string | null;
  cover_url: string | null;
  author: string | null;
  provider:
    | { name: string; owner_id: string }
    | { name: string; owner_id: string }[]
    | null;
  status: NovelStatus;
  is_nsfw: boolean;
}

interface ChapterItem {
  id: string;
  chapter_number: number;
  title: string | null;
  views: number;
  published_at: string;
}

const STATUS_STYLES: Record<NovelStatus, string> = {
  ongoing: "border-emerald-400/20 bg-emerald-400/10 text-emerald-200",
  completed: "border-blue-400/20 bg-blue-400/10 text-blue-200",
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildChapterHref(params: {
  novelId: string;
  chapterNumber: number;
  pos?: number | null;
  line?: number | null;
  isAdminPreview: boolean;
}) {
  const search = new URLSearchParams();
  if (params.isAdminPreview) {
    search.set("preview", "1");
  }
  if (
    typeof params.line === "number" &&
    Number.isInteger(params.line) &&
    params.line >= 0
  ) {
    search.set("line", String(params.line));
  } else if (
    typeof params.pos === "number" &&
    Number.isFinite(params.pos) &&
    params.pos > 0
  ) {
    search.set("pos", String(params.pos));
  }
  const qs = search.toString();
  return `/Novels/${params.novelId}/Chapters/${params.chapterNumber}${qs ? `?${qs}` : ""}`;
}

function NovelDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const novelId = params.id;
  const isAdminPreview = searchParams.get("preview") === "1";

  const [novel, setNovel] = useState<NovelDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [resumeChapterId, setResumeChapterId] = useState<string | null>(null);
  const [resumeChapterNumber, setResumeChapterNumber] = useState<number | null>(
    null
  );
  const [resumeScrollPercent, setResumeScrollPercent] = useState<number | null>(
    null
  );
  const [markedChapterId, setMarkedChapterId] = useState<string | null>(null);
  const [markedLineIndex, setMarkedLineIndex] = useState<number | null>(null);
  const [statusByChapterId, setStatusByChapterId] = useState<
    Record<string, ChapterReadStatusRow>
  >({});
  const [userId, setUserId] = useState<string | null>(null);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [bookmarkError, setBookmarkError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [chapterError, setChapterError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      setLoadError("");
      setChapterError("");
      setResumeChapterId(null);
      setResumeChapterNumber(null);
      setResumeScrollPercent(null);
      setMarkedChapterId(null);
      setMarkedLineIndex(null);
      setStatusByChapterId({});
      setUserId(null);
      setIsBookmarked(false);
      setBookmarkError("");

      if (isAdminPreview) {
        const response = await fetch(
          `/api/admin/novel-preview?novelId=${encodeURIComponent(novelId)}`,
          { cache: "no-store" }
        );
        const result: {
          novel?: NovelDetail;
          chapters?: ChapterItem[];
          message?: string;
        } = await response.json();

        if (!response.ok || !result.novel) {
          const message = result.message || "เปิดหน้าพรีวิวไม่สำเร็จ";
          console.error("Failed to load admin novel preview:", message);
          if (!cancelled) {
            setLoadError(message);
            setNovel(null);
            setLoading(false);
          }
          return;
        }
        if (cancelled) return;

        setNovel(result.novel);
        setChapters(result.chapters ?? []);
        setLoading(false);
        return;
      }

      const { data: novelData, error: novelError } = await supabase
        .from("novels")
        .select(
          "id, title, synopsis, cover_url, author, provider:providers(name, owner_id), status, is_nsfw"
        )
        .eq("id", novelId)
        .single();

      if (cancelled) return;
      if (novelError) {
        console.error("Failed to load novel:", novelError);
        setLoadError("โหลดข้อมูลนิยายไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
        setNovel(null);
        setLoading(false);
        return;
      }
      setNovel(novelData);

      const { data: chapterData, error: chaptersQueryError } = await supabase
        .from("chapters")
        .select("id, chapter_number, title, views, published_at")
        .eq("novel_id", novelId)
        .eq("approval_status", "approved")
        .order("chapter_number", { ascending: true });

      if (cancelled) return;
      const availableChapters = chapterData ?? [];
      if (chaptersQueryError) {
        console.error("Failed to load chapters:", chaptersQueryError);
        setChapterError("โหลดรายการตอนไม่สำเร็จ");
      } else {
        setChapters(availableChapters);
      }

      const {
        data: { session },
        error: userError,
      } = await supabase.auth.getSession();

      if (cancelled) return;
      if (userError) {
        console.error("Failed to load current user:", userError);
      } else if (session?.user) {
        setUserId(session.user.id);
        const [bookmarkResult, readingState] = await Promise.all([
          supabase
            .from("bookmarks")
            .select("novel_id")
            .eq("user_id", session.user.id)
            .eq("novel_id", novelId)
            .maybeSingle(),
          getNovelReadingState(session.user.id, novelId),
        ]);

        if (cancelled) return;
        if (bookmarkResult.error) {
          console.error("Failed to load bookmark status:", bookmarkResult.error);
          setBookmarkError("โหลดสถานะการบันทึกนิยายไม่สำเร็จ");
        } else {
          setIsBookmarked(Boolean(bookmarkResult.data));
        }

        const history: ReadingHistoryRow | null = readingState.history;
        if (history?.last_chapter_id) {
          const resumeChapter = availableChapters.find(
            (chapter) => chapter.id === history.last_chapter_id
          );
          if (resumeChapter) {
            setResumeChapterId(resumeChapter.id);
            setResumeChapterNumber(resumeChapter.chapter_number);
            setResumeScrollPercent(
              typeof history.scroll_percent === "number"
                ? Number(history.scroll_percent)
                : null
            );
          }
        }

        if (history?.marked_chapter_id) {
          const markedChapter = availableChapters.find(
            (chapter) => chapter.id === history.marked_chapter_id
          );
          if (markedChapter) {
            setMarkedChapterId(markedChapter.id);
            setMarkedLineIndex(
              typeof history.marked_line_index === "number"
                ? history.marked_line_index
                : null
            );
          }
        }

        const nextMap: Record<string, ChapterReadStatusRow> = {};
        readingState.statusMap.forEach((value, key) => {
          nextMap[key] = value;
        });
        setStatusByChapterId(nextMap);
      }

      setLoading(false);
    };

    if (novelId) void fetchData();
    return () => {
      cancelled = true;
    };
  }, [isAdminPreview, novelId]);

  const handleBookmarkToggle = async () => {
    if (!userId || bookmarkBusy) return;

    setBookmarkBusy(true);
    setBookmarkError("");
    try {
      if (isBookmarked) {
        const { error } = await supabase
          .from("bookmarks")
          .delete()
          .eq("user_id", userId)
          .eq("novel_id", novelId);
        if (error) throw error;
        setIsBookmarked(false);
      } else {
        const { error } = await supabase.from("bookmarks").insert({
          user_id: userId,
          novel_id: novelId,
        });
        if (error) throw error;
        setIsBookmarked(true);
      }
    } catch (error) {
      console.error("Failed to update saved novel:", error);
      setBookmarkError("บันทึกการเปลี่ยนแปลงไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      setBookmarkBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
        <div className="h-72 animate-pulse rounded-3xl border border-white/5 bg-white/[0.03]" />
        <div className="h-64 animate-pulse rounded-3xl border border-white/5 bg-white/[0.03]" />
      </main>
    );
  }

  if (!novel) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-10">
          <BookOpen className="mx-auto mb-4 h-10 w-10 text-orange-400" />
          <h1 className="text-xl font-bold text-white">
            {loadError ? "เกิดข้อผิดพลาด" : "ไม่พบเรื่องนิยายนี้"}
          </h1>
          {loadError && <p className="mt-2 text-sm text-gray-400">{loadError}</p>}
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-400"
          >
            กลับหน้าหลัก <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
    );
  }

  const firstChapter = chapters[0];
  const latestChapter = chapters[chapters.length - 1];
  const provider = Array.isArray(novel.provider)
    ? novel.provider[0]
    : novel.provider;

  return (
    <main className="mx-auto max-w-5xl space-y-7 px-4 py-7 sm:px-6 sm:py-10">
      <section className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#292f38] via-[#242930] to-[#20242a] shadow-2xl shadow-black/20">
        {novel.cover_url && (
          <Image
            src={novel.cover_url}
            alt=""
            fill
            unoptimized
            loading="eager"
            sizes="(max-width: 1024px) 100vw, 1024px"
            aria-hidden="true"
            className="scale-110 object-cover opacity-25 blur-2xl"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#111419]/95 via-[#111419]/80 to-[#111419]/55" />
        <div className="pointer-events-none absolute -right-24 -top-32 -z-10 h-80 w-80 rounded-full bg-orange-500/10 blur-3xl" />
        <div className="relative z-10 flex flex-col gap-7 p-5 sm:p-8 md:flex-row md:items-center md:gap-9 lg:p-10">
          <div className="relative mx-auto aspect-[3/4] w-36 shrink-0 overflow-hidden rounded-2xl bg-[#171a1f] shadow-xl shadow-black/40 ring-1 ring-white/10 sm:w-48 md:mx-0">
            {novel.cover_url ? (
              <Image
                src={novel.cover_url}
                alt={`ปกเรื่อง ${novel.title}`}
                fill
                unoptimized
                sizes="(max-width: 640px) 144px, 192px"
                className="object-cover"
                loading="eager"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-gray-500">
                <BookOpen className="h-10 w-10" />
                <span className="px-4 text-center text-xs">ไม่มีรูปปก</span>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="min-w-0 text-xl font-extrabold leading-tight text-white sm:text-2xl lg:text-3xl">
                {isAdminPreview ? <FlaggedText text={novel.title} /> : novel.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${STATUS_STYLES[novel.status]}`}
                >
                  {STATUS_LABEL[novel.status]}
                </span>
                {novel.is_nsfw && (
                  <span className="rounded-full border border-rose-400/20 bg-rose-400/10 px-3 py-1 text-xs font-semibold text-rose-200">
                    18+
                  </span>
                )}
              </div>
            </div>
            {(novel.author || provider?.name) && (
              <div className="mt-2 space-y-1 text-sm text-gray-400">
                {novel.author && (
                  <p>
                    ผู้แต่ง <span className="text-gray-200">{novel.author}</span>
                  </p>
                )}
                {provider?.name && (
                  <p>
                    นามปากกา{" "}
                    {provider.owner_id ? (
                      <Link
                        href={`/Profile?userId=${encodeURIComponent(provider.owner_id)}`}
                        className="text-gray-200 underline decoration-transparent transition hover:text-orange-300 hover:decoration-current"
                      >
                        {provider.name}
                      </Link>
                    ) : (
                      <span className="text-gray-200">{provider.name}</span>
                    )}
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3 text-sm text-gray-300">
              <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3 py-2">
                <BookOpen className="h-4 w-4 text-orange-300" />
                {chapters.length} ตอน
              </span>
              {!isAdminPreview &&
                (userId ? (
                  <button
                    type="button"
                    onClick={() => void handleBookmarkToggle()}
                    disabled={bookmarkBusy}
                    aria-pressed={isBookmarked}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3 py-2 text-sm text-gray-200 transition hover:border-orange-400/50 hover:text-orange-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isBookmarked ? (
                      <BookmarkCheck className="h-4 w-4 text-orange-300" />
                    ) : (
                      <Bookmark className="h-4 w-4 text-orange-300" />
                    )}
                    {bookmarkBusy
                      ? "กำลังบันทึก..."
                      : isBookmarked
                        ? "บันทึกแล้ว"
                        : "บันทึกเรื่อง"}
                  </button>
                ) : (
                  <Link
                    href="/Login"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3 py-2 text-sm text-gray-200 transition hover:border-orange-400/50 hover:text-orange-200"
                  >
                    <Bookmark className="h-4 w-4 text-orange-300" />
                    เข้าสู่ระบบเพื่อบันทึก
                  </Link>
                ))}
            </div>
            {bookmarkError && (
              <p role="alert" className="mt-2 text-sm text-rose-300">
                {bookmarkError}
              </p>
            )}
            <div className="mt-6 border-t border-white/10 pt-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-200">
                <Sparkles className="h-4 w-4 text-orange-300" />
                เรื่องย่อ
              </h2>
              <ExpandableSynopsis
                text={novel.synopsis?.trim() || "ยังไม่มีเรื่องย่อ"}
                highlightFlagged={isAdminPreview}
                className="text-sm leading-7 text-gray-300"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#242930] shadow-xl shadow-black/10">
        <div className="flex flex-col gap-4 border-b border-white/10 px-5 py-5 sm:px-7 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">
                Chapters
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">รายการตอน</h2>
            </div>
            <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-gray-300">
              {chapters.length} ตอน
            </span>
          </div>
          {firstChapter && (
            <div className="flex flex-wrap gap-2 md:justify-end">
              {resumeChapterNumber !== null && (
                <Link
                  href={buildChapterHref({
                    novelId: novel.id,
                    chapterNumber: resumeChapterNumber,
                    pos: resumeScrollPercent,
                    line:
                      markedChapterId === resumeChapterId
                        ? markedLineIndex
                        : null,
                    isAdminPreview,
                  })}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-950/30 transition hover:bg-orange-300"
                >
                  อ่านต่อ (ตอนที่ {resumeChapterNumber})
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}

              <Link
                href={buildChapterHref({
                  novelId: novel.id,
                  chapterNumber: firstChapter.chapter_number,
                  isAdminPreview,
                })}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                  resumeChapterNumber === null
                    ? "bg-orange-500 text-white shadow-lg shadow-orange-950/30 hover:bg-orange-400"
                    : "border border-white/15 bg-white/5 text-gray-100 hover:border-orange-400/50 hover:bg-white/10"
                }`}
              >
                อ่านตอนแรก <ArrowRight className="h-4 w-4" />
              </Link>

              {latestChapter &&
                latestChapter.id !== firstChapter.id &&
                latestChapter.chapter_number !== resumeChapterNumber && (
                  <Link
                    href={buildChapterHref({
                      novelId: novel.id,
                      chapterNumber: latestChapter.chapter_number,
                      isAdminPreview,
                    })}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-gray-100 transition hover:border-orange-400/50 hover:bg-white/10"
                  >
                    อ่านตอนล่าสุด
                  </Link>
                )}
            </div>
          )}
        </div>

        {chapterError ? (
          <p className="px-5 py-8 text-center text-sm text-rose-300 sm:px-7">
            {chapterError}
          </p>
        ) : chapters.length === 0 ? (
          <div className="px-5 py-12 text-center sm:px-7">
            <BookOpen className="mx-auto mb-3 h-8 w-8 text-gray-500" />
            <p className="font-medium text-gray-300">ยังไม่มีตอนที่เผยแพร่</p>
            <p className="mt-1 text-sm text-gray-500">กลับมาใหม่ภายหลังนะ</p>
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.07]">
            {chapters.map((chapter) => {
              const readInfo = !isAdminPreview
                ? statusByChapterId[chapter.id]
                : undefined;
              const isCompleted = readInfo?.status === "completed";

              return (
                <li key={chapter.id}>
                  <Link
                    href={buildChapterHref({
                      novelId: novel.id,
                      chapterNumber: chapter.chapter_number,
                      isAdminPreview,
                    })}
                    className="group flex items-center gap-4 px-5 py-4 transition hover:bg-white/[0.04] sm:px-7"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/10 text-sm font-bold text-orange-300 ring-1 ring-orange-400/15">
                      {chapter.chapter_number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span
                          className={`truncate font-semibold transition ${
                            isCompleted
                              ? "text-gray-400 group-hover:text-gray-300"
                              : "text-gray-100 group-hover:text-orange-200"
                          }`}
                        >
                          ตอนที่ {chapter.chapter_number}
                          {chapter.title ? ` - ${chapter.title}` : ""}
                        </span>
                        {isCompleted && (
                          <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                            อ่านจบแล้ว
                          </span>
                        )}
                        {readInfo?.status === "reading" && (
                          <span className="shrink-0 rounded-full border border-orange-400/30 bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-300">
                            กำลังอ่าน
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {formatDate(chapter.published_at)}
                      </span>
                    </span>
                    <span className="hidden items-center gap-1.5 text-xs text-gray-500 sm:flex">
                      <Eye className="h-3.5 w-3.5" />
                      {chapter.views.toLocaleString("th-TH")}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-gray-500 transition group-hover:translate-x-1 group-hover:text-orange-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function NovelDetailPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#1e2227] text-[#ededed]">
      <Navbar />
      <div className="flex-1">
        <Suspense
          fallback={
            <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
              <div className="h-72 animate-pulse rounded-3xl border border-white/5 bg-white/[0.03]" />
            </main>
          }
        >
          <NovelDetailContent />
        </Suspense>
      </div>
      <Footer />
    </div>
  );
}