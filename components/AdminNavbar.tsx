"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Search, Shield } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface AdminNavbarProps {
  onSearchClick?: () => void;
}

export default function AdminNavbar({ onSearchClick }: AdminNavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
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
  }, []);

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
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Shield className="h-6 w-6 shrink-0 text-[#f97316]" />
          <div className="min-w-0">
            <h1 className="whitespace-nowrap text-base font-extrabold tracking-tight sm:text-lg">
              Origin<span className="text-[#FFEBCD]">TOON</span>{" "}
              <span className="text-[#f97316]">ADMIN</span>
            </h1>
            <p className="hidden text-[11px] text-gray-400 sm:block">
              ระบบจัดการอนุมัตินิยาย สมาชิก และข้อความแจ้งเตือน
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {pathname !== "/" && (
            <Link
              href="/"
              className="rounded-md bg-[#2a303a] px-3 py-1.5 text-xs font-semibold text-gray-200 transition hover:bg-[#353d49]"
            >
              กลับหน้าหลัก
            </Link>
          )}
          {onSearchClick && (
            <button
              type="button"
              onClick={onSearchClick}
              className="flex items-center gap-1 rounded-md border border-gray-600 px-3 py-1.5 text-xs font-semibold text-gray-200 transition hover:border-gray-400"
            >
              <Search className="h-3.5 w-3.5" />
              <span>ค้นหา</span>
            </button>
          )}
          {pathname !== "/Admin" && (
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
              className="flex items-center gap-1 rounded-md border border-orange-500/50 px-3 py-1.5 text-xs font-semibold text-orange-200 transition hover:border-orange-400 hover:bg-orange-500/10"
            >
              <Shield className="h-3.5 w-3.5" />
              กลับหน้าแอดมิน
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
            <span>{logoutBusy ? "กำลังออก..." : "ออกจากระบบ"}</span>
          </button>
        </div>
      </div>
      {logoutError && (
        <p role="alert" className="mx-auto max-w-7xl px-4 pb-2 text-xs text-rose-300 sm:px-6">
          {logoutError}
        </p>
      )}
    </header>
  );
}
