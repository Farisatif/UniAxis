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
 * اختبارات GET /api/secretary/dashboard: جلسة حقيقية من خدمة الجلسات
 * بمخزن ذاكرة (قرار المدير 19 ديسمبر 2026)، وعميل admin مُمثَّل في
 * الذاكرة — بوابة الدور والمؤشرات بلا قاعدة حقيقية.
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
  return new NextRequest("http://localhost:3000/api/secretary/dashboard", {
    method: "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

/** سياق مسار فارغ — المعالج المغلَّف بـ withErrorHandler يتطلب سياقًا ولا يستخدمه. */
const EMPTY_CONTEXT: { params: Promise<Record<string, string | string[]>> } = {
  params: Promise.resolve({}),
};

function seedDb(roleName: string): Record<string, Row[]> {
  const today = todayInAden();
  return {
    user_roles: [{ user_id: "user-1", role_id: "role-1" }],
    roles: [{ id: "role-1", name: roleName }],
    absence_excuses: [{ id: "exc-1", status: "pending", created_at: `${today}T05:00:00Z` }],
    attendance_appeals: [],
    lectures: [
      {
        id: "lec-1",
        section_id: "sec-1",
        room_id: "room-1",
        lecture_date: today,
        start_time: "10:00",
        end_time: "11:30",
      },
    ],
    attendance_sessions: [{ id: "sess-1", lecture_id: "lec-1" }],
    course_sections: [{ id: "sec-1", course_id: "course-1", term_id: "term-1" }],
    courses: [{ id: "course-1", name: "هندسة البرمجيات" }],
    rooms: [{ id: "room-1", name: "قاعة A-203" }],
    academic_terms: [{ id: "term-1", status: "current" }],
    students: [{ id: "student-1" }, { id: "student-2" }],
    instructors: [{ id: "instructor-1" }],
  };
}

beforeEach(() => {
  process.env.AUTH_SECRET = "secretary-dashboard-test-secret";
  mockedGetAdminClient.mockReturnValue(makeMockClient(seedDb("supervisor")));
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

describe("GET /api/secretary/dashboard", () => {
  it("يرفض بلا رمز وبرمز مزوّر", async () => {
    expect((await GET(buildRequest(), EMPTY_CONTEXT)).status).toBe(401);
    expect((await GET(buildRequest("forged.token.value"), EMPTY_CONTEXT)).status).toBe(401);
  });

  it("يرفض دورًا لا يحق له (طالب) بـ403", async () => {
    mockedGetAdminClient.mockReturnValue(makeMockClient(seedDb("student")));
    const { token } = await sessionTest.service.createSession({ userId: "user-1" });
    const response = await GET(buildRequest(token), EMPTY_CONTEXT);
    expect(response.status).toBe(403);
  });

  it("المشرف يحصل على مؤشرات حقيقية من الصفوف", async () => {
    const { token } = await sessionTest.service.createSession({ userId: "user-1" });
    const response = await GET(buildRequest(token), EMPTY_CONTEXT);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.roles).toEqual(["supervisor"]);
    expect(body.requests.incomingToday).toBe(1);
    expect(body.requests.pending).toBe(1);
    expect(body.lectures.today).toBe(1);
    expect(body.lectures.attendanceRecorded).toBe(1);
    expect(body.alerts.total).toBe(0);
    expect(body.counts.students).toBe(2);
    expect(body.counts.instructors).toBe(1);
    expect(body.counts.activeSections).toBe(1);
  });
});
