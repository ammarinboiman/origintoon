"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface ProviderItem {
  id: string;
  name: string;
}

export default function CreateNovelPage() {
  const router = useRouter();
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [providerId, setProviderId] = useState("");
  const [title, setTitle] = useState("");
  const [altTitlesRaw, setAltTitlesRaw] = useState("");
  const [author, setAuthor] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [status, setStatus] = useState<"ongoing" | "completed" | "dropped">("ongoing");
  const [isNsfw, setIsNsfw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/Login");
        return;
      }

      const { data } = await supabase
        .from("providers")
        .select("id, name")
        .eq("owner_id", user.id);

      if (data && data.length > 0) {
        setProviders(data);
        setProviderId(data[0].id);
      }
    };

    init();
  }, [router]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/Login");
      return;
    }

    const alternativeTitles = altTitlesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const { data: createdNovel, error } = await supabase
      .from("novels")
      .insert({
        provider_id: providerId || null,
        title: title.trim(),
        alternative_titles: alternativeTitles,
        author: author.trim() || null,
        synopsis: synopsis.trim() || null,
        cover_url: coverUrl.trim() || null,
        status,
        approval_status: "pending",
        is_nsfw: isNsfw,
      })
      .select("id")
      .single();

    if (error) {
      setErrorMsg(`สร้างนิยายไม่สำเร็จ: ${error.message}`);
      setSubmitting(false);
      return;
    }

    // สร้าง ticket ส่งคำขอให้แอดมินตรวจสอบ (ตามตาราง tickets)
    if (createdNovel?.id) {
      await supabase.from("tickets").insert({
        user_id: user.id,
        type: "publish_novel",
        target_id: createdNovel.id,
        title: `ขออนุมัติเผยแพร่นิยาย: ${title.trim()}`,
        details: synopsis.trim() || null,
        status: "pending",
      });
      router.push(`/Novels/${createdNovel.id}`);
    } else {
      router.push("/Profile");
    }
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-bold">สร้างเรื่องนิยายใหม่</h1>

      <form onSubmit={handleCreate} className="space-y-4 rounded-xl border p-6">
        <div>
          <label className="mb-1 block text-sm font-medium">ชื่อเรื่องหลัก *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">
            ชื่อเรื่องรอง (คั่นด้วยจุลภาค ,)
          </label>
          <input
            type="text"
            value={altTitlesRaw}
            onChange={(e) => setAltTitlesRaw(e.target.value)}
            placeholder="English Title, Japanese Title"
            className="w-full rounded-lg border px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">ผู้แต่งต้นฉบับ</label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="w-full rounded-lg border px-3 py-2"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">ค่ายแปล / นามปากกา</label>
            <select
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
              className="w-full rounded-lg border px-3 py-2"
            >
              <option value="">ไม่ระบุค่ายแปล</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">สถานะเรื่อง</label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "ongoing" | "completed" | "dropped")
              }
              className="w-full rounded-lg border px-3 py-2"
            >
              <option value="ongoing">กำลังดำเนินการ (ongoing)</option>
              <option value="completed">จบแล้ว (completed)</option>
              <option value="dropped">ดอง / หยุดแปล (dropped)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">ลิงก์รูปปก</label>
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">เรื่องย่อ</label>
          <textarea
            rows={4}
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            className="w-full rounded-lg border px-3 py-2"
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isNsfw}
            onChange={(e) => setIsNsfw(e.target.checked)}
          />
          เนื้อหาสำหรับผู้ใหญ่ (18+ / NSFW)
        </label>

        {errorMsg && <p className="text-sm text-red-600">{errorMsg}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-black px-5 py-2.5 text-white disabled:opacity-50"
        >
          {submitting ? "กำลังบันทึก..." : "สร้างนิยายและส่งคำขออนุมัติ"}
        </button>
      </form>
    </main>
  );
}