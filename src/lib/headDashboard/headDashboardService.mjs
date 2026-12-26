// UniAxis — لوحة رئيس القسم
// مهمة Zeref «لوحة رئيس القسم» — 23 ديسمبر 2026 (حصة عبدالرحمن الوصابي 3,750)
//
// لوحة تنفيذية لقسم الرئيس فقط: بطاقات أعداد (طلاب/دكاترة/مقررات/
// شعب الفصل)، نسب حضور طلاب ودكاترة، طلبات بانتظار اعتماد الرئيس
// مصنفة نوعًا وأقدمية، حالة جداول (منفذة/مجدولة أسبوعيًا)؛ ملخص
// توزيع طلاب على شعب/مستويات، أحدث قرارات/اعتمادات حسابه، تنبيهات
// إدارية (طلبات تجاوزت الانتظار، نقص إسنادات، تعارضات) بروابط
// معالجة؛ حالات تحميل/فراغ ورسائل بديلة؛ روابط سريعة (إدارة
// أكاديمية، طلبات، تقارير، سجل نشاط).
// حدود المهمة: لا إصدار اعتمادات من اللوحة (قراءة وتنقّل فقط)،
// لا تقارير تفصيلية ولا تصدير.
// الربط الحي: طبقة منطق نقية فوق مخزن قابل للحقن، يخدمها مسار
// /api/head-dashboard وصفحة /head-dashboard فوق بيانات عرض محلية
// موسومة (headDashboardStore.ts)؛ تغذيتها بصفوف قاعدة البيانات
// وبهوية الرئيس من الجلسة دين موثق عند تجهيز البيئة.

export const REQUEST_TYPE_LABELS = Object.freeze({
  absence_excuse: "عذر غياب",
  attendance_appeal: "اعتراض حضور",
  schedule_change: "تعديل جدول",
  course_assignment: "إسناد مقرر",
  other: "طلب آخر",
});

// طلب تجاوز الانتظار: أقدم من هذا الحد (بالساعات) يصبح تنبيهًا.
export const OVERDUE_REQUEST_HOURS = 72;

export const QUICK_LINKS = Object.freeze([
  { key: "academic", label: "الإدارة الأكاديمية", href: "/admin/academic" },
  { key: "requests", label: "الطلبات", href: "/requests?approver=head" },
  { key: "reports", label: "التقارير", href: "/reports" },
  { key: "activity", label: "سجل النشاط", href: "/activity-log" },
]);

export class HeadDashboardAccessError extends Error {
  constructor(message) {
    super(message);
    this.name = "HeadDashboardAccessError";
    this.status = 403;
  }
}

// مخزن قابل للحقن. كل صف يحمل departmentId لعزل الأقسام:
// students/doctors/courses: { id, departmentId, level? }
// sections: { id, departmentId, name, level, currentTerm, studentCount, doctorId }
// attendance: { id, departmentId, personType: "student"|"doctor", present }
// requests: { id, departmentId, type, status, createdAt, title, href }
// schedules: { id, departmentId, status: "executed"|"scheduled", weekday }
// decisions: { id, departmentId, headId, title, decidedAt, href }
// assignments: { id, departmentId, sectionId, doctorId } (نقص الإسناد: doctorId فارغ)
// conflicts: { id, departmentId, title, href }
export function createHeadDashboardStore(data = {}) {
  const rows = (key) => (data[key] ?? []).map((r) => ({ ...r }));
  return {
    students: rows("students"),
    doctors: rows("doctors"),
    courses: rows("courses"),
    sections: rows("sections"),
    attendance: rows("attendance"),
    requests: rows("requests"),
    schedules: rows("schedules"),
    decisions: rows("decisions"),
    assignments: rows("assignments"),
    conflicts: rows("conflicts"),
  };
}

const inDept = (rows, departmentId) => rows.filter((r) => r.departmentId === departmentId);

function attendanceRate(rows, personType) {
  const mine = rows.filter((r) => r.personType === personType);
  if (mine.length === 0) return null;
  const present = mine.filter((r) => r.present).length;
  return Math.round((present / mine.length) * 1000) / 10;
}

const PENDING_RE = /pending|قيد|review|مراجعة|submitted|مقدّم|new|جديد/i;
const isPending = (r) => r.status == null || PENDING_RE.test(String(r.status));

function ageHours(createdAt, now) {
  const t = Date.parse(createdAt);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 3600000));
}

function ageLabel(hours) {
  if (hours === null) return "غير معروف";
  if (hours < 24) return `${hours} ساعة`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "يوم واحد" : `${days} أيام`;
}

// حالة قسم للواجهة: تحميل / فراغ / جاهز، مع رسالة بديلة عند الفراغ.
export function dashboardSectionState({ loading = false, items = null } = {}) {
  if (loading) return { state: "loading", message: "جارٍ تحميل البيانات…" };
  if (!items || items.length === 0)
    return { state: "empty", message: "لا بيانات بعد في هذا القسم." };
  return { state: "ready", message: null };
}

export function getHeadDashboard(store, actor, { now = new Date() } = {}) {
  if (!actor || actor.role !== "head") {
    throw new HeadDashboardAccessError("لوحة رئيس القسم متاحة لرئيس القسم فقط");
  }
  if (!actor.departmentId) {
    throw new HeadDashboardAccessError("حساب الرئيس غير مرتبط بقسم");
  }
  const dept = actor.departmentId;
  const students = inDept(store.students, dept);
  const doctors = inDept(store.doctors, dept);
  const courses = inDept(store.courses, dept);
  const sections = inDept(store.sections, dept);
  const termSections = sections.filter((s) => s.currentTerm);
  const attendance = inDept(store.attendance, dept);
  const schedules = inDept(store.schedules, dept);

  const pending = inDept(store.requests, dept)
    .filter(isPending)
    .map((r) => {
      const hours = ageHours(r.createdAt, now);
      return {
        id: r.id,
        type: r.type ?? "other",
        typeLabel: REQUEST_TYPE_LABELS[r.type] ?? REQUEST_TYPE_LABELS.other,
        title: r.title ?? null,
        createdAt: r.createdAt ?? null,
        ageHours: hours,
        ageLabel: ageLabel(hours),
        overdue: hours !== null && hours > OVERDUE_REQUEST_HOURS,
        href: r.href ?? `/requests/${r.id}`,
      };
    })
    .sort((a, b) => (b.ageHours ?? -1) - (a.ageHours ?? -1));

  const pendingByType = {};
  for (const r of pending) pendingByType[r.type] = (pendingByType[r.type] ?? 0) + 1;

  const byLevel = {};
  for (const s of students) {
    const level = s.level ?? "غير محدد";
    byLevel[level] = (byLevel[level] ?? 0) + 1;
  }

  const decisions = inDept(store.decisions, dept)
    .filter((d) => d.headId === actor.id)
    .sort((a, b) => Date.parse(b.decidedAt) - Date.parse(a.decidedAt))
    .slice(0, 5)
    .map((d) => ({
      id: d.id,
      title: d.title ?? null,
      decidedAt: d.decidedAt ?? null,
      href: d.href ?? `/activity-log/${d.id}`,
    }));

  const missingAssignments = inDept(store.assignments, dept).filter((a) => !a.doctorId);
  const conflicts = inDept(store.conflicts, dept);
  const alerts = [
    ...pending
      .filter((r) => r.overdue)
      .map((r) => ({
        kind: "overdue_request",
        title: `طلب تجاوز الانتظار: ${r.typeLabel} منذ ${r.ageLabel}`,
        href: r.href,
      })),
    ...(missingAssignments.length
      ? [
          {
            kind: "missing_assignment",
            title: `نقص إسنادات: ${missingAssignments.length} شعبة بلا دكتور`,
            href: "/admin/academic/assignments",
          },
        ]
      : []),
    ...conflicts.map((c) => ({
      kind: "conflict",
      title: c.title ?? "تعارض يحتاج معالجة",
      href: c.href ?? "/admin/academic/schedules",
    })),
  ];

  const isEmpty =
    students.length === 0 &&
    doctors.length === 0 &&
    courses.length === 0 &&
    sections.length === 0 &&
    pending.length === 0;

  return {
    departmentId: dept,
    isEmpty,
    emptyMessage: isEmpty
      ? "قسم جديد — لا بيانات بعد. ستظهر المؤشرات عند إضافة الطلاب والدكاترة والمقررات."
      : null,
    cards: {
      students: students.length,
      doctors: doctors.length,
      courses: courses.length,
      termSections: termSections.length,
    },
    attendance: {
      studentsRate: attendanceRate(attendance, "student"),
      doctorsRate: attendanceRate(attendance, "doctor"),
    },
    pendingRequests: { total: pending.length, byType: pendingByType, items: pending },
    schedules: {
      executed: schedules.filter((s) => s.status === "executed").length,
      scheduledWeekly: schedules.filter((s) => s.status === "scheduled").length,
    },
    distribution: {
      bySection: termSections.map((s) => ({
        sectionId: s.id,
        name: s.name ?? s.id,
        level: s.level ?? null,
        studentCount: s.studentCount ?? 0,
      })),
      byLevel,
    },
    recentDecisions: decisions,
    alerts,
    quickLinks: QUICK_LINKS,
  };
}
