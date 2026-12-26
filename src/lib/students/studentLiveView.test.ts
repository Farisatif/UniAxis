import { describe, expect, it } from "vitest";
import { filterLiveStudents, joinStudentsWithUsers, liveStudentsOverview } from "./studentLiveView";

/** نموذج عرض الطلاب الحي: ربط بالحساب، بحث/فلترة، وملخص الحالات. */
describe("studentLiveView", () => {
  const students = [
    { id: "s1", user_id: "u1", student_number: "2024001", academic_status: "active" },
    { id: "s2", user_id: null, student_number: "2024002", academic_status: "suspended" },
    { id: "s3", user_id: "missing", student_number: "2024003", academic_status: "graduated" },
  ];
  const users = [{ id: "u1", full_name: "طالب أول", email: "one@example.com" }];

  it("يربط الطالب بحسابه ويترك غير المرتبط بلا اسم مختلق", () => {
    const rows = joinStudentsWithUsers(students, users);
    expect(rows[0]).toMatchObject({ full_name: "طالب أول", email: "one@example.com" });
    expect(rows[1].full_name).toBeNull();
    expect(rows[2].full_name).toBeNull();
    expect(rows[1].status_label).toBe("موقوف");
  });

  it("يبحث بالرقم والاسم ويفلتر بالحالة", () => {
    const rows = joinStudentsWithUsers(students, users);
    expect(filterLiveStudents(rows, { query: "2024002" }).map((r) => r.id)).toEqual(["s2"]);
    expect(filterLiveStudents(rows, { query: "طالب" }).map((r) => r.id)).toEqual(["s1"]);
    expect(filterLiveStudents(rows, { academic_status: "graduated" }).map((r) => r.id)).toEqual([
      "s3",
    ]);
  });

  it("يحسب الإجمالي وتوزيع الحالات من الصفوف الحية", () => {
    const overview = liveStudentsOverview(joinStudentsWithUsers(students, users));
    expect(overview.total).toBe(3);
    expect(overview.byStatus).toMatchObject({ active: 1, suspended: 1, graduated: 1 });
  });
});
