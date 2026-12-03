import type { Metadata } from "next";

export const metadata: Metadata = {
  description: "مشروع الخادم لنظام UniAxis — التأسيس الأول",
  title: "UniAxis Backend",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
