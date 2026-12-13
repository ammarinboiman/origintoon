"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

interface ThemeToggleProps {
  /**
   * "default"  = ใช้สีตามธีม (หน้าเพิ่มนิยาย / หน้าจัดการตอน)
   * "onDark"   = ใช้บนแถบ Navbar ที่เป็นสีเข้มเสมอทั้งสองธีม
   */
  variant?: "default" | "onDark";
}

export const THEME_STORAGE_KEY = "theme";

/** ตั้งธีมให้ทั้งเว็บ (ทุกหน้าอ่านค่าเดียวกันจาก <html data-theme>) */
export function applyTheme(next: Theme) {
  document.documentElement.dataset.theme = next;
  try {
    // เก็บแบบ session: เปิดเว็บใหม่ทุกครั้งจะกลับเป็นธีมมืด
    sessionStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* ไม่เป็นไร ถ้าบันทึกไม่ได้ */
  }
  window.dispatchEvent(new CustomEvent("themechange", { detail: next }));
}

export default function ThemeToggle({ variant = "default" }: ThemeToggleProps) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const read = () =>
      setTheme(
        document.documentElement.dataset.theme === "light" ? "light" : "dark"
      );
    read();
    // ให้ปุ่มทุกตัวในหน้าเดียวกันแสดงสถานะตรงกัน
    window.addEventListener("themechange", read);
    return () => window.removeEventListener("themechange", read);
  }, []);

  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };

  const onDark = variant === "onDark";
  const base =
    "flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition";
  const on = onDark
    ? "bg-[#f97316] text-[#1e2227] font-semibold"
    : "bg-brand text-brand-ink font-semibold";
  const off = onDark
    ? "text-gray-300 hover:text-orange-300"
    : "text-fg-soft hover:text-accent";

  return (
    <div
      role="group"
      aria-label="โหมดสี"
      className={`inline-flex shrink-0 items-center rounded-full border p-0.5 ${
        onDark ? "border-gray-500" : "border-line-strong"
      }`}
    >
      <button
        type="button"
        aria-pressed={theme === "dark"}
        onClick={() => choose("dark")}
        className={`${base} ${theme === "dark" ? on : off}`}
      >
        <Moon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">มืด</span>
      </button>
      <button
        type="button"
        aria-pressed={theme === "light"}
        onClick={() => choose("light")}
        className={`${base} ${theme === "light" ? on : off}`}
      >
        <Sun className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">สว่าง</span>
      </button>
    </div>
  );
}
