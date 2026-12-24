// UniAxis — نموذج الصلاحيات التفصيلي (وحدة × إجراء) مركزيًا
// مهمة Zeref «إدارة الصلاحيات» — 22 ديسمبر 2026
//
// 3.1 النموذج الموثق:
//   - الصلاحية = (وحدة، إجراء) ورمزها النصي `module:action`.
//   - لا صلاحية خارج الكتالوج أدناه (الوحدات والإجراءات المعتمدة فقط)؛
//     أي منح خارج الكتالوج يُرفض، فلا تُنشأ صلاحية خارج SRS دون اعتماد موثق
//     يضيفها إلى الكتالوج أولًا.
//   - الأدوار الخمسة المعتمدة: admin/head/supervisor/doctor/student
//     (السكرتارية مدمجة في المشرف منذ 19 نوفمبر 2026).
//   - النطاق: admin عالمي؛ head/supervisor/doctor مقيدون بقسمهم؛
//     student مقيد بقسمه وبياناته. الاستعلام يعيد النطاق والقسم صراحة.
//   - فصل التنفيذ عن الاعتماد: إجراء `approve` لرئيس القسم فقط؛
//     لا يُمنح للمشرف/الدكتور/الطالب ولا لمدير النظام (لا صلاحيات
//     أكاديمية تلقائية لمدير النظام — قرار معتمد 19 نوفمبر).
// حدود المهمة: لا تحقق فعلي على العمليات (مهمة أخرى)، لا شاشات،
// لا صلاحيات على سجل مفرد.

export const MODULES = Object.freeze([
  "users", // المستخدمون
  "students", // الطلاب
  "doctors", // الدكاترة
  "courses", // المقررات
  "sections", // الشعب
  "schedules", // الجداول
  "attendance", // الحضور
  "halls", // القاعات
  "exams", // الاختبارات
  "voting", // التصويت
  "requests", // الطلبات
  "reports", // التقارير
]);

export const ACTIONS = Object.freeze([
  "view", // عرض
  "create", // إنشاء
  "edit", // تعديل
  "delete", // حذف
  "approve", // اعتماد
  "export", // تصدير
]);

export const ROLES = Object.freeze(["admin", "head", "supervisor", "doctor", "student"]);

export const ROLE_SCOPE = Object.freeze({
  admin: "global",
  head: "department",
  supervisor: "department",
  doctor: "department",
  student: "department",
});

// 3.2 مصفوفة الأدوار × الصلاحيات وفق SRS.
// كل دور: وحدة -> إجراءات مسموحة. غياب الوحدة = لا صلاحية عليها.
export const DEFAULT_MATRIX = Object.freeze({
  admin: Object.freeze({
    users: ["view", "create", "edit", "delete", "export"],
    students: ["view"],
    doctors: ["view"],
    courses: ["view"],
    sections: ["view"],
    schedules: ["view"],
    attendance: ["view"],
    halls: ["view", "create", "edit", "delete"],
    exams: ["view"],
    voting: ["view"],
    requests: ["view"],
    reports: ["view", "export"],
  }),
  head: Object.freeze({
    users: ["view"],
    students: ["view", "export"],
    doctors: ["view", "create", "edit", "export"],
    courses: ["view", "approve", "export"],
    sections: ["view", "approve"],
    schedules: ["view", "approve", "export"],
    attendance: ["view", "approve", "export"],
    halls: ["view"],
    exams: ["view", "approve", "export"],
    voting: ["view", "approve", "export"],
    requests: ["view", "approve", "export"],
    reports: ["view", "export"],
  }),
  // المشرف يشمل مهام السكرتارية المدمجة: تنفيذ وإدخال، بلا اعتماد.
  supervisor: Object.freeze({
    users: ["view"],
    students: ["view", "create", "edit", "delete", "export"],
    doctors: ["view", "create", "edit", "export"],
    courses: ["view", "create", "edit", "delete", "export"],
    sections: ["view", "create", "edit", "delete"],
    schedules: ["view", "create", "edit", "delete", "export"],
    attendance: ["view", "create", "edit", "export"],
    halls: ["view", "create", "edit"],
    exams: ["view", "create", "edit", "export"],
    voting: ["view", "create", "edit", "export"],
    requests: ["view", "create", "edit", "export"],
    reports: ["view", "export"],
  }),
  doctor: Object.freeze({
    students: ["view"],
    courses: ["view"],
    sections: ["view"],
    schedules: ["view"],
    attendance: ["view", "create", "edit", "export"],
    halls: ["view"],
    exams: ["view", "create", "edit"],
    voting: ["view"],
    requests: ["view", "create"],
    reports: ["view"],
  }),
  student: Object.freeze({
    courses: ["view"],
    sections: ["view"],
    schedules: ["view"],
    attendance: ["view"],
    exams: ["view"],
    voting: ["view", "create"],
    requests: ["view", "create"],
  }),
});

const code = (module, action) => `${module}:${action}`;

function assertRole(role) {
  if (!ROLES.includes(role)) throw new Error(`دور غير معروف: ${role}`);
}
function assertPermission(module, action) {
  if (!MODULES.includes(module)) throw new Error(`وحدة خارج الكتالوج المعتمد: ${module}`);
  if (!ACTIONS.includes(action)) throw new Error(`إجراء خارج الكتالوج المعتمد: ${action}`);
}
function assertSeparation(role, action) {
  if (action === "approve" && role !== "head")
    throw new Error("فصل التنفيذ عن الاعتماد: إجراء الاعتماد لرئيس القسم فقط");
}

// 3.3 التخزين والربط بالأدوار + 3.4 خدمة الاستعلام والكاش.
// التخزين هنا في الذاكرة خلف واجهة واضحة (grants/audit) قابلة للربط
// بجداول قاعدة البيانات دون تغيير واجهة الخدمة.
export class PermissionService {
  constructor(matrix = DEFAULT_MATRIX) {
    this.grants = new Map(); // role -> Set<"module:action"> (منع التكرار بنيوي)
    this.auditLog = []; // {actor, at, role, module, action, change}
    this.cache = new Map(); // "role|departmentId" -> نتيجة الاستعلام
    for (const role of ROLES) {
      const set = new Set();
      for (const [module, actions] of Object.entries(matrix[role] ?? {})) {
        for (const action of actions) {
          assertPermission(module, action);
          assertSeparation(role, action);
          set.add(code(module, action));
        }
      }
      this.grants.set(role, set);
    }
  }

  #invalidate() {
    // إبطال فوري شامل عند أي تغيير: السحب/المنح ينعكس في الاستعلام التالي.
    this.cache.clear();
  }

  #record(actor, role, module, action, change) {
    this.auditLog.push({
      actor: actor ?? "system",
      at: new Date().toISOString(),
      role,
      module,
      action,
      change, // "grant" | "revoke"
    });
  }

  // منح دون تعديل كود. يعيد true إن أُضيف فعلًا، false إن كان موجودًا (لا تكرار).
  grant(role, module, action, actor) {
    assertRole(role);
    assertPermission(module, action);
    assertSeparation(role, action);
    const set = this.grants.get(role);
    if (set.has(code(module, action))) return false;
    set.add(code(module, action));
    this.#record(actor, role, module, action, "grant");
    this.#invalidate();
    return true;
  }

  // سحب دون تعديل كود، ينعكس فورًا. يعيد true إن حُذف فعلًا.
  revoke(role, module, action, actor) {
    assertRole(role);
    assertPermission(module, action);
    const set = this.grants.get(role);
    if (!set.delete(code(module, action))) return false;
    this.#record(actor, role, module, action, "revoke");
    this.#invalidate();
    return true;
  }

  has(role, module, action) {
    assertRole(role);
    assertPermission(module, action);
    return this.grants.get(role).has(code(module, action));
  }

  // 3.4 استعلام منظم: صلاحيات مستخدم حسب دوره وقسمه، مع كاش.
  queryUser({ role, departmentId = null } = {}) {
    assertRole(role);
    const scope = ROLE_SCOPE[role];
    if (scope === "department" && !departmentId)
      throw new Error(`الدور ${role} مقيد بقسم: departmentId مطلوب`);
    const key = `${role}|${departmentId ?? ""}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const permissions = {};
    for (const moduleName of MODULES) permissions[moduleName] = [];
    for (const c of this.grants.get(role)) {
      const [moduleName, action] = c.split(":");
      permissions[moduleName].push(action);
    }
    for (const moduleName of MODULES)
      permissions[moduleName].sort((a, b) => ACTIONS.indexOf(a) - ACTIONS.indexOf(b));
    const result = Object.freeze({
      role,
      scope,
      departmentId: scope === "global" ? null : departmentId,
      permissions: Object.freeze(permissions),
      codes: Object.freeze([...this.grants.get(role)].sort()),
    });
    this.cache.set(key, result);
    return result;
  }

  // فحص صلاحية مع عزل الأقسام: المقيد بقسم لا يصل لقسم آخر.
  canAccess({ role, departmentId = null }, module, action, targetDepartmentId) {
    if (!this.has(role, module, action)) return false;
    if (ROLE_SCOPE[role] === "global") return true;
    return Boolean(departmentId) && departmentId === targetDepartmentId;
  }

  // سجل التغييرات (من/متى/ماذا) — نسخة للقراءة فقط.
  audit() {
    return this.auditLog.map((e) => ({ ...e }));
  }
}

export function createPermissionService(matrix) {
  return new PermissionService(matrix);
}

// ─────────────────────────────────────────────────────────────────────────
// ربط قاعدة البيانات (إصلاح إرجاع فارس 22 ديسمبر 2026):
// التخزين في جداول permissions / role_permissions / permission_change_log
// (supabase/09_permissions_model.sql)، لا في الذاكرة. المنح/السحب عبر
// دوال القاعدة grant_permission/revoke_permission التي تمنع التكرار بقيد
// الفرادة وتكتب سجل التغييرات، والسحب ينعكس فورًا بإبطال الكاش.
// query: دالة حقن بصيغة pg ‏(text, params) => Promise<{rows}>،
// تصلح مع عميل Postgres/Supabase دون ربط الخدمة بمكتبة بعينها.
export class DbPermissionRepository {
  constructor(query) {
    if (typeof query !== "function") throw new Error("DbPermissionRepository يحتاج دالة query");
    this.query = query;
  }

  // جميع رموز صلاحيات دور من القاعدة (نموذج وحدة×إجراء فقط).
  async listCodes(role) {
    assertRole(role);
    const { rows } = await this.query(
      `SELECT p.code FROM public.role_permissions rp
       JOIN public.roles r ON r.id = rp.role_id
       JOIN public.permissions p ON p.id = rp.permission_id
       WHERE r.name = $1 AND p.module IS NOT NULL
       ORDER BY p.code`,
      [role],
    );
    return rows.map((r) => r.code);
  }

  // منح في القاعدة دون تعديل كود. true إن أُضيف، false إن كان موجودًا
  // (قيد الفرادة يمنع التكرار، والدالة لا تسجل تغييرًا عندها).
  async grant(role, module, action, actor) {
    assertRole(role);
    assertPermission(module, action);
    assertSeparation(role, action);
    const { rows } = await this.query("SELECT public.grant_permission($1, $2, $3) AS changed", [
      role,
      code(module, action),
      actor ?? "system",
    ]);
    return rows[0]?.changed === true;
  }

  // سحب في القاعدة، ينعكس على الاستعلام التالي فورًا.
  async revoke(role, module, action, actor) {
    assertRole(role);
    assertPermission(module, action);
    const { rows } = await this.query("SELECT public.revoke_permission($1, $2, $3) AS changed", [
      role,
      code(module, action),
      actor ?? "system",
    ]);
    return rows[0]?.changed === true;
  }

  // سجل التغييرات المحفوظ في القاعدة (من/متى/ماذا).
  async audit(limit = 100) {
    const { rows } = await this.query(
      `SELECT actor, role_name AS role, permission_code AS code,
              change, changed_at AS at
       FROM public.permission_change_log
       ORDER BY changed_at DESC, id DESC LIMIT $1`,
      [limit],
    );
    return rows;
  }
}

// خدمة الاستعلام فوق القاعدة مع كاش يُبطَل فورًا عند أي منح/سحب.
export class DbPermissionService {
  constructor(repository) {
    this.repository = repository;
    this.cache = new Map();
  }

  async grant(role, module, action, actor) {
    const changed = await this.repository.grant(role, module, action, actor);
    if (changed) this.cache.clear();
    return changed;
  }

  async revoke(role, module, action, actor) {
    const changed = await this.repository.revoke(role, module, action, actor);
    if (changed) this.cache.clear();
    return changed;
  }

  async queryUser({ role, departmentId = null } = {}) {
    assertRole(role);
    const scope = ROLE_SCOPE[role];
    if (scope === "department" && !departmentId)
      throw new Error(`الدور ${role} مقيد بقسم: departmentId مطلوب`);
    const key = `${role}|${departmentId ?? ""}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const codes = await this.repository.listCodes(role);
    const permissions = {};
    for (const moduleName of MODULES) permissions[moduleName] = [];
    for (const c of codes) {
      const [moduleName, action] = c.split(":");
      if (permissions[moduleName]) permissions[moduleName].push(action);
    }
    for (const moduleName of MODULES)
      permissions[moduleName].sort((a, b) => ACTIONS.indexOf(a) - ACTIONS.indexOf(b));
    const result = Object.freeze({
      role,
      scope,
      departmentId: scope === "global" ? null : departmentId,
      permissions: Object.freeze(permissions),
      codes: Object.freeze([...codes].sort()),
    });
    this.cache.set(key, result);
    return result;
  }

  async audit(limit) {
    return this.repository.audit(limit);
  }
}

export function createDbPermissionService(query) {
  return new DbPermissionService(new DbPermissionRepository(query));
}
