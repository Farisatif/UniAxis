import type { NextConfig } from "next";

/**
 * ترويسات أمان على كل المسارات (موجة إصلاح المدير 2026-12-13 — قبلها
 * لم يرسل التطبيق أي ترويسة أمان رغم وصف «التحصين»).
 * CSP: Next.js يحتاج سكربتات مضمّنة للترطيب، لذا script-src يسمح
 * بـ 'unsafe-inline' مؤقتًا حتى يُبنى مسار nonce؛ بقية القيود صارمة:
 * لا تأطير، لا كائنات، اتصال بنفس الأصل وبـ Supabase فقط.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
