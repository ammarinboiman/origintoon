"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Users,
  MessageSquareWarning,
  Ticket,
  CheckCircle2,
  XCircle,
  Trash2,
  ExternalLink,
  Search,
  Send,
  ShieldAlert,
  FileText,
  Eye,
  Languages,
  Link2,
  X,
} from "lucide-react";
import AdminNavbar from "@/components/AdminNavbar";
import ExpandableSynopsis from "@/components/ExpandableSynopsis";
import {
  formatTicketRequestDetails,
  parseTicketRequestDetails,
  ticketRequestLabelFromTitle,
  type TicketRequest,
} from "@/lib/ticketRequests";
import FlaggedText from "@/components/FlaggedText";
import ReasonAssist from "@/components/ReasonAssist";
import ChangeSummaryPanel from "@/components/ChangeSummaryPanel";
import type { ReasonAction } from "@/lib/reasonDraft";

type RoleType = "reader" | "translator" | "admin";
type ApprovalStatus = "pending" | "approved" | "rejected";
type AiRiskLevel = "low" | "medium" | "high";
// สถานะหลังแอดมินกด "ขอให้แก้ไข" (ยังเป็น pending และเปิด Ticket ค้างไว้) — ดู app/api/admin/data/route.ts
type ReviewState =
  | "awaiting_author"
  | "author_edited"
  | null;

// กำลังรอผู้เขียนแก้ → อยู่แท็บ "ไม่อนุมัติ" และห้ามอนุมัติ/ขอแก้ซ้ำ
const isWaitingForAuthor = (state: ReviewState | undefined) =>
  state === "awaiting_author";

type StatusFilter = "all" | "pending" | "approved" | "rejected";

// รอผู้เขียนแก้ = status ยังเป็น pending แต่ให้ไปแสดงในแท็บ rejected
function matchesStatusFilter(
  filter: StatusFilter,
  status: "pending" | "approved" | "rejected",
  state: ReviewState | undefined
) {
  if (filter === "all") return true;
  const waiting = status === "pending" && isWaitingForAuthor(state);
  if (filter === "pending") return status === "pending" && !waiting;
  if (filter === "rejected") return status === "rejected" || waiting;
  return status === filter;
}

function ReviewStateBadge({
  state,
  note,
}: {
  state: ReviewState | undefined;
  note?: string | null;
}) {
  if (!state) return null;
  const label =
    state === "awaiting_author"
      ? "ขอให้แก้ไขแล้ว — รอผู้เขียนแก้ (Ticket ยังเปิดอยู่)"
      : "ผู้เขียนแก้ไขแล้ว — ตรวจซ้ำได้";
  const tone = isWaitingForAuthor(state)
    ? "border-orange-700 bg-orange-950 text-orange-200"
    : "border-sky-700 bg-sky-950 text-sky-200";
  return (
    <div className="space-y-1">
      <span
        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${tone}`}
      >
        {label}
      </span>
      {note && isWaitingForAuthor(state) && (
        <p className="text-xs text-orange-200/90 whitespace-pre-wrap break-words">
          <span className="font-bold">สิ่งที่ขอให้แก้:</span> {note}
        </p>
      )}
    </div>
  );
}

interface AiScreeningResult {
  riskLevel: AiRiskLevel;
  statusLabel: string;
  copyrightSummary: string;
  legalRiskSummary: string;
  flags: string[];
  summary: string;
  checkedAt: string;
  languageAlert?: LanguageAlert | null;
  profanityAlert?: ProfanityAlert | null;
  spamAlert?: SpamAlert | null;
  otherLanguages?: string[];
}

interface SpamAlert {
  hasSpam: boolean;
  count: number;
  kinds: { kind: string; label: string; count: number }[];
  samples: { kind: string; text: string }[];
  headline: string;
}

interface ProfanityAlert {
  hasProfanity: boolean;
  count: number;
  items: { word: string; count: number }[];
  headline: string;
}

interface LanguageAlertItem {
  code: string;
  label: string;
  count: number;
  percent: number;
  samples: string[];
}

interface LanguageAlert {
  hasForeign: boolean;
  items: LanguageAlertItem[];
  scannedLetters: number;
  headline: string;
}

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
  review_state?: ReviewState;
  changes_requested_note?: string | null;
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
  review_state?: ReviewState;
  changes_requested_note?: string | null;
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
  review_state?: ReviewState;
  changes_requested_at?: string | null;
  changes_requested_note?: string | null;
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
  screenings?: Record<string, AiScreeningResult>;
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
  | {
      mode: "respond_ticket";
      ticket: TicketRow;
      decision: "approve" | "reject" | "request_changes" | null;
    }
  | null;

interface ReviewModalState {
  itemTitle: string;
  screening: AiScreeningResult;
}

interface RequestPreviewState {
  ticket: TicketRow;
  request: TicketRequest;
  currentNovel: NovelRow | null;
}

function HighlightedText({ text }: { text: string }) {
  // ส้ม = ต่างภาษา (รวมจีน), แดง = คำหยาบ
  return <FlaggedText text={text} />;
}

function RequestPreviewButtons({
  request,
  onOpen,
}: {
  request: TicketRequest;
  onOpen: () => void;
}) {
  const linkClass =
    "inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2a3342] hover:bg-[#364154] text-xs font-semibold text-gray-200 transition";
  const existingChapterNumber =
    request.kind === "delete_chapter"
      ? request.chapterNumber
      : request.kind === "manage_chapter" && request.operation === "edit"
        ? request.chapterNumber
        : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-xs font-bold text-white transition cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5" />
        <span>
          {request.kind === "manage_chapter"
            ? "Preview เนื้อหาที่ส่งมา"
            : request.kind === "edit_novel"
              ? "Preview ข้อมูลที่ขอแก้"
              : "ดูรายละเอียดคำขอ"}
        </span>
      </button>
      <Link
        href={`/Novels/${request.novelId}?preview=1`}
        target="_blank"
        className={linkClass}
      >
        <ExternalLink className="w-3.5 h-3.5" />
        <span>ดูหน้าเรื่อง</span>
      </Link>
      {existingChapterNumber !== null && (
        <Link
          href={`/Novels/${request.novelId}/Chapters/${existingChapterNumber}?preview=1`}
          target="_blank"
          className={linkClass}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>ดูตอนเดิมในระบบ</span>
        </Link>
      )}
    </div>
  );
}

function RequestPreviewModal({
  preview,
  screening,
  onClose,
}: {
  preview: RequestPreviewState;
  screening?: AiScreeningResult;
  onClose: () => void;
}) {
  const { request, ticket, currentNovel } = preview;
  const languageAlert = screening?.languageAlert?.hasForeign
    ? screening.languageAlert
    : null;
  const profanityAlert = screening?.profanityAlert?.hasProfanity
    ? screening.profanityAlert
    : null;
  const spamAlert = screening?.spamAlert?.hasSpam ? screening.spamAlert : null;

  const diffRow = (label: string, before: string, after: string) => {
    const changed = before.trim() !== after.trim();
    return (
      <div className="grid gap-2 sm:grid-cols-2" key={label}>
        <div className="rounded-lg bg-[#0f172a] border border-gray-700 p-3">
          <p className="text-[11px] font-bold text-gray-400">{label} (เดิม)</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs text-gray-300">
            {before || "-"}
          </p>
        </div>
        <div
          className={`rounded-lg border p-3 ${
            changed
              ? "bg-emerald-950/40 border-emerald-700"
              : "bg-[#0f172a] border-gray-700"
          }`}
        >
          <p className="text-[11px] font-bold text-emerald-300">
            {label} (ใหม่){changed ? "" : " — ไม่เปลี่ยน"}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs text-gray-100">
            <HighlightedText text={after || "-"} />
          </p>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-3 py-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Preview คำขอ"
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border border-gray-600 bg-[#1e293b] p-5 text-white shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-sky-300">
              Preview คำขอ • ส่งเมื่อ{" "}
              {new Date(ticket.created_at).toLocaleString("th-TH")}
            </p>
            <h2 className="mt-0.5 text-base font-bold break-words">
              {request.novelTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="ปิดหน้าต่าง Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {languageAlert && (
          <div className="rounded-lg border border-orange-500 bg-orange-950/70 p-3 text-xs text-orange-100 space-y-1">
            <p className="font-bold">⚠ {languageAlert.headline}</p>
            <p className="text-orange-200/80">
              ส่วนที่เป็นภาษาอื่น (รวมภาษาจีน) ถูกไฮไลต์สีส้มในเนื้อหาด้านล่าง
            </p>
          </div>
        )}

        {profanityAlert && (
          <div className="rounded-lg border border-red-500 bg-red-950/70 p-3 text-xs text-red-100 space-y-1">
            <p className="font-bold">⚠ {profanityAlert.headline}</p>
            <p className="text-red-200/80">
              คำหยาบถูกไฮไลต์สีแดงในเนื้อหาด้านล่าง
            </p>
          </div>
        )}

        {spamAlert && (
          <div className="rounded-lg border border-sky-500 bg-sky-950/70 p-3 text-xs text-sky-100 space-y-1">
            <p className="font-bold">⚠ {spamAlert.headline}</p>
            <p className="text-sky-200/80">
              ลิงก์ / เบอร์โทร / LINE ID / ข้อความโฆษณา ถูกไฮไลต์สีฟ้าในเนื้อหาด้านล่าง
            </p>
          </div>
        )}

        {((request.kind === "manage_chapter" && request.operation === "edit") ||
          request.kind === "edit_novel") && (
          <ChangeSummaryPanel ticketId={ticket.id} />
        )}

        {request.kind === "manage_chapter" && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded border border-sky-700 bg-sky-950 px-2 py-0.5 font-bold text-sky-200">
                {request.operation === "add" ? "ขอเพิ่มตอนใหม่" : "ขอแก้ไขตอน"}
              </span>
              <span className="font-semibold text-[#FFEBCD]">
                ตอนที่ {request.chapterNumber}
                {request.chapterTitle ? ` - ${request.chapterTitle}` : ""}
              </span>
              <span className="text-gray-400">
                {request.content.length.toLocaleString("en-US")} ตัวอักษร •{" "}
                {request.content.split(/\r?\n/).length.toLocaleString("en-US")} บรรทัด
              </span>
            </div>
            <div className="rounded-lg border border-gray-700 bg-[#0f172a] p-4">
              <div className="whitespace-pre-wrap break-words text-sm leading-7 text-gray-100">
                <HighlightedText text={request.content} />
              </div>
            </div>
          </>
        )}

        {request.kind === "edit_novel" && (
          <div className="space-y-3">
            {diffRow("ชื่อเรื่อง", currentNovel?.title ?? request.novelTitle, request.title)}
            {diffRow("ผู้แต่ง", currentNovel?.author ?? "", request.author ?? "")}
            {request.synopsis !== undefined &&
              diffRow(
                "เรื่องย่อ",
                currentNovel?.synopsis ?? "",
                request.synopsis ?? ""
              )}
            {request.coverUrl && (
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-[#0f172a] border border-gray-700 p-3">
                  <p className="text-[11px] font-bold text-gray-400">ปก (เดิม)</p>
                  {currentNovel?.cover_url ? (
                    <Image
                      src={currentNovel.cover_url}
                      alt="ปกเดิม"
                      width={120}
                      height={160}
                      unoptimized
                      className="mt-2 rounded-lg border border-gray-600 object-cover"
                    />
                  ) : (
                    <p className="mt-1 text-xs text-gray-400">ไม่มีปก</p>
                  )}
                </div>
                <div className="rounded-lg bg-emerald-950/40 border border-emerald-700 p-3">
                  <p className="text-[11px] font-bold text-emerald-300">ปก (ใหม่)</p>
                  <Image
                    src={request.coverUrl}
                    alt="ปกใหม่"
                    width={120}
                    height={160}
                    unoptimized
                    className="mt-2 rounded-lg border border-gray-600 object-cover"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {(request.kind === "delete_chapter" || request.kind === "delete_novel") && (
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-[#FFEBCD]">
              {request.kind === "delete_chapter"
                ? `ขอลบตอนที่ ${request.chapterNumber}${request.chapterTitle ? ` - ${request.chapterTitle}` : ""}`
                : "ขอลบผลงานทั้งเรื่อง"}
            </p>
            <div className="rounded-lg border border-gray-700 bg-[#0f172a] p-3">
              <p className="text-[11px] font-bold text-gray-400">เหตุผลของผู้เขียน</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-gray-100">
                {request.reason}
              </p>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#f97316] hover:bg-orange-600 text-xs font-bold text-white transition cursor-pointer"
          >
            ปิด Preview
          </button>
        </div>
      </div>
    </div>
  );
}

function AiStatusBadgeAndButton({
  itemTitle,
  screening,
  isPending,
  onOpenReview,
}: {
  itemTitle: string;
  screening?: AiScreeningResult;
  isPending: boolean;
  onOpenReview: (payload: ReviewModalState) => void;
}) {
  if (!isPending) return null;

  if (!screening) {
    return (
      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-600">
        กำลังรอผลกรองจาก AI...
      </span>
    );
  }

  const isRisky =
    screening.riskLevel === "high" || screening.riskLevel === "medium";

  const badgeClass =
    screening.riskLevel === "high"
      ? "bg-red-950/90 text-red-200 border-red-600"
      : screening.riskLevel === "medium"
        ? "bg-amber-950/90 text-amber-200 border-amber-600"
        : "bg-emerald-950/90 text-emerald-200 border-emerald-600";

  const statusText =
    screening.statusLabel ||
    (screening.riskLevel === "high"
      ? "สุ่มเสี่ยงสูง — ควรตรวจละเอียด"
      : screening.riskLevel === "medium"
        ? "มีจุดสุ่มเสี่ยง — ควรระวัง"
        : "ผ่านการกรองเบื้องต้น");

  const buttonText = isRisky
    ? "อ่านรีวิวจาก AI (จุดควรระวัง)"
    : "อ่านรีวิวจาก AI";

  const languageChipText = screening.languageAlert?.hasForeign
    ? screening.languageAlert.headline
    : screening.otherLanguages && screening.otherLanguages.length > 0
      ? `AI สงสัยว่ามีภาษาอื่น: ${screening.otherLanguages.join(" / ")}`
      : null;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-0.5">
      {screening.profanityAlert?.hasProfanity && (
        <button
          type="button"
          onClick={() => onOpenReview({ itemTitle, screening })}
          title="คลิกเพื่อดูคำหยาบที่พบ"
          className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded border border-red-500 bg-red-950/90 text-[11px] font-bold text-red-200 hover:bg-red-900 transition cursor-pointer text-left"
        >
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span className="break-words">⚠ {screening.profanityAlert.headline}</span>
        </button>
      )}
      {screening.spamAlert?.hasSpam && (
        <button
          type="button"
          onClick={() => onOpenReview({ itemTitle, screening })}
          title="คลิกเพื่อดูลิงก์/ช่องทางติดต่อที่พบ"
          className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded border border-sky-500 bg-sky-950/90 text-[11px] font-bold text-sky-200 hover:bg-sky-900 transition cursor-pointer text-left"
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="break-words">⚠ {screening.spamAlert.headline}</span>
        </button>
      )}
      {languageChipText && (
        <button
          type="button"
          onClick={() => onOpenReview({ itemTitle, screening })}
          title="คลิกเพื่อดูรายละเอียดภาษาที่พบ"
          className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded border border-orange-500 bg-orange-950/90 text-[11px] font-bold text-orange-200 hover:bg-orange-900 transition cursor-pointer text-left"
        >
          <Languages className="w-3.5 h-3.5 shrink-0" />
          <span className="break-words">⚠ {languageChipText}</span>
        </button>
      )}
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${badgeClass}`}
      >
        {isRisky ? (
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{statusText}</span>
      </span>

      <button
        type="button"
        onClick={() => onOpenReview({ itemTitle, screening })}
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white transition cursor-pointer ${
          isRisky
            ? "bg-violet-700 hover:bg-violet-600"
            : "bg-slate-700 hover:bg-slate-600"
        }`}
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>{buttonText}</span>
      </button>
    </div>
  );
}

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
  const [screeningsByKey, setScreeningsByKey] = useState<
    Record<string, AiScreeningResult>
  >({});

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

  const [reviewModal, setReviewModal] = useState<ReviewModalState | null>(null);
  const [requestPreview, setRequestPreview] =
    useState<RequestPreviewState | null>(null);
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

  const fetchAllAdminData = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await requestAdminApi<AdminDashboardData>();
      setNovels(data.novels);
      setChapters(data.chapters);
      setTickets(data.tickets);
      setComments(data.comments);
      setUsers(data.users);
      setScreeningsByKey(data.screenings ?? {});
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

  // อนุมัติเว้นว่างได้ / ปฏิเสธ-ลบ-ตอบ Ticket ต้องมีเหตุผลเสมอ (เซิร์ฟเวอร์ตรวจซ้ำอีกชั้น)
  const handleConfirmActionWithNote = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!actionModal) return;

    const trimmedNote = reasonNote.trim();
    const approvalMessageIsOptional =
      actionModal.mode === "respond_ticket" &&
      actionModal.decision === "approve";
    if (!trimmedNote && !approvalMessageIsOptional) {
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
          : actionModal.mode === "respond_ticket"
            ? actionModal.ticket.id
            : actionModal.comment.id;
    setBusyId(targetId);

    try {
      if (actionModal.mode === "reject_novel") {
        await requestAdminApi({
          action: "request_novel_changes",
          novelId: actionModal.novel.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ขอให้แก้ไขเรื่อง "${actionModal.novel.title}" แล้ว ย้ายไปแท็บ "ไม่อนุมัติ" และยังเปิด Ticket ค้างไว้จนกว่าจะอนุมัติหรือปฏิเสธ`,
        });
      } else if (actionModal.mode === "reject_chapter") {
        await requestAdminApi({
          action: "request_chapter_changes",
          chapterId: actionModal.chapter.id,
          note: trimmedNote,
        });
        setFeedback({
          type: "success",
          text: `ขอให้แก้ไขตอนที่ ${actionModal.chapter.chapter_number} แล้ว ย้ายไปแท็บ "ไม่อนุมัติ" และยังเปิด Ticket ค้างไว้จนกว่าจะอนุมัติหรือปฏิเสธ`,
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
      } else if (actionModal.mode === "respond_ticket") {
        if (actionModal.decision) {
          await requestAdminApi({
            action: "process_ticket_request",
            ticketId: actionModal.ticket.id,
            decision: actionModal.decision,
            note: trimmedNote,
          });
          setFeedback({
            type: "success",
            text:
              actionModal.decision === "approve"
                ? `ดำเนินการตามคำขอและปิด Ticket "${actionModal.ticket.title}" แล้ว`
                : actionModal.decision === "request_changes"
                  ? `ส่ง Ticket "${actionModal.ticket.title}" กลับไปแก้ไขแล้ว ย้ายไปแท็บ "ไม่อนุมัติ" โดยยังเปิด Ticket อยู่`
                  : `ปฏิเสธคำขอและปิด Ticket "${actionModal.ticket.title}" แล้ว`,
          });
        } else {
          await requestAdminApi({
            action: "reply_ticket",
            ticketId: actionModal.ticket.id,
            note: trimmedNote,
          });
          setFeedback({
            type: "success",
            text: `ตอบกลับและปิด Ticket "${actionModal.ticket.title}" แล้ว`,
          });
        }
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

  const legacyChapterRequests = tickets.flatMap((ticket) => {
    if (ticket.type !== "general" || ticket.status !== "pending") return [];

    const request = parseTicketRequestDetails(ticket.details);
    if (
      request?.kind !== "manage_chapter" ||
      ticketRequestLabelFromTitle(ticket.title) !== "จัดการตอน"
    ) {
      return [];
    }

    return [{ ticket, request }];
  });
  const chapterQuery = searchQuery.trim().toLowerCase();
  const filteredLegacyChapterRequests = legacyChapterRequests.filter(
    ({ ticket, request }) => {
      if (!matchesStatusFilter(chapterFilter, "pending", ticket.review_state)) {
        return false;
      }
      const label = `ตอนที่ ${request.chapterNumber} ${request.chapterTitle ?? ""}`;
      return (
        !chapterQuery ||
        request.novelTitle.toLowerCase().includes(chapterQuery) ||
        label.toLowerCase().includes(chapterQuery)
      );
    }
  );

  const languageAlertCount = Object.values(
    screeningsByKey as Record<string, AiScreeningResult>
  ).filter(
    (item) =>
      item.languageAlert?.hasForeign || (item.otherLanguages?.length ?? 0) > 0
  ).length;

  const profanityAlertCount = Object.values(
    screeningsByKey as Record<string, AiScreeningResult>
  ).filter((item) => item.profanityAlert?.hasProfanity).length;

  // ตัวช่วยร่างเหตุผล (ไม่ใช้ AI): ใช้เฉพาะตอนปฏิเสธ/ลบ ส่วนการอนุมัติเว้นว่างได้
  let reasonAssistAction: ReasonAction | null = null;
  let reasonAssistScreening: AiScreeningResult | undefined;
  let reasonAssistCommentText: string | undefined;
  if (actionModal) {
    if (actionModal.mode === "reject_novel") {
      reasonAssistAction = "changes";
      reasonAssistScreening = screeningsByKey[`novel:${actionModal.novel.id}`];
    } else if (actionModal.mode === "reject_chapter") {
      reasonAssistAction = "changes";
      reasonAssistScreening = screeningsByKey[`chapter:${actionModal.chapter.id}`];
    } else if (actionModal.mode === "delete_novel") {
      reasonAssistAction = "delete";
      reasonAssistScreening = screeningsByKey[`novel:${actionModal.novel.id}`];
    } else if (actionModal.mode === "delete_chapter") {
      reasonAssistAction = "delete";
      reasonAssistScreening = screeningsByKey[`chapter:${actionModal.chapter.id}`];
    } else if (actionModal.mode === "delete_comment") {
      reasonAssistAction = "comment";
      reasonAssistCommentText = actionModal.comment.content;
    } else if (
      actionModal.mode === "respond_ticket" &&
      actionModal.decision === "request_changes"
    ) {
      reasonAssistAction = "changes";
      reasonAssistScreening = screeningsByKey[`ticket:${actionModal.ticket.id}`];
    } else if (
      actionModal.mode === "respond_ticket" &&
      actionModal.decision === "reject"
    ) {
      reasonAssistAction = "reject";
      reasonAssistScreening = screeningsByKey[`ticket:${actionModal.ticket.id}`];
    }
  }

  const spamAlertCount = Object.values(
    screeningsByKey as Record<string, AiScreeningResult>
  ).filter((item) => item.spamAlert?.hasSpam).length;

  // นับเฉพาะรายการที่แอดมินต้องลงมือตรวจจริง (ไม่รวมที่ขอให้แก้แล้วและรอผู้เขียนอยู่)
  const pendingNovelsCount = novels.filter((n) =>
    matchesStatusFilter("pending", n.approval_status, n.review_state)
  ).length;
  const pendingChaptersCount =
    chapters.filter((chapter) =>
      matchesStatusFilter(
        "pending",
        chapter.approval_status,
        chapter.review_state
      )
    ).length +
    legacyChapterRequests.filter(({ ticket }) =>
      matchesStatusFilter("pending", "pending", ticket.review_state)
    ).length;
  const pendingTicketsCount = tickets.filter(
    (t) =>
      t.type === "general" &&
      matchesStatusFilter("pending", t.status, t.review_state)
  ).length;

  const filteredNovels = novels.filter((n) => {
    const matchStatus = matchesStatusFilter(
      novelFilter,
      n.approval_status,
      n.review_state
    );
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      n.title.toLowerCase().includes(q) ||
      (n.providers?.name || "").toLowerCase().includes(q);
    return matchStatus && matchQuery;
  });

  const filteredChapters = chapters.filter((chapter) => {
    const matchStatus = matchesStatusFilter(
      chapterFilter,
      chapter.approval_status,
      chapter.review_state
    );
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
    <div data-theme-lock className="min-h-screen bg-[#181c22] text-white font-sans">
      <AdminNavbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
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
            <p className="text-xs text-gray-400">คำขอ / Tickets ค้างตรวจ</p>
            <p className="text-2xl font-extrabold text-amber-400 mt-1">
              {pendingTicketsCount}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">นิยายทั้งหมดในระบบ</p>
            <p className="text-2xl font-extrabold text-white mt-1">
              {novels.length}
            </p>
          </div>
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4">
            <p className="text-xs text-gray-400">สมาชิกทั้งหมด</p>
            <p className="text-2xl font-extrabold text-sky-400 mt-1">
              {users.length}
            </p>
          </div>
        </section>

        {languageAlertCount > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-orange-500 bg-orange-950/60 px-4 py-3 text-sm text-orange-100 flex items-start gap-2"
          >
            <Languages className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              มี <b>{languageAlertCount}</b> รายการที่รอตรวจและพบภาษานอกเหนือไทย/อังกฤษ (รวมภาษาจีน)
              — ดูป้ายสีส้ม “⚠ พบภาษาอื่น” ในแต่ละรายการก่อนอนุมัติ
            </span>
          </div>
        )}

        {profanityAlertCount > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-red-500 bg-red-950/60 px-4 py-3 text-sm text-red-100 flex items-start gap-2"
          >
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              มี <b>{profanityAlertCount}</b> รายการที่รอตรวจและพบคำหยาบ
              — ดูป้ายสีแดง “⚠ พบคำหยาบ” ในแต่ละรายการก่อนอนุมัติ
            </span>
          </div>
        )}

        {spamAlertCount > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-sky-500 bg-sky-950/60 px-4 py-3 text-sm text-sky-100 flex items-start gap-2"
          >
            <Link2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              มี <b>{spamAlertCount}</b> รายการที่รอตรวจและพบลิงก์ / เบอร์โทร / LINE ID / ข้อความโฆษณา
              — ดูป้ายสีฟ้า “⚠ พบโฆษณา/ช่องทางติดต่อ” ในแต่ละรายการก่อนอนุมัติ
            </span>
          </div>
        )}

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
              className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}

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
              <span>คิวอนุมัติตอน ({pendingChaptersCount})</span>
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
              <span>คำขอ / แจ้งเตือน (รอตรวจ {pendingTicketsCount})</span>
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

        {loadingData ? (
          <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-10 text-center text-sm text-gray-400">
            กำลังโหลดข้อมูลและให้ AI กรองรายการรออนุมัติ...
          </div>
        ) : (
          <>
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
                    {filteredNovels.map((novel) => {
                      const novelScreening = screeningsByKey[`novel:${novel.id}`];

                      return (
                        <div
                          key={novel.id}
                          className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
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
                                {novel.providers?.name ||
                                  novel.author ||
                                  "ไม่ระบุ"}
                              </span>{" "}
                              • ส่งเมื่อ{" "}
                              {new Date(novel.created_at).toLocaleString("th-TH")}
                            </p>

                            <ReviewStateBadge
                              state={novel.review_state}
                              note={novel.changes_requested_note}
                            />

                            {novel.synopsis && (
                              <ExpandableSynopsis
                                text={novel.synopsis}
                                className="max-w-3xl text-xs text-gray-400"
                              />
                            )}

                            <AiStatusBadgeAndButton
                              itemTitle={`เรื่อง: ${novel.title}`}
                              screening={novelScreening}
                              isPending={
                                novel.approval_status === "pending" &&
                                !isWaitingForAuthor(novel.review_state)
                              }
                              onOpenReview={setReviewModal}
                            />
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

                            {novel.approval_status !== "approved" &&
                              !isWaitingForAuthor(novel.review_state) && (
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

                            {novel.approval_status !== "approved" &&
                              !isWaitingForAuthor(novel.review_state) && (
                              <button
                                type="button"
                                disabled={busyId === novel.id}
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "reject_novel",
                                    novel,
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>ขอให้แก้ไข</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busyId === novel.id}
                              onClick={() => {
                                setReasonNote("");
                                setActionModal({
                                  mode: "delete_novel",
                                  novel,
                                });
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>
                                {isWaitingForAuthor(novel.review_state)
                                  ? "ปฏิเสธและลบ (ปิด Ticket)"
                                  : "ลบนิยาย"}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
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

                {filteredChapters.length === 0 &&
                filteredLegacyChapterRequests.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ไม่พบรายการตอนในหมวดนี้
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredChapters.map((chapter) => {
                      const chapterScreening =
                        screeningsByKey[`chapter:${chapter.id}`];

                      return (
                        <div
                          key={chapter.id}
                          className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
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
                              {new Date(chapter.published_at).toLocaleString(
                                "th-TH"
                              )}
                            </p>

                            <ReviewStateBadge
                              state={chapter.review_state}
                              note={chapter.changes_requested_note}
                            />

                            <AiStatusBadgeAndButton
                              itemTitle={`${chapter.novels?.title || "นิยาย"} — ตอนที่ ${chapter.chapter_number}${chapter.title ? ` - ${chapter.title}` : ""}`}
                              screening={chapterScreening}
                              isPending={
                                chapter.approval_status === "pending" &&
                                !isWaitingForAuthor(chapter.review_state)
                              }
                              onOpenReview={setReviewModal}
                            />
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

                            {chapter.approval_status !== "approved" &&
                              !isWaitingForAuthor(chapter.review_state) && (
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

                            {chapter.approval_status !== "approved" && (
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
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>ปฏิเสธและลบ</span>
                              </button>
                            )}

                            {chapter.approval_status !== "approved" &&
                              !isWaitingForAuthor(chapter.review_state) && (
                              <button
                                type="button"
                                disabled={busyId === chapter.id}
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({ mode: "reject_chapter", chapter });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>ขอให้แก้ไข</span>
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
                      );
                    })}

                    {filteredLegacyChapterRequests.map(({ ticket, request }) => {
                      const reqScreening =
                        screeningsByKey[`ticket:${ticket.id}`];

                      return (
                        <div
                          key={ticket.id}
                          className="bg-[#1e2530] border border-amber-700/70 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-amber-950 text-amber-300 border border-amber-700">
                                pending
                              </span>
                              <h2 className="text-base font-bold text-white">
                                ตอนที่ {request.chapterNumber}
                                {request.chapterTitle
                                  ? ` - ${request.chapterTitle}`
                                  : ""}
                              </h2>
                              <span className="text-xs text-amber-200">
                                คำขอจากหน้า Manage
                              </span>
                            </div>
                            <p className="text-xs text-gray-300">
                              เรื่อง:{" "}
                              <span className="font-semibold text-[#FFEBCD]">
                                {request.novelTitle}
                              </span>{" "}
                              •{" "}
                              {request.operation === "add"
                                ? "ขอเพิ่มตอน"
                                : "ขอแก้ไขตอน"}{" "}
                              • ส่งเมื่อ{" "}
                              {new Date(ticket.created_at).toLocaleString(
                                "th-TH"
                              )}
                            </p>

                            <ReviewStateBadge
                              state={ticket.review_state}
                              note={ticket.changes_requested_note}
                            />

                            <AiStatusBadgeAndButton
                              itemTitle={`${request.novelTitle} — ตอนที่ ${request.chapterNumber}${request.chapterTitle ? ` - ${request.chapterTitle}` : ""}`}
                              screening={reqScreening}
                              isPending={
                                ticket.status === "pending" &&
                                !isWaitingForAuthor(ticket.review_state)
                              }
                              onOpenReview={setReviewModal}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <RequestPreviewButtons
                              request={request}
                              onOpen={() =>
                                setRequestPreview({
                                  ticket,
                                  request,
                                  currentNovel:
                                    novels.find((n) => n.id === request.novelId) ??
                                    null,
                                })
                              }
                            />
                            {!isWaitingForAuthor(ticket.review_state) && (
                              <button
                                type="button"
                                disabled={busyId === ticket.id}
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "respond_ticket",
                                    ticket,
                                    decision: "approve",
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>ดำเนินการ</span>
                              </button>
                            )}
                            {!isWaitingForAuthor(ticket.review_state) && (
                              <button
                                type="button"
                                disabled={busyId === ticket.id}
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "respond_ticket",
                                    ticket,
                                    decision: "request_changes",
                                  });
                                }}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>ปฏิเสธให้แก้ไข</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === ticket.id}
                              onClick={() => {
                                setReasonNote("");
                                setActionModal({
                                  mode: "respond_ticket",
                                  ticket,
                                  decision: "reject",
                                });
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>ปฏิเสธและปิด Ticket</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === "tickets" && (
              <section className="space-y-3">
                {tickets.length === 0 ? (
                  <div className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-8 text-center text-sm text-gray-400">
                    ยังไม่มีรายการคำขอหรือข้อความแจ้งเตือน
                  </div>
                ) : (
                  tickets.map((t) => {
                    const ticketRequest =
                      t.type === "general"
                        ? parseTicketRequestDetails(t.details)
                        : null;
                    const requestLabel = ticketRequestLabelFromTitle(t.title);
                    const ticketDetailsText = ticketRequest
                      ? formatTicketRequestDetails(ticketRequest)
                      : t.details || "";
                    const [ticketDetailsHeading, ...ticketDetailsBody] =
                      ticketDetailsText.split("\n");
                    const ticketWaiting = isWaitingForAuthor(t.review_state);
                    const ticketStatusLabel =
                      t.status === "pending"
                        ? ticketWaiting
                          ? "รอผู้เขียนแก้ไข"
                          : "รอดำเนินการ"
                        : t.status === "approved"
                          ? "ดำเนินการแล้ว"
                          : "ปฏิเสธแล้ว";
                    const ticketStatusClass =
                      t.status === "pending"
                        ? "border-amber-700 bg-amber-950 text-amber-300"
                        : t.status === "approved"
                          ? "border-green-700 bg-green-950 text-green-300"
                          : "border-red-700 bg-red-950 text-red-300";

                    const isChapterManageTicket =
                      t.type === "general" &&
                      t.status === "pending" &&
                      (ticketRequest?.kind === "manage_chapter" ||
                        ticketRequest?.kind === "edit_novel");
                    const ticketScreening = screeningsByKey[`ticket:${t.id}`];

                    return (
                      <div
                        key={t.id}
                        className="bg-[#1e2530] border border-gray-700/70 rounded-xl p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-gray-700 text-[11px] font-semibold">
                              {requestLabel
                                ? `คำขอ: ${requestLabel}`
                                : t.type}
                            </span>
                            <span
                              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${ticketStatusClass}`}
                            >
                              {ticketStatusLabel}
                            </span>
                            <h3 className="text-sm font-bold text-white">
                              {t.title}
                            </h3>
                          </div>
                          <span className="text-xs text-gray-400">
                            ผู้รับ:{" "}
                            {t.profiles?.display_name || t.user_id.slice(0, 8)}{" "}
                            • {new Date(t.created_at).toLocaleString("th-TH")}
                          </span>
                        </div>

                        {t.details && (
                          <div className="space-y-3 text-xs text-gray-300">
                            {ticketRequest?.kind === "edit_novel" &&
                            ticketRequest.coverUrl ? (
                              <>
                                <p className="whitespace-pre-wrap break-words">
                                  {ticketDetailsHeading}
                                </p>
                                <Image
                                  src={ticketRequest.coverUrl}
                                  alt="ภาพปกที่ขอแก้ไข"
                                  width={120}
                                  height={160}
                                  unoptimized
                                  className="rounded-lg border border-gray-600 object-cover"
                                />
                                {ticketDetailsBody.length > 0 && (
                                  <p className="whitespace-pre-wrap break-words">
                                    {ticketDetailsBody.join("\n")}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="whitespace-pre-wrap break-words">
                                {ticketDetailsText}
                              </p>
                            )}
                          </div>
                        )}

                        {ticketRequest && (
                          <RequestPreviewButtons
                            request={ticketRequest}
                            onOpen={() =>
                              setRequestPreview({
                                ticket: t,
                                request: ticketRequest,
                                currentNovel:
                                  novels.find(
                                    (n) => n.id === ticketRequest.novelId
                                  ) ?? null,
                              })
                            }
                          />
                        )}

                        <ReviewStateBadge
                          state={t.review_state}
                          note={t.changes_requested_note}
                        />

                        {isChapterManageTicket && !ticketWaiting && (
                          <AiStatusBadgeAndButton
                            itemTitle={t.title}
                            screening={ticketScreening}
                            isPending={t.status === "pending"}
                            onOpenReview={setReviewModal}
                          />
                        )}

                        {t.admin_note && (
                          <div className="rounded-lg bg-[#141920] border border-orange-500/40 px-3 py-2 text-xs text-orange-200">
                            <span className="font-bold text-[#f97316]">
                              ข้อความจากแอดมิน:{" "}
                            </span>
                            {t.admin_note}
                          </div>
                        )}

                        {t.type === "general" && t.status === "pending" && (
                          <div className="flex flex-wrap justify-end gap-2">
                            {!ticketWaiting && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "respond_ticket",
                                    ticket: t,
                                    decision: "approve",
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-600 cursor-pointer"
                              >
                                ดำเนินการและปิด
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setReasonNote("");
                                setActionModal({
                                  mode: "respond_ticket",
                                  ticket: t,
                                  decision: "reject",
                                });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-600 cursor-pointer"
                            >
                              {ticketWaiting ? "ปฏิเสธและปิด Ticket" : "ปฏิเสธคำขอ"}
                            </button>
                            {isChapterManageTicket && !ticketWaiting && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "respond_ticket",
                                    ticket: t,
                                    decision: "request_changes",
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-600 cursor-pointer"
                              >
                                ปฏิเสธให้แก้ไข
                              </button>
                            )}
                            {!ticketRequest && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonNote("");
                                  setActionModal({
                                    mode: "respond_ticket",
                                    ticket: t,
                                    decision: null,
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f97316] px-3 py-2 text-xs font-semibold text-white transition hover:bg-orange-600 cursor-pointer"
                              >
                                <Send className="h-3.5 w-3.5" />
                                ตอบกลับและปิด Ticket
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            )}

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

      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
          onClick={() => setReviewModal(null)}
        >
          <div
            className="w-full max-w-lg bg-[#1e293b] border border-gray-600 rounded-xl p-5 text-white shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-violet-300">
                  รีวิวการคัดกรองเบื้องต้นจาก AI
                </p>
                <h2 className="text-base font-bold text-white mt-0.5">
                  {reviewModal.itemTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="ปิดหน้าต่างรีวิว"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded border text-xs font-bold ${
                  reviewModal.screening.riskLevel === "high"
                    ? "bg-red-950 text-red-200 border-red-600"
                    : reviewModal.screening.riskLevel === "medium"
                      ? "bg-amber-950 text-amber-200 border-amber-600"
                      : "bg-emerald-950 text-emerald-200 border-emerald-600"
                }`}
              >
                {reviewModal.screening.statusLabel}
              </span>
              <span className="text-[11px] text-gray-400">
                ตรวจเมื่อ{" "}
                {new Date(reviewModal.screening.checkedAt).toLocaleString(
                  "th-TH"
                )}
              </span>
            </div>

            {(reviewModal.screening.languageAlert?.hasForeign ||
              (reviewModal.screening.otherLanguages?.length ?? 0) > 0) && (
              <div className="rounded-lg border border-orange-500 bg-orange-950/60 p-3 space-y-2">
                <p className="text-xs font-bold text-orange-200">
                  ⚠ ตรวจพบภาษาอื่น (ภาษาที่อนุญาต: ไทย, อังกฤษ)
                </p>
                {reviewModal.screening.languageAlert?.items.map((item) => (
                  <div
                    key={item.code}
                    className="rounded-md bg-[#0f172a]/80 border border-orange-800/60 px-2.5 py-2 text-xs text-orange-50"
                  >
                    <p className="font-semibold">
                      {item.label} — {item.count.toLocaleString("en-US")} ตัวอักษร (
                      {item.percent}% ของตัวอักษรทั้งหมด)
                    </p>
                    {item.samples.length > 0 && (
                      <p className="mt-0.5 break-words text-orange-200/90">
                        ตัวอย่าง: {item.samples.join("  |  ")}
                      </p>
                    )}
                  </div>
                ))}
                {(reviewModal.screening.otherLanguages?.length ?? 0) > 0 && (
                  <p className="text-xs text-orange-100">
                    AI สงสัยว่ามีภาษาที่ใช้อักษรละติน:{" "}
                    {reviewModal.screening.otherLanguages?.join(" / ")}
                  </p>
                )}
              </div>
            )}

            {reviewModal.screening.profanityAlert?.hasProfanity && (
              <div className="rounded-lg border border-red-500 bg-red-950/60 p-3 space-y-2">
                <p className="text-xs font-bold text-red-200">
                  ⚠ {reviewModal.screening.profanityAlert.headline}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {reviewModal.screening.profanityAlert.items.map((item) => (
                    <span
                      key={item.word}
                      className="rounded-md bg-[#0f172a]/80 border border-red-800/60 px-2.5 py-1 text-xs text-red-50"
                    >
                      {item.word} ×{item.count}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {reviewModal.screening.spamAlert?.hasSpam && (
              <div className="rounded-lg border border-sky-500 bg-sky-950/60 p-3 space-y-2">
                <p className="text-xs font-bold text-sky-200">
                  ⚠ {reviewModal.screening.spamAlert.headline}
                </p>
                <p className="text-[11px] text-sky-200/70">
                  ตรวจด้วยกฎ (regex) ไม่ได้ใช้ AI — ดูบริบทเองว่าเป็นส่วนของเนื้อเรื่องหรือโฆษณาจริง
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {reviewModal.screening.spamAlert.samples.map((item, idx) => (
                    <span
                      key={`${item.kind}-${idx}`}
                      className="rounded-md bg-[#0f172a]/80 border border-sky-800/60 px-2.5 py-1 text-xs text-sky-50 break-all"
                    >
                      {item.text}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg bg-[#0f172a] border border-gray-700 p-3 space-y-1">
              <p className="text-xs font-bold text-[#FFEBCD]">สรุปภาพรวมจาก AI</p>
              <p className="text-xs text-gray-200 leading-relaxed">
                {reviewModal.screening.summary}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-[#0f172a] border border-gray-700 p-3 space-y-1">
                <p className="text-xs font-bold text-amber-300">
                  ลิขสิทธิ์ / การคัดลอก
                </p>
                <p className="text-xs text-gray-200 leading-relaxed">
                  {reviewModal.screening.copyrightSummary}
                </p>
              </div>
              <div className="rounded-lg bg-[#0f172a] border border-gray-700 p-3 space-y-1">
                <p className="text-xs font-bold text-rose-300">
                  คำสุ่มเสี่ยง / ผลทางกฎหมาย
                </p>
                <p className="text-xs text-gray-200 leading-relaxed">
                  {reviewModal.screening.legalRiskSummary}
                </p>
              </div>
            </div>

            {reviewModal.screening.flags.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-gray-200">
                  จุดสังเกตที่ AI พบ
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {reviewModal.screening.flags.map((flag, idx) => (
                    <span
                      key={`${flag}-${idx}`}
                      className="rounded-md bg-violet-950/60 border border-violet-700/70 px-2.5 py-1 text-xs text-violet-100"
                    >
                      {flag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-gray-400 leading-relaxed">
              หมายเหตุ: AI ทำหน้าที่เป็นผู้ช่วยกรองและชี้จุดควรระวังเบื้องต้น
              การอนุมัติหรือปฏิเสธขั้นสุดท้ายยังต้องให้ผู้ดูแลระบบตัดสินใจ
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="px-4 py-1.5 rounded-lg bg-[#f97316] hover:bg-orange-600 text-xs font-bold text-white transition cursor-pointer"
              >
                ปิดรีวิว
              </button>
            </div>
          </div>
        </div>
      )}

      {requestPreview && (
        <RequestPreviewModal
          preview={requestPreview}
          screening={screeningsByKey[`ticket:${requestPreview.ticket.id}`]}
          onClose={() => setRequestPreview(null)}
        />
      )}

      {actionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
          onClick={() => {
            if (!busyId) {
              setActionModal(null);
              setReasonNote("");
            }
          }}
        >
          <div
            className="w-full max-w-lg bg-[#1e293b] border border-gray-600 rounded-xl p-5 text-white shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-[#f97316]">
              {actionModal.mode === "reject_novel" &&
                `ขอให้แก้ไขเรื่อง: ${actionModal.novel.title}`}
              {actionModal.mode === "reject_chapter" &&
                `ขอให้แก้ไขตอนที่ ${actionModal.chapter.chapter_number}`}
              {actionModal.mode === "delete_chapter" &&
                `ยืนยันลบตอนที่ ${actionModal.chapter.chapter_number}`}
              {actionModal.mode === "delete_novel" &&
                `ยืนยันลบนิยายเรื่อง: ${actionModal.novel.title}`}
              {actionModal.mode === "delete_comment" &&
                "ยืนยันลบความคิดเห็นที่ไม่เหมาะสม"}
              {actionModal.mode === "respond_ticket" &&
                actionModal.decision === "approve" &&
                `ดำเนินการคำขอ: ${actionModal.ticket.title}`}
              {actionModal.mode === "respond_ticket" &&
                actionModal.decision === "reject" &&
                `ปฏิเสธคำขอ: ${actionModal.ticket.title}`}
              {actionModal.mode === "respond_ticket" &&
                actionModal.decision === "request_changes" &&
                `ขอให้แก้ไข: ${actionModal.ticket.title}`}
              {actionModal.mode === "respond_ticket" &&
                actionModal.decision === null &&
                `ตอบกลับ Ticket: ${actionModal.ticket.title}`}
            </h2>

            <p className="text-xs text-gray-300">
              {actionModal.mode === "respond_ticket"
                ? actionModal.decision === "approve"
                  ? "ระบบจะดำเนินการตามคำขอและปิด Ticket เมื่อสำเร็จ ข้อความถึงผู้ใช้ไม่บังคับ"
                  : actionModal.decision === "request_changes"
                    ? "กดปุ่มเหตุผลด้านล่างเพื่อวางข้อความ (กดได้หลายข้อ แก้ไขต่อได้) ต้องระบุสิ่งที่ต้องแก้ก่อนส่ง — Ticket จะยังเปิดอยู่"
                    : actionModal.decision === "reject"
                    ? "คำขอจะถูกปฏิเสธและปิด Ticket โดยไม่มีการเปลี่ยนแปลงข้อมูล"
                    : "ข้อความนี้จะถูกส่งไปยัง Ticket ของผู้ใช้และเปลี่ยนสถานะเป็นปิดแล้ว"
                : actionModal.mode === "reject_novel" ||
                    actionModal.mode === "reject_chapter"
                  ? "กดปุ่มเหตุผลด้านล่างเพื่อวางข้อความ (กดได้หลายข้อ แก้ไขต่อได้) ต้องระบุสิ่งที่ต้องแก้ก่อนส่ง — รายการจะไปอยู่แท็บ \"ไม่อนุมัติ\" และ Ticket ยังเปิดอยู่"
                  : "ข้อความนี้จะถูกส่งไปยังกล่องแจ้งเตือนของเจ้าของผลงาน/ผู้ใช้แบบทางเดียวเพื่อให้ทราบเหตุผล"}
            </p>

            <form onSubmit={handleConfirmActionWithNote} className="space-y-3">
              <div>
                <label
                  htmlFor="admin-reason"
                  className="block text-xs font-semibold text-gray-200 mb-1"
                >
                  {actionModal.mode === "respond_ticket" &&
                  actionModal.decision === "reject"
                    ? "เหตุผลที่ปฏิเสธ *"
                    : actionModal.mode === "respond_ticket" &&
                      actionModal.decision === "approve"
                      ? "ข้อความจากทีมงาน (ไม่บังคับ)"
                      : actionModal.mode === "respond_ticket"
                        ? "ข้อความจากทีมงาน *"
                        : "ระบุเหตุผลจากแอดมิน *"}
                </label>
                {reasonAssistAction && (
                  <div className="mb-2">
                    <ReasonAssist
                      action={reasonAssistAction}
                      signals={
                        reasonAssistScreening
                          ? {
                              profanity: reasonAssistScreening.profanityAlert,
                              language: reasonAssistScreening.languageAlert,
                              spam: reasonAssistScreening.spamAlert,
                            }
                          : undefined
                      }
                      scanText={reasonAssistCommentText}
                      value={reasonNote}
                      onChange={setReasonNote}
                    />
                  </div>
                )}
                <textarea
                  id="admin-reason"
                  rows={3}
                  required={
                    actionModal.mode !== "respond_ticket" ||
                    actionModal.decision !== "approve"
                  }
                  maxLength={2000}
                  autoFocus
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  placeholder={
                    actionModal.mode === "respond_ticket"
                      ? actionModal.decision === "reject"
                        ? "ระบุเหตุผลที่ไม่สามารถดำเนินการตามคำขอได้..."
                        : actionModal.decision === "approve"
                          ? "เว้นว่างได้ หากไม่มีข้อความเพิ่มเติม..."
                          : "พิมพ์ข้อความแจ้งผลหรือคำตอบให้ผู้ใช้..."
                      : "เช่น เนื้อหาละเมิดลิขสิทธิ์ / ใช้คำไม่เหมาะสม / ข้อมูลไม่ครบถ้วน..."
                  }
                  className="w-full rounded-lg bg-[#0f172a] border border-gray-600 p-2.5 text-sm text-white outline-none focus:border-[#f97316]"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => {
                    setActionModal(null);
                    setReasonNote("");
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-gray-600 hover:bg-gray-500 text-xs font-semibold transition cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={
                    Boolean(busyId) ||
                    (!reasonNote.trim() &&
                      !(
                        actionModal.mode === "respond_ticket" &&
                        actionModal.decision === "approve"
                      ))
                  }
                  title={
                    !reasonNote.trim() &&
                    !(
                      actionModal.mode === "respond_ticket" &&
                      actionModal.decision === "approve"
                    )
                      ? "ต้องระบุเหตุผลก่อนส่ง"
                      : undefined
                  }
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#f97316] hover:bg-orange-600 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {busyId
                      ? "กำลังดำเนินการ..."
                      : actionModal.mode === "respond_ticket"
                        ? actionModal.decision === "approve"
                          ? "ดำเนินการและปิด Ticket"
                          : actionModal.decision === "reject"
                            ? "ปฏิเสธและปิด Ticket"
                            : actionModal.decision === "request_changes"
                              ? "ส่งกลับให้แก้ไข (เปิด Ticket ต่อ)"
                              : "ส่งคำตอบและปิด Ticket"
                        : "ยืนยันและส่งข้อความแจ้งเตือน"}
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
