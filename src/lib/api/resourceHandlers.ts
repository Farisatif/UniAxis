/**
 * معالجات نقاط نهاية الموارد — مهمة «إنشاء API Endpoints».
 *
 * مصنع معالجات واحد لكل الموارد الأساسية (أقسام/مقررات/شعب/طلاب/
 * مستخدمون): قراءة قائمة وعنصر، إنشاء، تعديل (PUT كامل وPATCH جزئي)،
 * حذف — بالغلاف الموحد المعتمد في المشروع (مهمة 3.4.3):
 * نجاح { success, code, message, data, meta } وخطأ
 * { success:false, error:{ code, httpStatus, message, details? }, requestId }.
 * التحقق من المدخلات يرفض الناقص بـ422 وتفاصيل لكل حقل، والمعرف
 * غير الموجود 404، والجسم غير الصالح JSON ‏400.
 */
import type { NextRequest } from "next/server";
import {
  badRequest,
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
import type { ResourceRepository } from "./resourceRepository";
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

/**
 * بناء معالجات مورد واحد فوق مستودع قابل للحقن ومخوِّل قابل للحقن
 * (الافتراضي: بوابة المصادقة والأدوار الحية في authorize.ts).
 */
export function createResourceHandlers(
  spec: ResourceSpec,
  repository: ResourceRepository,
  authorize: Authorize = authorizeResource,
): ResourceHandlers {
  // معالجات المجموعة بلا معلمات مسار: تُكيَّف إلى توقيع الغلاف الموحد.
  const wrapCollection =
    (handler: (request: NextRequest) => Promise<Response>) =>
    (request: NextRequest): Promise<Response> =>
      withErrorHandler(handler)(request, { params: Promise.resolve({}) });

  const collection = {
    GET: wrapCollection(async (request: NextRequest) => {
      await authorize(request, "read");
      const rows = await repository.list();
      return successResponse(rows, {
        pagination: { total: rows.length, page: 1, pageSize: rows.length },
      });
    }),
    POST: wrapCollection(async (request: NextRequest) => {
      await authorize(request, "read");
      const body = await readJsonBody(request);
      await authorize(request, "write", operationContext(spec, "create", bodyDepartmentId(body)));
      const values = validateResourceInput(spec, body);
      const created = await repository.insert(values);
      return createdResponse(created);
    }),
  };

  const item = {
    GET: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      await authorize(request, "read");
      const { id } = await context.params;
      const row = await repository.getById(id);
      if (!row) throw notFound(`${spec.label} المطلوب غير موجود.`);
      return successResponse(row);
    }),
    PUT: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      await authorize(request, "read");
      const { id } = await context.params;
      const body = await readJsonBody(request);
      const existing = await repository.getById(id);
      await authorize(
        request,
        "write",
        operationContext(spec, "edit", existing?.department_id, bodyDepartmentId(body)),
      );
      const values = validateResourceInput(spec, body);
      const updated = await repository.update(id, values);
      if (!updated) throw notFound(`${spec.label} المطلوب غير موجود.`);
      return successResponse(updated);
    }),
    PATCH: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      await authorize(request, "read");
      const { id } = await context.params;
      const body = await readJsonBody(request);
      const existing = await repository.getById(id);
      await authorize(
        request,
        "write",
        operationContext(spec, "edit", existing?.department_id, bodyDepartmentId(body)),
      );
      const values = validateResourceInput(spec, body, { partial: true });
      const updated = await repository.update(id, values);
      if (!updated) throw notFound(`${spec.label} المطلوب غير موجود.`);
      return successResponse(updated);
    }),
    DELETE: withErrorHandler(async (request: NextRequest, context: ItemContext) => {
      await authorize(request, "read");
      const { id } = await context.params;
      const existing = await repository.getById(id);
      await authorize(request, "write", operationContext(spec, "delete", existing?.department_id));
      const removed = await repository.remove(id);
      if (!removed) throw notFound(`${spec.label} المطلوب غير موجود.`);
      return noContentResponse();
    }),
  };

  return { collection, item };
}
