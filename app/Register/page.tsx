"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ensureMyProfile } from "@/lib/profiles";
import { isPasswordValid } from "@/lib/passwordValidation";
import Footer from "@/components/Footer";
import ThemeToggle from "@/components/ThemeToggle";
import { Eye, EyeOff } from "lucide-react";

function stripThaiChars(value: string): string {
  return value.replace(/[\u0E00-\u0E7F]/g, "");
}

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [thaiWarning, setThaiWarning] = useState(false);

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

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sanitized = stripThaiChars(raw);
    setThaiWarning(raw !== sanitized);
    setPassword(sanitized);
  };

  const handleConfirmPasswordChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const raw = e.target.value;
    const sanitized = stripThaiChars(raw);
    setThaiWarning(raw !== sanitized);
    setConfirmPassword(sanitized);
  };

  const isPasswordMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      setError("กรุณากรอก Username");
      return;
    }

    if (password !== confirmPassword) {
      setError("รหัสผ่านไม่ตรงกัน");
      return;
    }

    if (!isPasswordValid(password)) {
      setError(
        "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร รวมถึงตัวพิมพ์ใหญ่ (A-Z) และตัวเลข (0-9)"
      );
      return;
    }

    setLoading(true);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { username: username.trim() },
        },
      });

      if (signUpError) throw signUpError;

      if (data.session && data.user) {
        await ensureMyProfile();
        router.replace("/");
        router.refresh();
      } else {
        setError("สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลเพื่อยืนยันก่อนเข้าสู่ระบบ");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสมัครสมาชิก");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 backdrop-blur-sm sticky top-0 z-50">
        <div className="px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5 group shrink-0">
            <div className="text-lg sm:text-2xl font-extrabold tracking-tight flex items-center">
              <span className="text-white">Origin</span>
              <span className="text-[#FFEBCD] font-bold">TOON</span>
            </div>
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
          <ThemeToggle variant="onDark" />
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center pt-10 sm:pt-14 px-4">
        <div className="text-center flex flex-col items-center mb-6">
          <h1 className="text-[#f97316] text-xl sm:text-2xl font-extrabold mb-2">
            สมัครสมาชิก!
          </h1>
          <p className="text-white text-sm sm:text-base font-bold">
            แล้วกลายเป็นนักเขียนที่สร้างสรรค์ผลงานของคุณเอง
          </p>
        </div>

        <div className="w-full max-w-[320px] bg-[#c9c9c9] rounded-lg px-7 py-6 shadow-md mb-12">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="username" className="text-xs sm:text-sm font-bold text-black">
                Username
              </label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="เช่น SushiMA1112"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-xs sm:text-sm font-bold text-black">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@email.com"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="password"
                className="text-xs sm:text-sm font-bold text-black leading-tight"
              >
                Password
              </label>

              <div className="relative flex items-center">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={handlePasswordChange}
                  placeholder="อย่างน้อย 8 ตัวอักษร (A-Z, 0-9)"
                  minLength={8}
                  required
                  className="w-full h-9 pl-3 pr-9 rounded-md border border-gray-300 bg-white text-sm text-black placeholder:text-gray-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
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

              <p className="text-[11px] leading-snug text-gray-600">
                อย่างน้อย 8 ตัวอักษร มีตัวพิมพ์ใหญ่ (A-Z) และตัวเลข (0-9)
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="confirmPassword"
                className="text-xs sm:text-sm font-bold text-black leading-tight"
              >
                Confirm Password
              </label>

              <div className="relative flex items-center">
                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={handleConfirmPasswordChange}
                  placeholder="ยืนยันรหัสผ่านอีกครั้ง"
                  required
                  className={`w-full h-9 pl-3 pr-9 rounded-md border bg-white text-sm text-black placeholder:text-gray-400 outline-none transition ${
                    isPasswordMismatch
                      ? "border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/30"
                      : "border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "ซ่อนยืนยันรหัสผ่าน"
                      : "แสดงยืนยันรหัสผ่าน"
                  }
                  className="absolute right-2 p-1 text-gray-500 hover:text-gray-800 rounded transition"
                >
                  {showConfirmPassword ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>

              {thaiWarning && (
                <p className="text-xs font-medium leading-snug text-amber-800">
                  กรุณาเปลี่ยนแป้นพิมพ์เป็นภาษาอังกฤษ
                </p>
              )}

              {isPasswordMismatch && (
                <p className="text-xs font-medium leading-snug text-red-600">
                  รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน
                </p>
              )}
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-100 p-2 rounded">
                {error}
              </p>
            )}

            <div className="flex justify-center mt-1">
              <button
                type="submit"
                disabled={loading}
                className="w-28 h-8 bg-[#0878df] hover:bg-blue-700 text-white text-sm font-bold rounded-md transition disabled:opacity-50"
              >
                {loading ? "กำลังสมัคร..." : "สมัครสมาชิก"}
              </button>
            </div>
          </form>

          <div className="flex items-center justify-center gap-2 mt-6">
            <span className="text-[11px] font-semibold text-black">มีบัญชีอยู่แล้ว?</span>
            <Link href="/Login" className="text-xs font-bold text-blue-700 hover:text-blue-900 hover:underline">
              เข้าสู่ระบบ
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}