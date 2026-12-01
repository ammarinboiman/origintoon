"use client";

import React, { useEffect, useState } from "react";
import { Bell, CheckCircle2, Clock, XCircle } from "lucide-react";
import Navbar from "@/components/Navbar";
import { supabase } from "@/lib/supabase";

interface AdminNoticeTicket {
  id: string;
  type: string;
  title: string;
  admin_note: string | null;
  status: "pending" | "approved" | "rejected";
  updated_at: string;
  created_at: string;
}

function StatusBadge({ status }: { status: AdminNoticeTicket["status"] }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-950/70 text-green-300 border border-green-700/70">
        <CheckCircle2 className="w-3.5 h-3.5" />
        อนุมัติแล้ว
      </span>
    );
  }

  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-950/70 text-red-300 border border-red-700/70">
        <XCircle className="w-3.5 h-3.5" />
        ไม่อนุมัติ / แจ้งเตือน
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-950/70 text-amber-300 border border-amber-700/70">
      <Clock className="w-3.5 h-3.5" />
      กำลังตรวจสอบ
    </span>
  );
}

export default function MessagesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#1e2227] text-[#ededed]">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <AdminOneWayMessagesBox />
      </main>
    </div>
  );
}

function AdminOneWayMessagesBox() {
  const [notices, setNotices] = useState<AdminNoticeTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let requestInProgress = false;

    const loadNotices = async (initialLoad = false) => {
      if (requestInProgress) return;
      requestInProgress = true;
      if (initialLoad) setLoading(true);

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          if (userError) console.error("Failed to load current user:", userError);
          if (!cancelled) {
            setError("กรุณาเข้าสู่ระบบเพื่อดูข้อความแจ้งเตือน");
          }
          return;
        }

        const { data, error: fetchError } = await supabase
          .from("tickets")
          .select("id, type, title, admin_note, status, updated_at, created_at")
          .eq("user_id", user.id)
          .order("updated_at", { ascending: false });

        if (cancelled) return;

        if (fetchError) {
          console.error("Failed to load message notifications:", fetchError);
          setError("ไม่สามารถโหลดข้อความแจ้งเตือนได้");
        } else {
          setNotices((data as AdminNoticeTicket[]) || []);
          setError(null);
        }
      } catch (loadError) {
        console.error("Failed to load message notifications:", loadError);
        if (!cancelled) setError("ไม่สามารถโหลดข้อความแจ้งเตือนได้");
      } finally {
        requestInProgress = false;
        if (initialLoad && !cancelled) setLoading(false);
      }
    };

    void loadNotices(true);
    const intervalId = window.setInterval(() => void loadNotices(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <section className="bg-[#1e293b] border border-gray-700/70 rounded-xl p-4 sm:p-5 text-white space-y-4">
      <div className="flex items-center justify-between border-b border-gray-700/70 pb-3">
        <div className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-[#f97316]" />
          <h2 className="text-base sm:text-lg font-bold">
            กล่องข้อความแจ้งเตือนจากผู้ดูแลระบบ
          </h2>
        </div>
        <span className="text-[11px] px-2.5 py-1 rounded bg-[#141920] text-gray-400 border border-gray-700">
          ข้อความประกาศทางเดียว (อ่านอย่างเดียว)
        </span>
      </div>

      {loading && (
        <p className="text-sm text-gray-400 py-6 text-center">
          กำลังโหลดข้อความแจ้งเตือน...
        </p>
      )}

      {!loading && error && (
        <p className="text-sm text-red-300 bg-red-950/50 border border-red-700 rounded-lg p-3">
          {error}
        </p>
      )}

      {!loading && !error && notices.length === 0 && (
        <p className="text-sm text-gray-400 py-6 text-center">
          ยังไม่มีข้อความแจ้งเตือนจากผู้ดูแลระบบ
        </p>
      )}

      {!loading && !error && notices.length > 0 && (
        <div className="space-y-3">
          {notices.map((item) => (
            <article
              key={item.id}
              className="rounded-xl bg-[#161e29] border border-gray-700/80 p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {item.title}
                </h3>
                <StatusBadge status={item.status} />
              </div>

              <div className="rounded-lg bg-[#0f151d] border border-gray-700/70 p-3 text-xs sm:text-sm text-gray-200 whitespace-pre-line">
                {item.admin_note?.trim()
                  ? item.admin_note
                  : "ยังไม่มีข้อความหมายเหตุเพิ่มเติมจากผู้ดูแลระบบ"}
              </div>

              <div className="flex items-center justify-between text-[11px] text-gray-400">
                <span>ประกาศจากระบบ OriginTOON</span>
                <span>
                  อัปเดตล่าสุด:{" "}
                  {new Date(item.updated_at || item.created_at).toLocaleString(
                    "th-TH"
                  )}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}