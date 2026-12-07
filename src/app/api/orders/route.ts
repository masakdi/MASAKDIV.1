import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendDiscordNotification } from "@/app/lib/discord";
import { priceOrderOnServer } from "@/app/lib/pricingServer";
import { slotLabel } from "@/app/lib/shops";
import { requireLineUser } from "@/app/lib/lineAuthServer";
import { markCouponUsedFor } from "@/app/lib/couponUsage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    // ✅ ใช้ service role key เพื่อ bypass RLS
    const supa = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // ลูกค้า = เจ้าของ LINE access token ที่ LINE ยืนยันแล้ว (ไม่เชื่อ customer_id ใน body)
    const auth = await requireLineUser(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    body.customer_id = auth.userId; // ทุกจุดด้านล่างใช้ค่าจาก token เท่านั้น

    // ✅ ตรวจค่าที่จำเป็นต้องมี
    if (!body.contact_name || !body.contact_phone) {
      return NextResponse.json(
        { error: "missing contact_name or contact_phone" },
        { status: 400 }
      );
    }

    // ⚠️ ล็อกอิน LINE แล้วแต่ยังไม่มีบัญชีในระบบ
    if (!body.customer_id) {
      console.error("❌ ไม่พบบัญชีของ LINE user นี้ - ผู้ใช้ยังไม่ได้ลงทะเบียน");
      return NextResponse.json(
        { error: "user_not_registered", message: "ไม่พบบัญชีผู้ใช้ กรุณาปิดแล้วเปิดหน้าสั่งซักใหม่" },
        { status: 403 }
      );
    }

    // ⏰ เวลาเปิด-ปิด, วันรอบ และบริการของร้าน ตรวจใน priceOrderOnServer (lib/orderRules.ts)

    // ✅ 0. Silent System Check (Auto-Reset Rank/Points before Order)
    const { checkAndResetMembership } = await import("@/app/lib/membershipManager");
    await checkAndResetMembership(body.customer_id);

    // ✅ ตรวจสอบว่า customer_id มีอยู่จริงในตาราง users
    const { data: userExists, error: userCheckErr } = await supa
      .from("users")
      .select("id")
      .eq("id", body.customer_id)
      .single();

    if (userCheckErr || !userExists) {
      console.error("❌ ไม่พบผู้ใช้ในระบบ:", body.customer_id);
      return NextResponse.json(
        { error: "customer not found in database" },
        { status: 404 }
      );
    }

    console.log("✅ ยืนยันผู้ใช้:", body.customer_id);

    // 💰 คำนวณราคาใหม่ฝั่ง server ด้วยสูตรเดียวกับหน้าเว็บ (ไม่เชื่อตัวเลขที่ส่งมา)
    const priced = await priceOrderOnServer(supa, body.customer_id, body);
    if (!priced.ok) {
      return NextResponse.json({ error: priced.error, message: priced.message }, { status: priced.status });
    }
    const { pricing } = priced;

    // ยอดที่ลูกค้าเห็น/โอนต้องตรงกับที่ server คำนวณ ไม่งั้นให้รีเฟรชดูยอดใหม่
    if (Math.abs(Number(body.total_amount) - pricing.grandTotal) > 1) {
      console.warn("⚠️ price mismatch", { client: body.total_amount, server: pricing.grandTotal });
      return NextResponse.json(
        {
          error: "price_mismatch",
          message: `ราคามีการเปลี่ยนแปลง (ยอดที่ถูกต้องคือ ${pricing.grandTotal} บาท) กรุณารีเฟรชหน้าแล้วตรวจสอบยอดอีกครั้ง`,
        },
        { status: 409 }
      );
    }

    // ✅ เตรียม payload ให้ตรงกับตาราง orders
    const payload = {
      customer_id: body.customer_id, // บังคับต้องมี
      status: "accepted", // ออเดอร์ใหม่เริ่มที่ accepted เสมอ
      base_price: pricing.basePrice,
      supplies_total: pricing.suppliesTotal,
      delivery_fee: pricing.deliveryFee,
      platform_fee: pricing.totalPlatformFee,
      discount_amount: pricing.summary.discount,
      discount_reason: pricing.summary.discountLabel || null,
      subtotal_before_discount:
        pricing.basePrice + pricing.suppliesTotal + pricing.deliveryFee + pricing.totalPlatformFee,
      delivery: body.delivery ?? null,       // jsonb
      addons: priced.addons,                 // jsonb (ตะกร้า/เครื่องนอนที่ตรวจแล้ว)
      note: body.note ?? null,
      slip_url: body.slip_url ?? null,
      contact_name: body.contact_name?.trim(),
      contact_phone: body.contact_phone?.replace(/\D/g, ""),
      order_type: body.order_type === "booking" ? "booking" : "normal",
      scheduled_date: body.order_type === "booking" ? body.scheduled_date : null,
      pickup_slot: body.order_type === "booking" ? body.pickup_slot : null, // ตรวจแล้วใน checkOrderRules
      shop_id: priced.shop.id,
      wash_price: pricing.summary.wash,
      dry_price: pricing.summary.dry,
    };

    // ✅ insert ลงตาราง orders
    const { data, error } = await supa
      .from("orders")
      .insert([payload])
      .select("id, order_number, status, created_at")
      .single();

    if (error) {
      console.error("❌ Order creation failed:", error);
      return NextResponse.json(
        { error: "failed_to_create_order", details: error.message },
        { status: 500 }
      );
    }

    // ✅ หักจำนวนสิทธิ์ส่งฟรี และอัปเดตข้อมูลไฟล์ผู้ใช้ (Source of Truth)
    const userUpdate: any = {
      nickname: payload.contact_name,
      phone: payload.contact_phone,
      contact_address: body.delivery?.address || null,
      google_map_link: body.delivery?.google_map_link || null,
    };

    if (priced.freeDeliveryUsed) {
      const { data: userData } = await supa
        .from("users")
        .select("free_delivery_count")
        .eq("id", payload.customer_id)
        .single();
      
      const currentCount = userData?.free_delivery_count || 0;
      userUpdate.has_used_free_delivery = true; // Legacy
      userUpdate.free_delivery_count = Math.max(0, currentCount - 1); // New
    }

    // Update last activity timestamp
    userUpdate.last_activity_at = new Date().toISOString();

    await supa
      .from("users")
      .update(userUpdate)
      .eq("id", payload.customer_id);

    console.log("✅ Order created:", data);

    // ✅ ตัดคูปองฝั่ง server (เดิมหน้าเว็บสั่งเอง ไม่สั่งก็ใช้ซ้ำได้)
    const couponApplied = body.coupon_code && pricing.summary.discountLabel.includes(`คูปอง ${body.coupon_code}`);
    if (couponApplied) {
      try {
        await markCouponUsedFor(supa, payload.customer_id, String(body.coupon_code), data.id);
      } catch (e) {
        console.error("❌ mark coupon used failed:", e); // ออเดอร์สร้างแล้ว ไม่ให้ล้ม
      }
    }

    // ✅ ส่ง Discord notification ทันทีที่สร้างออเดอร์สำเร็จ
    try {
      // ดึงข้อมูลออเดอร์ที่สมบูรณ์เพื่อส่ง Discord พร้อมข้อมูลสมาชิก
      const { data: fullOrder } = await supa
        .from("orders")
        .select(`
          *,
          users:customer_id ( membership_tier ),
          shop:shops ( name )
        `)
        .eq("id", data.id)
        .single();

      if (fullOrder) {
        const total = (fullOrder.base_price || 0) + (fullOrder.supplies_total || 0) + (fullOrder.delivery_fee || 0) + (fullOrder.platform_fee || 0) - (fullOrder.discount_amount || 0);

        // ดึง membership_tier จากข้อมูลที่ join มา
        const membershipTier = (fullOrder as any).users?.membership_tier || "verified_user";

        console.log("📤 กำลังส่ง Discord notification สำหรับออเดอร์ใหม่...");

        const result = await sendDiscordNotification("new_order", { 
          ...fullOrder, 
          total, 
          membership_tier: membershipTier,
          shop_name: (fullOrder as any).shop?.name || priced.shop.name,
          pickup_slot_label: payload.pickup_slot ? slotLabel(priced.shop, payload.pickup_slot) : null,
          wash_price: payload.wash_price,
          dry_price: payload.dry_price
        });

        if (result.success) {
          console.log("✅ Discord notification sent successfully");
        } else {
          console.error("❌ Discord notification failed:", result.error);
        }
      }
    } catch (notifyError) {
      console.error("❌ Failed to send Discord notification:", notifyError);
      // ไม่ throw error เพราะออเดอร์สร้างสำเร็จแล้ว
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("❌ API Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
