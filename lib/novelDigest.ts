import "server-only";

import { createHash } from "node:crypto";

/**
 * ลายนิ้วมือของข้อมูลนิยายที่แอดมินตรวจ (ชื่อ/ผู้แต่ง/เรื่องย่อ/ปก/18+)
 * ใช้เทียบว่าผู้เขียนแก้นิยายหลังถูกขอให้แก้แล้วหรือยัง (ไม่ใช้ AI)
 * ใช้ร่วมกันระหว่างฝั่งแอดมิน (app/api/admin/data) และฝั่งผู้เขียน (app/api/tickets/resubmit-novel)
 */
export function novelContentDigest(novel: {
  title: string;
  author: string | null;
  synopsis: string | null;
  cover_url: string | null;
  is_nsfw: boolean | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        novel.title,
        novel.author ?? "",
        novel.synopsis ?? "",
        novel.cover_url ?? "",
        Boolean(novel.is_nsfw),
      ])
    )
    .digest("hex")
    .slice(0, 16);
}
