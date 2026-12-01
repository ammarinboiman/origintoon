"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Chapter } from "@/types/novel";

const CHAPTER_SELECT =
  "id, novel_id, chapter_number, title, content, views, published_at";

function ManageChaptersPageContent() {
  const { id: novelId } = useParams<{ id: string }>();
  const router = useRouter();

  const [novelTitle, setNovelTitle] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chapterNumber, setChapterNumber] = useState("1");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadChapters = useCallback(async (): Promise<{
    title: string;
    chapters: Chapter[];
  } | null> => {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError) throw userError;
    if (!user) {
      router.replace(
        `/Login?next=${encodeURIComponent(`/Novels/${novelId}/Manage`)}`
      );
      throw new Error("กรุณาเข้าสู่ระบบเพื่อจัดการตอน");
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
          setNovelTitle(result.title);
          setChapters(result.chapters);
          setChapterNumber(
            String(
              result.chapters.reduce(
                (highest, chapter) =>
                  Math.max(highest, chapter.chapter_number),
                0
              ) + 1
            )
          );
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
  }, [loadChapters]);

  const resetForm = () => {
    setEditingId(null);
    setChapterNumber(
      String(
        chapters.reduce(
          (highest, chapter) => Math.max(highest, chapter.chapter_number),
          0
        ) + 1
      )
    );
    setTitle("");
    setContent("");
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleEdit = (chapter: Chapter) => {
    setEditingId(chapter.id);
    setChapterNumber(String(chapter.chapter_number));
    setTitle(chapter.title ?? "");
    setContent(chapter.content);
    setErrorMessage(null);
    setSuccessMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const parsedChapterNumber = Number(chapterNumber);
    if (!Number.isInteger(parsedChapterNumber) || parsedChapterNumber < 1) {
      setErrorMessage("หมายเลขตอนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป");
      return;
    }

    if (!content.trim()) {
      setErrorMessage("กรุณากรอกเนื้อหาตอน");
      return;
    }

    if (
      chapters.some(
        (chapter) =>
          chapter.chapter_number === parsedChapterNumber &&
          chapter.id !== editingId
      )
    ) {
      setErrorMessage("มีหมายเลขตอนนี้แล้ว กรุณาใช้หมายเลขอื่น");
      return;
    }

    setSaving(true);
    try {
      const chapterValues = {
        chapter_number: parsedChapterNumber,
        title: title.trim() || null,
        content,
      };

      const result = editingId
        ? await supabase
            .from("chapters")
            .update(chapterValues)
            .eq("id", editingId)
            .eq("novel_id", novelId)
            .select(CHAPTER_SELECT)
            .single()
        : await supabase
            .from("chapters")
            .insert({
              novel_id: novelId,
              ...chapterValues,
              views: 0,
              published_at: new Date().toISOString(),
            })
            .select(CHAPTER_SELECT)
            .single();

      if (result.error) throw result.error;
      if (!result.data) throw new Error("บันทึกข้อมูลตอนไม่สำเร็จ");

      const savedChapter = result.data as Chapter;
      const updatedChapters = [
        ...chapters.filter((chapter) => chapter.id !== savedChapter.id),
        savedChapter,
      ].sort((a, b) => a.chapter_number - b.chapter_number);
      setChapters(updatedChapters);
      setSuccessMessage(
        editingId ? "บันทึกการแก้ไขตอนแล้ว" : "เพิ่มตอนใหม่เรียบร้อยแล้ว"
      );
      setEditingId(null);
      setTitle("");
      setContent("");
      setChapterNumber(
        String(
          updatedChapters.reduce(
            (highest, chapter) => Math.max(highest, chapter.chapter_number),
            0
          ) + 1
        )
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "บันทึกข้อมูลตอนไม่สำเร็จ"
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

  return (
    <main className="min-h-screen bg-[#1c2128] px-4 py-8 text-gray-100 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href={`/Novels/${novelId}`}
              className="text-sm text-orange-300 hover:underline"
            >
              ← กลับไปหน้าเรื่อง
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
            {successMessage}
          </p>
        )}

        <section className="rounded-2xl bg-[#d3d5d8] p-5 text-gray-900 shadow-xl sm:p-8">
          <h2 className="mb-5 text-lg font-bold">
            {editingId ? "แก้ไขข้อมูลตอน" : "เพิ่มตอนใหม่"}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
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
                  value={chapterNumber}
                  onChange={(event) => setChapterNumber(event.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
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
                disabled={saving}
                className="rounded-lg bg-[#0878df] px-5 py-2 text-sm font-bold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                {saving
                  ? "กำลังบันทึก..."
                  : editingId
                    ? "บันทึกการแก้ไข"
                    : "เพิ่มตอน"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                  className="rounded-lg bg-gray-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-gray-700 disabled:opacity-50"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">รายการตอน</h2>
          {chapters.length === 0 ? (
            <div className="rounded-xl border border-gray-700 bg-[#252b33] p-6 text-center text-sm text-gray-400">
              ยังไม่มีตอน เริ่มเพิ่มตอนแรกได้จากแบบฟอร์มด้านบน
            </div>
          ) : (
            chapters.map((chapter) => (
              <article
                key={chapter.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-700 bg-[#252b33] p-4"
              >
                <div className="min-w-0">
                  <h3 className="font-semibold">
                    ตอนที่ {chapter.chapter_number}
                    {chapter.title ? ` - ${chapter.title}` : ""}
                  </h3>
                  <p className="mt-1 text-xs text-gray-400">
                    เผยแพร่ {new Date(chapter.published_at).toLocaleDateString("th-TH")}
                    {" · "}วิว {chapter.views}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/Novels/${novelId}/Chapters/${chapter.chapter_number}`}
                    target="_blank"
                    className="rounded-md bg-gray-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-gray-500"
                  >
                    ดูตอน
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleEdit(chapter)}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
                  >
                    แก้ไข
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
