import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getStudentDashboard } from "@/app/api/student/dashboard/route";
import { GET as getNotFoundRoute } from "@/app/api/[...not-found]/route";
import { createSession } from "@/lib/auth/sessionStore";
import { clearQueueAlerts, enqueueDeferredOperation } from "@/lib/offline/deferredQueue";
import { installMockIndexedDb, resetMockIndexedDb } from "@/lib/offline/__tests__/mockIndexedDb";
import {
  ALL_MODULES,
  ALL_ROLES,
  APPROVED_PERMISSION_MATRIX,
  TEST_ROLE_ACCOUNTS,
  getMatrixCell,
} from "../permissionMatrix";
import {
  collectSecurityDeviations,
  evaluateFullMatrix,
  inspectFrontendAndMiddleware,
  inspectRlsSql,
  isActionAllowedByMatrix,
} from "../permissionVerifier";

vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: vi.fn() }));

import { getAdminClient } from "@/lib/supabase/admin";

const mockedGetAdminClient = vi.mocked(getAdminClient);

type Row = Record<string, unknown>;

interface MockBuilder {
  select: () => MockBuilder;
  eq: (column: string, value: unknown) => MockBuilder;
  in: (column: string, values: unknown[]) => MockBuilder;
  maybeSingle: () => Promise<{ data: Row | null; error: null }>;
  then: (resolve: (value: { data: Row[]; error: null }) => void) => void;
}

function makeIsolationMockClient(db: Record<string, Row[]>): SupabaseClient {
  const client = {
    from(table: string) {
      let rows: Row[] = db[table] ?? [];
      const builder: MockBuilder = {
        select() {
          return builder;
        },
        eq(column, value) {
          rows = rows.filter((r) => r[column] === value);
          return builder;
        },
        in(column, values) {
          rows = rows.filter((r) => values.includes(r[column]));
          return builder;
        },
        async maybeSingle() {
          return { data: rows[0] ?? null, error: null };
        },
        then(resolve) {
          resolve({ data: rows, error: null });
        },
      };
      return builder;
    },
  };
  return client as unknown as SupabaseClient;
}

const STUDENT_IT_USER = TEST_ROLE_ACCOUNTS.student.userId;
const STUDENT_CS_USER = "10000000-0000-4000-8000-000000000099";

function buildIsolationDb(): Record<string, Row[]> {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return {
    users: [
      {
        id: STUDENT_IT_USER,
        full_name: "طالب اختبار تقنية المعلومات",
        email: TEST_ROLE_ACCOUNTS.student.email,
        status: "active",
      },
    ],
    user_roles: [{ user_id: STUDENT_IT_USER, role_id: "role-student" }],
    roles: [{ id: "role-student", name: "student" }],
    user_departments: [{ user_id: STUDENT_IT_USER, department_id: "dept-it" }],
    academic_departments: [{ id: "dept-it", name: "تقنية المعلومات" }],
    students: [
      {
        id: "stu-it-1",
        user_id: STUDENT_IT_USER,
        department_id: "dept-it",
        student_number: "2026101",
        level: "الرابع",
      },
      {
        id: "stu-cs-2",
        user_id: STUDENT_CS_USER,
        department_id: "dept-cs",
        student_number: "2026202",
        level: "الثاني",
      },
    ],
    student_enrollments: [
      { id: "enr-it-1", student_id: "stu-it-1", section_id: "sec-it-1" },
      { id: "enr-cs-2", student_id: "stu-cs-2", section_id: "sec-cs-2" },
    ],
    course_sections: [
      { id: "sec-it-1", course_id: "course-it-1", department_id: "dept-it" },
      { id: "sec-cs-2", course_id: "course-cs-2", department_id: "dept-cs" },
    ],
    courses: [
      { id: "course-it-1", name: "أمن المعلومات", department_id: "dept-it" },
      { id: "course-cs-2", name: "الذكاء الاصطناعي", department_id: "dept-cs" },
    ],
    lectures: [
      {
        id: "lec-it-1",
        section_id: "sec-it-1",
        room_id: "room-it-1",
        lecture_date: today,
        start_time: "09:00",
        end_time: "10:30",
        status: "قادمة",
      },
      {
        id: "lec-cs-2",
        section_id: "sec-cs-2",
        room_id: "room-cs-2",
        lecture_date: today,
        start_time: "11:00",
        end_time: "12:30",
        status: "قادمة",
      },
    ],
    rooms: [
      { id: "room-it-1", name: "معمل الشبكات 1", department_id: "dept-it" },
      { id: "room-cs-2", name: "قاعة B-105", department_id: "dept-cs" },
    ],
    attendance_records: [
      { id: "att-it-1", student_id: "stu-it-1", status: "present" },
      { id: "att-cs-2", student_id: "stu-cs-2", status: "absent" },
    ],
    absence_excuses: [
      { id: "exc-it-1", student_id: "stu-it-1", status: "pending" },
      { id: "exc-cs-2", student_id: "stu-cs-2", status: "pending" },
    ],
  };
}

describe("اختبار الصلاحيات والعزل ونطاق البيانات — UniAxis Permission & Isolation Audit", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "permissions-audit-test-secret-2026";
    mockedGetAdminClient.mockReturnValue(makeIsolationMockClient(buildIsolationDb()));
    installMockIndexedDb();
    resetMockIndexedDb();
    clearQueueAlerts();
  });

  afterEach(() => {
    delete process.env.AUTH_SECRET;
    vi.clearAllMocks();
  });

  it("3.1) يجهز مصفوفة الفحص الكاملة (4 أدوار × 9 وحدات = 36 حالة) وحساب اختبار نشط لكل دور", () => {
    expect(ALL_ROLES).toHaveLength(4);
    expect(ALL_MODULES).toHaveLength(9);
    expect(APPROVED_PERMISSION_MATRIX).toHaveLength(36);

    for (const role of ALL_ROLES) {
      const account = TEST_ROLE_ACCOUNTS[role];
      expect(account.userId).toBeTruthy();
      expect(account.email).toContain("@alnasser.edu.ye");

      for (const mod of ALL_MODULES) {
        const cell = getMatrixCell(role, mod);
        expect(cell.allowedActions.length).toBeGreaterThan(0);
        if (role !== "admin") {
          expect(cell.deniedActions.length).toBeGreaterThan(0);
        }
      }
    }

    expect(isActionAllowedByMatrix("student", "students", "delete")).toBe(false);
    expect(isActionAllowedByMatrix("student", "attendance", "create")).toBe(false);
    expect(isActionAllowedByMatrix("instructor", "attendance", "create")).toBe(true);
    expect(isActionAllowedByMatrix("instructor", "exams", "delete")).toBe(false);
    expect(isActionAllowedByMatrix("academic_secretary", "requests", "approve")).toBe(true);
    expect(isActionAllowedByMatrix("admin", "rooms_labs", "approve")).toBe(true);
  });

  it("3.2) يفحص العمليات المسموحة: الطالب يعرض بياناته، والدكتور يرصد الحضور في طابور العمليات", async () => {
    const { token } = createSession({
      userId: STUDENT_IT_USER,
      sessionId: "sess-stu-it-1",
    });

    const res = await getStudentDashboard(
      new NextRequest("http://localhost:3000/api/student/dashboard", {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.student.studentNumber).toBe("2026101");
    expect(body.stats.lecturesToday).toBe(1);
    expect(body.lecturesToday[0].courseName).toBe("أمن المعلومات");

    const instructorOp = await enqueueDeferredOperation({
      type: "attendance.record",
      actorId: TEST_ROLE_ACCOUNTS.instructor.userId,
      actorRole: "instructor",
      targetLabel: "محاضرة أمن المعلومات (dept-it)",
      payload: {
        lectureId: "lec-it-1",
        sessionDate: "2026-12-14",
        records: [{ studentId: "stu-it-1", status: "present" }],
      },
    });
    expect(instructorOp.operation.actorRole).toBe("instructor");
  });

  it("3.3) يفحص العمليات الممنوعة والوصول المباشر ويرفضها دون كشف بيانات أو تفاصيل حساسة", async () => {
    const unauthDash = await getStudentDashboard(
      new NextRequest("http://localhost:3000/api/student/dashboard", {
        method: "GET",
      }),
    );
    expect(unauthDash.status).toBe(401);
    const unauthBody = await unauthDash.json();
    expect(JSON.stringify(unauthBody)).not.toMatch(/select|postgres|supabase|password_hash|stack/i);

    const forgedDash = await getStudentDashboard(
      new NextRequest("http://localhost:3000/api/student/dashboard", {
        method: "GET",
        headers: { authorization: "Bearer tampered.jwt.token" },
      }),
    );
    expect(forgedDash.status).toBe(401);

    const directAdminApi = await getNotFoundRoute(
      new NextRequest("http://localhost:3000/api/admin/students", {
        method: "DELETE",
      }),
    );
    expect(directAdminApi.status).toBe(404);

    await expect(
      enqueueDeferredOperation({
        type: "attendance.record",
        actorId: TEST_ROLE_ACCOUNTS.student.userId,
        actorRole: "student",
        targetLabel: "محاولة رصد حضور غير مصرح بها",
        payload: {
          lectureId: "lec-it-1",
          sessionDate: "2026-12-14",
          records: [{ studentId: "stu-it-1", status: "present" }],
        },
      }),
    ).rejects.toThrow(/غير مخوّل/);
  });

  it("3.4) يفحص العزل ونطاق البيانات: عزل الأقسام وخصوصية الطالب الكاملة", async () => {
    const { token: itStudentToken } = createSession({
      userId: STUDENT_IT_USER,
      sessionId: "sess-it-isolation",
    });

    const itRes = await getStudentDashboard(
      new NextRequest("http://localhost:3000/api/student/dashboard", {
        method: "GET",
        headers: { authorization: `Bearer ${itStudentToken}` },
      }),
    );
    const itBody = await itRes.json();

    expect(itBody.student.id).toBe("stu-it-1");
    expect(itBody.lecturesToday).toHaveLength(1);
    expect(itBody.lecturesToday[0].courseName).toBe("أمن المعلومات");
    expect(JSON.stringify(itBody)).not.toContain("الذكاء الاصطناعي");
    expect(JSON.stringify(itBody)).not.toContain("2026202");
    expect(itBody.stats.pendingRequests).toBe(1);

    const rls = inspectRlsSql();
    expect(rls.rlsEnabledDynamically).toBe(true);
    expect(rls.hasStudentSelfPolicies).toBe(true);
  });

  it("3.5) يوثّق جدول المطابقة والانحرافات الأمنية دون تعديل المصفوفة المعتمدة", () => {
    expect(evaluateFullMatrix()).toHaveLength(36);
    const deviations = collectSecurityDeviations();
    expect(deviations.map((d) => d.id)).toEqual(
      expect.arrayContaining(["DEV-01", "DEV-02", "DEV-03"]),
    );
    expect(inspectFrontendAndMiddleware().studentPageHasSessionGuard).toBe(true);
  });
});
