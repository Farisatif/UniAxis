// اختبارات استعادة الحساب — سيناريوهات 3.4 في نص المهمة.
// التشغيل: node --test recoveryService.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createRecoveryService,
  createMemoryRecoveryStores,
  hashPassword,
  verifyPassword,
  RECOVERY_UNIFORM_MESSAGE,
} from "./recoveryService.mjs";

async function setup() {
  const stores = createMemoryRecoveryStores([
    {
      id: "user-1",
      email: "student@uniaxis.edu",
      username: "student1",
      status: "active",
      passwordHash: await hashPassword("OldPass123"),
    },
    {
      id: "user-2",
      email: "off@uniaxis.edu",
      username: "off1",
      status: "disabled",
      passwordHash: null,
    },
  ]);
  const sent = [];
  const audits = [];
  const invalidated = [];
  let clock = new Date("2026-12-19T15:30:00Z");
  const service = createRecoveryService({
    users: stores.users,
    tokens: stores.tokens,
    mailer: {
      async sendRecoveryToken(email, token) {
        sent.push({ email, token });
      },
    },
    invalidateSessions: async (userId) => invalidated.push(userId),
    audit: async (event) => audits.push(event),
    now: () => clock,
  });
  return {
    stores,
    sent,
    audits,
    invalidated,
    service,
    advance: (ms) => {
      clock = new Date(clock.getTime() + ms);
    },
  };
}

test("3.4 استعادة ناجحة: الدخول بالجديدة فقط، الجلسات مبطلة، الرمز غير مخزّن صريحاً", async () => {
  const { stores, sent, audits, invalidated, service } = await setup();
  const reply = await service.requestRecovery("student@uniaxis.edu");
  assert.equal(reply.message, RECOVERY_UNIFORM_MESSAGE);
  assert.equal(sent.length, 1);
  const token = sent[0].token;
  assert.ok(!JSON.stringify(stores.tokens._rows).includes(token), "الرمز الصريح غير مخزّن");
  assert.ok(!JSON.stringify(audits).includes(token), "الرمز لا يظهر في السجلات");

  await service.resetPassword(token, "NewPass456");
  const user = await stores.users.getById("user-1");
  assert.equal(await verifyPassword("NewPass456", user.passwordHash), true);
  assert.equal(await verifyPassword("OldPass123", user.passwordHash), false);
  assert.deepEqual(invalidated, ["user-1"]);
  assert.equal(audits.at(-1).action, "AUTH_PASSWORD_RECOVERED");
});

test("3.4 رمز منتهي/مستخدم سابقاً/غير صحيح/مبطَل بإصدار جديد — كلها مرفوضة", async () => {
  const { sent, service, advance } = await setup();
  await service.requestRecovery("student1");
  const first = sent.at(-1).token;
  await service.requestRecovery("student1"); // يُبطل الأول
  const second = sent.at(-1).token;
  await assert.rejects(
    service.resetPassword(first, "NewPass456"),
    (e) => e.code === "INVALID_RECOVERY_TOKEN",
  );
  await assert.rejects(
    service.resetPassword("wrong-token", "NewPass456"),
    (e) => e.code === "INVALID_RECOVERY_TOKEN",
  );
  advance(31 * 60 * 1000); // بعد صلاحية 30 دقيقة
  await assert.rejects(
    service.resetPassword(second, "NewPass456"),
    (e) => e.code === "INVALID_RECOVERY_TOKEN",
  );

  const fresh = await setup();
  await fresh.service.requestRecovery("student1");
  const token = fresh.sent.at(-1).token;
  await fresh.service.resetPassword(token, "NewPass456");
  await assert.rejects(
    fresh.service.resetPassword(token, "OtherPass789"),
    (e) => e.code === "INVALID_RECOVERY_TOKEN",
  );
});

test("3.4 حساب غير موجود أو معطّل يعيد نفس الرسالة الموحدة ولا يرسل شيئاً", async () => {
  const { sent, service } = await setup();
  const missing = await service.requestRecovery("nobody@uniaxis.edu");
  const disabled = await service.requestRecovery("off@uniaxis.edu");
  const existing = await service.requestRecovery("student@uniaxis.edu");
  assert.equal(missing.message, existing.message);
  assert.equal(disabled.message, existing.message);
  assert.equal(sent.length, 1, "أُرسل فقط للحساب الفعّال الموجود");
});

test("3.4 رفض كلمة مرور ضعيفة، وتقييد الطلبات المتكررة", async () => {
  const { sent, service } = await setup();
  await service.requestRecovery("student1");
  const token = sent.at(-1).token;
  await assert.rejects(service.resetPassword(token, "short"), (e) => e.code === "WEAK_PASSWORD");
  await assert.rejects(
    service.resetPassword(token, "onlyletters"),
    (e) => e.code === "WEAK_PASSWORD",
  );
  // 3 طلبات في الساعة كحد أقصى: الرابع لا يصدر رمزاً جديداً.
  const before = sent.length;
  await service.requestRecovery("student1");
  await service.requestRecovery("student1");
  await service.requestRecovery("student1");
  assert.equal(sent.length, before + 2);
});
