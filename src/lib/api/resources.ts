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
  /**
   * تسجيل الكتابات الناجحة (إنشاء/تعديل/حذف) في audit_logs أفضل جهد
   * (resourceAudit.ts) — فشل التدقيق لا يغير نتيجة العملية. غيابه =
   * لا تدقيق كتابات، كما في الموارد القائمة.
   */
  auditWrites?: boolean;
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
    // الاختبارات (مهمة Zeref «الاختبارات»): البنية الحية المؤكدة
    // 2026-12-30 بعد ترحيل supabase/22_exams_details.sql المشغّل حيًا:
    // id, section_id, title, starts_at, ends_at, status, room_id,
    // instructor_id, total_score, instructions — لا عمود exam_type؛
    // نوع الاختبار يُحفظ ضمن title ويُشتق منه في الواجهة.
    path: "exams",
    table: "exams",
    label: "الاختبار",
    auditWrites: true,
    fields: [
      { name: "section_id", type: "string", required: true, label: "الشعبة" },
      { name: "title", type: "string", required: true, label: "عنوان الاختبار" },
      { name: "starts_at", type: "string", required: true, label: "وقت البدء" },
      { name: "ends_at", type: "string", required: true, label: "وقت الانتهاء" },
      {
        name: "status",
        type: "enum",
        values: ["draft", "scheduled", "completed", "cancelled"],
        label: "حالة الاختبار",
      },
      { name: "room_id", type: "string", label: "القاعة" },
      { name: "instructor_id", type: "string", label: "الدكتور" },
      {
        name: "total_score",
        type: "number",
        min: 1,
        max: 1000,
        label: "الدرجة الكلية",
      },
      { name: "instructions", type: "string", label: "التعليمات" },
    ],
  },
  {
    // توزيع اختبار على أكثر من قاعة (بنود 3.3/3.4): جدول ربط
    // exam_room_allocations بترحيل supabase/23_exam_room_allocations.sql
    // المشغّل حيًا في 2026-12-30؛ section_id مكرر من شعبة الاختبار
    // لعزل الأقسام ونطاق الأدوار دون ربط إضافي. تجاوز السعة مرفوض
    // خادميًا بحارس allocationCapacityGuard وقيد CHECK في الترحيل.
    path: "exam-allocations",
    table: "exam_room_allocations",
    label: "توزيع قاعة الاختبار",
    auditWrites: true,
    fields: [
      { name: "exam_id", type: "string", required: true, label: "الاختبار" },
      { name: "section_id", type: "string", required: true, label: "الشعبة" },
      { name: "room_id", type: "string", required: true, label: "القاعة" },
      {
        name: "allocated_students",
        type: "number",
        required: true,
        min: 1,
        max: 10000,
        label: "الطلاب المخصصون للقاعة",
      },
      {
        name: "room_capacity",
        type: "number",
        min: 1,
        max: 10000,
        label: "سعة القاعة وقت التوزيع",
      },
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
    // القاعات والمعامل — مهمة «القاعات والمعامل» (30 ديسمبر 2026).
    // الجدول الحي public.rooms: id/department_id/code/name/capacity/
    // room_type/status، وأعمدة building/floor/equipment من خدمة
    // القاعات المدموجة (PR #80، ترحيل supabase/22_rooms.sql)؛
    // room_status: active/inactive/maintenance، وroom_type نص حر
    // (classroom في البذرة) فلا enum يقيّده. الأعمدة الثلاثة
    // optionalColumn: إن غابت في بيئة ما يتراجع المستودع للأساسية
    // بدل كسر القائمة (انظر resourceRepository.ts).
    path: "rooms",
    table: "rooms",
    label: "القاعة",
    auditWrites: true,
    fields: [
      { name: "department_id", type: "string", required: true, label: "القسم" },
      { name: "code", type: "string", required: true, label: "رمز القاعة" },
      { name: "name", type: "string", required: true, label: "اسم القاعة" },
      {
        name: "capacity",
        type: "number",
        min: 1,
        max: 10000,
        label: "السعة",
      },
      { name: "room_type", type: "string", label: "نوع القاعة" },
      {
        name: "building",
        type: "string",
        optionalColumn: true,
        label: "المبنى",
      },
      {
        name: "floor",
        type: "number",
        min: -10,
        max: 200,
        optionalColumn: true,
        label: "الطابق",
      },
      {
        name: "equipment",
        type: "string",
        optionalColumn: true,
        label: "التجهيزات",
      },
      {
        name: "status",
        type: "enum",
        values: ["active", "inactive", "maintenance"],
        label: "حالة القاعة",
      },
    ],
  },
  {
    // حجوزات القاعات اليدوية — بنية room_bookings من ملفات supabase:
    // id/room_id/lecture_id/starts_at/ends_at/status/created_by،
    // والحالة room_booking_status: pending/confirmed/rejected.
    path: "room-bookings",
    table: "room_bookings",
    label: "حجز القاعة",
    auditWrites: true,
    fields: [
      { name: "room_id", type: "string", required: true, label: "القاعة" },
      { name: "lecture_id", type: "string", label: "المحاضرة" },
      { name: "starts_at", type: "string", required: true, label: "وقت البداية" },
      { name: "ends_at", type: "string", required: true, label: "وقت النهاية" },
      {
        name: "status",
        type: "enum",
        values: ["pending", "confirmed", "rejected"],
        label: "حالة الحجز",
      },
      { name: "created_by", type: "string", label: "منشئ الحجز" },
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
