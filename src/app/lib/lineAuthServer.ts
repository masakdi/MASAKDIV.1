import { NextResponse } from "next/server";
import { supaAdmin } from "./supabaseAdmin";
import { allowedChannelIds, bearerToken, verifyLineAccessToken, type LineProfile } from "./lineAuth";

export type LineAuth =
  | { ok: true; line: LineProfile; userId: string | null } // userId = null: ยังไม่เคยสมัคร (ไม่มีแถวใน users)
  | { ok: false; response: NextResponse };

/* API ฝั่งลูกค้า: ตรวจ "Authorization: Bearer <LINE access token>" แล้วหา user ของเราจาก LINE userId */
export async function requireLineUser(req: Request): Promise<LineAuth> {
  const line = await verifyLineAccessToken(bearerToken(req.headers.get("authorization")), allowedChannelIds());
  if (!line) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "unauthorized", message: "กรุณาเข้าสู่ระบบ LINE ใหม่" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  const { data } = await supaAdmin.from("users").select("id").eq("line_user_id", line.lineUserId).maybeSingle();
  return { ok: true, line, userId: data?.id ?? null };
}

/* สำหรับ server action (ส่ง header เองไม่ได้ จึงรับ token เป็นพารามิเตอร์): token → user id ของเรา หรือ null */
export async function lineUserIdFromToken(token: string | null | undefined): Promise<string | null> {
  const line = await verifyLineAccessToken(token, allowedChannelIds());
  if (!line) return null;
  const { data } = await supaAdmin.from("users").select("id").eq("line_user_id", line.lineUserId).maybeSingle();
  return data?.id ?? null;
}
