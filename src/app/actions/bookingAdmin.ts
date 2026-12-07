"use server";

import { supaAdmin } from "@/app/lib/supabaseAdmin";
import { isAdminToken } from "@/app/lib/adminAuth";

/* ===== แก้วันรอบรับผ้า (เฉพาะแอดมิน) =====
   server action เรียกได้จากทุกคนทางเน็ต จึงต้องส่งรหัสแอดมิน (admin_token ที่ล็อกอินไว้) มาทุกครั้ง
   เขียนด้วย service role ฝั่ง server แทน anon key จากหน้าเว็บ */
const assertAdmin = (token: string) => {
  if (!isAdminToken(token, process.env.ADMIN_API_TOKEN)) throw new Error("unauthorized");
};

export async function toggleBookingDay(adminToken: string, shopId: string, dayOfWeek: number, isActive: boolean) {
  assertAdmin(adminToken);
  const { data, error } = await supaAdmin
    .from("booking_configs")
    .upsert(
      { shop_id: shopId, day_of_week: dayOfWeek, is_active: isActive },
      { onConflict: "shop_id,day_of_week" }
    )
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function updateMaxOrders(adminToken: string, shopId: string, dayOfWeek: number, maxOrders: number) {
  assertAdmin(adminToken);
  const { data, error } = await supaAdmin
    .from("booking_configs")
    .update({ max_orders_per_day: maxOrders })
    .eq("shop_id", shopId)
    .eq("day_of_week", dayOfWeek)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}
