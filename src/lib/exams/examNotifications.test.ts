import { describe, expect, it } from "vitest";
import {
  buildExamNotifications,
  createExamNotifyHook,
  examRowIncompleteReasons,
} from "./examNotifications";

const examRow = {
  id: "e1",
  section_id: "s1",
  title: "اختبار نهائي",
  starts_at: "2027-01-10T10:00:00+03:00",
  ends_at: "2027-01-10T12:00:00+03:00",
  status: "scheduled",
  room_id: "r1",
  instructor_id: "d1",
  total_score: 100,
};

describe("إشعارات الاختبارات", () => {
  it("يبني إشعار نشر وتعديل دون تكرار مستقبِل", () => {
    const rows = buildExamNotifications(examRow as never, ["u1", "u1", "u2"], "published", "t");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ recipient_id: "u1", type: "exam_published" });
    expect(buildExamNotifications(examRow as never, ["u1"], "updated", "t")[0].type).toBe(
      "exam_updated",
    );
  });
  it("أسباب نقص الجدولة", () => {
    expect(examRowIncompleteReasons(examRow)).toEqual([]);
    expect(
      examRowIncompleteReasons({ ...examRow, room_id: null, total_score: null, status: "draft" }),
    ).toEqual(expect.arrayContaining(["بلا قاعة (أو بلا توزيع قاعات)", "بلا درجة كلية"]));
  });
  it("ينشئ إشعارات للطلاب المسجلين والدكتور عند النشر", async () => {
    const inserted: unknown[] = [];
    const table = (name: string) => {
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      chain.select = self;
      chain.eq = self;
      chain.in = self;
      chain.maybeSingle = async () => ({ data: { user_id: "doctor-user" }, error: null });
      chain.insert = async (rows: unknown) => {
        inserted.push(rows);
        return { error: null };
      };
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({
          data:
            name === "student_enrollments"
              ? [{ student_id: "st1" }, { student_id: "st2" }]
              : name === "students"
                ? [{ user_id: "u1" }, { user_id: "u2" }]
                : [],
          error: null,
        });
      return chain;
    };
    const hook = createExamNotifyHook(() => ({ from: table }) as never);
    await hook({ verb: "created", row: examRow });
    const rows = inserted[0] as { recipient_id: string; type: string }[];
    expect(rows.map((r) => r.recipient_id).sort()).toEqual(["doctor-user", "u1", "u2"]);
    expect(rows.every((r) => r.type === "exam_published")).toBe(true);
  });
  it("المسودة الناقصة تنبّه الإدارة فقط", async () => {
    const inserted: { recipient_id: string; type: string }[][] = [];
    const table = (name: string) => {
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      chain.select = self;
      chain.eq = self;
      chain.in = self;
      chain.insert = async (rows: never) => {
        inserted.push(rows);
        return { error: null };
      };
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({
          data: name === "roles" ? [{ id: "role-admin" }] : [{ user_id: "admin-1" }],
          error: null,
        });
      return chain;
    };
    const hook = createExamNotifyHook(() => ({ from: table }) as never);
    await hook({
      verb: "created",
      row: { ...examRow, status: "draft", room_id: null, instructor_id: null, total_score: null },
    });
    expect(inserted[0]).toHaveLength(1);
    expect(inserted[0][0]).toMatchObject({
      recipient_id: "admin-1",
      type: "exam_incomplete_schedule",
    });
  });
});
