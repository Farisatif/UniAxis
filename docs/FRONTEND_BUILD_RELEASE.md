# سجل إصدار بناء الإنتاج — UniAxis Frontend Build

- **رقم النسخة (Version):** 0.1.0
- **تاريخ البناء:** 2026-12-20
- **الفرع المصدري المعتمد:** `origin/main`
- **مرجع الالتزام (Commit):** `0013ae9` (Merge pull request #25)
- **فرع التنفيذ:** `release/frontend-build`
- **أداة البناء:** Next.js 15.5.29 (`npm ci` ثم `npm run build`)

## ملخص نتائج البناء (`next build`)

- **الحالة:** ناجح دون أخطاء حرجة (Compiled successfully in 9.6s)
- **فحص الأنواع و ESLint:** ناجح
- **توليد الصفحات الثابتة:** 13/13
- **First Load JS المشترك:** 103 kB
- **أحجام الصفحات:** بين 104 kB و 110 kB (معتدلة دون تضخم)
- **Middleware:** 34.3 kB

## المسارات المبنية

- **صفحات ثابتة (`○`):** `/`, `/_not-found`, `/dashboard`, `/login`, `/secretary`, `/student`
- **مسارات API ديناميكية (`ƒ`):** `/api/[...not-found]`, `/api/auth/login`, `/api/auth/logout`, `/api/health`, `/api/secretary/dashboard`, `/api/student/dashboard`

## تقرير فحص المخرجات (`.next/static`)

- **عدد الملفات الثابتة:** 29 ملفاً
- **الحجم الكلي:** 886.49 KB
- **فحص تسريب الأسرار وروابط الاختبار:** تم فحص `.next/static/**/*.js` للأنماط `SERVICE_ROLE|PRIVATE_KEY|SECRET_KEY|localhost:`. لم يظهر أي سر أو رابط اختبار؛ المطابقة الوحيدة هي اسم الحقل `private_key` ضمن قائمة الحقول المحجوبة في دالة تنظيف التخزين المحلي (`IndexedDB`).

## فحص الإقلاع المحلي (§3.4)

- **الأمر:** `npm run start` (`next start` — Next.js 15.5.29)
- **الحالة:** أقلع بنجاح (`Ready in 2.1s` على `http://localhost:3000`)
- **نتيجة فحص الصفحات الأساسية:**
  - `/` -> `HTTP 200`
  - `/login` -> `HTTP 200`
  - `/dashboard` -> `HTTP 200`

## عنوان الخدمات الخلفية (§3.2)

- **الحالة:** غير مضبوط بعنوان إنتاجي بعد بانتظار قرار النطاق/الاستضافة.
- **المتغير العام في ملف المثال:** `NEXT_PUBLIC_SUPABASE_URL` (بقيمة قالبية `https://YOUR_PROJECT_REF.supabase.co` دون أي أسرار).

## مكان حفظ حزمة النشر (§3.5)

- **المكان:** محفوظة محلياً في مجلد مخرجات البناء `.next/` ضمن مسار المشروع `C:\Users\hp\UniAxis\.next` (للرجوع إليها أو إعادة النشر عند الحاجة).
