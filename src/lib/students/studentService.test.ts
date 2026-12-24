import { describe, expect, it } from "vitest";
import {
  createStudent,
  demoStudentStore,
  listStudents,
  studentSummary,
  studentsOverview,
  StudentValidationError,
  updateStudent,
} from "./studentService";

/**
 * اختبارات مهمة «الطلاب» مقابل معايير قبولها حرفيًا: القائمة بالبيانات
 * الصحيحة، البحث والفلترة، نجاح الإنشاء والتعديل ورفض الناقص، ربط
 * الطالب بقسمه وشعبته ومقرراته، والملخص المحدث بعد الحفظ.
 */
describe("إدارة الطلاب", () => {
  it("تعرض القائمة ببيانات الربط (قسم/شعبة/مقررات/حالة)", () => {
    const store = demoStudentStore();
    const rows = listStudents(store);
    expect(rows).toHaveLength(2);
    const first = rows.find((r) => r.student_number === "2024001");
    expect(first?.department_name).toBe("تقنية المعلومات");
    expect(first?.section_code).toBe("105");
    expect(first?.course_labels).toHaveLength(2);
    expect(first?.status_label).toBe("نشط");
  });

  it("البحث بالاسم والرقم الجامعي والفلترة بالقسم والشعبة والحالة", () => {
    const store = demoStudentStore();
    expect(listStudents(store, { query: "2024002" })).toHaveLength(1);
    expect(listStudents(store, { query: "تجريبي أول" })).toHaveLength(1);
    expect(listStudents(store, { department_id: "dept-it" })).toHaveLength(1);
    expect(listStudents(store, { section_id: "sec-is-201" })).toHaveLength(1);
    expect(listStudents(store, { academic_status: "graduated" })).toHaveLength(0);
    expect(
      listStudents(store, { department_id: "dept-it", academic_status: "active" }),
    ).toHaveLength(1);
  });

  it("ينجح الإنشاء مع الربط ويظهر الملخص بعد الحفظ", () => {
    const store = demoStudentStore();
    const created = createStudent(store, {
      full_name: "طالب جديد",
      student_number: "2024003",
      department_id: "dept-it",
      section_id: "sec-it-106",
      course_ids: ["course-it101"],
      academic_status: "active",
    });
    expect(created.department_name).toBe("تقنية المعلومات");
    expect(created.section_code).toBe("106");
    expect(created.course_labels[0]).toContain("IT101");
    expect(studentSummary(store, created.id)?.full_name).toBe("طالب جديد");
    expect(studentsOverview(store).total).toBe(3);
  });

  it("يرفض الإنشاء الناقص بأخطاء على الحقول", () => {
    const store = demoStudentStore();
    try {
      createStudent(store, { full_name: "", student_number: "", department_id: "" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(StudentValidationError);
      const fieldErrors = (error as StudentValidationError).fieldErrors;
      expect(Object.keys(fieldErrors).sort()).toEqual([
        "department_id",
        "full_name",
        "student_number",
      ]);
    }
  });

  it("يرفض تكرار الرقم الجامعي وشعبة أو مقررًا من قسم آخر", () => {
    const store = demoStudentStore();
    expect(() =>
      createStudent(store, {
        full_name: "مكرر",
        student_number: "2024001",
        department_id: "dept-it",
      }),
    ).toThrowError(/مسجل لطالب آخر/);
    expect(() =>
      createStudent(store, {
        full_name: "ربط خاطئ",
        student_number: "2024009",
        department_id: "dept-it",
        section_id: "sec-is-201",
      }),
    ).toThrowError(/لا تتبع قسم الطالب/);
    expect(() =>
      createStudent(store, {
        full_name: "ربط خاطئ",
        student_number: "2024010",
        department_id: "dept-it",
        course_ids: ["course-is101"],
      }),
    ).toThrowError(/تتبع قسم الطالب/);
  });

  it("ينجح التعديل ويظهر الملخص محدثًا", () => {
    const store = demoStudentStore();
    const updated = updateStudent(store, "student-demo-1", {
      full_name: "طالب تجريبي أول (معدل)",
      student_number: "2024001",
      department_id: "dept-it",
      section_id: "sec-it-106",
      course_ids: ["course-it102"],
      academic_status: "suspended",
    });
    expect(updated.full_name).toContain("معدل");
    expect(updated.section_code).toBe("106");
    expect(updated.status_label).toBe("موقوف");
    expect(studentSummary(store, "student-demo-1")?.academic_status).toBe("suspended");
    expect(studentsOverview(store).byStatus.suspended).toBe(1);
  });

  it("تعديل طالب غير موجود يرفض", () => {
    const store = demoStudentStore();
    expect(() =>
      updateStudent(store, "missing", {
        full_name: "س",
        student_number: "1",
        department_id: "dept-it",
      }),
    ).toThrowError(/غير موجود/);
  });
});
