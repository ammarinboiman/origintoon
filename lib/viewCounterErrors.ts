interface ViewCounterError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

export function reportViewCounterError(
  action: string,
  error: ViewCounterError
) {
  console.error(
    `${action} failed: code=${error.code ?? "UNKNOWN"}; ` +
      `message=${error.message ?? "No error message returned"}; ` +
      `details=${error.details ?? "none"}; hint=${error.hint ?? "none"}`
  );

  if (error.code === "PGRST202" || error.code === "42883") {
    return "ไม่พบฟังก์ชันนับยอดวิวในฐานข้อมูล โปรดรัน SQL migration กับโปรเจกต์ Supabase นี้";
  }
  if (error.code === "42501") {
    return "ไม่มีสิทธิ์เรียกฟังก์ชันนับยอดวิว โปรดตรวจสอบสิทธิ์ EXECUTE ใน SQL migration";
  }

  return `บันทึกยอดเข้าชมไม่สำเร็จ: ${error.message ?? "กรุณาตรวจสอบ RPC ในฐานข้อมูล"}`;
}
