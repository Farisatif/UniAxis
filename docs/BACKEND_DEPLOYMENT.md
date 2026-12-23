# توثيق نشر الخدمات الخلفية — UniAxis

## 1. ملفات التشغيل والنشر

- `infra/backend/ecosystem.config.cjs`: إعدادات **PM2** لتشغيل الخدمة بشكل دائم مع إعادة تشغيل تلقائية عند الفشل (`autorestart: true`) وعلى منفذ داخلي فقط (`127.0.0.1:3000`).
- `infra/backend/nginx-backend-proxy.conf`: إعدادات **Nginx Reverse Proxy** لتمرير طلبات `/api/` إلى المنفذ الداخلي دون كشفه للإنترنت.
- `infra/backend/deploy-backend.sh`: سكريبت النشر الذي يسحب آخر نسخة من `main`، يثبت الاعتماديات بوضع الإنتاج فقط (`npm ci --omit=dev`)، يتحقق من متغيرات البيئة دون تضمين أي أسرار في الكود، يعيد تشغيل الخدمة، ثم يفحص `/api/health`.

## 2. التشغيل التلقائي عند إعادة إقلاع الخادم

```bash
pm2 start infra/backend/ecosystem.config.cjs --env production
pm2 save
pm2 startup
```
