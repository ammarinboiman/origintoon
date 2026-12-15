import "server-only";

import { createHash } from "node:crypto";

/** ลายนิ้วมือของเนื้อหาคำขอ ใช้เทียบว่าผู้เขียนแก้ Ticket หลังถูกขอให้แก้แล้วหรือยัง (ไม่ใช้ AI) */
export function ticketDetailsDigest(details: string | null): string {
  return createHash("sha256")
    .update(details ?? "")
    .digest("hex")
    .slice(0, 16);
}
