/* ===== Storage buckets (ใช้ร่วมกัน client/server — ห้ามใส่ 'use client') ===== */

// สลิปชำระเงิน
export const BUCKET_SLIPS = "uploads-slips";
// รูปตะกร้าผ้า
export const BUCKET_BASKETS = "uploads-baskets";
// รูปจากการรีพอร์ต
export const BUCKET_REPORTS = "uploads-reports";

/* public URL ของ bucket (ตรงกับที่ supabase-js getPublicUrl สร้าง) ไม่สนว่า URL โปรเจกต์มี / ท้ายหรือไม่ */
export const publicBucketPrefix = (supabaseUrl: string, bucket: string) =>
  `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/`;
