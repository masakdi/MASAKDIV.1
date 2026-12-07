/* ===== ยืนยันตัวตนลูกค้าด้วย LINE access token (ได้จาก liff.getAccessToken() ฝั่งหน้าเว็บ) =====
   ห้ามเชื่อ LINE userId หรือ user_id ที่หน้าเว็บส่งมาเอง: ให้ LINE ยืนยันว่า token เป็นของช่องเรา แล้วถาม LINE ว่าเป็นของใคร */

export type LineProfile = { lineUserId: string; name?: string; picture?: string };

type Env = Record<string, string | undefined>;

/* ช่อง LINE Login ที่ยอมรับ: เลขหน้า LIFF ID ("2008314416-xxxx" → "2008314416")
   + LINE_LOGIN_CHANNEL_ID (คั่นด้วย , ถ้ามีหลายช่อง) */
export function allowedChannelIds(
  env: Env = {
    NEXT_PUBLIC_LIFF_ID_HOME: process.env.NEXT_PUBLIC_LIFF_ID_HOME,
    NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS: process.env.NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS,
    NEXT_PUBLIC_LIFF_ID_REPORT: process.env.NEXT_PUBLIC_LIFF_ID_REPORT,
    LINE_LOGIN_CHANNEL_ID: process.env.LINE_LOGIN_CHANNEL_ID,
  },
): string[] {
  const fromLiff = [env.NEXT_PUBLIC_LIFF_ID_HOME, env.NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS, env.NEXT_PUBLIC_LIFF_ID_REPORT].map(
    (id) => (id || "").split("-")[0],
  );
  const extra = (env.LINE_LOGIN_CHANNEL_ID || "").split(",");
  return [...new Set([...fromLiff, ...extra].map((s) => s.trim()).filter((s) => /^\d+$/.test(s)))];
}

/* "Bearer xxx" → "xxx" */
export function bearerToken(header: string | null | undefined): string | null {
  const m = (header || "").match(/^Bearer\s+(\S+)\s*$/i);
  return m ? m[1] : null;
}

/* ตรวจ token กับ LINE: ต้องเป็นของช่องเราและยังไม่หมดอายุ → คืน LINE userId
   ผิดเงื่อนไขหรือเรียก LINE ไม่ได้ → null (ให้ API ตอบ 401) */
export async function verifyLineAccessToken(
  token: string | null | undefined,
  channels: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<LineProfile | null> {
  if (!token || channels.length === 0) return null;
  try {
    const v = await fetchImpl(
      `https://api.line.me/oauth2/v2.1/verify?access_token=${encodeURIComponent(token)}`,
      { cache: "no-store" },
    );
    if (!v.ok) return null;
    const info = await v.json();
    if (!channels.includes(String(info.client_id)) || !(Number(info.expires_in) > 0)) return null;

    const p = await fetchImpl("https://api.line.me/v2/profile", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!p.ok) return null;
    const profile = await p.json();
    if (typeof profile.userId !== "string" || !profile.userId) return null;
    return { lineUserId: profile.userId, name: profile.displayName, picture: profile.pictureUrl };
  } catch (e) {
    console.error("LINE token verify failed:", e);
    return null;
  }
}
