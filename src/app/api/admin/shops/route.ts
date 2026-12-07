import { NextResponse } from "next/server";
import { supaAdmin } from "@/app/lib/supabaseAdmin";
import { loadShops } from "@/app/lib/shopsServer";
import { validateShopSettings } from "@/app/lib/shops";

export const dynamic = "force-dynamic";

const unauthorized = (req: Request) => {
  const token = req.headers.get("x-admin-token");
  return !token || token !== process.env.ADMIN_API_TOKEN;
};

/* ===== API: แอดมินดูร้านทั้งหมด (รวมร้านที่ปิดอยู่) ===== */
export async function GET(req: Request) {
  if (unauthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ shops: await loadShops({ includeInactive: true }) });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "load shops failed" }, { status: 500 });
  }
}

/* ===== API: แอดมินแก้ค่าตั้งร้าน (ชื่อ, เปิด/ปิดร้าน, เวลาทำการ, เวลารับรอบ, เวลาปิดรับรูป) ===== */
export async function PUT(req: Request) {
  if (unauthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const v = validateShopSettings(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  const { id, ...fields } = v.value;
  const { data, error } = await supaAdmin
    .from("shops")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id, name, sort_order, active, open_time, close_time, cutoff_minutes, pickup_time, photo_cutoff_minutes, morning_enabled, morning_start, morning_end, afternoon_enabled, afternoon_start, afternoon_end")
    .maybeSingle();

  if (error) {
    console.error("shops update failed:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "ไม่พบร้าน" }, { status: 404 });
  return NextResponse.json({ shop: data });
}
