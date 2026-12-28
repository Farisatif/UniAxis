import Link from "next/link";

/**
- صفحة التنقّل الرئيسية (/) — بوابة تصفّح واختبار الواجهات المبنية.
- تغيير عرضي فقط: لا يمسّ المصادقة ولا الصلاحيات ولا واجهات API ولا قاعدة البيانات.
- كل بطاقة تفتح الواجهة الحقيقية القائمة؛ ما يحتاج جلسة أو دورًا يبقى محميًا كما هو.
 */

const INTERFACES = [
  {
    href: "/login",
    title: "تسجيل الدخول",
    description: "واجهة الدخول بالبريد الجامعي وكلمة المرور.",
    access: "مفتوحة للتصفح",
  },
  {
    href: "/dashboard",
    title: "لوحة التحكم",
    description: "هوية المستخدم وحالة الخادم والعمليات المؤجلة.",
    access: "تظهر حالة عدم الدخول عند غياب الجلسة",
  },
  {
    href: "/student",
    title: "بوابة الطالب",
    description: "مؤشرات الطالب ومحاضرات اليوم وما يحتاج انتباهه.",
    access: "تحتاج جلسة طالب لعرض البيانات",
  },
  {
    href: "/sections",
    title: "إدارة الشعب",
    description: "شعب المقررات وفلاترها وطاقتها الاستيعابية وإنشاؤها وتعديلها.",
    access: "مقيدة بنطاق قسم المستخدم",
  },
  {
    href: "/secretary",
    title: "لوحة السكرتارية",
    description: "الطلبات والمحاضرات والتنبيهات الإدارية اليومية.",
    access: "تحتاج دور مشرف أو مدير لعرض البيانات",
  },
] as const;

export default function Home() {
  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        backgroundColor: "#F7F8F7",
        color: "#0C0E10",
        fontFamily: "system-ui, sans-serif",
        padding: "2rem 1rem 3rem",
        boxSizing: "border-box",
      }}
    >
      <div style={{ maxWidth: "960px", margin: "0 auto" }}>
        <header style={{ marginBottom: "1.5rem" }}>
          <p style={{ color: "#64748B", margin: "0 0 0.5rem", fontSize: "0.875rem" }}>
            UniAxis — بوابة تصفح الواجهات
          </p>
          <h1 style={{ margin: 0, fontSize: "2rem", lineHeight: 1.3 }}>
            تصفّح واختبر واجهات المشروع
          </h1>
          <p style={{ color: "#64748B", lineHeight: 1.9, margin: "0.75rem 0 0" }}>
            هذه كل الواجهات المبنية والمدموجة حاليًا. اختر أي واجهة لفتحها واختبارها؛ الصفحات المحمية
            تطلب تسجيل الدخول أو الدور المناسب كما هي، دون أي تجاوز.
          </p>
        </header>

        <nav
          aria-label="واجهات UniAxis"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
            gap: "1rem",
          }}
        >
          {INTERFACES.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: "block",
                backgroundColor: "#ffffff",
                border: "1px solid #E2E8F0",
                borderRadius: "16px",
                padding: "1.25rem",
                color: "inherit",
                textDecoration: "none",
                minHeight: "44px",
                boxSizing: "border-box",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  backgroundColor: "#DBEAFE",
                  color: "#062A5E",
                  borderRadius: "999px",
                  padding: "0.2rem 0.7rem",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                }}
              >
                {item.href}
              </span>
              <h2 style={{ margin: "0.85rem 0 0.4rem", fontSize: "1.25rem" }}>{item.title}</h2>
              <p style={{ margin: 0, color: "#334155", lineHeight: 1.8 }}>{item.description}</p>
              <p style={{ margin: "0.75rem 0 0", color: "#64748B", fontSize: "0.875rem" }}>
                {item.access}
              </p>
            </Link>
          ))}
        </nav>

        <footer
          style={{
            marginTop: "1.5rem",
            borderTop: "1px solid #E2E8F0",
            paddingTop: "1rem",
            color: "#64748B",
            lineHeight: 1.9,
          }}
        >
          <p style={{ margin: 0 }}>
            فحص سلامة الخادم: <Link href="/api/health">/api/health</Link>
          </p>
          <p style={{ margin: "0.25rem 0 0" }}>
            الشاشات غير المبنية بعد من تصميم Figma لا تظهر هنا حتى تُبنى وتُدمج فعليًا.
          </p>
        </footer>
      </div>
    </main>
  );
}
