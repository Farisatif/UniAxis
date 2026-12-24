// UniAxis — إدارة الأقسام الأكاديمية
// نموذج + قائمة/بحث + إنشاء/تعديل + تعيينات + عدّادات + إيقاف/تفعيل + قوائم اختيار نشطة.
// التخزين في الذاكرة خلف واجهة الخدمة؛ لا تنفيذ حي على قاعدة البيانات هنا.

export const DEPARTMENT_STATUS = { ACTIVE: "active", SUSPENDED: "suspended" };

const STATUS_LABELS = { active: "نشط", suspended: "موقوف" };

export function createDepartmentStore(seed = {}) {
  return {
    departments: new Map((seed.departments ?? []).map((d) => [d.id, { ...d }])),
    // المؤهلون للتعيين: { id, name, roles: ["head"|"supervisor"] }
    eligible: new Map((seed.eligible ?? []).map((p) => [p.id, { ...p }])),
    // عدّادات خارجية: sections/students/doctors لكل قسم
    counters: new Map(Object.entries(seed.counters ?? {})),
    seq: seed.seq ?? 1,
  };
}

function fail(message) {
  const e = new Error(message);
  e.code = "VALIDATION";
  throw e;
}

function validateInput(store, input, selfId = null) {
  const name = String(input?.name ?? "").trim();
  const code = String(input?.code ?? "")
    .trim()
    .toUpperCase();
  if (!name) fail("اسم القسم مطلوب.");
  if (!code) fail("رمز القسم مطلوب.");
  for (const d of store.departments.values()) {
    if (d.id !== selfId && d.code.toUpperCase() === code) {
      fail(`رمز القسم «${code}» مستخدم مسبقًا لقسم آخر.`);
    }
  }
  const headId = input.headId ?? null;
  const supervisorId = input.supervisorId ?? null;
  if (headId) {
    const p = store.eligible.get(headId);
    if (!p || !p.roles.includes("head")) fail("رئيس القسم المختار غير مؤهل لهذا المنصب.");
  }
  if (supervisorId) {
    const p = store.eligible.get(supervisorId);
    if (!p || !p.roles.includes("supervisor")) fail("مشرف القسم المختار غير مؤهل لهذا المنصب.");
  }
  return { name, code, description: String(input.description ?? "").trim(), headId, supervisorId };
}

function counts(store, id) {
  const c = store.counters.get(id) ?? {};
  return { sections: c.sections ?? 0, students: c.students ?? 0, doctors: c.doctors ?? 0 };
}

function present(store, d) {
  const head = d.headId ? store.eligible.get(d.headId) : null;
  const sup = d.supervisorId ? store.eligible.get(d.supervisorId) : null;
  return {
    ...d,
    statusLabel: STATUS_LABELS[d.status],
    headName: head?.name ?? null,
    supervisorName: sup?.name ?? null,
    counts: counts(store, d.id),
  };
}

export function listDepartments(store, { query = "" } = {}) {
  const q = String(query).trim().toLowerCase();
  return [...store.departments.values()]
    .filter((d) => !q || d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((d) => present(store, d));
}

export function createDepartment(store, input) {
  const v = validateInput(store, input);
  const d = { id: `dept-${store.seq++}`, ...v, status: DEPARTMENT_STATUS.ACTIVE };
  store.departments.set(d.id, d);
  return present(store, d);
}

export function updateDepartment(store, id, input) {
  const existing = store.departments.get(id);
  if (!existing) fail("القسم غير موجود.");
  const v = validateInput(store, { ...existing, ...input }, id);
  Object.assign(existing, v);
  return present(store, existing);
}

export function getDepartmentSummary(store, id) {
  const d = store.departments.get(id);
  if (!d) fail("القسم غير موجود.");
  const base = present(store, d);
  // روابط بفلاتر جاهزة فقط — لا إدارة شعب/مقررات من هذه الشاشة.
  const f = `departmentId=${encodeURIComponent(id)}`;
  return {
    ...base,
    links: {
      sections: `/sections?${f}`,
      courses: `/courses?${f}`,
      students: `/students?${f}`,
      doctors: `/doctors?${f}`,
    },
  };
}

// إيقاف/تفعيل فقط — لا حذف نهائي.
export function setDepartmentStatus(store, id, status, { confirmed = false } = {}) {
  const d = store.departments.get(id);
  if (!d) fail("القسم غير موجود.");
  if (!Object.values(DEPARTMENT_STATUS).includes(status)) fail("حالة غير صالحة.");
  if (status === DEPARTMENT_STATUS.SUSPENDED && !confirmed) {
    fail("إيقاف القسم يحتاج تأكيدًا: سيختفي من قوائم الاختيار النشطة دون حذف بياناته.");
  }
  d.status = status;
  return present(store, d);
}

// قوائم الاختيار النشطة: الأقسام النشطة فقط.
export function activeDepartmentOptions(store) {
  return listDepartments(store)
    .filter((d) => d.status === DEPARTMENT_STATUS.ACTIVE)
    .map((d) => ({ id: d.id, label: `${d.name} (${d.code})` }));
}

export function eligibleOptions(store, role) {
  return [...store.eligible.values()]
    .filter((p) => p.roles.includes(role))
    .map((p) => ({ id: p.id, label: p.name }));
}
