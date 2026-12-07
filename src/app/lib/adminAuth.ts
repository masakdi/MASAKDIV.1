import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/* ===== API แอดมิน: ต้องมี header "x-admin-token" ตรงกับ ADMIN_API_TOKEN (รหัสที่ล็อกอินหน้า Dispatch) ===== */

/* เทียบแบบเวลาคงที่ และไม่ยอมรับถ้ายังไม่ได้ตั้ง ADMIN_API_TOKEN */
export function isAdminToken(token: string | null | undefined, expected: string | undefined): boolean {
  if (!token || !expected) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ใช้ต้น handler: const denied = requireAdmin(req); if (denied) return denied; */
export function requireAdmin(req: Request): NextResponse | null {
  return isAdminToken(req.headers.get("x-admin-token"), process.env.ADMIN_API_TOKEN)
    ? null
    : NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
