"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Search, Shield, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import ThemeToggle from "@/components/ThemeToggle";

interface AdminNavbarProps {
  onSearchClick?: () => void;
}

export default function AdminNavbar({ onSearchClick }: AdminNavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isAdminDashboard =
    pathname === "/Admin" || pathname?.startsWith("/Admin/");
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const menuOpen = openMenuPath === pathname;
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number | null>(
    null
  );
  const [notificationError, setNotificationError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let checking = false;

    const loadPendingRequests = async () => {
      if (checking) return;
      checking = true;

      try {
        const response = await fetch("/api/admin/notifications", {
          cache: "no-store",
        });
        const result: {
          pendingRequestsCount?: number;
          message?: string;
        } = await response.json();

        if (response.status === 401) {
          if (!cancelled) router.replace("/Login?admin_required=1");
          return;
        }
        if (!response.ok) {
          throw new Error(result.message || "โหลดจำนวนคำขอไม่สำเร็จ");
        }
        if (
          typeof result.pendingRequestsCount !== "number" ||
          !Number.isInteger(result.pendingRequestsCount) ||
          result.pendingRequestsCount < 0
        ) {
          throw new Error("ข้อมูลแจ้งเตือนคำขอไม่ถูกต้อง");
        }

        if (!cancelled) {
          setPendingRequestsCount(result.pendingRequestsCount);
          setNotificationError("");
        }
      } catch (error) {
        console.error("Failed to load admin request notifications:", error);
        if (!cancelled) {
          setNotificationError(
            error instanceof Error ? error.message : "โหลดจำนวนคำขอไม่สำเร็จ"
          );
        }
      } finally {
        checking = false;
      }
    };

    void loadPendingRequests();
    const intervalId = window.setInterval(() => void loadPendingRequests(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [router]);

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setLogoutError("");

    try {
      const response = await fetch("/api/admin/logout", { method: "POST" });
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
      console.error("Failed to sign out admin:", error);
      setLogoutError(
        error instanceof Error ? error.message : "ออกจากระบบไม่สำเร็จ"
      );
    } finally {
      setLogoutBusy(false);
    }
  };

  return (
    <header className="sticky top-0 z-50 border-b border-gray-700/80 bg-[#1e2227]/95 backdrop-blur">
      <div className="relative mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Shield className="h-6 w-6 shrink-0 text-[#f97316]" />
          <div className="min-w-0">
            <h1 className="whitespace-nowrap text-sm font-extrabold tracking-tight sm:text-lg">
              Origin<span className="text-[#FFEBCD]">TOON</span>
              <span className="hidden text-[#f97316] sm:inline"> ADMIN</span>
            </h1>
            <p className="hidden text-[11px] text-gray-400 sm:block">
              ระบบจัดการอนุมัตินิยาย สมาชิก และข้อความแจ้งเตือน
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* แสดงปุ่มสลับธีมเฉพาะเมื่อไม่ได้อยู่ที่หน้า /Admin */}
          {!isAdminDashboard && <ThemeToggle variant="onDark" />}

          {pathname !== "/" && (
            <Link
              href="/"
              className="whitespace-nowrap rounded-md bg-[#2a303a] px-2.5 py-1.5 text-xs font-semibold text-gray-200 transition hover:bg-[#353d49] sm:px-3"
            >
              <span className="sm:hidden">หน้าหลัก</span>
              <span className="hidden sm:inline">กลับหน้าหลัก</span>
            </Link>
          )}
          {onSearchClick && (
            <button
              type="button"
              onClick={onSearchClick}
              className="hidden items-center gap-1 rounded-md border border-gray-600 px-3 py-1.5 text-xs font-semibold text-gray-200 transition hover:border-gray-400 sm:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>ค้นหา</span>
            </button>
          )}
          {!isAdminDashboard && (
            <Link
              href="/Admin"
              aria-label={
                notificationError
                  ? `กลับหน้าแอดมิน: ${notificationError}`
                  : `กลับหน้าแอดมิน มีคำขอรอดำเนินการ ${pendingRequestsCount ?? 0} รายการ`
              }
              title={
                notificationError
                  ? notificationError
                  : `${pendingRequestsCount ?? 0} คำขอรอดำเนินการ`
              }
              className="flex items-center gap-1 whitespace-nowrap rounded-md border border-orange-500/50 px-2.5 py-1.5 text-xs font-semibold text-orange-200 transition hover:border-orange-400 hover:bg-orange-500/10 sm:px-3"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="sm:hidden">แอดมิน</span>
              <span className="hidden sm:inline">กลับหน้าแอดมิน</span>
              {notificationError ? (
                <span className="ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  !
                </span>
              ) : (
                pendingRequestsCount !== null &&
                pendingRequestsCount > 0 && (
                  <span className="ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {pendingRequestsCount > 99 ? "99+" : pendingRequestsCount}
                  </span>
                )
              )}
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={logoutBusy}
            className="flex items-center gap-1.5 rounded-md border border-red-800 bg-red-950/70 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-900 disabled:cursor-wait disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {logoutBusy ? "กำลังออก..." : "ออกจากระบบ"}
            </span>
            <span className="sm:hidden">{logoutBusy ? "..." : "ออก"}</span>
          </button>
          {onSearchClick && (
            <button
              type="button"
              aria-label={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
              aria-expanded={menuOpen}
              aria-controls="admin-navbar-menu"
              onClick={() => setOpenMenuPath(menuOpen ? null : pathname)}
              className="rounded-md p-2 text-gray-200 transition hover:bg-white/10 sm:hidden"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          )}
        </div>
        {menuOpen && onSearchClick && (
          <div
            id="admin-navbar-menu"
            className="absolute right-3 top-full z-50 mt-2 min-w-40 rounded-lg border border-gray-700 bg-[#242930] p-2 shadow-xl sm:hidden"
          >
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
          </div>
        )}
      </div>
      {logoutError && (
        <p role="alert" className="mx-auto max-w-7xl px-4 pb-2 text-xs text-rose-300 sm:px-6">
          {logoutError}
        </p>
      )}
    </header>
  );
}