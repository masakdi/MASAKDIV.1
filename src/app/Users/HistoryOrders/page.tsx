"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import liff from "@line/liff";
import { Star } from "lucide-react";
import Swal from "sweetalert2";
import { supa, BUCKET_BASKETS } from "@/app/lib/supabaseClient";
import { describeBedding, isBeddingOrder } from "@/app/lib/bedding";
import { photoWindow, slotLabel, thaiLongDate, thaiTime, type PickupSlot, type Shop } from "@/app/lib/shops";
// ถ้าต้องการ toast แนะนำติดตั้ง react-hot-toast (ไม่บังคับ)
// import { toast } from "react-hot-toast";

/* ===== Types ===== */
type SizeKey = "S" | "M" | "L" | "";
type ServiceType = "wash_only" | "dry_only" | "wash_and_dry" | "";

type Basket = {
  id?: string | number;
  size?: SizeKey;
  service?: ServiceType;
  qty?: number;
  softener?: boolean | number;
  detergent?: boolean | number;
};

type OrderItem = {
  id: string;
  order_number?: string | null;
  created_at: string;
  status: string;
  base_price?: number | null;
  supplies_total?: number | null;
  delivery_fee?: number | null;
  delivery?: { breakdown?: number[] } | any;
  addons?: { baskets?: Basket[]; service?: string; bedding?: any; basket_photo_url?: string | null } | null;
  order_type?: "normal" | "booking" | null;
  scheduled_date?: string | null;
  pickup_slot?: PickupSlot | null;
  shop_id?: string | null;
  shop?: Pick<
    Shop,
    | "name"
    | "pickup_time"
    | "photo_cutoff_minutes"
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

type BasePriceRow = {
  shop_id?: string;
  size: SizeKey;
  svc: Exclude<ServiceType, "">;
  price_ex_delivery: number;
  breakdown?: any;
};

/* ===== Utils ===== */
const formatBaht = (n?: number | null) =>
  (Number(n ?? 0)).toLocaleString("th-TH") + " บาท";

const formatDate = (ts: string) =>
  new Date(ts).toLocaleString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const statusBadge = (s?: string) => {
  const k = (s || "").toLowerCase();
  const map: Record<string, { text: string; cls: string }> = {
    pending: { text: "รอรับงาน", cls: "bg-amber-100 text-amber-800" },
    accepted: { text: "รับงานแล้ว", cls: "bg-green-100 text-green-800" },
    confirmed: { text: "ยืนยันแล้ว", cls: "bg-sky-100 text-sky-800" },
    in_progress: { text: "กำลังซัก", cls: "bg-purple-100 text-purple-800" },
    completed: { text: "เสร็จแล้ว", cls: "bg-emerald-100 text-emerald-800" },
    cancelled: { text: "ยกเลิก", cls: "bg-rose-100 text-rose-800" },
  };
  return map[k] || { text: s || "ไม่ระบุ", cls: "bg-slate-100 text-slate-800" };
};

/* ===== Pricing ===== */
const calculatePerSupply = (size: SizeKey | "", picked: boolean | number): number => {
  if (!picked || !size) return 0;
  if (typeof picked === "number") return Number(picked);
  return size === "S" ? 10 : size === "M" || size === "L" ? 15 : 0;
};

const computeWashDry = (basket: Basket, basePrices: BasePriceRow[] | null) => {
  if (!basePrices || !basket.size || !basket.service)
    return { wash: 0, dry: 0, base: 0 };

  const row = basePrices.find(
    (p) => p.size === basket.size && p.svc === basket.service
  );
  if (row) {
    if (basket.service === "wash_only")
      return { wash: row.price_ex_delivery, dry: 0, base: row.price_ex_delivery };
    if (basket.service === "dry_only")
      return { wash: 0, dry: row.price_ex_delivery, base: row.price_ex_delivery };
    const bd = row.breakdown || {};
    const half = ((bd.commission as number) || 0) / 2;
    const wash = (bd.wash || 0) + half || row.price_ex_delivery / 2;
    const dry = (bd.dry || 0) + half || row.price_ex_delivery / 2;
    return { wash, dry, base: row.price_ex_delivery };
  }
  return { wash: 0, dry: 0, base: 0 };
};

const getDeliveryShare = (order: OrderItem, idx: number, count: number) => {
  const fee = Number(order.delivery_fee ?? 0);
  if (Array.isArray(order.delivery?.breakdown)) {
    const v = Number(order.delivery.breakdown[idx] ?? 0);
    return isFinite(v) ? v : 0;
  }
  return count <= 0 || fee <= 0 ? 0 : fee / count;
};

const RATING_TEXT = ["", "แย่มาก", "ไม่ค่อยดี", "พอใช้", "ดี", "ดีมาก"];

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
        <Star
          size={size}
          className={n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300"}
        />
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
  const [basePrices, setBasePrices] = useState<BasePriceRow[] | null>(null);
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
    document.body.style.backgroundColor = "white";
  }, []);

  /* ===== Load base prices ===== */
  useEffect(() => {
    async function loadBase() {
      const { data, error } = await supa
        .from("laundry_base_prices")
        .select("size, svc, price_ex_delivery, breakdown, shop_id")
        .eq("active", true);
      if (!error && data) {
        setBasePrices(data as BasePriceRow[]);
      } else {
        console.error("fetch base price error", error);
      }
    }
    loadBase();
  }, []);

  /* ===== Load orders ===== */
  const loadOrders = async (uid: string) => {
    try {
      const res = await fetch("/api/orders/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: uid }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Request failed");
      setOrders(data.orders || []);
    } catch (e) {
      console.error("loadOrders error:", e);
      setError("ระบบขัด ข้อง กรุณาลองใหม่ภายหลัง");
    } finally {
      setLoading(false);
    }
  };

  /* ===== Cancel order ===== */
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
    if (!orderId || !userId) return;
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, user_id: userId, photo_url: photoUrl }),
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

  const cancelOrder = async (orderId: string) => {
    const confirmed = window.confirm("ยืนยันยกเลิกออเดอร์นี้?");
    if (!confirmed) return;

    try {
      setCancellingId(orderId);
      const res = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      // หรือใช้ toast.success(...)
    } catch (err) {
      console.error("cancelOrder error:", err);
      alert("ไม่สามารถยกเลิกออเดอร์ได้ กรุณาลองใหม่ภายหลัง");
      // หรือใช้ toast.error(...)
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
    if (!userId || !draft?.rating) return;

    try {
      setReviewingId(orderId);
      const res = await fetch("/api/orders/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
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
      alert("ขอบคุณสำหรับรีวิว 🙏");
    } catch (err: any) {
      console.error("submitReview error:", err);
      alert(err.message || "ส่งรีวิวไม่สำเร็จ กรุณาลองใหม่ภายหลัง");
    } finally {
      setReviewingId(null);
    }
  };

  /* ===== Init LIFF & Load Orders ===== */
  useEffect(() => {
    async function init() {
      try {
        const liffId = process.env.NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS;
        if (!liffId) {
          throw new Error("Missing LIFF ID");
        }
        await liff.init({ liffId });
        const uidStored = sessionStorage.getItem("user_id");
        let uid = uidStored;

        if (!uid && liff.isLoggedIn()) {
          const profile = await liff.getProfile();
          const res = await fetch("/api/auth/line-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              line_id: profile.userId,
              name: profile.displayName,
              picture: profile.pictureUrl,
              get_user_id: true,
            }),
          });
          const data = await res.json();
          if (res.ok && data.user_id) {
            uid = data.user_id;
            if (uid) sessionStorage.setItem("user_id", uid);
          }
        }

        if (uid) {
          setUserId(uid);
          await loadOrders(uid);
        } else {
          setLoading(false);
          setError("ยังไม่ได้เข้าสู่ระบบ");
        }
      } catch (err) {
        console.error("LIFF init error:", err);
        setLoading(false);
        setError("ระบบขัด ข้อง กรุณาลองใหม่ภายหลัง");
      }
    }
    init();
  }, []);

  /* ===== Live update ===== */
  useEffect(() => {
    if (!userId) return;

    const channel = supa
      .channel(`orders-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `customer_id=eq.${userId}`,
        },
        (payload) => {
          const newOrder = payload.new as OrderItem;
          setOrders((prev) => {
            const exists = prev.find((o) => o.id === newOrder.id);
            if (exists) {
              // merge เพื่อไม่ให้ข้อมูลรีวิวหายเมื่อสถานะออเดอร์เปลี่ยน
              return prev.map((o) => (o.id === newOrder.id ? { ...o, ...newOrder } : o));
            }
            return [newOrder, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      supa.removeChannel(channel);
    };
  }, [userId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-gray-500">กำลังโหลด...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="flex flex-col items-center justify-center p-5">
          <p className="text-red-500">{error}</p>
          {error === "ยังไม่ได้เข้าสู่ระบบ" ? (
            <button
              onClick={() => (window.location.href = "/")}
              className="mt-3 px-5 py-2 bg-blue-500 text-white rounded-xl"
            >
              กลับหน้าแรก
            </button>
          ) : (
            <button
              onClick={() => window.location.reload()}
              className="mt-3 px-5 py-2 bg-blue-500 text-white rounded-xl"
            >
              ลองใหม่
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white text-slate-900 min-h-screen">
      <header className="sticky top-0 bg-white/90 backdrop-blur px-5 pt-5 pb-3 flex justify-center items-center border-b border-slate-100 shadow-sm">
        <h1 className="text-base font-semibold text-blue-500 text-center">
          ประวัติออเดอร์
        </h1>
      </header>

      <main className="p-5 pb-20">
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
          <div className="text-center py-16">
            <h3 className="text-sm font-medium">ยังไม่มีประวัติออเดอร์</h3>
            <p className="text-xs text-slate-500 mt-1">
              เริ่มสั่งซักเพื่อให้แสดงรายการที่นี่
            </p>
            <button
              onClick={() => (window.location.href = "/")}
              className="mt-4 h-11 px-6 rounded-2xl bg-blue-500 text-white"
            >
              สั่งซักเลย
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((o) => {
              const pill = statusBadge(o.status);
              const baskets = (o.addons?.baskets ?? []) as Basket[];
              const isOpen = !!openRows[o.id];

              // ราคาของร้านที่รับออเดอร์นี้ (ออเดอร์เก่าก่อนมีหลายร้าน = มทส.)
              const shopPrices =
                basePrices?.filter((p) => (p.shop_id ?? "sut") === (o.shop_id ?? "sut")) ?? null;

              const detailed = baskets.map((b, idx) => {
                const q = Number(b.qty ?? 1);
                const { wash, dry } = computeWashDry(b, shopPrices);
                const soft = calculatePerSupply(b.size || "", Boolean(b.softener));
                const det = calculatePerSupply(b.size || "", Boolean(b.detergent));
                const supplies = soft + det;
                const shipShare = getDeliveryShare(o, idx, baskets.length);
                const subtotal = (wash + dry + supplies) * q + shipShare;
                return { q, wash, dry, supplies, shipShare, subtotal };
              });

              return (
                <div key={o.id} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-medium">
                        {o.order_number || `#${o.id.slice(0, 8)}`}
                      </div>
                      <div className="text-xs text-slate-500">{formatDate(o.created_at)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-1 text-[11px] rounded-full ${pill.cls}`}>
                        {pill.text}
                      </span>
                      <button
                        onClick={() => toggleRow(o.id)}
                        className="h-8 w-8 grid place-items-center rounded-full text-slate-500 hover:bg-slate-100"
                      >
                        <svg
                          className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
                          viewBox="0 0 20 20"
                          fill="currentColor"
                        >
                          <path d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 10.94l3.71-3.71a.75.75 0 1 1 1.06 1.06l-4.24 4.24a.75.75 0 0 1-1.06 0L5.21 8.29a.75.75 0 0 1 .02-1.08z"/>
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* รูปตะกร้าของออเดอร์จองรอบ: ส่งได้ตั้งแต่ 00:00 วันรับ ถึงก่อนเวลารับ */}
                  {o.order_type === "booking" &&
                    o.scheduled_date &&
                    o.shop &&
                    (o.status === "pending" || o.status === "accepted") &&
                    (() => {
                      const w = photoWindow(o.scheduled_date, o.shop, new Date(now), o.pickup_slot ?? null);
                      const url = o.addons?.basket_photo_url;
                      const busy = uploadingId === o.id;
                      return (
                        <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-slate-700">รูปตะกร้า</span>
                            <span className="text-[11px] text-slate-500">
                              รอบรับ {thaiLongDate(o.scheduled_date)} ·{" "}
                              {o.pickup_slot
                                ? slotLabel(o.shop, o.pickup_slot)
                                : String(o.shop.pickup_time).slice(0, 5)}{" "}
                              น.
                            </span>
                          </div>
                          {url && (
                            <img src={url} alt="รูปตะกร้า" className="w-full max-h-56 rounded-lg object-cover" />
                          )}
                          {w.state === "before" && (
                            <p className="text-xs text-slate-600">
                              ส่งรูปได้ตั้งแต่ 00:00 {thaiLongDate(o.scheduled_date)}
                            </p>
                          )}
                          {w.state === "open" && (
                            <>
                              <p className="text-xs text-slate-600">ส่งรูปได้ถึง {thaiTime(w.closesAt)} น.</p>
                              {url ? (
                                <button
                                  onClick={() => pickBasketPhoto(o.id, false)}
                                  disabled={busy}
                                  className="w-full h-10 rounded-xl bg-white text-sm font-medium text-blue-600 ring-1 ring-blue-200 disabled:opacity-50"
                                >
                                  {busy ? "กำลังส่ง..." : "เปลี่ยนรูป"}
                                </button>
                              ) : (
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => pickBasketPhoto(o.id, true)}
                                    disabled={busy}
                                    className="flex-1 h-10 rounded-xl bg-blue-500 text-sm font-medium text-white disabled:opacity-50"
                                  >
                                    {busy ? "กำลังส่ง..." : "กล้อง"}
                                  </button>
                                  <button
                                    onClick={() => pickBasketPhoto(o.id, false)}
                                    disabled={busy}
                                    className="flex-1 h-10 rounded-xl bg-white text-sm font-medium text-blue-600 ring-1 ring-blue-200 disabled:opacity-50"
                                  >
                                    แกลเลอรี
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                          {w.state === "closed" && !url && (
                            <p className="text-xs font-medium text-rose-600">หมดเวลาส่งรูป กรุณาติดต่อร้าน</p>
                          )}
                        </div>
                      );
                    })()}

                  {o.status === "completed" && (
                    <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                      {o.review ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-slate-500">รีวิวของคุณ</span>
                            <Stars value={o.review.rating} size={18} />
                          </div>
                          {o.review.comment && (
                            <p className="text-sm text-slate-700 whitespace-pre-line">
                              {o.review.comment}
                            </p>
                          )}
                        </div>
                      ) : (
                        (() => {
                          const draft = reviewDrafts[o.id] ?? { rating: 0, comment: "" };
                          return (
                            <div className="space-y-2">
                              <p className="text-sm font-medium text-slate-700">
                                ให้คะแนนบริการครั้งนี้
                              </p>
                              <div className="flex items-center gap-3">
                                <Stars
                                  value={draft.rating}
                                  onPick={(n) => updateDraft(o.id, { rating: n })}
                                />
                                {draft.rating > 0 && (
                                  <span className="text-xs text-amber-700">
                                    {RATING_TEXT[draft.rating]}
                                  </span>
                                )}
                              </div>
                              {draft.rating > 0 && (
                                <>
                                  <textarea
                                    value={draft.comment}
                                    onChange={(e) => updateDraft(o.id, { comment: e.target.value })}
                                    maxLength={500}
                                    rows={3}
                                    placeholder="เขียนความคิดเห็นเพิ่มเติม (ไม่บังคับ)"
                                    className="w-full rounded-xl bg-white px-3 py-2 text-sm ring-1 ring-slate-200 focus:outline-none focus:ring-amber-300"
                                  />
                                  <button
                                    onClick={() => submitReview(o.id)}
                                    disabled={reviewingId === o.id}
                                    className="w-full h-10 rounded-xl bg-amber-500 text-white text-sm font-medium disabled:bg-amber-300 hover:bg-amber-600 transition"
                                  >
                                    {reviewingId === o.id ? "กำลังส่ง..." : "ส่งรีวิว"}
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {isOpen && (
                    <div className="mt-3 space-y-3">
                      {isBeddingOrder(o.addons) ? (
                        <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-2 border border-slate-100">
                          <div className="font-medium">🛏️ ซักเครื่องนอน</div>
                          <ul className="pl-3 text-xs text-slate-600 space-y-0.5">
                            {describeBedding((o.addons as any).bedding).map((line) => (
                              <li key={line}>• {line}</li>
                            ))}
                          </ul>
                          <div className="border-t pt-2 pl-3 text-xs text-slate-600">
                            <div>ค่าซักเครื่องนอน: {formatBaht(o.base_price)}</div>
                            <div>ค่าน้ำยา: {formatBaht(o.supplies_total)}</div>
                            <div>ค่าส่ง: {formatBaht(o.delivery_fee)}</div>
                          </div>
                        </div>
                      ) : (
                      <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-2 border border-slate-100">
                        {detailed.map((r, i) => (
                          <div key={i} className="border-b pb-2">
                            <div className="flex justify-between">
                              <span>ตะกร้า {i + 1}</span>
                              <span>{formatBaht(r.subtotal)}</span>
                            </div>
                            <div className="pl-3 text-xs text-slate-600">
                              <div>ค่าซัก: {formatBaht(r.wash)}</div>
                              <div>ค่าอบ: {formatBaht(r.dry)}</div>
                              <div>ค่าน้ำยา: {formatBaht(r.supplies)}</div>
                              <div>ค่าส่งเฉลี่ย: {formatBaht(r.shipShare)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      )}

                      {(o.status === "pending" || o.status === "accepted") && (
                        <button
                          onClick={() => cancelOrder(o.id)}
                          disabled={cancellingId === o.id}
                          className="w-full h-10 rounded-xl bg-rose-500 text-white text-sm font-medium disabled:bg-rose-300 disabled:cursor-not-allowed hover:bg-rose-600 transition"
                        >
                          {cancellingId === o.id ? "กำลังยกเลิก..." : "ยกเลิกออเดอร์"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
