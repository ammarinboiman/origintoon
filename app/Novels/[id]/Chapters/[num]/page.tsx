"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  MessageCircle,
  Reply,
  Send,
  UserRound,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  clampPercent,
  clearMarkedLine,
  saveReadingProgress,
  setMarkedLine,
  type ChapterStatusType,
} from "@/lib/readingProgress";
import ExpandableSynopsis from "@/components/ExpandableSynopsis";
import FlaggedText from "@/components/FlaggedText";
import Navbar from "@/components/Navbar";

interface ChapterData {
  id: string;
  novel_id: string;
  chapter_number: number;
  title: string | null;
  content: string;
  views: number;
}

interface ViewCounterResult {
  chapter_views: number;
  novel_views: number;
}

interface NovelHeaderData {
  id: string;
  title: string;
  cover_url: string | null;
  author: string | null;
  provider:
    | { name: string; owner_id: string }
    | { name: string; owner_id: string }[]
    | null;
  synopsis: string | null;
  status: string;
  approval_status: string;
  is_nsfw: boolean;
}

interface CommentItem {
  id: string;
  content: string;
  created_at: string;
  user_id: string;
  parent_comment_id: string | null;
  profiles:
    | { display_name: string | null; avatar_url: string | null }
    | { display_name: string | null; avatar_url: string | null }[]
    | null;
}

function getCommentProfile(comment: CommentItem) {
  return Array.isArray(comment.profiles)
    ? comment.profiles[0]
    : comment.profiles;
}

function getCommentDisplayName(comment: CommentItem) {
  return (
    getCommentProfile(comment)?.display_name?.trim() ||
    comment.user_id.slice(0, 8)
  );
}

function isViewCounterResult(value: unknown): value is ViewCounterResult {
  if (typeof value !== "object" || value === null) return false;
  const result = value as Record<string, unknown>;
  return (
    typeof result.chapter_views === "number" &&
    typeof result.novel_views === "number"
  );
}

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function splitContentLines(rawContent: string): string[] {
  const lines = rawContent
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .map((line) => line.replace(/^[\s\u00A0\u3000]+/, "").trim())
    .filter(Boolean);

  return lines.length > 0 ? lines : [rawContent.trim()].filter(Boolean);
}

function getCurrentScrollPercent(): number {
  const doc = document.documentElement;
  const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
  if (maxScroll <= 0) return 0;
  return clampPercent((window.scrollY / maxScroll) * 100);
}

function ReadChapterPageContent() {
  const params = useParams<{ id: string; num: string }>();
  const searchParams = useSearchParams();
  const novelId = params.id;
  const chapterNum = Number(params.num);
  const isAdminPreview = searchParams.get("preview") === "1";
  const posQueryParam = searchParams.get("pos");
  const lineQueryParam = searchParams.get("line");

  const [novel, setNovel] = useState<NovelHeaderData | null>(null);
  const [chapter, setChapter] = useState<ChapterData | null>(null);
  const [previousChapterNumber, setPreviousChapterNumber] = useState<
    number | null
  >(null);
  const [nextChapterNumber, setNextChapterNumber] = useState<number | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsError, setCommentsError] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [readStatus, setReadStatus] = useState<ChapterStatusType | null>(null);
  const [markedChapterId, setMarkedChapterId] = useState<string | null>(null);
  const [markedLineIndex, setMarkedLineIndex] = useState<number | null>(null);
  const [markingLineBusy, setMarkingLineBusy] = useState(false);

  const [newComment, setNewComment] = useState("");
  const [commentError, setCommentError] = useState("");
  const [commentActionError, setCommentActionError] = useState("");
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
  );
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [replyingToCommentId, setReplyingToCommentId] = useState<string | null>(
    null
  );
  const [replyContent, setReplyContent] = useState("");
  const [replyError, setReplyError] = useState("");
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const countedChapterId = useRef<string | null>(null);
  const lineRefs = useRef<Array<HTMLDivElement | null>>([]);
  const lastLineRef = useRef<HTMLDivElement | null>(null);
  const hasReachedEndRef = useRef(false);
  const hasRestoredPositionRef = useRef(false);
  const completedRef = useRef(false);
  const initialOpenSavedRef = useRef<string | null>(null);

  useEffect(() => {
    completedRef.current = readStatus === "completed";
  }, [readStatus]);

  const chapterId = chapter?.id ?? null;

  const persistCurrentState = useCallback(
    async (forceCompleted = false) => {
      if (isAdminPreview || !userId || !chapterId) return;
      const completed =
        forceCompleted || hasReachedEndRef.current || completedRef.current;

      await saveReadingProgress({
        userId,
        novelId,
        chapterId,
        scrollPercent: getCurrentScrollPercent(),
        isCompleted: completed,
      });

      if (completed && !completedRef.current) {
        completedRef.current = true;
        setReadStatus("completed");
      }
    },
    [isAdminPreview, userId, chapterId, novelId]
  );

  useEffect(() => {
    let cancelled = false;
    hasReachedEndRef.current = false;
    hasRestoredPositionRef.current = false;
    lineRefs.current = [];

    const loadChapter = async () => {
      setLoading(true);
      setLoadError(null);
      setViewError(null);
      setComments([]);
      setCommentsError("");
      setUserId(null);
      setIsAdmin(false);
      setReadStatus(null);
      setMarkedChapterId(null);
      setMarkedLineIndex(null);
      setNewComment("");
      setCommentError("");
      setCommentActionError("");
      setDeletingCommentId(null);
      setReplyingToCommentId(null);
      setReplyContent("");
      setReplyError("");

      try {
        if (!novelId || !Number.isInteger(chapterNum) || chapterNum < 1) {
          throw new Error("หมายเลขตอนที่ต้องการไม่ถูกต้อง");
        }

        if (isAdminPreview) {
          const query = new URLSearchParams({
            novelId,
            chapterNumber: String(chapterNum),
          });
          const response = await fetch(
            `/api/admin/novel-preview?${query.toString()}`,
            { cache: "no-store" }
          );
          const result: {
            novel?: NovelHeaderData;
            chapter?: ChapterData;
            previousChapterNumber?: number | null;
            nextChapterNumber?: number | null;
            message?: string;
          } = await response.json();

          if (!response.ok || !result.novel || !result.chapter) {
            throw new Error(result.message || "เปิดหน้าพรีวิวตอนไม่สำเร็จ");
          }
          if (cancelled) return;

          setNovel(result.novel);
          setChapter(result.chapter);
          setPreviousChapterNumber(result.previousChapterNumber ?? null);
          setNextChapterNumber(result.nextChapterNumber ?? null);
          return;
        }

        const [novelResult, chapterResult] = await Promise.all([
          supabase
            .from("novels")
            .select(
              "id, title, cover_url, author, synopsis, provider:providers(name, owner_id), status, approval_status, is_nsfw"
            )
            .eq("id", novelId)
            .maybeSingle(),
          supabase
            .from("chapters")
            .select("id, novel_id, chapter_number, title, content, views")
            .eq("novel_id", novelId)
            .eq("chapter_number", chapterNum)
            .eq("approval_status", "approved")
            .maybeSingle(),
        ]);

        if (novelResult.error) throw novelResult.error;
        if (chapterResult.error) throw chapterResult.error;
        if (!novelResult.data || !chapterResult.data) {
          throw new Error("ไม่พบตอนที่ต้องการอ่าน");
        }
        const loadedNovel = novelResult.data;
        const loadedChapter = chapterResult.data;

        const [previousResult, nextResult] = await Promise.all([
          supabase
            .from("chapters")
            .select("chapter_number")
            .eq("novel_id", novelId)
            .eq("approval_status", "approved")
            .lt("chapter_number", chapterNum)
            .order("chapter_number", { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("chapters")
            .select("chapter_number")
            .eq("novel_id", novelId)
            .eq("approval_status", "approved")
            .gt("chapter_number", chapterNum)
            .order("chapter_number", { ascending: true })
            .limit(1)
            .maybeSingle(),
        ]);

        if (previousResult.error) throw previousResult.error;
        if (nextResult.error) throw nextResult.error;
        if (cancelled) return;

        setNovel(loadedNovel);
        setChapter(loadedChapter);
        setPreviousChapterNumber(
          previousResult.data?.chapter_number ?? null
        );
        setNextChapterNumber(nextResult.data?.chapter_number ?? null);

        if (
          !isAdminPreview &&
          loadedNovel.approval_status === "approved" &&
          countedChapterId.current !== loadedChapter.id
        ) {
          countedChapterId.current = loadedChapter.id;
          const recordChapterView = async () => {
            try {
              const { data, error: viewCountError } = await supabase.rpc(
                "record_chapter_view",
                { p_chapter_id: loadedChapter.id }
              );

              if (cancelled) return;
              if (viewCountError) {
                console.error("Failed to record chapter view:", viewCountError);
                setViewError("ไม่สามารถบันทึกยอดเข้าชมได้");
                return;
              }
              if (!isViewCounterResult(data)) {
                console.error("Chapter view counter returned invalid values");
                setViewError("ไม่สามารถบันทึกยอดเข้าชมได้");
                return;
              }

              setChapter((current) => {
                if (!current || current.id !== loadedChapter.id) return current;
                return { ...current, views: data.chapter_views };
              });
            } catch (error) {
              console.error("Failed to record chapter view:", error);
              if (!cancelled) setViewError("ไม่สามารถบันทึกยอดเข้าชมได้");
            }
          };
          void recordChapterView();
        }

        const [commentsResult, authResult] = await Promise.all([
          supabase
            .from("comments")
            .select(
              "id, content, created_at, user_id, parent_comment_id, profiles(display_name, avatar_url)"
            )
            .eq("novel_id", novelId)
            .eq("chapter_id", loadedChapter.id)
            .order("created_at", { ascending: false }),
          supabase.auth.getSession(),
        ]);

        if (cancelled) return;
        if (commentsResult.error) {
          console.error("Failed to load comments:", commentsResult.error);
          setCommentsError("โหลดความคิดเห็นไม่สำเร็จ");
        } else {
          setComments(commentsResult.data ?? []);
        }

        const { session } = authResult.data;
        if (authResult.error) {
          console.error("Failed to load current user:", authResult.error);
        } else {
          setUserId(session?.user.id ?? null);
        }

        if (session?.user && !cancelled) {
          const currentUid = session.user.id;
          const [profileRes, historyRes, chapterStatusRes] = await Promise.all([
            supabase
              .from("profiles")
              .select("role")
              .eq("id", currentUid)
              .maybeSingle(),
            supabase
              .from("reading_history")
              .select(
                "last_chapter_id, scroll_percent, marked_chapter_id, marked_line_index"
              )
              .eq("user_id", currentUid)
              .eq("novel_id", novelId)
              .maybeSingle(),
            supabase
              .from("chapter_read_status")
              .select("status")
              .eq("user_id", currentUid)
              .eq("chapter_id", loadedChapter.id)
              .maybeSingle(),
          ]);

          if (cancelled) return;

          if (profileRes.error) {
            console.error("Failed to load current user role:", profileRes.error);
          } else {
            setIsAdmin(profileRes.data?.role === "admin");
          }

          const historyData = historyRes.data;
          const initialStatus: ChapterStatusType =
            chapterStatusRes.data?.status === "completed"
              ? "completed"
              : "reading";
          completedRef.current = initialStatus === "completed";
          setReadStatus(initialStatus);

          if (historyData) {
            setMarkedChapterId(historyData.marked_chapter_id ?? null);
            setMarkedLineIndex(
              typeof historyData.marked_line_index === "number"
                ? historyData.marked_line_index
                : null
            );
          }

          const initialScrollPercent =
            historyData?.last_chapter_id === loadedChapter.id &&
            typeof historyData?.scroll_percent === "number"
              ? clampPercent(historyData.scroll_percent)
              : 0;

          const openKey = `${currentUid}:${loadedChapter.id}`;
          if (initialOpenSavedRef.current !== openKey) {
            initialOpenSavedRef.current = openKey;
            await saveReadingProgress({
              userId: currentUid,
              novelId,
              chapterId: loadedChapter.id,
              scrollPercent: initialScrollPercent,
              isCompleted: initialStatus === "completed",
            });
          }

          const targetLineIdx =
            lineQueryParam !== null &&
            Number.isInteger(Number(lineQueryParam)) &&
            Number(lineQueryParam) >= 0
              ? Number(lineQueryParam)
              : historyData?.marked_chapter_id === loadedChapter.id &&
                  typeof historyData?.marked_line_index === "number"
                ? historyData.marked_line_index
                : null;

          const targetScrollPct =
            posQueryParam !== null && Number.isFinite(Number(posQueryParam))
              ? clampPercent(Number(posQueryParam))
              : initialScrollPercent;

          if (!hasRestoredPositionRef.current) {
            hasRestoredPositionRef.current = true;
            setTimeout(() => {
              if (cancelled) return;
              if (targetLineIdx !== null) {
                const targetEl = lineRefs.current[targetLineIdx];
                if (targetEl) {
                  targetEl.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                  });
                  return;
                }
              }
              if (targetScrollPct > 0) {
                const doc = document.documentElement;
                const maxScroll = Math.max(
                  0,
                  doc.scrollHeight - window.innerHeight
                );
                if (maxScroll > 0) {
                  window.scrollTo({
                    top: (targetScrollPct / 100) * maxScroll,
                    behavior: "smooth",
                  });
                }
              }
            }, 180);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "โหลดข้อมูลตอนไม่สำเร็จ"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadChapter();
    return () => {
      cancelled = true;
    };
  }, [isAdminPreview, novelId, chapterNum, posQueryParam, lineQueryParam]);

  useEffect(() => {
    if (isAdminPreview || !userId || !chapterId || loading) return;

    const triggerCompletedIfAtEnd = () => {
      if (hasReachedEndRef.current || completedRef.current) return;

      const sentinel = lastLineRef.current;
      const doc = document.documentElement;
      const nearBottom =
        window.scrollY + window.innerHeight >= doc.scrollHeight - 48;

      let sentinelVisible = false;
      if (sentinel) {
        const rect = sentinel.getBoundingClientRect();
        sentinelVisible = rect.top <= window.innerHeight + 24;
      }

      if (nearBottom || sentinelVisible) {
        hasReachedEndRef.current = true;
        completedRef.current = true;
        setReadStatus("completed");
        void persistCurrentState(true);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerCompletedIfAtEnd();
        }
      },
      { threshold: 0.1 }
    );

    if (lastLineRef.current) {
      observer.observe(lastLineRef.current);
    }

    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const handleScroll = () => {
      triggerCompletedIfAtEnd();
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        void persistCurrentState(completedRef.current);
      }, 1200);
    };

    const handlePageHide = () => {
      triggerCompletedIfAtEnd();
      void persistCurrentState(completedRef.current);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      observer.disconnect();
      if (scrollTimer) clearTimeout(scrollTimer);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [isAdminPreview, userId, chapterId, loading, persistCurrentState]);

  const handleToggleLineHighlight = async (lineIndex: number) => {
    if (isAdminPreview || !userId || !chapter || markingLineBusy) return;
    const isSameLine =
      markedChapterId === chapter.id && markedLineIndex === lineIndex;

    setMarkingLineBusy(true);
    try {
      if (isSameLine) {
        await clearMarkedLine(userId, novelId);
        setMarkedChapterId(null);
        setMarkedLineIndex(null);
      } else {
        await setMarkedLine({
          userId,
          novelId,
          chapterId: chapter.id,
          lineIndex,
        });
        setMarkedChapterId(chapter.id);
        setMarkedLineIndex(lineIndex);
      }
    } catch (error) {
      console.error("Failed to toggle line highlight:", error);
    } finally {
      setMarkingLineBusy(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (
      !userId ||
      !novelId ||
      !chapter ||
      !newComment.trim() ||
      isSubmittingComment
    ) {
      return;
    }

    setIsSubmittingComment(true);
    setCommentError("");

    try {
      const { data, error } = await supabase
        .from("comments")
        .insert({
          user_id: userId,
          novel_id: novelId,
          chapter_id: chapter.id,
          content: newComment.trim(),
          parent_comment_id: null,
        })
        .select(
          "id, content, created_at, user_id, parent_comment_id, profiles(display_name, avatar_url)"
        )
        .single();

      if (error) {
        console.error("Failed to add comment:", error);
        setCommentError("ส่งความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      } else if (data) {
        setComments((previous) => [data, ...previous]);
        setNewComment("");
      }
    } catch (error) {
      console.error("Failed to add comment:", error);
      setCommentError("ส่งความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleAddReply = async (
    event: React.FormEvent<HTMLFormElement>,
    parentCommentId: string
  ) => {
    event.preventDefault();
    if (
      !userId ||
      !novelId ||
      !chapter ||
      !replyContent.trim() ||
      isSubmittingReply
    ) {
      return;
    }

    setIsSubmittingReply(true);
    setReplyError("");

    try {
      const { data, error } = await supabase
        .from("comments")
        .insert({
          user_id: userId,
          novel_id: novelId,
          chapter_id: chapter.id,
          content: replyContent.trim(),
          parent_comment_id: parentCommentId,
        })
        .select(
          "id, content, created_at, user_id, parent_comment_id, profiles(display_name, avatar_url)"
        )
        .single();

      if (error) {
        console.error("Failed to add comment reply:", error);
        setReplyError("ส่งคำตอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      } else if (data) {
        setComments((previous) => [...previous, data]);
        setReplyContent("");
        setReplyingToCommentId(null);
      }
    } catch (error) {
      console.error("Failed to add comment reply:", error);
      setReplyError("ส่งคำตอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleDeleteComment = async (comment: CommentItem) => {
    if (!userId || deletingCommentId) return;

    const confirmation = comment.parent_comment_id
      ? "ต้องการลบคำตอบนี้ใช่หรือไม่?"
      : "ต้องการลบความคิดเห็นนี้และคำตอบทั้งหมดใช่หรือไม่?";
    if (!window.confirm(confirmation)) return;

    setDeletingCommentId(comment.id);
    setCommentActionError("");

    try {
      const { data, error } = await supabase
        .from("comments")
        .delete()
        .eq("id", comment.id)
        .select("id")
        .maybeSingle();

      if (error) {
        console.error("Failed to delete comment:", error);
        setCommentActionError("ลบความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      } else if (!data) {
        console.error("Comment deletion was rejected or comment no longer exists");
        setCommentActionError("ไม่มีสิทธิ์ลบความคิดเห็นนี้ หรือความคิดเห็นถูกลบไปแล้ว");
      } else {
        setComments((previous) =>
          previous.filter(
            (item) =>
              item.id !== comment.id && item.parent_comment_id !== comment.id
          )
        );
      }
    } catch (error) {
      console.error("Failed to delete comment:", error);
      setCommentActionError("ลบความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setDeletingCommentId(null);
    }
  };

  if (loading) {
    return <div className="p-8 text-center">กำลังโหลดเนื้อหาตอน...</div>;
  }
  if (!chapter || !novel) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-center text-gray-300">
        {loadError || "ไม่พบตอนที่ต้องการอ่าน"}
      </div>
    );
  }

  const previewQuery = isAdminPreview ? "?preview=1" : "";
  const provider = Array.isArray(novel.provider)
    ? novel.provider[0]
    : novel.provider;
  const lines = splitContentLines(chapter.content);
  const canDeleteComment = (comment: CommentItem) =>
    Boolean(
      userId &&
      (isAdmin ||
        comment.user_id === userId ||
        provider?.owner_id === userId)
    );

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:py-10">
      <section className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-[#111419] shadow-2xl">
        {novel.cover_url && (
          <Image
            src={novel.cover_url}
            alt=""
            fill
            unoptimized
            loading="eager"
            sizes="(max-width: 640px) 100vw, 960px"
            aria-hidden="true"
            className="scale-110 object-cover opacity-25 blur-2xl"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#111419]/95 via-[#111419]/80 to-[#111419]/55" />

        <div className="relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
          <div className="relative mx-auto aspect-[3/4] w-36 shrink-0 overflow-hidden rounded-xl bg-[#252a31] shadow-2xl ring-1 ring-white/20 sm:mx-0 sm:w-48">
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
              <div className="flex h-full items-center justify-center px-3 text-center text-sm text-gray-400">
                ไม่มีรูปปก
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/20 bg-black/30 px-3 py-1 text-xs text-gray-200">
                {novel.status}
              </span>
              {novel.is_nsfw && (
                <span className="rounded-full border border-rose-400/40 bg-rose-950/60 px-3 py-1 text-xs text-rose-200">
                  18+
                </span>
              )}
            </div>
            <h1 className="mt-3 text-xl font-extrabold leading-tight text-white sm:text-2xl lg:text-3xl">
              <Link
                href={`/Novels/${novel.id}${previewQuery}`}
                className="transition hover:text-orange-200"
              >
                {novel.title}
              </Link>
            </h1>
            {(novel.author || provider?.name) && (
              <div className="mt-2 space-y-1 text-sm text-gray-300">
                {novel.author && (
                  <p>
                    ผู้แต่ง: <span className="text-gray-200">{novel.author}</span>
                  </p>
                )}
                {provider?.name && (
                  <p>
                    นามปากกา:{" "}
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
            {novel.synopsis && (
              <ExpandableSynopsis
                text={novel.synopsis}
                highlightFlagged={isAdminPreview}
                className="mt-3 max-w-2xl text-sm leading-6 text-gray-300"
              />
            )}
          </div>
        </div>
      </section>

      <section className="w-full rounded-2xl border border-gray-700/70 bg-[#222830] px-5 py-6 shadow-lg sm:px-10 sm:py-9">
        <div className="mb-6 flex flex-col gap-3 border-b border-gray-600/70 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold leading-snug text-white sm:text-2xl">
              ตอนที่ {chapter.chapter_number}
              {chapter.title ? (
                <>
                  {" - "}
                  {isAdminPreview ? <FlaggedText text={chapter.title} /> : chapter.title}
                </>
              ) : (
                ""
              )}
            </h2>
            {!isAdminPreview && userId && readStatus === "completed" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                อ่านจบแล้ว
              </span>
            )}
            {!isAdminPreview && userId && readStatus === "reading" && (
              <span className="rounded-full border border-orange-400/30 bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-300">
                กำลังอ่าน
              </span>
            )}
          </div>

          <span className="shrink-0 rounded-full bg-white/5 px-3 py-1 text-xs text-gray-400">
            วิว {chapter.views}
          </span>
        </div>

        {viewError && (
          <p role="alert" className="mb-4 text-xs text-rose-300">
            {viewError}
          </p>
        )}

        <article className="space-y-3 text-base leading-8 text-gray-100 sm:text-lg sm:leading-9">
          {lines.map((line, index) => {
            const isHighlighted =
              !isAdminPreview &&
              userId !== null &&
              markedChapterId === chapter.id &&
              markedLineIndex === index;

            return (
              <div
                key={index}
                ref={(el) => {
                  lineRefs.current[index] = el;
                }}
                role={!isAdminPreview && userId ? "button" : undefined}
                tabIndex={!isAdminPreview && userId ? 0 : undefined}
                aria-pressed={!isAdminPreview && userId ? isHighlighted : undefined}
                onClick={() => void handleToggleLineHighlight(index)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void handleToggleLineHighlight(index);
                  }
                }}
                className={`rounded-xl px-3 py-1.5 transition select-none ${
                  !isAdminPreview && userId ? "cursor-pointer" : ""
                } ${
                  isHighlighted
                    ? "border-l-2 border-amber-400/80 bg-amber-500/15 text-amber-100"
                    : !isAdminPreview && userId
                      ? "hover:bg-white/[0.04]"
                      : ""
                }`}
              >
                <p className="whitespace-pre-line break-words">
                  {isAdminPreview ? <FlaggedText text={line} /> : line}
                </p>
              </div>
            );
          })}
          <div ref={lastLineRef} className="h-2 w-full" aria-hidden="true" />
        </article>
      </section>

      <nav
        aria-label="นำทางระหว่างตอน"
        className="flex w-full items-center justify-between gap-3"
      >
        {previousChapterNumber ? (
          <Link
            href={`/Novels/${novelId}/Chapters/${previousChapterNumber}${previewQuery}`}
            className="flex min-h-11 flex-1 items-center justify-center rounded-xl border border-gray-600 bg-[#252b33] px-4 py-3 text-sm font-semibold text-gray-100 transition hover:border-orange-400 hover:bg-[#303741] sm:flex-none"
          >
            ← ตอนก่อนหน้า
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="min-h-11 flex-1 cursor-not-allowed rounded-xl border border-gray-700 bg-[#1b2026] px-4 py-3 text-sm font-semibold text-gray-600 sm:flex-none"
          >
            ← ตอนก่อนหน้า
          </button>
        )}

        <Link
          href={`/Novels/${novelId}${previewQuery}`}
          className="hidden px-3 py-2 text-sm text-gray-400 transition hover:text-white sm:block"
        >
          สารบัญตอน
        </Link>

        {nextChapterNumber ? (
          <Link
            href={`/Novels/${novelId}/Chapters/${nextChapterNumber}${previewQuery}`}
            className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-500 sm:flex-none"
          >
            ตอนถัดไป →
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="min-h-11 flex-1 cursor-not-allowed rounded-xl border border-gray-700 bg-[#1b2026] px-4 py-3 text-sm font-semibold text-gray-600 sm:flex-none"
          >
            ตอนถัดไป →
          </button>
        )}
      </nav>

      {!isAdminPreview && (
        <section className="w-full overflow-hidden rounded-2xl border border-gray-700/70 bg-[#222830] shadow-lg">
          <div className="flex items-center gap-3 border-b border-gray-600/70 px-5 py-5 sm:px-7">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10 text-orange-300">
              <MessageCircle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-xl font-bold text-white">ความคิดเห็น</h2>
              <p className="text-xs text-gray-400">
                พูดคุยเกี่ยวกับตอนที่ {chapter.chapter_number}
              </p>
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
            ) : null}
            {commentActionError && (
              <p role="alert" className="text-sm text-rose-300">
                {commentActionError}
              </p>
            )}
            {!commentsError && comments.length > 0 ? (
              <div className="space-y-3">
                {comments
                  .filter((comment) => !comment.parent_comment_id)
                  .map((comment) => {
                    const profile = getCommentProfile(comment);
                    const displayName = getCommentDisplayName(comment);
                    const replies = comments.filter(
                      (reply) => reply.parent_comment_id === comment.id
                    );

                    return (
                      <article
                        key={comment.id}
                        className="rounded-2xl border border-white/[0.07] bg-black/10 p-4"
                      >
                        <div className="mb-2 flex items-center gap-2">
                          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#334155]">
                            {profile?.avatar_url ? (
                              <Image
                                src={profile.avatar_url}
 unoptimized
                                alt={displayName}
                                fill
                                sizes="32px"
                                className="object-cover"
                              />
                            ) : (
                              <UserRound className="h-4 w-4 text-gray-200" />
                            )}
                          </div>
                          <Link
                            href={`/Profile?userId=${encodeURIComponent(comment.user_id)}`}
                            className="text-sm font-semibold text-orange-300 hover:text-orange-200"
                          >
                            {displayName}
                          </Link>
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-6 text-gray-200">
                          {comment.content}
                        </p>
                        <time
                          dateTime={comment.created_at}
                          className="mt-3 block text-xs text-gray-500"
                        >
                          {formatDate(comment.created_at)}
                        </time>

                        <div className="mt-3 flex items-center gap-4">
                          {userId ? (
                            <button
                              type="button"
                              aria-expanded={replyingToCommentId === comment.id}
                              onClick={() => {
                                setReplyingToCommentId((current) =>
                                  current === comment.id ? null : comment.id
                                );
                                setReplyContent("");
                                setReplyError("");
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300 transition hover:text-orange-200"
                            >
                              <Reply className="h-3.5 w-3.5" />
                              ตอบกลับ
                            </button>
                          ) : (
                            <Link
                              href={`/Login?next=${encodeURIComponent(`/Novels/${novelId}/Chapters/${chapterNum}`)}`}
                              title="เข้าสู่ระบบก่อนตอบกลับ"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300 transition hover:text-orange-200"
                            >
                              <Reply className="h-3.5 w-3.5" />
                              ตอบกลับ
                            </Link>
                          )}
                          {canDeleteComment(comment) && (
                            <button
                              type="button"
                              disabled={deletingCommentId !== null}
                              onClick={() => void handleDeleteComment(comment)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 transition hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {deletingCommentId === comment.id
                                ? "กำลังลบ..."
                                : "ลบ"}
                            </button>
                          )}
                        </div>

                        {replyingToCommentId === comment.id && (
                          <form
                            onSubmit={(event) =>
                              handleAddReply(event, comment.id)
                            }
                            className="mt-3 space-y-2"
                          >
                            <textarea
                              rows={2}
                              value={replyContent}
                              onChange={(event) =>
                                setReplyContent(event.target.value)
                              }
                              placeholder={`ตอบกลับ ${displayName}...`}
                              className="w-full resize-y rounded-xl border border-white/10 bg-[#1d2126] p-3 text-sm text-white outline-none transition placeholder:text-gray-500 focus:border-orange-400/60 focus:ring-2 focus:ring-orange-400/10"
                            />
                            {replyError && (
                              <p role="alert" className="text-sm text-rose-300">
                                {replyError}
                              </p>
                            )}
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={
                                  !replyContent.trim() || isSubmittingReply
                                }
                                className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Send className="h-3.5 w-3.5" />
                                {isSubmittingReply
                                  ? "กำลังส่ง..."
                                  : "ส่งคำตอบ"}
                              </button>
                            </div>
                          </form>
                        )}

                        {replies.length > 0 && (
                          <div className="mt-4 space-y-3 border-l-2 border-gray-700 pl-3 sm:pl-4">
                            {replies.map((reply) => {
                              const replyProfile = getCommentProfile(reply);
                              const replyDisplayName =
                                getCommentDisplayName(reply);

                              return (
                                <div
                                  key={reply.id}
                                  className="rounded-xl bg-[#1d232a] p-3"
                                >
                                  <div className="mb-2 flex items-center gap-2">
                                    <div className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#334155]">
                                      {replyProfile?.avatar_url ? (
                                        <Image
                                          src={replyProfile.avatar_url}
 unoptimized
                                          alt={replyDisplayName}
                                          fill
                                          sizes="28px"
                                          className="object-cover"
                                        />
                                      ) : (
                                        <UserRound className="h-3.5 w-3.5 text-gray-200" />
                                      )}
                                    </div>
                                    <Link
                                      href={`/Profile?userId=${encodeURIComponent(reply.user_id)}`}
                                      className="text-xs font-semibold text-orange-300 hover:text-orange-200"
                                    >
                                      {replyDisplayName}
                                    </Link>
                                  </div>
                                  <p className="whitespace-pre-wrap text-sm leading-6 text-gray-200">
                                    {reply.content}
                                  </p>
                                  <time
                                    dateTime={reply.created_at}
                                    className="mt-2 block text-xs text-gray-500"
                                  >
                                    {formatDate(reply.created_at)}
                                  </time>
                                  {canDeleteComment(reply) && (
                                    <button
                                      type="button"
                                      disabled={deletingCommentId !== null}
                                      onClick={() =>
                                        void handleDeleteComment(reply)
                                      }
                                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 transition hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {deletingCommentId === reply.id
                                        ? "กำลังลบ..."
                                        : "ลบ"}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </article>
                    );
                  })}
              </div>
            ) : !commentsError ? (
              <p className="py-2 text-center text-sm text-gray-500">
                ยังไม่มีความคิดเห็น เป็นคนแรกที่เริ่มพูดคุยได้เลย
              </p>
            ) : null}
          </div>
        </section>
      )}
    </main>
  );
}

export default function ReadChapterPage() {
  return (
    <div className="min-h-screen bg-[#1e2227] text-[#ededed]">
      <Navbar />
      <Suspense
        fallback={<div className="p-8 text-center">กำลังโหลดเนื้อหาตอน...</div>}
      >
        <ReadChapterPageContent />
      </Suspense>
    </div>
  );
}