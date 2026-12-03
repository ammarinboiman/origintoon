"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Shield,
  BookOpen,
  Users,
  MessageSquareWarning,
  Ticket,
  CheckCircle2,
  XCircle,
  Trash2,
  ExternalLink,
  LogOut,
  Search,
  Send,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

type RoleType = "reader" | "translator" | "admin";
type ApprovalStatus = "pending" | "approved" | "rejected";

interface ProfileRow {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: RoleType;
  created_at: string;
}

interface NovelRow {
  id: string;
  provider_id: string | null;
  title: string;
  author: string | null;
  synopsis: string | null;
  cover_url: string | null;
  status: string;
  approval_status: ApprovalStatus;
  is_nsfw: boolean;
  created_at: string;
  providers: {
    name: string;
    owner_id: string;
  } | null;
}

interface ChapterRow {
  id: string;
  novel_id: string;
  chapter_number: number;
  title: string | null;
  approval_status: ApprovalStatus;
  views: number;
  published_at: string;
  novels: {
    title: string;
  } | null;
}

interface TicketRow {
  id: string;
  user_id: string;
  type: string;
  target_id: string | null;
  title: string;
  details: string | null;
  status: ApprovalStatus;
  admin_note: string | null;
  created_at: string;
  profiles: {
    display_name: string | null;
  } | null;
}

interface CommentRow {
  id: string;
  user_id: string;
  novel_id: string;
  content: string;
  created_at: string;
  profiles: {
    display_name: string | null;
  } | null;
  novels: {
    title: string;
  } | null;
}

interface AdminDashboardData {
  novels: NovelRow[];
  chapters: ChapterRow[];
  tickets: TicketRow[];
  comments: CommentRow[];
  users: ProfileRow[];
}

type ActionModalState =
  | {
      mode: "reject_novel";
      novel: NovelRow;
    }
  | {
      mode: "reject_chapter";
      chapter: ChapterRow;
    }
  | {
      mode: "delete_chapter";
      chapter: ChapterRow;
    }
  | {
      mode: "delete_novel";
      novel: NovelRow;
    }
  | {
      mode: "delete_comment";
      comment: CommentRow;
    }
  | null;

export default function AdminDashboardPage() {
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<
    "novels" | "chapters" | "tickets" | "comments" | "users"
  >("novels");

  const [novels, setNovels] = useState<NovelRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [users, setUsers] = useState<ProfileRow[]>([]);

  const [novelFilter, setNovelFilter] = useState<"all" | ApprovalStatus>("pending");
  const [chapterFilter, setChapterFilter] =
    useState<"all" | ApprovalStatus>("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal กรอกเหตุผลส่งข้อความทางเดียวจากแอดมิน
  const [actionModal, setActionModal] = useState<ActionModalState>(null);
  const [reasonNote, setReasonNote] = useState("");

  const requestAdminApi = useCallback(
    async <T,>(body?: Record<string, unknown>): Promise<T> => {
      const response = await fetch("/api/admin/data", {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });

      let result: { message?: string } | null = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (response.status === 401) {
        router.replace("/Login?admin_required=1");
        throw new Error("รหัสผ่านผู้ดูแลระบบหมดอายุ กรุณายืนยันอีกครั้ง");
      }
      if (!response.ok) {
        throw new Error(result?.message || "ไม่สามารถดำเนินการได้");
      }

      return result as T;
    },
    [router]
  );

  // 2. โหลดข้อมูลทั้งหมดสำหรับหลังบ้าน
  const fetchAllAdminData = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await requestAdminApi<AdminDashboardData>();
      setNovels(data.novels);
      setChapters(data.chapters);
      setTickets(data.tickets);
      setComments(data.comments);
      setUsers(data.users);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? `โหลดข้อมูลไม่สำเร็จ: ${err.message}`
            : "เกิดข้อผิดพลาดในการโหลดข้อมูล",
      });
    } finally {
      setLoadingData(false);
      setAuthChecking(false);
    }
  }, [requestAdminApi]);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => {
      void fetchAllAdminData();
    }, 0);

    return () => window.clearTimeout(loadTimer);
  }, [fetchAllAdminData]);

  // อนุมัตินิยาย
  const handleApproveNovel = async (novel: NovelRow) => {
    setFeedback(null);
    setBusyId(novel.id);

    try {
      await requestAdminApi({
        action: "approve_novel",
        novelId: novel.id,
      });

      setFeedback({
        type: "success",
        text: `อนุมัติเรื่อง "${novel.title}" เรียบร้อยแล้ว`,
      });
      await fetchAllAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "อนุมัติไม่สำเร็จ",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveChapter = async (chapter: ChapterRow) => {
    setFeedback(null);
    setBusyId(chapter.id);

    try {
      await requestAdminApi({
        action: "approve_chapter",
        chapterId: chapter.id,
      });

      setFeedback({
        type: "success",
        text: `อนุมัติตอนที่ ${chapter.chapter_number} เรียบร้อยแล้ว`,
      });
      await fetchAllAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "อนุมัติตอนไม่สำเร็จ",
      });
    } finally {
      setBusyId(null);
    }
  };

  // ยืนยันการไม่อนุมัติ / ลบนิยาย / ลบคอมเมนต์ พร้อมเหตุผล
  const handleConfirmActionWithNote = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!actionModal) return;

    const trimmedNote = reasonNote.trim();
    if (!trimmedNote) {
      setFeedback({
        type: "error",
        text: "กรุณาระบุเหตุผลเพื่อส่งแจ้งเตือนไปยังผู้ใช้งาน",
      });
      return;
    }

    setFeedback(null);
    const targetId =
      actionModal.mode === "reject_novel" ||
      actionModal.mode === "delete_novel"
        ? actionModal.novel.id
        : actionModal.mode === "reject_chapter" ||
            actionModal.mode === "delete_chapter"
          ? actionModal.chapter.id
          : actionModal.comment.id;
    setBusyId(targetId);

    try {
      if (actionModal.mode === "reject_novel") {
        await requestAdminApi({
          action: "reject_novel",
          novelId: actionModal.novel.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ปฏิเสธเรื่อง "${actionModal.novel.title}" และส่งเหตุผลให้นักเขียนแล้ว`,
        });
      } else if (actionModal.mode === "reject_chapter") {
        await requestAdminApi({
          action: "reject_chapter",
          chapterId: actionModal.chapter.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ไม่อนุมัติตอนที่ ${actionModal.chapter.chapter_number} และแจ้งเหตุผลให้เจ้าของเรื่องแล้ว`,
        });
      } else if (actionModal.mode === "delete_chapter") {
        await requestAdminApi({
          action: "delete_chapter",
          chapterId: actionModal.chapter.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ลบตอนที่ ${actionModal.chapter.chapter_number} และแจ้งเจ้าของเรื่องแล้ว`,
        });
      } else if (actionModal.mode === "delete_novel") {
        await requestAdminApi({
          action: "delete_novel",
          novelId: actionModal.novel.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ลบเรื่อง "${actionModal.novel.title}" และส่งข้อความแจ้งเตือนเจ้าของผลงานแล้ว`,
        });
      } else {
        await requestAdminApi({
          action: "delete_comment",
          commentId: actionModal.comment.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: "ลบความคิดเห็นที่ไม่เหมาะสมและส่งแจ้งเตือนผู้ใช้แล้ว",
        });
      }

      setActionModal(null);
      setReasonNote("");
      await fetchAllAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#181c22] text-white flex items-center justify-center">
        <p className="text-sm text-gray-300">กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...</p>
      </div>
    );
  }

  const pendingNovelsCount = novels.filter(
    (n) => n.approval_status === "pending"
  ).length;
  const pendingChaptersCount = chapters.filter(
    (chapter) => chapter.approval_status === "pending"
  ).length;
  const pendingTicketsCount = tickets.filter(
    (t) => t.status === "pending"
  ).length;

  const filteredNovels = novels.filter((n) => {
    const matchStatus =
      novelFilter === "all" || n.approval_status === novelFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      n.title.toLowerCase().includes(q) ||
      (n.providers?.name || "").toLowerCase().includes(q);
    return matchStatus && matchQuery;
  });

  const filteredChapters = chapters.filter((chapter) => {
    const matchStatus =
      chapterFilter === "all" ||
      chapter.approval_status === chapterFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      (chapter.novels?.title || "").toLowerCase().includes(q) ||
      `ตอนที่ ${chapter.chapter_number} ${chapter.title || ""}`
        .toLowerCase()
        .includes(q);
    return matchStatus && matchQuery;
  });

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.display_name || "").toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-[#181c22] text-white font-sans">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#1e2227]/95 backdrop-blur border-b border-gray-700/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 text-[#f97316]" />
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight">
                Origin<span className="text-[#FFEBCD]">TOON</span>{" "}
                <span className="text-[#f97316]">ADMIN</span>
              </h1>
              <p className="text-[11px] text-gray-400">
                ระบบจัดการอนุมัตินิยาย สมาชิก และข้อความแจ้งเตือน
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="px-3 py-1.5 rounded-md bg-[#2a303a] hover:bg-[#353d49] text-xs font-semibold text-gray-200 transition"
            >
              กลับหน้าหลัก
            </Link>
            <button
              type="button"
              onClick={async () => {
                try {
                  const response = await fetch("/api/admin/logout", {
                    method: "POST",
                  });
                  if (!response.ok) {
                    throw new Error("ออกจากระบบผู้ดูแลระบบไม่สำเร็จ");
                  }

                  const {
                    data: { session },
                    error: sessionError,
                  } = await supabase.auth.getSession();
                  if (sessionError) throw sessionError;
                  if (session) {
                    const { error } = await supabase.auth.signOut();
                    if (error) throw error;
                  }
                  router.replace("/Login");
                } catch (error) {
                  setFeedback({
                    type: "error",
                    text:
                      error instanceof Error
                        ? error.message
                        : "ออกจากระบบไม่สำเร็จ",
                  });
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-950/70 hover:bg-red-900 border border-red-800 text-xs font-semibold text-red-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* สรุปตัวเลขสำคัญ */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">นิยายรออนุมัติ</p>
            <p className="text-2xl font-extrabold text-[#f97316] mt-1">
              {pendingNovelsCount}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">ตอนรออนุมัติ</p>
            <p className="text-2xl font-extrabold text-amber-400 mt-1">
              {pendingChaptersCount}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">นิยายทั้งหมดในระบบ</p>
            <p className="text-2xl font-extrabold text-white mt-1">
              {novels.length}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">คำขอ / Tickets ค้างตรวจ</p>
            <p className="text-2xl font-extrabold text-amber-400 mt-1">
              {pendingTicketsCount}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">สมาชิกทั้งหมด</p>
            <p className="text-2xl font-extrabold text-sky-400 mt-1">
              {users.length}
            </p>
          </div>
        </section>

        {/* แถบแจ้งเตือนผลลัพธ์ */}
        {feedback && (
          <div
            role="status"
            className={`rounded-lg px-4 py-3 text-sm border flex items-center justify-between ${
              feedback.type === "success"
                ? "bg-green-950/60 border-green-700 text-green-200"
                : "bg-red-950/60 border-red-700 text-red-200"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline opacity-80 hover:opacity-100"
            >
              ปิด
            </button>
          </div>
        )}

        {/* แถบเลือกเมนูจัดการ + ช่องค้นหา */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#1e2530] border border-gray-700/70 rounded-xl p-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("novels")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                activeTab === "novels"
                  ? "bg-[#f97316] text-white"
                  : "bg-[#27303f] text-gray-300 hover:text-white"
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>อนุมัติ / ลบนิยาย ({pendingNovelsCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("chapters")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                activeTab === "chapters"
                  ? "bg-[#f97316] text-white"
                  : "bg-[#27303f] text-gray-300 hover:text-white"
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>อนุมัติ / จัดการตอน ({pendingChaptersCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("tickets")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                activeTab === "tickets"
                  ? "bg-[#f97316] text-white"
                  : "bg-[#27303f] text-gray-300 hover:text-white"
              }`}
            >
              <Ticket className="w-4 h-4" />
              <span>ประวัติคำขอ / แจ้งเตือน ({tickets.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("comments")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                activeTab === "comments"
                  ? "bg-[#f97316] text-white"
                  : "bg-[#27303f] text-gray-300 hover:text-white"
              }`}
            >
              <MessageSquareWarning className="w-4 h-4" />
              <span>จัดการคอมเมนต์ ({comments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("users")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                activeTab === "users"
                  ? "bg-[#f97316] text-white"
                  : "bg-[#27303f] text-gray-300 hover:text-white"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>จัดการผู้ใช้ & Role ({users.length})</span>
            </button>
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อเรื่อง / ตอน / สมาชิก..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#14181f] border border-gray-600 text-xs sm:text-sm text-white outline-none focus:border-[#f97316]"
            />
          </div>
        </section>

        {/* เนื้อหาแต่ละแท็บ */}
        {loadingData ? (
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-10 text-center text-sm text-gray-400">
            กำลังโหลดข้อมูลจากฐานข้อมูล...
          </div>
        ) : (
          <>
            {/* แท็บ 1: อนุมัติ / จัดการนิยาย */}
            {activeTab === "novels" && (
              <section className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: "pending", label: "รออนุมัติ (pending)" },
                      { key: "approved", label: "อนุมัติแล้ว (approved)" },
                      { key: "rejected", label: "ไม่อนุมัติ (rejected)" },
                      { key: "all", label: "ทั้งหมด" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setNovelFilter(item.key)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        novelFilter === item.key
                          ? "bg-orange-500/20 border-[#f97316] text-[#f97316]"
                          : "bg-[#1e2530] border-gray-700 text-gray-300 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {filteredNovels.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ไม่พบรายการนิยายในหมวดนี้
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredNovels.map((novel) => (
                      <div
                        key={novel.id}
                        className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                                novel.approval_status === "approved"
                                  ? "bg-green-950 text-green-300 border border-green-700"
                                  : novel.approval_status === "rejected"
                                  ? "bg-red-950 text-red-300 border border-red-700"
                                  : "bg-amber-950 text-amber-300 border border-amber-700"
                              }`}
                            >
                              {novel.approval_status}
                            </span>
                            {novel.is_nsfw && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-pink-950 text-pink-300 border border-pink-700">
                                18+
                              </span>
                            )}
                            <h2 className="text-base font-bold text-white">
                              {novel.title}
                            </h2>
                          </div>

                          <p className="text-xs text-gray-300">
                            นามปากกา/ผู้เขียน:{" "}
                            <span className="font-semibold text-[#FFEBCD]">
                              {novel.providers?.name || novel.author || "ไม่ระบุ"}
                            </span>{" "}
                            • ส่งเมื่อ{" "}
                            {new Date(novel.created_at).toLocaleString("th-TH")}
                          </p>

                          {novel.synopsis && (
                            <p className="text-xs text-gray-400 line-clamp-2 max-w-3xl">
                              {novel.synopsis}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Link
                            href={`/Novels/${novel.id}?preview=1`}
                            target="_blank"
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2a3342] hover:bg-[#364154] text-xs font-semibold text-gray-200 transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>ดูหน้าเรื่อง</span>
                          </Link>

                          {novel.approval_status !== "approved" && (
                            <button
                              type="button"
                              disabled={busyId === novel.id}
                              onClick={() => handleApproveNovel(novel)}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>อนุมัติ</span>
                            </button>
                          )}

                          {novel.approval_status !== "rejected" && (
                            <button
                              type="button"
                              disabled={busyId === novel.id}
                              onClick={() => {
                                setReasonNote("");
                                setActionModal({ mode: "reject_novel", novel });
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>ไม่อนุมัติ</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busyId === novel.id}
                            onClick={() => {
                              setReasonNote("");
                              setActionModal({ mode: "delete_novel", novel });
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบนิยาย</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab === "chapters" && (
              <section className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: "pending", label: "รออนุมัติ (pending)" },
                      { key: "approved", label: "อนุมัติแล้ว (approved)" },
                      { key: "rejected", label: "ไม่อนุมัติ (rejected)" },
                      { key: "all", label: "ทั้งหมด" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setChapterFilter(item.key)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        chapterFilter === item.key
                          ? "bg-orange-500/20 border-[#f97316] text-[#f97316]"
                          : "bg-[#1e2530] border-gray-700 text-gray-300 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {filteredChapters.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ไม่พบรายการตอนในหมวดนี้
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredChapters.map((chapter) => (
                      <div
                        key={chapter.id}
                        className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                                chapter.approval_status === "approved"
                                  ? "bg-green-950 text-green-300 border border-green-700"
                                  : chapter.approval_status === "rejected"
                                    ? "bg-red-950 text-red-300 border border-red-700"
                                    : "bg-amber-950 text-amber-300 border border-amber-700"
                              }`}
                            >
                              {chapter.approval_status}
                            </span>
                            <h2 className="text-base font-bold text-white">
                              ตอนที่ {chapter.chapter_number}
                              {chapter.title ? ` - ${chapter.title}` : ""}
                            </h2>
                          </div>
                          <p className="text-xs text-gray-300">
                            เรื่อง:{" "}
                            <span className="font-semibold text-[#FFEBCD]">
                              {chapter.novels?.title || "ไม่พบชื่อเรื่อง"}
                            </span>{" "}
                            • ส่งเมื่อ{" "}
                            {new Date(chapter.published_at).toLocaleString("th-TH")}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Link
                            href={`/Novels/${chapter.novel_id}/Chapters/${chapter.chapter_number}?preview=1`}
                            target="_blank"
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2a3342] hover:bg-[#364154] text-xs font-semibold text-gray-200 transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>ดูตอน</span>
                          </Link>

                          {chapter.approval_status !== "approved" && (
                            <button
                              type="button"
                              disabled={busyId === chapter.id}
                              onClick={() => handleApproveChapter(chapter)}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>อนุมัติ</span>
                            </button>
                          )}

                          {chapter.approval_status !== "rejected" && (
                            <button
                              type="button"
                              disabled={busyId === chapter.id}
                              onClick={() => {
                                setReasonNote("");
                                setActionModal({
                                  mode: "reject_chapter",
                                  chapter,
                                });
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>ไม่อนุมัติ</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busyId === chapter.id}
                            onClick={() => {
                              setReasonNote("");
                              setActionModal({
                                mode: "delete_chapter",
                                chapter,
                              });
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ลบตอน</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* แท็บ 2: ประวัติคำขอและข้อความแจ้งเตือนทางเดียว (tickets) */}
            {activeTab === "tickets" && (
              <section className="space-y-3">
                {tickets.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ยังไม่มีรายการคำขอหรือข้อความแจ้งเตือน
                  </div>
                ) : (
                  tickets.map((t) => (
                    <div
                      key={t.id}
                      className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-gray-700 text-[11px] font-semibold">
                            {t.type}
                          </span>
                          <h3 className="text-sm font-bold text-white">
                            {t.title}
                          </h3>
                        </div>
                        <span className="text-xs text-gray-400">
                          ผู้รับ: {t.profiles?.display_name || t.user_id.slice(0, 8)} •{" "}
                          {new Date(t.created_at).toLocaleString("th-TH")}
                        </span>
                      </div>

                      {t.details && (
                        <p className="text-xs text-gray-300">{t.details}</p>
                      )}

                      {t.admin_note && (
                        <div className="rounded-lg bg-[#141920] border border-orange-500/40 px-3 py-2 text-xs text-orange-200">
                          <span className="font-bold text-[#f97316]">
                            ข้อความจากแอดมิน:{" "}
                          </span>
                          {t.admin_note}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </section>
            )}

            {/* แท็บ 3: จัดการคอมเมนต์ที่ไม่เหมาะสม */}
            {activeTab === "comments" && (
              <section className="space-y-3">
                {comments.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ยังไม่มีความคิดเห็นในระบบ
                  </div>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-xs text-gray-400">
                          โดย{" "}
                          <span className="text-white font-semibold">
                            {c.profiles?.display_name || c.user_id.slice(0, 8)}
                          </span>{" "}
                          ในเรื่อง{" "}
                          <span className="text-[#FFEBCD]">
                            {c.novels?.title || "-"}
                          </span>{" "}
                          • {new Date(c.created_at).toLocaleString("th-TH")}
                        </p>
                        <p className="text-sm text-gray-200">{c.content}</p>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => {
                          setReasonNote("");
                          setActionModal({ mode: "delete_comment", comment: c });
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบ & แจ้งเหตุผล</span>
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}

            {/* แท็บ 4: จัดการผู้ใช้และ Role */}
            {activeTab === "users" && (
              <section className="bg-[#1e2530] border border-gray-700/70 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-gray-700 text-gray-400 bg-[#181e27]">
                      <th className="py-3 px-4">ชื่อผู้ใช้</th>
                      <th className="py-3 px-4">User ID</th>
                      <th className="py-3 px-4">สิทธิ์ปัจจุบัน (Role)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u) => (
                      <tr
                        key={u.id}
                        className="border-b border-gray-800 hover:bg-[#242c39]"
                      >
                        <td className="py-3 px-4 font-semibold text-white">
                          {u.display_name || "(ไม่มีชื่อแสดงผล)"}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-gray-400">
                          {u.id.slice(0, 12)}...
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold ${
                              u.role === "admin"
                                ? "bg-orange-950 text-orange-300 border border-orange-700"
                                : u.role === "translator"
                                ? "bg-sky-950 text-sky-300 border border-sky-700"
                                : "bg-gray-800 text-gray-300"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </main>

      {/* Modal กรอกเหตุผลเพื่อส่งข้อความทางเดียวจากแอดมิน */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
          onClick={() => !busyId && setActionModal(null)}
        >
          <div
            className="w-full max-w-md bg-[#1e293b] border border-gray-600 rounded-xl p-5 text-white shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-[#f97316]">
              {actionModal.mode === "reject_novel" &&
                `ไม่อนุมัติเรื่อง: ${actionModal.novel.title}`}
              {actionModal.mode === "reject_chapter" &&
                `ไม่อนุมัติตอนที่ ${actionModal.chapter.chapter_number}`}
              {actionModal.mode === "delete_chapter" &&
                `ยืนยันลบตอนที่ ${actionModal.chapter.chapter_number}`}
              {actionModal.mode === "delete_novel" &&
                `ยืนยันลบนิยายเรื่อง: ${actionModal.novel.title}`}
              {actionModal.mode === "delete_comment" &&
                "ยืนยันลบความคิดเห็นที่ไม่เหมาะสม"}
            </h2>

            <p className="text-xs text-gray-300">
              ข้อความนี้จะถูกส่งไปยังกล่องแจ้งเตือนของเจ้าของผลงาน/ผู้ใช้แบบทางเดียวเพื่อให้ทราบเหตุผล
            </p>

            <form onSubmit={handleConfirmActionWithNote} className="space-y-3">
              <div>
                <label
                  htmlFor="admin-reason"
                  className="block text-xs font-semibold text-gray-200 mb-1"
                >
                  ระบุเหตุผลจากแอดมิน *
                </label>
                <textarea
                  id="admin-reason"
                  rows={3}
                  required
                  autoFocus
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  placeholder="เช่น เนื้อหาละเมิดลิขสิทธิ์ / ใช้คำไม่เหมาะสม / ข้อมูลไม่ครบถ้วน..."
                  className="w-full rounded-lg bg-[#0f172a] border border-gray-600 p-2.5 text-sm text-white outline-none focus:border-[#f97316]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => setActionModal(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-gray-600 hover:bg-gray-500 text-xs font-semibold transition"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyId)}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#f97316] hover:bg-orange-600 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {busyId ? "กำลังดำเนินการ..." : "ยืนยันและส่งข้อความแจ้งเตือน"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}