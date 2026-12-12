"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import Footer from "@/components/Footer";
import {
  AtSign,
  CheckCircle2,
  Clock3,
  Eye,
  UserRound,
  Library,
  Mail,
  Pencil,
  Plus,
  Search,
  Send,
  Ticket as TicketIcon,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ensureMyProfile } from "@/lib/profiles";
import { STATUS_LABEL, type NovelStatus, type Profile } from "@/types/novel";
import {
  formatTicketRequestDetails,
  parseTicketRequestDetails,
  ticketRequestLabelFromTitle,
  type TicketRequest,
} from "@/lib/ticketRequests";

interface MemberInfo {
  id: string;
  username: string;
  email: string | null;
  createdAt: string;
  avatarUrl: string | null;
  role: string;
  description: string;
}

interface MyNovelItem {
  id: string;
  title: string;
  author: string;
  status: NovelStatus;
  approvalStatus: string;
  providerName: string;
  coverUrl: string | null;
  chapterCount: number;
}

interface SavedNovelItem {
  id: string;
  title: string;
  coverUrl: string | null;
}

type ProfileTicketStatus = "pending" | "approved" | "rejected";

interface ProfileTicket {
  id: string;
  user_id: string;
  type: string;
  target_id: string | null;
  title: string;
  details: string | null;
  status: ProfileTicketStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

type ProfileTicketTab = "tickets" | "novels" | "bookmarks";
type TicketStatusFilter = "all" | "open" | "closed";
type NewTicketType =
  | ""
  | "general"
  | "publish_novel"
  | "publish_novel_ai"
  | "manage_chapter"
  | "delete_chapter"
  | "delete_novel"
  | "edit_novel";
type ChapterRequestOperation = "add" | "edit";

interface TicketChapterOption {
  id: string;
  chapter_number: number;
  title: string | null;
  content: string;
}

function isSafeUrl(url: string | null): url is string {
  if (!url) return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("/")
  );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "ไม่ทราบรายละเอียดข้อผิดพลาด";
}

function formatTicketDate(date: string) {
  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) return "—";
  return parsedDate.toLocaleString("th-TH");
}

function getTicketTypeLabel(type: string, title = "") {
  const requestLabel = ticketRequestLabelFromTitle(title);
  if (requestLabel) return requestLabel;

  switch (type) {
    case "general":
      return "รายงานปัญหาทั่วไป";
    case "publish_novel":
      return "ขอเพิ่มผลงาน";
    case "publish_novel_ai":
      return "เพิ่มผลงานด้วย AI";
    case "create_provider":
      return "ขอสร้างนามปากกา";
    case "report_content":
      return "รายงานเนื้อหา";
    case "admin_notice":
      return "ข้อความจากผู้ดูแล";
    default:
      return type;
  }
}

function getTicketDetailsText(ticket: ProfileTicket) {
  const request = getTicketRequest(ticket);
  return request
    ? formatTicketRequestDetails(request)
    : ticket.details || "ไม่มีรายละเอียดเพิ่มเติม";
}

function getTicketRequest(ticket: ProfileTicket): TicketRequest | null {
  return ticket.type === "general"
    ? parseTicketRequestDetails(ticket.details)
    : null;
}

function ProfilePageContent({
  requestedUserId,
  novelCreated,
  initialTab,
}: {
  requestedUserId: string | null;
  novelCreated: boolean;
  initialTab: ProfileTicketTab;
}) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [member, setMember] = useState<MemberInfo | null>(null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [isOwnProfile, setIsOwnProfile] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [myNovels, setMyNovels] = useState<MyNovelItem[]>([]);
  const [savedNovels, setSavedNovels] = useState<SavedNovelItem[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [profileTab, setProfileTab] =
    useState<ProfileTicketTab>(initialTab);
  const [tickets, setTickets] = useState<ProfileTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState("");
  const [ticketSearch, setTicketSearch] = useState("");
  const [ticketStatusFilter, setTicketStatusFilter] =
    useState<TicketStatusFilter>("all");
  const [ticketPageSize, setTicketPageSize] = useState(10);
  const [ticketPage, setTicketPage] = useState(1);
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [newTicketType, setNewTicketType] = useState<NewTicketType>("");
  const [newTicketUrl, setNewTicketUrl] = useState("");
  const [newTicketDetails, setNewTicketDetails] = useState("");
  const [ticketNovelId, setTicketNovelId] = useState("");
  const [ticketChapterId, setTicketChapterId] = useState("");
  const [ticketChapters, setTicketChapters] = useState<TicketChapterOption[]>(
    []
  );
  const [ticketChaptersLoading, setTicketChaptersLoading] = useState(false);
  const [ticketChapterError, setTicketChapterError] = useState("");
  const [chapterRequestOperation, setChapterRequestOperation] =
    useState<ChapterRequestOperation>("add");
  const [ticketChapterNumber, setTicketChapterNumber] = useState("1");
  const [ticketChapterTitle, setTicketChapterTitle] = useState("");
  const [ticketChapterContent, setTicketChapterContent] = useState("");
  const [ticketRequestReason, setTicketRequestReason] = useState("");
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [ticketSubmitError, setTicketSubmitError] = useState("");
  const [ticketSubmitSuccess, setTicketSubmitSuccess] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<ProfileTicket | null>(
    null
  );
  const hasScrolledToNovelTicket = React.useRef(false);

  const novelsPerPage = 5;

  useEffect(() => {
    let isCancelled = false;

    const loadProfileAndNovels = async () => {
      setLoading(true);
      setFeedback(null);
      setCurrentPage(1);
      setSavedNovels([]);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (isCancelled) return;

      const targetUserId = requestedUserId || user?.id || null;

      if (!targetUserId) {
        router.push("/Login");
        return;
      }

      const ownProfile = Boolean(user?.id && targetUserId === user.id);
      setUserId(user?.id ?? null);
      setIsOwnProfile(ownProfile);

      let profile: Profile | null = null;
      try {
        if (ownProfile) {
          profile = await ensureMyProfile();
        } else {
          const { data, error } = await supabase
            .from("profiles")
            .select("*")
            .eq("id", targetUserId)
            .maybeSingle();

          if (error) {
            throw error;
          }
          profile = (data as Profile | null) ?? null;
        }
      } catch (profileError) {
        console.error("Unable to load profile:", profileError);
        if (!isCancelled) {
          setFeedback(
            ownProfile
              ? "โหลดข้อมูลโปรไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือตรวจสอบการเชื่อมต่อ"
              : "ไม่สามารถโหลดข้อมูลโปรไฟล์ผู้ใช้งานนี้ได้"
          );
        }
      }

      if (isCancelled) return;

      const { data: providers, error: providersError } = await supabase
        .from("providers")
        .select("id, name, description")
        .eq("owner_id", targetUserId);

      if (providersError) {
        console.error("Unable to load providers:", providersError);
        if (!isCancelled) {
          setFeedback("ไม่สามารถโหลดข้อมูลนามปากกาได้");
        }
      }

      if (isCancelled) return;

      const providerIds = (providers ?? []).map((p) => p.id);
      const firstProvider = providers?.[0];
      const providerNameById = new Map(
        (providers ?? []).map((provider) => [provider.id, provider.name])
      );

      const displayName =
        profile?.display_name ||
        firstProvider?.name ||
        (ownProfile ? user?.email?.split("@")[0] : null) ||
        "สมาชิก";

      setMember({
        id: targetUserId,
        username: displayName,
        email: ownProfile ? (user?.email ?? "-") : null,
        createdAt: profile?.created_at
          ? new Date(profile.created_at).toLocaleDateString("th-TH")
          : "-- / -- / ----",
        avatarUrl: profile?.avatar_url ?? null,
        role: profile?.role ?? "reader",
        description:
          firstProvider?.description ||
          (ownProfile
            ? "ยินดีต้อนรับเข้าสู่โปรไฟล์ของผมครับ มีนิยายที่อยากแบ่งปันให้ทุกคนได้อ่าน"
            : "ยังไม่มีคำอธิบายโปรไฟล์นักเขียน"),
      });

      if (providerIds.length > 0) {
        const { data: novelsData, error: novelsError } = await supabase
          .from("novels")
          .select(
            "id, title, author, provider_id, status, approval_status, cover_url, updated_at"
          )
          .in("provider_id", providerIds)
          .order("updated_at", { ascending: false });

        if (novelsError) {
          console.error("Unable to load novels:", novelsError);
          if (!isCancelled) {
            setFeedback("ไม่สามารถโหลดรายการนิยายได้");
          }
        }

        if (isCancelled) return;

        const novelList = novelsData ?? [];
        const novelIds = novelList.map((n) => n.id);

        const chapterCountMap: Record<string, number> = {};
        if (novelIds.length > 0) {
          const { data: chapterRows, error: chaptersError } = await supabase
            .from("chapters")
            .select("novel_id")
            .in("novel_id", novelIds)
            .eq("approval_status", "approved");

          if (chaptersError) {
            console.error("Unable to load chapters count:", chaptersError);
          }

          for (const row of chapterRows ?? []) {
            chapterCountMap[row.novel_id] =
              (chapterCountMap[row.novel_id] ?? 0) + 1;
          }
        }

        const mappedNovels: MyNovelItem[] = novelList.map((novel) => ({
          id: novel.id,
          title: novel.title,
          author: novel.author || displayName,
          status: novel.status,
          approvalStatus: novel.approval_status,
          providerName:
            providerNameById.get(novel.provider_id) ??
            firstProvider?.name ??
            displayName,
          coverUrl: novel.cover_url,
          chapterCount: chapterCountMap[novel.id] ?? 0,
        }));

        setMyNovels(mappedNovels);
      } else {
        setMyNovels([]);
      }

      if (ownProfile) {
        const { data: bookmarkRows, error: bookmarksError } = await supabase
          .from("bookmarks")
          .select("novel_id, created_at")
          .eq("user_id", targetUserId)
          .order("created_at", { ascending: false });

        if (isCancelled) return;
        if (bookmarksError) {
          console.error("Unable to load saved novels:", bookmarksError);
          setFeedback("ไม่สามารถโหลดชั้นหนังสือที่บันทึกได้");
        } else {
          const savedNovelIds = (bookmarkRows ?? []).map(
            (bookmark) => bookmark.novel_id
          );
          if (savedNovelIds.length === 0) {
            setSavedNovels([]);
          } else {
            const { data: savedNovelRows, error: savedNovelsError } =
              await supabase
                .from("novels")
                .select("id, title, cover_url")
                .in("id", savedNovelIds);

            if (isCancelled) return;
            if (savedNovelsError) {
              console.error(
                "Unable to load saved novel details:",
                savedNovelsError
              );
              setFeedback("ไม่สามารถโหลดชั้นหนังสือที่บันทึกได้");
            } else {
              const savedNovelById = new Map(
                (savedNovelRows ?? []).map((novel) => [novel.id, novel])
              );
              setSavedNovels(
                savedNovelIds.flatMap((id) => {
                  const novel = savedNovelById.get(id);
                  return novel
                    ? [
                        {
                          id: novel.id,
                          title: novel.title,
                          coverUrl: novel.cover_url,
                        },
                      ]
                    : [];
                })
              );
            }
          }
        }
      } else {
        setSavedNovels([]);
      }

      setLoading(false);
    };

    loadProfileAndNovels();

    return () => {
      isCancelled = true;
    };
  }, [requestedUserId, router]);

  useEffect(() => {
    if (!isOwnProfile || !userId) return;

    let isCancelled = false;
    const loadTickets = async () => {
      setTicketsLoading(true);
      setTicketsError("");

      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, user_id, type, target_id, title, details, status, admin_note, created_at, updated_at"
        )
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (isCancelled) return;
      if (error) {
        console.error("Unable to load profile tickets:", error);
        setTicketsError("โหลดรายการ Ticket ไม่สำเร็จ");
      } else {
        setTickets((data ?? []) as ProfileTicket[]);
      }
      setTicketsLoading(false);
    };

    void loadTickets();
    return () => {
      isCancelled = true;
    };
  }, [isOwnProfile, userId]);

  useEffect(() => {
    if (!novelCreated) {
      hasScrolledToNovelTicket.current = false;
      return;
    }
    if (
      loading ||
      !isOwnProfile ||
      profileTab !== "tickets" ||
      hasScrolledToNovelTicket.current
    ) {
      return;
    }

    const ticketSection = document.getElementById("profile-tickets");
    if (!ticketSection) return;

    hasScrolledToNovelTicket.current = true;
    ticketSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [isOwnProfile, loading, novelCreated, profileTab]);

  const totalPages = Math.max(1, Math.ceil(myNovels.length / novelsPerPage));
  const currentNovels = myNovels.slice(
    (currentPage - 1) * novelsPerPage,
    currentPage * novelsPerPage
  );
  const filteredTickets = tickets.filter((ticket) => {
    const matchesStatus =
      ticketStatusFilter === "all" ||
      (ticketStatusFilter === "open" && ticket.status === "pending") ||
      (ticketStatusFilter === "closed" && ticket.status !== "pending");
    const query = ticketSearch.trim().toLowerCase();
    const matchesSearch =
      !query ||
      ticket.title.toLowerCase().includes(query) ||
      ticket.id.toLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  });
  const totalTicketPages = Math.max(
    1,
    Math.ceil(filteredTickets.length / ticketPageSize)
  );
  const currentTickets = filteredTickets.slice(
    (ticketPage - 1) * ticketPageSize,
    ticketPage * ticketPageSize
  );
  const noAvailableChapters =
    Boolean(ticketNovelId) &&
    !ticketChaptersLoading &&
    !ticketChapterError &&
    ticketChapters.length === 0;
  const cannotSubmitChapterRequest =
    noAvailableChapters && newTicketType === "delete_chapter";

  const chapterLoadVersion = React.useRef(0);
  const loadTicketChapters = async (novelId: string) => {
    const requestVersion = ++chapterLoadVersion.current;
    setTicketChapterError("");
    setTicketChapterId("");
    setTicketChapters([]);
    setTicketChapterTitle("");
    setTicketChapterContent("");
    if (!novelId) {
      setTicketChaptersLoading(false);
      return;
    }

    setTicketChaptersLoading(true);
    try {
      const { data, error } = await supabase
        .from("chapters")
        .select("id, chapter_number, title, content")
        .eq("novel_id", novelId)
        .order("chapter_number", { ascending: true });

      if (requestVersion !== chapterLoadVersion.current) return;
      if (error) throw error;

      const chapters = (data ?? []) as TicketChapterOption[];
      setTicketChapters(chapters);
      setTicketChapterNumber(
        String(
          chapters.reduce(
            (highest, chapter) => Math.max(highest, chapter.chapter_number),
            0
          ) + 1
        )
      );
    } catch (error) {
      if (requestVersion !== chapterLoadVersion.current) return;
      console.error("Unable to load chapters for ticket:", error);
      setTicketChapterError("โหลดรายการตอนไม่สำเร็จ");
    } finally {
      if (requestVersion === chapterLoadVersion.current) {
        setTicketChaptersLoading(false);
      }
    }
  };

  const openNewTicketModal = (
    type: NewTicketType = "",
    novelId = ""
  ) => {
    setProfileTab("tickets");
    setTicketSubmitSuccess("");
    setTicketSubmitError("");
    setNewTicketType(type);
    setTicketNovelId(novelId);
    setNewTicketUrl("");
    setNewTicketDetails("");
    setTicketChapterId("");
    setTicketChapterTitle("");
    setTicketChapterContent("");
    setTicketRequestReason("");
    setChapterRequestOperation("add");
    setShowNewTicketModal(true);
    if (type === "manage_chapter" || type === "delete_chapter") {
      void loadTicketChapters(novelId);
    }
  };

  const closeNewTicketModal = () => {
    chapterLoadVersion.current += 1;
    setShowNewTicketModal(false);
    setNewTicketType("");
    setNewTicketUrl("");
    setNewTicketDetails("");
    setTicketSubmitError("");
    setTicketChapterError("");
    setTicketChaptersLoading(false);
  };

  const handleGoToNovelEditor = () => {
    const novel = myNovels.find((item) => item.id === ticketNovelId);
    if (!novel) {
      setTicketSubmitError("กรุณาเลือกนิยายของคุณ");
      return;
    }

    closeNewTicketModal();
    router.push(`/Novels/${novel.id}/Edit`);
  };

  const handleGoToChapterManager = () => {
    const novel = myNovels.find((item) => item.id === ticketNovelId);
    if (!novel) {
      setTicketSubmitError("กรุณาเลือกนิยายของคุณ");
      return;
    }

    closeNewTicketModal();
    router.push(`/Novels/${novel.id}/Manage`);
  };

  const handleCreateTicket = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!userId || ticketSubmitting) return;

    if (newTicketType === "manage_chapter") {
      handleGoToChapterManager();
      return;
    }

    if (newTicketType === "edit_novel") {
      handleGoToNovelEditor();
      return;
    }

    setTicketSubmitting(true);
    setTicketSubmitError("");

    try {
      let title = "";
      let details = "";
      if (newTicketType === "general") {
        const url = newTicketUrl.trim();
        const reportDetails = newTicketDetails.trim();
        if (!reportDetails) {
          setTicketSubmitError("กรุณาอธิบายปัญหาที่พบ");
          return;
        }

        let normalizedUrl: string;
        try {
          const parsedUrl = new URL(url);
          if (!["http:", "https:"].includes(parsedUrl.protocol)) {
            throw new Error("Unsupported URL protocol");
          }
          normalizedUrl = parsedUrl.toString();
        } catch {
          setTicketSubmitError("กรุณากรอก URL ที่ถูกต้อง");
          return;
        }

        const topic = reportDetails.replace(/\s+/g, " ").slice(0, 150);
        title = `รายงานปัญหา: ${topic}`;
        details = `URL ที่พบปัญหา: ${normalizedUrl}\n\nรายละเอียด:\n${reportDetails}`;
      } else if (
        newTicketType === "delete_chapter" ||
        newTicketType === "delete_novel"
      ) {
        const novel = myNovels.find((item) => item.id === ticketNovelId);
        if (!novel) {
          setTicketSubmitError("กรุณาเลือกนิยายของคุณ");
          return;
        }

        let request: TicketRequest;
        if (newTicketType === "delete_chapter") {
          if (ticketChapters.length === 0) {
            setTicketSubmitError(
              `นิยายเรื่อง "${novel.title}" ไม่มีตอนให้ลบ`
            );
            return;
          }
          const chapter = ticketChapters.find(
            (item) => item.id === ticketChapterId
          );
          const reason = ticketRequestReason.trim();
          if (!chapter) {
            setTicketSubmitError("กรุณาเลือกตอนที่ต้องการลบ");
            return;
          }
          if (!reason) {
            setTicketSubmitError("กรุณาระบุเหตุผลในการลบตอน");
            return;
          }

          request = {
            kind: "delete_chapter",
            novelId: novel.id,
            novelTitle: novel.title,
            chapterId: chapter.id,
            chapterNumber: chapter.chapter_number,
            chapterTitle: chapter.title,
            reason,
          };
          title = `คำขอลบตอน: ${novel.title} ตอนที่ ${chapter.chapter_number}`;
        } else {
          const reason = ticketRequestReason.trim();
          if (!reason) {
            setTicketSubmitError("กรุณาระบุเหตุผลในการลบผลงาน");
            return;
          }
          request = {
            kind: "delete_novel",
            novelId: novel.id,
            novelTitle: novel.title,
            reason,
          };
          title = `คำขอลบผลงาน: ${novel.title}`;
        }

        details = JSON.stringify(request);
      } else {
        return;
      }

      const { data, error } = await supabase
        .from("tickets")
        .insert({
          user_id: userId,
          type: "general",
          target_id: null,
          title,
          details,
          status: "pending",
        })
        .select(
          "id, user_id, type, target_id, title, details, status, admin_note, created_at, updated_at"
        )
        .single();

      if (error) throw error;

      const createdTicket = data as ProfileTicket;
      setTickets((previous) => [createdTicket, ...previous]);
      setTicketPage(1);
      setTicketSubmitSuccess("ส่ง Ticket เรียบร้อยแล้ว");
      closeNewTicketModal();
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      console.error("Unable to create profile ticket:", errorMessage, error);
      setTicketSubmitError(`สร้าง Ticket ไม่สำเร็จ: ${errorMessage}`);
    } finally {
      setTicketSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#222830] text-white flex items-center justify-center">
        กำลังโหลดข้อมูลโปรไฟล์...
      </div>
    );
  }

  if (!member) {
    return null;
  }

  const selectedTicketRequest = selectedTicket
    ? getTicketRequest(selectedTicket)
    : null;
  const selectedTicketDetailsText = selectedTicket
    ? getTicketDetailsText(selectedTicket)
    : "";
  const [selectedTicketDetailsHeading, ...selectedTicketDetailsBody] =
    selectedTicketDetailsText.split("\n");

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 sticky top-0 z-50">
        <div className="h-10 px-3 sm:px-6 grid grid-cols-3 items-center">
          <Link
            href="/Profile"
            aria-label="ข้อมูลสมาชิก"
            className="flex justify-start text-white hover:text-[#f97316] transition-colors"
          >
            <UserRound size={21} fill="white" strokeWidth={2} />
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

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5">
        {novelCreated && isOwnProfile && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-emerald-700 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200"
          >
            ส่งนิยายสำเร็จแล้ว ตอนนี้นิยายกำลังรอแอดมินตรวจสอบและอนุมัติ
          </div>
        )}
        {feedback && (
          <div className="mb-4 rounded-lg bg-[#303a46] border border-gray-600 px-4 py-3 text-sm text-amber-300">
            {feedback}
          </div>
        )}

        {!isOwnProfile && (
          <div className="flex items-center justify-end mb-3">
            <Link
              href="/Profile"
              className="text-xs sm:text-sm text-[#f97316] hover:underline"
            >
              กลับไปหน้าโปรไฟล์ของฉัน
            </Link>
          </div>
        )}

        {isOwnProfile && (
          <section className="mb-8">
            <h1 className="text-2xl font-bold mb-4">ข้อมูลสมาชิก</h1>

            <div className="bg-[#303a46] rounded-2xl p-4 sm:p-6">
              <div className="flex items-center gap-4">
                <div className="relative w-[72px] h-[72px] sm:w-[85px] sm:h-[85px] rounded-full bg-[#596675] flex items-center justify-center shrink-0 overflow-hidden">
                  {isSafeUrl(member.avatarUrl) && !avatarLoadFailed ? (
                    <Image
                      src={member.avatarUrl}
                      alt={member.username}
                      fill
                      loading="eager"
                      unoptimized
                      sizes="85px"
                      className="w-full h-full object-cover"
                      onError={() => setAvatarLoadFailed(true)}
                    />
                  ) : (
                    <UserRound
                      size={42}
                      strokeWidth={1.8}
                      className="text-white"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <h2 className="text-xl sm:text-2xl font-bold">
                    {member.username}
                  </h2>

                  <p className="text-sm sm:text-base text-gray-300 mt-1">
                    สมาชิก Origin Toon
                  </p>

                  <span className="inline-block mt-1 px-3 py-1 rounded-full bg-green-900/40 text-green-400 text-xs">
                    สิทธิ์: {member.role}
                  </span>
                </div>

                <Link
                  href="/Profile/Edit"
                  aria-label="แก้ไขข้อมูลสมาชิก"
                  className="text-white hover:text-[#f97316] transition-colors p-2"
                >
                  <Pencil size={19} />
                </Link>
              </div>

              <div className="border-t border-gray-500/60 mt-5 pt-5">
                <h3 className="text-lg font-bold mb-4">ข้อมูลบัญชี</h3>

                <div className="space-y-3 text-sm sm:text-base text-gray-200">
                  <p>ชื่อที่แสดงผล: {member.username}</p>
                  {member.email && (
                    <p className="break-all">Email: {member.email}</p>
                  )}
                  <p>วันที่สมัคร: {member.createdAt}</p>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="mb-8">
          <h2 className="text-xl sm:text-2xl font-bold mb-4">
            โปรไฟล์นักเขียน
          </h2>

          <div className="bg-[#303a46] rounded-xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="relative w-full sm:w-[190px] aspect-[0.86] bg-[#596675] rounded-lg shrink-0 overflow-hidden flex items-center justify-center">
                {isSafeUrl(member.avatarUrl) && !avatarLoadFailed ? (
                  <Image
                    src={member.avatarUrl}
                    alt={member.username}
                    fill
                    loading="eager"
                    unoptimized
                    sizes="(max-width: 640px) 100vw, 190px"
                    className="w-full h-full object-cover"
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <UserRound
                    size={48}
                    strokeWidth={1.8}
                    className="text-white/80"
                  />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <h3 className="text-lg font-bold mb-3">{member.username}</h3>
                <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-line">
                  {member.description}
                </p>
              </div>
            </div>
          </div>
        </section>

        {isOwnProfile && (
          <div className="mb-5 flex gap-2 border-b border-gray-600/70">
            <button
              type="button"
              onClick={() => setProfileTab("tickets")}
              className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                profileTab === "tickets"
                  ? "border-[#f97316] text-[#f97316]"
                  : "border-transparent text-gray-400 hover:text-white"
              }`}
            >
              Tickets
            </button>
            <button
              type="button"
              onClick={() => setProfileTab("novels")}
              className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                profileTab === "novels"
                  ? "border-[#f97316] text-[#f97316]"
                  : "border-transparent text-gray-400 hover:text-white"
              }`}
            >
              ผลงานนิยายของฉัน
            </button>
            <button
              type="button"
              onClick={() => setProfileTab("bookmarks")}
              className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                profileTab === "bookmarks"
                  ? "border-[#f97316] text-[#f97316]"
                  : "border-transparent text-gray-400 hover:text-white"
              }`}
            >
              ชั้นหนังสือที่บันทึก
            </button>
          </div>
        )}

        {isOwnProfile && profileTab === "tickets" && (
          <section id="profile-tickets" className="scroll-mt-6 space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold">Tickets</h2>
                <p className="mt-1 text-sm text-gray-400">
                  ส่งคำขอหรือแจ้งปัญหาให้ทีมงาน OriginTOON
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewTicketModal()}
                className="inline-flex items-center justify-center gap-2 self-end rounded-md bg-green-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-green-700 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                New Ticket
              </button>
            </div>

            {ticketSubmitSuccess && (
              <div
                role="status"
                className="flex items-center justify-between rounded-lg border border-emerald-700 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200"
              >
                {ticketSubmitSuccess}
                <button
                  type="button"
                  aria-label="ปิดข้อความ"
                  onClick={() => setTicketSubmitSuccess("")}
                  className="ml-3 text-emerald-200 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-gray-700/80 bg-[#242930] shadow-lg">
              <div className="grid gap-3 border-b border-gray-700/70 p-4 md:grid-cols-[minmax(0,1fr)_190px_100px]">
                <label className="relative block">
                  <span className="sr-only">ค้นหา Ticket</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
                  <input
                    type="search"
                    value={ticketSearch}
                    onChange={(event) => {
                      setTicketSearch(event.target.value);
                      setTicketPage(1);
                    }}
                    placeholder="ค้นหาจากหัวข้อหรือ Ticket ID..."
                    className="w-full rounded-lg border border-gray-600 bg-[#1e2227] py-2.5 pl-9 pr-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-orange-400"
                  />
                </label>

                <label>
                  <span className="sr-only">กรองตามสถานะ</span>
                  <select
                    value={ticketStatusFilter}
                    onChange={(event) => {
                      setTicketStatusFilter(
                        event.target.value as TicketStatusFilter
                      );
                      setTicketPage(1);
                    }}
                    className="w-full rounded-lg border border-gray-600 bg-[#1e2227] px-3 py-2.5 text-sm text-white outline-none focus:border-orange-400"
                  >
                    <option value="all">ทุกสถานะ</option>
                    <option value="open">เปิด</option>
                    <option value="closed">ปิดแล้ว</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-sm text-gray-400">
                  <span>แสดง</span>
                  <select
                    value={ticketPageSize}
                    onChange={(event) => {
                      setTicketPageSize(Number(event.target.value));
                      setTicketPage(1);
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-gray-600 bg-[#1e2227] px-2 py-2.5 text-white outline-none focus:border-orange-400"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>

              {ticketsError ? (
                <p className="px-4 py-10 text-center text-sm text-rose-300">
                  {ticketsError}
                </p>
              ) : ticketsLoading ? (
                <p className="px-4 py-10 text-center text-sm text-gray-400">
                  กำลังโหลด Tickets...
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="border-b border-gray-700/70 text-gray-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Ticket ID</th>
                          <th className="px-4 py-3 font-medium">หัวข้อ</th>
                          <th className="px-4 py-3 font-medium">สถานะ</th>
                          <th className="px-4 py-3 font-medium">อัปเดตล่าสุด</th>
                          <th className="px-4 py-3 text-right font-medium">
                            การทำงาน
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-700/60">
                        {currentTickets.map((ticket) => {
                          const isOpen = ticket.status === "pending";
                          return (
                            <tr
                              key={ticket.id}
                              className="text-gray-200 transition hover:bg-white/[0.03]"
                            >
                              <td className="whitespace-nowrap px-4 py-4 font-mono text-xs text-gray-400">
                                {ticket.id.slice(0, 8)}
                              </td>
                              <td className="max-w-[360px] px-4 py-4">
                                <p className="truncate font-medium text-white">
                                  {ticket.title}
                                </p>
                                <p className="mt-1 text-xs text-gray-500">
                                  {getTicketTypeLabel(ticket.type, ticket.title)}
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-4">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                                    isOpen
                                      ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                                  }`}
                                >
                                  {isOpen ? (
                                    <Clock3 className="h-3.5 w-3.5" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  )}
                                  {isOpen ? "เปิด" : "ปิดแล้ว"}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-xs text-gray-400">
                                {formatTicketDate(
                                  ticket.updated_at || ticket.created_at
                                )}
                              </td>
                              <td className="px-4 py-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTicket(ticket)}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-gray-600 px-2.5 py-1.5 text-xs text-gray-200 transition hover:border-orange-400/60 hover:text-orange-200"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  รายละเอียด
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {currentTickets.length === 0 && (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-4 py-14 text-center text-gray-400"
                            >
                              <TicketIcon className="mx-auto mb-3 h-8 w-8 text-gray-600" />
                              ไม่พบ Ticket
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-col gap-3 border-t border-gray-700/70 px-4 py-3 text-xs text-gray-400 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      แสดง {currentTickets.length} จาก {filteredTickets.length}{" "}
                      Ticket
                    </span>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={ticketPage <= 1}
                        onClick={() => setTicketPage((page) => page - 1)}
                        className="rounded border border-gray-600 px-3 py-1.5 text-white transition hover:border-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ก่อนหน้า
                      </button>
                      <span>
                        {ticketPage} / {totalTicketPages}
                      </span>
                      <button
                        type="button"
                        disabled={ticketPage >= totalTicketPages}
                        onClick={() => setTicketPage((page) => page + 1)}
                        className="rounded border border-gray-600 px-3 py-1.5 text-white transition hover:border-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ถัดไป
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {(!isOwnProfile || profileTab === "novels") && (
        <section>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xl sm:text-2xl font-bold">
              {isOwnProfile
                ? "ผลงานนิยายของฉัน"
                : `ผลงานนิยายของ ${member.username}`}
            </h2>

            {isOwnProfile && (
              <div className="flex flex-wrap gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => openNewTicketModal("publish_novel")}
                  className="rounded-md bg-green-600 px-3 py-2 text-xs text-white transition-colors hover:bg-green-700 sm:text-sm"
                >
                  + เพิ่มผลงาน
                </button>
                <button
                  type="button"
                  onClick={() => openNewTicketModal("publish_novel_ai")}
                  className="rounded-md bg-blue-600 px-3 py-2 text-xs text-white transition-colors hover:bg-blue-700 sm:text-sm"
                >
                  + เพิ่มผลงานด้วย AI
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {currentNovels.length > 0 ? (
              currentNovels.map((novel) => (
                <article
                  key={novel.id}
                  className="grid min-w-0 grid-cols-[28%_minmax(0,1fr)] gap-3 rounded-lg border border-gray-600/70 bg-[#242930] p-3 sm:grid-cols-[120px_minmax(0,1fr)] lg:grid-cols-[84px_minmax(0,1fr)]"
                >
                  <Link
                    href={`/Novels/${novel.id}`}
                    className="relative col-start-1 row-start-1 block aspect-[3/4] w-full self-start overflow-hidden rounded-md bg-[#d8d8d8]"
                  >
                    {isSafeUrl(novel.coverUrl) && (
                      <Image
                        src={novel.coverUrl}
                        alt={novel.title}
                        fill
                        unoptimized
                        sizes="120px"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </Link>

                  <div className="col-start-2 row-start-1 flex min-w-0 flex-col">
                    <Link
                      href={`/Novels/${novel.id}`}
                      className="font-bold text-sm sm:text-lg leading-snug mb-1 hover:text-[#f97316] transition-colors w-fit"
                    >
                      {novel.title}
                    </Link>

                    <p className="text-xs sm:text-sm text-gray-400">
                      ผู้เขียน: {novel.author}
                    </p>

                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="text-gray-400">สถานะ:</span>
                      <span
                        className={`font-semibold ${
                          novel.status === "ongoing"
                            ? "text-green-300"
                            : novel.status === "completed"
                              ? "text-blue-300"
                            : "text-gray-300"
                        }`}
                      >
                        {STATUS_LABEL[novel.status]}
                      </span>
                      {isOwnProfile && (
                        <span
                          className={`font-semibold ${
                            novel.approvalStatus === "approved"
                              ? "text-green-300"
                              : novel.approvalStatus === "rejected"
                                ? "text-red-300"
                                : "text-amber-300"
                          }`}
                        >
                          {novel.approvalStatus}
                        </span>
                      )}
                    </p>

                    <p className="mt-1 flex items-center gap-1 text-xs text-green-400">
                      <AtSign className="h-3 w-3 shrink-0" />
                      <span className="truncate">{novel.providerName}</span>
                    </p>

                    <p className="mt-2 text-xs sm:text-sm">
                      Chapter : {novel.chapterCount}
                    </p>

                  </div>
                  {isOwnProfile && (
                    <div className="col-span-2 row-start-2 flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          openNewTicketModal("edit_novel", novel.id)
                        }
                        className="whitespace-nowrap rounded bg-blue-600 px-2.5 py-1.5 text-xs text-white transition-colors hover:bg-blue-700"
                      >
                        แก้ไขข้อมูลนิยาย
                      </button>
                      <Link
                        href={`/Novels/${novel.id}/Manage`}
                        className="whitespace-nowrap rounded bg-green-600 px-2.5 py-1.5 text-xs text-white transition-colors hover:bg-green-700"
                      >
                        จัดการตอน
                      </Link>

                      <button
                        type="button"
                        onClick={() =>
                          openNewTicketModal("delete_chapter", novel.id)
                        }
                        className="whitespace-nowrap rounded bg-amber-600 px-2.5 py-1.5 text-xs text-white transition-colors hover:bg-amber-700"
                      >
                        ขอลบตอน
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openNewTicketModal("delete_novel", novel.id)
                        }
                        className="whitespace-nowrap rounded bg-red-600 px-2.5 py-1.5 text-xs text-white transition-colors hover:bg-red-700"
                      >
                        ขอลบผลงาน
                      </button>
                    </div>
                  )}
                </article>
              ))
            ) : (
              <div className="text-center py-10 text-gray-400">
                {isOwnProfile
                  ? "ยังไม่มีผลงานนิยาย"
                  : "ผู้ใช้งานนี้ยังไม่มีผลงานนิยาย"}
              </div>
            )}
          </div>

          {myNovels.length > novelsPerPage && (
            <div className="flex flex-wrap justify-center items-center gap-2 mt-6">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => prev - 1)}
                className="px-3 py-2 rounded bg-[#303a46] text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#46515f] transition-colors text-sm"
              >
                ก่อนหน้า
              </button>

              {Array.from({ length: totalPages }, (_, index) => index + 1).map(
                (page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    aria-current={currentPage === page ? "page" : undefined}
                    className={`w-9 h-9 rounded transition-colors text-sm ${
                      currentPage === page
                        ? "bg-[#f97316] text-white"
                        : "bg-[#303a46] text-gray-300 hover:bg-[#46515f]"
                    }`}
                  >
                    {page}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((prev) => prev + 1)}
                className="px-3 py-2 rounded bg-[#303a46] text-white disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#46515f] transition-colors text-sm"
              >
                ถัดไป
              </button>
            </div>
          )}

          <p className="text-center text-xs text-gray-400 mt-4">
            แสดงนิยาย {currentNovels.length} จากทั้งหมด {myNovels.length} เรื่อง
          </p>
        </section>
        )}

        {isOwnProfile && profileTab === "bookmarks" && (
          <section className="mt-8">
            <h2 className="text-xl sm:text-2xl font-bold mb-4">
              ชั้นหนังสือที่บันทึก
            </h2>
            <div className="border border-gray-600/70 rounded-lg p-3 sm:p-5">
              {savedNovels.length > 0 ? (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {savedNovels.map((novel) => (
                    <Link
                      key={novel.id}
                      href={`/Novels/${novel.id}`}
                      className="group mx-auto min-w-0 w-full max-w-[112px]"
                    >
                      <div className="relative aspect-[0.75] overflow-hidden rounded-md bg-[#596675]">
                        {isSafeUrl(novel.coverUrl) && (
                          <Image
                            src={novel.coverUrl}
                            alt={novel.title}
                            fill
                            unoptimized
                            sizes="112px"
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        )}
                      </div>
                      <p className="mt-2 truncate text-sm font-semibold group-hover:text-[#f97316]">
                        {novel.title}
                      </p>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-gray-400">
                  ยังไม่มีนิยายที่บันทึกไว้
                </p>
              )}
            </div>
          </section>
        )}

        {showNewTicketModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="new-ticket-title"
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-600 bg-[#242930] p-5 shadow-2xl sm:p-7"
            >
              <div className="mb-6 flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <TicketIcon className="h-6 w-6 text-orange-400" />
                  <h2
                    id="new-ticket-title"
                    className="text-xl font-bold text-white"
                  >
                    สร้าง Ticket ใหม่
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="ปิดหน้าต่าง"
                  onClick={closeNewTicketModal}
                  className="rounded-md p-1 text-gray-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleCreateTicket}>
                <label className="grid gap-2 text-sm text-gray-300 sm:grid-cols-[145px_minmax(0,1fr)] sm:items-center">
                  <span>
                    ประเภท Ticket <span className="text-rose-400">*</span>
                  </span>
                  <select
                    required
                    value={newTicketType}
                    onChange={(event) => {
                      setNewTicketType(event.target.value as NewTicketType);
                      setTicketSubmitError("");
                    }}
                    className="w-full rounded-lg border border-gray-600 bg-[#1e2227] px-3 py-3 text-white outline-none focus:border-orange-400"
                  >
                    <option value="">-- เลือกประเภท Ticket --</option>
                    <option value="publish_novel">เพิ่มผลงาน</option>
                    <option value="publish_novel_ai">เพิ่มผลงานด้วย AI</option>
                    <option value="edit_novel">แก้ไขข้อมูลนิยาย</option>
                    <option value="delete_chapter">ลบตอน</option>
                    <option value="delete_novel">ลบผลงาน</option>
                    <option value="general">รายงานปัญหาทั่วไป</option>
                  </select>
                </label>

                {newTicketType === "general" && (
                  <div className="mt-5 grid gap-4 rounded-xl border border-gray-700 bg-[#1b2026] p-4 sm:grid-cols-[190px_minmax(0,1fr)] sm:p-5">
                    <label
                      htmlFor="ticket-url"
                      className="pt-2 text-sm text-gray-300"
                    >
                      URL ที่พบปัญหา <span className="text-rose-400">*</span>
                    </label>
                    <input
                      id="ticket-url"
                      type="url"
                      required
                      value={newTicketUrl}
                      onChange={(event) => setNewTicketUrl(event.target.value)}
                      placeholder="เช่น https://origintoon.com/..."
                      className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-orange-400"
                    />

                    <label
                      htmlFor="ticket-details"
                      className="pt-2 text-sm text-gray-300"
                    >
                      อธิบายปัญหา <span className="text-rose-400">*</span>
                    </label>
                    <textarea
                      id="ticket-details"
                      required
                      maxLength={2000}
                      rows={6}
                      value={newTicketDetails}
                      onChange={(event) =>
                        setNewTicketDetails(event.target.value)
                      }
                      placeholder="อธิบายขั้นตอนที่ทำให้เกิดปัญหา และสิ่งที่เกิดขึ้น..."
                      className="w-full resize-y rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-orange-400"
                    />
                  </div>
                )}

                {(newTicketType === "publish_novel" ||
                  newTicketType === "publish_novel_ai") && (
                  <div className="mt-5 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 text-sm leading-6 text-orange-100">
                    {newTicketType === "publish_novel_ai"
                      ? "ไปหน้าสร้างนิยายด้วย AI เพื่อให้ช่วยร่างชื่อเรื่องและเรื่องย่อ จากนั้นตรวจแก้ข้อมูลและส่งคำขออนุมัติได้เหมือนการเพิ่มผลงานปกติ"
                      : "กรอกข้อมูลนิยายผ่านแบบฟอร์มเดิม ระบบจะสร้าง Ticket ขออนุมัติให้อัตโนมัติ"}
                  </div>
                )}

                {[
                  "manage_chapter",
                  "delete_chapter",
                  "delete_novel",
                  "edit_novel",
                ].includes(newTicketType) && (
                  <div className="mt-5 space-y-4 rounded-xl border border-gray-700 bg-[#1b2026] p-4 sm:p-5">
                    <label className="block space-y-2 text-sm text-gray-300">
                      <span>
                        เลือกนิยาย <span className="text-rose-400">*</span>
                      </span>
                      <select
                        required
                        value={ticketNovelId}
                        onChange={(event) => {
                          const novelId = event.target.value;
                          setTicketNovelId(novelId);
                          setTicketRequestReason("");
                          if (newTicketType === "manage_chapter") {
                            setChapterRequestOperation("add");
                            setTicketChapterNumber("1");
                            setTicketChapterTitle("");
                            setTicketChapterContent("");
                          }
                          if (
                            newTicketType === "manage_chapter" ||
                            newTicketType === "delete_chapter"
                          ) {
                            void loadTicketChapters(novelId);
                          }
                        }}
                        className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                      >
                        <option value="">-- เลือกนิยายของคุณ --</option>
                        {myNovels.map((novel) => (
                          <option key={novel.id} value={novel.id}>
                            {novel.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    {newTicketType === "edit_novel" && (
                      <p className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-sm leading-6 text-blue-100">
                        เลือกนิยายแล้วกด “ไปแก้ไขข้อมูล” เพื่อแก้ไขภาพปก ชื่อเรื่อง
                        หรือผู้แต่ง ระบบจะส่งคำขอให้แอดมินตรวจสอบ
                      </p>
                    )}

                    {newTicketType === "manage_chapter" && (
                      <>
                        <label className="block space-y-2 text-sm text-gray-300">
                          <span>
                            รายการที่ต้องการ <span className="text-rose-400">*</span>
                          </span>
                          <select
                            value={chapterRequestOperation}
                            onChange={(event) => {
                              const operation = event.target
                                .value as ChapterRequestOperation;
                              setChapterRequestOperation(operation);
                              setTicketChapterId("");
                              setTicketChapterTitle("");
                              setTicketChapterContent("");
                              setTicketChapterNumber(
                                operation === "add"
                                  ? String(
                                      ticketChapters.reduce(
                                        (highest, chapter) =>
                                          Math.max(
                                            highest,
                                            chapter.chapter_number
                                          ),
                                        0
                                      ) + 1
                                    )
                                  : ""
                              );
                              if (operation === "edit" && ticketNovelId) {
                                void loadTicketChapters(ticketNovelId);
                              }
                            }}
                            className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                          >
                            <option value="add">ขอเพิ่มตอน</option>
                            <option
                              value="edit"
                              disabled={
                                ticketChaptersLoading ||
                                Boolean(ticketChapterError) ||
                                ticketChapters.length === 0
                              }
                            >
                              ขอแก้ไขตอน
                            </option>
                          </select>
                        </label>

                        {(ticketChaptersLoading || ticketChapterError) && (
                          <p
                            className={`text-sm ${
                              ticketChapterError
                                ? "text-rose-300"
                                : "text-gray-400"
                            }`}
                          >
                            {ticketChaptersLoading
                              ? "กำลังโหลดรายการตอน..."
                              : ticketChapterError}
                          </p>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className="block space-y-2 text-sm text-gray-300">
                            <span>
                              หมายเลขตอน{" "}
                              <span className="text-rose-400">*</span>
                            </span>
                            {chapterRequestOperation === "edit" ? (
                              <select
                                required
                                value={ticketChapterId}
                                disabled={
                                  ticketChaptersLoading ||
                                  ticketChapters.length === 0 ||
                                  Boolean(ticketChapterError)
                                }
                                onChange={(event) => {
                                  const chapter = ticketChapters.find(
                                    (item) => item.id === event.target.value
                                  );
                                  setTicketChapterId(event.target.value);
                                  if (chapter) {
                                    setTicketChapterNumber(
                                      String(chapter.chapter_number)
                                    );
                                    setTicketChapterTitle(
                                      chapter.title ?? ""
                                    );
                                    setTicketChapterContent(chapter.content);
                                  } else {
                                    setTicketChapterNumber("");
                                    setTicketChapterTitle("");
                                    setTicketChapterContent("");
                                  }
                                }}
                                className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400 disabled:opacity-50"
                              >
                                <option value="">
                                  {ticketChaptersLoading
                                    ? "กำลังโหลดรายการตอน..."
                                    : "-- เลือกตอนที่มีอยู่ --"}
                                </option>
                                {ticketChapters.map((chapter) => (
                                  <option key={chapter.id} value={chapter.id}>
                                    ตอนที่ {chapter.chapter_number}
                                    {chapter.title
                                      ? ` - ${chapter.title}`
                                      : ""}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="number"
                                min={1}
                                step={1}
                                required
                                value={ticketChapterNumber}
                                onChange={(event) =>
                                  setTicketChapterNumber(event.target.value)
                                }
                                className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                              />
                            )}
                          </label>
                          <label className="block space-y-2 text-sm text-gray-300">
                            <span>ชื่อตอน (ไม่บังคับ)</span>
                            <input
                              type="text"
                              maxLength={200}
                              value={ticketChapterTitle}
                              onChange={(event) =>
                                setTicketChapterTitle(event.target.value)
                              }
                              className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                            />
                          </label>
                        </div>
                        <label className="block space-y-2 text-sm text-gray-300">
                          <span>
                            เนื้อหาตอน{" "}
                            <span className="text-rose-400">*</span>
                          </span>
                          <textarea
                            required
                            maxLength={100000}
                            rows={10}
                            value={ticketChapterContent}
                            onChange={(event) =>
                              setTicketChapterContent(event.target.value)
                            }
                            className="w-full resize-y rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 leading-6 text-white outline-none focus:border-orange-400"
                          />
                        </label>
                      </>
                    )}

                    {newTicketType === "delete_chapter" && (
                      <>
                        {noAvailableChapters && (
                          <p
                            role="status"
                            className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200"
                          >
                            นิยายเรื่อง &quot;
                            {myNovels.find(
                              (novel) => novel.id === ticketNovelId
                            )?.title ?? "ที่เลือก"}&quot; ไม่มีตอน
                            จึงไม่สามารถส่งคำขอลบตอนได้
                          </p>
                        )}
                        <label className="block space-y-2 text-sm text-gray-300">
                          <span>
                            เลือกตอนที่ต้องการลบ{" "}
                            <span className="text-rose-400">*</span>
                          </span>
                          <select
                            required
                            value={ticketChapterId}
                            onChange={(event) =>
                              setTicketChapterId(event.target.value)
                            }
                            disabled={
                              ticketChaptersLoading ||
                              ticketChapters.length === 0 ||
                              Boolean(ticketChapterError)
                            }
                            className="w-full rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400 disabled:opacity-50"
                          >
                            <option value="">-- เลือกตอน --</option>
                            {ticketChapters.map((chapter) => (
                              <option key={chapter.id} value={chapter.id}>
                                ตอนที่ {chapter.chapter_number}
                                {chapter.title ? ` - ${chapter.title}` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-2 text-sm text-gray-300">
                          <span>
                            เหตุผลในการลบ{" "}
                            <span className="text-rose-400">*</span>
                          </span>
                          <textarea
                            required
                            maxLength={2000}
                            rows={3}
                            value={ticketRequestReason}
                            onChange={(event) =>
                              setTicketRequestReason(event.target.value)
                            }
                            className="w-full resize-y rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                          />
                        </label>
                      </>
                    )}

                    {newTicketType === "delete_novel" && (
                      <label className="block space-y-2 text-sm text-gray-300">
                        <span>
                          เหตุผลในการลบผลงาน{" "}
                          <span className="text-rose-400">*</span>
                        </span>
                        <textarea
                          required
                          maxLength={2000}
                          rows={3}
                          value={ticketRequestReason}
                          onChange={(event) =>
                            setTicketRequestReason(event.target.value)
                          }
                          className="w-full resize-y rounded-lg border border-gray-600 bg-[#242930] px-3 py-3 text-white outline-none focus:border-orange-400"
                        />
                      </label>
                    )}
                  </div>
                )}

                {ticketSubmitError && (
                  <p role="alert" className="mt-4 text-sm text-rose-300">
                    {ticketSubmitError}
                  </p>
                )}

                <div className="mt-7 flex flex-wrap justify-end gap-3">
                  <button
                    type="button"
                    onClick={closeNewTicketModal}
                    className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-300 transition hover:bg-white/5 hover:text-white"
                  >
                    ยกเลิก
                  </button>
                  {newTicketType === "publish_novel" ||
                  newTicketType === "publish_novel_ai" ? (
                    <button
                      type="button"
                      onClick={() => {
                        const destination =
                          newTicketType === "publish_novel_ai"
                            ? "/Novels/Create/AI"
                            : "/Novels/Create";
                        closeNewTicketModal();
                        router.push(destination);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#f97316] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-500"
                    >
                      <Plus className="h-4 w-4" />
                      {newTicketType === "publish_novel_ai"
                        ? "ไปเพิ่มผลงานด้วย AI"
                        : "ไปเพิ่มผลงาน"}
                    </button>
                  ) : newTicketType === "edit_novel" ? (
                    <button
                      type="button"
                      onClick={handleGoToNovelEditor}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#f97316] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-500"
                    >
                      <Pencil className="h-4 w-4" />
                      ไปแก้ไขข้อมูล
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={
                        newTicketType === "" ||
                        ticketSubmitting ||
                        ticketChaptersLoading ||
                        cannotSubmitChapterRequest
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-[#f97316] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {ticketSubmitting ? "กำลังส่ง..." : "สร้าง Ticket"}
                    </button>
                  )}
                </div>
              </form>
            </section>
          </div>
        )}

        {selectedTicket && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="ticket-detail-title"
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-600 bg-[#242930] p-5 shadow-2xl sm:p-7"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">
                    {getTicketTypeLabel(
                      selectedTicket.type,
                      selectedTicket.title
                    )}
                  </p>
                  <h2
                    id="ticket-detail-title"
                    className="mt-2 text-xl font-bold text-white"
                  >
                    {selectedTicket.title}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="ปิดรายละเอียด"
                  onClick={() => setSelectedTicket(null)}
                  className="rounded-md p-1 text-gray-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-5 space-y-4 text-sm">
                <p className="break-all font-mono text-xs text-gray-500">
                  Ticket ID: {selectedTicket.id}
                </p>
                <p className="text-gray-400">
                  สถานะ:{" "}
                  <span className="text-gray-200">
                    {selectedTicket.status === "pending" ? "เปิด" : "ปิดแล้ว"}
                  </span>
                </p>
                <div className="rounded-lg border border-gray-700 bg-[#1b2026] p-4">
                  <h3 className="mb-2 font-semibold text-gray-200">
                    รายละเอียด
                  </h3>
                  {selectedTicketRequest?.kind === "edit_novel" &&
                  selectedTicketRequest.coverUrl ? (
                    <>
                      <p className="mb-3 whitespace-pre-wrap break-words leading-6 text-gray-300">
                        {selectedTicketDetailsHeading}
                      </p>
                      <Image
                        src={selectedTicketRequest.coverUrl}
                        alt="ภาพปกที่ขอแก้ไข"
                        width={120}
                        height={160}
                        unoptimized
                        className="rounded-lg border border-gray-600 object-cover"
                      />
                      {selectedTicketDetailsBody.length > 0 && (
                        <p className="mt-3 whitespace-pre-wrap break-words leading-6 text-gray-300">
                          {selectedTicketDetailsBody.join("\n")}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="whitespace-pre-wrap break-words leading-6 text-gray-300">
                      {selectedTicketDetailsText}
                    </p>
                  )}
                </div>
                {selectedTicket.admin_note && (
                  <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-4">
                    <h3 className="mb-2 font-semibold text-orange-200">
                      ข้อความจากทีมงาน
                    </h3>
                    <p className="whitespace-pre-wrap break-words leading-6 text-gray-200">
                      {selectedTicket.admin_note}
                    </p>
                  </div>
                )}
                <p className="text-xs text-gray-500">
                  อัปเดตล่าสุด:{" "}
                  {formatTicketDate(
                    selectedTicket.updated_at || selectedTicket.created_at
                  )}
                </p>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  className="rounded-lg border border-gray-600 px-4 py-2 text-sm text-gray-200 transition hover:border-orange-400/60"
                >
                  ปิด
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

function ProfilePageWithSearchParams() {
  const searchParams = useSearchParams();
  const requestedUserId = searchParams.get("userId")?.trim() || null;
  const novelCreated = searchParams.get("novelCreated") === "1";
  const requestedTab = searchParams.get("tab");
  const initialTab: ProfileTicketTab =
    requestedTab === "novels" || requestedTab === "bookmarks"
      ? requestedTab
      : "tickets";

  return (
    <ProfilePageContent
      key={`${requestedUserId ?? "own-profile"}-${initialTab}`}
      requestedUserId={requestedUserId}
      novelCreated={novelCreated}
      initialTab={initialTab}
    />
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#222830] text-white flex items-center justify-center">
          กำลังโหลดข้อมูลโปรไฟล์...
        </div>
      }
    >
      <ProfilePageWithSearchParams />
    </Suspense>
  );
}
