import { test } from "node:test";
import assert from "node:assert/strict";
import { isAdminToken, requireAdmin } from "./adminAuth";

test("isAdminToken: ตรงกับ ADMIN_API_TOKEN เท่านั้น", () => {
  assert.equal(isAdminToken("s3cret", "s3cret"), true);
  assert.equal(isAdminToken("s3creT", "s3cret"), false);
  assert.equal(isAdminToken("s3cret-longer", "s3cret"), false);
  assert.equal(isAdminToken(null, "s3cret"), false);
  assert.equal(isAdminToken("", "s3cret"), false);
});

test("isAdminToken: ไม่ได้ตั้ง ADMIN_API_TOKEN → ปฏิเสธทุกคำขอ (กัน token ว่างผ่าน)", () => {
  assert.equal(isAdminToken("", ""), false);
  assert.equal(isAdminToken("anything", undefined), false);
});

test("requireAdmin: ไม่มี / ผิด header → 401, ถูก → null", async () => {
  const prev = process.env.ADMIN_API_TOKEN;
  process.env.ADMIN_API_TOKEN = "s3cret";
  try {
    const none = requireAdmin(new Request("http://x/api/admin/members"));
    assert.equal(none?.status, 401);
    const wrong = requireAdmin(new Request("http://x", { headers: { "x-admin-token": "nope" } }));
    assert.equal(wrong?.status, 401);
    assert.equal(requireAdmin(new Request("http://x", { headers: { "x-admin-token": "s3cret" } })), null);
  } finally {
    process.env.ADMIN_API_TOKEN = prev;
  }
});
