// اختبارات خدمة تقديم الطلبات — سيناريوهات 3.4 في نص المهمة.
// التشغيل: node --test requestService.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequestService, REQUEST_TYPES } from "./requestService.mjs";

const pdf = {
  name: "doc.pdf",
  mimeType: "application/pdf",
  sizeBytes: 1024,
  storageKey: "req/doc.pdf",
};
const validFields = {
  certificate: { purpose: "إفادة قيد" },
  re_enrollment: { reason: "انقطاع", academicYear: "2026/2027" },
  deferral: { reason: "ظرف صحي", semester: "الفصل الأول" },
};

test("3.4 تقديم طلب مكتمل لكل نوع معتمد يظهر برقم متابعة وحالة قيد الدراسة", async () => {
  const service = createRequestService();
  const numbers = new Set();
  for (const typeCode of Object.keys(REQUEST_TYPES)) {
    const request = await service.submitRequest({
      requesterId: "student-1",
      typeCode,
      fields: validFields[typeCode],
      attachments: [pdf],
    });
    assert.match(request.trackingNumber, /^UA-\d{4}-[0-9A-F]{8}$/);
    assert.equal(request.status, "under_review");
    assert.equal(request.statusLabel, "قيد الدراسة");
    assert.equal(request.attachments.length, 1);
    assert.equal(request.history[0].event, "submitted");
    numbers.add(request.trackingNumber);
  }
  assert.equal(numbers.size, 3, "أرقام المتابعة فريدة");
});

test("3.4 رفض طلب ناقص الحقول أو بمرفق غير مسموح أو نوع غير معتمد", async () => {
  const service = createRequestService();
  await assert.rejects(
    service.submitRequest({ requesterId: "s1", typeCode: "certificate", fields: {} }),
    (e) => e.code === "MISSING_FIELD",
  );
  await assert.rejects(
    service.submitRequest({
      requesterId: "s1",
      typeCode: "deferral",
      fields: validFields.deferral,
      attachments: [
        {
          name: "x.exe",
          mimeType: "application/x-msdownload",
          sizeBytes: 10,
          storageKey: "req/x.exe",
        },
      ],
    }),
    (e) => e.code === "ATTACHMENT_TYPE_NOT_ALLOWED",
  );
  await assert.rejects(
    service.submitRequest({
      requesterId: "s1",
      typeCode: "deferral",
      fields: validFields.deferral,
      attachments: [{ ...pdf, sizeBytes: 6 * 1024 * 1024 }],
    }),
    (e) => e.code === "ATTACHMENT_TOO_LARGE",
  );
  await assert.rejects(
    service.submitRequest({
      requesterId: "s1",
      typeCode: "deferral",
      fields: validFields.deferral,
      attachments: [],
    }),
    (e) => e.code === "ATTACHMENT_REQUIRED",
  );
  await assert.rejects(
    service.submitRequest({ requesterId: "s1", typeCode: "excuse", fields: {} }),
    (e) => e.code === "UNKNOWN_REQUEST_TYPE",
  );
});

test("3.4 عزل الطلبات: مستخدم لا يرى طلبات غيره، وجهة المعالجة المخولة تراها", async () => {
  const service = createRequestService();
  const mine = await service.submitRequest({
    requesterId: "student-1",
    typeCode: "certificate",
    fields: validFields.certificate,
  });
  assert.equal((await service.listMyRequests("student-2")).length, 0);
  await assert.rejects(
    service.getRequest({ requesterId: "student-2", requestId: mine.id }),
    (e) => e.code === "REQUEST_NOT_FOUND",
  );
  const byProcessor = await service.getRequest({
    requesterId: "dept-head",
    requestId: mine.id,
    isAuthorizedProcessor: true,
  });
  assert.equal(byProcessor.id, mine.id);
});

test("3.4 سحب طلب قيد الدراسة مسجل بسببه، ومنع سحب طلب تم البت فيه", async () => {
  const service = createRequestService();
  const request = await service.submitRequest({
    requesterId: "student-1",
    typeCode: "certificate",
    fields: validFields.certificate,
  });
  const withdrawn = await service.withdrawRequest({
    requesterId: "student-1",
    requestId: request.id,
    reason: "لم أعد بحاجة إليه",
  });
  assert.equal(withdrawn.status, "withdrawn");
  assert.equal(withdrawn.history.at(-1).event, "withdrawn");
  assert.equal(withdrawn.history.at(-1).reason, "لم أعد بحاجة إليه");
  await assert.rejects(
    service.withdrawRequest({ requesterId: "student-1", requestId: request.id }),
    (e) => e.code === "REQUEST_ALREADY_DECIDED",
  );
});
