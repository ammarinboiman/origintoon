"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { TicketRequest } from "@/lib/ticketRequests";
import type { Chapter } from "@/types/novel";

type ChapterRequestOperation = "add" | "edit";

const CHAPTER_SELECT =
  "id, novel_id, chapter_number, title, content, approval_status, views, published_at";
const DAILY_CHAPTER_AI_LIMIT = 5;

function ManageChaptersPageContent() {
  const { id: novelId } = useParams<{ id: string }>();
  const router = useRouter();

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
        `/Login?next=${encodeURIComponent(`/Novels/${novelId}/Manage`)}`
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
  }, [novelId, router]);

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
  }, [getNextChapterNumber, loadChapters, refreshChapterQuota]);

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

      const { error } = await supabase.from("tickets").insert({
        user_id: userId,
        type: "general",
        target_id: null,
        title: `${isEditing ? "คำขอแก้ไขตอน" : "คำขอเพิ่มตอน"}: ${novelTitle || "นิยาย"} ตอนที่ ${parsedChapterNumber}`,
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
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#1c2128] text-gray-200 flex items-center justify-center">
        กำลังโหลดข้อมูลตอน...
      </main>
    );
  }

  if (!canManageChapters) {
    return (
      <main className="min-h-screen bg-[#1c2128] px-4 py-8 text-gray-100 sm:py-10">
        <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-red-800/60 bg-[#252b33] p-6">
          <p role="alert" className="text-sm text-red-200">
            {errorMessage || "ไม่มีสิทธิ์จัดการตอนของนิยายเรื่องนี้"}
          </p>
          <Link
            href={`/Novels/${novelId}`}
            className="inline-flex rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500"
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
    <main className="min-h-screen bg-[#1c2128] px-4 py-8 text-gray-100 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/Profile?tab=tickets"
              className="text-sm text-orange-300 hover:underline"
            >
              ← กลับไปหน้า Tickets ในโปรไฟล์
            </Link>
            <h1 className="mt-2 text-xl font-bold sm:text-2xl">
              จัดการตอน{novelTitle ? `: ${novelTitle}` : ""}
            </h1>
          </div>
          <span className="rounded-md border border-gray-600 px-3 py-1 text-xs text-gray-300">
            ทั้งหมด {chapters.length} ตอน
          </span>
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="rounded-lg border border-red-700/60 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            {errorMessage}
          </p>
        )}
        {successMessage && (
          <p
            role="status"
            className="rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200"
          >
            {successMessage}{" "}
            <Link
              href="/Profile?tab=tickets"
              className="font-semibold underline hover:text-emerald-100"
            >
              ดูสถานะที่แท็บ Tickets
            </Link>
          </p>
        )}

        <section className="rounded-2xl bg-[#d3d5d8] p-5 text-gray-900 shadow-xl sm:p-8">
          <div className="mb-5 flex items-start justify-between gap-3">
            <h2 className="text-lg font-bold">
              {isEditingMode ? "ขอแก้ไขตอน" : "ขอเพิ่มตอน"}
            </h2>
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                onClick={() => void handleGenerateChapterWithAi()}
                disabled={generatingAi || saving || isQuotaExhausted}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <span>✦</span>
                <span>
                  {generatingAi ? "กำลังสร้างตอน..." : "AI สร้างตอน"}
                </span>
              </button>
              <span className="text-[11px] font-medium text-gray-700">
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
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
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-700"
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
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
                className="w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-sm leading-7 outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving || generatingAi}
                className="rounded-lg bg-[#0878df] px-5 py-2 text-sm font-bold text-white transition hover:bg-blue-700 disabled:opacity-50"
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
                  className="rounded-lg bg-gray-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-gray-700 disabled:opacity-50"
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
            <div className="rounded-xl border border-gray-700 bg-[#252b33] p-6 text-center text-sm text-gray-400">
              ยังไม่มีตอน เริ่มส่งคำขอเพิ่มตอนแรกได้จากแบบฟอร์มด้านบน
            </div>
          ) : (
            chapters.map((chapter) => (
              <article
                key={chapter.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-700 bg-[#252b33] p-4"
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
                          ? "border-green-700 bg-green-950 text-green-300"
                          : chapter.approval_status === "rejected"
                            ? "border-red-700 bg-red-950 text-red-300"
                            : "border-amber-700 bg-amber-950 text-amber-300"
                      }`}
                    >
                      {chapter.approval_status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-400">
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
                      className="rounded-md bg-gray-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-gray-500"
                    >
                      ดูตอน
                    </Link>
                  ) : (
                    <span className="px-3 py-1.5 text-xs text-gray-400">
                      รออนุมัติก่อนเผยแพร่
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEditFromList(chapter)}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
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
        <main className="min-h-screen bg-[#1c2128] text-gray-200 flex items-center justify-center">
          กำลังโหลดข้อมูลตอน...
        </main>
      }
    >
      <ManageChaptersPageContent />
    </Suspense>
  );
}