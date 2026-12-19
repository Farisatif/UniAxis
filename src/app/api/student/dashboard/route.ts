import { NextRequest, NextResponse } from "next/server";
import type { SessionFailureCode } from "@/lib/auth/sessionService";
import { getSessionService } from "@/lib/auth/supabaseSessionStore";
import { accountDisabled, sessionExpired, unauthenticated } from "@/lib/errors/app-error";
import { withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";

/**
 * GET /api/student/dashboard — بيانات لوحة الطالب الحقيقية (Wave B).
 *
 * العمود الفقري للتكامل: رمز الدخول الحقيقي ← هوية المستخدم ← استعلامات
 * Supabase الخادمية (service_role يتجاوز RLS؛ RLS يحمي الوصول المباشر
 * بمفتاح anon — انظر supabase/04_rls.sql) ← شاشة لوحة الطالب.
 *
 * كل قسم يُستعلم مستقلًا: فشل قسم (جدول/عمود غير موجود بعد في مخطط ما
 * زال يُبنى) يعيد القسم null مع سبب مسمّى في sections، ولا يُسقط الشاشة
 * كلها ولا يُختلق رقم. الواجهة تعرض «غير متاح بعد» بدل أي قيمة وهمية.
 */

type Row = Record<string, unknown>;

type SectionState = "ok" | "empty" | "unavailable";

interface LectureToday {
  courseName: string | null;
  timeLabel: string | null;
  roomLabel: string | null;
  statusLabel: string | null;
}

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function throwForFailure(code: SessionFailureCode): never {
  if (code === "SESSION_EXPIRED") {
    throw sessionExpired();
  }
  if (code === "ACCOUNT_DISABLED") {
    throw accountDisabled();
  }
  throw unauthenticated();
}

function pickString(row: Row, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
    if (typeof value === "number") {
      return String(value);
    }
  }
  return null;
}

/** تاريخ اليوم بتوقيت عدن (Asia/Aden) بصيغة YYYY-MM-DD لمطابقة المحاضرات. */
function todayInAden(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function lectureDateString(row: Row): string | null {
  const raw = pickString(row, ["lecture_date", "date", "starts_at", "start_at", "scheduled_at"]);
  if (!raw) return null;
  const match = raw.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function lectureTimeLabel(row: Row): string | null {
  const start = pickString(row, ["starts_at", "start_at", "start_time"]);
  const end = pickString(row, ["ends_at", "end_at", "end_time"]);
  const timeOf = (value: string | null): string | null => {
    if (!value) return null;
    const match = value.match(/(\d{2}:\d{2})/);
    return match ? match[1] : null;
  };
  const startTime = timeOf(start);
  const endTime = timeOf(end);
  if (startTime && endTime) return `${startTime} – ${endTime}`;
  return startTime ?? endTime;
}

async function dashboardHandler(request: NextRequest): Promise<NextResponse> {
  const token = extractBearerToken(request);
  if (!token) {
    throw unauthenticated();
  }
  // التحقق من الجلسة في قاعدة البيانات (قرار المدير 19 ديسمبر 2026):
  // المُبطلة UNAUTHENTICATED، والمنتهية SESSION_EXPIRED، والمعطّل
  // ACCOUNT_DISABLED — وكل طلب مصادق يزلق نافذة الخمول.
  const validation = await getSessionService().validateToken(token);
  if (!validation.ok) {
    throwForFailure(validation.code);
  }
  const userId = validation.userId;

  const sections: Record<string, SectionState> = {
    profile: "unavailable",
    lecturesToday: "unavailable",
    attendance: "unavailable",
    pendingRequests: "unavailable",
  };

  let student: Row | null = null;
  let lecturesToday: LectureToday[] | null = null;
  let attendancePercent: number | null = null;
  let pendingRequests: number | null = null;

  let supabase: ReturnType<typeof getAdminClient>;
  try {
    supabase = getAdminClient();
  } catch {
    return NextResponse.json(
      {
        success: true,
        student: null,
        stats: {
          lecturesToday: null,
          attendancePercent: null,
          pendingRequests: null,
        },
        lecturesToday: null,
        sections,
      },
      { status: 200 },
    );
  }

  // ملف الطالب
  try {
    const { data, error } = await supabase
      .from("students")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!error && data) {
      student = data as Row;
      sections.profile = "ok";
    } else if (!error) {
      sections.profile = "empty";
    }
  } catch {
    sections.profile = "unavailable";
  }

  const studentId = student && typeof student.id === "string" ? student.id : null;

  if (studentId) {
    // محاضرات اليوم: تسجيلات ← شُعب ← مقررات + محاضرات اليوم
    try {
      const enrollments = await supabase
        .from("student_enrollments")
        .select("*")
        .eq("student_id", studentId);
      if (enrollments.error) throw enrollments.error;
      const sectionIds = (enrollments.data as Row[])
        .map((row) => row.section_id)
        .filter((value): value is string => typeof value === "string");

      if (sectionIds.length === 0) {
        lecturesToday = [];
        sections.lecturesToday = "empty";
      } else {
        const [sectionsResult, lecturesResult] = await Promise.all([
          supabase.from("course_sections").select("*").in("id", sectionIds),
          supabase.from("lectures").select("*").in("section_id", sectionIds),
        ]);
        if (sectionsResult.error) throw sectionsResult.error;
        if (lecturesResult.error) throw lecturesResult.error;

        const courseIdBySection = new Map<string, string>();
        for (const row of sectionsResult.data as Row[]) {
          if (typeof row.id === "string" && typeof row.course_id === "string") {
            courseIdBySection.set(row.id, row.course_id);
          }
        }
        const courseIds = [...new Set(courseIdBySection.values())];
        const courseNameById = new Map<string, string>();
        if (courseIds.length > 0) {
          const courses = await supabase.from("courses").select("*").in("id", courseIds);
          if (!courses.error) {
            for (const row of courses.data as Row[]) {
              if (typeof row.id === "string") {
                const name = pickString(row, ["name", "title", "code"]);
                if (name) courseNameById.set(row.id, name);
              }
            }
          }
        }

        const roomIds = [
          ...new Set(
            (lecturesResult.data as Row[])
              .map((row) => row.room_id)
              .filter((value): value is string => typeof value === "string"),
          ),
        ];
        const roomLabelById = new Map<string, string>();
        if (roomIds.length > 0) {
          const rooms = await supabase.from("rooms").select("*").in("id", roomIds);
          if (!rooms.error) {
            for (const row of rooms.data as Row[]) {
              if (typeof row.id === "string") {
                const label = pickString(row, ["name", "code", "label"]);
                if (label) roomLabelById.set(row.id, label);
              }
            }
          }
        }

        const today = todayInAden();
        lecturesToday = (lecturesResult.data as Row[])
          .filter((row) => lectureDateString(row) === today)
          .map((row) => {
            const sectionId = typeof row.section_id === "string" ? row.section_id : null;
            const courseId = sectionId ? courseIdBySection.get(sectionId) : undefined;
            const roomId = typeof row.room_id === "string" ? row.room_id : null;
            return {
              courseName: courseId ? (courseNameById.get(courseId) ?? null) : null,
              timeLabel: lectureTimeLabel(row),
              roomLabel: roomId ? (roomLabelById.get(roomId) ?? null) : null,
              statusLabel: pickString(row, ["status"]),
            };
          });
        sections.lecturesToday = lecturesToday.length > 0 ? "ok" : "empty";
      }
    } catch {
      lecturesToday = null;
      sections.lecturesToday = "unavailable";
    }

    // نسبة الحضور هذا الفصل
    try {
      const { data, error } = await supabase
        .from("attendance_records")
        .select("*")
        .eq("student_id", studentId);
      if (error) throw error;
      const rows = data as Row[];
      if (rows.length === 0) {
        sections.attendance = "empty";
      } else {
        const present = rows.filter((row) => {
          const status = pickString(row, ["status", "attendance_status"]);
          return status !== null && /present|حاضر|late|متأخر/i.test(status);
        }).length;
        attendancePercent = Math.round((present / rows.length) * 100);
        sections.attendance = "ok";
      }
    } catch {
      attendancePercent = null;
      sections.attendance = "unavailable";
    }

    // طلبات قيد المراجعة (أعذار غياب غير محسومة)
    try {
      const { data, error } = await supabase
        .from("absence_excuses")
        .select("*")
        .eq("student_id", studentId);
      if (error) throw error;
      const rows = data as Row[];
      pendingRequests = rows.filter((row) => {
        const status = pickString(row, ["status", "review_status"]);
        return status === null || /pending|قيد|review|مراجعة|submitted|مقدّم/i.test(status);
      }).length;
      sections.pendingRequests = rows.length > 0 ? "ok" : "empty";
    } catch {
      pendingRequests = null;
      sections.pendingRequests = "unavailable";
    }
  }

  return NextResponse.json(
    {
      success: true,
      student: student
        ? {
            id: studentId,
            studentNumber: pickString(student, ["student_number", "university_id", "code"]),
            level: pickString(student, ["level", "academic_level"]),
          }
        : null,
      stats: {
        lecturesToday: lecturesToday ? lecturesToday.length : null,
        attendancePercent,
        pendingRequests,
      },
      lecturesToday,
      sections,
    },
    { status: 200 },
  );
}

export const GET = withErrorHandler(dashboardHandler);
