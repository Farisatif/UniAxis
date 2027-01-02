import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { unauthenticated } from "@/lib/errors/app-error";
import { scopeFromActor } from "@/lib/api/departmentIsolation";
import { createExcuseService, type Excuse, type ExcuseRepository } from "./excuseService";
import {
  createExcuseAttachmentHandler,
  createExcuseReviewHandler,
  createExcuseSubmitHandler,
  createExcusesListHandler,
  type ExcuseRouteDeps,
} from "./excuseRoutes";

function makeRepo() {
  const excuses: Excuse[] = [];
  const repo: ExcuseRepository = {
    async listExcuses() {
      return excuses.map((e) => ({ ...e }));
    },
    async insertExcuse(e) {
      excuses.push(e);
    },
    async updateExcuse(id, patch) {
      const e = excuses.find((x) => x.id === id);
      if (e) Object.assign(e, patch);
    },
    async listAbsences() {
      return [
        {
          id: "a1",
          studentId: "st1",
          status: "absent",
          occurredAt: "2026-12-28T08:00:00Z",
          termClosed: false,
        },
      ];
    },
    async updateAbsenceStatus() {},
    async recordAttendanceRevision() {},
    async getStudentDepartmentId() {
      return "d1";
    },
    async uploadAttachment(input) {
      return `${input.studentId}/${input.excuseId}/${input.fileName}`;
    },
    async createAttachmentViewUrl(storagePath) {
      return `https://signed.example/${storagePath}`;
    },
    async logChange() {},
  };
  return repo;
}

const submitBody = {
  studentId: "st1",
  attendanceRecordId: "a1",
  excuseType: "مرضي",
  periodStart: "2026-12-28T00:00:00Z",
  periodEnd: "2026-12-28T23:59:59Z",
  reason: "تقرير طبي",
  attachmentRef: "st1/ex1/medical-report.pdf",
};

const deps = (overrides: Partial<ExcuseRouteDeps> = {}): ExcuseRouteDeps => ({
  authorize: async () => scopeFromActor("st1", ["student"], ["d1"]),
  service: () => createExcuseService(makeRepo(), () => new Date("2027-01-01T08:00:00Z")),
  ...overrides,
});

const req = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`http://localhost${path}`, { method: "GET", ...init });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("excuse routes", () => {
  it("unauthenticated caller is rejected 401 on list and submit", async () => {
    const noAuth = deps({
      authorize: async () => {
        throw unauthenticated();
      },
    });
    const list = await createExcusesListHandler(noAuth)(req("/api/excuses"), ctx(""));
    expect(list.status).toBe(401);
    const submit = await createExcuseSubmitHandler(noAuth)(
      req("/api/excuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(submitBody),
      }),
      ctx(""),
    );
    expect(submit.status).toBe(401);
  });

  it("student submitting for another student is rejected 403", async () => {
    const res = await createExcuseSubmitHandler(deps())(
      req("/api/excuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...submitBody, studentId: "st2" }),
      }),
      ctx(""),
    );
    expect(res.status).toBe(403);
  });

  it("student submits own excuse 201 and supervisor lists it in scope", async () => {
    const repo = makeRepo();
    const shared = deps({
      service: () => createExcuseService(repo, () => new Date("2027-01-01T08:00:00Z")),
    });
    const submit = await createExcuseSubmitHandler(shared)(
      req("/api/excuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(submitBody),
      }),
      ctx(""),
    );
    expect(submit.status).toBe(201);
    const submitted = (await submit.json()).data as Excuse;
    expect(submitted.status).toBe("submitted");

    const supervisor = deps({
      authorize: async () => scopeFromActor("rev1", ["supervisor"], ["d1"]),
      service: shared.service,
    });
    const list = await createExcusesListHandler(supervisor)(req("/api/excuses"), ctx(""));
    expect(list.status).toBe(200);
    expect((await list.json()).data).toHaveLength(1);

    const otherDept = deps({
      authorize: async () => scopeFromActor("rev2", ["supervisor"], ["d2"]),
      service: shared.service,
    });
    const empty = await createExcusesListHandler(otherDept)(req("/api/excuses"), ctx(""));
    expect((await empty.json()).data).toHaveLength(0);

    const review = await createExcuseReviewHandler(supervisor)(
      req(`/api/excuses/${submitted.id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision: "approved", notes: "مستند سليم" }),
      }),
      ctx(submitted.id),
    );
    expect(review.status).toBe(200);
    expect((await review.json()).data.status).toBe("approved");
  });

  it("reviewer from another department is rejected 403 on review and attachment", async () => {
    const repo = makeRepo();
    const shared = deps({
      service: () => createExcuseService(repo, () => new Date("2027-01-01T08:00:00Z")),
    });
    const submit = await createExcuseSubmitHandler(shared)(
      req("/api/excuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(submitBody),
      }),
      ctx(""),
    );
    const submitted = (await submit.json()).data as Excuse;
    const outsider = deps({
      authorize: async () => scopeFromActor("rev2", ["supervisor"], ["d2"]),
      service: shared.service,
    });
    const review = await createExcuseReviewHandler(outsider)(
      req(`/api/excuses/${submitted.id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision: "approved", notes: "x" }),
      }),
      ctx(submitted.id),
    );
    expect(review.status).toBe(403);
    const attachment = await createExcuseAttachmentHandler(outsider)(
      req(`/api/excuses/${submitted.id}/attachment`),
      ctx(submitted.id),
    );
    expect(attachment.status).toBe(403);
  });

  it("reviewer in scope gets a signed attachment URL", async () => {
    const repo = makeRepo();
    const shared = deps({
      service: () => createExcuseService(repo, () => new Date("2027-01-01T08:00:00Z")),
    });
    const submit = await createExcuseSubmitHandler(shared)(
      req("/api/excuses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(submitBody),
      }),
      ctx(""),
    );
    const submitted = (await submit.json()).data as Excuse;
    const supervisor = deps({
      authorize: async () => scopeFromActor("rev1", ["supervisor"], ["d1"]),
      service: shared.service,
    });
    const res = await createExcuseAttachmentHandler(supervisor)(
      req(`/api/excuses/${submitted.id}/attachment`),
      ctx(submitted.id),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.url).toContain("signed.example");
  });
});
