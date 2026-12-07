import { supaAdmin } from "@/app/lib/supabaseAdmin";
import type { Shop } from "@/app/lib/shops";

/* โหลดข้อมูลร้าน (server เท่านั้น ใช้ service role) */
const SHOP_COLUMNS =
  "id, name, sort_order, active, open_time, close_time, cutoff_minutes, pickup_time, photo_cutoff_minutes, " +
  "morning_enabled, morning_start, morning_end, afternoon_enabled, afternoon_start, afternoon_end";

export async function loadShops(opts: { includeInactive?: boolean } = {}): Promise<Shop[]> {
  let q = supaAdmin.from("shops").select(SHOP_COLUMNS).order("sort_order");
  if (!opts.includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []) as Shop[];
}

export async function loadShop(id: string): Promise<Shop | null> {
  const { data, error } = await supaAdmin.from("shops").select(SHOP_COLUMNS).eq("id", id).maybeSingle();
  if (error) {
    console.error("shops fetch failed:", error);
    return null;
  }
  return (data as Shop) || null;
}
