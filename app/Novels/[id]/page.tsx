"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

interface NovelDetail {
  id: string;
  title: string;
  alternative_titles: string[] | null;
  synopsis: string | null;
  cover_url: string | null;
  author: string | null;
  status: string;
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

function NovelDetailContent() {
  const params = useParams<{ id: string }>();
  const novelId = params.id;

  const [novel, setNovel] = useState<NovelDetail | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);

      const {
        data: { user },
      } = await supabase.auth.getUser();
      setUserId(user?.id ?? null);

      const { data: novelData } = await supabase
        .from("novels")
        .select("*")
        .eq("id", novelId)
        .single();

      setNovel(novelData ?? null);

      const { data: chapterData } = await supabase
        .from("chapters")
        .select("id, chapter_number, title, views, published_at")
        .eq("novel_id", novelId)
        .order("chapter_number", { ascending: true });

      setChapters(chapterData ?? []);

      const { data: commentData } = await supabase
        .from("comments")
        .select("id, content, created_at, user_id")
        .eq("novel_id", novelId)
        .is("chapter_id", null)
        .order("created_at", { ascending: false });

      setComments(commentData ?? []);

      if (user) {
        const { data: bm } = await supabase
          .from("bookmarks")
          .select("novel_id")
          .eq("user_id", user.id)
          .eq("novel_id", novelId)
          .maybeSingle();
        setIsBookmarked(Boolean(bm));
      } else {
        setIsBookmarked(false);
      }

      setLoading(false);
    };

    if (novelId) fetchData();
  }, [novelId]);

  const toggleBookmark = async () => {
    if (!userId || !novelId) return;
    if (isBookmarked) {
      await supabase
        .from("bookmarks")
        .delete()
        .eq("user_id", userId)
        .eq("novel_id", novelId);
      setIsBookmarked(false);
    } else {
      await supabase
        .from("bookmarks")
        .insert({ user_id: userId, novel_id: novelId });
      setIsBookmarked(true);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !novelId || !newComment.trim()) return;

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

    if (!error && data) {
      setComments((prev) => [data, ...prev]);
      setNewComment("");
    }
  };

  if (loading) {
    return <div className="p-8 text-center">กำลังโหลดข้อมูลนิยาย...</div>;
  }

  if (!novel) {
    return <div className="p-8 text-center">ไม่พบเรื่องนิยายนี้</div>;
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 space-y-8">
      <section className="flex flex-col gap-6 rounded-xl border p-6 sm:flex-row">
        {novel.cover_url && (
          <img
            src={novel.cover_url}
            alt={novel.title}
            className="h-60 w-40 rounded-lg object-cover"
          />
        )}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{novel.title}</h1>
            {novel.is_nsfw && (
              <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                18+
              </span>
            )}
            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">
              {novel.status}
            </span>
          </div>

          {novel.author && (
            <p className="text-sm text-gray-600">ผู้แต่ง: {novel.author}</p>
          )}
          <p className="text-sm text-gray-600">
            ยอดเข้าชมรวม: {novel.views_total}
          </p>
          <p className="text-sm leading-relaxed">
            {novel.synopsis || "ไม่มีเรื่องย่อ"}
          </p>

          {userId && (
            <button
              type="button"
              onClick={toggleBookmark}
              className="rounded-lg border px-4 py-2 text-sm font-medium"
            >
              {isBookmarked
                ? "นำออกจากชั้นหนังสือแล้ว (กดเพื่อลบ)"
                : "+ เพิ่มเข้าชั้นหนังสือ"}
            </button>
          )}
        </div>
      </section>

      <section className="rounded-xl border p-6">
        <h2 className="mb-4 text-xl font-semibold">
          รายการตอน ({chapters.length})
        </h2>
        {chapters.length === 0 ? (
          <p className="text-sm text-gray-500">ยังไม่มีตอนที่เผยแพร่</p>
        ) : (
          <ul className="divide-y">
            {chapters.map((ch) => (
              <li
                key={ch.id}
                className="flex items-center justify-between py-3"
              >
                <Link
                  href={`/Novels/${novel.id}/Chapters/${ch.chapter_number}`}
                  className="font-medium hover:underline"
                >
                  ตอนที่ {ch.chapter_number}{" "}
                  {ch.title ? `- ${ch.title}` : ""}
                </Link>
                <span className="text-xs text-gray-500">วิว {ch.views}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border p-6 space-y-4">
        <h2 className="text-xl font-semibold">ความคิดเห็น</h2>

        {userId ? (
          <form onSubmit={handleAddComment} className="space-y-2">
            <textarea
              rows={3}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="แสดงความคิดเห็นเกี่ยวกับเรื่องนี้..."
              className="w-full rounded-lg border p-3"
            />
            <button
              type="submit"
              className="rounded-lg bg-black px-4 py-2 text-sm text-white"
            >
              ส่งคอมเมนต์
            </button>
          </form>
        ) : (
          <p className="text-sm text-gray-500">
            กรุณา{" "}
            <Link href="/Login" className="underline">
              เข้าสู่ระบบ
            </Link>{" "}
            เพื่อแสดงความคิดเห็น
          </p>
        )}

        <div className="space-y-3 pt-2">
          {comments.map((c) => (
            <div key={c.id} className="rounded-lg bg-gray-50 p-3 text-sm">
              <p>{c.content}</p>
              <span className="text-xs text-gray-400">
                {new Date(c.created_at).toLocaleString("th-TH")}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

export default function NovelDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center">กำลังโหลดข้อมูลนิยาย...</div>
      }
    >
      <NovelDetailContent />
    </Suspense>
  );
}