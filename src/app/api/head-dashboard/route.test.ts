import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

/**
 * اختبارات GET /api/head-dashboard: ملخص اللوحة فوق بيانات العرض
 * المحلية الموسومة، وبوابة دور الرئيس، وعزل الأقسام. لا اعتمادات
 * ولا تقارير تفصيلية ولا تصدير من هذا المسار — عرض وروابط فقط.
 */

function request(query = ""): NextRequest {
  return new NextRequest(`http://localhost/api/head-dashboard${query}`);
}

describe("GET /api/head-dashboard", () => {
  it("يعيد ملخص اللوحة موسومًا كبيانات عرض محلية", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.dataSource).toBe("demo-local");
    expect(data.note).toContain("عرض محلية");
    expect(data.dashboard.departmentId).toBe("it");
    expect(data.dashboard.cards).toEqual({
      students: 1,
      doctors: 1,
      courses: 1,
      termSections: 1,
    });
    expect(data.dashboard.attendance).toEqual({ studentsRate: 100, doctorsRate: 100 });
    expect(data.dashboard.pendingRequests.total).toBe(0);
    expect(data.dashboard.schedules).toEqual({ executed: 0, scheduledWeekly: 1 });
    expect(data.dashboard.quickLinks).toHaveLength(4);
    expect(data.dashboard.quickLinks.every((l: { href: string }) => l.href.startsWith("/"))).toBe(
      true,
    );
  });

  it("لا يحمل أي إجراء اعتماد أو تصدير — روابط فقط", async () => {
    const response = await GET(request());
    const data = await response.json();
    const serialized = JSON.stringify(data.dashboard);
    // رابط الطلبات يحمل approver=head فلترًا للتنقل، لا إجراء اعتماد.
    expect(serialized).not.toContain('"action"');
    expect(serialized).not.toContain('"export"');
    expect(data.dashboard.pendingRequests.items).toEqual([]);
  });

  it("غير الرئيس مرفوض 403 من بوابة الخدمة", async () => {
    const response = await GET(request("?role=doctor"));
    expect(response.status).toBe(403);
    const data = await response.json();
    expect(data.success).toBe(false);
    expect(data.message).toContain("رئيس القسم فقط");
  });

  it("قسم آخر لا يرى بيانات قسم تقنية المعلومات", async () => {
    const response = await GET(request("?departmentId=cs"));
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.dashboard.isEmpty).toBe(true);
    expect(data.dashboard.cards).toEqual({
      students: 0,
      doctors: 0,
      courses: 0,
      termSections: 0,
    });
    expect(data.dashboard.attendance.studentsRate).toBeNull();
  });
});
