import { describe, expect, it } from "vitest";
import {
  createRegistrationService,
  type RegistrationAuditInput,
  type RegistrationRepository,
  type RegistrationRow,
} from "./registrationService";

/**
 * اختبارات خدمة إدارة التسجيل الأكاديمي (قضية GitHub #32):
 * إنشاء وبحث وتعديل (منه تحديث الحالة) وحذف فوق مستودع ذاكرة —
 * لا قاعدة حقيقية، ومراجع الطالب/الشعبة معروفة للاختبار فقط.
 */

function makeRepo(): RegistrationRepository & {
  rows: Map<string, RegistrationRow>;
  audits: RegistrationAuditInput[];
} {
  const students = new Set(["student-1", "student-2"]);
  const sections = new Set(["section-1", "section-2"]);
  const rows = new Map<string, RegistrationRow>();
  const audits: RegistrationAuditInput[] = [];
  let seq = 0;
  return {
    rows,
    audits,
    async studentExists(id) {
      return students.has(id);
    },
    async sectionExists(id) {
      return sections.has(id);
    },
    async getRegistration(id) {
      return rows.get(id) ?? null;
    },
    async listRegistrations() {
      return [...rows.values()];
    },
    async insertRegistration(row) {
      const id = `registration-${++seq}`;
      rows.set(id, { ...row, id });
      return id;
    },
    async updateRegistration(id, patch) {
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, ...patch });
    },
    async deleteRegistration(id) {
      rows.delete(id);
    },
    async writeAudit(input) {
      audits.push(input);
    },
  };
}

const ACTOR = "supervisor-1";

describe("خدمة التسجيل الأكاديمي — إنشاء", () => {
  it("ينشئ تسجيلًا مسجّلًا بتاريخ مضبوط ويسجل التدقيق", async () => {
    const repo = makeRepo();
    const service = createRegistrationService(repo);
    const created = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    expect(created.status).toBe("enrolled");
    expect(created.enrolledAt).toBeTruthy();
    expect(repo.audits.map((a) => a.action)).toEqual(["registration.created"]);
  });

  it("يرفض مرجع طالب أو شعبة غير موجود وحالة خارج المخطط", async () => {
    const service = createRegistrationService(makeRepo());
    await expect(
      service.createRegistration({ studentId: "ghost", sectionId: "section-1", actorId: ACTOR }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      service.createRegistration({ studentId: "student-1", sectionId: "ghost", actorId: ACTOR }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      service.createRegistration({
        studentId: "student-1",
        sectionId: "section-1",
        status: "open" as never,
        actorId: ACTOR,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("يرفض التسجيل المفعّل المكرر ويسمح بإعادة التسجيل بعد الانسحاب", async () => {
    const service = createRegistrationService(makeRepo());
    const first = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    await expect(
      service.createRegistration({
        studentId: "student-1",
        sectionId: "section-1",
        actorId: ACTOR,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await service.setRegistrationStatus(first.id, "withdrawn", ACTOR);
    const again = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    expect(again.id).not.toBe(first.id);
    expect(again.status).toBe("enrolled");
  });
});

describe("خدمة التسجيل الأكاديمي — بحث وتعديل وحذف", () => {
  it("يبحث ويصفّي بالحالة والطالب مع ترقيم صفحات", async () => {
    const service = createRegistrationService(makeRepo());
    await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      enrolledAt: "2026-12-27T10:00:00.000Z",
      actorId: ACTOR,
    });
    const second = await service.createRegistration({
      studentId: "student-2",
      sectionId: "section-1",
      enrolledAt: "2026-12-27T11:00:00.000Z",
      actorId: ACTOR,
    });
    await service.setRegistrationStatus(second.id, "completed", ACTOR);

    const all = await service.searchRegistrations();
    expect(all.total).toBe(2);
    expect(all.items[0].id).toBe(second.id); // الأحدث أولًا
    const completed = await service.searchRegistrations({ status: "completed" });
    expect(completed.items.map((r) => r.id)).toEqual([second.id]);
    const byStudent = await service.searchRegistrations({ studentId: "student-1" });
    expect(byStudent.total).toBe(1);
    const byLabel = await service.searchRegistrations({ query: "مكتمل" });
    expect(byLabel.total).toBe(1);
    const page = await service.searchRegistrations({ page: 2, pageSize: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(2);
  });

  it("يعدّل الحالة والشعبة ويرفض تكرارًا ينشأ بالتعديل", async () => {
    const repo = makeRepo();
    const service = createRegistrationService(repo);
    const first = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    const moved = await service.updateRegistration(first.id, { sectionId: "section-2" }, ACTOR);
    expect(moved.sectionId).toBe("section-2");
    const cancelled = await service.setRegistrationStatus(first.id, "cancelled", ACTOR);
    expect(cancelled.status).toBe("cancelled");
    expect(repo.audits.map((a) => a.action)).toContain("registration.updated");

    const other = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    await expect(
      service.updateRegistration(first.id, { sectionId: "section-1", status: "enrolled" }, ACTOR),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(other.status).toBe("enrolled");
  });

  it("يحذف التسجيل وغير الموجود 404 في القراءة والتعديل والحذف", async () => {
    const repo = makeRepo();
    const service = createRegistrationService(repo);
    const created = await service.createRegistration({
      studentId: "student-1",
      sectionId: "section-1",
      actorId: ACTOR,
    });
    await service.deleteRegistration(created.id, ACTOR);
    expect(repo.rows.size).toBe(0);
    expect(repo.audits.map((a) => a.action)).toContain("registration.deleted");
    await expect(service.getRegistrationById(created.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      service.updateRegistration("missing", { status: "withdrawn" }, ACTOR),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(service.deleteRegistration("missing", ACTOR)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
