
"use client";

import React from "react";
import Link from "next/link";
import Footer from "@/components/Footer";

export default function LoginPage() {
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // TODO: เชื่อมระบบ Login กับ Supabase Auth ในขั้นตอนถัดไป
  };

  return (
    <div className="min-h-screen bg-[#222830] text-white flex flex-col font-sans">
      {/* ================= HEADER ================= */}
       <header className="w-full border-b border-gray-600/70 bg-[#1e2227]/95 backdrop-blur-sm sticky top-0 z-50">
      <div className="px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
        {/* Logo */}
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
      {/* ================= MAIN CONTENT ================= */}
      <main className="flex-1 flex flex-col items-center pt-16 sm:pt-20 px-4">

        {/* Welcome Text */}
        <h1 className="text-[#f97316] text-xl sm:text-2xl font-extrabold text-white mb-5">
          ยินดีต้อนรับ คุณนักเขียน
        </h1>

        {/* Login Card */}
        <div className="w-full max-w-[265px] sm:max-w-[320px] bg-[#c9c9c9] rounded-lg px-7 py-6 shadow-md mb-30">

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">

            {/* Username / Email */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="username"
                className="text-xs sm:text-sm font-bold text-black"
              >
                Username
              </label>

              <input
                id="username"
                name="username"
                type="text"
                placeholder="กรอก Username เช่น anon1234"
                autoComplete="username"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Password */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="password"
                className="text-xs sm:text-sm font-bold text-black"
              >
                Password
              </label>

              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="w-full h-[30px] px-2 rounded-sm bg-white text-black text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Submit Button */}
            <div className="flex justify-center mt-1">
              <button
                type="submit"
                className="w-28 h-8 bg-[#0878df] hover:bg-blue-700 text-white text-sm font-bold rounded-md transition"
              >
                ยืนยัน
              </button>
            </div>

          </form>

          {/* Register Link */}
          <div className="flex items-center justify-center gap-3 mt-6">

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

      {/* ================= FOOTER ================= */}
      <Footer />
    </div>
  );
}
