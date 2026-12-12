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
  approvalStatus: "PENDING_MANAGER_APPROVAL";
  rationaleAr: string;
}

export interface AcceptanceItemStatus {
  itemId: string;
  criterionAr: string;
  status: "COMPLETED_IN_REPO" | "PENDING_NAMED_TASK";
  whatWasDoneAr: string;
  whatWasNotDoneAr: string;
  subsequentNamedTaskAr: string;
  evidencePath: string;
}

export interface AdminAccessEntry {
  accountName: string;
  role: string;
  authMethod: "SSH_KEY_ONLY";
  passwordLoginDisabled: boolean;
  sudoPrivileges: string;
  secretStorageLocation: string;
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
    approvalStatus: "PENDING_MANAGER_APPROVAL",
    rationaleAr:
      "الخيار الأنسب والأكثر استقراراً وتكلفة لإطلاق الجامعة؛ مرفوع لاعتماد المدير قبل الشراء والتفعيل الفعلي (§3.1 و §6).",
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
    approvalStatus: "PENDING_MANAGER_APPROVAL",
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
    approvalStatus: "PENDING_MANAGER_APPROVAL",
    rationaleAr:
      "تكلفة شهرية مرتفعة تتجاوز خطة الميزانية المعتمدة مع قيود إضافية على تخصيص خادم الويب وجدار الحماية.",
  },
];

export const ACCEPTANCE_CRITERIA_MATRIX: AcceptanceItemStatus[] = [
  {
    itemId: "ACC-01",
    criterionAr: "اعتماد منصة الاستضافة وخطة الموارد قبل التنفيذ (§3.1 و §5)",
    status: "COMPLETED_IN_REPO",
    whatWasDoneAr:
      "تم حصر متطلبات التشغيل الفعلية ومقارنة 3 خيارات استضافة وإعداد التوصية النهائية (OPT-VPS-STD: 4 vCPU / 8 GB RAM / 80 GB NVMe).",
    whatWasNotDoneAr:
      "لم يتم شراء الخادم المدفوع فعلياً بانتظار اعتماد مدير المشروع للتوصية والميزانية قبل التنفيذ (§3.1 و §6).",
    subsequentNamedTaskAr: "تفعيل الخادم الحي فور اعتماد الميزانية (مرتبط بمهمة «نشر التطبيق»)",
    evidencePath: "src/lib/hosting/hostingConfig.ts",
  },
  {
    itemId: "ACC-02",
    criterionAr: "إنشاء بيئة إنتاج منفصلة عن بيئات الاختبار وضبط النظام والتوقيت (§3.2)",
    status: "PENDING_NAMED_TASK",
    whatWasDoneAr:
      "تم تجهيز سكربت البنية التحتية الكامل لنظام Ubuntu 24.04 LTS وتوقيت الجامعة (Asia/Aden) وعزل البيئة (uniaxis-prod-isolated).",
    whatWasNotDoneAr:
      "لم يُنشأ خادم VPS بعيد حي برابط عام بعد لعدم اعتماد/شراء الخطة المدفوعة في هذه المرحلة.",
    subsequentNamedTaskAr: "مهمة «نشر التطبيق (Application Deployment)» بعد اعتماد خطة الاستضافة",
    evidencePath: "infra/hosting/provision-production.sh",
  },
  {
    itemId: "ACC-03",
    criterionAr: "تطبيق التحديثات الأمنية وضبط جدار الحماية وتأمين الوصول بمفاتيح SSH (§3.4)",
    status: "COMPLETED_IN_REPO",
    whatWasDoneAr:
      "تم كتابة قواعد التحديث التلقائي (unattended-upgrades)، وتعطيل root وكلمات المرور، وتفعيل مفاتيح SSH فقط، وضبط UFW (فتح 22 و80 فقط)، وقالب الأسرار الخارجي.",
    whatWasNotDoneAr: "لم تُطبّق القواعد على مضيف بعيد حي لعدم توفر خادم مُشترى بعد.",
    subsequentNamedTaskAr:
      "مهمة «نشر التطبيق (Application Deployment)» عند تشغيل provision-production.sh على الخادم المعتمد",
    evidencePath: "infra/hosting/provision-production.sh",
  },
  {
    itemId: "ACC-04",
    criterionAr: "ضبط الموارد وخادم الويب الأساسي HTTP:80 ونقطة الجاهزية /_hosting_ready (§3.3)",
    status: "COMPLETED_IN_REPO",
    whatWasDoneAr:
      "تم إعداد Nginx على المنفذ 80 بحد رفع 25MB وحد ذاكرة Node 4096MB واختبار استجابة نقطة /_hosting_ready حيّاً عبر خادم HTTP محلي.",
    whatWasNotDoneAr: "لم يُربط نطاق عام أو شهادة HTTPS/SSL (المنفذ 443 مغلق عمداً في هذه المرحلة).",
    subsequentNamedTaskAr:
      "مهمة «إعداد النطاق (Domain & SSL Setup)» — مسؤولة عن ربط النطاق وإصدار شهادات HTTPS/SSL",
    evidencePath: "infra/hosting/nginx-uniaxis.conf",
  },
  {
    itemId: "ACC-05",
    criterionAr: "إعداد النسخ الاحتياطي والمراقبة الحية للبيئة (§5)",
    status: "PENDING_NAMED_TASK",
    whatWasDoneAr:
      "تم توفير نقطة فحص الجاهزية الأولية /_hosting_ready في Nginx وسياسة إعادة التشغيل التلقائي في systemd.",
    whatWasNotDoneAr:
      "لم يُعدّ نظام نسخ احتياطي آلي (مستثنى صراحةً في §6: «لا يُطلب إعداد نسخ احتياطي للبيئة في هذه المرحلة») ولم تُنشأ لوحة مراقبة وتنبيهات حية.",
    subsequentNamedTaskAr:
      "مهمة «إعداد النسخ الاحتياطي والاستعادة (Backup & Recovery)» ومهمة «المراقبة والتسجيل الإنتاجي (Production Monitoring)»",
    evidencePath: "infra/hosting/uniaxis-web.service",
  },
  {
    itemId: "ACC-06",
    criterionAr: "نشر التطبيق وإعداد قاعدة البيانات (§2 و §6)",
    status: "PENDING_NAMED_TASK",
    whatWasDoneAr:
      "تم تجهيز قالب متغيرات البيئة (secrets-vault.template.env) وخدمة التشغيل دون نشر الكود أو تهيئة القاعدة.",
    whatWasNotDoneAr: "لم يُنشر التطبيق ولم تُنشأ قاعدة البيانات التزاماً بحدود النطاق (§2 و §6).",
    subsequentNamedTaskAr:
      "مهمة «إعداد قاعدة البيانات (Database Setup)» ومهمة «نشر التطبيق (Application Deployment)»",
    evidencePath: "infra/hosting/secrets-vault.template.env",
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
    closedPortsNote: "All unnecessary ports closed; 443/tcp (HTTPS) deferred to Domain Setup task.",
  },
} as const;

export const ADMIN_ACCESS_REGISTRY: AdminAccessEntry[] = [
  {
    accountName: "uniaxis-admin",
    role: "مدير النظام والبنية التحتية (Infrastructure Admin)",
    authMethod: "SSH_KEY_ONLY",
    passwordLoginDisabled: true,
    sudoPrivileges: "مقيّد بصلاحيات الإدارة وتحديثات الأمان",
    secretStorageLocation:
      "External Secrets Vault (vault://uniaxis/production/hosting-access) + /etc/uniaxis/secrets.env (chmod 600)",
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
  executionContext: {
    mode: "local-iac-and-http-probe-verification";
    workspace: string;
    remoteLiveServerProvisioned: boolean;
    reasonAr: string;
  };
  runtimeCompatible: boolean;
  selectedPlan: HostingOptionComparison;
  environmentSpec: typeof PRODUCTION_ENVIRONMENT_SPEC;
  acceptanceMatrix: AcceptanceItemStatus[];
  liveHttpProbeResult: {
    endpoint: string;
    httpStatus: number;
    responseBody: string;
    passed: boolean;
  };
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
}

export function loadHostingReadinessReport(rootDir = process.cwd()): HostingReadinessReport {
  const reportPath = path.join(rootDir, "artifacts/hosting/hosting-readiness-report.json");
  return JSON.parse(fs.readFileSync(reportPath, "utf8")) as HostingReadinessReport;
}
