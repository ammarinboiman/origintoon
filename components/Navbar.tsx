"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Search, User, LogOut, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";

interface NavbarProps {
  onSearchClick: () => void;
}

export default function Navbar({ onSearchClick }: NavbarProps) {
  const [user, setUser] = useState<SupabaseUser | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user));

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => setUser(session?.user ?? null)
    );
    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  return (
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

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {user && (
            <Link
              href="/messages"
              aria-label="กล่องจดหมาย"
              className="flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white p-2 rounded-md"
            >
              <Mail className="w-4 h-4" />
              <span className="hidden sm:inline">ข้อความ</span>
            </Link>
          )}
          <button
            onClick={onSearchClick}
            className="flex items-center gap-2 text-xs sm:text-sm text-gray-200 hover:text-white p-2 rounded-md"
          >
            <Search className="w-4 h-4" />
            <span className="hidden sm:inline">ค้นหา</span>
          </button>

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
            <>
              <Link href="/Login" className="px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-gray-300">
                เข้าสู่ระบบ
              </Link>
              <Link href="/Register" className="px-3 py-1.5 text-xs text-gray-200 border border-gray-500 rounded-md hover:border-gray-300">
                สมัครสมาชิก
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}