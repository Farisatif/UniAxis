/**
 * تعريفات موارد الواجهة البرمجية — مهمة Zeref «إنشاء API Endpoints»
 * (24 ديسمبر 2026، حصة عبدالرحمن الوصابي 1,875 — مشتركة مع Abduisalam nasser).
 *
 * النطاق حرفيًا من نص المهمة الحي: نقاط قراءة وإنشاء وتعديل وحذف
 * للأقسام والمقررات والشعب والطلاب والمستخدمين، مع التحقق من المدخلات
 * ورفض الناقص وردود نجاح وخطأ موحدة ومعالجة المعرفات غير الموجودة.
 * لا شاشات واجهة ولا تعديل على مخطط قاعدة البيانات.
 *
 * أسماء الحقول حسب وثيقة SRS (§5.3.2 البيانات الأكاديمية):
 * - Student: id, user_id, student_number, academic_status
 * - Course: id, department_id, course_code, title, credit_hours
 * - CourseSection: id, course_id, term_id, section_code, status
 * وحيث يختلف اسم عمود الجدول الفعلي عن اسم SRS (courses.code/name
 * من نموذج «المقررات» supabase/11_courses_model.sql) يُترجم عبر
 * column دون تغيير المخطط.
 */

export type FieldType = "string" | "number" | "enum" | "email";

export interface ResourceField {
  /** اسم الحقل في الواجهة البرمجية (حسب SRS). */
  name: string;
  /** اسم العمود في الجدول الفعلي إن اختلف عن name. */
  column?: string;
  type: FieldType;
  required?: boolean;
  /** قيم مسموحة لحقول enum. */
  values?: readonly string[];
  min?: number;
  max?: number;
  /** عمود قد لا يوجد حيًا بعد؛ المستودع يتراجع بدونه عند غيابه. */
  optionalColumn?: boolean;
  /** رسالة عربية عند غياب الحقل المطلوب أو فساده. */
  label: string;
}

export interface ResourceSpec {
  /** مقطع المسار: /api/<path> */
  path: string;
  /** اسم الجدول الفعلي في Supabase. */
  table: string;
  /** اسم المورد بالعربية لرسائل الخطأ. */
  label: string;
  fields: readonly ResourceField[];
}

export const RESOURCE_SPECS: readonly ResourceSpec[] = [
  {
    path: "departments",
    table: "academic_departments",
    label: "القسم",
    fields: [
      { name: "code", type: "string", required: true, label: "رمز القسم" },
      { name: "name", type: "string", required: true, label: "اسم القسم" },
      {
        name: "status",
        type: "enum",
        values: ["active", "inactive"],
        label: "حالة القسم",
      },
    ],
  },
  {
    path: "courses",
    table: "courses",
    label: "المقرر",
    fields: [
      { name: "department_id", type: "string", required: true, label: "القسم" },
      {
        name: "course_code",
        column: "code",
        type: "string",
        required: true,
        label: "رمز المقرر",
      },
      { name: "title", column: "name", type: "string", required: true, label: "اسم المقرر" },
      {
        name: "credit_hours",
        type: "number",
        required: true,
        min: 1,
        max: 6,
        label: "الساعات المعتمدة",
      },
      {
        name: "status",
        type: "enum",
        values: ["active", "suspended"],
        label: "حالة المقرر",
      },
    ],
  },
  {
    path: "sections",
    table: "course_sections",
    label: "الشعبة",
    fields: [
      { name: "course_id", type: "string", required: true, label: "المقرر" },
      { name: "term_id", type: "string", label: "الفصل الدراسي" },
      { name: "section_code", type: "string", required: true, label: "رمز الشعبة" },
      {
        name: "capacity",
        type: "number",
        min: 1,
        max: 1000,
        optionalColumn: true,
        label: "الطاقة الاستيعابية",
      },
      {
        name: "status",
        type: "enum",
        values: ["active", "suspended", "completed"],
        label: "حالة الشعبة",
      },
    ],
  },
  {
    // إدارة التسجيل الأكاديمي (قضية GitHub #32): تسجيل طالب في شعبة
    // فوق جدول student_enrollments القائم — لا جدول جديد ولا تغيير
    // مخطط. قيم الحالة من نوع enrollment_status في ملفات supabase/.
    path: "registrations",
    table: "student_enrollments",
    label: "التسجيل",
    fields: [
      { name: "student_id", type: "string", required: true, label: "الطالب" },
      { name: "section_id", type: "string", required: true, label: "الشعبة" },
      {
        name: "status",
        type: "enum",
        values: ["enrolled", "withdrawn", "completed", "cancelled"],
        label: "حالة التسجيل",
      },
      { name: "enrolled_at", type: "string", label: "تاريخ التسجيل" },
    ],
  },
  {
    path: "students",
    table: "students",
    label: "الطالب",
    fields: [
      { name: "user_id", type: "string", label: "حساب المستخدم" },
      {
        name: "student_number",
        type: "string",
        required: true,
        label: "الرقم الجامعي",
      },
      {
        name: "academic_status",
        type: "enum",
        values: ["active", "suspended", "withdrawn", "graduated"],
        label: "الحالة الأكاديمية",
      },
    ],
  },
  {
    path: "users",
    table: "users",
    label: "المستخدم",
    // password_hash لا يظهر في الواجهة أبدًا: لا قراءة ولا كتابة من هنا.
    fields: [
      { name: "full_name", type: "string", required: true, label: "الاسم الكامل" },
      { name: "email", type: "email", required: true, label: "البريد الإلكتروني" },
      {
        name: "status",
        type: "enum",
        values: ["active", "disabled"],
        label: "حالة الحساب",
      },
    ],
  },
];

export function specByPath(path: string): ResourceSpec {
  const spec = RESOURCE_SPECS.find((s) => s.path === path);
  if (!spec) throw new Error(`مورد غير معروف: ${path}`);
  return spec;
}

/** أعمدة الجدول التي تُقرأ وتُكتب (قائمة بيضاء — لا تسريب لأعمدة حساسة). */
export function specColumns(spec: ResourceSpec): string[] {
  return ["id", ...spec.fields.map((f) => f.column ?? f.name)];
}
