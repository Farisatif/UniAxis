import { NavbarLogout } from "../components/NavbarLogout";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  description: "نظام UniAxis لإدارة الجامعة — بوابة الواجهات والخدمات",
  title: "UniAxis — نظام إدارة الجامعة",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="manifest" href="/manifest.json" crossOrigin="use-credentials" />
      </head>
      <body>
        <NavbarLogout />
        {children}
      </body>
    </html>
  );
}
