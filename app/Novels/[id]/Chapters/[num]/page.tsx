"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface ChapterData {
  id: string;
  novel_id: string;
  chapter_number: number;
  title: string | null;
  content: string;
  views: number;
}

function ReadChapterPageContent() {
  const params = useParams<{ id: string; num: string }>();
  const novelId = params.id;
  const chapterNum = Number(params.num);

  const [chapter, setChapter] = useState<ChapterData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadChapter = async () => {
      if (!novelId || Number.isNaN(chapterNum)) {
        setLoading(false);
        return;
      }

      const { data } = await supabase
        .from("chapters")
        .select("id, novel_id, chapter_number, title, content, views")
        .eq("novel_id", novelId)
        .eq("chapter_number", chapterNum)
        .single();

      if (data) {
        setChapter(data);

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          await supabase.from("reading_history").upsert({
            user_id: user.id,
            novel_id: novelId,
            last_chapter_id: data.id,
            updated_at: new Date().toISOString(),
          });
        }
      }

      setLoading(false);
    };

    loadChapter();
  }, [novelId, chapterNum]);

  if (loading) return <div className="p-8 text-center">กำลังโหลดเนื้อหาตอน...</div>;
  if (!chapter) return <div className="p-8 text-center">ไม่พบตอนที่ต้องการอ่าน</div>;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <Link href={`/Novels/${novelId}`} className="text-sm text-blue-600 hover:underline">
            ← กลับหน้าหลักของเรื่อง
          </Link>
          <h1 className="mt-1 text-2xl font-bold">
            ตอนที่ {chapter.chapter_number} {chapter.title ? `- ${chapter.title}` : ""}
          </h1>
        </div>
        <span className="text-xs text-gray-500">วิว {chapter.views}</span>
      </div>

      <article className="whitespace-pre-line text-base leading-8">
        {chapter.content}
      </article>
    </main>
  );
}

export default function ReadChapterPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-center">กำลังโหลดเนื้อหาตอน...</div>}
    >
      <ReadChapterPageContent />
    </Suspense>
  );
}