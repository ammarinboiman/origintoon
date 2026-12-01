"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Eye,
  MessageCircle,
  Send,
  Sparkles,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { STATUS_LABEL, type NovelStatus } from "@/types/novel";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

interface NovelDetail {
  id: string;
  title: string;
  alternative_titles: string[] | null;
  synopsis: string | null;
  cover_url: string | null;
  author: string | null;
  status: NovelStatus;
  approval_status: string;
  is_nsfw: boolean;
  views_total: number;
}

interface ChapterItem {
  id: string;
  chapter_number: number;
  title: string | null;
  views: number;
  published_at: string;
}

interface CommentItem {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
}

const STATUS_STYLES: Record<NovelStatus, string> = {
  ongoing: "border-sky-400/20 bg-sky-400/10 text-sky-200",
  completed: "border-emerald-400/20 bg-emerald-400/10 text-emerald-200",
  dropped: "border-gray-400/20 bg-gray-400/10 text-gray-300",
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatViewCounterError(error: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}) {
  console.error(
    `Record novel view failed: code=${error.code ?? "UNKNOWN"}; ` +
      `message=${error.message ?? "No error message returned"}; ` +
      `details=${error.details ?? "none"}; hint=${error.hint ?? "none"}`
  );

  if (error.code === "PGRST202" || error.code === "42883") {
    return "ไม่พบฟังก์ชันนับยอดวิวในฐานข้อมูล โปรดรัน SQL migration กับโปรเจกต์ Supabase นี้";
  }
  if (error.code === "42501") {
    return "ไม่มีสิทธิ์เรียกฟังก์ชันนับยอดวิว โปรดตรวจสอบสิทธิ์ EXECUTE ใน SQL migration";
  }

  return `บันทึกยอดเข้าชมไม่สำเร็จ: ${error.message ?? "กรุณาตรวจสอบ RPC ในฐานข้อมูล"}`;
}

function NovelDetailContent() {
  const params = useParams<{ id: string }>();
  const novelId = params.id;

  const [novel, setNovel] = useState<NovelDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [newComment, setNewComment] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [chapterError, setChapterError] = useState("");
  const [commentsError, setCommentsError] = useState("");
  const [viewError, setViewError] = useState("");
  const [commentError, setCommentError] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const countedNovelId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      setLoadError("");
      setChapterError("");
      setCommentsError("");
      setViewError("");

      const {
        data: { session },
        error: authError,
      } = await supabase.auth.getSession();

      if (authError) {
        console.error("Failed to load current user:", authError);
      }

      if (cancelled) return;
      setUserId(session?.user.id ?? null);

      const { data: novelData, error: novelError } = await supabase
        .from("novels")
        .select("*")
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

      if (
        novelData.approval_status === "approved" &&
        countedNovelId.current !== novelId
      ) {
        countedNovelId.current = novelId;
        const recordNovelView = async () => {
          try {
            const { data: updatedViews, error: viewCountError } =
              await supabase.rpc("record_novel_view", {
                p_novel_id: novelId,
              });

            if (cancelled) return;
            if (viewCountError) {
              setViewError(formatViewCounterError(viewCountError));
              return;
            }
            if (
              typeof updatedViews !== "number" ||
              !Number.isFinite(updatedViews)
            ) {
              console.error("Novel view counter returned an invalid value");
              setViewError("ไม่สามารถบันทึกยอดเข้าชมได้");
              return;
            }

            setNovel((current) =>
              current?.id === novelId
                ? { ...current, views_total: updatedViews }
                : current
            );
          } catch (error) {
            console.error("Failed to record novel view:", error);
            if (!cancelled) setViewError("ไม่สามารถบันทึกยอดเข้าชมได้");
          }
        };
        void recordNovelView();
      }

      const { data: chapterData, error: chaptersQueryError } = await supabase
        .from("chapters")
        .select("id, chapter_number, title, views, published_at")
        .eq("novel_id", novelId)
        .order("chapter_number", { ascending: true });

      if (cancelled) return;
      if (chaptersQueryError) {
        console.error("Failed to load chapters:", chaptersQueryError);
        setChapterError("โหลดรายการตอนไม่สำเร็จ");
      } else {
        setChapters(chapterData ?? []);
      }

      const { data: commentData, error: commentsQueryError } = await supabase
        .from("comments")
        .select("id, content, created_at, user_id")
        .eq("novel_id", novelId)
        .is("chapter_id", null)
        .order("created_at", { ascending: false });

      if (cancelled) return;
      if (commentsQueryError) {
        console.error("Failed to load comments:", commentsQueryError);
        setCommentsError("โหลดความคิดเห็นไม่สำเร็จ");
      } else {
        setComments(commentData ?? []);
      }

      setLoading(false);
    };

    if (novelId) void fetchData();
    return () => {
      cancelled = true;
    };
  }, [novelId]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !novelId || !newComment.trim() || isSubmittingComment) return;

    setIsSubmittingComment(true);
    setCommentError("");

    const { data, error } = await supabase
      .from("comments")
      .insert({
        user_id: userId,
        novel_id: novelId,
        chapter_id: null,
        content: newComment.trim(),
      })
      .select("id, content, created_at, user_id")
      .single();

    if (error) {
      console.error("Failed to add comment:", error);
      setCommentError("ส่งความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } else if (data) {
      setComments((prev) => [data, ...prev]);
      setNewComment("");
    }

    setIsSubmittingComment(false);
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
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

  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-7 sm:px-6 sm:py-10">
      <section className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#292f38] via-[#242930] to-[#20242a] shadow-2xl shadow-black/20">
        <div className="pointer-events-none absolute -right-24 -top-32 -z-10 h-80 w-80 rounded-full bg-orange-500/10 blur-3xl" />
        <div className="flex flex-col gap-7 p-5 sm:p-8 md:flex-row md:gap-9 lg:p-10">
          <div className="relative mx-auto aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-2xl bg-[#171a1f] shadow-xl shadow-black/40 ring-1 ring-white/10 sm:w-48 md:mx-0 md:w-56">
            {novel.cover_url ? (
              <Image
                src={novel.cover_url}
                alt={`ปกเรื่อง ${novel.title}`}
                fill
                sizes="(max-width: 640px) 160px, (max-width: 768px) 192px, 224px"
                className="object-cover"
                priority
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-gray-500">
                <BookOpen className="h-10 w-10" />
                <span className="px-4 text-center text-xs">ไม่มีรูปปก</span>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col justify-center">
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
              {novel.alternative_titles?.length ? (
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-gray-300">
                  มีชื่อเรื่องอื่น
                </span>
              ) : null}
            </div>

            <h1 className="mt-4 text-2xl font-extrabold leading-tight text-white sm:text-3xl lg:text-4xl">
              {novel.title}
            </h1>
            {novel.author && (
              <p className="mt-2 text-sm text-gray-400">
                ผู้แต่ง <span className="text-gray-200">{novel.author}</span>
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-3 text-sm text-gray-300">
              <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3 py-2">
                <Eye className="h-4 w-4 text-orange-300" />
                {novel.views_total.toLocaleString("th-TH")} วิว
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3 py-2">
                <BookOpen className="h-4 w-4 text-orange-300" />
                {chapters.length} ตอน
              </span>
            </div>
            {viewError && (
              <p role="alert" className="mt-2 text-xs text-rose-300">
                {viewError}
              </p>
            )}

            <div className="mt-6 border-t border-white/10 pt-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-200">
                <Sparkles className="h-4 w-4 text-orange-300" />
                เรื่องย่อ
              </h2>
              <p className="whitespace-pre-line text-sm leading-7 text-gray-300">
                {novel.synopsis?.trim() || "ยังไม่มีเรื่องย่อ"}
              </p>
            </div>

            {firstChapter && (
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href={`/Novels/${novel.id}/Chapters/${firstChapter.chapter_number}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-950/30 transition hover:bg-orange-400"
                >
                  อ่านตอนแรก <ArrowRight className="h-4 w-4" />
                </Link>
                {latestChapter && latestChapter.id !== firstChapter.id && (
                  <Link
                    href={`/Novels/${novel.id}/Chapters/${latestChapter.chapter_number}`}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-gray-100 transition hover:border-orange-400/50 hover:bg-white/10"
                  >
                    อ่านตอนล่าสุด
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#242930] shadow-xl shadow-black/10">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-5 sm:px-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">
              Chapters
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">รายการตอน</h2>
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-gray-300">
            {chapters.length} ตอน
          </span>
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
            {chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  href={`/Novels/${novel.id}/Chapters/${chapter.chapter_number}`}
                  className="group flex items-center gap-4 px-5 py-4 transition hover:bg-white/[0.04] sm:px-7"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/10 text-sm font-bold text-orange-300 ring-1 ring-orange-400/15">
                    {chapter.chapter_number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-gray-100 transition group-hover:text-orange-200">
                      ตอนที่ {chapter.chapter_number}
                      {chapter.title ? ` - ${chapter.title}` : ""}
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
            ))}
          </ul>
        )}
      </section>

      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#242930] shadow-xl shadow-black/10">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5 sm:px-7">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10 text-orange-300">
            <MessageCircle className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-white">ความคิดเห็น</h2>
            <p className="text-xs text-gray-500">พูดคุยเกี่ยวกับเรื่องนี้</p>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-7">
          {userId ? (
            <form onSubmit={handleAddComment} className="space-y-3">
              <textarea
                rows={3}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="เขียนความคิดเห็นของคุณ..."
                className="w-full resize-y rounded-2xl border border-white/10 bg-[#1d2126] p-4 text-sm text-white outline-none transition placeholder:text-gray-500 focus:border-orange-400/60 focus:ring-2 focus:ring-orange-400/10"
              />
              {commentError && (
                <p role="alert" className="text-sm text-rose-300">
                  {commentError}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!newComment.trim() || isSubmittingComment}
                  className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {isSubmittingComment ? "กำลังส่ง..." : "ส่งความคิดเห็น"}
                </button>
              </div>
            </form>
          ) : (
            <p className="rounded-2xl border border-white/10 bg-black/10 p-4 text-sm text-gray-400">
              <Link
                href="/Login"
                className="font-semibold text-orange-300 hover:text-orange-200"
              >
                เข้าสู่ระบบ
              </Link>{" "}
              เพื่อแสดงความคิดเห็น
            </p>
          )}

          {commentsError ? (
            <p role="alert" className="text-sm text-rose-300">
              {commentsError}
            </p>
          ) : comments.length > 0 ? (
            <div className="space-y-3">
              {comments.map((comment) => (
                <article
                  key={comment.id}
                  className="rounded-2xl border border-white/[0.07] bg-black/10 p-4"
                >
                  <p className="whitespace-pre-wrap text-sm leading-6 text-gray-200">
                    {comment.content}
                  </p>
                  <time
                    dateTime={comment.created_at}
                    className="mt-3 block text-xs text-gray-500"
                  >
                    {formatDate(comment.created_at)}
                  </time>
                </article>
              ))}
            </div>
          ) : (
            <p className="py-2 text-center text-sm text-gray-500">
              ยังไม่มีความคิดเห็น เป็นคนแรกที่เริ่มพูดคุยได้เลย
            </p>
          )}
        </div>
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
            <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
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
