import { PwaManager } from "../components/PwaManager";
import { NavbarLogout } from "../components/NavbarLogout";
import type { Metadata } from "next";

export const metadata: Metadata = {
  description: "مشروع الخادم لنظام UniAxis — التأسيس الأول",
  title: "UniAxis Backend",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body><NavbarLogout /><PwaManager />{children}</body>
    </html>
  );
}
