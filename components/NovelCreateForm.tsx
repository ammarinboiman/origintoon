"use client";

import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  ClipboardPaste,
  Copy,
  Library,
  Mail,
  Sparkles,
  UserRound,
} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { supabase } from "@/lib/supabase";
import { AI_AUTHOR_NAME } from "@/lib/aiAuthor";
import { ensureMyProfile } from "@/lib/profiles";

interface ProviderOption {
  id: string;
  name: string;
}

const COVER_BUCKET = "covers";
const MAX_COVER_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const NOVEL_AI_DAILY_LIMIT = 5;

const NSFW_KEYWORDS = [
  "18+",
  "nsfw",
  "อีโรติก",
  "วาบหวิว",
  "ร่วมเพศ",
  "มีเซ็กส์",
  "เซ็กส์",
  "เปลือยกาย",
  "แก้ผ้า",
  "ลามก",
  "อนาจาร",
  "เลือดสาด",
  "ทารุณกรรม",
  "ข่มขืน",
  "erotic",
  "explicit",
  "gore",
  "smut",
  "nc-17",
  "r18",
];

function detectAdultContent(
  aiFlag: unknown,
  ...texts: Array<string | undefined>
): boolean {
  if (aiFlag === true) return true;

  const combined = texts
    .filter((t): t is string => Boolean(t && t.trim()))
    .join(" ")
    .toLowerCase();

  if (!combined) return false;
  return NSFW_KEYWORDS.some((keyword) => combined.includes(keyword));
}

const CUSTOM_PRESET_ID = "custom";

const NOVEL_PROMPT_PRESETS = [
  {
    id: "romance",
    label: "รักโรแมนติก / ดราม่า",
    template: `แนวเรื่อง: โรแมนติก-ดราม่า อบอุ่นปนหน่วงหัวใจ
ตัวละครหลัก: [ชื่อพระเอก/นายเอก] อาชีพ [นักดนตรีข้างถนน / บาริสต้า] นิสัย [อบอุ่นแต่เก็บความลับ] และ [ชื่อนางเอก] ที่กำลัง [เริ่มต้นชีวิตใหม่หลังอกหัก]
ฉากหลัก: [ย่านเมืองเก่าในกรุงเทพฯ ช่วงฤดูฝน]
จุดเริ่มต้นและปมขัดแย้ง: ทั้งคู่บังเอิญเจอกันทุกคืน แต่ต่างฝ่ายต่างไม่รู้ว่าอีกคนคือ [ความลับที่เชื่อมโยงกันในอดีต]
ทิศทางและเป้าหมายของเรื่อง: ค่อยๆ เปิดใจเยียวยาบาดแผลในอดีตท่ามกลางความเข้าใจผิดและเงื่อนไขชีวิต
โทนเรื่อง: ละมุน สมจริง เน้นบทสนทนา อารมณ์ลึกซึ้ง และความผูกพัน`,
  },
  {
    id: "fantasy",
    label: "แฟนตาซี / ระบบ / ต่างโลก",
    template: `แนวเรื่อง: แฟนตาซีผจญภัย ระบบอัปเกรดพลัง
ตัวละครหลัก: [ชื่อตัวเอก] อดีต [ช่างตีดาบ / พนักงานออฟฟิศ] ที่ได้รับสกิลลับระดับต้องห้าม "[ชื่อสกิล]"
โลกในเรื่อง: โลกที่แบ่งชนชั้นด้วยแรงก์ฮันเตอร์และดันเจี้ยนปริศนาที่กำลังจะล่มสลาย
จุดเริ่มต้นและปมขัดแย้ง: ถูกมองข้ามหรือถูกหักหลังในจุดเริ่มต้น แต่กลับใช้สกิลนอกตำราพลิกสถานการณ์และดึงดูดสายตาผู้ทรงอิทธิพล
ทิศทางและเป้าหมายของเรื่อง: ไต่เต้าจากแรงก์ต่ำสุดเพื่อปกป้อง [ครอบครัว / กิลด์เล็กๆ] และเปิดโปงเบื้องหลังของ [ผู้บงการ]
โทนเรื่อง: สนุก ตื่นเต้น วางแผนฉลาด ฉากต่อสู้ดุเดือด มีพัฒนาการชัดเจน`,
  },
  {
    id: "mystery",
    label: "สืบสวน / ระทึกขวัญ",
    template: `แนวเรื่อง: สืบสวนสอบสวน ระทึกขวัญ จิตวิทยา
ตัวละครหลัก: [ชื่อตัวเอก] ตำรวจสืบสวน/นักข่าวอิสระ ที่มีปมฝังใจจากคดีเมื่อ [จำนวนปี] ปีก่อน
ฉากและเหตุการณ์เริ่มต้น: พบเบาะแสใหม่ในคดีปริศนาที่คนร้ายทิ้งสัญลักษณ์ "[สัญลักษณ์]" ไว้ทุกจุดเกิดเหตุ
ปมขัดแย้งและความกดดัน: ยิ่งสืบเข้าใกล้ความจริงมากเท่าไหร่ ผู้ต้องสงสัยกลับกลายเป็น [คนใกล้ตัว / ผู้มีอิทธิพล] และหลักฐานเก่าถูกบิดเบือน
ทิศทางของเรื่อง: ไล่เรียงปริศนาทีละขั้น ท่ามกลางเกมจิตวิทยาและการหักมุมที่คาดไม่ถึง
โทนเรื่อง: กดดัน เข้มข้น ชวนตั้งคำถาม และหักมุมคาดไม่ถึง`,
  },
  {
    id: "historical",
    label: "ย้อนยุค / จีนโบราณ",
    template: `แนวเรื่อง: ย้อนเวลา / ชิงไหวชิงพริบในวังหลังหรือยุทธภพ
ตัวละครหลัก: [ชื่อตัวเอก] ที่ย้อนเวลากลับมาก่อนตระกูลจะถูกใส่ร้าย [จำนวนปี] ปี
จุดเริ่มต้นและปมขัดแย้ง: รู้เหตุการณ์ล่วงหน้าและเชี่ยวชาญด้าน [การแพทย์ / การค้า / วรยุทธ์] แต่ต้องรับมือกับศัตรูที่ยังไม่ทันระวังตัว
ทิศทางและเป้าหมายของเรื่อง: พลิกชะตาครอบครัว แก้แค้น [ศัตรูคู่แค้น] และสร้างฐานอำนาจหรือความสัมพันธ์กับ [พระเอก/นางเอก]
โทนเรื่อง: เข้มข้น ชิงไหวชิงพริบ สะใจ และวางหมากเฉียบคม`,
  },
  {
    id: "villianess",
    label: "เกิดใหม่ในนิยาย / ตัวร้าย",
    template: `แนวเรื่อง: เกิดใหม่ในนิยาย / พลิกบทตัวร้ายหรือตัวประกอบ
ตัวละครหลัก: [ชื่อตัวเอก] ที่ตื่นขึ้นมาในร่างของ [ตัวร้าย/ตัวประกอบ] ที่มีชะตากรรมต้อง [ถูกเนรเทศ/ตายในตอนจบ]
จุดเปลี่ยนและปมขัดแย้ง: รู้พล็อตเรื่องต้นฉบับทั้งหมดและเลือกที่จะ [ไม่ยุ่งกับเส้นเรื่องหลัก / เปลี่ยนคู่ของตัวเอง] แต่การกระทำกลับทำให้ [พระเอก/นางเอกของเรื่องเดิม] เปลี่ยนพฤติกรรมและเข้ามาพัวพันจนผิดแผน
ทิศทางของเรื่อง: เอาตัวรอดจากบทสรุปเดิม พร้อมคลี่คลายความลับที่ไม่ได้เขียนไว้ในต้นฉบับ
โทนเรื่อง: ลุ้นระทึก แสบซ่า วางแผนเอาตัวรอด และมีจังหวะชวนยิ้ม`,
  },
  {
    id: "scifi",
    label: "ไซไฟ / เอาชีวิตรอด",
    template: `แนวเรื่อง: ไซไฟ / โลกหลังหายนะ / เอาชีวิตรอด
ตัวละครหลัก: [ชื่อตัวเอก] อาชีพ [วิศวกรซ่อมบำรุง / เจ้าหน้าที่กู้ภัย] ที่ต้องดิ้นรนเอาชีวิตรอดใน [เมืองร้าง/สถานีอวกาศ/เขตมลพิษ]
สถานการณ์และปมขัดแย้ง: เกิดเหตุการณ์ [ภัยพิบัติทางธรรมชาติ/สงครามเครื่องจักร/โรคระบาด] ที่ทำให้ทรัพยากรขาดแคลนและเกิดความขัดแย้งระหว่างกลุ่มผู้รอดชีวิต
ทิศทางและเป้าหมายของเรื่อง: รวมกลุ่มผู้รอดชีวิต สร้างฐานที่มั่น และค้นหาความจริงเบื้องหลังของ [ต้นตอหายนะ]
โทนเรื่อง: ตึงเครียด ฉลาดแกมโกง ผูกพันกับเพื่อนร่วมทาง และสมจริง`,
  },
  {
    id: "slice-of-life",
    label: "คอมเมดี้ / ฮีลใจ",
    template: `แนวเรื่อง: คอมเมดี้ / ชีวิตประจำวัน / ฮีลใจ
ตัวละครหลัก: [ชื่อตัวเอก] ที่เพิ่ง [ลาออกจากงานประจำ / กลับมาอยู่บ้านเกิด] และเปิด [ร้านขนม/ร้านซ่อมของเก่า/คาเฟ่เล็กๆ]
ฉากและปมเริ่มต้น: หมู่บ้านหรือย่านชุมชนที่เต็มไปด้วยลูกค้าขาประจำสุดเพี้ยน เรื่องวุ่นๆ แบบไม่ทันตั้งตัว และความเหนื่อยล้าจากชีวิตที่ผ่านมา
ทิศทางและเป้าหมายของเรื่อง: เรียนรู้ที่จะให้อภัยตัวเอง ค้นพบความสุขเรียบง่าย และความสัมพันธ์ที่ค่อยๆ เติบโต
โทนเรื่อง: เบาสมอง อบอุ่นหัวใจ ยิ้มตามได้เรื่อยๆ และผ่อนคลาย`,
  },
  {
    id: "horror",
    label: "สยองขวัญ / ลี้ลับ",
    template: `แนวเรื่อง: สยองขวัญ / ลี้ลับ / เหนือธรรมชาติ
ตัวละครหลัก: [ชื่อตัวเอก] ที่เริ่มมองเห็นหรือสัมผัสได้ถึง [สิ่งลี้ลับ/อาถรรพ์] หลังจาก [ย้ายเข้าหอพักเก่า/รับมรดก/เดินทางไปสถานที่ต้องห้าม]
กฎหรือคำสาปและปมขัดแย้ง: มี "[ข้อห้าม/กฎแปลกๆ]" ที่หากฝ่าฝืนจะเกิดเรื่องร้ายแรงขึ้นทันที ท่ามกลางความหวาดระแวงในกลุ่มคนรอบข้างเมื่อไม่รู้ว่าใครถูกครอบงำหรือพูดความจริง
ทิศทางของเรื่อง: ค้นหาต้นตอของคำสาปและหาทางรอดก่อนที่ความลับของสถานที่จะกลืนกินทุกคน
โทนเรื่อง: หลอน บรรยากาศอึดอัด ชวนขนลุก และระทึกตลอดเวลา`,
  },
];

function CreateNovelNavbar() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-page/95">
      <nav
        aria-label="เมนูหลัก"
        className="grid h-12 grid-cols-3 items-center px-3 sm:px-6"
      >
        <Link
          href="/Profile"
          aria-label="ข้อมูลสมาชิก"
          className="flex justify-start text-fg transition-colors hover:text-accent"
        >
          <UserRound size={21} fill="currentColor" strokeWidth={2} />
        </Link>

        <Link
          href="/"
          aria-label="คลังนิยาย"
          className="flex justify-center text-fg transition-colors hover:text-accent"
        >
          <Library size={21} strokeWidth={2.5} />
        </Link>

        <div className="flex items-center justify-end gap-3">
          <ThemeToggle />
          <Link
            href="/messages"
            aria-label="ข้อความ"
            className="flex text-fg transition-colors hover:text-accent"
          >
            <Mail size={21} strokeWidth={2.5} />
          </Link>
        </div>
      </nav>
    </header>
  );
}

export default function NovelCreateForm({
  aiMode = false,
}: {
  aiMode?: boolean;
}) {
  const router = useRouter();

  const [userId, setUserId] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ฟิลด์ตรงตามตาราง novels
  const [coverUrl, setCoverUrl] = useState("");
  const [coverStoragePath, setCoverStoragePath] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState(aiMode ? AI_AUTHOR_NAME : "");
  const [providerId, setProviderId] = useState("");
  const [status, setStatus] = useState<"ongoing" | "completed">("ongoing");
  const [synopsis, setSynopsis] = useState("");
  const [isNsfw, setIsNsfw] = useState(false);
  const [autoFlaggedNsfw, setAutoFlaggedNsfw] = useState(false);

  // AI Draft States
  const [aiPrompt, setAiPrompt] = useState("");
  // "custom" = ระบุเอง (ค่าเริ่มต้น) → ไม่ส่งชื่อแนวไปให้ AI
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    CUSTOM_PRESET_ID
  );
  const [copiedPreset, setCopiedPreset] = useState(false);
  const [pastedPreset, setPastedPreset] = useState(false);
  const [showFullPreset, setShowFullPreset] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [usedQuota, setUsedQuota] = useState<number | null>(null);
  const [remainingQuota, setRemainingQuota] = useState<number | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<number>(NOVEL_AI_DAILY_LIMIT);

  const effectiveAuthor = aiMode ? AI_AUTHOR_NAME : author;
  const isQuotaExhausted =
    aiMode && remainingQuota !== null && remainingQuota <= 0;

  // null เมื่อเลือก "ระบุเอง"
  const activePreset =
    NOVEL_PROMPT_PRESETS.find((p) => p.id === selectedPresetId) ?? null;

  const refreshNovelQuota = async (accessToken: string) => {
    const response = await fetch("/api/ai/quota?feature=novel_draft", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) return;
    const data: { used?: number; limit?: number; remaining?: number } =
      await response.json();
    if (typeof data.limit === "number") setQuotaLimit(data.limit);
    if (typeof data.used === "number") setUsedQuota(data.used);
    if (typeof data.remaining === "number") setRemainingQuota(data.remaining);
  };

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    setConfirmReplace(false);
    setShowFullPreset(false);
  };

  const handleCopyPreset = async () => {
    if (!activePreset) return;
    try {
      await navigator.clipboard.writeText(activePreset.template);
      setCopiedPreset(true);
      setTimeout(() => setCopiedPreset(false), 2000);
    } catch {
      setErrorMsg("คัดลอกข้อความไม่สำเร็จ กรุณากดปุ่ม 'วางลงช่อง' แทน");
    }
  };

  const applyTemplate = (mode: "replace" | "append") => {
    if (!activePreset) return;
    setErrorMsg(null);
    setConfirmReplace(false);
    const next =
      mode === "append" && aiPrompt.trim()
        ? `${aiPrompt.trimEnd()}\n\n${activePreset.template}`
        : activePreset.template;
    setAiPrompt(next.slice(0, 2000));
    setPastedPreset(true);
    setTimeout(() => setPastedPreset(false), 2000);
    requestAnimationFrame(() => promptRef.current?.focus());
  };

  // กด "วางลงช่อง": ถ้าช่องว่างอยู่ → วางเลย / ถ้ามีข้อความอยู่แล้ว → ถามก่อนว่าจะแทนที่หรือต่อท้าย
  const handleApplyPresetToPrompt = () => {
    if (aiPrompt.trim() && aiPrompt.trim() !== activePreset?.template.trim()) {
      setConfirmReplace(true);
      return;
    }
    applyTemplate("replace");
  };

  const handleGenerateDraft = async () => {
    const premise = aiPrompt.trim();
    if (premise.length < 10) {
      setErrorMsg("กรุณาเล่าแนวคิดนิยายอย่างน้อย 10 ตัวอักษร");
      return;
    }

    setErrorMsg(null);
    setGeneratingDraft(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        router.push("/Login");
        return;
      }

      const response = await fetch("/api/ai/novel-draft", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          premise,
          // ส่งชื่อแนวเฉพาะเมื่อผู้ใช้เลือก preset เอง (โหมด "ระบุเอง" ไม่ส่ง)
          ...(activePreset ? { genreLabel: activePreset.label } : {}),
        }),
      });
      const result = await response.json();

      const resolvedLimit =
        typeof result.limit === "number" ? result.limit : quotaLimit;
      if (typeof result.limit === "number") {
        setQuotaLimit(result.limit);
      }
      if (typeof result.used === "number") {
        setUsedQuota(result.used);
      }
      if (typeof result.remaining === "number") {
        setRemainingQuota(result.remaining);
        if (typeof result.used !== "number") {
          setUsedQuota(Math.max(0, resolvedLimit - result.remaining));
        }
      } else if (response.status === 429) {
        setRemainingQuota(0);
        setUsedQuota(resolvedLimit);
      }

      if (!response.ok) {
        throw new Error(
          typeof result.message === "string"
            ? result.message
            : "AI ช่วยร่างข้อมูลไม่สำเร็จ กรุณาลองใหม่"
        );
      }

      const generatedTitle = typeof result.title === "string" ? result.title : "";
      const generatedSynopsis =
        typeof result.synopsis === "string" ? result.synopsis : "";
      const flaggedAdult = detectAdultContent(
        result.isNsfw,
        premise,
        generatedTitle,
        generatedSynopsis
      );

      setTitle(generatedTitle);
      setSynopsis(generatedSynopsis);
      setIsNsfw(flaggedAdult);
      setAutoFlaggedNsfw(flaggedAdult);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : "AI ช่วยร่างข้อมูลไม่สำเร็จ กรุณาลองใหม่"
      );
    } finally {
      setGeneratingDraft(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user) {
          router.push("/Login");
          return;
        }

        await ensureMyProfile();
        setUserId(session.user.id);

        if (aiMode && session.access_token) {
          await refreshNovelQuota(session.access_token);
        }

        const { data: providerData, error: providerError } = await supabase
          .from("providers")
          .select("id, name")
          .eq("owner_id", session.user.id)
          .order("created_at", { ascending: true });

        if (providerError) {
          setErrorMsg(providerError.message);
        }

        const list = providerData ?? [];
        setProviders(list);
        if (list.length > 0) {
          setProviderId(list[0].id);
        }
      } catch (error) {
        setErrorMsg(
          error instanceof Error
            ? error.message
            : "โหลดข้อมูลนามปากกาไม่สำเร็จ กรุณาลองใหม่"
        );
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [aiMode, router]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleCoverFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;

    setErrorMsg(null);

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg("รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WEBP เท่านั้น");
      return;
    }

    if (file.size > MAX_COVER_SIZE_BYTES) {
      setErrorMsg("ขนาดไฟล์รูปปกต้องไม่เกิน 5 MB");
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPreviewUrl(localPreview);
    setUploadingCover(true);

    if (coverStoragePath) {
      await supabase.storage.from(COVER_BUCKET).remove([coverStoragePath]);
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const filePath = `${userId}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(COVER_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      setErrorMsg(`อัปโหลดรูปปกไม่สำเร็จ: ${uploadError.message}`);
      setUploadingCover(false);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from(COVER_BUCKET)
      .getPublicUrl(filePath);

    setCoverUrl(publicUrlData.publicUrl);
    setCoverStoragePath(filePath);
    setPreviewUrl(publicUrlData.publicUrl);
    setUploadingCover(false);
  };

  const handleRemoveCover = async () => {
    if (uploadingCover) return;

    setErrorMsg(null);
    if (coverStoragePath) {
      setUploadingCover(true);
      const { error } = await supabase.storage
        .from(COVER_BUCKET)
        .remove([coverStoragePath]);
      setUploadingCover(false);
      if (error) {
        setErrorMsg(`ลบภาพปกไม่สำเร็จ: ${error.message}`);
        return;
      }
    }

    setCoverUrl("");
    setCoverStoragePath(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // กันกดส่งซ้ำ/กด Enter ซ้ำระหว่างรอ (state อัปเดตไม่ทันจะสร้างนิยายและ Ticket ซ้ำ)
    if (submitLockRef.current) return;
    setErrorMsg(null);

    if (!userId) return;
    if (uploadingCover) {
      setErrorMsg("กรุณารอให้อัปโหลดรูปปกเสร็จก่อน");
      return;
    }
    if (!coverUrl.trim()) {
      setErrorMsg("กรุณาเลือกภาพปกนิยาย");
      return;
    }
    if (!title.trim()) {
      setErrorMsg("กรุณากรอกชื่อเรื่องหลัก");
      return;
    }

    const validProvider = providers.find((p) => p.id === providerId);
    if (!validProvider) {
      setErrorMsg("กรุณาเลือกนามปากกาของคุณให้ถูกต้อง");
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    const { data: createdNovel, error: novelError } = await supabase
      .from("novels")
      .insert({
        provider_id: validProvider.id,
        title: title.trim(),
        alternative_titles: [],
        synopsis: synopsis.trim() || null,
        cover_url: coverUrl.trim() || null,
        author: effectiveAuthor.trim() || null,
        status,
        approval_status: "pending",
        is_nsfw: isNsfw,
      })
      .select("id, title")
      .single();

    if (novelError || !createdNovel) {
      setErrorMsg(novelError?.message || "ไม่สามารถสร้างเรื่องนิยายได้");
      submitLockRef.current = false;
      setSubmitting(false);
      return;
    }

    const { error: ticketError } = await supabase.from("tickets").insert({
      user_id: userId,
      type: "publish_novel",
      target_id: createdNovel.id,
      title: `ขออนุมัติเผยแพร่นิยาย: ${createdNovel.title}`,
      details: `นามปากกา: ${validProvider.name}`,
      status: "pending",
    });
    if (ticketError) {
      console.error("Failed to create novel approval ticket:", ticketError);
    }

    flushSync(() => {
      setCoverUrl("");
      setCoverStoragePath(null);
      setPreviewUrl(null);
      setTitle("");
      setAuthor(aiMode ? AI_AUTHOR_NAME : "");
      setProviderId(providers[0]?.id ?? "");
      setStatus("ongoing");
      setSynopsis("");
      setIsNsfw(false);
      setAutoFlaggedNsfw(false);
      setErrorMsg(null);
      setSubmitting(false);
    });
    router.push("/Profile?novelCreated=1");
  };

  const activeImageSrc =
    previewUrl || (coverUrl.trim() ? coverUrl.trim() : null);

  if (loading) {
    return (
      <>
        <CreateNovelNavbar />
        <main className="flex min-h-[calc(100vh-2.5rem)] items-center justify-center bg-page text-fg-soft">
          กำลังโหลดข้อมูล...
        </main>
      </>
    );
  }

  return (
    <>
      <CreateNovelNavbar />
      <main className="min-h-[calc(100vh-2.5rem)] bg-page px-4 py-10">
        <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-surface p-6 text-fg shadow-xl shadow-black/20 sm:p-10">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-xl font-bold text-fg sm:text-2xl">
              {aiMode ? "สร้างนิยายด้วย AI" : "สร้างเรื่องนิยายใหม่"}
            </h1>
            <span className="rounded-md border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-semibold text-accent">
              เรื่องใหม่
            </span>
          </div>

          {aiMode && (
            <section className="mb-6 space-y-3 rounded-xl border border-brand/30 bg-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-accent">
                  <Sparkles className="h-5 w-5" />
                  ให้ AI ช่วยร่างชื่อเรื่องและเรื่องย่อ
                </div>
                <span className="rounded-full border border-line-strong bg-field px-2.5 py-0.5 text-xs font-semibold text-fg-soft">
                  {usedQuota !== null && remainingQuota !== null
                    ? `ใช้ไปแล้ว ${usedQuota}/${quotaLimit} ครั้ง · เหลือ ${remainingQuota} ครั้ง`
                    : `กำลังโหลดโควตา... (${quotaLimit} ครั้ง/วัน)`}
                </span>
              </div>
              <p className="text-sm text-fg-soft">
                พิมพ์แนวคิดของคุณเองได้เลย หรือเลือกแนวเพื่อดูโครงร่างตัวอย่างไปปรับใช้
              </p>

              <div className="space-y-3 rounded-lg border border-line bg-field p-3">
                <div
                  className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible"
                  role="group"
                  aria-label="เลือกวิธีเริ่มต้น"
                >
                  {[
                    { id: CUSTOM_PRESET_ID, label: "ระบุเอง" },
                    ...NOVEL_PROMPT_PRESETS.map((p) => ({
                      id: p.id,
                      label: p.label,
                    })),
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      aria-pressed={selectedPresetId === chip.id}
                      onClick={() => handleSelectPreset(chip.id)}
                      className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                        selectedPresetId === chip.id
                          ? "bg-brand text-brand-ink"
                          : "border border-line-strong text-fg-soft hover:border-brand hover:text-accent"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {activePreset ? (
                  <>
                    <div>
                      <pre
                        className={`whitespace-pre-wrap rounded bg-surface p-2 font-sans text-xs leading-relaxed text-fg-soft ${
                          showFullPreset
                            ? "max-h-72 overflow-auto"
                            : "max-h-24 overflow-hidden"
                        }`}
                      >
                        {activePreset.template}
                      </pre>
                      <button
                        type="button"
                        onClick={() => setShowFullPreset((v) => !v)}
                        aria-expanded={showFullPreset}
                        className="mt-1 text-xs font-semibold text-accent hover:underline"
                      >
                        {showFullPreset ? "ย่อโครงร่าง" : "ดูโครงร่างทั้งหมด"}
                      </button>
                    </div>

                    {confirmReplace ? (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center gap-2 rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-fg"
                      >
                        <span className="mr-auto">
                          ช่องด้านล่างมีข้อความอยู่แล้ว ต้องการทำอย่างไร?
                        </span>
                        <button
                          type="button"
                          onClick={() => applyTemplate("replace")}
                          className="rounded-md bg-brand px-2.5 py-1 font-semibold text-brand-ink hover:bg-brand-hover"
                        >
                          แทนที่ทั้งหมด
                        </button>
                        <button
                          type="button"
                          onClick={() => applyTemplate("append")}
                          className="rounded-md border border-line-strong px-2.5 py-1 font-semibold text-fg-soft hover:bg-fg/10"
                        >
                          ต่อท้าย
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReplace(false)}
                          className="rounded-md px-2.5 py-1 font-semibold text-muted hover:text-fg"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleApplyPresetToPrompt}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-brand-ink hover:bg-brand-hover"
                        >
                          {pastedPreset ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              วางแล้ว
                            </>
                          ) : (
                            <>
                              <ClipboardPaste className="h-3.5 w-3.5" />
                              วางลงช่องด้านล่าง
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyPreset()}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line-strong bg-transparent px-3 py-1.5 text-xs font-semibold text-fg-soft hover:bg-fg/10"
                        >
                          {copiedPreset ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-ok" />
                              คัดลอกแล้ว
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              คัดลอก
                            </>
                          )}
                        </button>
                        <span className="text-[11px] text-muted">
                          แก้ข้อความในวงเล็บ [...] ให้เป็นของคุณ
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs leading-relaxed text-muted">
                    ตัวอย่างที่ควรเล่า: แนวเรื่อง ตัวละครหลัก ฉากหรือโลกที่เกิดเรื่อง
                    และปมหลักของเรื่อง ยิ่งละเอียด AI ยิ่งร่างได้ตรงใจ
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="ai-prompt"
                  className="mb-1 block text-xs font-semibold text-fg-soft"
                >
                  แนวคิดนิยายของคุณ
                </label>
                <textarea
                  id="ai-prompt"
                  ref={promptRef}
                  value={aiPrompt}
                  onChange={(event) => setAiPrompt(event.target.value)}
                  maxLength={2000}
                  rows={6}
                  placeholder={
                    activePreset
                      ? "วางโครงร่างจากด้านบน แล้วแก้ไขให้เป็นของคุณ..."
                      : "พิมพ์แนวคิด ตัวละคร และฉากที่อยากเขียนได้เลย เช่น หญิงสาวที่ค้นพบว่าห้องสมุดเก่าในเมืองเป็นประตูไปยังโลกอื่น..."
                  }
                  className="w-full rounded-lg border border-line-strong bg-field p-3 text-sm text-fg outline-none placeholder:text-muted focus:border-brand"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-muted">
                  <span>{aiPrompt.length}/2000</span>
                  {aiPrompt && (
                    <button
                      type="button"
                      onClick={() => setAiPrompt("")}
                      className="underline-offset-2 hover:text-fg hover:underline"
                    >
                      ล้างข้อความ
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleGenerateDraft()}
                  disabled={generatingDraft || submitting || isQuotaExhausted}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-brand-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {isQuotaExhausted
                    ? "ครบโควตาวันนี้แล้ว"
                    : generatingDraft
                      ? "กำลังร่าง..."
                      : "ให้ AI ช่วยร่าง"}
                </button>
              </div>
            </section>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex flex-col items-center">
              <label
                htmlFor="novel-cover"
                className="mb-2 text-sm font-bold text-fg"
              >
                ภาพปกนิยาย <span className="text-danger">*</span>
              </label>

              <div className="relative flex h-64 w-48 items-center justify-center overflow-hidden rounded-lg border border-line-strong bg-cover">
                {activeImageSrc ? (
                  <Image
                    src={activeImageSrc}
                    alt="ตัวอย่างหน้าปกนิยาย"
                    fill
                    unoptimized
                    sizes="192px"
                    className="object-cover"
                    onError={() => {
                      if (!previewUrl?.startsWith("blob:")) {
                        setCoverUrl("");
                      }
                    }}
                  />
                ) : (
                  <span className="px-4 text-center text-xs text-muted">
                    ยังไม่มีภาพหน้าปก
                    <br />
                    (JPG, PNG, WEBP)
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <label
                  htmlFor="novel-cover"
                  className={`cursor-pointer rounded-md border border-line-strong px-3 py-1.5 text-xs font-semibold text-fg transition ${
                    uploadingCover
                      ? "bg-line-strong opacity-60"
                      : "bg-transparent hover:bg-fg/10"
                  }`}
                >
                  {uploadingCover ? "กำลังอัปโหลด..." : "เลือกภาพปก"}
                </label>
                <button
                  type="button"
                  onClick={() => void handleRemoveCover()}
                  disabled={
                    uploadingCover || (!previewUrl && !coverUrl.trim())
                  }
                  className="rounded-md border border-danger/60 bg-transparent px-3 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ลบภาพปก
                </button>
              </div>
              <input
                id="novel-cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleCoverFileChange}
                disabled={uploadingCover}
                className="sr-only"
              />
              <p className="mt-2 text-xs text-muted">
                JPG, PNG หรือ WEBP ขนาดไม่เกิน 5 MB
              </p>
              <p className="mt-1 text-center text-xs text-muted">
                แนะนำภาพแนวตั้งอัตราส่วน 3:4 เช่น 600 × 800 พิกเซล
                ภาพอัตราส่วนอื่นอาจถูกครอปให้พอดีกับกรอบปก
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-bold">
                ชื่อเรื่องหลัก <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="กรอกชื่อเรื่องหลัก"
                className="w-full rounded-lg border border-line-strong bg-field px-3.5 py-2.5 text-sm text-fg placeholder:text-muted focus:border-brand focus:outline-none [color-scheme:dark]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-bold">
                  ผู้แต่งต้นฉบับ
                </label>
                <input
                  type="text"
                  value={effectiveAuthor}
                  readOnly={aiMode}
                  disabled={aiMode}
                  aria-disabled={aiMode}
                  onChange={(e) => {
                    if (!aiMode) {
                      setAuthor(e.target.value);
                    }
                  }}
                  placeholder="ชื่อผู้แต่งต้นฉบับ"
                  className={`w-full rounded-lg border px-3.5 py-2.5 text-sm focus:outline-none ${
                    aiMode
                      ? "cursor-not-allowed border-line bg-panel text-muted select-none"
                      : "border-line-strong bg-field text-fg placeholder:text-muted focus:border-brand"
                  }`}
                />
                {aiMode && (
                  <p className="mt-1 text-[11px] text-muted">
                    ล็อกอัตโนมัติสำหรับผลงานที่สร้างด้วย AI
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-sm font-bold">นามปากกา</label>
                {providers.length === 1 ? (
                  <p className="w-full rounded-lg border border-line-strong bg-field px-3.5 py-2.5 text-sm text-fg">
                    {providers[0].name}
                  </p>
                ) : (
                  <select
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    className="w-full rounded-lg border border-line-strong bg-field px-3.5 py-2.5 text-sm text-fg placeholder:text-muted focus:border-brand focus:outline-none [color-scheme:dark]"
                  >
                    {providers.length === 0 ? (
                      <option value="">ไม่พบนามปากกาของบัญชีนี้</option>
                    ) : (
                      providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-bold">สถานะเรื่อง</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "ongoing" | "completed")
                }
                className="w-full rounded-lg border border-line-strong bg-field px-3.5 py-2.5 text-sm text-fg placeholder:text-muted focus:border-brand focus:outline-none [color-scheme:dark]"
              >
                <option value="ongoing">กำลังดำเนินการ (ongoing)</option>
                <option value="completed">จบแล้ว (completed)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-bold">เรื่องย่อ</label>
              <textarea
                rows={5}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                placeholder="เขียนเรื่องย่อหรือคำโปรยของนิยาย..."
                className="w-full rounded-lg border border-line-strong bg-field p-3.5 text-sm text-fg placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </div>

            {/* เนื้อหาสำหรับผู้ใหญ่ (18+) */}
            <div className="space-y-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-fg-soft">
                <input
                  type="checkbox"
                  checked={isNsfw}
                  onChange={(e) => {
                    setIsNsfw(e.target.checked);
                    setAutoFlaggedNsfw(false);
                  }}
                  className="h-4 w-4 rounded border-line-strong accent-orange-500 focus:ring-brand"
                />
                เนื้อหาสำหรับผู้ใหญ่ (18+ / NSFW)
              </label>
              {autoFlaggedNsfw && isNsfw && (
                <p className="pl-6 text-xs text-warn">
                  ระบบติ๊กให้อัตโนมัติเนื่องจากตรวจพบแนวโน้มเนื้อหา 18+ / NSFW
                  (สามารถปรับเปลี่ยนได้ตามความเหมาะสม)
                </p>
              )}
            </div>

            {errorMsg && (
              <p className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-center pt-2">
              <button
                type="submit"
                disabled={submitting || uploadingCover || providers.length === 0}
                className="w-full rounded-lg bg-brand px-6 py-3 text-base font-bold text-brand-ink shadow transition hover:bg-brand-hover disabled:bg-line-strong disabled:text-muted sm:w-64"
              >
                {submitting ? "กำลังบันทึก..." : "ยืนยันส่งคำขออนุมัติ"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </>
  );
}