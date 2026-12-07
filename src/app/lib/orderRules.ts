/* ===== กติกาออเดอร์ตามร้าน (pure — ใช้ใน /api/orders และเทสต์ได้โดยไม่ต้องมี DB) ===== */

import { closedMessage, getShopStatus } from "./shopHours";
import { bookableDates, photoWindow, shopSlots, thaiTime, type PhotoWindowShop, type PickupSlot, type Shop } from "./shops";
import { isBasketOffered, offeredServices, type BasePriceRow, type Basket } from "./pricing";

export type RuleError = { status: number; error: string; message: string };

export type OrderRuleInput = {
  shop: Shop | null;
  orderType: "normal" | "booking";
  scheduledDate: string | null;
  pickupSlot: PickupSlot | null; // รอบเช้า/บ่าย (ใช้กับออเดอร์จอง)
  activeDays: number[]; // วันรอบที่เปิดของร้านนี้ (0=อาทิตย์)
  membershipTier: string; // อ่านจาก DB ไม่เชื่อค่าจาก client
  isBedding: boolean;
  hasBedding: boolean; // ร้านนี้มีราคาเครื่องนอนที่ active
  baskets: Basket[];
  basePrices: BasePriceRow[]; // แถวราคาที่ active ของร้านนี้
  basketPhotoUrl: string | null;
  now: Date;
};

const fail = (status: number, error: string, message: string): RuleError => ({ status, error, message });

/* ตรวจตามลำดับ: ร้าน → เวลาทำการ → วันรอบ → เครื่องนอน → ตะกร้า → รูปตะกร้า */
export function checkOrderRules(i: OrderRuleInput): RuleError | null {
  const { shop } = i;
  if (!shop || !shop.active) return fail(400, "invalid_shop", "กรุณาเลือกพื้นที่บริการใหม่");

  // ทั้งสั่งด่วนและจองรอบ ต้องสั่งในเวลาทำการของร้าน
  const status = getShopStatus(shop, i.now);
  if (!status.isOpen) return fail(403, "shop_closed", closedMessage(status, shop.name));

  if (i.orderType === "booking") {
    const ok = bookableDates(i.activeDays, i.membershipTier === "gold", i.now).some(
      (d) => d.iso === i.scheduledDate,
    );
    if (!ok) return fail(400, "invalid_scheduled_date", "วันรับผ้าไม่ถูกต้อง กรุณาเลือกรอบใหม่");
    // รอบที่เลือกต้องเป็นรอบที่ร้านเปิดอยู่ (แอดมินอาจปิดรอบระหว่างลูกค้ากรอก)
    if (!shopSlots(shop).some((s) => s.slot === i.pickupSlot))
      return fail(400, "invalid_pickup_slot", "กรุณาเลือกรอบเช้าหรือรอบบ่าย");
  }

  if (i.isBedding) {
    if (!i.hasBedding) return fail(400, "bedding_unavailable", "ร้านนี้ยังไม่เปิดบริการซักเครื่องนอน");
  } else {
    const offered = offeredServices(i.basePrices);
    if (i.baskets.some((b) => !isBasketOffered(b, offered)))
      return fail(400, "service_not_offered", "ร้านนี้ไม่รับขนาดหรือบริการที่เลือก กรุณาเลือกใหม่");
  }

  // จองรอบส่งรูปตะกร้าทีหลังในวันรับผ้า สั่งด่วนต้องแนบตอนสั่ง
  if (i.orderType === "normal" && !i.basketPhotoUrl)
    return fail(400, "missing_basket_photo", "กรุณาแนบรูปตะกร้าผ้า");

  return null;
}

/* ===== ส่งรูปตะกร้าทีหลัง (ออเดอร์จองรอบ) ===== */

export type PhotoUploadInput = {
  order: {
    customer_id: string;
    order_type: string;
    status: string;
    scheduled_date: string | null;
    pickup_slot?: string | null;
  } | null;
  userId: string;
  shop: PhotoWindowShop | null;
  photoUrl: string;
  allowedPrefix: string; // public URL ของ bucket ตะกร้า (กันส่งลิงก์จากเว็บอื่น)
  now: Date;
};

/* URL ต้องอยู่ใต้ prefix จริงหลัง normalize (new URL ตัด ../ ออกแล้ว กันย้อนไป bucket อื่น) */
const isUnderPrefix = (url: string, prefix: string) => {
  if (!prefix) return false;
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`.startsWith(prefix);
  } catch {
    return false;
  }
};

export function checkBasketPhotoUpload(i: PhotoUploadInput): RuleError | null {
  const { order } = i;
  if (!order) return fail(404, "not_found", "ไม่พบออเดอร์");
  if (order.customer_id !== i.userId) return fail(403, "forbidden", "ไม่ใช่ออเดอร์ของคุณ");
  if (order.order_type !== "booking" || !order.scheduled_date)
    return fail(400, "not_round_order", "ออเดอร์นี้ไม่ใช่ออเดอร์จองรอบ");
  if (!["pending", "accepted"].includes(order.status))
    return fail(400, "invalid_status", "ออเดอร์นี้เริ่มดำเนินการแล้ว ส่งรูปไม่ได้");
  if (!isUnderPrefix(i.photoUrl, i.allowedPrefix))
    return fail(400, "invalid_photo_url", "รูปไม่ถูกต้อง กรุณาอัปโหลดใหม่");
  if (!i.shop) return fail(400, "invalid_shop", "ไม่พบข้อมูลร้าน");

  const slot = order.pickup_slot === "morning" || order.pickup_slot === "afternoon" ? order.pickup_slot : null;
  const w = photoWindow(order.scheduled_date, i.shop, i.now, slot);
  if (w.state !== "open")
    return fail(
      400,
      "photo_window_closed",
      `ส่งรูปตะกร้าได้ตั้งแต่ 00:00 ถึง ${thaiTime(w.closesAt)} น. ของวันรับผ้า`,
    );
  return null;
}

/* ===== ปุ่ม "สั่งเลย" ฝั่งลูกค้า: ใช้กติกาเดียวกับ server + ต้องมีสลิป =====
   กัน draft ที่ restore มาข้ามขั้น (วันหลุดรอบ / ตะกร้าขนาดที่ร้านไม่รับ) ไปโอนเงินแล้วค่อยโดนปฏิเสธ */
export function clientSubmitBlocker(i: OrderRuleInput & { hasSlip: boolean }): RuleError | null {
  return checkOrderRules(i) ?? (i.hasSlip ? null : fail(400, "missing_slip", "กรุณาแนบสลิปโอนเงิน"));
}
