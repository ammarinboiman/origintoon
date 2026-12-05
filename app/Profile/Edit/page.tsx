"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { UserRound, Library, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import Footer from "@/components/Footer";

const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2MB

export default function EditProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [providerId, setProviderId] = useState<string | null>(null);
  const [providerName, setProviderName] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [bioDescription, setBioDescription] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/Login");
        return;
      }

      setUserId(user.id);
      setUserEmail(user.email ?? null);

      const [{ data: profileData, error: profileError }, { data: providerData, error: providerError }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("display_name, avatar_url")
            .eq("id", user.id)
            .maybeSingle(),
          supabase
            .from("providers")
            .select("id, name, description")
            .eq("owner_id", user.id)
            .order("id", { ascending: true })
            .limit(1)
            .maybeSingle(),
        ]);

      if (!profileError && profileData) {
        setDisplayName(profileData.display_name ?? "");
        setAvatarUrl(profileData.avatar_url ?? "");
        setPreviewUrl(profileData.avatar_url ?? null);
      }

      if (!providerError && providerData) {
        setProviderId(providerData.id ?? null);
        setProviderName(providerData.name ?? null);
        setBioDescription(providerData.description ?? "");
      } else {
        setBioDescription(
          "ยินดีต้อนรับเข้าสู่โปรไฟล์ของผมครับ มีนิยายที่อยากแบ่งปันให้ทุกคนได้อ่าน"
        );
      }

      setLoading(false);
    };

    loadProfile();
  }, [router]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessage(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setMessage({
        type: "error",
        text: "กรุณาเลือกไฟล์รูปภาพเท่านั้น (เช่น .jpg, .png, .webp)",
      });
      return;
    }

    if (file.size > MAX_AVATAR_SIZE) {
      setMessage({
        type: "error",
        text: "ขนาดไฟล์รูปภาพต้องไม่เกิน 2MB",
      });
      return;
    }

    setAvatarFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSaving(true);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    const currentUserId = userId || user?.id || null;
    const currentEmail = userEmail || user?.email || null;

    if (!currentUserId) {
      router.push("/Login");
      return;
    }

    let finalAvatarUrl = avatarUrl.trim() || null;

    if (avatarFile) {
      const rawExt = avatarFile.name.split(".").pop()?.toLowerCase() || "png";
      const safeExt = rawExt.replace(/[^a-z0-9]/g, "") || "png";
      const filePath = `${currentUserId}/avatar-${Date.now()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, avatarFile, {
          cacheControl: "3600",
          upsert: true,
        });

      if (uploadError) {
        setMessage({
          type: "error",
          text: `อัปโหลดรูปไม่สำเร็จ: ${uploadError.message}`,
        });
        setSaving(false);
        return;
      }

      const { data: publicData } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      finalAvatarUrl = publicData.publicUrl ?? null;
      setAvatarUrl(finalAvatarUrl ?? "");
      setAvatarFile(null);
    }

    const trimmedDisplayName = displayName.trim() || null;
    const trimmedDescription = bioDescription.trim() || null;

    const { error: profileError } = await supabase.from("profiles").upsert(
      {
        id: currentUserId,
        display_name: trimmedDisplayName,
        avatar_url: finalAvatarUrl,
      },
      { onConflict: "id" }
    );

    if (profileError) {
      setMessage({
        type: "error",
        text: `บันทึกไม่สำเร็จ: ${profileError.message}`,
      });
      setSaving(false);
      return;
    }

    const fallbackProviderName =
      trimmedDisplayName ||
      providerName?.trim() ||
      currentEmail?.split("@")[0] ||
      "สมาชิก";

    if (providerId) {
      const { error: providerUpdateError } = await supabase
        .from("providers")
        .update({
          name: fallbackProviderName,
          description: trimmedDescription,
        })
        .eq("id", providerId)
        .eq("owner_id", currentUserId);

      if (providerUpdateError) {
        setMessage({
          type: "error",
          text: `บันทึกโปรไฟล์นักเขียนไม่สำเร็จ: ${providerUpdateError.message}`,
        });
        setSaving(false);
        return;
      }
    } else {
      const { data: insertedProvider, error: providerInsertError } =
        await supabase
          .from("providers")
          .insert({
            owner_id: currentUserId,
            name: fallbackProviderName,
            description: trimmedDescription,
          })
          .select("id, name")
          .maybeSingle();

      if (providerInsertError) {
        setMessage({
          type: "error",
          text: `บันทึกโปรไฟล์นักเขียนไม่สำเร็จ: ${providerInsertError.message}`,
        });
        setSaving(false);
        return;
      }

      if (insertedProvider) {
        setProviderId(insertedProvider.id ?? null);
        setProviderName(insertedProvider.name ?? null);
      }
    }

    setPreviewUrl(finalAvatarUrl);
    setMessage({
      type: "success",
      text: "อัปเดตโปรไฟล์เรียบร้อยแล้ว",
    });
    router.refresh();
    setSaving(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#222830] text-white flex items-center justify-center">
        กำลังโหลดข้อมูลโปรไฟล์...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 sticky top-0 z-50">
        <div className="h-10 px-3 sm:px-6 grid grid-cols-3 items-center">
          <Link
            href="/Profile"
            aria-label="ข้อมูลสมาชิก"
            className="flex justify-start text-white hover:text-[#f97316] transition-colors"
          >
            <UserRound size={21} strokeWidth={2} />
          </Link>

          <Link
            href="/"
            aria-label="คลังนิยาย"
            className="flex justify-center text-white hover:text-[#f97316] transition-colors"
          >
            <Library size={21} strokeWidth={2.5} />
          </Link>

          <Link
            href="/messages"
            aria-label="ข้อความ"
            className="flex justify-end text-white hover:text-[#f97316] transition-colors"
          >
            <Mail size={21} strokeWidth={2.5} />
          </Link>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-xl px-4 py-10">
        <h1 className="mb-6 text-2xl font-bold">แก้ไขโปรไฟล์</h1>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-gray-600/70 bg-[#303a46] p-6"
        >
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 rounded-full bg-[#596675] flex items-center justify-center shrink-0 overflow-hidden">
              {previewUrl ? (
                <Image
                  src={previewUrl}
                  alt="ตัวอย่างรูปโปรไฟล์"
                  fill
                  loading="eager"
                  unoptimized
                  sizes="80px"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserRound size={38} className="text-white" />
              )}
            </div>
            <div className="text-xs text-gray-300">
              <p className="font-semibold text-sm text-white">รูปโปรไฟล์</p>
              <p className="mt-0.5">
                {avatarFile
                  ? `ไฟล์ที่เลือก: ${avatarFile.name}`
                  : "รองรับ JPG, PNG, WEBP ขนาดไม่เกิน 2MB"}
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-200">
              ชื่อที่แสดงผล
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="กรอกชื่อที่แสดงผล"
              className="w-full rounded-lg border border-gray-500/60 bg-[#222830] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-[#f97316]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-200">
              คำอธิบายโปรไฟล์นักเขียน
            </label>
            <textarea
              rows={4}
              value={bioDescription}
              onChange={(e) => setBioDescription(e.target.value)}
              placeholder="เขียนข้อความแนะนำตัว..."
              className="w-full rounded-lg border border-gray-500/60 bg-[#222830] px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-[#f97316]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-200">
              เลือกรูปโปรไฟล์
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="w-full rounded-lg border border-gray-500/60 bg-[#222830] px-3 py-2 text-sm text-gray-200 file:mr-3 file:rounded-md file:border-0 file:bg-[#0878df] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-blue-700"
            />
          </div>

          {message && (
            <p
              className={`rounded-lg px-3 py-2 text-sm ${
                message.type === "error"
                  ? "bg-red-900/50 text-red-200 border border-red-700/60"
                  : "bg-emerald-900/50 text-emerald-200 border border-emerald-700/60"
              }`}
            >
              {message.text}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0878df] hover:bg-blue-700 px-4 py-2 text-sm font-bold text-white transition disabled:opacity-50"
            >
              {saving ? "กำลังบันทึก..." : "บันทึกการเปลี่ยนแปลง"}
            </button>
            <button
              type="button"
              onClick={() => router.push("/Profile")}
              className="rounded-lg border border-gray-500/60 px-4 py-2 text-sm text-gray-200 hover:bg-[#3b4756] transition"
            >
              ยกเลิก
            </button>
          </div>
        </form>
      </main>

      <Footer />
    </div>
  );
}