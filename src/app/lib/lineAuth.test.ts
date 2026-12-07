import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedChannelIds, bearerToken, verifyLineAccessToken } from "./lineAuth";

const CH = "2008314416";

/* fetch ปลอม: ตอบตาม URL ที่ LINE ใช้ */
const fakeFetch =
  (verify: { status: number; body?: any }, profile: { status: number; body?: any } = { status: 200, body: {} }) =>
  async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("https://api.line.me/oauth2/v2.1/verify?access_token=")) {
      return new Response(JSON.stringify(verify.body ?? {}), { status: verify.status });
    }
    if (u === "https://api.line.me/v2/profile") {
      assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer tok");
      return new Response(JSON.stringify(profile.body ?? {}), { status: profile.status });
    }
    throw new Error("unexpected url " + u);
  };

test("bearerToken: อ่าน token จาก Authorization header", () => {
  assert.equal(bearerToken("Bearer abc.def"), "abc.def");
  assert.equal(bearerToken("bearer   xyz"), "xyz");
  assert.equal(bearerToken("Basic abc"), null);
  assert.equal(bearerToken(null), null);
  assert.equal(bearerToken("Bearer "), null);
});

test("allowedChannelIds: เลขช่องจากหน้า LIFF ID + LINE_LOGIN_CHANNEL_ID ไม่ซ้ำ", () => {
  assert.deepEqual(
    allowedChannelIds({
      NEXT_PUBLIC_LIFF_ID_HOME: `${CH}-AbCd`,
      NEXT_PUBLIC_LIFF_ID_HISTORY_ORDERS: `${CH}-EfGh`,
      NEXT_PUBLIC_LIFF_ID_REPORT: undefined,
      LINE_LOGIN_CHANNEL_ID: " 111 , ",
    }),
    [CH, "111"],
  );
  assert.deepEqual(allowedChannelIds({}), []);
});

test("verifyLineAccessToken: token ของช่องเรา → LINE userId", async () => {
  const f = fakeFetch(
    { status: 200, body: { client_id: CH, expires_in: 3600 } },
    { status: 200, body: { userId: "U123", displayName: "เปา", pictureUrl: "https://p/x.jpg" } },
  );
  assert.deepEqual(await verifyLineAccessToken("tok", [CH], f as typeof fetch), {
    lineUserId: "U123",
    name: "เปา",
    picture: "https://p/x.jpg",
  });
});

test("verifyLineAccessToken: token ของช่องอื่น / หมดอายุ / LINE ปฏิเสธ → null", async () => {
  const other = fakeFetch({ status: 200, body: { client_id: "999", expires_in: 3600 } });
  assert.equal(await verifyLineAccessToken("tok", [CH], other as typeof fetch), null);
  const expired = fakeFetch({ status: 200, body: { client_id: CH, expires_in: 0 } });
  assert.equal(await verifyLineAccessToken("tok", [CH], expired as typeof fetch), null);
  const rejected = fakeFetch({ status: 400, body: { error: "invalid_request" } });
  assert.equal(await verifyLineAccessToken("tok", [CH], rejected as typeof fetch), null);
  const noProfile = fakeFetch({ status: 200, body: { client_id: CH, expires_in: 10 } }, { status: 401 });
  assert.equal(await verifyLineAccessToken("tok", [CH], noProfile as typeof fetch), null);
});

test("verifyLineAccessToken: ไม่มี token / ไม่ได้ตั้งช่อง / เน็ตล่ม → null (ไม่ throw)", async () => {
  const boom = (async () => {
    throw new Error("network");
  }) as unknown as typeof fetch;
  assert.equal(await verifyLineAccessToken(null, [CH], boom), null);
  assert.equal(await verifyLineAccessToken("tok", [], boom), null);
  assert.equal(await verifyLineAccessToken("tok", [CH], boom), null);
});
