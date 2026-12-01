"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Footer from "@/components/Footer";
import {
  UserRound,
  Library,
  Mail,
  Pencil,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ensureMyProfile } from "@/lib/profiles";
import type { Profile } from "@/types/novel";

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
  status: string;
  approvalStatus: string;
  coverUrl: string | null;
  chapterCount: number;
}

function isSafeUrl(url: string | null): url is string {
  if (!url) return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("/")
  );
}

function ProfilePageContent({
  requestedUserId,
  novelCreated,
}: {
  requestedUserId: string | null;
  novelCreated: boolean;
}) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [member, setMember] = useState<MemberInfo | null>(null);
  const [isOwnProfile, setIsOwnProfile] = useState(true);
  const [myNovels, setMyNovels] = useState<MyNovelItem[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);

  const novelsPerPage = 5;

  useEffect(() => {
    let isCancelled = false;

    const loadProfileAndNovels = async () => {
      setLoading(true);
      setFeedback(null);
      setCurrentPage(1);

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
          setFeedback("ไม่สามารถโหลดข้อมูลค่ายแปล / นามปากกาได้");
        }
      }

      if (isCancelled) return;

      const providerIds = (providers ?? []).map((p) => p.id);
      const firstProvider = providers?.[0];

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
            : "ยังไม่มีคำอธิบายโปรไฟล์นักเขียน / ค่ายแปล"),
      });

      if (providerIds.length > 0) {
        const { data: novelsData, error: novelsError } = await supabase
          .from("novels")
          .select(
            "id, title, author, status, approval_status, cover_url, updated_at"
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
          coverUrl: novel.cover_url,
          chapterCount: chapterCountMap[novel.id] ?? 0,
        }));

        setMyNovels(mappedNovels);
      } else {
        setMyNovels([]);
      }

      setLoading(false);
    };

    loadProfileAndNovels();

    return () => {
      isCancelled = true;
    };
  }, [requestedUserId, router]);

  const totalPages = Math.max(1, Math.ceil(myNovels.length / novelsPerPage));
  const currentNovels = myNovels.slice(
    (currentPage - 1) * novelsPerPage,
    currentPage * novelsPerPage
  );

  const handleDeleteNovel = async (novelId: string, title: string) => {
    if (!isOwnProfile) return;

    const confirmed = window.confirm(
      `ยืนยันการลบผลงาน "${title}" ใช่หรือไม่? การลบไม่สามารถย้อนกลับได้`
    );
    if (!confirmed) return;

    setFeedback(null);
    const { error } = await supabase.from("novels").delete().eq("id", novelId);

    if (error) {
      setFeedback(`ลบผลงานไม่สำเร็จ: ${error.message}`);
      return;
    }

    setMyNovels((prev) => prev.filter((n) => n.id !== novelId));
    setFeedback("ลบผลงานนิยายเรียบร้อยแล้ว");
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

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5">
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
                <div className="w-[72px] h-[72px] sm:w-[85px] sm:h-[85px] rounded-full bg-[#596675] flex items-center justify-center shrink-0 overflow-hidden">
                  {isSafeUrl(member.avatarUrl) ? (
                    <img
                      src={member.avatarUrl}
                      alt={member.username}
                      className="w-full h-full object-cover"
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
            โปรไฟล์นักเขียน / ค่ายแปล
          </h2>

          <div className="bg-[#303a46] rounded-xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="w-full sm:w-[190px] aspect-[0.86] bg-[#596675] rounded-lg shrink-0 overflow-hidden flex items-center justify-center">
                {isSafeUrl(member.avatarUrl) ? (
                  <img
                    src={member.avatarUrl}
                    alt={member.username}
                    className="w-full h-full object-cover"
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

        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl sm:text-2xl font-bold">
              {isOwnProfile
                ? "ผลงานนิยายของฉัน"
                : `ผลงานนิยายของ ${member.username}`}
            </h2>

            {isOwnProfile && (
              <Link
                href="/Novels/Create"
                className="bg-green-600 hover:bg-green-700 text-white text-xs sm:text-sm px-3 py-2 rounded-md transition-colors"
              >
                + เพิ่มผลงาน
              </Link>
            )}
          </div>

          <div className="border border-gray-600/70 rounded-lg p-3 sm:p-5 space-y-6">
            {currentNovels.length > 0 ? (
              currentNovels.map((novel) => (
                <article
                  key={novel.id}
                  className="grid grid-cols-[34%_1fr] sm:grid-cols-[180px_1fr] gap-4 sm:gap-7"
                >
                  <Link
                    href={`/Novels/${novel.id}`}
                    className="relative w-full aspect-[0.75] bg-[#d8d8d8] rounded-md overflow-hidden block"
                  >
                    {isSafeUrl(novel.coverUrl) && (
                      <img
                        src={novel.coverUrl}
                        alt={novel.title}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </Link>

                  <div className="flex flex-col min-w-0">
                    <Link
                      href={`/Novels/${novel.id}`}
                      className="font-bold text-sm sm:text-lg leading-snug mb-4 hover:text-[#f97316] transition-colors w-fit"
                    >
                      {novel.title}
                    </Link>

                    <p className="text-xs sm:text-sm text-gray-400">
                      ผู้เขียน: {novel.author}
                    </p>

                    <p className="text-xs sm:text-sm text-gray-400 mt-2">
                      สถานะ: {novel.status} ({novel.approvalStatus})
                    </p>

                    <p className="text-xs sm:text-sm mt-auto pt-5">
                      Chapter : {novel.chapterCount}
                    </p>

                    {isOwnProfile && (
                      <div className="flex flex-wrap gap-2 mt-4">
                        <Link
                          href={`/Novels/${novel.id}/Manage`}
                          className="bg-green-600 hover:bg-green-700 text-white text-xs px-3 py-1.5 rounded transition-colors"
                        >
                          จัดการตอน
                        </Link>

                        <button
                          type="button"
                          onClick={() => handleDeleteNovel(novel.id, novel.title)}
                          className="bg-red-600 hover:bg-red-700 text-white text-xs px-3 py-1.5 rounded transition-colors"
                        >
                          ลบผลงาน
                        </button>
                      </div>
                    )}
                  </div>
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
      </main>

      <Footer />
    </div>
  );
}

function ProfilePageWithSearchParams() {
  const searchParams = useSearchParams();
  const requestedUserId = searchParams.get("userId")?.trim() || null;
  const novelCreated = searchParams.get("novelCreated") === "1";

  return (
    <ProfilePageContent
      key={requestedUserId ?? "own-profile"}
      requestedUserId={requestedUserId}
      novelCreated={novelCreated}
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