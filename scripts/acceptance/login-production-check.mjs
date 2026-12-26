const BASE_URL = process.env.UNIAXIS_BASE_URL || "https://uni-axis.vercel.app";

const PROTECTED_PAGES = ["/dashboard", "/student", "/students", "/doctors", "/secretary"];

const API_ENDPOINTS = [
  { path: "/api/health", expected: [200] },
  { path: "/api/students", expected: [401] },
  { path: "/api/courses", expected: [401] },
  { path: "/api/departments", expected: [401] },
  { path: "/api/users", expected: [401] },
  { path: "/api/admin/users", expected: [401] },
];

async function checkPages() {
  console.log(`\n=== 1. فحص حماية الصفحات الداخلية (${BASE_URL}) ===`);
  for (const page of PROTECTED_PAGES) {
    try {
      const res = await fetch(`${BASE_URL}${page}`, { redirect: "manual" });
      const location = res.headers.get("location") || "-";
      console.log(`${page} -> ${res.status} (Location: ${location})`);
    } catch (err) {
      console.log(`${page} -> ERROR: ${err.message}`);
    }
  }
}

async function checkApis() {
  console.log(`\n=== 2. فحص نقاط الـ API الخلفية بدون مصادقة ===`);
  for (const ep of API_ENDPOINTS) {
    try {
      const res = await fetch(`${BASE_URL}${ep.path}`, { redirect: "manual" });
      const ok = ep.expected.includes(res.status) ? "PASS" : "CHECK";
      console.log(`${ep.path} -> ${res.status} [${ok}]`);
    } catch (err) {
      console.log(`${ep.path} -> ERROR: ${err.message}`);
    }
  }
}

async function checkLoginPost() {
  console.log(`\n=== 3. فحص POST /api/auth/login ببيانات تجريبية غير صالحة ===`);
  try {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "test-invalid@uniaxis.local",
        password: "InvalidTestPassword!1",
      }),
    });
    const text = await res.text();
    console.log(`POST /api/auth/login -> ${res.status} | Body: ${text.slice(0, 300)}`);
  } catch (err) {
    console.log(`POST /api/auth/login -> ERROR: ${err.message}`);
  }
}

await checkPages();
await checkApis();
await checkLoginPost();
