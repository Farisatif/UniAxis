import { NextRequest, NextResponse } from "next/server";
import {
  getHeadDashboard,
  HeadDashboardAccessError,
} from "@/lib/headDashboard/headDashboardService.mjs";
import {
  getHeadDashboardStore,
  HEAD_DASHBOARD_DEMO_ACTOR,
} from "@/lib/headDashboard/headDashboardStore";

/**
 * GET /api/head-dashboard — ملخص لوحة رئيس القسم (مهمة Zeref
 * «لوحة رئيس القسم»). عرض تنفيذي وروابط فقط: لا إصدار اعتمادات من
 * اللوحة، ولا تقارير تفصيلية ولا تصدير.
 *
 * حدود بصدق في src/lib/headDashboard/headDashboardStore.ts: البيانات
 * عرض محلية فوق مخزن الخدمة القابل للحقن، والربط الحي بقاعدة
 * البيانات وبهوية الرئيس من جلسة الدخول دين موثق عند تجهيز البيئة.
 * معاملا role/departmentId للتحقق من بوابة الدور وعزل الأقسام في
 * بيانات العرض فقط، وليسا مصادقة.
 */

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const actor = {
    id: HEAD_DASHBOARD_DEMO_ACTOR.id,
    role: params.get("role") ?? HEAD_DASHBOARD_DEMO_ACTOR.role,
    departmentId: params.get("departmentId") ?? HEAD_DASHBOARD_DEMO_ACTOR.departmentId,
  };
  try {
    const dashboard = getHeadDashboard(getHeadDashboardStore(), actor);
    return NextResponse.json({
      success: true,
      dataSource: "demo-local",
      note: "بيانات عرض محلية — الربط الحي بقاعدة البيانات دين موثق عند تجهيز البيئة",
      dashboard,
    });
  } catch (error) {
    if (error instanceof HeadDashboardAccessError) {
      return NextResponse.json({ success: false, message: error.message }, { status: 403 });
    }
    throw error;
  }
}
