import { describe, expect, it, beforeEach } from "vitest";
import { CourseService, CourseServiceError } from "./course.service";

describe("CourseService", () => {
  let service: CourseService;

  beforeEach(() => {
    service = new CourseService();
  });

  it("creates a course and rejects duplicate course codes", () => {
    const created = service.createCourse({
      code: "cs101",
      nameAr: "مقدمة في البرمجة",
      nameEn: "Introduction to Programming",
      creditHours: 3,
      type: "HYBRID",
      ownerDepartmentId: "dept-cs",
      level: 1,
      termIds: ["2026-fall"],
      performedBy: "admin-1",
    });

    expect(created.code).toBe("CS101");
    expect(created.status).toBe("ACTIVE");

    expect(() =>
      service.createCourse({
        code: "CS101",
        nameAr: "برمجة مكررة",
        nameEn: "Duplicate Course",
        creditHours: 3,
        type: "THEORY",
        ownerDepartmentId: "dept-it",
        level: 1,
        performedBy: "admin-1",
      }),
    ).toThrowError(CourseServiceError);
  });

  it("links courses to departments/levels and returns sorted curriculum lists", () => {
    const c2 = service.createCourse({
      code: "CS202",
      nameAr: "تراكيب البيانات",
      nameEn: "Data Structures",
      creditHours: 3,
      type: "HYBRID",
      ownerDepartmentId: "dept-cs",
      level: 2,
      serviceDepartmentIds: ["dept-it"],
      performedBy: "admin-1",
    });

    service.createCourse({
      code: "CS101",
      nameAr: "مقدمة في البرمجة",
      nameEn: "Intro to Programming",
      creditHours: 3,
      type: "THEORY",
      ownerDepartmentId: "dept-cs",
      level: 1,
      performedBy: "admin-1",
    });

    const csCourses = service.getDepartmentCurriculumCourses("dept-cs", false);
    expect(csCourses.map((c) => c.code)).toEqual(["CS101", "CS202"]);

    const itServiceCourses = service.getDepartmentCurriculumCourses("dept-it", true);
    expect(itServiceCourses.some((c) => c.id === c2.id)).toBe(true);
  });

  it("blocks opening new sections when a course is suspended or archived", () => {
    const course = service.createCourse({
      code: "CS301",
      nameAr: "هندسة البرمجيات",
      nameEn: "Software Engineering",
      creditHours: 3,
      type: "THEORY",
      ownerDepartmentId: "dept-cs",
      level: 3,
      performedBy: "admin-1",
    });

    expect(service.canOpenSection(course.id)).toBe(true);

    const impact = service.changeCourseStatus(course.id, "SUSPENDED", "admin-2");
    expect(impact.canOpenNewSections).toBe(false);
    expect(service.canOpenSection(course.id)).toBe(false);

    expect(() =>
      service.attachSectionRecord(course.id, {
        sectionId: "sec-1",
        termId: "2026-spring",
        status: "OPEN",
      }),
    ).toThrowError(CourseServiceError);
  });

  it("prevents deleting a course linked to section records and archives it instead", () => {
    const course = service.createCourse({
      code: "CS401",
      nameAr: "قواعد البيانات المتقدمة",
      nameEn: "Advanced Databases",
      creditHours: 3,
      type: "LAB",
      ownerDepartmentId: "dept-cs",
      level: 4,
      performedBy: "admin-1",
    });

    service.attachSectionRecord(course.id, {
      sectionId: "sec-100",
      termId: "2026-fall",
      status: "OPEN",
    });

    const outcome = service.deleteOrDeactivateCourse(course.id, "admin-1");
    expect(outcome.deleted).toBe(false);
    expect(outcome.course.status).toBe("ARCHIVED");

    const details = service.getCourseDetails(course.id);
    expect(details.existingSectionsCount).toBe(1);
    expect(details.auditLogs.length).toBeGreaterThanOrEqual(2);
  });
});
