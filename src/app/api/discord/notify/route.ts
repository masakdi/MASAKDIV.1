import { NextRequest, NextResponse } from "next/server";
import { sendDiscordNotification } from "@/app/lib/discord";
import { requireAdmin } from "@/app/lib/adminAuth";

/* ส่งข้อความเข้า Discord แอดมิน: ต้องมีรหัสแอดมิน (กันคนนอกส่งข้อความปลอมเข้ากลุ่มแอดมิน) */
export async function POST(req: NextRequest) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    const { type, data } = body;

    const result = await sendDiscordNotification(type, data);

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("❌ Discord notification API error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
