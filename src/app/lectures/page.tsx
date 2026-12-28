"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ATTENDANCE_STATUS_META,
  LECTURE_STATUS_META,
  canManageLecture,
  filterAndSortLectures,
  isEndedWithoutAttendance,
  validateCancelReason,
  validatePostponeWindow,
  type LectureItem,
  type LectureStatus,
  type LectureUserRole,
} from "@/lib/lectures/lectureView";

// بيانات تجريبية معزولة مطابقة لعقد feat/lectures-service إلى حين دمج PR #73 وربط الإنتاج
const INITIAL_MOCK_LECTURES: LectureItem[] = [
  {
    id: "lec-1",
    sectionId: "sec-1",
    sectionName: "CS101-A",
    courseName: "مقدمة في البرمجة",
    departmentName: "علوم الحاسوب",
    instructorId: "doc-1",
    instructorName: "د. أحمد علي",
    roomId: "r-101",
    roomName: "قاعة 101",
    startsAt: "2026-12-28T08:00:00.000Z",
    endsAt: "2026-12-28T09:30:00.000Z",
    status: "completed",
    lectureType: "regular",
    enrolledCount: 42,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: null,
    cancelledBy: null,
  },
  {
    id: "lec-2",
    sectionId: "sec-2",
    sectionName: "IT201-B",
    courseName: "قواعد البيانات",
    departmentName: "تقنية المعلومات",
    instructorId: "doc-2",
    instructorName: "د. سارة محمد",
    roomId: "r-202",
    roomName: "معمل 2",
    startsAt: "2026-12-28T10:00:00.000Z",
    endsAt: "2026-12-28T11:30:00.000Z",
    status: "scheduled",
    lectureType: "regular",
    enrolledCount: 35,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: null,
    cancelledBy: null,
  },
  {
    id: "lec-3",
    sectionId: "sec-3",
    sectionName: "SE301-A",
    courseName: "هندسة البرمجيات",
    departmentName: "علوم الحاسوب",
    instructorId: "doc-1",
    instructorName: "د. أحمد علي",
    roomId: "r-305",
    roomName: "قاعة 305",
    startsAt: "2026-12-29T08:30:00.000Z",
    endsAt: "2026-12-29T10:00:00.000Z",
    status: "scheduled",
    lectureType: "extra",
    enrolledCount: 28,
    attendanceStatus: "not_started",
    originalLectureId: null,
    cancelReason: null,
    cancelledBy: null,
  },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ar-YE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function formatTimeRange(startIso: string, endIso: string): string {
  const start = new Date(startIso).toLocaleTimeString("ar-YE", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const end = new Date(endIso).toLocaleTimeString("ar-YE", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${start} - ${end}`;
}

export default function LecturesPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [lectures, setLectures] = useState<LectureItem[]>(INITIAL_MOCK_LECTURES);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [currentRole, setCurrentRole] = useState<LectureUserRole>("student");

  const [dateFrom, setDateFrom] = useState<string>(today);
  const [dateTo, setDateTo] = useState<string>(today);
  const [department, setDepartment] = useState<string>("");
  const [sectionId, setSectionId] = useState<string>("");
  const [instructorId, setInstructorId] = useState<string>("");
  const [status, setStatus] = useState<LectureStatus | "">("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>("");
  const [postponeStart, setPostponeStart] = useState<string>("");
  const [postponeEnd, setPostponeEnd] = useState<string>("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 300);
    return () => clearTimeout(timer);
  }, []);

  const canManage = canManageLecture(currentRole);

  const departments = useMemo(
    () => Array.from(new Set(lectures.map((l) => l.departmentName))),
    [lectures],
  );
  const sections = useMemo(
    () => Array.from(new Map(lectures.map((l) => [l.sectionId, l.sectionName])).entries()),
    [lectures],
  );
  const instructors = useMemo(
    () =>
      Array.from(
        new Map(
          lectures
            .filter((l) => l.instructorId)
            .map((l) => [l.instructorId as string, l.instructorName]),
        ).entries(),
      ),
    [lectures],
  );

  const visibleLectures = useMemo(
    () =>
      filterAndSortLectures(lectures, {
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        department: department || undefined,
        sectionId: sectionId || undefined,
        instructorId: instructorId || undefined,
        status: status || undefined,
      }),
    [lectures, dateFrom, dateTo, department, sectionId, instructorId, status],
  );

  const selectedLecture = useMemo(
    () => lectures.find((l) => l.id === selectedId) ?? null,
    [lectures, selectedId],
  );

  const handleReload = () => {
    setIsLoading(true);
    setTimeout(() => setIsLoading(false), 300);
  };

  const handleCancelLecture = () => {
    if (!selectedLecture || !canManage) return;
    const err = validateCancelReason(cancelReason);
    if (err) {
      setActionError(err);
      return;
    }
    setLectures((prev) =>
      prev.map((l) =>
        l.id === selectedLecture.id
          ? { ...l, status: "cancelled", cancelReason: cancelReason.trim() }
          : l,
      ),
    );
    setCancelReason("");
    setActionError(null);
    setActionNotice("تم إلغاء المحاضرة وتوثيق السبب في الجدول.");
  };

  const handlePostponeLecture = () => {
    if (!selectedLecture || !canManage) return;
    const err = validatePostponeWindow(postponeStart, postponeEnd);
    if (err) {
      setActionError(err);
      return;
    }
    setLectures((prev) =>
      prev.map((l) =>
        l.id === selectedLecture.id
          ? {
              ...l,
              status: "postponed",
              startsAt: new Date(postponeStart).toISOString(),
              endsAt: new Date(postponeEnd).toISOString(),
            }
          : l,
      ),
    );
    setPostponeStart("");
    setPostponeEnd("");
    setActionError(null);
    setActionNotice("تم تأجيل المحاضرة وتحديث موعدها الجديد.");
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">إدارة المحاضرات</h1>
          <p className="mt-1 text-sm text-slate-600">
            عرض محاضرات الفصل حسب اليوم والنطاق الزمني، وإدارة حالاتها وفق عقد{" "}
            <span className="font-mono text-xs">feat/lectures-service</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            دور المعاينة:
            <select
              value={currentRole}
              onChange={(e) => setCurrentRole(e.target.value as LectureUserRole)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900"
            >
              <option value="student">طالب (عرض فقط)</option>
              <option value="doctor">دكتور</option>
              <option value="secretary">سكرتارية</option>
              <option value="department_supervisor">مشرف قسم</option>
              <option value="department_head">رئيس قسم</option>
              <option value="system_admin">مدير نظام</option>
            </select>
          </label>
          <button
            type="button"
            onClick={handleReload}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            إعادة تحميل
          </button>
          <button
            type="button"
            onClick={() => {
              setDateFrom("");
              setDateTo("");
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            عرض كل التواريخ
          </button>
        </div>
      </header>

      {/* الفلاتر */}
      <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          من تاريخ
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          إلى تاريخ
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          القسم
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            <option value="">الكل</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          الشعبة
          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            <option value="">الكل</option>
            {sections.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          الدكتور
          <select
            value={instructorId}
            onChange={(e) => setInstructorId(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            <option value="">الكل</option>
            {instructors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          الحالة
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as LectureStatus | "")}
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            <option value="">الكل</option>
            {(Object.keys(LECTURE_STATUS_META) as LectureStatus[]).map((s) => (
              <option key={s} value={s}>
                {LECTURE_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </label>
      </section>

      {/* الجدول مع حالة التحميل وحالة الفراغ */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">جارٍ تحميل المحاضرات...</div>
        ) : visibleLectures.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            لا توجد محاضرات في النطاق المحدد.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-right text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">التاريخ</th>
                <th className="px-4 py-3">الوقت</th>
                <th className="px-4 py-3">المقرر</th>
                <th className="px-4 py-3">الشعبة</th>
                <th className="px-4 py-3">الدكتور</th>
                <th className="px-4 py-3">القاعة</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">متابعة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleLectures.map((lec) => {
                const meta = LECTURE_STATUS_META[lec.status];
                const needsFollowUp = isEndedWithoutAttendance(lec);
                return (
                  <tr
                    key={lec.id}
                    onClick={() => {
                      setSelectedId(lec.id);
                      setActionError(null);
                      setActionNotice(null);
                    }}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(lec.startsAt)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {formatTimeRange(lec.startsAt, lec.endsAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{lec.courseName}</td>
                    <td className="px-4 py-3">{lec.sectionName}</td>
                    <td className="px-4 py-3">{lec.instructorName}</td>
                    <td className="px-4 py-3">{lec.roomName}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {needsFollowUp ? (
                        <span className="inline-flex rounded-md bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                          منتهية بلا تسجيل حضور
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {ATTENDANCE_STATUS_META[lec.attendanceStatus]}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* لوحة التفاصيل والإجراءات بحسب الصلاحية */}
      {selectedLecture && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <h2 className="text-lg font-semibold text-slate-900">
              تفاصيل المحاضرة: {selectedLecture.courseName} ({selectedLecture.sectionName})
            </h2>
            <Link
              href={`/attendance/${selectedLecture.id}`}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              الانتقال إلى شاشة الحضور (قيد البناء)
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div>
              <span className="text-slate-500">عدد الطلاب المسجلين: </span>
              <span className="font-medium">{selectedLecture.enrolledCount}</span>
            </div>
            <div>
              <span className="text-slate-500">حالة تسجيل الحضور: </span>
              <span className="font-medium">
                {ATTENDANCE_STATUS_META[selectedLecture.attendanceStatus]}
              </span>
            </div>
            <div>
              <span className="text-slate-500">السبب الموثق للإلغاء: </span>
              <span className="font-medium">{selectedLecture.cancelReason || "—"}</span>
            </div>
          </div>

          {actionError && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">{actionError}</p>
          )}
          {actionNotice && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {actionNotice}
            </p>
          )}

          {!canManage ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              عرض فقط — إجراءات الإلغاء والتأجيل متاحة للأدوار المخوّلة فقط (مدير النظام، رئيس القسم،
              مشرف القسم، السكرتارية، الدكتور).
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/40 p-3">
                <h3 className="text-sm font-semibold text-rose-900">إلغاء المحاضرة</h3>
                <input
                  type="text"
                  placeholder="سبب الإلغاء (إلزامي)..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCancelLecture}
                  className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                >
                  تأكيد الإلغاء
                </button>
              </div>

              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/40 p-3">
                <h3 className="text-sm font-semibold text-amber-900">تأجيل لموعد مستقبلي</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="datetime-local"
                    value={postponeStart}
                    onChange={(e) => setPostponeStart(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="datetime-local"
                    value={postponeEnd}
                    onChange={(e) => setPostponeEnd(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handlePostponeLecture}
                  className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                >
                  تأكيد التأجيل
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
