/**
 * إشعارات الاختبارات الداخلية — بنود 3.3/3.4.
 * عند نشر اختبار (حالة scheduled) أو تعديله يُنشأ إشعار في جدول
 * notifications القائم (recipient_id/type/title/body/created_at —
 * نفس بنية departmentIsolationAudit) لكل طالب مسجل مفعّل في شعبة
 * الاختبار وللدكتور المسند إن عُرف حسابه. واختبار ناقص الجدولة
 * (بلا قاعة/دكتور/درجة أو مسودة) يُنبَّه به مديرو النظام.
 * أفضل جهد: فشل الإشعار لا يُفشل كتابة الاختبار الناجحة.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminClient } from "@/lib/supabase/admin";
import { examTypeLabel, type ApiExam } from "./examView";

type Row = Record<string, unknown>;
const strings = (rows: Row[], key: string) =>
  rows.map((r) => r[key]).filter((v): v is string => typeof v === "string");

export interface ExamNotificationRow {
  recipient_id: string;
  type: string;
  title: string;
  body: string;
  created_at: string;
}

/** بناء صفوف إشعارات نشر/تعديل اختبار (نقي قابل للاختبار). */
export function buildExamNotifications(
  exam: Pick<ApiExam, "title" | "starts_at" | "ends_at">,
  recipientIds: readonly string[],
  kind: "published" | "updated",
  at: string,
): ExamNotificationRow[] {
  const derived = examTypeLabel(exam.title);
  const label = derived === "—" ? exam.title : derived;
  return [...new Set(recipientIds)].map((recipientId) => ({
    recipient_id: recipientId,
    type: kind === "published" ? "exam_published" : "exam_updated",
    title: kind === "published" ? `نُشر اختبار ${label}` : `عُدّل اختبار ${label}`,
    body: `الاختبار ${label} من ${exam.starts_at} إلى ${exam.ends_at}. راجع جدول الاختبارات.`,
    created_at: at,
  }));
}

/** أسباب نقص جدولة من صف الاختبار الخام لتنبيه الإدارة. */
export function examRowIncompleteReasons(row: Row): string[] {
  if (row.status === "cancelled" || row.status === "completed") return [];
  const reasons: string[] = [];
  if (!row.room_id) reasons.push("بلا قاعة (أو بلا توزيع قاعات)");
  if (!row.instructor_id) reasons.push("بلا دكتور");
  if (row.total_score == null) reasons.push("بلا درجة كلية");
  if (row.status === "draft") reasons.push("مسودة غير منشورة");
  return reasons;
}

async function adminUserIds(client: SupabaseClient): Promise<string[]> {
  const roles = await client.from("roles").select("id").eq("name", "admin");
  if (roles.error) throw roles.error;
  const roleIds = strings((roles.data ?? []) as Row[], "id");
  if (!roleIds.length) return [];
  const links = await client.from("user_roles").select("user_id").in("role_id", roleIds);
  if (links.error) throw links.error;
  return [...new Set(strings((links.data ?? []) as Row[], "user_id"))];
}

/** حسابات الطلاب المسجلين مفعّلًا في الشعبة + حساب الدكتور المسند. */
async function examRecipientIds(client: SupabaseClient, row: Row): Promise<string[]> {
  const recipients: string[] = [];
  const enrollments = await client
    .from("student_enrollments")
    .select("student_id")
    .eq("section_id", row.section_id)
    .eq("status", "enrolled");
  if (!enrollments.error) {
    const studentIds = strings((enrollments.data ?? []) as Row[], "student_id");
    if (studentIds.length) {
      const students = await client.from("students").select("user_id").in("id", studentIds);
      if (!students.error) recipients.push(...strings((students.data ?? []) as Row[], "user_id"));
    }
  }
  if (typeof row.instructor_id === "string" && row.instructor_id) {
    const instructor = await client
      .from("instructors")
      .select("user_id")
      .eq("id", row.instructor_id)
      .maybeSingle();
    const userId = (instructor.data as Row | null)?.user_id;
    if (!instructor.error && typeof userId === "string") recipients.push(userId);
  }
  return [...new Set(recipients)];
}

/**
 * خطاف afterWrite لمسارات /api/exams: إشعار نشر/تعديل للمشمولين،
 * وتنبيه إدارة عند نقص الجدولة. الحذف لا إشعار له.
 */
export function createExamNotifyHook(client: () => SupabaseClient = getAdminClient) {
  return async (event: { verb: "created" | "updated" | "deleted"; row: Row }) => {
    if (event.verb === "deleted") return;
    const supabase = client();
    const at = new Date().toISOString();
    const rows: ExamNotificationRow[] = [];
    if (event.row.status === "scheduled") {
      const recipients = await examRecipientIds(supabase, event.row);
      rows.push(
        ...buildExamNotifications(
          event.row as unknown as ApiExam,
          recipients,
          event.verb === "created" ? "published" : "updated",
          at,
        ),
      );
    }
    const incomplete = examRowIncompleteReasons(event.row);
    if (incomplete.length) {
      const admins = await adminUserIds(supabase);
      rows.push(
        ...admins.map((recipientId) => ({
          recipient_id: recipientId,
          type: "exam_incomplete_schedule",
          title: "اختبار ناقص الجدولة",
          body: `اختبار يبدأ ${String(event.row.starts_at ?? "")} ناقص: ${incomplete.join("، ")}.`,
          created_at: at,
        })),
      );
    }
    if (!rows.length) return;
    const inserted = await supabase.from("notifications").insert(rows);
    if (inserted.error) throw inserted.error;
  };
}

export const notifyExamChange = createExamNotifyHook();
