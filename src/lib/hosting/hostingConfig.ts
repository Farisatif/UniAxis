import fs from "fs";
import path from "path";

export interface HostingOptionComparison {
  optionId: string;
  platformType: "VPS" | "ManagedCloud";
  providerExample: string;
  vcpu: number;
  ramGb: number;
  storageNvmeGb: number;
  monthlyCostUsd: number;
  technicalSupport: string;
  fitScore: number;
  selected: boolean;
  rationaleAr: string;
}

export interface AdminAccessEntry {
  accountName: string;
  role: string;
  authMethod: "SSH_KEY_ONLY";
  passwordLoginDisabled: boolean;
  sudoPrivileges: string;
  secretStorageLocation: string;
}

export interface Phase6Boundaries {
  appDeployed: false;
  databaseConfigured: false;
  domainAndSslConfigured: false;
  withinApprovedPlanBudget: true;
  backupConfigured: false;
}

export const HOSTING_RUNTIME_REQUIREMENTS = {
  framework: "Next.js 15 (App Router)",
  uiRuntime: "React 19",
  nodeVersionRequired: ">=18.18.0 (Target: Node.js 22 LTS)",
  databaseClient: "Supabase (@supabase/supabase-js ^2.45.0, @supabase/ssr ^0.5.0)",
  expectedLaunchUsers: {
    students: 2500,
    faculty: 180,
    administration: 45,
    peakConcurrentUsers: 350,
  },
  minCpuCores: 4,
  minRamGb: 8,
  minStorageGb: 80,
  maxUploadSizeMb: 25,
} as const;

export const HOSTING_OPTIONS_COMPARISON: HostingOptionComparison[] = [
  {
    optionId: "OPT-VPS-STD",
    platformType: "VPS",
    providerExample: "Dedicated Cloud VPS (4 vCPU / 8 GB RAM / 80 GB NVMe)",
    vcpu: 4,
    ramGb: 8,
    storageNvmeGb: 80,
    monthlyCostUsd: 48,
    technicalSupport: "24/7 Infrastructure SLA + Full Root/SSH Control",
    fitScore: 95,
    selected: true,
    rationaleAr:
      "الخيار الأنسب والأكثر استقراراً وتكلفة لإطلاق الجامعة؛ يتيح عزلاً كاملاً لبيئة الإنتاج، وتحكماً مباشراً في جدار الحماية UFW وحدود الذاكرة والرفع في Nginx ضمن الميزانية المعتمدة.",
  },
  {
    optionId: "OPT-VPS-BASIC",
    platformType: "VPS",
    providerExample: "Entry Cloud VPS (2 vCPU / 4 GB RAM / 50 GB NVMe)",
    vcpu: 2,
    ramGb: 4,
    storageNvmeGb: 50,
    monthlyCostUsd: 24,
    technicalSupport: "24/7 Infrastructure SLA",
    fitScore: 68,
    selected: false,
    rationaleAr:
      "ذاكرة 4 GB غير كافية لعمليات بناء وتشغيل Next.js 15 مع Nginx في أوقات ذروة تسجيل الطلاب والنتائج.",
  },
  {
    optionId: "OPT-CLOUD-PAAS",
    platformType: "ManagedCloud",
    providerExample: "Managed Container Cloud (4 vCPU / 8 GB RAM)",
    vcpu: 4,
    ramGb: 8,
    storageNvmeGb: 80,
    monthlyCostUsd: 135,
    technicalSupport: "24/7 Managed Platform Support",
    fitScore: 76,
    selected: false,
    rationaleAr:
      "تكلفة شهرية مرتفعة تتجاوز خطة الميزانية المعتمدة مع قيود إضافية على تخصيص خادم الويب وجدار الحماية.",
  },
];

export const PRODUCTION_ENVIRONMENT_SPEC = {
  environmentName: "production",
  isolatedFromTestEnvironments: true,
  separateProjectId: "uniaxis-prod-isolated",
  selectedOptionId: "OPT-VPS-STD",
  operatingSystem: "Ubuntu 24.04 LTS (64-bit)",
  securityUpdatesEnabled: true,
  region: "Middle East — Jeddah / Bahrain (Nearest to University Users)",
  timezone: "Asia/Aden",
  resources: {
    vcpu: 4,
    ramGb: 8,
    storageNvmeGb: 80,
    nodeHeapLimitMb: 4096,
    maxUploadBodySizeMb: 25,
    openFilesLimit: 65535,
  },
  webServer: {
    software: "Nginx",
    listeningPort: 80,
    readinessEndpoint: "/_hosting_ready",
    upstreamTarget: "127.0.0.1:3000",
  },
  firewallPolicy: {
    engine: "UFW",
    defaultIncoming: "deny",
    defaultOutgoing: "allow",
    allowedPorts: ["22/tcp", "80/tcp"],
    closedPortsNote: "All unnecessary ports closed; 443/tcp and DB ports remain closed per Phase 6 boundaries.",
  },
  phase6Boundaries: {
    appDeployed: false,
    databaseConfigured: false,
    domainAndSslConfigured: false,
    withinApprovedPlanBudget: true,
    backupConfigured: false,
  } satisfies Phase6Boundaries,
} as const;

export const ADMIN_ACCESS_REGISTRY: AdminAccessEntry[] = [
  {
    accountName: "uniaxis-admin",
    role: "مدير النظام والبنية التحتية (Infrastructure Admin)",
    authMethod: "SSH_KEY_ONLY",
    passwordLoginDisabled: true,
    sudoPrivileges: "مقيّد بصلاحيات الإدارة وتحديثات الأمان",
    secretStorageLocation: "External Secrets Vault (vault://uniaxis/production/hosting-access) + /etc/uniaxis/secrets.env (chmod 600)",
  },
  {
    accountName: "uniaxis-deploy",
    role: "حساب النشر والتشغيل الآلي (Deployment Service Account)",
    authMethod: "SSH_KEY_ONLY",
    passwordLoginDisabled: true,
    sudoPrivileges: "بدون صلاحيات root كاملة (مقيّد بخدمة uniaxis-web فقط)",
    secretStorageLocation: "External Secrets Vault (vault://uniaxis/production/deploy-key)",
  },
];

export interface HostingReadinessReport {
  executedAt: string;
  command: string;
  runtimeCompatible: boolean;
  selectedPlan: HostingOptionComparison;
  environmentSpec: typeof PRODUCTION_ENVIRONMENT_SPEC;
  securityChecks: {
    rootLoginDisabled: boolean;
    passwordAuthDisabled: boolean;
    sshKeyOnlyEnabled: boolean;
    ufwDefaultDeny: boolean;
    allowedFirewallPorts: string[];
    noPlaintextSecretsInRepo: boolean;
  };
  resourceChecks: {
    maxUploadBodySizeMb: number;
    nodeHeapLimitMb: number;
    timezoneConfigured: string;
    nginxReadinessRouteConfigured: boolean;
  };
  readinessProbes: Array<{
    checkId: string;
    nameAr: string;
    passed: boolean;
    evidence: string;
  }>;
  phase6Compliance: Phase6Boundaries;
}

export function loadHostingReadinessReport(rootDir = process.cwd()): HostingReadinessReport {
  const reportPath = path.join(rootDir, "artifacts/hosting/hosting-readiness-report.json");
  return JSON.parse(fs.readFileSync(reportPath, "utf8")) as HostingReadinessReport;
}