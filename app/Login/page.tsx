"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Shield, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ensureMyProfile } from "@/lib/profiles";
import Footer from "@/components/Footer";
import ThemeToggle from "@/components/ThemeToggle";

function stripThaiChars(value: string): string {
  return value.replace(/[\u0E00-\u0E7F]/g, "");
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  }
  if (lower.includes("email not confirmed")) {
    return "กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ";
  }
  if (lower.includes("too many requests")) {
    return "พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่";
  }
  return message;
}

function getSafeNext(): string | null {
  if (typeof window === "undefined") return null;
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

async function clearAdminSession() {
  const response = await fetch("/api/admin/logout", { method: "POST" });
  if (!response.ok) {
    throw new Error("ไม่สามารถออกจากโหมดผู้ดูแลระบบได้ กรุณาลองใหม่");
  }
}

function subscribeToAdminFlow(onStoreChange: () => void) {
  window.addEventListener("popstate", onStoreChange);
  return () => window.removeEventListener("popstate", onStoreChange);
}

function getAdminFlowSnapshot() {
  return new URLSearchParams(window.location.search).get("admin_required") === "1";
}

function getServerAdminFlowSnapshot() {
  return false;
}

export default function LoginPage() {
  const router = useRouter();
  const isAdminFlow = useSyncExternalStore(
    subscribeToAdminFlow,
    getAdminFlowSnapshot,
    getServerAdminFlowSnapshot
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [thaiWarning, setThaiWarning] = useState(false);

  const [error, setError] = useState("");
  const [notice] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("password_reset") ===
      "success"
      ? "เปลี่ยนรหัสผ่านสำเร็จแล้ว เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย"
      : "";
  });
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // State สำหรับ Modal OnlyADMIN
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [adminPromptDismissed, setAdminPromptDismissed] = useState(false);
  const isAdminModalVisible =
    isAdminModalOpen || (isAdminFlow && !adminPromptDismissed);
  const [adminCode, setAdminCode] = useState("");
  const [showAdminCode, setShowAdminCode] = useState(false);
  const [adminThaiWarning, setAdminThaiWarning] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [adminLocked, setAdminLocked] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const adminInputRef = useRef<HTMLInputElement>(null);

  // ถ้าล็อกอินแอดมินอยู่แล้ว ให้ดีดกลับ /Admin ทันที
  useEffect(() => {
    let cancelled = false;
    const checkAdminSession = async () => {
      try {
        const res = await fetch("/api/admin/verify", { cache: "no-store" });
        if (!cancelled && res.ok) {
          const data: { verified?: boolean } = await res.json();
          if (data.verified === true) {
            router.replace("/Admin");
          }
        }
      } catch {
        // ignore
      }
    };
    void checkAdminSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // เช็กสถานะ User ปกติจาก Supabase
  useEffect(() => {
    if (getAdminFlowSnapshot()) return;

    let cancelled = false;

    const checkExistingSession = async () => {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user || cancelled) return;

      try {
        await ensureMyProfile();
        if (!cancelled) router.replace(getSafeNext() ?? "/Profile");
      } catch (profileError) {
        console.error("Profile check failed:", profileError);
      }
    };

    checkExistingSession();
    return () => {
      cancelled = true;
    };
  }, [isAdminFlow, router]);

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sanitized = stripThaiChars(raw);
    setThaiWarning(raw !== sanitized);
    setPassword(sanitized);
  };

  const handleAdminCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sanitized = stripThaiChars(raw);
    setAdminThaiWarning(raw !== sanitized);
    setAdminCode(sanitized);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await clearAdminSession();

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) throw signInError;

      await ensureMyProfile();
      router.replace(getSafeNext() ?? "/");
      router.refresh();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเข้าสู่ระบบ";
      setError(translateAuthError(message));
      setPassword("");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError("");
    setGoogleLoading(true);

    try {
      await clearAdminSession();

      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/Login`
          : undefined;

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });

      if (oauthError) throw oauthError;
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการเข้าสู่ระบบด้วย Google";
      setError(translateAuthError(message));
      setGoogleLoading(false);
    }
  };

  const handleOpenAdminModal = () => {
    setAdminCode("");
    setShowAdminCode(false);
    setAdminThaiWarning(false);
    setAdminError("");
    setAdminPromptDismissed(false);
    setIsAdminModalOpen(true);
  };

  const handleCloseAdminModal = () => {
    if (adminLoading) return;
    setAdminPromptDismissed(true);
    setIsAdminModalOpen(false);
    setAdminCode("");
    setShowAdminCode(false);
    setAdminThaiWarning(false);
    setAdminError("");
  };

  const handleAdminSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAdminError("");

    const trimmedCode = adminCode.trim();
    if (!trimmedCode) {
      setAdminError("กรุณากรอกรหัสผ่าน");
      return;
    }

    setAdminLoading(true);
    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmedCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        setAdminError(data.message || "รหัสผ่านไม่ถูกต้อง");
        setAdminCode("");
        if (res.status === 429 || data.locked) {
          setAdminLocked(true);
        } else {
          setTimeout(() => adminInputRef.current?.focus(), 0);
        }
        return;
      }

      setAdminLocked(false);
      setAdminPromptDismissed(true);
      setIsAdminModalOpen(false);
      setAdminCode("");
      router.push("/Admin");
    } catch {
      setAdminError("ไม่สามารถตรวจสอบรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setAdminLoading(false);
    }
  };

  const isBusy = loading || googleLoading;

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 backdrop-blur-sm sticky top-0 z-50">
        <div className="px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="flex items-center gap-1.5 sm:gap-2.5 group shrink-0"
          >
            <div className="text-lg sm:text-2xl font-extrabold tracking-tight flex items-center">
              <span className="text-white">Origin</span>
              <span className="text-[#FFEBCD] font-bold">TOON</span>
            </div>
            <svg
              className="w-5 h-5 sm:w-7 sm:h-7 text-white transition-transform duration-500 group-hover:rotate-180"
              viewBox="0 0 32 32"
              fill="none"
            >
              <circle
                cx="16"
                cy="16"
                r="13"
                stroke="currentColor"
                strokeWidth="2.5"
              />
              <path
                d="M16 5C21.5 5 25 9.5 24 15C23 20.5 17.5 23 13 21.5C8.5 20 7.5 14.5 10.5 11.5C13 9 17.5 9.5 19 12.5C20 14.5 18.5 17.5 16 17.5"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </Link>

          {/* ปุ่ม ADMIN มุมขวาบน */}
          <div className="flex items-center gap-2">
            <ThemeToggle variant="onDark" />
            <button
              type="button"
              onClick={handleOpenAdminModal}
              className="px-3.5 py-1.5 rounded-md border border-gray-500/80 hover:bg-[#303742] hover:border-gray-400 text-xs sm:text-sm font-bold text-white transition cursor-pointer"
            >
              ADMIN
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center pt-16 sm:pt-20 px-4">
        <h1 className="text-[#f97316] text-xl sm:text-2xl font-extrabold mb-5">
          ยินดีต้อนรับ คุณนักเขียน
        </h1>

        <div className="w-full max-w-[320px] bg-[#c9c9c9] rounded-lg px-7 py-6 shadow-md mb-12">
          {notice && (
            <p
              role="status"
              className="mb-4 rounded border border-green-700 bg-green-100 p-2 text-xs text-green-800"
            >
              {notice}
            </p>
          )}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="email"
                className="text-xs sm:text-sm font-bold text-black"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@email.com"
                autoComplete="email"
                required
                className="w-full h-9 px-3 rounded-md border border-gray-300 bg-white text-black text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="password"
                className="text-xs sm:text-sm font-bold text-black"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={handlePasswordChange}
                  autoComplete="current-password"
                  required
                  className="w-full h-9 pl-3 pr-9 rounded-md border border-gray-300 bg-white text-black text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                  className="absolute right-2 p-1 text-gray-500 hover:text-gray-800 rounded transition"
                >
                  {showPassword ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>
              {thaiWarning && (
                <p className="text-[11px] font-medium text-amber-800">
                  กรุณาเปลี่ยนแป้นพิมพ์เป็นภาษาอังกฤษ
                </p>
              )}
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-100 p-2 rounded">
                {error}
              </p>
            )}

            <div className="flex justify-end -mt-2">
              <Link
                href="/ResetPassword"
                className="text-xs text-blue-700 hover:text-blue-900 hover:underline font-semibold"
              >
                ลืมรหัสผ่าน?
              </Link>
            </div>

            <div className="flex justify-center mt-1">
              <button
                type="submit"
                disabled={isBusy}
                className="w-28 h-8 bg-[#0878df] hover:bg-blue-700 text-white text-sm font-bold rounded-md transition disabled:opacity-50"
              >
                {loading ? "กำลังเข้าสู่ระบบ..." : "ยืนยัน"}
              </button>
            </div>
          </form>

          <div className="my-4 flex items-center gap-2">
            <div className="h-px flex-1 bg-gray-400/70" />
            <span className="text-[11px] font-semibold text-gray-700">หรือ</span>
            <div className="h-px flex-1 bg-gray-400/70" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isBusy}
            className="w-full h-9 bg-white hover:bg-gray-100 text-gray-900 text-xs sm:text-sm font-bold rounded-md border border-gray-300 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.54-1.14 2.85-2.4 3.72v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.97z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>
              {googleLoading ? "กำลังเชื่อมต่อ Google..." : "เข้าสู่ระบบด้วย Google"}
            </span>
          </button>

          <div className="flex items-center justify-center gap-3 mt-5">
            <span className="text-[11px] font-semibold text-black">
              ยังไม่มีเหรอ?
            </span>
            <Link
              href="/Register"
              className="text-xs font-bold text-blue-700 hover:text-blue-900 hover:underline"
            >
              สมัครเลย
            </Link>
          </div>
        </div>
      </main>

      <Footer />

      {/* Modal ใส่รหัสช่องเดียวสำหรับเข้าหน้าแอดมิน */}
      {isAdminModalVisible && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
          onClick={handleCloseAdminModal}
        >
          <div
            className="w-full max-w-xs bg-[#1e293b] border border-gray-600 rounded-xl p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#f97316]" />
                <h2 className="text-base font-bold">OnlyADMIN Access</h2>
              </div>
              <button
                type="button"
                onClick={handleCloseAdminModal}
                aria-label="ปิดหน้าต่าง"
                className="text-gray-400 hover:text-white p-1 rounded transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="admin-code"
                  className="block text-xs text-gray-300 mb-1.5"
                >
                  รหัสผ่านผู้ดูแลระบบ
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={adminInputRef}
                    id="admin-code"
                    type={showAdminCode ? "text" : "password"}
                    value={adminCode}
                    onChange={handleAdminCodeChange}
                    disabled={adminLocked || adminLoading}
                    placeholder="กรอกรหัสผ่าน"
                    autoFocus
                    required
                    className="w-full h-10 pl-3 pr-9 rounded-md bg-white text-black text-sm outline-none focus:ring-2 focus:ring-[#f97316] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminCode((prev) => !prev)}
                    aria-label={showAdminCode ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                    className="absolute right-2.5 p-1 text-gray-500 hover:text-gray-800 rounded transition"
                  >
                    {showAdminCode ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {adminThaiWarning && (
                  <p className="mt-1 text-[11px] text-amber-300">
                    กรุณาเปลี่ยนแป้นพิมพ์เป็นภาษาอังกฤษ
                  </p>
                )}
              </div>

              {adminError && (
                <p className="text-xs text-red-300 bg-red-950/60 border border-red-700 rounded px-2.5 py-1.5">
                  {adminError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCloseAdminModal}
                  disabled={adminLoading}
                  className="px-3 py-1.5 rounded-md bg-gray-600 hover:bg-gray-500 text-xs font-semibold transition disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={adminLoading || adminLocked}
                  className="px-4 py-1.5 rounded-md bg-[#f97316] hover:bg-orange-600 text-white text-xs font-bold transition disabled:opacity-50"
                >
                  {adminLoading ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}