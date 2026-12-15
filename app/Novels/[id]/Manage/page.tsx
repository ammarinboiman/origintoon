"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import ThemeToggle from "@/components/ThemeToggle";
import { supabase } from "@/lib/supabase";
import {
  duplicateTicketMessage,
  findPendingDuplicateTicket,
  loadChangesRequestedTicket,
  resubmitChangesRequestedTicket,
  type TicketRequest,
} from "@/lib/ticketRequests";
import type { Chapter } from "@/types/novel";

type ChapterRequestOperation = "add" | "edit";

const CHAPTER_SELECT =
  "id, novel_id, chapter_number, title, content, approval_status, views, published_at";
const DAILY_CHAPTER_AI_LIMIT = 5;

function ManageChaptersPageContent() {
  const { id: novelId } = useParams<{ id: string }>();
  const router = useRouter();
  const ticketId = useSearchParams().get("ticket");

  const [revisionNote, setRevisionNote] = useState<string | null>(null);
  // Ticket ที่ถูกขอให้แก้ซึ่งโหลดมาเติมฟอร์ม → ส่งฉบับแก้เข้า Ticket นี้เสมอ (แม้แก้เลขตอน)
  const [revisionTicketId, setRevisionTicketId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [novelTitle, setNovelTitle] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [operation, setOperation] = useState<ChapterRequestOperation>("add");
  const [selectedChapterId, setSelectedChapterId] = useState<string>("");
  const [chapterNumber, setChapterNumber] = useState("1");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [canManageChapters, setCanManageChapters] = useState(false);
  const [saving, setSaving] = useState(false);
  // กันกดส่งซ้ำรัวๆ ก่อน state saving อัปเดต
  const submitLockRef = useRef(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [usedQuota, setUsedQuota] = useState<number | null>(null);
  const [remainingQuota, setRemainingQuota] = useState<number | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<number>(DAILY_CHAPTER_AI_LIMIT);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const getNextChapterNumber = useCallback(
    (chapterList: Chapter[]) =>
      String(
        chapterList.reduce(
          (highest, chapter) => Math.max(highest, chapter.chapter_number),
          0
        ) + 1
      ),
    []
  );

  const refreshChapterQuota = useCallback(async (accessToken: string) => {
    const response = await fetch("/api/ai/quota?feature=chapter_draft", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return;

    const data: { used?: number; limit?: number; remaining?: number } =
      await response.json();
    if (typeof data.limit === "number") setQuotaLimit(data.limit);
    if (typeof data.used === "number") setUsedQuota(Math.max(0, data.used));
    if (typeof data.remaining === "number") {
      setRemainingQuota(Math.max(0, data.remaining));
    }
  }, []);

  const selectedChapter = React.useMemo(
    () => chapters.find((chapter) => chapter.id === selectedChapterId) ?? null,
    [chapters, selectedChapterId]
  );

  const loadChapters = useCallback(async (): Promise<{
    userId: string;
    accessToken: string | null;
    title: string;
    chapters: Chapter[];
  } | null> => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;
    const user = session?.user ?? null;

    if (!user) {
      router.replace(
        `/Login?next=${encodeURIComponent(
          `/Novels/${novelId}/Manage${ticketId ? `?ticket=${ticketId}` : ""}`
        )}`
      );
      throw new Error("กรุณาเข้าสู่ระบบเพื่อจัดการตอน");
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    if (profile?.role === "admin") {
      throw new Error(
        "บัญชีแอดมินไม่สามารถสร้างหรือแก้ไขตอนได้ กรุณาจัดการผ่านหน้าแอดมิน"
      );
    }

    const { data: novel, error: novelError } = await supabase
      .from("novels")
      .select("id, title, provider_id")
      .eq("id", novelId)
      .maybeSingle();

    if (novelError) throw novelError;
    if (!novel) throw new Error("ไม่พบเรื่องนิยายนี้");
    if (!novel.provider_id) {
      throw new Error("ไม่พบข้อมูลเจ้าของเรื่อง จึงไม่สามารถจัดการตอนนี้ได้");
    }

    const { data: provider, error: providerError } = await supabase
      .from("providers")
      .select("owner_id")
      .eq("id", novel.provider_id)
      .maybeSingle();

    if (providerError) throw providerError;
    if (!provider || provider.owner_id !== user.id) {
      throw new Error("คุณไม่มีสิทธิ์จัดการตอนของนิยายเรื่องนี้");
    }

    const { data, error: chaptersError } = await supabase
      .from("chapters")
      .select(CHAPTER_SELECT)
      .eq("novel_id", novelId)
      .order("chapter_number", { ascending: true });

    if (chaptersError) throw chaptersError;

    return {
      userId: user.id,
      accessToken: session?.access_token ?? null,
      title: novel.title,
      chapters: (data ?? []) as Chapter[],
    };
  }, [novelId, router, ticketId]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setErrorMessage(null);

      try {
        const result = await loadChapters();
        if (result && !cancelled) {
          setUserId(result.userId);
          setNovelTitle(result.title);
          setChapters(result.chapters);
          setCanManageChapters(true);
          setOperation("add");
          setSelectedChapterId("");
          setChapterNumber(getNextChapterNumber(result.chapters));
          setRevisionNote(null);
          setRevisionTicketId(null);

          // มาจาก Ticket ที่แอดมินขอให้แก้ → เติมฟอร์มด้วยฉบับที่ถูกตีกลับ แล้วส่งเข้า Ticket เดิม
          if (ticketId) {
            const revision = await loadChangesRequestedTicket(
              supabase,
              result.userId,
              ticketId,
              novelId
            );
            const draft =
              revision?.request.kind === "manage_chapter"
                ? revision.request
                : null;
            const targetChapter =
              draft?.operation === "edit"
                ? result.chapters.find((chapter) => chapter.id === draft.chapterId)
                : null;
            if (cancelled) return;
            if (revision && draft && (draft.operation === "add" || targetChapter)) {
              setOperation(draft.operation);
              setSelectedChapterId(targetChapter?.id ?? "");
              setChapterNumber(String(draft.chapterNumber));
              setTitle(draft.chapterTitle ?? "");
              setContent(draft.content);
              setRevisionNote(revision.note ?? "แอดมินขอให้แก้ไขคำขอนี้");
              setRevisionTicketId(revision.id);
            } else {
              setErrorMessage(
                "ไม่พบ Ticket ที่รอแก้ไข (อาจถูกดำเนินการแล้ว ตอนถูกลบไปแล้ว หรือคุณส่งฉบับแก้ไขไปแล้วและรอแอดมินตรวจสอบ)"
              );
            }
          }

          if (result.accessToken) {
            await refreshChapterQuota(result.accessToken);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "โหลดข้อมูลตอนนิยายไม่สำเร็จ"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [getNextChapterNumber, loadChapters, refreshChapterQuota, ticketId, novelId]);

  const handleOperationChange = (nextOperation: ChapterRequestOperation) => {
    setOperation(nextOperation);
    setErrorMessage(null);
    setSuccessMessage(null);

    if (nextOperation === "add") {
      setSelectedChapterId("");
      setChapterNumber(getNextChapterNumber(chapters));
      setTitle("");
      setContent("");
      return;
    }

    const firstChapter = chapters[0];
    if (firstChapter) {
      setSelectedChapterId(firstChapter.id);
      setChapterNumber(String(firstChapter.chapter_number));
      setTitle(firstChapter.title ?? "");
      setContent(firstChapter.content);
    } else {
      setSelectedChapterId("");
      setChapterNumber("");
      setTitle("");
      setContent("");
    }
  };

  const handleSelectChapterToEdit = (chapterId: string) => {
    setSelectedChapterId(chapterId);
    setErrorMessage(null);
    setSuccessMessage(null);

    const targetChapter = chapters.find((chapter) => chapter.id === chapterId);
    if (targetChapter) {
      setChapterNumber(String(targetChapter.chapter_number));
      setTitle(targetChapter.title ?? "");
      setContent(targetChapter.content);
    } else {
      setChapterNumber("");
      setTitle("");
      setContent("");
    }
  };

  const handleEditFromList = (chapter: Chapter) => {
    setOperation("edit");
    setSelectedChapterId(chapter.id);
    setChapterNumber(String(chapter.chapter_number));
    setTitle(chapter.title ?? "");
    setContent(chapter.content);
    setErrorMessage(null);
    setSuccessMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGenerateChapterWithAi = async () => {
    if (generatingAi || saving || !novelId) return;
    if (remainingQuota !== null && remainingQuota <= 0) {
      setErrorMessage(
        `คุณใช้โควตาสร้างด้วย AI ครบ ${quotaLimit} ครั้งต่อวันแล้ว กรุณาลองใหม่วันพรุ่งนี้`
      );
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setGeneratingAi(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        router.replace(
          `/Login?next=${encodeURIComponent(`/Novels/${novelId}/Manage`)}`
        );
        return;
      }

      const targetChapterNumber =
        operation === "edit" && selectedChapter
          ? selectedChapter.chapter_number
          : undefined;

      const response = await fetch("/api/ai/chapter-draft", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          novelId,
          targetChapterNumber,
        }),
      });

      const data = await response.json();

      const resolvedLimit =
        typeof data.limit === "number" ? data.limit : quotaLimit;
      if (typeof data.limit === "number") {
        setQuotaLimit(data.limit);
      }
      if (typeof data.used === "number") {
        setUsedQuota(Math.max(0, data.used));
      }
      if (typeof data.remaining === "number") {
        const safeRemaining = Math.max(0, data.remaining);
        setRemainingQuota(safeRemaining);
        if (typeof data.used !== "number") {
          setUsedQuota(Math.max(0, resolvedLimit - safeRemaining));
        }
      } else if (response.status === 429) {
        setRemainingQuota(0);
        setUsedQuota(resolvedLimit);
      }

      if (!response.ok) {
        throw new Error(
          typeof data.message === "string"
            ? data.message
            : "AI สร้างตอนไม่สำเร็จ กรุณาลองใหม่"
        );
      }

      if (typeof data.chapterNumber === "number" && operation === "add") {
        setChapterNumber(String(data.chapterNumber));
      }
      if (typeof data.chapterTitle === "string") {
        setTitle(data.chapterTitle);
      }
      if (typeof data.content === "string") {
        setContent(data.content);
      }

      const readCount =
        typeof data.readChaptersCount === "number" ? data.readChaptersCount : 0;
      const nsfwWarning =
        data.isNsfw === true
          ? " (คำเตือน: AI ประเมินว่าเนื้อหาตอนนี้มีแนวโน้ม 18+/NSFW กรุณาตรวจสอบก่อนส่ง Ticket)"
          : "";

      setSuccessMessage(
        `AI อ่านตอนก่อนหน้า ${readCount} ตอนและสร้างร่างตอนนี้ให้แล้ว กรุณาตรวจทานก่อนกดส่ง Ticket${nsfwWarning}`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "AI สร้างตอนไม่สำเร็จ กรุณาลองใหม่"
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!userId || !novelId) {
      setErrorMessage("ไม่พบข้อมูลผู้ใช้งานหรือรหัสนิยาย");
      return;
    }

    if (operation === "edit" && !selectedChapter) {
      setErrorMessage("กรุณาเลือกตอนที่ต้องการแก้ไข");
      return;
    }

    const parsedChapterNumber =
      operation === "edit" && selectedChapter
        ? selectedChapter.chapter_number
        : Number(chapterNumber);

    if (!Number.isInteger(parsedChapterNumber) || parsedChapterNumber < 1) {
      setErrorMessage("หมายเลขตอนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป");
      return;
    }

    const trimmedContent = content.trim();
    if (!trimmedContent) {
      setErrorMessage("กรุณากรอกเนื้อหาตอน");
      return;
    }

    if (
      operation === "add" &&
      chapters.some((chapter) => chapter.chapter_number === parsedChapterNumber)
    ) {
      setErrorMessage("มีหมายเลขตอนนี้แล้ว กรุณาใช้หมายเลขอื่น");
      return;
    }

    submitLockRef.current = true;
    setSaving(true);
    try {
      const isEditing = operation === "edit" && selectedChapter !== null;
      const requestPayload: TicketRequest = {
        kind: "manage_chapter",
        operation: isEditing ? "edit" : "add",
        novelId,
        novelTitle: novelTitle || "นิยาย",
        chapterId: isEditing ? selectedChapter.id : null,
        chapterNumber: parsedChapterNumber,
        chapterTitle: title.trim() || null,
        content: trimmedContent,
      };

      const ticketTitle = `${isEditing ? "คำขอแก้ไขตอน" : "คำขอเพิ่มตอน"}: ${novelTitle || "นิยาย"} ตอนที่ ${parsedChapterNumber}`;

      // แอดมินขอให้แก้ไขไว้ → ส่งฉบับแก้ไขเข้า Ticket เดิม ไม่เปิดใหม่
      const resubmitted = await resubmitChangesRequestedTicket(
        supabase,
        requestPayload,
        ticketTitle,
        revisionTicketId
      );
      if (resubmitted === "resubmitted") {
        setSuccessMessage(
          "ส่งฉบับแก้ไขเข้า Ticket เดิมเรียบร้อยแล้ว รอแอดมินตรวจสอบอีกครั้ง"
        );
        setOperation("add");
        setSelectedChapterId("");
        setTitle("");
        setContent("");
        setChapterNumber(getNextChapterNumber(chapters));
        setRevisionNote(null);
        setRevisionTicketId(null);
        router.replace(`/Novels/${novelId}/Manage`);
        return;
      }

      // เคยส่งคำขอเดียวกันแล้วและยังรอตรวจ → ไม่ส่งซ้ำ
      const duplicate = await findPendingDuplicateTicket(
        supabase,
        userId,
        requestPayload
      );
      if (duplicate) {
        setErrorMessage(duplicateTicketMessage(duplicate));
        return;
      }

      const { error } = await supabase.from("tickets").insert({
        user_id: userId,
        type: "general",
        target_id: null,
        title: ticketTitle,
        details: JSON.stringify(requestPayload),
        status: "pending",
      });

      if (error) throw error;

      setSuccessMessage(
        isEditing
          ? "ส่งคำขอแก้ไขตอนเข้า Tickets เรียบร้อยแล้ว รอแอดมินตรวจสอบ"
          : "ส่งคำขอเพิ่มตอนเข้า Tickets เรียบร้อยแล้ว รอแอดมินตรวจสอบ"
      );
      setOperation("add");
      setSelectedChapterId("");
      setTitle("");
      setContent("");
      setChapterNumber(getNextChapterNumber(chapters));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "ส่งคำขอจัดการตอนไม่สำเร็จ"
      );
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-page text-fg-soft flex items-center justify-center">
        กำลังโหลดข้อมูลตอน...
      </main>
    );
  }

  if (!canManageChapters) {
    return (
      <main className="min-h-screen bg-page px-4 py-8 text-fg sm:py-10">
        <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-danger/50 bg-surface p-6">
          <p role="alert" className="text-sm text-danger">
            {errorMessage || "ไม่มีสิทธิ์จัดการตอนของนิยายเรื่องนี้"}
          </p>
          <Link
            href={`/Novels/${novelId}`}
            className="inline-flex rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-hover"
          >
            กลับไปหน้าเรื่อง
          </Link>
        </div>
      </main>
    );
  }

  const isQuotaExhausted = remainingQuota !== null && remainingQuota <= 0;
  const isEditingMode = operation === "edit";

  return (
    <main className="min-h-screen bg-page px-4 py-8 text-fg sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/Profile?tab=tickets"
              className="text-sm text-accent hover:underline"
            >
              ← กลับไปหน้า Tickets ในโปรไฟล์
            </Link>
            <h1 className="mt-2 text-xl font-bold sm:text-2xl">
              จัดการตอน{novelTitle ? `: ${novelTitle}` : ""}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="rounded-md border border-line-strong px-3 py-1 text-xs text-fg-soft">
              ทั้งหมด {chapters.length} ตอน
            </span>
          </div>
        </div>

        {revisionNote && (
          <div className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-200">
            <p className="font-semibold">แอดมินขอให้แก้ไข — ส่งเข้า Ticket เดิม</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{revisionNote}</p>
          </div>
        )}
        {errorMessage && (
          <p
            role="alert"
            className="rounded-lg border border-danger/50 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {errorMessage}
          </p>
        )}
        {successMessage && (
          <p
            role="status"
            className="rounded-lg border border-ok/50 bg-ok/10 px-4 py-3 text-sm text-ok"
          >
            {successMessage}{" "}
            <Link
              href="/Profile?tab=tickets"
              className="font-semibold underline hover:opacity-80"
            >
              ดูสถานะที่แท็บ Tickets
            </Link>
          </p>
        )}

        <section className="rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl shadow-black/20 sm:p-8">
          <div className="mb-5 flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold">
              {isEditingMode ? "ขอแก้ไขตอน" : "ขอเพิ่มตอน"}
            </h2>
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                onClick={() => void handleGenerateChapterWithAi()}
                disabled={generatingAi || saving || isQuotaExhausted}
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand bg-transparent px-4 py-2 text-xs font-bold text-accent transition hover:bg-brand/10 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <span>✦</span>
                <span>
                  {generatingAi ? "กำลังสร้างตอน..." : "AI สร้างตอน"}
                </span>
              </button>
              <span className="text-[11px] font-medium text-muted">
                {usedQuota !== null && remainingQuota !== null
                  ? `ใช้ไปแล้ว ${usedQuota}/${quotaLimit} ครั้ง · เหลือ ${remainingQuota} ครั้ง`
                  : `กำลังโหลดโควตา... (${quotaLimit} ครั้ง/วัน)`}
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div
              className={`grid gap-4 ${
                isEditingMode ? "sm:grid-cols-2" : "sm:grid-cols-1"
              }`}
            >
              <div>
                <label
                  htmlFor="chapter-operation"
                  className="mb-1 block text-sm font-bold"
                >
                  รายการที่ต้องการ
                </label>
                <select
                  id="chapter-operation"
                  value={operation}
                  onChange={(event) =>
                    handleOperationChange(
                      event.target.value as ChapterRequestOperation
                    )
                  }
                  className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-fg outline-none focus:border-brand"
                >
                  <option value="add">ขอเพิ่มตอน</option>
                  <option value="edit" disabled={chapters.length === 0}>
                    ขอแก้ไขตอน
                  </option>
                </select>
              </div>

              {isEditingMode && (
                <div>
                  <label
                    htmlFor="chapter-select-edit"
                    className="mb-1 block text-sm font-bold"
                  >
                    เลือกตอนที่ต้องการแก้ไข
                  </label>
                  <select
                    id="chapter-select-edit"
                    required
                    value={selectedChapterId}
                    onChange={(event) =>
                      handleSelectChapterToEdit(event.target.value)
                    }
                    className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-fg outline-none focus:border-brand"
                  >
                    <option value="">-- เลือกตอนที่มีอยู่ --</option>
                    {chapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        ตอนที่ {chapter.chapter_number}
                        {chapter.title ? ` - ${chapter.title}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-[150px_1fr]">
              <div>
                <label
                  htmlFor="chapter-number"
                  className="mb-1 block text-sm font-bold"
                >
                  หมายเลขตอน
                </label>
                <input
                  id="chapter-number"
                  type="number"
                  min="1"
                  step="1"
                  required
                  disabled={isEditingMode}
                  value={
                    isEditingMode
                      ? selectedChapter
                        ? String(selectedChapter.chapter_number)
                        : ""
                      : chapterNumber
                  }
                  onChange={(event) => {
                    if (!isEditingMode) {
                      setChapterNumber(event.target.value);
                    }
                  }}
                  className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-fg outline-none focus:border-brand disabled:cursor-not-allowed disabled:bg-panel disabled:text-muted"
                />
              </div>
              <div>
                <label
                  htmlFor="chapter-title"
                  className="mb-1 block text-sm font-bold"
                >
                  ชื่อตอน (ไม่บังคับ)
                </label>
                <input
                  id="chapter-title"
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="w-full rounded-lg border border-line-strong bg-field px-3 py-2 text-sm text-fg outline-none focus:border-brand"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="chapter-content"
                className="mb-1 block text-sm font-bold"
              >
                เนื้อหาตอน
              </label>
              <textarea
                id="chapter-content"
                required
                rows={18}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                className="w-full resize-y rounded-lg border border-line-strong bg-field p-3 text-sm leading-7 text-fg outline-none focus:border-brand"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving || generatingAi}
                className="rounded-lg bg-brand px-5 py-2 text-sm font-bold text-brand-ink transition hover:bg-brand-hover disabled:opacity-50"
              >
                {saving
                  ? "กำลังส่ง Ticket..."
                  : isEditingMode
                    ? "ส่งคำขอแก้ไขตอน"
                    : "ส่งคำขอเพิ่มตอน"}
              </button>
              {isEditingMode && (
                <button
                  type="button"
                  onClick={() => handleOperationChange("add")}
                  disabled={saving || generatingAi}
                  className="rounded-lg border border-line-strong bg-transparent px-5 py-2 text-sm font-bold text-fg-soft transition hover:bg-fg/10 disabled:opacity-50"
                >
                  สลับกลับไปขอเพิ่มตอน
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">รายการตอนที่มีอยู่</h2>
          {chapters.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-muted">
              ยังไม่มีตอน เริ่มส่งคำขอเพิ่มตอนแรกได้จากแบบฟอร์มด้านบน
            </div>
          ) : (
            chapters.map((chapter) => (
              <article
                key={chapter.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">
                      ตอนที่ {chapter.chapter_number}
                      {chapter.title ? ` - ${chapter.title}` : ""}
                    </h3>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        chapter.approval_status === "approved"
                          ? "border-ok/50 bg-ok/10 text-ok"
                          : chapter.approval_status === "rejected"
                            ? "border-danger/50 bg-danger-soft text-danger"
                            : "border-warn/50 bg-warn/10 text-warn"
                      }`}
                    >
                      {chapter.approval_status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    ส่งเมื่อ{" "}
                    {new Date(chapter.published_at).toLocaleDateString("th-TH")}
                    {" · "}วิว {chapter.views}
                  </p>
                </div>
                <div className="flex gap-2">
                  {chapter.approval_status === "approved" ? (
                    <Link
                      href={`/Novels/${novelId}/Chapters/${chapter.chapter_number}`}
                      target="_blank"
                      className="rounded-md border border-line-strong bg-transparent px-3 py-1.5 text-xs font-semibold text-fg-soft transition hover:bg-fg/10"
                    >
                      ดูตอน
                    </Link>
                  ) : (
                    <span className="px-3 py-1.5 text-xs text-muted">
                      รออนุมัติก่อนเผยแพร่
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEditFromList(chapter)}
                    className="rounded-md border border-warn/50 bg-transparent px-3 py-1.5 text-xs font-semibold text-warn transition hover:bg-warn/10"
                  >
                    นำมาร่างแก้ไข
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}

export default function ManageChaptersPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-page text-fg-soft flex items-center justify-center">
          กำลังโหลดข้อมูลตอน...
        </main>
      }
    >
      <ManageChaptersPageContent />
    </Suspense>
  );
}