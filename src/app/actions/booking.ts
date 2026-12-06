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

export async function toggleBookingDay(shopId: string, dayOfWeek: number, isActive: boolean) {
  const { data, error } = await supa
    .from("booking_configs")
    .upsert(
      { shop_id: shopId, day_of_week: dayOfWeek, is_active: isActive },
      { onConflict: "shop_id,day_of_week" }
    )
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateMaxOrders(shopId: string, dayOfWeek: number, maxOrders: number) {
  const { data, error } = await supa
    .from("booking_configs")
    .update({ max_orders_per_day: maxOrders })
    .eq("shop_id", shopId)
    .eq("day_of_week", dayOfWeek)
    .select()
    .single();

  if (error) throw error;
  return data;
}
