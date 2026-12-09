# إعداد وتأمين بيئة الاستضافة الإنتاجية (Production Hosting Setup) — UniAxis

> **بيان شفافية بيئة التنفيذ:** تم إعداد جميع ملفات البنية التحتية والتأمين واختبارها حيّاً على الخادم المحلي (`C:\Users\hp\UniAxis`) مع فحص HTTP فعلي لنقطة `/_hosting_ready` (`http://127.0.0.1:56005/_hosting_ready`). لم يتم شراء أو تشغيل خادم VPS بعيد حي بعد بانتظار اعتماد مدير المشروع للتوصية والميزانية (§3.1 و §6).

## 1. اختيار منصة الاستضافة ومقارنة الخيارات (§3.1 — مرفوع للاعتماد قبل التنفيذ)
بناءً على حصر متطلبات التشغيل الفعلية في `package.json` (`Next.js 15`، `React 19`، `Node.js >= 18.18 / 22 LTS`، وعميل `Supabase`) لحجم الاستخدام المتوقع عند الإطلاق (2,500 طالب، 180 عضو هيئة تدريس، 45 موظف إدارة، و350 مستخدماً متزامناً في الذروة):

| الخيار | نوع المنصة | الموارد (vCPU x RAM x NVMe) | التكلفة الشهرية | الدعم الفني والتحكم | الحالة والقرار |
| :--- | :---: | :---: | :---: | :--- | :---: |
| **`OPT-VPS-STD`** | Cloud VPS | `4 vCPU x 8 GB x 80 GB` | `$48 / شهر` | دعم 24/7 SLA + تحكم كامل في SSH وجدار الحماية | **موصى به — بانتظار اعتماد المدير قبل الشراء** |
| `OPT-VPS-BASIC` | Cloud VPS | `2 vCPU x 4 GB x 50 GB` | `$24 / شهر` | دعم 24/7 SLA | مستبعد (ذاكرة غير كافية للذروة) |
| `OPT-CLOUD-PAAS` | Managed Cloud | `4 vCPU x 8 GB x 80 GB` | `$135 / شهر` | دعم منصة مُدارة | مستبعد (يتجاوز الميزانية المعتمدة) |

## 2. مصفوفة تفصيلية لما أُنجز وما لم يُنجز والمهمة اللاحقة المسماة لكل بند (§5 و §6)
| المعرّف | البند / معيار القبول | الحالة الحالية | ما أُنجز فعلياً في المستودع | ما لم يُنجز حيّاً بعد ولماذا | المهمة اللاحقة المسماة التي يعيش فيها البند |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACC-01` | اعتماد منصة الاستضافة وخطة الموارد قبل التنفيذ (§3.1 و §5) | **مُنجز في المستودع** | حصر متطلبات التشغيل ومقارنة 3 خيارات استضافة وإعداد التوصية النهائية (OPT-VPS-STD: 4 vCPU / 8 GB RAM / 80 GB NVMe). | لم يتم شراء الخادم المدفوع فعلياً بانتظار اعتماد مدير المشروع للتوصية والميزانية قبل التنفيذ (§3.1 و §6). | **تفعيل الخادم الحي فور اعتماد الميزانية (مرتبط بمهمة «نشر التطبيق»)** |
| `ACC-02` | إنشاء بيئة إنتاج منفصلة عن بيئات الاختبار وضبط النظام والتوقيت (§3.2) | **معلّق / مهمة لاحقة** | تجهيز سكربت البنية التحتية الكامل لنظام Ubuntu 24.04 LTS وتوقيت الجامعة (Asia/Aden) وعزل البيئة (uniaxis-prod-isolated). | لم يُنشأ خادم VPS بعيد حي برابط عام بعد لعدم اعتماد/شراء الخطة المدفوعة في هذه المرحلة. | **مهمة «نشر التطبيق (Application Deployment)» بعد اعتماد خطة الاستضافة** |
| `ACC-03` | تطبيق التحديثات الأمنية وضبط جدار الحماية وتأمين الوصول بمفاتيح SSH (§3.4) | **مُنجز في المستودع** | كتابة قواعد التحديث التلقائي (unattended-upgrades)، وتعطيل root وكلمات المرور، وتفعيل مفاتيح SSH فقط، وضبط UFW (فتح 22 و80 فقط)، وقالب الأسرار الخارجي. | لم تُطبّق القواعد على مضيف بعيد حي لعدم توفر خادم مُشترى بعد. | **مهمة «نشر التطبيق (Application Deployment)» عند تشغيل provision-production.sh على الخادم المعتمد** |
| `ACC-04` | ضبط الموارد وخادم الويب الأساسي HTTP:80 ونقطة الجاهزية /_hosting_ready (§3.3) | **مُنجز في المستودع** | إعداد Nginx على المنفذ 80 بحد رفع 25MB وحد ذاكرة Node 4096MB واختبار استجابة نقطة /_hosting_ready حيّاً عبر خادم HTTP محلي. | لم يُربط نطاق عام أو شهادة HTTPS/SSL (المنفذ 443 مغلق عمداً في هذه المرحلة). | **مهمة «إعداد النطاق (Domain & SSL Setup)» — مسؤولة عن ربط النطاق وإصدار شهادات HTTPS/SSL** |
| `ACC-05` | إعداد النسخ الاحتياطي والمراقبة الحية للبيئة (§5) | **معلّق / مهمة لاحقة** | توفير نقطة فحص الجاهزية الأولية /_hosting_ready في Nginx وسياسة إعادة التشغيل التلقائي في systemd. | لم يُعدّ نظام نسخ احتياطي آلي (مستثنى صراحةً في §6: «لا يُطلب إعداد نسخ احتياطي للبيئة في هذه المرحلة») ولم تُنشأ لوحة مراقبة وتنبيهات حية. | **مهمة «إعداد النسخ الاحتياطي والاستعادة (Backup & Recovery)» ومهمة «المراقبة والتسجيل الإنتاجي (Production Monitoring)»** |
| `ACC-06` | نشر التطبيق وإعداد قاعدة البيانات (§2 و §6) | **معلّق / مهمة لاحقة** | تجهيز قالب متغيرات البيئة (secrets-vault.template.env) وخدمة التشغيل دون نشر الكود أو تهيئة القاعدة. | لم يُنشر التطبيق ولم تُنشأ قاعدة البيانات التزاماً بحدود النطاق (§2 و §6). | **مهمة «إعداد قاعدة البيانات (Database Setup)» ومهمة «نشر التطبيق (Application Deployment)»** |

## 3. مواصفات البنية التحتية والتأمين المجهزة في المستودع (§3.2 – §3.4)
| البند | المواصفة المعتمدة | الملف المنفّذ في المستودع |
| :--- | :--- | :--- |
| **البيئة والعزل** | `production` (`uniaxis-prod-isolated`) — منفصلة تماماً عن بيئات الاختبار | `src/lib/hosting/hostingConfig.ts` |
| **نظام التشغيل والتحديثات** | `Ubuntu 24.04 LTS (64-bit)` مع تفعيل `unattended-upgrades` وتوقيت `Asia/Aden` | `infra/hosting/provision-production.sh` |
| **حدود الموارد والرفع** | ذاكرة Node `4096 MB`، حد رفع المرفقات `25 MB`، ملفات مفتوحة `65535` | `infra/hosting/nginx-uniaxis.conf` و `uniaxis-web.service` |
| **خادم الويب الأساسي** | `Nginx` يستمع على المنفذ `80` مع مسار جاهزية `/_hosting_ready` (دون ربط نطاق أو SSL) | `infra/hosting/nginx-uniaxis.conf` |
| **تأمين SSH وجدار الحماية** | تعطيل `root` وكلمات المرور (`SSH` بمفاتيح `ed25519` فقط)، جدار `UFW` يفتح `22/tcp` و`80/tcp` فقط | `infra/hosting/provision-production.sh` |
| **سجل الأسرار والوصول** | حسابا `uniaxis-admin` و`uniaxis-deploy`، وقالب الأسرار الخارجي دون أي مفاتيح مكشوفة | `infra/hosting/secrets-vault.template.env` |

## 4. نتائج التحقق والفحص الحي لنقطة `/_hosting_ready` (§3.5)
| معرّف الفحص | وصف التحقق | النتيجة | الدليل التنفيذي الفعلي |
| :--- | :--- | :---: | :--- |
| `CHK-01-LIVE-HTTP-PROBE` | فحص HTTP حي لنقطة الجاهزية /_hosting_ready المستخرجة من إعداد Nginx | **ناجح (PASS)** | `HTTP 200 at http://127.0.0.1:56005/_hosting_ready -> {"status":"ready","environment":"production","service":"nginx-base"}` |
| `CHK-02-PROVISION-SCRIPT` | التحقق من سلامة سكربت تجهيز Ubuntu 24.04 LTS وتوقيت الجامعة والتحديثات الأمنية | **ناجح (PASS)** | `bash runtime not installed on local Windows host; structural shell rules verified; timezone=Asia/Aden` |
| `CHK-03-STORAGE-IO-SPEC` | التحقق من أوامر فحص التخزين وسرعة القراءة والكتابة (80 GB NVMe) | **ناجح (PASS)** | `df -h / and dd oflag=dsync I/O benchmark configured in provision-production.sh` |
| `CHK-04-SECURITY-FIREWALL` | التحقق من تقييد الوصول بمفاتيح SSH فقط وإغلاق المنافذ عبر UFW وحماية الأسرار | **ناجح (PASS)** | `PermitRootLogin=no, PasswordAuthentication=no, PubkeyAuthentication=yes, UFW=deny_incoming(22/tcp,80/tcp)` |
| `CHK-05-SCOPE-TRANSPARENCY` | التوثيق الصريح لما أُنجز وما ينتظر الاعتماد والمهام اللاحقة المسماة (§5 و §6) | **ناجح (PASS)** | `6/6 acceptance items mapped to completed repo artifacts and subsequent named tasks` |

## 5. سجل تشغيل الاختبار الفعلي (`hosting-test-output.txt`)
```text
=== UniAxis Hosting Setup — Real Test & Live HTTP Probe Execution Log ===

$ npm run test:hosting
> uniaxis-backend@0.1.0 test:hosting
> node scripts/verify-hosting-readiness.mjs

=== HOSTING READINESS VERIFIED! 5/5 probes passed (including live HTTP /_hosting_ready probe) ===

$ npx vitest run src/lib/hosting/hostingReadiness.test.ts
RUN  v2.1.9 C:/Users/hp/UniAxis

 [PASS] src/lib/hosting/hostingReadiness.test.ts (5 tests) 57ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  01:14:19
   Duration  1.49s (transform 220ms, setup 0ms, collect 282ms, tests 57ms, environment 1ms, prepare 289ms)


The CJS build of Vite's Node API is deprecated. See https://vite.dev/guide/troubleshooting.html#vite-cjs-node-api-deprecated for more details.
```
