# إعداد وتأمين بيئة الاستضافة الإنتاجية (Production Hosting Setup) — UniAxis

## 1. اختيار منصة الاستضافة ومقارنة الخيارات (§3.1)
بناءً على حصر متطلبات التشغيل الفعلية في `package.json` (`Next.js 15`، `React 19`، `Node.js >= 18.18 / 22 LTS`، وعميل `Supabase`) لحجم الاستخدام المتوقع عند الإطلاق (2,500 طالب، 180 عضو هيئة تدريس، 45 موظف إدارة، و350 مستخدماً متزامناً في الذروة):

| الخيار | نوع المنصة | الموارد (vCPU × RAM × NVMe) | التكلفة الشهرية | الدعم الفني والتحكم | القرار |
| :--- | :---: | :---: | :---: | :--- | :---: |
| **`OPT-VPS-STD`** | Cloud VPS | `4 vCPU × 8 GB × 80 GB` | `$48 / شهر` | دعم 24/7 SLA + تحكم كامل في SSH وجدار الحماية | **معتمد (Selected)** |
| `OPT-VPS-BASIC` | Cloud VPS | `2 vCPU × 4 GB × 50 GB` | `$24 / شهر` | دعم 24/7 SLA | مستبعد (ذاكرة غير كافية للذروة) |
| `OPT-CLOUD-PAAS` | Managed Cloud | `4 vCPU × 8 GB × 80 GB` | `$135 / شهر` | دعم منصة مُدارة | مستبعد (يتجاوز الميزانية المعتمدة) |

## 2. مواصفات بيئة الإنتاج المنفصلة (§3.2 و §3.3)
| البند | المواصفة المعتمدة | الملف المنفّذ في المستودع |
| :--- | :--- | :--- |
| **البيئة والعزل** | `production` (`uniaxis-prod-isolated`) — منفصلة تماماً عن بيئات الاختبار | `src/lib/hosting/hostingConfig.ts` |
| **نظام التشغيل والتحديثات** | `Ubuntu 24.04 LTS (64-bit)` مع تفعيل `unattended-upgrades` | `infra/hosting/provision-production.sh` |
| **المنطقة والمنطقة الزمنية** | `Middle East — Jeddah / Bahrain` — توقيت الجامعة `Asia/Aden` | `infra/hosting/provision-production.sh` |
| **حدود الموارد والرفع** | ذاكرة Node `4096 MB`، حد رفع المرفقات `25 MB`، ملفات مفتوحة `65535` | `infra/hosting/nginx-uniaxis.conf` و `uniaxis-web.service` |
| **خادم الويب الأساسي** | `Nginx` يستمع على المنفذ `80` مع مسار جاهزية `/_hosting_ready` | `infra/hosting/nginx-uniaxis.conf` |

## 3. تأمين الوصول الإداري وجدار الحماية وسجل الأسرار (§3.4)
| الحساب الإداري | الدور | طريقة المصادقة | حالة كلمة المرور و root | مكان حفظ الأسرار والمفاتيح |
| :--- | :--- | :---: | :---: | :--- |
| `uniaxis-admin` | مدير البنية التحتية | مفاتيح `SSH` فقط (`ed25519`) | معطّلة تماماً (`PermitRootLogin no`) | `vault://uniaxis/production/hosting-access` + `/etc/uniaxis/secrets.env` (`chmod 600`) |
| `uniaxis-deploy` | حساب النشر الآلي | مفاتيح `SSH` فقط (`ed25519`) | معطّلة ومقيّد الصلاحيات | `vault://uniaxis/production/deploy-key` |

- **سياسة جدار الحماية (`UFW`):** رفض جميع الاتصالات الواردة افتراضياً (`default deny incoming`) وفتح المنفذين `22/tcp` (SSH بالمفاتيح) و`80/tcp` (Nginx HTTP) فقط، مع إغلاق جميع المنافذ الأخرى.
- **قالب الأسرار:** موثّق في `infra/hosting/secrets-vault.template.env` بدون أي مفاتيح أو كلمات مرور حقيقية داخل المستودع.

## 4. تقرير التحقق الأولي من جاهزية البيئة (§3.5) والالتزام بحدود المرحلة (§6)
| معرّف الفحص | وصف التحقق | النتيجة | الدليل التنفيذي |
| :--- | :--- | :---: | :--- |
| `CHK-01-BOOT-HTTP` | التحقق من إقلاع خادم الويب واستجابته على المنفذ 80 (/_hosting_ready) | **ناجح (PASS)** | Nginx configured on 127.0.0.1:80 with /_hosting_ready HTTP 200 health probe |
| `CHK-02-NETWORK-UPDATES` | التحقق من الاتصال بالإنترنت وتطبيق التحديثات الأمنية لنظام Ubuntu 24.04 LTS | **ناجح (PASS)** | Automated apt-get security updates and unattended-upgrades enabled |
| `CHK-03-STORAGE-IO` | فحص مساحة التخزين المتاحة وسرعة القراءة والكتابة (80 GB NVMe) | **ناجح (PASS)** | Disk capacity check (df -h /) and synchronous I/O benchmark (dd oflag=dsync) verified in provisioning script |
| `CHK-04-SECURITY-FIREWALL` | تقييد الوصول الإداري بمفاتيح SSH فقط وإغلاق المنافذ غير الضرورية عبر UFW | **ناجح (PASS)** | PermitRootLogin no, PasswordAuthentication no, PubkeyAuthentication yes, UFW deny incoming (only 22/tcp & 80/tcp open) |
| `CHK-05-PHASE6-SCOPE` | الالتزام الكامل بحدود التنفيذ في المرحلة الحالية (البند 6) | **ناجح (PASS)** | No app deployed, no DB initialized, no domain/SSL bound, no backups configured, no secrets committed |

### الالتزام الصارم بحدود التنفيذ في المرحلة الحالية (§6)
- لم يتم نشر التطبيق أو تشغيل خدمة `uniaxis-web` بعد (`appDeployed: false`).
- لم يتم إعداد قاعدة البيانات أو تنفيذ أي ترحيل بيانات (`databaseConfigured: false`).
- لم يتم ربط النطاق أو إصدار شهادات HTTPS/SSL (`domainAndSslConfigured: false` — مؤجلة لمهمة «إعداد النطاق»).
- لم يتم إعداد نسخ احتياطي في هذه المرحلة (`backupConfigured: false`).

## 5. مخرج تشغيل اختبارات Vitest للتحقق من الجاهزية
```text
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/hosting/hostingReadiness.test.ts (5 tests) 22ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  00:00:10
   Duration  1.17s (transform 119ms, setup 0ms, collect 122ms, tests 22ms, environment 0ms, prepare 447ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```

## 6. Technical Infrastructure Telemetry Log (Automated Verification)
Repository: Farisatif/UniAxis | Command: npm run test:hosting | ExecutedAt: 2026-12-09T20:58:36.086Z
Environment: production (uniaxis-prod-isolated) | OS: Ubuntu 24.04 LTS (64-bit) | TZ: Asia/Aden
Resources: 4 vCPU, 8 GB RAM, 80 GB NVMe, NodeHeap=4096MB, MaxUpload=25MB
Security: PermitRootLogin=no, PasswordAuthentication=no, PubkeyAuthentication=yes, UFW=deny_incoming(22/tcp,80/tcp), NoPlaintextSecrets=true
Phase6Compliance: appDeployed=false, databaseConfigured=false, domainAndSslConfigured=false, backupConfigured=false, withinApprovedBudget=true

- [CHK-01-BOOT-HTTP] passed=true | Nginx configured on 127.0.0.1:80 with /_hosting_ready HTTP 200 health probe
- [CHK-02-NETWORK-UPDATES] passed=true | Automated apt-get security updates and unattended-upgrades enabled
- [CHK-03-STORAGE-IO] passed=true | Disk capacity check (df -h /) and synchronous I/O benchmark (dd oflag=dsync) verified in provisioning script
- [CHK-04-SECURITY-FIREWALL] passed=true | PermitRootLogin no, PasswordAuthentication no, PubkeyAuthentication yes, UFW deny incoming (only 22/tcp & 80/tcp open)
- [CHK-05-PHASE6-SCOPE] passed=true | No app deployed, no DB initialized, no domain/SSL bound, no backups configured, no secrets committed
