/**
 * معالجات نقاط نهاية الموارد — مهمة «إنشاء API Endpoints».
 *
 * مصنع معالجات واحد لكل الموارد الأساسية (أقسام/مقررات/شعب/طلاب/
 * قاعات/مستخدمون): قراءة قائمة وعنصر، إنشاء، تعديل (PUT كامل وPATCH جزئي)،
 * حذف — بالغلاف الموحد المعتمد في المشروع (مهمة 3.4.3):
 * نجاح { success, code, message, data, meta } وخطأ
 * { success:false, error:{ code, httpStatus, message, details? }, requestId }.
 * التحقق من المدخلات يرفض الناقص بـ422 وتفاصيل لكل حقل، والمعرف
 * غير الموجود 404، والجسم غير الصالح JSON ‏400.
 *
 * عزل الأقسام (مهمة «منع الوصول بين الأقسام» 26 ديسمبر 2026) فوق
 * حارس العمليات: القائمة تُصفّى إلى أقسام المنفّذ، وجلب/تعديل/حذف
 * سجل قسم آخر يرد 404 برسالة غير الموجود نفسها (رفض موحد لا يؤكد
 * الوجود) ويُسجل تدقيقيًا، ومرجع الجسم العابر (شعبة لمقرر قسم آخر،
 * طالب لحساب قسم آخر) يُرفض قبل الكتابة كمرجع غير موجود.
 */
import type { NextRequest } from "next/server";
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import {
  createdResponse,
  noContentResponse,
  successResponse,
  withErrorHandler,
} from "@/lib/errors/error-handler";
import {
  authorizeResource,
  type Authorize,
  type GuardedOperation,
  type OperationContext,
} from "./authorize";
import {
  filterVisible,
  type ActorScope,
  type IsolationGuard,
  type IsolationOperation,
} from "./departmentIsolation";
import { departmentIsolationGuard } from "./departmentIsolationAudit";
import {
  resolveRecordDepartments,
  resolveReferenceDepartment,
  type DepartmentResolver,
  type ReferenceDepartmentResolver,
} from "./recordDepartments";
import { resolveOwnedSectionIds } from "./ownedSections";
import {
  resourceWriteAuditSink,
  type ResourceWriteAction,
  type ResourceWriteAuditSink,
} from "./resourceAudit";
import { decideRoleRead } from "./roleScope";
import type { ResourceRepository, ResourceRow } from "./resourceRepository";
import type { ResourceField, ResourceSpec } from "./resources";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * التحقق من جسم الطلب مقابل تعريف المورد.
 * partial=true للتعديل الجزئي (PATCH): الحقول الغائبة لا تُطلب.
 * يعيد القيم المنظفة (حقول التعريف فقط — أي حقل خارجي يُسقَط،
 * ومنه password_hash إن أُرسل) أو يرمي 422 بتفاصيل كل حقل.
 */
export function validateResourceInput(
  spec: ResourceSpec,
  input: unknown,
  { partial = false }: { partial?: boolean } = {},
): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw badRequest("جسم الطلب يجب أن يكون كائن JSON.");
  }
  const body = input as Record<string, unknown>;
  const details: ValidationDetail[] = [];
  const values: Record<string, unknown> = {};

  for (const field of spec.fields) {
    const raw = body[field.name];
    const missing = raw === undefined || raw === null || (typeof raw === "string" && !raw.trim());
    if (missing) {
      if (field.required && !partial) {
        details.push({
          field: field.name,
          code: "REQUIRED",
          message: `${field.label} مطلوب.`,
        });
      }
      continue;
    }
    const problem = checkField(field, raw);
    if (problem) {
      details.push({ field: field.name, code: problem.code, message: problem.message });
      continue;
    }
    values[field.name] = typeof raw === "string" ? raw.trim() : raw;
  }

  if (details.length > 0) throw validationError(details);
  if (partial && Object.keys(values).length === 0) {
    throw validationError([
      { field: "body", code: "EMPTY", message: "لا توجد حقول صالحة للتعديل." },
    ]);
  }
  return values;
}

function checkField(field: ResourceField, raw: unknown): { code: string; message: string } | null {
  switch (field.type) {
    case "string":
      return typeof raw === "string"
        ? null
        : { code: "INVALID_TYPE", message: `${field.label} يجب أن يكون نصًا.` };
    case "email":
      return typeof raw === "string" && EMAIL_RE.test(raw.trim())
        ? null
        : { code: "INVALID_FORMAT", message: `${field.label} غير صحيح الصيغة.` };
    case "enum":
      return typeof raw === "string" && field.values?.includes(raw)
        ? null
        : {
            code: "INVALID_VALUE",
            message: `${field.label} يجب أن يكون أحد: ${field.values?.join("، ")}.`,
          };
    case "number": {
      if (typeof raw !== "number" || !Number.isFinite(raw)) {
        return { code: "INVALID_TYPE", message: `${field.label} يجب أن يكون رقمًا.` };
      }
      if (field.min !== undefined && raw < field.min) {
        return { code: "OUT_OF_RANGE", message: `${field.label} لا يقل عن ${field.min}.` };
      }
      if (field.max !== undefined && raw > field.max) {
        return { code: "OUT_OF_RANGE", message: `${field.label} لا يزيد عن ${field.max}.` };
      }
      return null;
    }
  }
}

async function readJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw badRequest("جسم الطلب ليس JSON صالحًا.");
  }
}

/** وحدة الكتالوج لكل مورد؛ الأقسام خارج الكتالوج (null = admin فقط). */
const MODULE_BY_PATH: Record<string, string | null> = {
  departments: null,
  courses: "courses",
  sections: "sections",
  students: "students",
  exams: "exams",
  "exam-allocations": "exams",
  // القاعات وحدتها في كتالوج الصلاحيات «halls» (permissionService.mjs).
  rooms: "halls",
  "room-bookings": "halls",
  users: "users",
};

function operationContext(
  spec: ResourceSpec,
  operation: GuardedOperation,
  ...departmentIds: unknown[]
): OperationContext {
  return {
    operation,
    module: MODULE_BY_PATH[spec.path] ?? null,
    targetDepartmentIds: departmentIds.filter(
      (value): value is string => typeof value === "string",
    ),
  };
}

const bodyDepartmentId = (body: unknown): unknown =>
  body !== null && typeof body === "object"
    ? (body as Record<string, unknown>).department_id
    : undefined;

export interface ResourceHandlers {
  collection: {
    GET: (request: NextRequest) => Promise<Response>;
    POST: (request: NextRequest) => Promise<Response>;
  };
  item: {
    GET: (request: NextRequest, context: ItemContext) => Promise<Response>;
    PUT: (request: NextRequest, context: ItemContext) => Promise<Response>;
    PATCH: (request: NextRequest, context: ItemContext) => Promise<Response>;
    DELETE: (request: NextRequest, context: ItemContext) => Promise<Response>;
  };
}

export interface ItemContext {
  params: Promise<{ id: string }>;
}

export interface ResourceHandlerOptions {
  /** حارس عزل الأقسام (الافتراضي: الحي بمصرف تدقيق audit_logs). */
  isolationGuard?: IsolationGuard;
  /** اشتقاق قسم السجلات دفعيًا (الافتراضي: الحي من قاعدة البيانات). */
  resolveDepartments?: DepartmentResolver;
  /** اشتقاق قسم مرجع الجسم قبل الكتابة (الافتراضي: الحي). */
  resolveReference?: ReferenceDepartmentResolver;
  /** شعب الدكتور المسندة (الافتراضي: الحي من instructor_assignments). */
  resolveOwnedSections?: (userId: string) => Promise<readonly string[]>;
  /**
   * حارس قبل الكتابة (تعارض قاعة مثلًا): يعيد رسالة رفض عربية
   * فتُرفض العملية 409 قبل الحفظ، أو null للسماح.
   */
  beforeWrite?: (event: {
    verb: "created" | "updated";
    values: Record<string, unknown>;
    existing: ResourceRow | null;
  }) => Promise<string | null>;
  /** خطاف بعد كتابة ناجحة (إشعارات مثلًا)؛ أفضل جهد لا يُفشل العملية. */
  afterWrite?: (event: {
    verb: "created" | "updated" | "deleted";
    row: ResourceRow;
    actorId: string;
  }) => Promise<void>;
  /**
   * مصرف تدقيق الكتابات الناجحة (الافتراضي: الحي في audit_logs).
   * لا يُستدعى إلا لمورد فعّل auditWrites في تعريفه.
   */
  auditWrite?: ResourceWriteAuditSink;
}

/**
 * بناء معالجات مورد واحد فوق مستودع قابل للحقن ومخوِّل قابل للحقن
 * (الافتراضي: بوابة المصادقة والأدوار الحية في authorize.ts).
 * المخوِّل يعيد نطاق أقسام المنفّذ، وبه تُصفّى القوائم ويُفحص كل
 * سجل قبل جلبه/تعديله/حذفه؛ مدير النظام (النطاق العالمي) وحده
 * يتجاوز، وتعذّر اشتقاق قسم سجل رفض مغلق لا تسريب.
 */
export function createResourceHandlers(
  spec: ResourceSpec,
  repository: ResourceRepository,
  authorize: Authorize = authorizeResource,
  options: ResourceHandlerOptions = {},
): ResourceHandlers {
  const guard = options.isolationGuard ?? departmentIsolationGuard;
  const resolveDepartments = options.resolveDepartments ?? resolveRecordDepartments;
  const resolveReference = options.resolveReference ?? resolveReferenceDepartment;
  const resolveOwnedSections = options.resolveOwnedSections ?? resolveOwnedSectionIds;
  const auditWrite = options.auditWrite ?? resourceWriteAuditSink;

  /**
   * تدقيق كتابة ناجحة أفضل جهد لمورد فعّل auditWrites (rooms):
   * فشل كتابة audit_logs لا يغير نتيجة العملية ولا يفتح ولا يغلق
   * شيئًا — العملية نفسها تمت واجتازت بواباتها قبلها.
   */
  async function auditSuccessfulWrite(
    scope: ActorScope,
    action: ResourceWriteAction,
    recordId: string,
  ): Promise<void> {
    if (!spec.auditWrites) return;
    try {
      await auditWrite({
        actorId: scope.userId,
        resource: spec.path,
        action,
        recordId,
        at: new Date().toISOString(),
      });
    } catch {
      // أفضل جهد: يُبتلع هنا فقط، والنتيجة الناجحة تبقى كما هي.
    }
  }

  async function beforeWrite(
    verb: "created" | "updated",
    values: Record<string, unknown>,
    existing: ResourceRow | null,
  ) {
    if (!options.beforeWrite) return;
    const rejection = await options.beforeWrite({ verb, values, existing });
    if (rejection) throw conflict(rejection);
  }
  async function afterWrite(
    scope: ActorScope,
    verb: "created" | "updated" | "deleted",
    row: ResourceRow,
  ) {
    if (!options.afterWrite) return;
    try {
      await options.afterWrite({ verb, row, actorId: scope.userId });
    } catch {
      // الإشعارات أفضل جهد: لا تُفشل كتابة ناجحة أصلًا.
    }
  }

  /** النطاق الأدق بحسب الدور فوق عزل القسم (roleScope.ts). */
  async function roleFilter(scope: ActorScope, rows: readonly ResourceRow[]) {
    if (scope.global) return [...rows];
    const ownedSectionIds =
      spec.path === "sections" || spec.path === "exams" || spec.path === "exam-allocations"
        ? await resolveOwnedSections(scope.userId)
        : undefined;
    return rows.filter((row) =>
      decideRoleRead({
        roleNames: scope.roleNames,
        userId: scope.userId,
        resource: spec.path,
        row,
        ownedSectionIds,
      }),
    );
  }

  /** اشتقاق أقسام صفوف مع تحويل فشل قاعدة البيانات إلى رفض مغلق. */
  async function departmentsOf(rows: readonly ResourceRow[]) {
    try {
      return await resolveDepartments(spec, rows);
    } catch {
      throw forbidden("تعذّر التحقق من نطاق القسم.");
    }
  }

  /** رفض موحد إن كان السجل القائم خارج أقسام المنفّذ. */
  async function assertRecordVisible(
    scope: ActorScope,
    operation: IsolationOperation,
    row: ResourceRow,
  ): Promise<void> {
    if (scope.global) return;
    const departments = await departmentsOf([row]);
    await guard.assertVisible(
      scope,
      operation,
      {
        resource: spec.path,
        recordId: row.id,
        ...(departments.get(row.id) ?? { departmentIds: [] }),
      },
      spec.label,
    );
  }

  /**
   * مرجع جسم عابر للأقسام (شعبة ← مقرر قسم آخر، طالب ← حساب قسم
   * آخر) يُرفض قبل الكتابة بالرد نفسه لمرجع غير موجود (422
   * REFERENCE_NOT_FOUND كما في ترجمة خطأ FK بالمستودع) فلا يؤكد
   * الرد وجود المرجع ولا قسمه، ويُسجل تدقيقيًا كمحاولة عابرة.
   */
  async function assertReferenceVisible(
    scope: ActorScope,
    operation: IsolationOperation,
    body: unknown,
  ): Promise<void> {
    if (scope.global) return;
    let reference;
    try {
      reference = await resolveReference(spec, body);
    } catch {
      throw forbidden("تعذّر التحقق من نطاق القسم.");
    }
    if (!reference) return;
    const verdict = await guard.check(scope, operation, {
      resource: spec.path,
      ...reference,
    });
    if (!verdict.allowed) {
      throw validationError([
        {
          field: "reference",
          code: "REFERENCE_NOT_FOUND",
          message: "أحد المراجع المرسلة (قسم/مقرر/مستخدم) غير موجود.",
        },
      ]);
    }
  }

  // معالجات المجموعة بلا معلمات مسار: تُكيَّف إلى توقيع الغلاف الموحد.
  const wrapCollection =
    (handler: (request: NextRequest) => Promise<Response>) =>
    (request: NextRequest): Promise<Response> =>
      withErrorHandler(handler)(request, { params: Promise.resolve({}) });

  const collection = {
    GET: wrapCollection(async (request: NextRequest) => {
      const scope = await authorize(request, "read");
      const rows = await repository.list();
      // القائمة داخل أقسام المنفّذ فقط؛ سجل قسم آخر لا يظهر أصلًا
      // ولا يدخل في العدد، فلا يتسرب حتى وجوده أو حجمه.
      const departments = scope.global ? null : await departmentsOf(rows);
      const deptVisible = departments
        ? filterVisible(scope, rows, (row) => departments.get(row.id) ?? { departmentIds: [] })
        : rows;
      const roleVisible = await roleFilter(scope, deptVisible);
      // بحث وتصفية دقيقة بمعلمات الاستعلام بعد العزل والنطاق.
      const params = new URL(request.url).searchParams;
      const needle = params.get("q")?.trim().toLowerCase();
      const visible = roleVisible.filter((row) => {
        for (const field of spec.fields) {
          const wanted = params.get(field.name);
          if (wanted !== null && String(row[field.name] ?? "") !== wanted) return false;
        }
        if (!needle) return true;
        return Object.values(row).some(
          (v) => typeof v === "string" && v.toLowerCase().includes(needle),
        );
      });
      return successResponse(visible, {
        pagination: { total: visible.length, page: 1, pageSize: visible.length },
      });
    }),
    POST: wrapCollection(async (request: NextRequest) => {
      const scope = await authorize(request, "read");
      const body = await readJsonBody(request);
      await assertReferenceVisible(scope, "create", body);
      await authorize(request, "write", operationContext(spec, "create", bodyDepartmentId(body)));
      const values = validateResourceInput(spec, body);
      await beforeWrite("created", values, null);
      const created = await repository.insert(values);
      await auditSuccessfulWrite(scope, "created", created.id);
      await afterWrite(scope, "created", created);
      return createdResponse(created);
    }),
  };

  const item = {
    GET: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const row = await repository.getById(id);
      if (!row) throw notFound(`${spec.label} المطلوب غير موجود.`);
      await assertRecordVisible(scope, "read", row);
      if ((await roleFilter(scope, [row])).length === 0) {
        throw notFound(`${spec.label} المطلوب غير موجود.`);
      }
      return successResponse(row);
    }),
    PUT: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const body = await readJsonBody(request);
      const existing = await repository.getById(id);
      if (existing) {
        await assertRecordVisible(scope, "edit", existing);
        await assertReferenceVisible(scope, "edit", body);
      }
      await authorize(
        request,
        "write",
        operationContext(spec, "edit", existing?.department_id, bodyDepartmentId(body)),
      );
      const values = validateResourceInput(spec, body);
      await beforeWrite("updated", values, existing);
      const updated = await repository.update(id, values);
      if (!updated) throw notFound(`${spec.label} المطلوب غير موجود.`);
      await auditSuccessfulWrite(scope, "updated", updated.id);
      await afterWrite(scope, "updated", updated);
      return successResponse(updated);
    }),
    PATCH: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const body = await readJsonBody(request);
      const existing = await repository.getById(id);
      if (existing) {
        await assertRecordVisible(scope, "edit", existing);
        await assertReferenceVisible(scope, "edit", body);
      }
      await authorize(
        request,
        "write",
        operationContext(spec, "edit", existing?.department_id, bodyDepartmentId(body)),
      );
      const values = validateResourceInput(spec, body, { partial: true });
      await beforeWrite("updated", values, existing);
      const updated = await repository.update(id, values);
      if (!updated) throw notFound(`${spec.label} المطلوب غير موجود.`);
      await auditSuccessfulWrite(scope, "updated", updated.id);
      await afterWrite(scope, "updated", updated);
      return successResponse(updated);
    }),
    DELETE: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      const scope = await authorize(request, "read");
      const { id } = await context.params;
      const existing = await repository.getById(id);
      if (existing) await assertRecordVisible(scope, "delete", existing);
      await authorize(request, "write", operationContext(spec, "delete", existing?.department_id));
      const removed = await repository.remove(id);
      if (!removed) throw notFound(`${spec.label} المطلوب غير موجود.`);
      await auditSuccessfulWrite(scope, "deleted", id);
      if (existing) await afterWrite(scope, "deleted", existing);
      return noContentResponse();
    }),
  };

  return { collection, item };
}
