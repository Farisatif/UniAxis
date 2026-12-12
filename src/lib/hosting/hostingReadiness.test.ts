import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  ACCEPTANCE_CRITERIA_MATRIX,
  ADMIN_ACCESS_REGISTRY,
  HOSTING_OPTIONS_COMPARISON,
  HOSTING_RUNTIME_REQUIREMENTS,
  PRODUCTION_ENVIRONMENT_SPEC,
  loadHostingReadinessReport,
} from "./hostingConfig";

describe("فحص إعداد وتأمين بيئة الاستضافة الإنتاجية (Hosting Setup) — UniAxis", () => {
  it("1. يتحقق من حصر متطلبات التشغيل ومقارنة خيارات الاستضافة ورفع التوصية للاعتماد (§3.1)", () => {
    expect(HOSTING_RUNTIME_REQUIREMENTS.framework).toContain("Next.js 15");
    expect(HOSTING_OPTIONS_COMPARISON.length).toBeGreaterThanOrEqual(3);

    const selectedPlans = HOSTING_OPTIONS_COMPARISON.filter((o) => o.selected);
    expect(selectedPlans).toHaveLength(1);
    expect(selectedPlans[0].approvalStatus).toBe("PENDING_MANAGER_APPROVAL");
    expect(selectedPlans[0].vcpu).toBeGreaterThanOrEqual(HOSTING_RUNTIME_REQUIREMENTS.minCpuCores);
    expect(selectedPlans[0].ramGb).toBeGreaterThanOrEqual(HOSTING_RUNTIME_REQUIREMENTS.minRamGb);
    expect(selectedPlans[0].storageNvmeGb).toBeGreaterThanOrEqual(
      HOSTING_RUNTIME_REQUIREMENTS.minStorageGb,
    );
  });

  it("2. يثبت توثيق جميع بنود القبول (§5) وتحديد المهمة اللاحقة المسماة لكل بند غير منجز", () => {
    const report = loadHostingReadinessReport();
    expect(ACCEPTANCE_CRITERIA_MATRIX).toHaveLength(6);
    expect(report.acceptanceMatrix).toHaveLength(6);
    for (const item of report.acceptanceMatrix) {
      expect(item.whatWasDoneAr.length).toBeGreaterThan(10);
      expect(item.whatWasNotDoneAr.length).toBeGreaterThan(10);
      expect(item.subsequentNamedTaskAr.length).toBeGreaterThan(5);
    }
  });

  it("3. يتحقق من تخصيص الموارد وخادم الويب Nginx ونجاح فحص HTTP الحي لنقطة /_hosting_ready (§3.3)", () => {
    const report = loadHostingReadinessReport();
    expect(report.resourceChecks.maxUploadBodySizeMb).toBe(25);
    expect(report.resourceChecks.nodeHeapLimitMb).toBe(4096);
    expect(report.resourceChecks.nginxReadinessRouteConfigured).toBe(true);
    expect(report.liveHttpProbeResult.passed).toBe(true);
    expect(report.liveHttpProbeResult.httpStatus).toBe(200);
    expect(fs.existsSync(path.join(process.cwd(), "infra/hosting/nginx-uniaxis.conf"))).toBe(true);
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

  it("5. يثبت الصدق في توثيق بيئة التشغيل المحلية واجتياز جميع فحوصات الجاهزية (§3.5)", () => {
    const report = loadHostingReadinessReport();
    expect(PRODUCTION_ENVIRONMENT_SPEC.environmentName).toBe("production");
    expect(report.executionContext.remoteLiveServerProvisioned).toBe(false);
    expect(report.runtimeCompatible).toBe(true);
    expect(report.readinessProbes).toHaveLength(5);
    for (const probe of report.readinessProbes) {
      expect(probe.passed).toBe(true);
    }
  });
});
