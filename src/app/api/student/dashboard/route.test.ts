import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import {
  createMemorySessionStore,
  createSessionService,
  type SessionService,
} from "@/lib/auth/sessionService";

/**
 * اختبارات GET /api/student/dashboard: جلسة حقيقية من خدمة الجلسات
 * بمخزن ذاكرة (قرار المدير 19 ديسمبر 2026)، وعميل admin مُمثَّل في
 * الذاكرة — لا قاعدة بيانات حقيقية.
 */
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: vi.fn() }));

const sessionTest = vi.hoisted(() => ({
  service: null as unknown as SessionService,
}));
vi.mock("@/lib/auth/supabaseSessionStore", () => ({
  getSessionService: () => sessionTest.service,
}));

import { getAdminClient } from "@/lib/supabase/admin";

const mockedGetAdminClient = vi.mocked(getAdminClient);

type Row = Record<string, unknown>;

interface MockQueryBuilder {
  select: (columns?: string) => MockQueryBuilder;
  eq: (column: string, value: unknown) => MockQueryBuilder;
  in: (column: string, values: unknown[]) => MockQueryBuilder;
  maybeSingle: () => Promise<{ data: Row | null; error: null }>;
  then: (resolve: (value: { data: Row[]; error: null }) => void) => void;
}

function makeMockClient(db: Record<string, Row[]>): SupabaseClient {
  const client = {
    from(table: string) {
      let selected: Row[] = db[table] ?? [];
      const builder: MockQueryBuilder = {
        select() {
          return builder;
        },
        eq(column, value) {
          selected = selected.filter((row) => row[column] === value);
          return builder;
        },
        in(column, values) {
          selected = selected.filter((row) => values.includes(row[column]));
          return builder;
        },
        async maybeSingle() {
          return { data: selected[0] ?? null, error: null };
        },
        then(resolve) {
          resolve({ data: selected, error: null });
        },
      };
      return builder;
    },
  };
  return client as unknown as SupabaseClient;
}

function todayInAden(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function buildRequest(token?: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/student/dashboard", {
    method: "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

/** سياق مسار فارغ — المعالج المغلَّف بـ withErrorHandler يتطلب سياقًا ولا يستخدمه. */
const EMPTY_CONTEXT: { params: Promise<Record<string, string | string[]>> } = {
  params: Promise.resolve({}),
};

const USER_ID = "user-1";
const STUDENT_ID = "student-1";

function seedDb(): Record<string, Row[]> {
  const today = todayInAden();
  return {
    students: [{ id: STUDENT_ID, user_id: USER_ID, student_number: "2026001", level: "الثالث" }],
    student_enrollments: [
      { id: "enr-1", student_id: STUDENT_ID, section_id: "sec-1" },
      { id: "enr-2", student_id: STUDENT_ID, section_id: "sec-2" },
    ],
    course_sections: [
      { id: "sec-1", course_id: "course-1" },
      { id: "sec-2", course_id: "course-2" },
    ],
    courses: [
      { id: "course-1", name: "هندسة البرمجيات" },
      { id: "course-2", name: "قواعد البيانات" },
    ],
    lectures: [
      {
        id: "lec-1",
        section_id: "sec-1",
        room_id: "room-1",
        lecture_date: today,
        start_time: "10:00",
        end_time: "11:30",
        status: "قادمة",
      },
      {
        id: "lec-2",
        section_id: "sec-2",
        room_id: "room-2",
        lecture_date: "2000-01-01",
        start_time: "12:00",
        end_time: "13:30",
        status: "قادمة",
      },
    ],
    rooms: [
      { id: "room-1", name: "قاعة A-203" },
      { id: "room-2", name: "معمل الحاسب 2" },
    ],
    attendance_records: [
      { id: "att-1", student_id: STUDENT_ID, status: "present" },
      { id: "att-2", student_id: STUDENT_ID, status: "حاضر" },
      { id: "att-3", student_id: STUDENT_ID, status: "absent" },
      { id: "att-4", student_id: STUDENT_ID, status: "late" },
    ],
    absence_excuses: [
      { id: "exc-1", student_id: STUDENT_ID, status: "pending" },
      { id: "exc-2", student_id: STUDENT_ID, status: "approved" },
    ],
  };
}

beforeEach(() => {
  process.env.AUTH_SECRET = "student-dashboard-test-secret";
  mockedGetAdminClient.mockReturnValue(makeMockClient(seedDb()));
  sessionTest.service = createSessionService({
    store: createMemorySessionStore(),
    readSettings: async () => ({ maxMinutes: 60, idleMinutes: 30 }),
    writeAudit: async () => {},
    getAccountStatus: async () => "active",
  });
});

afterEach(() => {
  delete process.env.AUTH_SECRET;
  vi.clearAllMocks();
});

describe("GET /api/student/dashboard", () => {
  it("يرفض بلا رمز", async () => {
    const response = await GET(buildRequest(), EMPTY_CONTEXT);
    expect(response.status).toBe(401);
  });

  it("يرفض رمزًا مزوّرًا", async () => {
    const response = await GET(buildRequest("forged.token.value"), EMPTY_CONTEXT);
    expect(response.status).toBe(401);
  });

  it("يعيد بيانات الطالب الحقيقية: محاضرات اليوم والحضور والطلبات", async () => {
    const { token } = await sessionTest.service.createSession({ userId: USER_ID });
    const response = await GET(buildRequest(token), EMPTY_CONTEXT);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.student.studentNumber).toBe("2026001");
    expect(body.stats.lecturesToday).toBe(1);
    expect(body.lecturesToday[0].courseName).toBe("هندسة البرمجيات");
    expect(body.lecturesToday[0].roomLabel).toBe("قاعة A-203");
    expect(body.lecturesToday[0].timeLabel).toBe("10:00 – 11:30");
    expect(body.stats.attendancePercent).toBe(75);
    expect(body.stats.pendingRequests).toBe(1);
    expect(body.sections.profile).toBe("ok");
  });

  it("مستخدم بلا ملف طالب: أقسام فارغة بصدق، لا أرقام مختلقة", async () => {
    const { token } = await sessionTest.service.createSession({ userId: "user-x" });
    const response = await GET(buildRequest(token), EMPTY_CONTEXT);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.student).toBeNull();
    expect(body.stats.lecturesToday).toBeNull();
    expect(body.stats.attendancePercent).toBeNull();
    expect(body.sections.profile).toBe("empty");
  });
});
