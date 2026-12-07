"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import liff from "@line/liff";
import {
  CalendarClock,
  Camera,
  ChevronDown,
  Image as ImageIcon,
  MapPin,
  ShoppingBasket,
  Star,
  Ticket,
  Zap,
} from "lucide-react";
import Swal from "sweetalert2";
import { supa, BUCKET_BASKETS } from "@/app/lib/supabaseClient";
import { describeBedding, isBeddingOrder } from "@/app/lib/bedding";
import { photoWindow, slotLabel, thaiLongDate, thaiTime, type PickupSlot, type Shop } from "@/app/lib/shops";
import {
  basketLines,
  couponFromReason,
  deliveryModeLabel,
  formatPhone,
  orderTotal,
  statusInfo,
  suppliesSummary,
  type HistoryBasket,
  type StatusTone,
} from "@/app/lib/orderHistory";
import BasketDropNotice from "@/app/components/BasketDropNotice";

/* ===== Types ===== */
type OrderItem = {
  id: string;
  order_number?: string | null;
  created_at: string;
  status: string;
  base_price?: number | null;
  wash_price?: number | null;
  dry_price?: number | null;
  supplies_total?: number | null;
  delivery_fee?: number | null;
  platform_fee?: number | null;
  discount_amount?: number | null;
  discount_reason?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  delivery?: { address?: string | null; mode?: string | null; google_map_link?: string | null } | null;
  addons?: {
    baskets?: HistoryBasket[];
    service?: string;
    bedding?: any;
    basket_photo_url?: string | null;
  } | null;
  order_type?: "normal" | "booking" | null;
  scheduled_date?: string | null;
  pickup_slot?: PickupSlot | null;
  shop_id?: string | null;
  shop?: Pick<
    Shop,
    | "name"
    | "pickup_time"
    | "morning_enabled"
    | "morning_start"
    | "morning_end"
    | "afternoon_enabled"
    | "afternoon_start"
    | "afternoon_end"
  > | null;
  note?: string | null;
  review?: Review | null;
};

type Review = {
  rating: number;
  comment?: string | null;
  created_at?: string;
};

/* ===== Utils ===== */
const baht = (n?: number | null) =>
  `฿${Number(n ?? 0).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

/* "7 ธ.ค. 2569 · 15:08 น." (เวลาไทย) — ตัดบรรทัดได้เฉพาะระหว่างวันกับเวลา */
const OrderDate = ({ ts }: { ts: string }) => {
  const d = new Date(ts);
  const date = d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
  return (
    <>
      <span className="whitespace-nowrap">{date}</span> · <span className="whitespace-nowrap">{thaiTime(d)} น.</span>
    </>
  );
};

/* ลิงก์ที่ลูกค้ากรอกเอง: เปิดได้เฉพาะ http(s) */
const safeUrl = (u?: string | null) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);

const RATING_TEXT = ["", "แย่มาก", "ไม่ค่อยดี", "พอใช้", "ดี", "ดีมาก"];
const RELOGIN = "เซสชัน LINE หมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง";

/* ===== UI pieces (สี/ทรงตาม CI: ขาว 60 · น้ำเงิน 30) ===== */
const TONE_CLS: Record<StatusTone, string> = {
  active: "bg-[#EEF4FE] text-[#0557D3]",
  done: "bg-emerald-50 text-emerald-700",
  closed: "bg-[#EEF1F5] text-[#4A4A4A]",
};

const Chip = ({ children, icon }: { children: ReactNode; icon?: ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F5F9] px-2.5 py-1 text-xs font-medium text-[#4A4A4A]">
    {icon}
    {children}
  </span>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
    <h3 className="mb-2.5 text-sm font-semibold text-[#0B3D91]">{title}</h3>
    {children}
  </section>
);

/* แถว ป้าย–ค่า: ป้ายอยู่เหนือค่าเสมอ (จอกว้างแบ่ง 2 คอลัมน์ ความกว้างต่อคอลัมน์ยังแคบ) */
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-0.5 py-1.5">
    <dt className="text-[13px] text-[#6B6B6B]">{label}</dt>
    <dd className="min-w-0 break-words text-sm text-[#1A1A1A]">{children}</dd>
  </div>
);

const PriceRow = ({ label, value, strong }: { label: ReactNode; value: string; strong?: boolean }) => (
  <div className={`flex items-start justify-between gap-3 py-1 ${strong ? "text-base font-semibold text-[#0B3D91]" : "text-sm text-[#1A1A1A]"}`}>
    <span className={strong ? "" : "text-[#4A4A4A]"}>{label}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </div>
);

const Stars = ({
  value,
  onPick,
  size = 28,
}: {
  value: number;
  onPick?: (n: number) => void;
  size?: number;
}) => (
  <div className="flex items-center gap-1">
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        disabled={!onPick}
        onClick={() => onPick?.(n)}
        aria-label={`${n} ดาว`}
        className={onPick ? "active:scale-90 transition" : "cursor-default"}
      >
        <Star size={size} className={n <= value ? "fill-[#0557D3] text-[#0557D3]" : "text-slate-300"} />
      </button>
    ))}
  </div>
);

/* ===== Component ===== */
export default function HistoryOrders() {
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  // LINE access token: ทุก API ของหน้านี้ใช้ token ยืนยันตัวตน (server ไม่เชื่อ user_id จากหน้าเว็บ)
  const tokenRef = useRef<string | null>(null);
  const authHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${tokenRef.current ?? ""}`,
  });
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<string, { rating: number; comment: string }>
  >({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  // ส่งรูปตะกร้าของออเดอร์จองรอบ (ใช้ input ไฟล์ตัวเดียว จำว่ากำลังส่งให้ออเดอร์ไหน)
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photoTargetRef = useRef<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000); // ช่วงส่งรูปเปิด/ปิดตามเวลา
    return () => clearInterval(t);
  }, []);

  const toggleRow = (id: string) =>
    setOpenRows((prev) => ({ ...prev, [id]: !prev[id] }));

  useLayoutEffect(() => {
    document.body.style.backgroundColor = "#F8F8F8";
  }, []);

  /* ===== Load orders (silent = ดึงซ้ำเบื้องหลัง ไม่เปลี่ยนหน้าเป็น error ถ้าพลาด) ===== */
  const loadOrders = async (silent = false) => {
    try {
      const res = await fetch("/api/orders/history", {
        method: "POST",
        headers: authHeaders(),
        body: "{}",
        cache: "no-store",
      });
      if (res.status === 401) {
        setError(RELOGIN);
        return;
      }
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Request failed");
      setOrders(data.orders || []);
      setUserId(data.user_id ?? null);
    } catch (e) {
      console.error("loadOrders error:", e);
      if (!silent) setError("ระบบขัดข้อง กรุณาลองใหม่ภายหลัง");
    } finally {
      setLoading(false);
    }
  };

  /* ===== ส่งรูปตะกร้า (ออเดอร์จองรอบ) ===== */
  const pickBasketPhoto = (orderId: string, useCamera: boolean) => {
    const el = photoInputRef.current;
    if (!el) return;
    photoTargetRef.current = orderId;
    if (useCamera) el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.value = "";
    el.click();
  };

  const uploadBasketPhoto = async (file: File) => {
    const orderId = photoTargetRef.current;
    if (!orderId) return;
    if (file.size > 5 * 1024 * 1024) {
      Swal.fire("ขออภัย", "ไฟล์ใหญ่เกินไป (สูงสุด 5MB)", "error");
      return;
    }
    setUploadingId(orderId);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { data: up, error: upErr } = await supa.storage.from(BUCKET_BASKETS).upload(path, file);
      if (upErr) throw upErr;
      const photoUrl = supa.storage.from(BUCKET_BASKETS).getPublicUrl(up.path).data.publicUrl;

      const res = await fetch("/api/orders/basket-photo", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ order_id: orderId, photo_url: photoUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "ส่งรูปไม่สำเร็จ กรุณาลองใหม่");

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, addons: { ...(o.addons || {}), basket_photo_url: data.basket_photo_url } } : o,
        ),
      );
      Swal.fire({ title: "ส่งรูปเรียบร้อย", icon: "success", timer: 1500, showConfirmButton: false });
    } catch (e: any) {
      Swal.fire("ผิดพลาด", e.message || "ส่งรูปไม่สำเร็จ กรุณาลองใหม่", "error");
    } finally {
      setUploadingId(null);
    }
  };

  /* ===== Cancel order ===== */
  const cancelOrder = async (orderId: string) => {
    const confirmed = window.confirm("ยืนยันยกเลิกออเดอร์นี้?");
    if (!confirmed) return;

    try {
      setCancellingId(orderId);
      const res = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ order_id: orderId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status: "cancelled" } : o
        )
      );
      alert("ยกเลิกออเดอร์สำเร็จ");
    } catch (err) {
      console.error("cancelOrder error:", err);
      alert("ไม่สามารถยกเลิกออเดอร์ได้ กรุณาลองใหม่ภายหลัง");
    } finally {
      setCancellingId(null);
    }
  };

  /* ===== Submit review (ดาว + คอมเมนต์) ===== */
  const updateDraft = (orderId: string, patch: Partial<{ rating: number; comment: string }>) =>
    setReviewDrafts((prev) => ({
      ...prev,
      [orderId]: { ...(prev[orderId] ?? { rating: 0, comment: "" }), ...patch },
    }));

  const submitReview = async (orderId: string) => {
    const draft = reviewDrafts[orderId];
    if (!draft?.rating) return;

    try {
      setReviewingId(orderId);
      const res = await fetch("/api/orders/review", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          order_id: orderId,
          rating: draft.rating,
          comment: draft.comment,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, review: data.review } : o))
      );
      alert("ขอบคุณสำหรับรีวิว");
    } catch (err: any) {
      console.error("submitReview error:", err);
      alert(err.message || "ส่งรีวิวไม่สำเร็จ กรุณาลองใหม่ภายหลัง");
    } finally {
      setReviewingId(null);
    }
  };

  /* ===== Init LIFF → LINE access token → โหลดออเดอร์ ===== */
  useEffect(() => {
    async function init() {
      try {
        const liffId = process.env.NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS;
        if (!liffId) {
          throw new Error("Missing LIFF ID");
        }
        await liff.init({ liffId });
        if (!liff.isLoggedIn()) {
          liff.login({ redirectUri: window.location.href });
          return;
        }
        tokenRef.current = liff.getAccessToken();
        await loadOrders();
      } catch (err) {
        console.error("LIFF init error:", err);
        setLoading(false);
        setError("ระบบขัดข้อง กรุณาลองใหม่ภายหลัง");
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ===== อัปเดตสถานะ: ดึงผ่าน API ทุก 30 วินาทีตอนเปิดหน้าอยู่ + ทันทีที่กลับมาที่หน้านี้
     (ไม่ใช้ realtime ของ Supabase เพราะต้องให้ anon key อ่านตาราง orders ได้) ===== */
  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      if (document.visibilityState === "visible") loadOrders(true);
    };
    const t = setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F8F8] flex items-center justify-center">
        <div className="text-[#6B6B6B]">กำลังโหลด...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#F8F8F8] flex items-center justify-center">
        <div className="flex flex-col items-center justify-center p-5">
          <p className="text-rose-600">{error}</p>
          <button
            onClick={() => {
              if (error === RELOGIN) {
                liff.logout();
                liff.login({ redirectUri: window.location.href });
              } else window.location.reload();
            }}
            className="mt-3 h-11 px-6 rounded-full bg-[#0557D3] text-white font-medium"
          >
            {error === RELOGIN ? "เข้าสู่ระบบอีกครั้ง" : "ลองใหม่"}
          </button>
        </div>
      </div>
    );
  }

  /* ===== กล่องรูปตะกร้าของออเดอร์จองรอบ (ส่งได้ทันทีหลังสั่ง ถึงเวลารอบเริ่ม) ===== */
  const renderPhotoBox = (o: OrderItem) => {
    if (
      o.order_type !== "booking" ||
      !o.scheduled_date ||
      !o.shop ||
      !(o.status === "pending" || o.status === "accepted")
    )
      return null;
    const w = photoWindow(o.scheduled_date, o.shop, new Date(now), o.pickup_slot ?? null);
    const url = o.addons?.basket_photo_url;
    const busy = uploadingId === o.id;
    if (w.state === "closed" && url) return null; // ส่งแล้วและปิดรับแล้ว: รูปอยู่ที่หัวการ์ด
    return (
      <div className="mx-4 mb-4 space-y-2.5 rounded-2xl bg-[#F8F8F8] p-3 sm:mx-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#1A1A1A]">รูปตะกร้า</p>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${url ? TONE_CLS.done : TONE_CLS.closed}`}>
            {url ? "ส่งแล้ว" : "ยังไม่ส่ง"}
          </span>
        </div>
        {w.state === "open" ? (
          <>
            <BasketDropNotice />
            <p className="text-[13px] text-[#6B6B6B]">
              ส่งหรือเปลี่ยนรูปได้ถึง {thaiTime(w.closesAt)} น. ของวันรับผ้า
            </p>
            {url ? (
              <button
                onClick={() => pickBasketPhoto(o.id, false)}
                disabled={busy}
                className="h-11 w-full rounded-full bg-white text-sm font-medium text-[#0557D3] ring-1 ring-[#0557D3]/30 disabled:opacity-50"
              >
                {busy ? "กำลังส่ง..." : "เปลี่ยนรูป"}
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => pickBasketPhoto(o.id, true)}
                  disabled={busy}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#0557D3] text-sm font-medium text-white disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" aria-hidden />
                  {busy ? "กำลังส่ง..." : "ถ่ายรูป"}
                </button>
                <button
                  onClick={() => pickBasketPhoto(o.id, false)}
                  disabled={busy}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-white text-sm font-medium text-[#0557D3] ring-1 ring-[#0557D3]/30 disabled:opacity-50"
                >
                  <ImageIcon className="h-4 w-4" aria-hidden />
                  แกลเลอรี
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="text-[13px] font-medium text-rose-600">หมดเวลาส่งรูป กรุณาติดต่อร้าน</p>
        )}
      </div>
    );
  };

  /* ===== รีวิว (ออเดอร์ที่เสร็จแล้ว) ===== */
  const renderReview = (o: OrderItem) => {
    if (o.status !== "completed") return null;
    if (o.review)
      return (
        <div className="mx-4 mb-4 space-y-1 rounded-2xl bg-[#F8F8F8] p-3 sm:mx-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-[#6B6B6B]">รีวิวของคุณ</span>
            <Stars value={o.review.rating} size={18} />
          </div>
          {o.review.comment && (
            <p className="text-sm text-[#1A1A1A] whitespace-pre-line">{o.review.comment}</p>
          )}
        </div>
      );
    const draft = reviewDrafts[o.id] ?? { rating: 0, comment: "" };
    return (
      <div className="mx-4 mb-4 space-y-2 rounded-2xl bg-[#F8F8F8] p-3 sm:mx-5">
        <p className="text-sm font-semibold text-[#1A1A1A]">ให้คะแนนบริการครั้งนี้</p>
        <div className="flex items-center gap-3">
          <Stars value={draft.rating} onPick={(n) => updateDraft(o.id, { rating: n })} />
          {draft.rating > 0 && <span className="text-[13px] text-[#0557D3]">{RATING_TEXT[draft.rating]}</span>}
        </div>
        {draft.rating > 0 && (
          <>
            <textarea
              value={draft.comment}
              onChange={(e) => updateDraft(o.id, { comment: e.target.value })}
              maxLength={500}
              rows={3}
              placeholder="เขียนความคิดเห็นเพิ่มเติม (ไม่บังคับ)"
              className="w-full rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-slate-200 focus:outline-none focus:ring-[#0557D3]/40"
            />
            <button
              onClick={() => submitReview(o.id)}
              disabled={reviewingId === o.id}
              className="h-11 w-full rounded-full bg-[#0557D3] text-sm font-medium text-white disabled:opacity-50"
            >
              {reviewingId === o.id ? "กำลังส่ง..." : "ส่งรีวิว"}
            </button>
          </>
        )}
      </div>
    );
  };

  /* ===== รายละเอียด (กดดู) ===== */
  const renderDetails = (o: OrderItem) => {
    const bedding = isBeddingOrder(o.addons);
    const lines = basketLines(o.addons?.baskets);
    const supplies = suppliesSummary(o.addons?.baskets);
    const isBooking = o.order_type === "booking";
    const mapUrl = safeUrl(o.delivery?.google_map_link);
    const coupon = couponFromReason(o.discount_reason);
    const discount = Number(o.discount_amount ?? 0);
    const wash = Number(o.wash_price ?? 0);
    const dry = Number(o.dry_price ?? 0);
    // แยกค่าซัก/ค่าอบได้เมื่อผลรวมตรงกับค่าบริการ (ออเดอร์เก่าไม่มีสองช่องนี้)
    const splitWashDry = !bedding && wash + dry > 0 && Math.abs(wash + dry - Number(o.base_price ?? 0)) < 1;

    return (
      <div id={`order-${o.id}-details`} className="space-y-3 border-t border-slate-100 bg-[#FAFBFD] p-4 sm:p-5">
        <Section title={bedding ? "รายการซักเครื่องนอน" : "รายการซัก"}>
          {bedding ? (
            <ul className="space-y-1 text-sm text-[#1A1A1A]">
              {describeBedding((o.addons as any).bedding).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : lines.length === 0 ? (
            <p className="text-sm text-[#6B6B6B]">ไม่มีรายการ</p>
          ) : (
            <>
              <ul className="space-y-2">
                {lines.map((l, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded-xl bg-[#F8F8F8] p-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-[#1A1A1A]">
                        ตะกร้า {i + 1} · ไซซ์ {l.size}
                        {l.sizeDesc && <span className="font-normal text-[#6B6B6B]"> ({l.sizeDesc})</span>}
                      </p>
                      <p className="text-[13px] text-[#4A4A4A]">บริการ: {l.service}</p>
                      <p className="text-[13px] text-[#4A4A4A]">
                        น้ำยา: {l.supplies.length ? l.supplies.join(", ") : "ไม่ได้สั่งเพิ่ม"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#0B3D91] ring-1 ring-slate-200">
                      ×{l.qty}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2.5 text-[13px] text-[#4A4A4A]">
                <span className="text-[#6B6B6B]">น้ำยาที่สั่งทั้งหมด: </span>
                {supplies.length
                  ? supplies.map((s, i) => (
                      <span key={s.name}>
                        {i > 0 && " · "}
                        <span className="whitespace-nowrap">
                          {s.name} {s.qty} ตะกร้า
                        </span>
                      </span>
                    ))
                  : "ไม่ได้สั่งน้ำยาเพิ่ม"}
              </p>
            </>
          )}
        </Section>

        <div className="grid gap-3 sm:grid-cols-2">
          <Section title="ข้อมูลที่กรอก">
            <dl className="divide-y divide-slate-100">
              <Field label="ชื่อ">{o.contact_name || "—"}</Field>
              <Field label="เบอร์โทร">
                {o.contact_phone ? (
                  <a href={`tel:${o.contact_phone}`} className="text-[#0557D3] underline-offset-2 hover:underline">
                    {formatPhone(o.contact_phone)}
                  </a>
                ) : (
                  "—"
                )}
              </Field>
              <Field label="ที่อยู่">
                <span className="whitespace-pre-line">{o.delivery?.address || "—"}</span>
              </Field>
              {mapUrl && (
                <Field label="แผนที่">
                  <a
                    href={mapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0557D3] underline-offset-2 hover:underline"
                  >
                    <MapPin className="h-3.5 w-3.5" aria-hidden /> เปิด Google Maps
                  </a>
                </Field>
              )}
              <Field label="หมายเหตุ">
                <span className="whitespace-pre-line">{o.note || "—"}</span>
              </Field>
            </dl>
          </Section>

          <Section title="การรับ-ส่ง">
            <dl className="divide-y divide-slate-100">
              <Field label="พื้นที่บริการ">{o.shop?.name || "—"}</Field>
              <Field label="รูปแบบ">{isBooking ? "จองรอบ" : "สั่งด่วน"}</Field>
              {isBooking && o.scheduled_date && <Field label="วันรับผ้า">{thaiLongDate(o.scheduled_date)}</Field>}
              {isBooking && o.shop && (
                <Field label="ช่วงเวลา">
                  <span className="whitespace-nowrap">
                    {o.pickup_slot ? slotLabel(o.shop, o.pickup_slot) : String(o.shop.pickup_time).slice(0, 5)} น.
                  </span>
                </Field>
              )}
              <Field label="วิธีรับ-ส่ง">{deliveryModeLabel(o.delivery?.mode)}</Field>
            </dl>
          </Section>
        </div>

        <Section title="ค่าบริการ">
          <div className="divide-y divide-slate-100">
            <div className="pb-1.5">
              {bedding ? (
                <PriceRow label="ค่าซักเครื่องนอน" value={baht(o.base_price)} />
              ) : splitWashDry ? (
                <>
                  <PriceRow label="ค่าซัก" value={baht(wash)} />
                  <PriceRow label="ค่าอบ" value={baht(dry)} />
                </>
              ) : (
                <PriceRow label="ค่าซัก/อบ" value={baht(o.base_price)} />
              )}
              <PriceRow label="ค่าน้ำยา" value={baht(o.supplies_total)} />
              <PriceRow label="ค่าส่ง" value={baht(o.delivery_fee)} />
              <PriceRow label="ค่าธรรมเนียมระบบ" value={baht(o.platform_fee)} />
              {discount > 0 && (
                <PriceRow
                  label={
                    <>
                      ส่วนลด
                      {o.discount_reason && (
                        <span className="block text-xs text-[#6B6B6B]">{o.discount_reason}</span>
                      )}
                    </>
                  }
                  value={`−${baht(discount)}`}
                />
              )}
              <PriceRow label="คูปอง" value={coupon ?? "ไม่ได้ใช้"} />
            </div>
            <div className="pt-1.5">
              <PriceRow label="ยอดชำระ" value={baht(orderTotal(o))} strong />
            </div>
          </div>
        </Section>

        {(o.status === "pending" || o.status === "accepted") && (
          <button
            onClick={() => cancelOrder(o.id)}
            disabled={cancellingId === o.id}
            className="h-11 w-full rounded-full bg-white text-sm font-medium text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50 disabled:opacity-50"
          >
            {cancellingId === o.id ? "กำลังยกเลิก..." : "ยกเลิกออเดอร์"}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F8F8] text-[#1A1A1A]">
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-center px-4">
          <h1 className="text-base font-semibold text-[#0B3D91]">ประวัติออเดอร์</h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadBasketPhoto(file);
          }}
        />
        {orders.length === 0 ? (
          <div className="rounded-[20px] bg-white px-6 py-14 text-center shadow-[0_2px_12px_rgba(5,87,211,0.08)]">
            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-[#EEF4FE]">
              <ShoppingBasket className="h-7 w-7 text-[#0557D3]" aria-hidden />
            </div>
            <h2 className="text-base font-semibold text-[#1A1A1A]">ยังไม่มีประวัติออเดอร์</h2>
            <p className="mt-1 text-sm text-[#6B6B6B]">เริ่มสั่งซักเพื่อให้แสดงรายการที่นี่</p>
            <button
              onClick={() => (window.location.href = "/")}
              className="mt-5 h-11 rounded-full bg-[#0557D3] px-6 text-sm font-medium text-white"
            >
              สั่งซักผ้า
            </button>
          </div>
        ) : (
          <>
            <p className="mb-3 px-1 text-[13px] text-[#6B6B6B]">ทั้งหมด {orders.length} ออเดอร์</p>
            <ul className="space-y-4">
              {orders.map((o) => {
                const status = statusInfo(o.status);
                const isOpen = !!openRows[o.id];
                const isBooking = o.order_type === "booking";
                const photo = o.addons?.basket_photo_url;
                const bedding = isBeddingOrder(o.addons);
                const lines = basketLines(o.addons?.baskets);
                const coupon = couponFromReason(o.discount_reason);
                const discount = Number(o.discount_amount ?? 0);

                return (
                  <li
                    key={o.id}
                    className="overflow-hidden rounded-[20px] rounded-br-[32px] bg-white shadow-[0_2px_12px_rgba(5,87,211,0.08)]"
                  >
                    <div className="p-4 sm:p-5">
                      {/* หัวการ์ด: รูปตะกร้า + เลขออเดอร์ + สถานะ */}
                      <div className="flex gap-3">
                        {photo ? (
                          <a
                            href={photo}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="ดูรูปตะกร้าขนาดเต็ม"
                            className="shrink-0"
                          >
                            <img
                              src={photo}
                              alt="รูปตะกร้าผ้า"
                              className="h-16 w-16 rounded-2xl object-cover ring-1 ring-slate-100 sm:h-20 sm:w-20"
                            />
                          </a>
                        ) : (
                          <div
                            role="img"
                            aria-label="ยังไม่มีรูปตะกร้า"
                            className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#EEF4FE] sm:h-20 sm:w-20"
                          >
                            <ShoppingBasket className="h-7 w-7 text-[#0557D3]" aria-hidden />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h2 className="truncate text-base font-semibold text-[#1A1A1A]">
                                {o.order_number || `#${o.id.slice(0, 8)}`}
                              </h2>
                              <p className="text-[13px] text-[#6B6B6B]">
                                สั่งเมื่อ <OrderDate ts={o.created_at} />
                              </p>
                            </div>
                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${TONE_CLS[status.tone]}`}>
                              {status.text}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Chip
                              icon={
                                isBooking ? (
                                  <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                                ) : (
                                  <Zap className="h-3.5 w-3.5" aria-hidden />
                                )
                              }
                            >
                              {isBooking ? "จองรอบ" : "สั่งด่วน"}
                            </Chip>
                            {o.shop?.name && <Chip icon={<MapPin className="h-3.5 w-3.5" aria-hidden />}>{o.shop.name}</Chip>}
                          </div>
                        </div>
                      </div>

                      {/* วัน/รอบรับผ้าของออเดอร์จอง */}
                      {isBooking && o.scheduled_date && (
                        <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#EEF4FE] px-3 py-2 text-[13px] text-[#0B3D91]">
                          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[#0557D3]" aria-hidden />
                          <span>
                            รับผ้า {thaiLongDate(o.scheduled_date)}
                            {o.shop && (
                              <>
                                {" · "}
                                <span className="whitespace-nowrap">
                                  {o.pickup_slot ? slotLabel(o.shop, o.pickup_slot) : String(o.shop.pickup_time).slice(0, 5)} น.
                                </span>
                              </>
                            )}
                          </span>
                        </p>
                      )}

                      {/* สรุปรายการ: ไซซ์ · บริการ × จำนวน */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {bedding ? (
                          <Chip>
                            ซักเครื่องนอน ·{" "}
                            {describeBedding((o.addons as any).bedding).filter((l) => !l.startsWith("น้ำยา")).length} รายการ
                          </Chip>
                        ) : (
                          lines.map((l, i) => (
                            <Chip key={i}>
                              <b className="font-semibold text-[#0B3D91]">{l.size}</b> · {l.service} ×{l.qty}
                            </Chip>
                          ))
                        )}
                      </div>

                      {/* ยอดชำระ + ส่วนลด/คูปอง */}
                      <div className="mt-3 flex items-end justify-between gap-3 border-t border-slate-100 pt-3">
                        <div className="min-w-0">
                          {coupon ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF4FE] px-2.5 py-1 text-xs font-medium text-[#0557D3]">
                              <Ticket className="h-3.5 w-3.5" aria-hidden /> คูปอง {coupon} · −{baht(discount)}
                            </span>
                          ) : discount > 0 ? (
                            <span className="text-xs text-[#6B6B6B]">ส่วนลด −{baht(discount)}</span>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs text-[#6B6B6B]">ยอดชำระ</p>
                          <p className="text-lg font-semibold leading-tight text-[#0B3D91] tabular-nums">
                            {baht(orderTotal(o))}
                          </p>
                        </div>
                      </div>
                    </div>

                    {renderPhotoBox(o)}
                    {renderReview(o)}
                    {isOpen && renderDetails(o)}

                    <button
                      type="button"
                      onClick={() => toggleRow(o.id)}
                      aria-expanded={isOpen}
                      aria-controls={`order-${o.id}-details`}
                      className="flex h-12 w-full items-center justify-center gap-1 border-t border-slate-100 text-sm font-medium text-[#0557D3] transition-colors hover:bg-[#F8FAFF] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#0B3D91]"
                    >
                      {isOpen ? "ซ่อนรายละเอียด" : "ดูรายละเอียด"}
                      <ChevronDown
                        className={`h-4 w-4 motion-safe:transition-transform ${isOpen ? "rotate-180" : ""}`}
                        aria-hidden
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
