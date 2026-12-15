"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { AI_AUTHOR_NAME } from "@/lib/aiAuthor";
import {
  duplicateTicketMessage,
  findPendingDuplicateTicket,
  loadChangesRequestedNovelTicket,
  loadChangesRequestedTicket,
  resubmitChangesRequestedNovel,
  resubmitChangesRequestedTicket,
  type TicketRequest,
} from "@/lib/ticketRequests";
import ThemeToggle from "@/components/ThemeToggle";

interface NovelEditValues {
  id: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  synopsis: string | null;
  providerName: string;
}

const COVER_BUCKET = "covers";
const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

function EditNovelPageContent() {
  const { id: novelId } = useParams<{ id: string }>();
  const router = useRouter();
  const ticketId = useSearchParams().get("ticket");

  const [revisionNote, setRevisionNote] = useState<string | null>(null);
  // Ticket "ขอเผยแพร่นิยาย" (publish_novel) ที่ถูกขอให้แก้ → แก้ตัวนิยายแล้วส่งเข้า Ticket เดิม
  const [novelTicketId, setNovelTicketId] = useState<string | null>(null);
  // Ticket คำขอแก้ไขข้อมูลนิยาย (edit_novel) ที่ถูกขอให้แก้ → ส่งฉบับแก้เข้า Ticket นี้
  const [editTicketId, setEditTicketId] = useState<string | null>(null);
  const [novel, setNovel] = useState<NovelEditValues | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitLockRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  // ล็อกผู้แต่งเมื่อเปิดจาก Ticket ที่แอดมินขอให้แก้ หรือเป็นนิยายที่สร้างด้วย AI
  const isAiNovel = novel?.author === AI_AUTHOR_NAME;
  const authorLocked = Boolean(ticketId) || isAiNovel;

  useEffect(() => {
    let cancelled = false;

    const loadNovel = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;
        if (!user) {
          router.replace(
            `/Login?next=${encodeURIComponent(
              `/Novels/${novelId}/Edit${ticketId ? `?ticket=${ticketId}` : ""}`
            )}`
          );
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        if (profile?.role === "admin") {
          throw new Error("บัญชีแอดมินกรุณาจัดการข้อมูลนิยายผ่านหน้าแอดมิน");
        }

        const { data: novelData, error: novelError } = await supabase
          .from("novels")
          .select("id, title, author, cover_url, synopsis, provider_id")
          .eq("id", novelId)
          .maybeSingle();

        if (novelError) throw novelError;
        if (!novelData) throw new Error("ไม่พบนิยายเรื่องนี้");
        if (!novelData.provider_id) {
          throw new Error("ไม่พบข้อมูลเจ้าของนิยาย");
        }

        const { data: provider, error: providerError } = await supabase
          .from("providers")
          .select("owner_id, name")
          .eq("id", novelData.provider_id)
          .maybeSingle();

        if (providerError) throw providerError;
        if (!provider || provider.owner_id !== user.id) {
          throw new Error("คุณไม่มีสิทธิ์แก้ไขข้อมูลนิยายเรื่องนี้");
        }

        if (cancelled) return;

        const loadedNovel: NovelEditValues = {
          id: novelData.id,
          title: novelData.title,
          author: novelData.author,
          coverUrl: novelData.cover_url,
          synopsis: novelData.synopsis,
          providerName: provider.name,
        };
        setNovel(loadedNovel);
        setUserId(user.id);
        setTitle(loadedNovel.title);
        setAuthor(loadedNovel.author ?? "");
        setSynopsis(loadedNovel.synopsis ?? "");
        setCoverUrl(loadedNovel.coverUrl);
        setPreviewUrl(loadedNovel.coverUrl);

        // มาจาก Ticket ที่แอดมินขอให้แก้ → เติมฟอร์มด้วยฉบับที่ถูกตีกลับ แล้วส่งเข้า Ticket เดิม
        if (ticketId) {
          const revision = await loadChangesRequestedTicket(
            supabase,
            user.id,
            ticketId,
            novelData.id
          );
          if (cancelled) return;
          if (revision && revision.request.kind === "edit_novel") {
            const draft = revision.request;
            setTitle(draft.title);
            setSynopsis(draft.synopsis ?? "");
            setCoverUrl(draft.coverUrl);
            setPreviewUrl(draft.coverUrl);
            setRevisionNote(revision.note ?? "แอดมินขอให้แก้ไขคำขอนี้");
            setEditTicketId(revision.id);
          } else {
            const novelRevision = await loadChangesRequestedNovelTicket(
              supabase,
              user.id,
              ticketId,
              novelData.id
            );
            if (cancelled) return;
            if (novelRevision) {
              // ข้อมูลที่ถูกตีกลับคือข้อมูลในแถวนิยายซึ่งเติมฟอร์มไว้แล้วด้านบน
              setNovelTicketId(novelRevision.id);
              setRevisionNote(
                novelRevision.note ?? "แอดมินขอให้แก้ไขนิยายเรื่องนี้"
              );
            } else {
              setErrorMessage(
                "ไม่พบ Ticket ที่รอแก้ไข (อาจถูกดำเนินการแล้ว หรือคุณส่งฉบับแก้ไขไปแล้วและรอแอดมินตรวจสอบ) จึงแสดงข้อมูลปัจจุบันของนิยายแทน"
              );
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "โหลดข้อมูลนิยายไม่สำเร็จ"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadNovel();
    return () => {
      cancelled = true;
    };
  }, [novelId, router, ticketId]);

  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleCoverChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMessage("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น");
      return;
    }
    if (file.size > MAX_COVER_SIZE_BYTES) {
      setErrorMessage("ขนาดไฟล์รูปปกต้องไม่เกิน 5 MB");
      return;
    }

    setCoverFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current || submitted) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!novel || !userId) return;

    const nextTitle = title.trim();
    const nextAuthor = authorLocked ? novel.author : author.trim() || null;
    const nextSynopsis = synopsis.trim() || null;
    if (
      !nextTitle ||
      nextTitle.length > 200 ||
      (nextAuthor?.length ?? 0) > 200 ||
      (nextSynopsis?.length ?? 0) > 20_000
    ) {
      setErrorMessage(
        "กรุณาตรวจสอบชื่อเรื่อง ผู้แต่ง และเรื่องย่อ (ชื่อเรื่อง/ผู้แต่งไม่เกิน 200 ตัวอักษร และเรื่องย่อไม่เกิน 20,000 ตัวอักษร)"
      );
      return;
    }

    if (!coverFile && !coverUrl?.trim()) {
      setErrorMessage("กรุณาเลือกภาพปกนิยายก่อนส่งคำขอ");
      return;
    }

    if (
      !coverFile &&
      nextTitle === novel.title &&
      nextAuthor === novel.author &&
      nextSynopsis === novel.synopsis &&
      coverUrl === novel.coverUrl
    ) {
      setErrorMessage("กรุณาแก้ไขข้อมูลอย่างน้อยหนึ่งรายการก่อนส่งคำขอ");
      return;
    }

    submitLockRef.current = true;
    setSaving(true);
    let uploadedCoverPath: string | null = null;
    try {
      // เคยส่งคำขอแก้ไขนิยายเรื่องนี้แล้วและยังรอตรวจ → ไม่ส่งซ้ำ (เช็กก่อนอัปโหลดปก)
      const duplicate = novelTicketId
        ? null
        : await findPendingDuplicateTicket(supabase, userId, {
            kind: "edit_novel",
            novelId: novel.id,
            novelTitle: novel.title,
            title: nextTitle,
            author: nextAuthor,
            coverUrl: null,
          } satisfies TicketRequest);
      if (duplicate) {
        setErrorMessage(duplicateTicketMessage(duplicate));
        return;
      }

      let nextCoverUrl = coverUrl;
      if (coverFile) {
        const extension =
          coverFile.type === "image/png"
            ? "png"
            : coverFile.type === "image/webp"
              ? "webp"
              : "jpg";
        uploadedCoverPath = `${userId}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 8)}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from(COVER_BUCKET)
          .upload(uploadedCoverPath, coverFile, {
            cacheControl: "3600",
            upsert: false,
            contentType: coverFile.type,
          });

        if (uploadError) {
          throw new Error(`อัปโหลดรูปปกไม่สำเร็จ: ${uploadError.message}`);
        }

        nextCoverUrl = supabase.storage
          .from(COVER_BUCKET)
          .getPublicUrl(uploadedCoverPath).data.publicUrl;
      }

      // นิยายที่ขอเผยแพร่แล้วถูกตีกลับ → อัปเดตนิยายและส่งเข้า Ticket publish_novel เดิม
      if (novelTicketId) {
        if (!nextCoverUrl?.trim()) throw new Error("กรุณาเลือกภาพปกนิยายก่อนส่ง");
        await resubmitChangesRequestedNovel(supabase, {
          ticketId: novelTicketId,
          title: nextTitle,
          author: nextAuthor,
          synopsis: nextSynopsis,
          coverUrl: nextCoverUrl,
        });
        setSubmitted(true);
        setSuccessMessage("ส่งฉบับแก้ไขให้แอดมินตรวจสอบอีกครั้งแล้ว");
        window.location.assign(
          new URL("/Profile?tab=tickets", window.location.origin).toString()
        );
        return;
      }

      const request = {
        kind: "edit_novel",
        novelId: novel.id,
        novelTitle: novel.title,
        title: nextTitle,
        author: nextAuthor,
        coverUrl: nextCoverUrl,
        synopsis: nextSynopsis,
      };
      const ticketTitle = `คำขอแก้ไขข้อมูลนิยาย: ${novel.title}`;
      // แอดมินขอให้แก้ไขไว้ → ส่งฉบับแก้ไขเข้า Ticket เดิม ไม่เปิดใหม่
      const resubmitted = await resubmitChangesRequestedTicket(
        supabase,
        request as TicketRequest,
        ticketTitle,
        editTicketId
      );
      if (resubmitted === "none") {
        const { error: ticketError } = await supabase.from("tickets").insert({
          user_id: userId,
          type: "general",
          target_id: null,
          title: ticketTitle,
          details: JSON.stringify(request),
          status: "pending",
        });

        if (ticketError) throw ticketError;
      }

      setSubmitted(true);
      setSuccessMessage("ส่งคำขอแก้ไขข้อมูลนิยายให้แอดมินตรวจสอบแล้ว");
      window.location.assign(
        new URL("/Profile?tab=tickets", window.location.origin).toString()
      );
    } catch (error) {
      if (uploadedCoverPath) {
        const { error: removeError } = await supabase.storage
          .from(COVER_BUCKET)
          .remove([uploadedCoverPath]);
        if (removeError) {
          console.error("Unable to clean up unsubmitted novel cover:", removeError);
        }
      }
      setErrorMessage(
        error instanceof Error ? error.message : "ส่งคำขอแก้ไขนิยายไม่สำเร็จ"
      );
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#1c2128] text-gray-200">
        กำลังโหลดข้อมูลนิยาย...
      </main>
    );
  }

  if (!novel) {
    return (
      <main className="min-h-screen bg-[#1c2128] px-4 py-8 text-gray-100">
        <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-red-800/60 bg-[#252b33] p-6">
          <p role="alert" className="text-sm text-red-200">
            {errorMessage || "ไม่สามารถเปิดหน้าแก้ไขนิยายได้"}
          </p>
          <Link
            href="/Profile?tab=novels"
            className="inline-flex rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500"
          >
            กลับไปนิยายของฉัน
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#1c2128] px-4 py-8 text-gray-100 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Link
              href="/Profile?tab=novels"
              className="text-sm text-orange-300 hover:underline"
            >
              ← กลับไปนิยายของฉัน
            </Link>
            <h1 className="mt-2 text-xl font-bold sm:text-2xl">
              แก้ไขข้อมูลนิยาย
            </h1>
            <p className="mt-1 text-sm text-gray-400">
              คำขอจะมีผลหลังจากแอดมินตรวจสอบและอนุมัติ
            </p>
          </div>
          <ThemeToggle variant="onDark" />
        </div>

        {revisionNote && (
          <div className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-100">
            <p className="font-semibold">แอดมินขอให้แก้ไข — ส่งเข้า Ticket เดิม</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{revisionNote}</p>
          </div>
        )}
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

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl sm:p-8"
        >
          <div className="flex flex-col items-center">
            <label
              htmlFor="novel-cover"
              className="mb-2 text-sm font-bold text-fg"
            >
              ภาพปกนิยาย <span className="text-danger">*</span>
            </label>
            <div className="relative flex h-64 w-48 items-center justify-center overflow-hidden rounded-lg border border-line-strong bg-cover shadow-inner">
              {previewUrl ? (
                <Image
                  src={previewUrl}
                  alt="ตัวอย่างภาพปกนิยาย"
                  fill
                  unoptimized
                  sizes="192px"
                  className="object-cover"
                />
              ) : (
                <span className="px-4 text-center text-xs text-muted">
                  ยังไม่มีภาพหน้าปก
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <label
                htmlFor="novel-cover"
                className="cursor-pointer rounded-md border border-line-strong px-3 py-1.5 text-xs font-semibold text-fg transition hover:bg-fg/10"
              >
                เลือกภาพปก
              </label>
              {(previewUrl || coverUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverFile(null);
                    setCoverUrl(null);
                    setPreviewUrl(null);
                    setErrorMessage(null);
                  }}
                  className="rounded-md border border-danger/60 px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-soft"
                >
                  ลบภาพปก
                </button>
              )}
            </div>
            <input
              id="novel-cover"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleCoverChange}
              className="sr-only"
            />
            <p className="mt-2 text-xs text-muted">
              JPG, PNG หรือ WEBP ขนาดไม่เกิน 5 MB
            </p>
            <p className="mt-1 text-center text-xs text-muted">
              แนะนำภาพแนวตั้งอัตราส่วน 3:4 เช่น 600 × 800 พิกเซล
              ภาพอัตราส่วนอื่นอาจถูกครอปให้พอดีกับกรอบปก
            </p>
          </div>

          <div>
            <label htmlFor="novel-title" className="mb-1 block text-sm font-bold">
              ชื่อเรื่อง <span className="text-danger">*</span>
            </label>
            <input
              id="novel-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="w-full rounded-lg border border-line-strong bg-field px-3.5 py-2.5 text-sm text-fg outline-none focus:border-brand"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="novel-author"
                className="mb-1 block text-sm font-bold"
              >
                ผู้แต่งต้นฉบับ
              </label>
              <input
                id="novel-author"
                type="text"
                maxLength={200}
                value={author}
                readOnly={authorLocked}
                onChange={(event) => setAuthor(event.target.value)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-sm outline-none ${
                  authorLocked
                    ? "cursor-not-allowed border-line bg-panel text-muted"
                    : "border-line-strong bg-field text-fg focus:border-brand"
                }`}
              />
              {isAiNovel && (
                <p className="mt-1 text-[11px] text-muted">
                  ล็อกอัตโนมัติสำหรับผลงานที่สร้างด้วย AI
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="novel-provider"
                className="mb-1 block text-sm font-bold"
              >
                นามปากกา
              </label>
              <input
                id="novel-provider"
                type="text"
                readOnly
                value={novel.providerName}
                className="w-full cursor-not-allowed rounded-lg border border-line bg-panel px-3.5 py-2.5 text-sm text-muted outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="novel-synopsis"
              className="mb-1 block text-sm font-bold"
            >
              เรื่องย่อ
            </label>
            <textarea
              id="novel-synopsis"
              rows={5}
              maxLength={20_000}
              value={synopsis}
              onChange={(event) => setSynopsis(event.target.value)}
              placeholder="เขียนเรื่องย่อหรือคำโปรยของนิยาย..."
              className="w-full resize-y rounded-lg border border-line-strong bg-field p-3.5 text-sm text-fg outline-none placeholder:text-muted focus:border-brand"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <Link
              href="/Profile?tab=novels"
              className="rounded-lg border border-line-strong px-4 py-2.5 text-sm font-semibold text-fg transition hover:bg-fg/10"
            >
              ยกเลิก
            </Link>
            <button
              type="submit"
              disabled={saving || submitted}
              className="rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-brand-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? "กำลังส่งคำขอ..."
                : submitted
                  ? "ส่งคำขอแล้ว"
                  : "ส่งคำขอแก้ไข"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

export default function EditNovelPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#1c2128] text-gray-200">
          กำลังโหลดข้อมูลนิยาย...
        </main>
      }
    >
      <EditNovelPageContent />
    </Suspense>
  );
}
