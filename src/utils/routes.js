export const ROUTES = {
  // المسارات العامة
  HOME: "/",
  LOGIN: "/login",
  UNAUTHORIZED: "/unauthorized",

  // مسارات لوحة التحكم والعمليات
  DASHBOARD: "/dashboard",
  ACADEMIC: "/dashboard/academic",
  OPERATIONS: "/dashboard/operations",
  ADMIN: "/dashboard/admin",

  // المسارات الديناميكية
  STUDENT_DETAILS: (id) => `/dashboard/students/${id}`,
};