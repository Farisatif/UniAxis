import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { createReportService, type ReportRepository } from "@/lib/reports/reportService";
import { scopeFromActor } from "./departmentIsolation";
import { createReportsCatalogHandler, createReportsGenerateHandler } from "./reports";

/**
 * اختبارات مسارات التقارير — مهمة «التقارير» (1 يناير 2027):
 * منحة reports:view للعرض وreports:export للتصدير، نطاق قسم
 * المشرف/الرئيس، مقررات الدكتور المسندة فقط، وبيانات الطالب
 * لنفسه فقط — فوق خدمة التقارير المعتمدة نفسها (PR #89).
 */
const repo: ReportRepository = {
  async listSections(courseId, departmentId) {
    return [
      { id: "s1", courseId: "c1", departmentId: "d1" },
      { id: "s2", courseId: "c2", departmentId: "d2" },
    ]
      .filter((s) => !courseId || s.courseId === courseId)
      .filter((s) => !departmentId || s.departmentId === departmentId);
  },
  async listEnrollments() {
    return [{ studentId: "st1", sectionId: "s1", status: "enrolled" }];
  },
  async listAttendance(sectionIds) {
    return [
      { studentId: "st1", sectionId: "s1", status: "present", approved: true },
      { studentId: "st1", sectionId: "s1", status: "absent", approved: true },
    ].filter((r) => sectionIds.includes(r.sectionId));
  },
  async listExams(departmentId) {
    return [
      {
        id: "e1",
        courseId: "c1",
        departmentId: "d1",
        startsAt: "2027-01-10T08:00:00.000Z",
        status: "scheduled",
      },
    ].filter((e) => !departmentId || e.departmentId === departmentId);
  },
};

const deps = (overrides: Record<string, unknown> = {}) => ({
  authorize: async () => scopeFromActor("user-1", ["supervisor"], ["d1"]),
  grants: async () => new Set(["reports:view", "reports:export"]),
  service: () => createReportService(repo),
  listDepartments: async () => [
    { id: "d1", label: "تقنية المعلومات" },
    { id: "d2", label: "الطب" },
  ],
  listCourses: async () => [
    { id: "c1", label: "قواعد البيانات", departmentId: "d1" },
    { id: "c2", label: "تشريح", departmentId: "d2" },
  ],
  listStudents: async () => [{ id: "st1", label: "أحمد — 1001", departmentIds: ["d1"] }],
  studentInfo: async (id: string) =>
    id === "st1" ? { userId: "student-user", departmentIds: ["d1"], label: "أحمد — 1001" } : null,
  ownedCourseIds: async () => ["c1"],
  ...overrides,
});

const req = (path: string) => new NextRequest(`http://localhost${path}`, { method: "GET" });
const ctx = { params: Promise.resolve({}) };

describe("GET /api/reports/catalog", () => {
  it("مشرف قسم: تقاريره الخمسة وأقسام ومقررات وطلاب نطاقه فقط", async () => {
    const res = await createReportsCatalogHandler(deps())(req("/api/reports/catalog"), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.reports).toHaveLength(5);
    expect(body.data.departments.map((d: { id: string }) => d.id)).toEqual(["d1"]);
    expect(body.data.courses.map((c: { id: string }) => c.id)).toEqual(["c1"]);
    expect(body.data.canExport).toBe(true);
  });

  it("بلا منحة reports:view يعيد 403", async () => {
    const handler = createReportsCatalogHandler(deps({ grants: async () => new Set<string>() }));
    const res = await handler(req("/api/reports/catalog"), ctx);
    expect(res.status).toBe(403);
  });

  it("دكتور: حضور مقرراته المسندة فقط وبلا تصدير", async () => {
    const handler = createReportsCatalogHandler(
      deps({
        authorize: async () => scopeFromActor("doctor-1", ["doctor"], ["d1"]),
        grants: async () => new Set(["reports:view"]),
      }),
    );
    const res = await handler(req("/api/reports/catalog"), ctx);
    const body = await res.json();
    expect(body.data.reports.map((r: { type: string }) => r.type)).toEqual(["course-attendance"]);
    expect(body.data.courses.map((c: { id: string }) => c.id)).toEqual(["c1"]);
    expect(body.data.canExport).toBe(false);
  });
});

describe("GET /api/reports/generate", () => {
  it("إحصاءات قسم داخل النطاق تولّد من الخدمة", async () => {
    const handler = createReportsGenerateHandler(deps());
    const res = await handler(
      req("/api/reports/generate?type=department-stats&departmentId=d1"),
      ctx,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.title).toBe("إحصاءات قسم");
    expect(body.data.summary).toContainEqual({ label: "الشعب", value: "1" });
  });

  it("قسم آخر مرفوض 403 ومقرر قسم آخر مرفوض 403", async () => {
    const handler = createReportsGenerateHandler(deps());
    expect(
      (await handler(req("/api/reports/generate?type=department-stats&departmentId=d2"), ctx))
        .status,
    ).toBe(403);
    expect(
      (await handler(req("/api/reports/generate?type=course-attendance&courseId=c2"), ctx)).status,
    ).toBe(403);
  });

  it("دكتور لا يولّد تقرير قسم، وطالب يولّد غيابه لنفسه فقط", async () => {
    const doctor = createReportsGenerateHandler(
      deps({
        authorize: async () => scopeFromActor("doctor-1", ["doctor"], ["d1"]),
        grants: async () => new Set(["reports:view"]),
      }),
    );
    expect(
      (await doctor(req("/api/reports/generate?type=department-stats&departmentId=d1"), ctx))
        .status,
    ).toBe(403);

    const student = createReportsGenerateHandler(
      deps({
        authorize: async () => scopeFromActor("student-user", ["student"], ["d1"]),
        grants: async () => new Set(["reports:view"]),
      }),
    );
    const own = await student(req("/api/reports/generate?type=student-absence&studentId=st1"), ctx);
    expect(own.status).toBe(200);
    const other = createReportsGenerateHandler(
      deps({
        authorize: async () => scopeFromActor("someone-else", ["student"], ["d1"]),
        grants: async () => new Set(["reports:view"]),
      }),
    );
    expect(
      (await other(req("/api/reports/generate?type=student-absence&studentId=st1"), ctx)).status,
    ).toBe(403);
  });

  it("تصدير CSV بمنحة export واسم ملف واضح، وبلا منحة 403", async () => {
    const handler = createReportsGenerateHandler(deps());
    const res = await handler(
      req("/api/reports/generate?type=course-attendance&courseId=c1&format=csv"),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("uniaxis-course-attendance-");
    expect(await res.text()).toContain("حضور مقرر");

    const noExport = createReportsGenerateHandler(
      deps({ grants: async () => new Set(["reports:view"]) }),
    );
    expect(
      (
        await noExport(
          req("/api/reports/generate?type=course-attendance&courseId=c1&format=xlsx"),
          ctx,
        )
      ).status,
    ).toBe(403);
  });

  it("نوع مجهول أو معامل ناقص 422", async () => {
    const handler = createReportsGenerateHandler(deps());
    expect((await handler(req("/api/reports/generate?type=nope"), ctx)).status).toBe(422);
    expect((await handler(req("/api/reports/generate?type=course-attendance"), ctx)).status).toBe(
      422,
    );
  });
});
