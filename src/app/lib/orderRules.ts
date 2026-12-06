/* ===== กติกาออเดอร์ตามร้าน (pure — ใช้ใน /api/orders และเทสต์ได้โดยไม่ต้องมี DB) ===== */

import { closedMessage, getShopStatus } from "./shopHours";
import { bookableDates, type Shop } from "./shops";
import { isBasketOffered, offeredServices, type BasePriceRow, type Basket } from "./pricing";

export type RuleError = { status: number; error: string; message: string };

export type OrderRuleInput = {
  shop: Shop | null;
  orderType: "normal" | "booking";
  scheduledDate: string | null;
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
  if (!shop || !shop.active) return fail(400, "invalid_shop", "กรุณาเลือกเขตที่อยู่ใหม่");

  // ทั้งสั่งด่วนและจองรอบ ต้องสั่งในเวลาทำการของร้าน
  const status = getShopStatus(shop, i.now);
  if (!status.isOpen) return fail(403, "shop_closed", closedMessage(status, shop.name));

  if (i.orderType === "booking") {
    const ok = bookableDates(i.activeDays, i.membershipTier === "gold", i.now).some(
      (d) => d.iso === i.scheduledDate,
    );
    if (!ok) return fail(400, "invalid_scheduled_date", "วันรับผ้าไม่ถูกต้อง กรุณาเลือกรอบใหม่");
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
