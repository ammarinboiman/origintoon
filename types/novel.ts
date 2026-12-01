// ===== Enums (ตรงกับ CHECK constraint ใน DB) =====
export type NovelStatus = 'ongoing' | 'completed' | 'dropped';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type UserRole = 'reader' | 'translator' | 'admin';
export type TicketType = 'publish_novel' | 'create_provider' | 'report_content' | 'general';
export type TicketStatus = 'pending' | 'approved' | 'rejected';

// ===== Interfaces (ตรงกับตาราง) =====
export interface Profile {
  id: string;              // uuid
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  created_at: string;
}

export interface Provider {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Novel {
  id: string;
  provider_id: string | null;
  title: string;
  alternative_titles: string[];
  synopsis: string | null;
  cover_url: string | null;
  author: string | null;          // ชื่อต้นฉบับ (สำหรับนิยายแปล)
  status: NovelStatus;
  approval_status: ApprovalStatus;
  is_nsfw: boolean;
  views_total: number;
  chapter_count?: number;         // computed field
  created_at: string;
  updated_at: string;
  // Join fields (ไม่ได้เก็บใน DB โดยตรง)
  provider?: Provider;
  genres?: string[];
}

export interface Chapter {
  id: string;
  novel_id: string;
  chapter_number: number;         // numeric → number
  title: string | null;
  content: string;
  approval_status: ApprovalStatus;
  views: number;
  published_at: string;
}

export interface Bookmark {
  user_id: string;
  novel_id: string;
  created_at: string;
}

export interface ReadingHistory {
  user_id: string;
  novel_id: string;
  last_chapter_id: string | null;
  updated_at: string;
}

export interface Comment {
  id: string;
  user_id: string;
  novel_id: string;
  chapter_id: string | null;
  content: string;
  created_at: string;
  // Join
  user?: Profile;
}

export interface Ticket {
  id: string;
  user_id: string;
  type: TicketType;
  target_id: string | null;
  title: string;
  details: string | null;
  status: TicketStatus;
  admin_note: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

// ===== UI Mapping (English DB → Thai Display) =====
export const STATUS_LABEL: Record<NovelStatus, string> = {
  ongoing: 'กำลังอัปเดต',
  completed: 'จบแล้ว',
  dropped: 'พักเรื่อง',
};

export const APPROVAL_LABEL: Record<ApprovalStatus, string> = {
  pending: 'รออนุมัติ',
  approved: 'อนุมัติแล้ว',
  rejected: 'ไม่อนุมัติ',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  reader: 'นักอ่าน',
  translator: 'นักเขียน',
  admin: 'แอดมิน',
};

// ===== Helper: แปลง Novel จาก DB → UI =====
export function toDisplayNovel(novel: Novel) {
  return {
    ...novel,
    statusLabel: STATUS_LABEL[novel.status],
    approvalLabel: APPROVAL_LABEL[novel.approval_status],
    providerName: novel.provider?.name ?? 'ไม่ทราบผู้เขียน',
  };
}