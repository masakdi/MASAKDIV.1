import { NextResponse } from "next/server";
import { supaAdmin } from "@/app/lib/supabaseAdmin";

export async function GET(req: Request) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_API_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ราคาแยกตามร้าน (ไม่ส่ง shop_id = มทส.) — platform fee ใช้ร่วมกันทุกร้าน
  const shopId = new URL(req.url).searchParams.get("shop_id") || "sut";
  const { data: basePrices, error: err1 } = await supaAdmin.from("laundry_base_prices").select("*").eq("shop_id", shopId).order("svc").order("size");
  const { data: supplies, error: err2 } = await supaAdmin.from("laundry_supplies").select("*").eq("shop_id", shopId).order("key");
  const { data: platformFees, error: err3 } = await supaAdmin.from("platform_fees").select("*").eq("active", true);

  // ราคาเครื่องนอน — ถ้ายังไม่ได้รัน migration ให้ส่งรายการว่าง ไม่ให้หน้าบริการพัง
  const { data: beddingPrices, error: err4 } = await supaAdmin.from("bedding_prices").select("*").eq("shop_id", shopId).order("sort_order");
  if (err4) console.error("bedding_prices fetch failed:", err4);

  if (err1 || err2 || err3) {
    return NextResponse.json({ error: err1?.message || err2?.message || err3?.message }, { status: 500 });
  }

  return NextResponse.json({ basePrices, supplies, platformFees, beddingPrices: beddingPrices || [] });
}

export async function PATCH(req: Request) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_API_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { type, id, updates } = await req.json();
  
  let table = "";
  if (type === "basePrice") table = "laundry_base_prices";
  else if (type === "supply") table = "laundry_supplies";
  else if (type === "platformFee") table = "platform_fees";
  else if (type === "bedding") table = "bedding_prices";

  if (!table) return NextResponse.json({ error: "invalid type" }, { status: 400 });

  // ราคา/ขนาด/เครื่องนอน เปิด-ปิดได้ด้วย active — ห้ามย้ายแถวข้ามร้าน
  const { shop_id: _ignored, ...safeUpdates } = updates || {};
  if ("active" in safeUpdates && typeof safeUpdates.active !== "boolean") {
    return NextResponse.json({ error: "active ต้องเป็น true/false" }, { status: 400 });
  }
  let payload: Record<string, unknown> = safeUpdates;
  if (type === "bedding") {
    const now = new Date().toISOString();
    if (typeof safeUpdates.active === "boolean") payload = { active: safeUpdates.active, updated_at: now };
    else {
      const price = Number(updates?.price);
      if (!Number.isFinite(price) || price < 0) {
        return NextResponse.json({ error: "ราคาไม่ถูกต้อง" }, { status: 400 });
      }
      payload = { price, updated_at: now };
    }
  }

  const { error } = await supaAdmin.from(table).update(payload).eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

export async function POST(req: Request) {
  const token = req.headers.get("x-admin-token");
  if (!token || token !== process.env.ADMIN_API_TOKEN) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { type, shop_id, data } = await req.json();
  const table = type === "basePrice" ? "laundry_base_prices" : "laundry_supplies";
  if (typeof shop_id !== "string" || !shop_id) {
    return NextResponse.json({ error: "missing shop_id" }, { status: 400 });
  }
  // ทุกแถวใหม่ต้องเป็นของร้านที่แอดมินเลือกอยู่
  const rows = (Array.isArray(data) ? data : [data]).map((r: any) => ({ ...r, shop_id }));

  const { error } = await supaAdmin.from(table).insert(rows);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
