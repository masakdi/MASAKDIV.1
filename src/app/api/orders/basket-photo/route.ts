import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkBasketPhotoUpload } from "@/app/lib/orderRules";
import { loadShop } from "@/app/lib/shopsServer";
import { sendDiscordNotification } from "@/app/lib/discord";
import { BUCKET_BASKETS, publicBucketPrefix } from "@/app/lib/buckets";
import { requireLineUser } from "@/app/lib/lineAuthServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ===== API: ลูกค้าส่งรูปตะกร้าของออเดอร์จองรอบ (ส่งได้ทันทีหลังสั่ง ถึงก่อนรอบเริ่ม) ===== */
export async function POST(req: Request) {
  try {
    // เจ้าของออเดอร์ = ลูกค้าที่ LINE ยืนยัน token แล้ว (ไม่เชื่อ user_id ที่ส่งมา)
    const auth = await requireLineUser(req);
    if (!auth.ok) return auth.response;
    if (!auth.userId) return NextResponse.json({ error: "forbidden", message: "ไม่ใช่ออเดอร์ของคุณ" }, { status: 403 });

    const supa = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );

    const { order_id, photo_url } = await req.json();
    if (!order_id || typeof photo_url !== "string") {
      return NextResponse.json({ error: "missing_fields", message: "ข้อมูลไม่ครบ" }, { status: 400 });
    }

    const { data: order } = await supa
      .from("orders")
      .select("id, order_number, customer_id, order_type, status, scheduled_date, pickup_slot, shop_id, addons")
      .eq("id", order_id)
      .maybeSingle();

    const shop = order ? await loadShop(order.shop_id || "sut") : null;
    // bucket เดียวกับที่หน้าเว็บอัปโหลด (lib/buckets.ts) ไม่พึ่ง env ที่อาจไม่ได้ตั้งบน production
    const allowedPrefix = publicBucketPrefix(process.env.NEXT_PUBLIC_SUPABASE_URL || "", BUCKET_BASKETS);

    const err = checkBasketPhotoUpload({
      order,
      userId: auth.userId,
      shop,
      photoUrl: photo_url,
      allowedPrefix,
      now: new Date(),
    });
    if (err) return NextResponse.json({ error: err.error, message: err.message }, { status: err.status });

    // merge เข้า addons เดิม ห้ามเขียนทับคีย์อื่น (ตะกร้า/เครื่องนอน)
    const addons = {
      ...(order!.addons || {}),
      basket_photo_url: photo_url,
      basket_photo_uploaded_at: new Date().toISOString(),
    };
    const { error } = await supa.from("orders").update({ addons }).eq("id", order_id);
    if (error) {
      console.error("basket photo update failed:", error);
      return NextResponse.json({ error: "update_failed", message: "บันทึกรูปไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    }

    // แจ้งร้าน — ส่งไม่สำเร็จก็ไม่ทำให้ลูกค้าเห็น error
    try {
      await sendDiscordNotification("basket_photo", {
        id: order!.id,
        order_number: order!.order_number,
        shop_name: shop?.name,
        basket_photo_url: photo_url,
      });
    } catch (e) {
      console.error("basket photo discord failed:", e);
    }

    return NextResponse.json({ success: true, basket_photo_url: photo_url });
  } catch (e: any) {
    console.error("basket photo API error:", e);
    return NextResponse.json({ error: "server_error", message: "ระบบขัดข้อง กรุณาลองใหม่" }, { status: 500 });
  }
}
