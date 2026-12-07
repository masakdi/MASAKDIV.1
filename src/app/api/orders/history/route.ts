import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireLineUser } from "@/app/lib/lineAuthServer";

/* ===== API: ดึงประวัติออเดอร์ของลูกค้าที่ล็อกอิน LINE อยู่ (ตัวตนจาก LINE access token เท่านั้น) ===== */
export async function POST(req: Request) {
  try {
    const auth = await requireLineUser(req);
    if (!auth.ok) return auth.response;
    const user_id = auth.userId;
    if (!user_id) {
      // ล็อกอิน LINE แล้วแต่ยังไม่เคยสั่ง/สมัคร
      return NextResponse.json({ orders: [], user_id: null }, { headers: { "Cache-Control": "no-store" } });
    }

    /* ===== Supabase Server Client ===== */
    const supa = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY! // ใช้ Service Role (ตาราง orders ปิดไม่ให้ anon อ่าน)
    );

    // ✅ ดึง orders ของ user โดยตรง
    const { data: orders, error: ordersError } = await supa
      .from("orders")
      .select(`
        id,
        order_number,
        status,
        base_price,
        wash_price,
        dry_price,
        supplies_total,
        delivery_fee,
        platform_fee,
        discount_amount,
        discount_reason,
        created_at,
        note,
        contact_name,
        contact_phone,
        delivery,
        addons,
        order_type,
        scheduled_date,
        pickup_slot,
        shop_id,
        shop:shops ( name, pickup_time, morning_enabled, morning_start, morning_end, afternoon_enabled, afternoon_start, afternoon_end )
      `)
      .eq("customer_id", user_id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (ordersError) {
      console.error("Orders fetch failed:", ordersError);
      return NextResponse.json({ error: ordersError.message }, { status: 500 });
    }

    // ✅ แนบรีวิว (query แยก เพื่อไม่ให้ประวัติพังถ้ายังไม่มีตาราง order_reviews)
    const ids = (orders || []).map((o) => o.id);
    const reviewsByOrder: Record<string, unknown> = {};
    if (ids.length > 0) {
      const { data: reviews, error: reviewsError } = await supa
        .from("order_reviews")
        .select("order_id, rating, comment, created_at")
        .in("order_id", ids);
      if (reviewsError) console.error("Reviews fetch failed:", reviewsError);
      for (const r of reviews || []) {
        const { order_id, ...rest } = r;
        reviewsByOrder[order_id] = rest;
      }
    }

    return NextResponse.json(
      {
        orders: (orders || []).map((o) => ({ ...o, review: reviewsByOrder[o.id] ?? null })),
        user_id,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Order history API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
