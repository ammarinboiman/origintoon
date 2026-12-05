"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, LogOut, Mail, Menu, Search, User, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import AdminNavbar from "@/components/AdminNavbar";

interface NavbarProps {
  onSearchClick?: () => void;
}

export default function Navbar({ onSearchClick }: NavbarProps) {
  const pathname = usePathname();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [isAdminSession, setIsAdminSession] = useState(false);
  const [adminSessionChecked, setAdminSessionChecked] = useState(false);
  const [authSessionChecked, setAuthSessionChecked] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [showMessageToast, setShowMessageToast] = useState(false);
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const menuOpen = openMenuPath === pathname;
  const previousUnreadCount = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let authStateChanged = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      authStateChanged = true;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      setAuthSessionChecked(true);
      if (!nextUser) {
        setUnreadMessages(0);
        setShowMessageToast(false);
        previousUnreadCount.current = 0;
      }
    });
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) console.error("Failed to load current session:", error);
        if (!cancelled) {
          if (!authStateChanged) setUser(data.session?.user ?? null);
          setAuthSessionChecked(true);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error("Failed to load current session:", error);
          setAuthSessionChecked(true);
        }
      });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkAdminSession = async () => {
      try {
        const response = await fetch("/api/admin/verify", {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้");
        }
        const result: { verified?: boolean } = await response.json();
        if (!cancelled) setIsAdminSession(result.verified === true);
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to check admin navbar access:", error);
          setIsAdminSession(false);
        }
      } finally {
        if (!cancelled) setAdminSessionChecked(true);
      }
    };

    void checkAdminSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const userId = user?.id;
    if (!userId || isAdminSession) {
      previousUnreadCount.current = 0;
      return;
    }

    previousUnreadCount.current = 0;
    let cancelled = false;
    const seenKey = `origintoon:messages:last-seen:${userId}`;

    const checkMessages = async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, status, admin_note, updated_at, created_at")
        .eq("user_id", userId);

      if (cancelled) return;
      if (error) {
        console.error("Failed to check message notifications:", error);
        return;
      }

      const replies = (data ?? []).filter(
        (ticket) => ticket.status !== "pending" || Boolean(ticket.admin_note?.trim())
      );
      const latestReplyTime = replies.reduce(
        (latest, ticket) =>
          Math.max(
            latest,
            Date.parse(ticket.updated_at || ticket.created_at) || 0
          ),
        0
      );

      if (window.location.pathname === "/messages") {
        try {
          localStorage.setItem(
            seenKey,
            String(Math.max(Date.now(), latestReplyTime))
          );
        } catch (storageError) {
          console.error("Unable to save message read state:", storageError);
        }
        previousUnreadCount.current = 0;
        setUnreadMessages(0);
        setShowMessageToast(false);
        return;
      }

      let lastSeenTime: number;
      try {
        const savedTime = localStorage.getItem(seenKey);
        if (savedTime === null) {
          lastSeenTime = Date.now();
          localStorage.setItem(seenKey, String(lastSeenTime));
        } else {
          lastSeenTime = Number(savedTime);
          if (!Number.isFinite(lastSeenTime)) lastSeenTime = 0;
        }
      } catch (storageError) {
        console.error("Unable to read message read state:", storageError);
        lastSeenTime = Date.now();
      }

      const unreadCount = replies.filter(
        (ticket) =>
          (Date.parse(ticket.updated_at || ticket.created_at) || 0) >
          lastSeenTime
      ).length;

      if (unreadCount > previousUnreadCount.current) {
        setShowMessageToast(true);
      }
      previousUnreadCount.current = unreadCount;
      setUnreadMessages(unreadCount);
    };

    void checkMessages();
    const intervalId = window.setInterval(() => void checkMessages(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [user?.id, isAdminSession]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (isAdminSession) return <AdminNavbar onSearchClick={onSearchClick} />;

  return (
    <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 backdrop-blur-sm sticky top-0 z-50">
      <div className="relative px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5 group shrink-0">
          <div className="text-lg sm:text-2xl font-extrabold tracking-tight flex items-center">
            <span className="text-white">Origin</span>
            <span className="text-[#FFEBCD] font-bold">TOON</span>
          </div>
          {/* Swirl Icon SVG */}
          <svg
            className="w-5 h-5 sm:w-7 sm:h-7 text-white transition-transform duration-500 group-hover:rotate-180"
            viewBox="0 0 32 32"
            fill="none"
          >
            <circle cx="16" cy="16" r="13" stroke="currentColor" strokeWidth="2.5" />
            <path
              d="M16 5C21.5 5 25 9.5 24 15C23 20.5 17.5 23 13 21.5C8.5 20 7.5 14.5 10.5 11.5C13 9 17.5 9.5 19 12.5C20 14.5 18.5 17.5 16 17.5"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </Link>

        <div className="hidden items-center gap-1.5 sm:flex sm:gap-3">
          {user && (
            <Link
              href="/messages"
              aria-label={`กล่องข้อความ${unreadMessages ? ` มีข้อความใหม่ ${unreadMessages} รายการ` : ""}`}
              className="relative flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white p-2 rounded-md"
              onClick={() => setShowMessageToast(false)}
            >
              <Mail className="w-4 h-4" />
              <span className="hidden sm:inline">ข้อความ</span>
              {unreadMessages > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#1e2227]"
                >
                  {unreadMessages > 99 ? "99+" : unreadMessages}
                </span>
              )}
            </Link>
          )}
          {onSearchClick && (
            <button
              onClick={onSearchClick}
              className="flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white p-2 rounded-md"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">ค้นหา</span>
            </button>
          )}
          {user ? (
            <>
              <Link
                href="/Profile"
                className="flex items-center gap-1 px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-gray-300"
              >
                <User className="w-4 h-4" />
                <span className="hidden sm:inline">โปรไฟล์</span>
              </Link>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1 px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-red-400 hover:text-red-400"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">ออก</span>
              </button>
            </>
          ) : (
            authSessionChecked &&
            adminSessionChecked && (
            <>
              <Link href="/Login" className="px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-gray-300">
                เข้าสู่ระบบ
              </Link>
              <Link href="/Register" className="px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-gray-300">
                สมัครสมาชิก
              </Link>
            </>
            )
          )}
        </div>
        <button
          type="button"
          aria-label={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
          aria-expanded={menuOpen}
          aria-controls="navbar-menu"
          onClick={() => setOpenMenuPath(menuOpen ? null : pathname)}
          className="rounded-md p-2 text-gray-200 transition hover:bg-white/10 sm:hidden"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        {menuOpen && (
          <nav
            id="navbar-menu"
            aria-label="เมนูหลัก"
            className="absolute right-3 top-full z-50 mt-2 min-w-48 rounded-lg border border-gray-700 bg-[#242930] p-2 shadow-xl sm:hidden"
          >
            {user && (
              <Link
                href="/messages"
                aria-label={`กล่องข้อความ${unreadMessages ? ` มีข้อความใหม่ ${unreadMessages} รายการ` : ""}`}
                onClick={() => {
                  setOpenMenuPath(null);
                  setShowMessageToast(false);
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-200 transition hover:bg-white/10"
              >
                <Mail className="h-4 w-4" />
                <span className="flex-1">ข้อความ</span>
                {unreadMessages > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                    {unreadMessages > 99 ? "99+" : unreadMessages}
                  </span>
                )}
              </Link>
            )}
            {onSearchClick && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenuPath(null);
                  onSearchClick();
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-200 transition hover:bg-white/10"
              >
                <Search className="h-4 w-4" />
                ค้นหา
              </button>
            )}
            {user ? (
              <>
                <Link
                  href="/Profile"
                  onClick={() => setOpenMenuPath(null)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-200 transition hover:bg-white/10"
                >
                  <User className="h-4 w-4" />
                  โปรไฟล์
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuPath(null);
                    void handleLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-200 transition hover:bg-white/10 hover:text-red-300"
                >
                  <LogOut className="h-4 w-4" />
                  ออกจากระบบ
                </button>
              </>
            ) : (
              authSessionChecked &&
              adminSessionChecked && (
                <>
                  <Link
                    href="/Login"
                    onClick={() => setOpenMenuPath(null)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-200 transition hover:bg-white/10"
                  >
                    เข้าสู่ระบบ
                  </Link>
                  <Link
                    href="/Register"
                    onClick={() => setOpenMenuPath(null)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-200 transition hover:bg-white/10"
                  >
                    สมัครสมาชิก
                  </Link>
                </>
              )
            )}
          </nav>
        )}
      </div>
      {showMessageToast && unreadMessages > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 top-[4.5rem] z-[60] flex max-w-sm items-center gap-3 rounded-xl border border-orange-400/30 bg-[#242930] p-3 shadow-2xl shadow-black/40"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-orange-300">
            <Bell className="h-4 w-4" />
          </span>
          <Link
            href="/messages"
            className="min-w-0 flex-1 text-sm text-white hover:text-orange-200"
            onClick={() => setShowMessageToast(false)}
          >
            มีข้อความใหม่ {unreadMessages} รายการ
            <span className="block text-xs text-gray-400">กดเพื่อเปิดกล่องข้อความ</span>
          </Link>
          <button
            type="button"
            aria-label="ปิดการแจ้งเตือน"
            onClick={() => setShowMessageToast(false)}
            className="rounded-md p-1 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </header>
  );
}