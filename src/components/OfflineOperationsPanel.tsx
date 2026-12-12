"use client";

import React, { useState } from "react";
import { getSession } from "@/lib/auth/session";
import { enqueueDeferredOperation } from "@/lib/offline/deferredQueue";

export function OfflineOperationsPanel() {
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const getCurrentActor = () => {
    const session = getSession();
    return {
      actorId: session?.user?.id ?? "demo-user",
      actorRole: session?.user?.roles?.[0]?.name ?? "instructor",
    };
  };

  const handleQueueAttendance = async () => {
    const { actorId, actorRole } = getCurrentActor();
    try {
      const res = await enqueueDeferredOperation({
        type: "attendance.record",
        actorId,
        actorRole: actorRole === "student" ? "instructor" : actorRole,
        targetLabel: "محاضرة هندسة البرمجيات (CS-401)",
        payload: {
          lectureId: "lec-cs401-01",
          sessionDate: "2026-12-12",
          records: [{ studentId: "stu-01", status: "present" }],
        },
      });
      setFeedback({
        ok: true,
        text: res.deduplicated
          ? "تم منع التكرار: العملية محفوظة مسبقاً في الطابور بنفس المعرّف."
          : `تم حفظ رصد الحضور محلياً (معرّف: ${res.operation.clientOperationId.slice(0, 8)}).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "فشل الحفظ المحلي.",
      });
    }
  };

  const handleQueueRequest = async () => {
    const { actorId, actorRole } = getCurrentActor();
    try {
      const res = await enqueueDeferredOperation({
        type: "request.submit",
        actorId,
        actorRole,
        targetLabel: "طلب عذر غياب — مقرر CS-405",
        payload: {
          requestKind: "absence_excuse",
          reason: "ظرف صحي طارئ موثق",
        },
      });
      setFeedback({
        ok: true,
        text: res.deduplicated
          ? "تم منع الازدواج: الطلب موجود مسبقاً في الطابور."
          : `تم حفظ الطلب في الطابور المحلي (معرّف: ${res.operation.clientOperationId.slice(0, 8)}).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "فشل الحفظ المحلي.",
      });
    }
  };

  const handleTryBlockedSensitive = async () => {
    const { actorId, actorRole } = getCurrentActor();
    try {
      await enqueueDeferredOperation({
        type: "grade.publish",
        actorId,
        actorRole,
        targetLabel: "اعتماد الدرجات النهائية CS-401",
        payload: { courseId: "CS-401", finalGrades: true },
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "تم رفض العملية الحساسة.",
      });
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            طابور العمليات المؤجلة دون اتصال (Offline Queue)
          </h2>
          <p className="text-xs text-slate-400">
            تُحفظ العمليات المسموحة في IndexedDB وتبقى بعد إغلاق المتصفح، بينما تُرفض العمليات الحساسة
            فوراً.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={handleQueueAttendance}
          className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500"
        >
          + رصد حضور محاضرة (مؤجل)
        </button>
        <button
          type="button"
          onClick={handleQueueRequest}
          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
        >
          + تقديم طلب عذر (مؤجل)
        </button>
        <button
          type="button"
          onClick={handleTryBlockedSensitive}
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20"
        >
          اختبار رفض عملية حساسة (نشر درجات)
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            feedback.ok
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-red-500/40 bg-red-500/10 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
}
