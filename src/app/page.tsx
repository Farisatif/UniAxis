import Link from "next/link";

export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui", padding: "2rem" }}>
      <h1>UniAxis — مشروع الخادم</h1>
      <p>التأسيس الأول لمشروع الخادم (Backend). الخدمات الوظيفية تُبنى في المهام التالية.</p>
      <p>
        فحص السلامة: <Link href="/api/health">/api/health</Link>
      </p>
    </main>
  );
}
