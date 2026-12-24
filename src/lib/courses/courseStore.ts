import { createCourseStore } from "@/lib/courses/courseService.mjs";

/**
 * مخزن خدمة المقررات لمسارات /api/courses.
 *
 * بصدق: نموذج قاعدة البيانات في supabase/11_courses_model.sql لم
 * يُشغَّل حيًا في Supabase الفريق بعد (دين موثق عند تجهيز البيئة)،
 * فتعمل المسارات فوق مخزن الخدمة القابل للحقن نفسه الذي تختبره
 * courseService.test.mjs، ببيانات بداية عرضية لقسم تقنية المعلومات.
 * عند تشغيل SQL حيًا يُستبدل هذا المخزن بمستودع Supabase دون تغيير
 * المسارات أو قواعد التحقق.
 */
const globalStore = globalThis as unknown as { __uniaxisCourseStore?: unknown };

export const COURSE_DEPARTMENTS = [
  { id: "it", name: "تقنية المعلومات" },
  { id: "cs", name: "علوم الحاسب" },
];

export function getCourseStore(): unknown {
  if (!globalStore.__uniaxisCourseStore) {
    globalStore.__uniaxisCourseStore = createCourseStore({
      departments: COURSE_DEPARTMENTS,
      courses: [
        {
          id: "c-it101",
          code: "IT101",
          name: "مقدمة الحاسب",
          departmentId: "it",
          creditHours: 3,
          level: 1,
          semester: 1,
          description: "",
          prerequisiteId: null,
          status: "active",
        },
      ],
      sections: [],
    });
  }
  return globalStore.__uniaxisCourseStore;
}
