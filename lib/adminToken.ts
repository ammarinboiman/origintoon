// Token ยืนยันรหัสแอดมิน (ลงลายเซ็น HMAC) ใช้ Web Crypto เพื่อให้ทำงานได้ทั้งใน proxy.ts และ API route
// หมายเหตุ: ชั้นนี้เป็นแค่ "ประตูหน้าบ้าน" สิทธิ์จริงยังต้องคุมด้วย RLS + profiles.role = 'admin'

export const ADMIN_PASS_COOKIE_NAME = "admin_pass_verified";
export const ADMIN_PASS_MAX_AGE_SECONDS = 60 * 60 * 2;

const encoder = new TextEncoder();

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createAdminPassToken(secret: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_PASS_MAX_AGE_SECONDS;
  return `${exp}.${await hmacHex(secret, String(exp))}`;
}

export async function verifyAdminPassToken(
  token: string | undefined,
  secret: string | undefined
): Promise<boolean> {
  if (!token || !secret) return false;
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = await hmacHex(secret, expStr);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}
