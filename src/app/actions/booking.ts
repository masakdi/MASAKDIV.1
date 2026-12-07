"use client";

import { supa } from "@/app/lib/supabaseClient";

/* วันรอบรับผ้าแยกตามร้าน (0 = อาทิตย์ … 6 = เสาร์) */
export type BookingConfig = {
  id: string;
  shop_id: string;
  day_of_week: number;
  is_active: boolean;
  max_orders_per_day: number;
};

export async function getBookingConfigs(shopId: string) {
  const { data, error } = await supa
    .from("booking_configs")
    .select("*")
    .eq("shop_id", shopId)
    .order("day_of_week", { ascending: true });

  if (error) throw error;
  return data as BookingConfig[];
}

/* การแก้วันรอบย้ายไปทำฝั่ง server (ต้องมีรหัสแอดมิน): ดู actions/bookingAdmin.ts */
