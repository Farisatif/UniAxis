/**
 * منطق لوحة السكرتارية النقي (مهمة «لوحة السكرتارية»، تنفيذ إداري
 * 2026-12-17): يحوّل صفوف قاعدة البيانات الحقيقية إلى مؤشرات اللوحة
 * وفق وصف المهمة — طلبات واردة/متبقية مصنفة بالنوع، محاضرات اليوم
 * وما سُجّل حضوره، تنبيهات تشغيلية (بلا قاعة، تعارض قاعات، لم تُسجّل)،
 * أعداد سريعة، أحدث الطلبات، ومحاضرات تحتاج متابعة.
 *
 * لا رقم مختلق: القسم الذي يفشل استعلامه يصل هنا null فيخرج null،
 * والواجهة تعرض «غير متاح بعد». التنبيهات تظهر فقط عند حالات فعلية.
 * اللوحة للقراءة والتنقل فقط — لا معالجة طلبات ولا تعديل جداول منها.
 *
 * دور السكرتارية مدمج في supervisor وفق بذرة الأدوار المعتمدة
 * (supabase/07_roles_permissions_seed.sql: الأدوار الخمسة admin/head/
 * supervisor/doctor/student، «لا سكرتارية مستقلة»). بوابة الوصول في
 * مسار API تقبل supervisor وadmin (واسم secretary إن أُنشئ لاحقًا).
 */

export type Row = Record<string, unknown>;

export type SectionState = "ok" | "empty" | "unavailable";

export interface SecretaryRequestItem {
  id: string | null;
  type: "absence_excuse" | "attendance_appeal";
  typeLabel: string;
  statusLabel: string | null;
  createdAt: string | null;
  href: string;
}

export interface SecretaryLectureItem {
  id: string | null;
  courseName: string | null;
  timeLabel: string | null;
  roomLabel: string | null;
  statusLabel: string | null;
  attendanceRecorded: boolean;
  href: string;
}

export interface RoomConflict {
  roomLabel: string | null;
  lectureIds: Array<string | null>;
  timeLabel: string | null;
}

export interface SecretaryDashboard {
  date: string;
  requests: {
    incomingToday: number;
    pending: number;
    pendingByType: { absenceExcuses: number; attendanceAppeals: number };
    recent: SecretaryRequestItem[];
  } | null;
  lectures: {
    today: number;
    attendanceRecorded: number;
    items: SecretaryLectureItem[];
    followUp: SecretaryLectureItem[];
  } | null;
  alerts: {
    withoutRoom: SecretaryLectureItem[];
    roomConflicts: RoomConflict[];
    unrecorded: SecretaryLectureItem[];
    total: number;
  } | null;
  counts: {
    students: number | null;
    instructors: number | null;
    activeSections: number | null;
    /** false = لم يُعرف الفصل الحالي من البيانات، فالعدد لكل الشعب المسجلة. */
    termResolved: boolean;
  };
  sections: Record<"requests" | "lectures" | "alerts" | "counts", SectionState>;
}

export interface SecretaryDashboardInput {
  /** null = فشل الاستعلام (قسم غير متاح)، [] = لا بيانات فعلًا. */
  absenceExcuses: Row[] | null;
  attendanceAppeals: Row[] | null;
  lectures: Row[] | null;
  attendanceSessions: Row[] | null;
  courseSections: Row[] | null;
  courses: Row[] | null;
  rooms: Row[] | null;
  academicTerms: Row[] | null;
  studentsCount: number | null;
  instructorsCount: number | null;
  now?: Date;
}

const PENDING_RE = /pending|قيد|review|مراجعة|submitted|مقدّم|new|جديد/i;

export function isPendingStatus(status: string | null): boolean {
  return status === null || PENDING_RE.test(status);
}

function pickString(row: Row, keys: string[]): string | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
    if (typeof value === "number") return String(value);
  }
  return null;
}

/** تاريخ بتوقيت عدن (Asia/Aden) بصيغة YYYY-MM-DD. */
export function adenDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Aden",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** دقائق اليوم بتوقيت عدن (0–1439) لمقارنة انتهاء المحاضرات. */
export function adenMinutesOfDay(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Aden",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

function rowDateString(row: Row, keys: string[]): string | null {
  const raw = pickString(row, keys);
  if (!raw) return null;
  const match = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (!match) return null;
  // طابع زمني كامل: حوّله لتاريخ عدن؛ تاريخ مجرد: كما هو.
  if (/T\d{2}:\d{2}/.test(raw)) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return adenDateString(parsed);
  }
  return match[0];
}

function timeMinutes(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function timeLabel(start: string | null, end: string | null): string | null {
  const fmt = (value: string | null): string | null => {
    const minutes = timeMinutes(value);
    if (minutes === null) return null;
    const h = String(Math.floor(minutes / 60)).padStart(2, "0");
    const m = String(minutes % 60).padStart(2, "0");
    return `${h}:${m}`;
  };
  const s = fmt(start);
  const e = fmt(end);
  if (s && e) return `${s} – ${e}`;
  return s ?? e;
}

function requestItem(
  row: Row,
  type: SecretaryRequestItem["type"],
  typeLabel: string,
): SecretaryRequestItem {
  const id = pickString(row, ["id"]);
  const filter = type === "absence_excuse" ? "absence_excuses" : "attendance_appeals";
  return {
    id,
    type,
    typeLabel,
    statusLabel: pickString(row, ["status", "review_status"]),
    createdAt: pickString(row, ["created_at", "submitted_at"]),
    href: `/secretary/requests?type=${filter}&status=pending${id ? `&id=${id}` : ""}`,
  };
}

export function computeSecretaryDashboard(input: SecretaryDashboardInput): SecretaryDashboard {
  const now = input.now ?? new Date();
  const today = adenDateString(now);
  const nowMinutes = adenMinutesOfDay(now);
  const sections: SecretaryDashboard["sections"] = {
    requests: "unavailable",
    lectures: "unavailable",
    alerts: "unavailable",
    counts: "unavailable",
  };

  // ---- الطلبات: أعذار غياب + اعتراضات حضور (جدولا الطلبات القائمان) ----
  let requests: SecretaryDashboard["requests"] = null;
  if (input.absenceExcuses !== null && input.attendanceAppeals !== null) {
    const excuseItems = input.absenceExcuses.map((row) =>
      requestItem(row, "absence_excuse", "عذر غياب"),
    );
    const appealItems = input.attendanceAppeals.map((row) =>
      requestItem(row, "attendance_appeal", "اعتراض حضور"),
    );
    const all = [...excuseItems, ...appealItems];
    const incomingToday = all.filter(
      (item) =>
        item.createdAt !== null &&
        rowDateString({ created_at: item.createdAt }, ["created_at"]) === today,
    ).length;
    const pendingExcuses = excuseItems.filter((i) => isPendingStatus(i.statusLabel)).length;
    const pendingAppeals = appealItems.filter((i) => isPendingStatus(i.statusLabel)).length;
    const recent = [...all]
      .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
      .slice(0, 10);
    requests = {
      incomingToday,
      pending: pendingExcuses + pendingAppeals,
      pendingByType: { absenceExcuses: pendingExcuses, attendanceAppeals: pendingAppeals },
      recent,
    };
    sections.requests = all.length > 0 ? "ok" : "empty";
  }

  // ---- محاضرات اليوم + التنبيهات التشغيلية ----
  let lectures: SecretaryDashboard["lectures"] = null;
  let alerts: SecretaryDashboard["alerts"] = null;
  if (input.lectures !== null && input.attendanceSessions !== null) {
    const courseIdBySection = new Map<string, string>();
    for (const row of input.courseSections ?? []) {
      if (typeof row.id === "string" && typeof row.course_id === "string") {
        courseIdBySection.set(row.id, row.course_id);
      }
    }
    const courseNameById = new Map<string, string>();
    for (const row of input.courses ?? []) {
      if (typeof row.id === "string") {
        const name = pickString(row, ["name", "title", "course_code", "code"]);
        if (name) courseNameById.set(row.id, name);
      }
    }
    const roomLabelById = new Map<string, string>();
    for (const row of input.rooms ?? []) {
      if (typeof row.id === "string") {
        const label = pickString(row, ["name", "code", "label"]);
        if (label) roomLabelById.set(row.id, label);
      }
    }
    const recordedLectureIds = new Set(
      input.attendanceSessions
        .map((row) => row.lecture_id)
        .filter((value): value is string => typeof value === "string"),
    );

    const todayRows = input.lectures.filter(
      (row) =>
        rowDateString(row, ["lecture_date", "date", "starts_at", "start_at", "scheduled_at"]) ===
        today,
    );

    interface Enriched extends SecretaryLectureItem {
      roomId: string | null;
      startMinutes: number | null;
      endMinutes: number | null;
      ended: boolean;
    }
    const enriched: Enriched[] = todayRows.map((row) => {
      const id = pickString(row, ["id"]);
      const sectionId = typeof row.section_id === "string" ? row.section_id : null;
      const courseId = sectionId ? courseIdBySection.get(sectionId) : undefined;
      const roomId = typeof row.room_id === "string" && row.room_id ? row.room_id : null;
      const startRaw = pickString(row, ["starts_at", "start_at", "start_time"]);
      const endRaw = pickString(row, ["ends_at", "end_at", "end_time"]);
      const endMinutes = timeMinutes(endRaw);
      return {
        id,
        courseName: courseId ? (courseNameById.get(courseId) ?? null) : null,
        timeLabel: timeLabel(startRaw, endRaw),
        roomLabel: roomId ? (roomLabelById.get(roomId) ?? null) : null,
        statusLabel: pickString(row, ["status"]),
        attendanceRecorded: id !== null && recordedLectureIds.has(id),
        href: `/secretary/lectures?date=${today}${id ? `&id=${id}` : ""}`,
        roomId,
        startMinutes: timeMinutes(startRaw),
        endMinutes,
        ended: endMinutes !== null && endMinutes <= nowMinutes,
      };
    });
    const strip = (item: Enriched): SecretaryLectureItem => ({
      id: item.id,
      courseName: item.courseName,
      timeLabel: item.timeLabel,
      roomLabel: item.roomLabel,
      statusLabel: item.statusLabel,
      attendanceRecorded: item.attendanceRecorded,
      href: item.href,
    });

    const unrecorded = enriched.filter((i) => i.ended && !i.attendanceRecorded);
    lectures = {
      today: enriched.length,
      attendanceRecorded: enriched.filter((i) => i.attendanceRecorded).length,
      items: enriched.map(strip),
      followUp: unrecorded.map(strip),
    };
    sections.lectures = enriched.length > 0 ? "ok" : "empty";

    const withoutRoom = enriched.filter((i) => i.roomId === null);
    const roomConflicts: RoomConflict[] = [];
    const byRoom = new Map<string, Enriched[]>();
    for (const item of enriched) {
      if (!item.roomId) continue;
      const list = byRoom.get(item.roomId) ?? [];
      list.push(item);
      byRoom.set(item.roomId, list);
    }
    for (const list of byRoom.values()) {
      for (let a = 0; a < list.length; a += 1) {
        for (let b = a + 1; b < list.length; b += 1) {
          const x = list[a];
          const y = list[b];
          if (
            x.startMinutes !== null &&
            x.endMinutes !== null &&
            y.startMinutes !== null &&
            y.endMinutes !== null &&
            x.startMinutes < y.endMinutes &&
            y.startMinutes < x.endMinutes
          ) {
            roomConflicts.push({
              roomLabel: x.roomLabel,
              lectureIds: [x.id, y.id],
              timeLabel: `${x.timeLabel ?? "—"} / ${y.timeLabel ?? "—"}`,
            });
          }
        }
      }
    }
    alerts = {
      withoutRoom: withoutRoom.map(strip),
      roomConflicts,
      unrecorded: unrecorded.map(strip),
      total: withoutRoom.length + roomConflicts.length + unrecorded.length,
    };
    sections.alerts = alerts.total > 0 ? "ok" : "empty";
  }

  // ---- الأعداد السريعة ----
  let activeSections: number | null = null;
  let termResolved = false;
  if (input.courseSections !== null) {
    const currentTerm = (input.academicTerms ?? []).find((row) => {
      if (row.is_current === true || row.current === true) return true;
      const status = pickString(row, ["status"]);
      return status !== null && /current|active|حالي|نشط/i.test(status);
    });
    if (currentTerm && typeof currentTerm.id === "string") {
      termResolved = true;
      activeSections = input.courseSections.filter((row) => row.term_id === currentTerm.id).length;
    } else {
      activeSections = input.courseSections.length;
    }
  }
  const counts = {
    students: input.studentsCount,
    instructors: input.instructorsCount,
    activeSections,
    termResolved,
  };
  sections.counts =
    counts.students !== null || counts.instructors !== null || counts.activeSections !== null
      ? "ok"
      : "unavailable";

  return { date: today, requests, lectures, alerts, counts, sections };
}

/** أدوار يحق لها لوحة السكرتارية: المشرف (السكرتارية مدمجة فيه) ومدير النظام. */
export function roleMayAccessSecretaryDashboard(roleNames: string[]): boolean {
  return roleNames.some(
    (name) =>
      /^(admin|supervisor|secretary)$/i.test(name.trim()) || /سكرتار|مشرف|مدير النظام/.test(name),
  );
}
