import { describe, expect, it } from "vitest";
import type { InstructorCourse, InstructorProfile } from "@/lib/instructors/instructorService";
import {
  collectDegrees,
  conflictFieldDetails,
  countStudents,
  currentTermCourses,
  filterDoctors,
  loginStatusLabel,
  parseListCriteria,
  resolveScope,
  roleMayAccessDoctors,
  scopeAllowsDepartment,
  sortDoctors,
  validateDoctorInput,
  validateStatusChange,
  type DoctorListCriteria,
} from "./screen";

function doctor(partial: Partial<InstructorProfile>): InstructorProfile {
  return {
    id: "inst-x",
    userId: "user-x",
    fullName: "دكتور",
    email: "doctor@uni.edu",
    employeeNumber: "EMP-X",
    specialization: "تخصص",
    academicDegree: "دكتوراه",
    status: "active",
    department: { id: "dept-cs", code: "CS", name: "علوم الحاسب" },
    ...partial,
  };
}

const criteria = (partial: Partial<DoctorListCriteria>): DoctorListCriteria => ({
  sort: "name",
  direction: "asc",
  ...partial,
});

describe("بوابة الأدوار ونطاق القسم", () => {
  it("تقبل admin/head/supervisor وترفض doctor/student", () => {
    expect(roleMayAccessDoctors(["admin"])).toBe(true);
    expect(roleMayAccessDoctors(["head"])).toBe(true);
    expect(roleMayAccessDoctors(["supervisor"])).toBe(true);
    expect(roleMayAccessDoctors(["doctor"])).toBe(false);
    expect(roleMayAccessDoctors(["student"])).toBe(false);
    expect(roleMayAccessDoctors([])).toBe(false);
  });

  it("المدير بلا قيد وغيره مقيد بأقسامه، وبلا قسم لا يرى شيئًا", () => {
    expect(resolveScope(["admin"], [])).toEqual({ kind: "all" });
    const headScope = resolveScope(["head"], ["dept-cs", "dept-cs"]);
    expect(headScope).toEqual({ kind: "departments", departmentIds: ["dept-cs"] });
    expect(scopeAllowsDepartment(headScope, "dept-cs")).toBe(true);
    expect(scopeAllowsDepartment(headScope, "dept-math")).toBe(false);
    expect(scopeAllowsDepartment(headScope, null)).toBe(false);
    expect(scopeAllowsDepartment(resolveScope(["supervisor"], []), "dept-cs")).toBe(false);
  });
});

describe("البحث والتصفية والفرز", () => {
  const doctors = [
    doctor({ id: "1", fullName: "أحمد الحداد", academicDegree: "أستاذ مشارك" }),
    doctor({ id: "2", fullName: "سارة النجار", status: "suspended" }),
    doctor({
      id: "3",
      fullName: "خالد الرياضي",
      academicDegree: "أستاذ",
      department: { id: "dept-math", code: "MATH", name: "الرياضيات" },
    }),
    doctor({ id: "4", fullName: "منى بلا قسم", department: null }),
  ];
  const all = resolveScope(["admin"], []);
  const csOnly = resolveScope(["head"], ["dept-cs"]);

  it("النطاق يسبق الفلاتر: رئيس قسم لا يرى قسمًا آخر حتى بفلتر صريح", () => {
    expect(filterDoctors(doctors, criteria({}), csOnly).map((d) => d.id)).toEqual(["1", "2"]);
    expect(filterDoctors(doctors, criteria({ departmentId: "dept-math" }), csOnly)).toEqual([]);
  });

  it("بحث بالاسم وتصفية درجة وحالة", () => {
    expect(filterDoctors(doctors, criteria({ search: "أحمد" }), all).map((d) => d.id)).toEqual([
      "1",
    ]);
    expect(filterDoctors(doctors, criteria({ degree: "دكتوراه" }), all).map((d) => d.id)).toEqual([
      "2",
      "4",
    ]);
    expect(filterDoctors(doctors, criteria({ status: "suspended" }), all).map((d) => d.id)).toEqual(
      ["2"],
    );
  });

  it("فرز بالقسم يضع بلا قسم أخيرًا في الاتجاهين، وفرز الاسم يعكس", () => {
    const byDept = sortDoctors(doctors, "department", "asc").map((d) => d.id);
    expect(byDept[byDept.length - 1]).toBe("4");
    const byDeptDesc = sortDoctors(doctors, "department", "desc").map((d) => d.id);
    expect(byDeptDesc[byDeptDesc.length - 1]).toBe("4");
    const byName = sortDoctors(doctors, "name", "asc").map((d) => d.id);
    const byNameDesc = sortDoctors(doctors, "name", "desc").map((d) => d.id);
    expect(byNameDesc).toEqual([...byName].reverse());
  });

  it("درجات الفلتر من داخل النطاق فقط", () => {
    expect(collectDegrees(doctors, csOnly)).toEqual(["أستاذ مشارك", "دكتوراه"]);
    expect(collectDegrees(doctors, all)).toContain("أستاذ");
  });

  it("parseListCriteria يتجاهل حالة/فرزًا غير معروفين", () => {
    const parsed = parseListCriteria(
      new URLSearchParams("search=أحمد&status=deleted&sort=salary&dir=sideways"),
    );
    expect(parsed).toEqual({
      search: "أحمد",
      departmentId: undefined,
      degree: undefined,
      status: undefined,
      sort: "name",
      direction: "asc",
    });
  });
});

describe("تحقق المدخلات بأخطاء حقول", () => {
  it("الحقول الناقصة والبريد الخاطئ تصل كلها دفعة واحدة", () => {
    const { input, details } = validateDoctorInput({ fullName: "أحمد", email: "not-an-email" });
    expect(input).toBeNull();
    expect(details.map((d) => d.field).sort()).toEqual([
      "academicDegree",
      "departmentId",
      "email",
      "employeeNumber",
      "specialization",
    ]);
  });

  it("مدخل كامل يمرّ مقصوصًا", () => {
    const { input, details } = validateDoctorInput({
      fullName: " أحمد الحداد ",
      employeeNumber: "EMP-9",
      email: "ahmad@uni.edu",
      specialization: "شبكات",
      academicDegree: "دكتوراه",
      departmentId: "dept-cs",
    });
    expect(details).toEqual([]);
    expect(input?.fullName).toBe("أحمد الحداد");
  });

  it("تغيير الحالة: إيقاف/تفعيل فقط وبسبب — inactive مرفوض من الشاشة", () => {
    expect(validateStatusChange({ status: "suspended", reason: "قرار إداري" }).details).toEqual([]);
    expect(validateStatusChange({ status: "inactive", reason: "حذف" }).status).toBeNull();
    expect(validateStatusChange({ status: "active" }).details.map((d) => d.field)).toEqual([
      "reason",
    ]);
  });

  it("تعارضات الفرادة تُربط بحقلها", () => {
    expect(conflictFieldDetails("الرقم الوظيفي مستخدم لدكتور آخر")[0].field).toBe("employeeNumber");
    expect(conflictFieldDetails("البريد الرسمي مستخدم لدكتور آخر")[0].field).toBe("email");
    expect(conflictFieldDetails("تعارض آخر")).toEqual([]);
  });
});

describe("الملف المصغر", () => {
  const course = (partial: Partial<InstructorCourse>): InstructorCourse => ({
    assignmentId: "asg-1",
    courseId: "course-1",
    courseCode: "CS101",
    courseTitle: "شبكات",
    sectionId: "sec-1",
    sectionCode: "A",
    termId: "term-1",
    termName: "الفصل الحالي",
    termStartDate: "2026-09-01",
    status: "active",
    isCurrentTerm: true,
    ...partial,
  });

  it("مقررات الفصل الحالي النشطة فقط", () => {
    const courses = [
      course({ assignmentId: "a" }),
      course({ assignmentId: "b", isCurrentTerm: false }),
      course({ assignmentId: "c", status: "cancelled" }),
    ];
    expect(currentTermCourses(courses).map((c) => c.assignmentId)).toEqual(["a"]);
  });

  it("عدّ الطلاب بلا تكرار عبر الشعب ودون المنسحبين", () => {
    const counts = countStudents(
      [
        { studentId: "s1", sectionId: "sec-1", status: "active" },
        { studentId: "s2", sectionId: "sec-1", status: "active" },
        { studentId: "s1", sectionId: "sec-2", status: "active" },
        { studentId: "s3", sectionId: "sec-1", status: "withdrawn" },
        { studentId: "s9", sectionId: "sec-other", status: "active" },
      ],
      ["sec-1", "sec-2"],
    );
    expect(counts.perSection).toEqual({ "sec-1": 2, "sec-2": 1 });
    expect(counts.total).toBe(2);
  });

  it("تسميات حالة حساب الدخول", () => {
    expect(loginStatusLabel("active")).toContain("مفعّل");
    expect(loginStatusLabel("pending")).toContain("بانتظار التفعيل");
    expect(loginStatusLabel(null)).toContain("لا حساب");
  });
});
