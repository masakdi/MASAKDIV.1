import { NextResponse } from "next/server";
import { supaAdmin } from "@/app/lib/supabaseAdmin";

export async function GET(req: Request) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_API_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ค่าส่งแยกตามร้าน (ไม่ส่ง shop_id = มทส.)
  const shopId = new URL(req.url).searchParams.get("shop_id") || "sut";
  const { data, error } = await supaAdmin.from("delivery_fee_schedules").select("*").eq("shop_id", shopId).order("mode");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}

export async function PATCH(req: Request) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_API_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id, updates } = await req.json();

  const { shop_id: _ignored, ...safeUpdates } = updates || {}; // ห้ามย้ายแถวข้ามร้าน
  const { error } = await supaAdmin.from("delivery_fee_schedules").update(safeUpdates).eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
