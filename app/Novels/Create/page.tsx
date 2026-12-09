"use client";

import React, { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Library, Mail, UserRound } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface ProviderOption {
  id: string;
  name: string;
}

const COVER_BUCKET = "covers";
const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

function CreateNovelNavbar() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-gray-600/70 bg-[#1e2227]/95">
      <nav
        aria-label="เมนูหลัก"
        className="grid h-10 grid-cols-3 items-center px-3 sm:px-6"
      >
        <Link
          href="/Profile"
          aria-label="ข้อมูลสมาชิก"
          className="flex justify-start text-white transition-colors hover:text-[#f97316]"
        >
          <UserRound size={21} fill="white" strokeWidth={2} />
        </Link>

        <Link
          href="/"
          aria-label="คลังนิยาย"
          className="flex justify-center text-white transition-colors hover:text-[#f97316]"
        >
          <Library size={21} strokeWidth={2.5} />
        </Link>

        <Link
          href="/messages"
          aria-label="ข้อความ"
          className="flex justify-end text-white transition-colors hover:text-[#f97316]"
        >
          <Mail size={21} strokeWidth={2.5} />
        </Link>
      </nav>
    </header>
  );
}

export default function CreateNovelPage() {
  const router = useRouter();

  const [userId, setUserId] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ฟิลด์ตรงตามตาราง novels
  const [coverUrl, setCoverUrl] = useState("");
  const [coverStoragePath, setCoverStoragePath] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [providerId, setProviderId] = useState("");
  const [status, setStatus] = useState<"ongoing" | "completed">("ongoing");
  const [synopsis, setSynopsis] = useState("");
  const [isNsfw, setIsNsfw] = useState(false);

  useEffect(() => {
    const init = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/Login");
        return;
      }

      setUserId(user.id);

      // ดึงเฉพาะนามปากกาที่เป็นของ user คนนี้เท่านั้น
      const { data: providerData, error: providerError } = await supabase
        .from("providers")
        .select("id, name")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true });

      if (providerError) {
        setErrorMsg(providerError.message);
      }

      const list = providerData ?? [];
      setProviders(list);
      if (list.length > 0) {
        setProviderId(list[0].id);
      }

      setLoading(false);
    };

    init();
  }, [router]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleCoverFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;

    setErrorMsg(null);

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น");
      return;
    }

    if (file.size > MAX_COVER_SIZE_BYTES) {
      setErrorMsg("ขนาดไฟล์รูปปกต้องไม่เกิน 5 MB");
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPreviewUrl(localPreview);
    setUploadingCover(true);

    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const filePath = `${userId}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(COVER_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      setErrorMsg(`อัปโหลดรูปปกไม่สำเร็จ: ${uploadError.message}`);
      setUploadingCover(false);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from(COVER_BUCKET)
      .getPublicUrl(filePath);

    setCoverUrl(publicUrlData.publicUrl);
    setCoverStoragePath(filePath);
    setPreviewUrl(publicUrlData.publicUrl);
    setUploadingCover(false);
  };

  const handleRemoveCover = async () => {
    if (uploadingCover) return;

    setErrorMsg(null);
    if (coverStoragePath) {
      setUploadingCover(true);
      const { error } = await supabase.storage
        .from(COVER_BUCKET)
        .remove([coverStoragePath]);
      setUploadingCover(false);
      if (error) {
        setErrorMsg(`ลบภาพปกไม่สำเร็จ: ${error.message}`);
        return;
      }
    }

    setCoverUrl("");
    setCoverStoragePath(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!userId) return;
    if (uploadingCover) {
      setErrorMsg("กรุณารอให้อัปโหลดรูปปกเสร็จก่อน");
      return;
    }
    if (!coverUrl.trim()) {
      setErrorMsg("กรุณาเลือกภาพปกนิยาย");
      return;
    }
    if (!title.trim()) {
      setErrorMsg("กรุณากรอกชื่อเรื่องหลัก");
      return;
    }

    // ตรวจสอบซ้ำว่า provider ที่เลือกเป็นของ userId จริง
    const validProvider = providers.find((p) => p.id === providerId);
    if (!validProvider) {
      setErrorMsg("กรุณาเลือกนามปากกาของคุณให้ถูกต้อง");
      return;
    }

    setSubmitting(true);

    // บังคับ approval_status = "pending" เสมอ
    const { data: createdNovel, error: novelError } = await supabase
      .from("novels")
      .insert({
        provider_id: validProvider.id,
        title: title.trim(),
        alternative_titles: [],
        synopsis: synopsis.trim() || null,
        cover_url: coverUrl.trim() || null,
        author: author.trim() || null,
        status,
        approval_status: "pending",
        is_nsfw: isNsfw,
      })
      .select("id, title")
      .single();

    if (novelError || !createdNovel) {
      setErrorMsg(novelError?.message || "ไม่สามารถสร้างเรื่องนิยายได้");
      setSubmitting(false);
      return;
    }

    // สร้างคำขออนุมัติในตาราง tickets
    const { error: ticketError } = await supabase.from("tickets").insert({
      user_id: userId,
      type: "publish_novel",
      target_id: createdNovel.id,
      title: `ขออนุมัติเผยแพร่นิยาย: ${createdNovel.title}`,
      details: `นามปากกา: ${validProvider.name}`,
      status: "pending",
    });
    if (ticketError) {
      console.error("Failed to create novel approval ticket:", ticketError);
    }

    flushSync(() => {
      setCoverUrl("");
      setCoverStoragePath(null);
      setPreviewUrl(null);
      setTitle("");
      setAuthor("");
      setProviderId(providers[0]?.id ?? "");
      setStatus("ongoing");
      setSynopsis("");
      setIsNsfw(false);
      setErrorMsg(null);
      setSubmitting(false);
    });
    router.push("/Profile?novelCreated=1");
  };

  const activeImageSrc = previewUrl || (coverUrl.trim() ? coverUrl.trim() : null);

  if (loading) {
    return (
      <>
        <CreateNovelNavbar />
        <main className="flex min-h-[calc(100vh-2.5rem)] items-center justify-center bg-[#1c2128] text-gray-200">
          กำลังโหลดข้อมูล...
        </main>
      </>
    );
  }

  return (
    <>
      <CreateNovelNavbar />
      <main className="min-h-[calc(100vh-2.5rem)] bg-[#1c2128] px-4 py-10">
        <div className="mx-auto max-w-2xl rounded-2xl bg-[#d3d5d8] p-6 text-gray-900 shadow-xl sm:p-10">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">
              สร้างเรื่องนิยายใหม่
            </h1>
            <span className="rounded-md border border-blue-500 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              เรื่องใหม่
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
          {/* ส่วนอัปโหลดและพรีวิวหน้าปกแนวตั้งตาม mockup */}
          <div className="flex flex-col items-center">
            <label
              htmlFor="novel-cover"
              className="mb-2 text-sm font-bold text-blue-700"
            >
              ภาพปกนิยาย <span className="text-red-600">*</span>
            </label>

            <div className="relative flex h-64 w-48 items-center justify-center overflow-hidden rounded-lg border border-gray-300 bg-white shadow-inner">
              {activeImageSrc ? (
                <Image
                  src={activeImageSrc}
                  alt="ตัวอย่างหน้าปกนิยาย"
                  fill
                  unoptimized
                  sizes="192px"
                  className="object-cover"
                  onError={() => {
                    if (!previewUrl?.startsWith("blob:")) {
                      setCoverUrl("");
                    }
                  }}
                />
              ) : (
                <span className="px-4 text-center text-xs text-gray-400">
                  ยังไม่มีภาพหน้าปก
                  <br />
                  (JPG, PNG, WEBP)
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <label
                htmlFor="novel-cover"
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-white shadow transition ${
                  uploadingCover
                    ? "bg-gray-400"
                    : "bg-gray-600 hover:bg-gray-700"
                }`}
              >
                {uploadingCover ? "กำลังอัปโหลด..." : "เลือกภาพปก"}
              </label>
              <button
                type="button"
                onClick={() => void handleRemoveCover()}
                disabled={
                  uploadingCover || (!previewUrl && !coverUrl.trim())
                }
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                ลบภาพปก
              </button>
            </div>
            <input
              id="novel-cover"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleCoverFileChange}
              disabled={uploadingCover}
              className="sr-only"
            />
            <p className="mt-2 text-xs text-gray-600">
              JPG, PNG หรือ WEBP ขนาดไม่เกิน 5 MB
            </p>
            <p className="mt-1 text-center text-xs text-gray-600">
              แนะนำภาพแนวตั้งอัตราส่วน 3:4 เช่น 600 × 800 พิกเซล
              ภาพอัตราส่วนอื่นอาจถูกครอปให้พอดีกับกรอบปก
            </p>

          </div>

          {/* ชื่อเรื่องหลัก */}
          <div>
            <label className="block text-sm font-bold mb-1">
              ชื่อเรื่องหลัก <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="กรอกชื่อเรื่องหลัก"
              className="w-full rounded-lg bg-white px-3.5 py-2.5 text-sm text-gray-900 border border-gray-300 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* ผู้แต่งต้นฉบับ & นามปากกา */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-bold mb-1">
                ผู้แต่งต้นฉบับ
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="ชื่อผู้แต่งต้นฉบับ"
                className="w-full rounded-lg bg-white px-3.5 py-2.5 text-sm text-gray-900 border border-gray-300 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-bold mb-1">
                นามปากกา
              </label>
              {providers.length === 1 ? (
                <p className="w-full rounded-lg bg-white px-3.5 py-2.5 text-sm text-gray-900 border border-gray-300">
                  {providers[0].name}
                </p>
              ) : (
                <select
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  className="w-full rounded-lg bg-white px-3.5 py-2.5 text-sm text-gray-900 border border-gray-300 focus:border-blue-500 focus:outline-none"
                >
                  {providers.length === 0 ? (
                    <option value="">ไม่พบนามปากกาของบัญชีนี้</option>
                  ) : (
                    providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>
          </div>

          {/* สถานะเรื่อง */}
          <div>
            <label className="block text-sm font-bold mb-1">สถานะเรื่อง</label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "ongoing" | "completed")
              }
              className="w-full rounded-lg bg-white px-3.5 py-2.5 text-sm text-gray-900 border border-gray-300 focus:border-blue-500 focus:outline-none"
            >
              <option value="ongoing">กำลังดำเนินการ (ongoing)</option>
              <option value="completed">จบแล้ว (completed)</option>
            </select>
          </div>

          {/* เรื่องย่อ */}
          <div>
            <label className="block text-sm font-bold mb-1">เรื่องย่อ</label>
            <textarea
              rows={5}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="เขียนเรื่องย่อหรือคำโปรยของนิยาย..."
              className="w-full rounded-lg bg-white p-3.5 text-sm text-gray-900 border border-gray-300 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* เนื้อหาสำหรับผู้ใหญ่ (18+) */}
          <label className="flex items-center gap-2 text-sm font-medium text-gray-800 cursor-pointer">
            <input
              type="checkbox"
              checked={isNsfw}
              onChange={(e) => setIsNsfw(e.target.checked)}
              className="h-4 w-4 rounded border-gray-400 text-blue-600 focus:ring-blue-500"
            />
            เนื้อหาสำหรับผู้ใหญ่ (18+ / NSFW)
          </label>

          {errorMsg && (
            <p className="rounded-lg bg-red-100 px-3 py-2 text-xs font-medium text-red-700">
              {errorMsg}
            </p>
          )}

          {/* ปุ่มยืนยันสีน้ำเงินตาม mockup */}
          <div className="pt-2 flex justify-center">
            <button
              type="submit"
              disabled={submitting || uploadingCover || providers.length === 0}
              className="w-full sm:w-64 rounded-lg bg-[#0070e0] hover:bg-[#005bb5] disabled:bg-gray-400 px-6 py-3 text-base font-bold text-white shadow transition"
            >
              {submitting ? "กำลังบันทึก..." : "ยืนยันส่งคำขออนุมัติ"}
            </button>
          </div>
          </form>
        </div>
      </main>
    </>
  );
}