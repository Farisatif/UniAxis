/**
 * حالات التسجيل الأكاديمي — قضية GitHub #32.
 * القيم الأربع من نوع enrollment_status في مخطط قاعدة البيانات
 * القائم (ملفات supabase/)؛ ملف آمن للواجهة الأمامية بلا أي
 * اعتماد خادمي، تستورده الخدمة والشاشة معًا.
 */

export type RegistrationStatus = "enrolled" | "withdrawn" | "completed" | "cancelled";

export const REGISTRATION_STATUSES: RegistrationStatus[] = [
  "enrolled",
  "withdrawn",
  "completed",
  "cancelled",
];

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  enrolled: "مسجّل",
  withdrawn: "منسحب",
  completed: "مكتمل",
  cancelled: "ملغي",
};
