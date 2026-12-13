"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Search, UserRound, X } from "lucide-react";
import NovelCard from "@/components/NovelCard";
import { supabase } from "@/lib/supabase";
import { STATUS_LABEL, toDisplayNovel, type Novel } from "@/types/novel";

export interface SearchUser {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
}

interface SearchModalProps {
  novels: Novel[];
  users?: SearchUser[];
  onClose: () => void;
}

type SearchTab = "all" | "novels" | "users";
const SEARCHABLE_STATUS_KEYS = ["ongoing", "completed"] as const;

export default function SearchModal({
  novels,
  users: initialUsers,
  onClose,
}: SearchModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<SearchTab>("all");
  const [fetchedUsers, setFetchedUsers] = useState<SearchUser[]>([]);
  const [hasFetchedUsers, setHasFetchedUsers] = useState(false);
  const users = initialUsers ?? fetchedUsers;
  const loadingUsers = !initialUsers && !hasFetchedUsers;

  // ปิด Modal เมื่อกด Escape
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // โหลดรายชื่อผู้ใช้งานจากตาราง profiles หากไม่ได้ส่ง users เข้ามาทาง props
  useEffect(() => {
    if (initialUsers) return;

    let isMounted = true;
    const fetchProfiles = async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .limit(100);

      if (!isMounted) return;
      if (error) {
        console.error("Unable to load profiles:", error);
      } else if (data) {
        setFetchedUsers(data as SearchUser[]);
      }
      setHasFetchedUsers(true);
    };

    fetchProfiles();
    return () => {
      isMounted = false;
    };
  }, [initialUsers]);

  // เปลี่ยนสถานะ Checkbox ของนิยาย
  const handleStatusChange = (status: string) => {
    setSelectedStatuses((prev) =>
      prev.includes(status)
        ? prev.filter((item) => item !== status)
        : [...prev, status]
    );
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // ค้นหานิยาย (approved แล้วตามข้อมูลที่ส่งเข้ามา)
  const filteredNovels = useMemo(() => {
    return novels.filter((novel) => {
      const matchesSearch =
        !normalizedQuery ||
        novel.title.toLowerCase().includes(normalizedQuery) ||
        novel.alternative_titles?.some((t) =>
          t.toLowerCase().includes(normalizedQuery)
        ) ||
        novel.author?.toLowerCase().includes(normalizedQuery);

      const matchesStatus =
        selectedStatuses.length === 0 ||
        selectedStatuses.includes(novel.status);

      return matchesSearch && matchesStatus;
    });
  }, [novels, normalizedQuery, selectedStatuses]);

  // ค้นหาผู้ใช้งานจาก display_name
  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      if (!normalizedQuery) return true;
      const displayName = user.display_name?.toLowerCase() ?? "";
      return displayName.includes(normalizedQuery);
    });
  }, [users, normalizedQuery]);

  const showNovels = activeTab === "all" || activeTab === "novels";
  const showUsers = activeTab === "all" || activeTab === "users";
  const totalCount =
    (showNovels ? filteredNovels.length : 0) +
    (showUsers ? filteredUsers.length : 0);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center
                 bg-black/60 backdrop-blur-sm px-3 py-10
                 overflow-y-auto"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[650px] bg-[#1e293b]
                   border border-gray-700/70 rounded-xl
                   shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="relative px-5 pt-5 pb-4 border-b border-gray-700/60">
          <h2 className="text-xl font-bold text-white text-center">ค้นหา</h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าค้นหา"
            className="absolute top-4 right-4 p-1.5
                       text-gray-400 hover:text-white
                       hover:bg-white/10 rounded-md transition"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Search Input */}
          <div className="mt-3 flex items-center bg-[#dcdcdc] rounded-md px-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อเรื่อง ผู้แต่ง หรือชื่อผู้ใช้งาน..."
              autoFocus
              className="w-full h-10 bg-transparent text-black
                         text-sm outline-none placeholder:text-gray-500"
            />
            <Search className="w-5 h-5 text-black shrink-0" />
          </div>

          {/* หมวดการค้นหา: ทั้งหมด / นิยาย / ผู้ใช้งาน */}
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {(
              [
                { key: "all", label: "ทั้งหมด" },
                { key: "novels", label: "นิยาย" },
                { key: "users", label: "ผู้ใช้งาน" },
              ] as Array<{ key: SearchTab; label: string }>
            ).map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition ${
                    isActive
                      ? "bg-[#f97316] text-white"
                      : "bg-[#0f172a]/70 text-gray-300 hover:text-white border border-gray-700/70"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Status Filters สำหรับนิยาย */}
          {showNovels && (
            <div className="flex flex-wrap gap-x-4 gap-y-2 mt-3">
              {SEARCHABLE_STATUS_KEYS.map((statusKey) => (
                <label
                  key={statusKey}
                  className="flex items-center gap-1.5
                             text-xs text-gray-300 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedStatuses.includes(statusKey)}
                    onChange={() => handleStatusChange(statusKey)}
                    className="accent-orange-500"
                  />
                  {STATUS_LABEL[statusKey]}
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Results */}
        <div className="p-3 sm:p-4">
          {totalCount > 0 ? (
            <div className="max-h-[455px] overflow-y-auto overscroll-contain pr-1 space-y-5">
              {/* ส่วนผลลัพธ์ผู้ใช้งาน */}
              {showUsers && filteredUsers.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2.5">
                    ผู้ใช้งาน ({filteredUsers.length})
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredUsers.map((user) => {
                      const titleName =
                        user.display_name?.trim() || "ผู้ใช้งาน";

                      return (
                        <Link
                          key={user.id}
                          href={`/Profile?userId=${user.id}`}
                          onClick={onClose}
                          className="flex items-center gap-3 p-2.5 rounded-lg bg-[#0f172a]/60 hover:bg-[#0f172a] border border-gray-700/60 transition"
                        >
                          <div className="relative w-10 h-10 rounded-full bg-[#334155] flex items-center justify-center shrink-0 overflow-hidden">
                            {user.avatar_url ? (
                              <Image
                                src={user.avatar_url}
 unoptimized
                                alt={titleName}
                                fill
                                sizes="40px"
                                className="object-cover"
                              />
                            ) : (
                              <UserRound className="w-5 h-5 text-gray-200" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">
                              {titleName}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ส่วนผลลัพธ์นิยาย */}
              {showNovels && filteredNovels.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2.5">
                    นิยาย ({filteredNovels.length})
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-2 gap-y-4">
                    {filteredNovels.map((novel) => (
                      <NovelCard
                        key={novel.id}
                        novel={toDisplayNovel(novel)}
                        onClick={onClose}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : loadingUsers && activeTab === "users" ? (
            <div className="py-12 text-center text-sm text-gray-400">
              กำลังโหลดรายชื่อผู้ใช้งาน...
            </div>
          ) : (
            <div className="py-12 text-center">
              <Search className="w-10 h-10 text-gray-500 mx-auto mb-3" />
              <p className="text-gray-300 font-medium">
                ไม่พบนิยายหรือผู้ใช้งานที่ค้นหา
              </p>
              <p className="text-sm text-gray-500 mt-1">
                ลองค้นหาด้วยชื่อเรื่อง ชื่อผู้แต่ง หรือชื่อผู้ใช้งานอื่น
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-700/60 flex items-center justify-between text-xs text-gray-400">
          <span>{totalCount} รายการ</span>
          <span>
            นิยาย {filteredNovels.length} · ผู้ใช้งาน {filteredUsers.length}
          </span>
        </div>
      </div>
    </div>
  );
}