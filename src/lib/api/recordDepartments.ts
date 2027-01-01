/**
 * اشتقاق قسم سجل المورد — مهمة «منع الوصول بين الأقسام»
 * (26 ديسمبر 2026). مرآة دوال الاشتقاق في
 * supabase/06_department_isolation.sql لأن مسار API يعمل بعميل
 * service_role المتجاوز لـRLS:
 * - departments: السجل هو القسم نفسه.
 * - courses/rooms: department_id مباشر.
 * - sections: قسم مقررها (dept_of_section).
 * - students/users: عضوية user_departments (user_in_my_departments)
 *   — تقاطع واحد يكفي، ومن لا عضوية له لا يُعرف قسمه فيُحجب عن
 *   غير المدير حتى يُسند لقسم (ملاحظة SQL الحدّية نفسها).
 * الاشتقاق دفعي للقوائم (استعلام واحد لكل نوع مرجع)، وأي خطأ
 * قاعدة بيانات يُرمى ليتحول عند المستدعي إلى رفض مغلق.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase/admin";
import type { RecordDepartment } from "./departmentIsolation";
import type { ResourceRow } from "./resourceRepository";
import type { ResourceSpec } from "./resources";

export type DepartmentResolver = (
  spec: ResourceSpec,
  rows: readonly ResourceRow[],
) => Promise<Map<string, RecordDepartment>>;

/**
 * قسم مرجع وارد في جسم إنشاء/تعديل (شعبة ← مقررها، طالب ← حسابه)
 * قبل الكتابة، أو null إن لم يحمل الجسم مرجعًا قسميًا أصلًا.
 * مرجع غير موجود يعيد قائمة فارغة فيُرفض كالمرجع العابر تمامًا.
 */
export type ReferenceDepartmentResolver = (
  spec: ResourceSpec,
  body: unknown,
) => Promise<RecordDepartment | null>;

type Row = Record<string, unknown>;

const stringOf = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

async function courseDepartments(
  client: SupabaseClient,
  courseIds: readonly string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (courseIds.length === 0) return out;
  const { data, error } = await client
    .from("courses")
    .select("id,department_id")
    .in("id", [...courseIds]);
  if (error) throw error;
  for (const row of (data ?? []) as Row[]) {
    const id = stringOf(row.id);
    if (id) out.set(id, stringOf(row.department_id));
  }
  return out;
}

async function sectionDepartments(
  client: SupabaseClient,
  sectionIds: readonly string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (sectionIds.length === 0) return out;
  const { data, error } = await client
    .from("course_sections")
    .select("id,course_id")
    .in("id", [...sectionIds]);
  if (error) throw error;
  const courseOf = new Map<string, string | null>();
  for (const row of (data ?? []) as Row[]) {
    const id = stringOf(row.id);
    if (id) courseOf.set(id, stringOf(row.course_id));
  }
  const byCourse = await courseDepartments(client, [
    ...new Set([...courseOf.values()].filter((v): v is string => v !== null)),
  ]);
  for (const [sectionId, courseId] of courseOf) {
    out.set(sectionId, courseId ? (byCourse.get(courseId) ?? null) : null);
  }
  return out;
}

async function roomDepartments(
  client: SupabaseClient,
  roomIds: readonly string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (roomIds.length === 0) return out;
  const { data, error } = await client
    .from("rooms")
    .select("id,department_id")
    .in("id", [...roomIds]);
  if (error) throw error;
  for (const row of (data ?? []) as Row[]) {
    const id = stringOf(row.id);
    if (id) out.set(id, stringOf(row.department_id));
  }
  return out;
}

async function userDepartments(
  client: SupabaseClient,
  userIds: readonly string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (userIds.length === 0) return out;
  const { data, error } = await client
    .from("user_departments")
    .select("user_id,department_id")
    .in("user_id", [...userIds]);
  if (error) throw error;
  for (const row of (data ?? []) as Row[]) {
    const userId = stringOf(row.user_id);
    const departmentId = stringOf(row.department_id);
    if (!userId || !departmentId) continue;
    out.set(userId, [...(out.get(userId) ?? []), departmentId]);
  }
  return out;
}

/** المشتق الحي فوق عميل service_role الخادمي نفسه. */
export function createDepartmentResolver(
  client: () => SupabaseClient = getAdminClient,
): DepartmentResolver {
  return async (spec, rows) => {
    const out = new Map<string, RecordDepartment>();
    switch (spec.path) {
      case "departments":
        for (const row of rows) out.set(row.id, { departmentIds: [row.id] });
        return out;
      case "courses":
      case "rooms":
        for (const row of rows) {
          out.set(row.id, { departmentIds: [stringOf(row.department_id)] });
        }
        return out;
      case "sections": {
        const courseIds = [
          ...new Set(rows.map((row) => stringOf(row.course_id)).filter((id) => id !== null)),
        ] as string[];
        const byCourse = await courseDepartments(client(), courseIds);
        for (const row of rows) {
          const courseId = stringOf(row.course_id);
          out.set(row.id, {
            departmentIds: [courseId ? (byCourse.get(courseId) ?? null) : null],
          });
        }
        return out;
      }
      case "exams":
      case "exam-allocations": {
        const sectionIds = [
          ...new Set(rows.map((row) => stringOf(row.section_id)).filter((id) => id !== null)),
        ] as string[];
        const bySection = await sectionDepartments(client(), sectionIds);
        for (const row of rows) {
          const sectionId = stringOf(row.section_id);
          out.set(row.id, {
            departmentIds: [sectionId ? (bySection.get(sectionId) ?? null) : null],
          });
        }
        return out;
      }
      case "room-bookings": {
        const roomIds = [
          ...new Set(rows.map((row) => stringOf(row.room_id)).filter((id) => id !== null)),
        ] as string[];
        const byRoom = await roomDepartments(client(), roomIds);
        for (const row of rows) {
          const roomId = stringOf(row.room_id);
          out.set(row.id, {
            departmentIds: [roomId ? (byRoom.get(roomId) ?? null) : null],
          });
        }
        return out;
      }
      case "students":
      case "users": {
        const userIdOf = (row: ResourceRow) =>
          spec.path === "users" ? row.id : stringOf(row.user_id);
        const userIds = [...new Set(rows.map(userIdOf).filter((id) => id !== null))] as string[];
        const byUser = await userDepartments(client(), userIds);
        for (const row of rows) {
          const userId = userIdOf(row);
          out.set(row.id, {
            departmentIds: userId ? (byUser.get(userId) ?? []) : [],
            mode: "any",
          });
        }
        return out;
      }
      default:
        // مورد بلا قاعدة اشتقاق معروفة: قسم مجهول يُحجب عن غير
        // المدير (رفض مغلق) بدل افتراض أنه عام.
        for (const row of rows) out.set(row.id, { departmentIds: [] });
        return out;
    }
  };
}

export const resolveRecordDepartments: DepartmentResolver = createDepartmentResolver();

/** المشتق الحي لمرجع الجسم قبل الإنشاء/التعديل. */
export function createReferenceDepartmentResolver(
  client: () => SupabaseClient = getAdminClient,
): ReferenceDepartmentResolver {
  return async (spec, body) => {
    if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
    const fields = body as Record<string, unknown>;
    if (spec.path === "sections") {
      const courseId = stringOf(fields.course_id);
      if (!courseId) return null;
      const byCourse = await courseDepartments(client(), [courseId]);
      return { departmentIds: [byCourse.get(courseId) ?? null] };
    }
    if (spec.path === "exams" || spec.path === "exam-allocations") {
      const sectionId = stringOf(fields.section_id);
      if (!sectionId) return null;
      const bySection = await sectionDepartments(client(), [sectionId]);
      return { departmentIds: [bySection.get(sectionId) ?? null] };
    }
    if (spec.path === "room-bookings") {
      const roomId = stringOf(fields.room_id);
      if (!roomId) return null;
      const byRoom = await roomDepartments(client(), [roomId]);
      return { departmentIds: [byRoom.get(roomId) ?? null] };
    }
    if (spec.path === "students") {
      const userId = stringOf(fields.user_id);
      if (!userId) return null;
      const byUser = await userDepartments(client(), [userId]);
      return { departmentIds: byUser.get(userId) ?? [], mode: "any" };
    }
    // courses/rooms يحملان department_id في الجسم نفسه ويفحصه حارس
    // العمليات (PR #63)؛ departments/users بلا مرجع قسمي في الجسم.
    return null;
  };
}

export const resolveReferenceDepartment: ReferenceDepartmentResolver =
  createReferenceDepartmentResolver();
