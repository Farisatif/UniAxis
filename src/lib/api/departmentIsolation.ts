/**
 * منع الوصول بين الأقسام على مستوى السجل — مهمة Zeref
 * «منع الوصول بين الأقسام» (26 ديسمبر 2026، حصة عبدالرحمن الوصابي
 * 2,500 — مشتركة مع Abduisalam nasser؛ هذا نصف عبدالرحمن).
 *
 * لماذا طبقة تطبيق فوق RLS؟ مسارات الموارد الحية تعمل بعميل
 * service_role (getAdminClient) الذي يتجاوز RLS بتصميم Supabase،
 * فسياسات supabase/06_department_isolation.sql لا تحمي هذا المسار.
 * وحارس العمليات (PR #63) يفحص صلاحية الكتابة ونطاق قسمها حين
 * يُعرف قسم الهدف، لكنه لا يغطي: الجلب والقوائم (قراءة أي مسجل)،
 * والسجلات بلا department_id مباشر (شعبة عبر مقررها، طالب/مستخدم
 * عبر user_departments)، والرفض الموحد الذي لا يؤكد الوجود.
 * هذه الوحدة تسد تلك الفجوات فوق نطاق المستخدم الحي
 * (user_departments) دون تكرار فحص الصلاحية نفسه.
 *
 * قواعد حرفية من نص المهمة:
 * - فحص ملكية القسم عند كل جلب/تعديل/حذف/اعتماد (وتصدير في مصفوفة
 *   الاختبار السلبية)، والمرفق يرث قسم سجله الأب.
 * - الرفض موحد: سجل قسم آخر يرد كما يرد غير الموجود تمامًا (404
 *   بالرسالة نفسها) فلا يؤكد الرد وجود السجل ولا قسمه.
 * - العملية الجماعية تُرفض كلها إن خرج عنصر واحد عن النطاق —
 *   لا تنفيذ جزئي ولا كشف أي العناصر خرج.
 * - كل محاولة مرفوضة تُسجل تدقيقيًا، وتكرارها ينبه مدير النظام
 *   (التنبيه نفسه في departmentIsolationAudit.ts).
 * - الرفض مغلق: مستخدم بلا قسم، أو سجل لا يُعرف قسمه، لا يمر
 *   لغير مدير النظام (النطاق العالمي وحده يتجاوز) — مرآة قاعدة
 *   SQL: صف قسمه NULL لا يمر لغير المدير.
 */
import { notFound } from "@/lib/errors/app-error";

/** عمليات يخضع كلٌّ منها لفحص قسم السجل. */
export type IsolationOperation = "read" | "create" | "edit" | "delete" | "approve" | "export";

/** نطاق أقسام المنفّذ الحي؛ global لمدير النظام وحده. */
export interface ActorScope {
  userId: string;
  roleNames: readonly string[];
  departmentIds: readonly string[];
  global: boolean;
}

export function scopeFromActor(
  userId: string,
  roleNames: readonly string[],
  departmentIds: readonly string[],
): ActorScope {
  return {
    userId,
    roleNames: [...roleNames],
    departmentIds: [...departmentIds],
    global: roleNames.includes("admin"),
  };
}

/**
 * قسم سجل واحد كما اشتقّه recordDepartments.ts.
 * mode=all: كل مرجع قسمي حاضر يجب أن يكون داخل النطاق (مقرر،
 * حجز بقاعة ومحاضرة). mode=any: يكفي تقاطع واحد (شخص عضو في
 * أكثر من قسم — مرآة user_in_my_departments في SQL العزل).
 */
export interface RecordDepartment {
  departmentIds: readonly (string | null | undefined)[];
  mode?: "all" | "any";
}

export interface RecordRef extends RecordDepartment {
  /** اسم المورد/الكيان للتدقيق (courses/students/…). */
  resource: string;
  recordId?: string | null;
}

export type IsolationDenyReason = "other_department" | "no_department" | "unknown_department";

export interface IsolationVerdict {
  allowed: boolean;
  reason: IsolationDenyReason | null;
}

/** قرار نقي بلا آثار جانبية — أساس القوائم والمصفوفة السلبية. */
export function decideRecordAccess(actor: ActorScope, record: RecordDepartment): IsolationVerdict {
  if (actor.global) return { allowed: true, reason: null };
  if (actor.departmentIds.length === 0) return { allowed: false, reason: "no_department" };
  const known = record.departmentIds.filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  if (known.length === 0) return { allowed: false, reason: "unknown_department" };
  const mine = new Set(actor.departmentIds);
  const allowed =
    record.mode === "any" ? known.some((id) => mine.has(id)) : known.every((id) => mine.has(id));
  return allowed ? { allowed: true, reason: null } : { allowed: false, reason: "other_department" };
}

/** تصفية قائمة إلى ما داخل النطاق — الحذف الصامت هنا هو الرفض. */
export function filterVisible<T>(
  actor: ActorScope,
  rows: readonly T[],
  departmentOf: (row: T) => RecordDepartment,
): T[] {
  if (actor.global) return [...rows];
  return rows.filter((row) => decideRecordAccess(actor, departmentOf(row)).allowed);
}

/** حدث محاولة وصول عابرة مرفوضة — يُكتب تدقيقيًا ولا يظهر للمستخدم. */
export interface IsolationDenialEvent {
  at: string;
  userId: string;
  roleNames: readonly string[];
  actorDepartmentIds: readonly string[];
  operation: IsolationOperation;
  resource: string;
  recordId: string | null;
  targetDepartmentIds: readonly string[];
  reason: IsolationDenyReason;
  /** عدد محاولات هذا المستخدم المرفوضة داخل نافذة التكرار. */
  repeatCount: number;
  /** true عند بلوغ عتبة التكرار: نبه مدير النظام. */
  alertAdmin: boolean;
  /** للعملية الجماعية: عدد العناصر الخارجة عن النطاق (لا معرّفاتها). */
  deniedCount?: number;
}

export type IsolationAuditSink = (event: IsolationDenialEvent) => Promise<void> | void;

export interface RepeatTracker {
  record(userId: string): { count: number; alert: boolean };
}

/**
 * عدّاد محاولات مرفوضة لكل مستخدم داخل نافذة زمنية؛ التنبيه مرة
 * واحدة عند بلوغ العتبة لا مع كل محاولة بعدها. الذاكرة هنا عدّاد
 * تنبيه فقط — السجل الدائم هو audit_logs عبر مصرف التدقيق.
 */
export function createRepeatTracker({
  threshold = 3,
  windowMs = 10 * 60_000,
  now = () => Date.now(),
}: { threshold?: number; windowMs?: number; now?: () => number } = {}): RepeatTracker {
  const attempts = new Map<string, number[]>();
  return {
    record(userId: string) {
      const at = now();
      // تنظيف دوري حتى لا تنمو الخريطة بلا حد في عملية طويلة العمر.
      if (attempts.size > 5000) {
        for (const [id, times] of attempts) {
          if (times.every((t) => at - t >= windowMs)) attempts.delete(id);
        }
      }
      const recent = (attempts.get(userId) ?? []).filter((t) => at - t < windowMs);
      recent.push(at);
      attempts.set(userId, recent);
      return { count: recent.length, alert: recent.length === threshold };
    },
  };
}

export interface IsolationGuard {
  /** فحص مع تسجيل الرفض تدقيقيًا؛ لا يرمي. */
  check(
    actor: ActorScope,
    operation: IsolationOperation,
    record: RecordRef,
  ): Promise<IsolationVerdict>;
  /**
   * فحص يرمي الرفض الموحد: 404 برسالة «غير موجود» نفسها التي يرد
   * بها السجل الغائب فعلًا، فلا فرق يميز الحالتين من الخارج.
   */
  assertVisible(
    actor: ActorScope,
    operation: IsolationOperation,
    record: RecordRef,
    label: string,
  ): Promise<void>;
  /**
   * عملية جماعية (اعتماد/تصدير/حذف جماعي): عنصر واحد خارج النطاق
   * يرفض الكل قبل أي تنفيذ، بالرفض الموحد نفسه وبلا كشف العنصر.
   */
  assertBulkVisible(
    actor: ActorScope,
    operation: IsolationOperation,
    records: readonly RecordRef[],
    label: string,
  ): Promise<void>;
  /** المرفق يرث قسم سجله الأب — لا قسم مستقلًا للمرفق. */
  assertAttachmentVisible(
    actor: ActorScope,
    operation: IsolationOperation,
    parent: RecordRef,
  ): Promise<void>;
}

export function createIsolationGuard({
  audit,
  tracker = createRepeatTracker(),
  now = () => new Date(),
}: {
  audit: IsolationAuditSink;
  tracker?: RepeatTracker;
  now?: () => Date;
}): IsolationGuard {
  async function recordDenial(
    actor: ActorScope,
    operation: IsolationOperation,
    record: RecordRef,
    reason: IsolationDenyReason,
    deniedCount?: number,
  ): Promise<void> {
    const repeat = tracker.record(actor.userId);
    try {
      await audit({
        at: now().toISOString(),
        userId: actor.userId,
        roleNames: actor.roleNames,
        actorDepartmentIds: actor.departmentIds,
        operation,
        resource: record.resource,
        recordId: record.recordId ?? null,
        targetDepartmentIds: record.departmentIds.filter(
          (value): value is string => typeof value === "string" && value.length > 0,
        ),
        reason,
        repeatCount: repeat.count,
        alertAdmin: repeat.alert,
        ...(deniedCount === undefined ? {} : { deniedCount }),
      });
    } catch {
      // فشل كتابة التدقيق لا يفتح الباب ولا يغير الرفض الموحد؛
      // المحاولة ما تزال مرفوضة والعدّاد ما يزال يعدّها.
    }
  }

  const guard: IsolationGuard = {
    async check(actor, operation, record) {
      const verdict = decideRecordAccess(actor, record);
      if (!verdict.allowed && verdict.reason) {
        await recordDenial(actor, operation, record, verdict.reason);
      }
      return verdict;
    },
    async assertVisible(actor, operation, record, label) {
      const verdict = await guard.check(actor, operation, record);
      if (!verdict.allowed) throw notFound(`${label} المطلوب غير موجود.`);
    },
    async assertBulkVisible(actor, operation, records, label) {
      const denied = records
        .map((record) => ({ record, verdict: decideRecordAccess(actor, record) }))
        .filter(({ verdict }) => !verdict.allowed);
      if (denied.length === 0) return;
      // حدث تدقيق واحد للعملية الجماعية بعدد الخارجين، لا حدث لكل
      // عنصر يكشف خريطة ما وُجد خارج النطاق.
      const first = denied[0];
      await recordDenial(
        actor,
        operation,
        first.record,
        first.verdict.reason ?? "other_department",
        denied.length,
      );
      throw notFound(`${label} المطلوب غير موجود.`);
    },
    async assertAttachmentVisible(actor, operation, parent) {
      await guard.assertVisible(
        actor,
        operation,
        { ...parent, resource: `${parent.resource}/attachments` },
        "المرفق",
      );
    },
  };
  return guard;
}
