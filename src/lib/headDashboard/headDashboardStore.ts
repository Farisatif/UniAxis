import { createHeadDashboardStore } from "@/lib/headDashboard/headDashboardService.mjs";

/**
 * مخزن خدمة لوحة رئيس القسم لمسار /api/head-dashboard.
 *
 * بصدق: لا ربط حي بقاعدة البيانات بعد (دين موثق عند تجهيز البيئة)،
 * فتعمل اللوحة فوق مخزن الخدمة القابل للحقن نفسه الذي تختبره
 * headDashboardService.test.mjs، ببيانات بداية عرضية صغيرة لقسم
 * تقنية المعلومات — نفس بيانات العرض التي كانت في head-dashboard.html.
 * هذه أرقام عرض محلية، ليست بيانات قسم حقيقية، وتُوسم كذلك في
 * استجابة API وفي الشاشة. عند الربط الحي يُستبدل هذا المخزن
 * بمستودع Supabase وبهوية الرئيس من جلسة الدخول، دون تغيير المسار
 * أو قواعد الخدمة.
 */
const globalStore = globalThis as unknown as { __uniaxisHeadDashboardStore?: unknown };

export const HEAD_DASHBOARD_DEMO_ACTOR = { id: "head-1", role: "head", departmentId: "it" };

export function getHeadDashboardStore(): unknown {
  if (!globalStore.__uniaxisHeadDashboardStore) {
    globalStore.__uniaxisHeadDashboardStore = createHeadDashboardStore({
      students: [{ id: "s1", departmentId: "it", level: 3 }],
      doctors: [{ id: "d1", departmentId: "it" }],
      courses: [{ id: "c1", departmentId: "it" }],
      sections: [
        {
          id: "sec1",
          departmentId: "it",
          name: "شعبة أ",
          level: 3,
          currentTerm: true,
          studentCount: 1,
        },
      ],
      attendance: [
        { id: "a1", departmentId: "it", personType: "student", present: true },
        { id: "a2", departmentId: "it", personType: "doctor", present: true },
      ],
      requests: [],
      schedules: [{ id: "sch1", departmentId: "it", status: "scheduled" }],
    });
  }
  return globalStore.__uniaxisHeadDashboardStore;
}
