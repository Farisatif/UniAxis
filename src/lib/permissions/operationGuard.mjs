// UniAxis — التحقق من صلاحية العمليات (وسيط تحقق)
// مهمة Zeref «التحقق من صلاحية العمليات» — 23 ديسمبر 2026
// (حصة عبدالرحمن الوصابي 3,125 — مهمة مشتركة)
//
// يستهلك نموذج الصلاحيات الموجود (permissionService.mjs — مهمة
// «إدارة الصلاحيات»، PR #40) دون تعديل النموذج أو المصادقة:
// يفحص صلاحية الدور (وحدة × إجراء) قبل العملية، ونطاق القسم،
// وملكية البيانات، ويطبق على إنشاء/تعديل/حذف/اعتماد، ويرفض
// رفضًا واضحًا مسجلًا. الحالات الحدية: دور بلا صلاحية، قسم آخر،
// بيانات خارج النطاق (ملكية غيره)، مستخدم بلا قسم، عملية/وحدة
// خارج الكتالوج، اعتماد لغير رئيس القسم (فصل التنفيذ عن الاعتماد
// يفرضه النموذج نفسه، والوسيط يرفض قبل التنفيذ).

import { MODULES, ROLE_SCOPE } from "./permissionService.mjs";

// العمليات الخاضعة للتحقق حرفيًا: إنشاء/تعديل/حذف/اعتماد.
export const GUARDED_OPERATIONS = Object.freeze(["create", "edit", "delete", "approve"]);

export const DENY_REASONS = Object.freeze({
  UNKNOWN_OPERATION: "unknown_operation",
  UNKNOWN_MODULE: "unknown_module",
  NO_PERMISSION: "no_permission",
  NO_DEPARTMENT: "no_department",
  OTHER_DEPARTMENT: "other_department",
  NOT_OWNER: "not_owner",
});

const REASON_MESSAGES = Object.freeze({
  unknown_operation: "عملية خارج نطاق التحقق المعتمد",
  unknown_module: "وحدة خارج كتالوج الصلاحيات المعتمد",
  no_permission: "الدور لا يملك صلاحية هذه العملية على هذه الوحدة",
  no_department: "المستخدم المقيد بقسم بلا قسم محدد",
  other_department: "البيانات تخص قسمًا آخر خارج نطاق المستخدم",
  not_owner: "البيانات ليست ملك المستخدم ولا ضمن نطاق إشرافه",
});

// رفض واضح: خطأ يحمل السبب والعملية والوحدة لتعرضه الطبقة العليا.
export class OperationDeniedError extends Error {
  constructor(reason, { operation, moduleName }) {
    super(`رُفضت العملية: ${REASON_MESSAGES[reason]} (${moduleName}:${operation})`);
    this.name = "OperationDeniedError";
    this.reason = reason;
    this.operation = operation;
    this.module = moduleName;
    this.status = 403;
  }
}

// permissionService: خدمة النموذج الموجود (has/queryUser/canAccess).
// audit: مصفوفة/دالة تسجيل اختيارية؛ الافتراضي سجل داخلي يُقرأ بـ log().
export function createOperationGuard(permissionService, { audit = null } = {}) {
  if (!permissionService || typeof permissionService.has !== "function")
    throw new Error("createOperationGuard يحتاج خدمة صلاحيات النموذج الموجود");
  const denialLog = [];
  const record = (entry) => {
    denialLog.push(entry);
    if (typeof audit === "function") audit(entry);
    else if (Array.isArray(audit)) audit.push(entry);
  };

  // فحص واحد قبل العملية. user: { id, role, departmentId }
  // target: { departmentId, ownerId } للبيانات المستهدفة (عند وجودها).
  // ownership: "own" لبيانات المستخدم نفسه (طالب/دكتور على بياناته)،
  // و"department" لبيانات قسمه بإشرافه (رئيس/مشرف). الافتراضي department
  // للأدوار الإشرافية وown للطالب.
  function check({ user, operation, module: moduleName, target = {}, ownership = null }) {
    const deny = (reason) => {
      record({
        at: new Date().toISOString(),
        userId: user?.id ?? null,
        role: user?.role ?? null,
        userDepartmentId: user?.departmentId ?? null,
        operation,
        module: moduleName,
        targetDepartmentId: target?.departmentId ?? null,
        targetOwnerId: target?.ownerId ?? null,
        reason,
      });
      return { allowed: false, reason, message: REASON_MESSAGES[reason] };
    };

    if (!GUARDED_OPERATIONS.includes(operation)) return deny(DENY_REASONS.UNKNOWN_OPERATION);
    if (!MODULES.includes(moduleName)) return deny(DENY_REASONS.UNKNOWN_MODULE);
    if (!user?.role || !ROLE_SCOPE[user.role]) return deny(DENY_REASONS.NO_PERMISSION);

    // 1) صلاحية الدور على (الوحدة × العملية) من النموذج الموجود.
    let hasPermission = false;
    try {
      hasPermission = permissionService.has(user.role, moduleName, operation);
    } catch {
      hasPermission = false;
    }
    if (!hasPermission) return deny(DENY_REASONS.NO_PERMISSION);

    // 2) نطاق القسم: العالمي (admin) بلا قيد قسم؛ المقيد بقسمه فقط.
    if (ROLE_SCOPE[user.role] !== "global") {
      if (!user.departmentId) return deny(DENY_REASONS.NO_DEPARTMENT);
      if (target?.departmentId && target.departmentId !== user.departmentId)
        return deny(DENY_REASONS.OTHER_DEPARTMENT);
    }

    // 3) ملكية البيانات: وضع own يرفض بيانات غيره حتى داخل قسمه.
    const mode = ownership ?? (user.role === "student" ? "own" : "department");
    if (mode === "own" && target?.ownerId && target.ownerId !== user.id)
      return deny(DENY_REASONS.NOT_OWNER);

    return { allowed: true, reason: null, message: "مسموح" };
  }

  // وسيط تنفيذ: يفحص قبل العملية، وعند الرفض يرمي خطأ واضحًا مسجلًا
  // ولا تُنفَّذ العملية أصلًا.
  async function guard(context, operationFn) {
    const verdict = check(context);
    if (!verdict.allowed)
      throw new OperationDeniedError(verdict.reason, {
        operation: context.operation,
        moduleName: context.module,
      });
    return operationFn();
  }

  // تغليف دالة عملية قائمة بسياق ثابت (وحدة/عملية) واستخراج الهدف.
  function wrap({ operation, module: moduleName, ownership = null, targetOf = () => ({}) }, fn) {
    return async (user, ...args) =>
      guard({ user, operation, module: moduleName, ownership, target: targetOf(...args) }, () =>
        fn(user, ...args),
      );
  }

  return {
    check,
    guard,
    wrap,
    denialLog: () => denialLog.map((e) => ({ ...e })),
  };
}
