import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ACCESS_REGISTRY,
  HOSTING_OPTIONS_COMPARISON,
  HOSTING_RUNTIME_REQUIREMENTS,
  PRODUCTION_ENVIRONMENT_SPEC,
  loadHostingReadinessReport,
} from "./hostingConfig";

describe("فحص إعداد وتأمين بيئة الاستضافة الإنتاجية (Hosting Setup) — UniAxis", () => {
  it("1. يتحقق من حصر متطلبات التشغيل ومقارنة خيارات الاستضافة واختيار الخطة الأنسب (§3.1)", () => {
    expect(HOSTING_RUNTIME_REQUIREMENTS.framework).toContain("Next.js 15");
    expect(HOSTING_OPTIONS_COMPARISON.length).toBeGreaterThanOrEqual(3);

    const selectedPlans = HOSTING_OPTIONS_COMPARISON.filter((o) => o.selected);
    expect(selectedPlans).toHaveLength(1);
    expect(selectedPlans[0].vcpu).toBeGreaterThanOrEqual(HOSTING_RUNTIME_REQUIREMENTS.minCpuCores);
    expect(selectedPlans[0].ramGb).toBeGreaterThanOrEqual(HOSTING_RUNTIME_REQUIREMENTS.minRamGb);
    expect(selectedPlans[0].storageNvmeGb).toBeGreaterThanOrEqual(HOSTING_RUNTIME_REQUIREMENTS.minStorageGb);
  });

  it("2. يثبت عزل بيئة الإنتاج وتحديثات نظام التشغيل وضبط المنطقة الزمنية للجامعة (§3.2)", () => {
    const report = loadHostingReadinessReport();
    expect(PRODUCTION_ENVIRONMENT_SPEC.environmentName).toBe("production");
    expect(PRODUCTION_ENVIRONMENT_SPEC.isolatedFromTestEnvironments).toBe(true);
    expect(PRODUCTION_ENVIRONMENT_SPEC.operatingSystem).toContain("Ubuntu 24.04 LTS");
    expect(PRODUCTION_ENVIRONMENT_SPEC.securityUpdatesEnabled).toBe(true);
    expect(report.resourceChecks.timezoneConfigured).toBe("Asia/Aden");
  });

  it("3. يتحقق من تخصيص الموارد وحدود الذاكرة وحجم الرفع الأقصى وتجهيز خادم الويب Nginx (§3.3)", () => {
    const report = loadHostingReadinessReport();
    expect(report.resourceChecks.maxUploadBodySizeMb).toBe(25);
    expect(report.resourceChecks.nodeHeapLimitMb).toBe(4096);
    expect(report.resourceChecks.nginxReadinessRouteConfigured).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "infra/hosting/nginx-uniaxis.conf"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "infra/hosting/uniaxis-web.service"))).toBe(true);
  });

  it("4. يثبت تأمين الوصول الإداري بمفاتيح SSH فقط وإغلاق المنافذ عبر UFW وحماية الأسرار (§3.4)", () => {
    const report = loadHostingReadinessReport();
    expect(report.securityChecks.rootLoginDisabled).toBe(true);
    expect(report.securityChecks.passwordAuthDisabled).toBe(true);
    expect(report.securityChecks.sshKeyOnlyEnabled).toBe(true);
    expect(report.securityChecks.ufwDefaultDeny).toBe(true);
    expect(report.securityChecks.allowedFirewallPorts).toEqual(["22/tcp", "80/tcp"]);
    expect(report.securityChecks.noPlaintextSecretsInRepo).toBe(true);

    expect(ADMIN_ACCESS_REGISTRY.length).toBeGreaterThanOrEqual(2);
    for (const acc of ADMIN_ACCESS_REGISTRY) {
      expect(acc.authMethod).toBe("SSH_KEY_ONLY");
      expect(acc.passwordLoginDisabled).toBe(true);
    }
  });

  it("5. يثبت اجتياز فحوصات الجاهزية الأولية (§3.5) والالتزام الكامل بحدود المرحلة الحالية (§6)", () => {
    const report = loadHostingReadinessReport();
    expect(report.runtimeCompatible).toBe(true);
    expect(report.readinessProbes).toHaveLength(5);
    for (const probe of report.readinessProbes) {
      expect(probe.passed).toBe(true);
    }

    expect(report.phase6Compliance.appDeployed).toBe(false);
    expect(report.phase6Compliance.databaseConfigured).toBe(false);
    expect(report.phase6Compliance.domainAndSslConfigured).toBe(false);
    expect(report.phase6Compliance.withinApprovedPlanBudget).toBe(true);
    expect(report.phase6Compliance.backupConfigured).toBe(false);
  });
});