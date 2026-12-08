import { describe, expect, it } from "vitest";
import {
  COMPATIBILITY_ISSUES,
  CORE_SCREENS,
  DEVICE_PROFILES,
  DEVICE_SCREEN_MATRIX,
  ROLE_MOBILE_FLOWS,
  auditRepositoryLayoutSources,
  getIssuesBySeverity,
  validateMobileAcceptanceCriteria,
} from "./mobileCompatibility";

describe("توافق واجهات UniAxis مع الهواتف (Mobile Responsive & Touch Audit)", () => {
  it("1. يغطي أحجام الشاشات الثلاثة (صغير، متوسط، كبير) ونظامي iOS و Android وجميع الشاشات الرئيسة السبع", () => {
    const sizeCategories = new Set(DEVICE_PROFILES.map((d) => d.sizeCategory));
    const operatingSystems = new Set(DEVICE_PROFILES.map((d) => d.os));

    expect(sizeCategories).toEqual(new Set(["small", "medium", "large"]));
    expect(operatingSystems).toEqual(new Set(["iOS", "Android"]));
    expect(CORE_SCREENS).toHaveLength(7);
    expect(DEVICE_SCREEN_MATRIX).toHaveLength(DEVICE_PROFILES.length * CORE_SCREENS.length);
  });

  it("2. يتحقق من سلامة العرض والتخطيط وعدم وجود تمرير أفقي قسري أو تداخل في الوضعين العمودي والأفقي", () => {
    for (const cell of DEVICE_SCREEN_MATRIX) {
      expect(cell.noHorizontalOverflow).toBe(true);
      expect(cell.noClippedOrOverlappingElements).toBe(true);
      expect(cell.readableTextWithoutZoom).toBe(true);
      expect(cell.thumbReachableNavigation).toBe(true);
      expect(cell.virtualKeyboardSafeInput).toBe(true);
    }

    const wideTableCells = DEVICE_SCREEN_MATRIX.filter((c) =>
      ["schedule", "attendance", "results"].includes(c.screenId)
    );
    expect(wideTableCells.length).toBe(DEVICE_PROFILES.length * 3);
    for (const cell of wideTableCells) {
      expect(cell.landscapeStatus).toBe("PASS");
    }
  });

  it("3. يفحص ملفات الواجهة الفعلية في المستودع ويتحقق من الشبكة المتجاوبة واتجاه RTL", () => {
    const audit = auditRepositoryLayoutSources();
    expect(audit.dashboardHasResponsiveGrid).toBe(true);
    expect(audit.dashboardHasRtlDirection).toBe(true);
    expect(audit.pwaBannerMobileSafe).toBe(true);
  });

  it("4. يوثق مشكلات التوافق مصنفة بالأثر (مانعة / مزعجة / شكلية) ويؤكد إعادة اختبار المانعة منها", () => {
    expect(COMPATIBILITY_ISSUES.length).toBeGreaterThanOrEqual(4);
    for (const issue of COMPATIBILITY_ISSUES) {
      expect(["مانعة", "مزعجة", "شكلية"]).toContain(issue.severity);
      expect(issue.device.length).toBeGreaterThan(0);
      expect(issue.screen.length).toBeGreaterThan(0);
      expect(issue.descriptionAr.length).toBeGreaterThan(0);
    }

    const blockers = getIssuesBySeverity("مانعة");
    for (const blocker of blockers) {
      expect(blocker.retestStatus).toBe("مُعاد اختباره وناجح");
    }
  });

  it("5. يحقق معايير القبول الثلاثة كاملة وإتمام مهمة كاملة لكل دور دون عوائق مانعة", () => {
    expect(ROLE_MOBILE_FLOWS).toHaveLength(3);
    const acceptance = validateMobileAcceptanceCriteria();
    expect(acceptance.allCoreScreensSafeOnSelectedSizes).toBe(true);
    expect(acceptance.everyRoleCompletesFullTaskWithoutBlocker).toBe(true);
    expect(acceptance.allBlockerIssuesDocumentedAndRetested).toBe(true);
  });
});
