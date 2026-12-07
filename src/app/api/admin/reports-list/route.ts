import { NextResponse } from "next/server";
import { requireAdmin } from "@/app/lib/adminAuth";
import { supaAdmin } from "@/app/lib/supabaseAdmin";

/* ===== API แอดมิน: รายการแจ้งปัญหาล่าสุด (แทนการอ่านตาราง reports ด้วย anon key จากหน้าเว็บ) ===== */
export async function GET(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const { data, error } = await supaAdmin
    .from("reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("load reports failed:", error);
    return NextResponse.json({ error: "load_failed" }, { status: 500 });
  }
  return NextResponse.json({ data: data || [] }, { headers: { "Cache-Control": "no-store" } });
}
