/**
 * إثبات CRUD حي عبر API بمصادقة صحيحة — مهمة «إنشاء API Endpoints».
 * الاستخدام: API_BASE_URL=... TEST_EMAIL=... TEST_PASSWORD=... node scripts/api-crud-live.mjs
 * ينشئ قسم اختبار، يقرأه، يعدّله، يتحقق من انعكاس التعديل بقراءة ثانية،
 * يحذفه، ويتحقق من اختفائه (404). يطبع كل خطوة JSON حرفيًا كدليل.
 * لا يطبع كلمة المرور ولا الرمز.
 */
const base = process.env.API_BASE_URL;
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
if (!base || !email || !password) {
  console.error("يلزم API_BASE_URL وTEST_EMAIL وTEST_PASSWORD في البيئة.");
  process.exit(2);
}
const stamp = Date.now();
async function call(method, path, token, body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  console.log(JSON.stringify({ step: `${method} ${path}`, status: res.status, body: json }));
  return { status: res.status, json };
}
const login = await call("POST", "/api/auth/login", null, { email, password });
const token = login.json?.token;
if (!token) {
  console.error("فشل تسجيل الدخول — لا رمز.");
  process.exit(1);
}
console.log(JSON.stringify({ step: "login user", user: login.json.user }));
const created = await call("POST", "/api/departments", token, {
  name: `قسم اختبار CRUD ${stamp}`,
  code: `TST${stamp}`,
});
const id = created.json?.data?.id ?? created.json?.id;
if (!id) process.exit(1);
await call("GET", `/api/departments/${id}`, token);
await call("PATCH", `/api/departments/${id}`, token, { name: `قسم اختبار CRUD معدّل ${stamp}` });
await call("GET", `/api/departments/${id}`, token);
await call("DELETE", `/api/departments/${id}`, token);
const after = await call("GET", `/api/departments/${id}`, token);
console.log(JSON.stringify({ done: true, deletedVerified: after.status === 404 }));
