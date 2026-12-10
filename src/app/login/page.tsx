"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoginApiError, login } from "@/lib/auth/loginAdapter";
import { getSession, saveSession } from "@/lib/auth/session";
import {
  getLoginErrorMessage,
  validateLoginInput,
  type LoginFormErrors,
} from "@/lib/auth/loginForm";

/**
 * صفحة تسجيل الدخول (/login) — عربي RTL فقط، بأنماط مضمّنة مطابقة لإطار
 * «تسجيل الدخول» في ملف فيجما (صفحة «UniAxis · RTL Portals & Flows»، من لقطة
 * المستخدم 10 ديسمبر 2026): خلفية بيضاء، وعمود متمركز ضيق، وعنوان داكن،
 * وحقلا البريد الجامعي وكلمة المرور، وزر أزرق مملوء، وشريط دعم باهت،
 * وتذييل «© ٢٠٢٦ جامعة الناصر / سياسة الخصوصية».
 * تبني على Mock معزول (loginAdapter) إلى حين الربط الحقيقي في نظام
 * المصادقة (5.2). بعد النجاح التوجيه إلى /dashboard لكل الأدوار.
 *
 * ما أُسقط عمدًا من الإطار بقرار المدير (خارج نطاق المهمة): صف «تذكرني على
 * هذا الجهاز / نسيت كلمة المرور؟» (تذكّرني واستعادة كلمة المرور خارجا
 * النطاق)، وسهم الرجوع أعلى العنوان (يؤدي إلى شاشة SSO غير الموجودة في
 * التطبيق). شريطا «الدعم الفني» و«العربية» والتذييل نصوص ثابتة بلا روابط
 * (بلا وجهة معتمدة لها بعد).
 */

const styles = {
  main: {
    minHeight: "100vh",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    fontFamily: "system-ui, sans-serif",
    boxSizing: "border-box" as const,
  },
  topbar: {
    width: "100%",
    maxWidth: "720px",
    margin: "0 auto",
    padding: "1rem 1.5rem",
    boxSizing: "border-box" as const,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    fontSize: "0.875rem",
  },
  topbarSupport: {
    color: "#2563eb",
  },
  topbarLang: {
    color: "#0f172a",
  },
  content: {
    width: "100%",
    maxWidth: "420px",
    margin: "0 auto",
    padding: "2.5rem 1.5rem",
    boxSizing: "border-box" as const,
  },
  title: {
    fontSize: "2rem",
    fontWeight: 800,
    color: "#0f172a",
    margin: "0 0 0.5rem",
    textAlign: "center" as const,
  },
  subtitle: {
    fontSize: "0.95rem",
    color: "#64748b",
    margin: "0 0 2rem",
    textAlign: "center" as const,
  },
  label: {
    display: "block",
    fontSize: "0.875rem",
    fontWeight: 700,
    color: "#1e293b",
    marginBottom: "0.375rem",
  },
  input: {
    width: "100%",
    boxSizing: "border-box" as const,
    padding: "0.625rem 0.75rem",
    borderRadius: "8px",
    border: "1px solid #e2e8f0",
    backgroundColor: "#ffffff",
    color: "#0f172a",
    fontSize: "1rem",
    textAlign: "left" as const,
  },
  fieldError: {
    color: "#dc2626",
    fontSize: "0.8rem",
    margin: "0.25rem 0 0",
  },
  formError: {
    backgroundColor: "rgba(239, 68, 68, 0.08)",
    border: "1px solid rgba(239, 68, 68, 0.4)",
    color: "#dc2626",
    borderRadius: "8px",
    padding: "0.625rem 0.75rem",
    fontSize: "0.875rem",
    margin: "0 0 1rem",
    textAlign: "center" as const,
  },
  button: {
    width: "100%",
    padding: "0.75rem",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#2563eb",
    color: "#ffffff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: "pointer",
  },
  buttonDisabled: {
    width: "100%",
    padding: "0.75rem",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#2563eb",
    color: "#ffffff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: "not-allowed",
    opacity: 0.6,
  },
  supportBar: {
    backgroundColor: "#eff6ff",
    color: "#2563eb",
    borderRadius: "8px",
    padding: "0.625rem 0.75rem",
    fontSize: "0.875rem",
    margin: "1rem 0 0",
    textAlign: "center" as const,
  },
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: "3rem",
    fontSize: "0.8rem",
    color: "#94a3b8",
  },
};

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LoginFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // جلسة محفوظة أصلًا → توجيه مباشر إلى لوحة التحكم.
  useEffect(() => {
    if (getSession()) {
      router.push("/dashboard");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) {
      return;
    }

    const errors = validateLoginInput(email, password);
    setFieldErrors(errors);
    if (errors.email || errors.password) {
      setFormError(null);
      return;
    }

    setFormError(null);
    setLoading(true);
    try {
      const result = await login({ email: email.trim(), password });
      // تُحفظ الجلسة فقط (الرمز وبيانات المستخدم) — كلمة المرور لا تُحفظ أبدًا.
      saveSession(result.token, result.user);
      router.push("/dashboard");
    } catch (err) {
      const code = err instanceof LoginApiError ? err.code : undefined;
      setFormError(getLoginErrorMessage(code));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main dir="rtl" style={styles.main}>
      <div style={styles.topbar}>
        <span style={styles.topbarSupport}>الدعم الفني</span>
        <span style={styles.topbarLang}>العربية ⌄</span>
      </div>

      <div style={styles.content}>
        <h1 style={styles.title}>تسجيل الدخول</h1>
        <p style={styles.subtitle}>
          استخدم حسابك الجامعي للوصول إلى بوابة UniAxis.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          {formError ? (
            <p role="alert" style={styles.formError}>
              {formError}
            </p>
          ) : null}

          <div style={{ marginBottom: "1rem" }}>
            <label htmlFor="email" style={styles.label}>
              البريد الجامعي
            </label>
            <input
              id="email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder="sara.ali@alnasser.edu.ye"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              style={styles.input}
            />
            {fieldErrors.email ? (
              <p style={styles.fieldError}>{fieldErrors.email}</p>
            ) : null}
          </div>

          <div style={{ marginBottom: "1.5rem" }}>
            <label htmlFor="password" style={styles.label}>
              كلمة المرور
            </label>
            <input
              id="password"
              name="password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={loading}
              style={styles.input}
            />
            {fieldErrors.password ? (
              <p style={styles.fieldError}>{fieldErrors.password}</p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={loading}
            style={loading ? styles.buttonDisabled : styles.button}
          >
            {loading ? "جارٍ تسجيل الدخول…" : "تسجيل الدخول"}
          </button>
        </form>

        <p style={styles.supportBar}>
          تواجه مشكلة في الدخول؟ تواصل مع الدعم الفني.
        </p>

        <div style={styles.footer}>
          <span>© ٢٠٢٦ جامعة الناصر</span>
          <span>سياسة الخصوصية</span>
        </div>
      </div>
    </main>
  );
}
