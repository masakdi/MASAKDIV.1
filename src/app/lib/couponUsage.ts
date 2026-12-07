import type { SupabaseClient } from "@supabase/supabase-js";

/* ===== ตัดคูปองหลังสร้างออเดอร์ (เรียกจาก /api/orders ฝั่ง server เท่านั้น) =====
   เดิมหน้าเว็บเป็นคนสั่งตัดคูปองเอง ถ้าไม่สั่งก็ใช้คูปองซ้ำได้ */
export async function markCouponUsedFor(supa: SupabaseClient, userId: string, couponCode: string, orderId: string) {
  const { data: coupon } = await supa.from("coupons").select("id, used_count").eq("code", couponCode).maybeSingle();
  if (!coupon) return { error: `Coupon not found: ${couponCode}` };

  // ใช้แถวที่เก็บไว้ (collected) ก่อน ถ้าไม่มี (คูปองสาธารณะ) สร้างแถว used ใหม่
  const { data: userCoupon } = await supa
    .from("user_coupons")
    .select("id")
    .eq("user_id", userId)
    .eq("coupon_id", coupon.id)
    .eq("status", "collected")
    .limit(1)
    .maybeSingle();

  const usedAt = new Date().toISOString();
  if (userCoupon) {
    await supa.from("user_coupons").update({ status: "used", used_at: usedAt, order_id: orderId }).eq("id", userCoupon.id);
  } else {
    await supa
      .from("user_coupons")
      .insert({ user_id: userId, coupon_id: coupon.id, status: "used", used_at: usedAt, order_id: orderId });
  }

  await supa.from("coupons").update({ used_count: (coupon.used_count || 0) + 1 }).eq("id", coupon.id);
  return { success: true };
}
