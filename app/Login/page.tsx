"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ensureMyProfile } from "@/lib/profiles";
import Footer from "@/components/Footer";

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

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const checkExistingSession = async () => {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (error || !user || cancelled) return;

      try {
        await ensureMyProfile();
        if (!cancelled) router.replace("/Profile");
      } catch (profileError) {
        console.error("Profile check failed:", profileError);
      }
    };

    checkExistingSession();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) throw signInError;

      await ensureMyProfile();
      router.replace("/");
      router.refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเข้าสู่ระบบ";
      setError(translateAuthError(message));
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
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center pt-16 sm:pt-20 px-4">
        <h1 className="text-[#f97316] text-xl sm:text-2xl font-extrabold mb-5">
          ยินดีต้อนรับ คุณนักเขียน
        </h1>

        <div className="w-full max-w-[320px] bg-[#c9c9c9] rounded-lg px-7 py-6 shadow-md mb-12">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
                autoComplete="email"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-xs sm:text-sm font-bold text-black">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {error && (
              <p className="text-xs text-red-600 bg-red-100 p-2 rounded">
                {error}
              </p>
            )}

            <div className="flex justify-end -mt-2">
              <Link href="/ResetPassword" className="text-xs text-blue-700 hover:text-blue-900 hover:underline font-semibold">ลืมรหัสผ่าน?</Link>
            </div>

            <div className="flex justify-center mt-1">
              <button
                type="submit"
                disabled={loading}
                className="w-28 h-8 bg-[#0878df] hover:bg-blue-700 text-white text-sm font-bold rounded-md transition disabled:opacity-50"
              >
                {loading ? "กำลังเข้าสู่ระบบ..." : "ยืนยัน"}
              </button>
            </div>
          </form>

          <div className="flex items-center justify-center gap-3 mt-6">
            <span className="text-[11px] font-semibold text-black">ยังไม่มีเหรอ?</span>
            <Link href="/Register" className="text-xs font-bold text-blue-700 hover:text-blue-900 hover:underline">
              สมัครเลย
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}