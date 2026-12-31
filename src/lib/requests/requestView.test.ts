import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  filterRequests,
  requestCounters,
  validateDecision,
  validateRequestFields,
  type RequestRow,
} from "./requestView";

const pdf = { name: "عذر.pdf", mimeType: "application/pdf", sizeBytes: 1000 };

describe("واجهة الطلبات — حقول كل نوع", () => {
  it("إعذار الغياب يتطلب تاريخًا ومقررًا وسببًا ومرفقًا", () => {
    expect(validateRequestFields("absence_excuse", {}, [], true).error).toContain("تاريخ الغياب");
    expect(
      validateRequestFields(
        "absence_excuse",
        { absence_date: "2027-01-02", course: "برمجة", reason: "مرض" },
        [],
        true,
      ).error,
    ).toContain("مرفقًا");
    expect(
      validateRequestFields(
        "absence_excuse",
        { absence_date: "2027-01-02", course: "برمجة", reason: "مرض", purpose: "زائد" },
        [pdf],
        true,
      ),
    ).toEqual({
      error: null,
      cleanFields: { absence_date: "2027-01-02", course: "برمجة", reason: "مرض" },
    });
  });

  it("التأجيل والمراجعة والشهادة بحقولها الدقيقة، والمسودة بلا إلزام", () => {
    expect(validateRequestFields("deferral", { semester: "الأول" }, [pdf], true).error).toContain(
      "سبب التأجيل",
    );
    expect(
      validateRequestFields("review", { course: "رياضيات", exam: "نهائي", reason: "جمع" }, [], true)
        .error,
    ).toBeNull();
    expect(validateRequestFields("certificate", {}, [], true).error).toContain("الغرض");
    expect(validateRequestFields("certificate", {}, [], false).error).toBeNull();
    expect(validateRequestFields("unknown", {}, [], true).error).toContain("غير معتمد");
  });

  it("المرفقات: نوع وحجم وعدد", () => {
    const bad = { name: "x.exe", mimeType: "application/x-msdownload", sizeBytes: 10 };
    expect(validateRequestFields("certificate", { purpose: "عمل" }, [bad], true).error).toContain(
      "غير مسموح",
    );
  });
});

describe("القرارات والخط الزمني والعدّادات", () => {
  it("الرفض بلا تعليل مستحيل، والإعادة بلا توضيح مستحيلة", () => {
    expect(validateDecision("reject", "")).toContain("تعليلًا إلزاميًا");
    expect(validateDecision("reject", "  ")).toContain("تعليلًا إلزاميًا");
    expect(validateDecision("reject", "مرفق غير مقروء")).toBeNull();
    expect(validateDecision("return", null)).toContain("استكماله");
    expect(validateDecision("approve", null)).toBeNull();
    expect(validateDecision("escalate", null)).toBeNull();
  });

  const row = (patch: Partial<RequestRow>): RequestRow => ({
    id: "1",
    tracking_number: "UA-2027-ABCD1234",
    requester_id: "u1",
    department_id: "d1",
    type_code: "absence_excuse",
    fields: { reason: "مرض" },
    attachments: [],
    status: "under_review",
    current_level: 1,
    decision_reason: null,
    submitted_at: "2027-01-01T00:00:00Z",
    created_at: "2027-01-01T00:00:00Z",
    updated_at: "2027-01-01T00:00:00Z",
    ...patch,
  });

  it("عدّادات وبحث وفلاتر صندوق المعالجة", () => {
    const rows = [
      row({}),
      row({ id: "2", status: "rejected", type_code: "review", tracking_number: "UA-2027-XYZ" }),
      row({ id: "3", status: "draft" }),
    ];
    const counters = requestCounters(rows);
    expect(counters).toMatchObject({ total: 3, pending: 1, rejected: 1, drafts: 1 });
    const names = new Map([["u1", "طالب تجريبي"]]);
    expect(filterRequests(rows, { q: "تجريبي" }, names)).toHaveLength(3);
    expect(filterRequests(rows, { status: "rejected" }, names)).toHaveLength(1);
    expect(filterRequests(rows, { type: "review" }, names)).toHaveLength(1);
  });

  it("خط زمني بقرارات وتواريخ وفاعلين مرتبًا", () => {
    const timeline = buildTimeline(
      [
        {
          id: "e2",
          request_id: "1",
          event: "rejected",
          status: "rejected",
          actor_id: "head1",
          note: "مرفق غير مقروء",
          created_at: "2027-01-02T00:00:00Z",
        },
        {
          id: "e1",
          request_id: "1",
          event: "submitted",
          status: "under_review",
          actor_id: "u1",
          note: null,
          created_at: "2027-01-01T00:00:00Z",
        },
      ],
      new Map([
        ["u1", "طالب تجريبي"],
        ["head1", "رئيس القسم"],
      ]),
    );
    expect(timeline.map((t) => t.label)).toEqual(["قُدّم الطلب", "رُفض الطلب"]);
    expect(timeline[1].actorName).toBe("رئيس القسم");
    expect(timeline[1].note).toBe("مرفق غير مقروء");
  });
});
