/**
 * إثبات CRUD حي عبر API بمصادقة صحيحة — مهمة «إنشاء API Endpoints».
 * الاستخدام: API_BASE_URL=... TEST_EMAIL=... TEST_PASSWORD=... node scripts/api-crud-live.mjs
 * الخطوات: طلب بلا مصادقة (يجب 401)، تسجيل دخول حقيقي، ثم على /api/departments:
 * إنشاء قسم اختبار، قراءة، تعديل PATCH، قراءة تحقق من انعكاس التعديل،
 * حذف، وقراءة أخيرة يجب أن تعيد 404. يطبع كل خطوة JSON حرفيًا كدليل.
 * لا يطبع كلمة المرور ولا الرمز أبدًا (الرمز يُحجب من مخرجات الدخول).
 * عند فشل أي خطوة بعد الإنشاء يحاول حذف قسم الاختبار قبل الخروج.
 * رمز الخروج 0 فقط إن نجحت كل التحققات.
 */
const base = (process.env.API_BASE_URL ?? "").replace(/\/+$/, "");
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
if (!base || !email || !password) {
  console.error("يلزم API_BASE_URL وTEST_EMAIL وTEST_PASSWORD في البيئة.");
  process.exit(2);
}
const stamp = Date.now();
const checks = [];
function check(name, ok) {
  checks.push({ name, ok: Boolean(ok) });
  console.log(JSON.stringify({ check: name, ok: Boolean(ok) }));
}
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
  const shown =
    json && typeof json === "object" && "token" in json ? { ...json, token: "[محجوب]" } : json;
  console.log(JSON.stringify({ step: `${method} ${path}`, status: res.status, body: shown }));
  return { status: res.status, json };
}

let createdId = null;
let deleted = false;
try {
  const anon = await call("GET", "/api/departments", null);
  check("unauthenticated GET rejected (401)", anon.status === 401);

  const login = await call("POST", "/api/auth/login", null, { email, password });
  const token = login.json?.token;
  check("login 200 with token", login.status === 200 && Boolean(token));
  if (!token) throw new Error("فشل تسجيل الدخول — لا رمز.");
  console.log(JSON.stringify({ step: "login user", user: login.json.user }));

  const createdName = `قسم اختبار CRUD ${stamp}`;
  const created = await call("POST", "/api/departments", token, {
    name: createdName,
    code: `TST${stamp}`,
  });
  createdId = created.json?.data?.id ?? created.json?.id ?? null;
  check("create department (201) with id", created.status === 201 && Boolean(createdId));
  if (!createdId) throw new Error("لم يُنشأ قسم الاختبار — لا معرف.");

  const read1 = await call("GET", `/api/departments/${createdId}`, token);
  check(
    "read created department reflects name",
    read1.status === 200 && read1.json?.data?.name === createdName,
  );

  const patchedName = `قسم اختبار CRUD معدّل ${stamp}`;
  const patched = await call("PATCH", `/api/departments/${createdId}`, token, {
    name: patchedName,
  });
  check("patch department (200)", patched.status === 200);

  const read2 = await call("GET", `/api/departments/${createdId}`, token);
  check(
    "re-read reflects patch in database",
    read2.status === 200 && read2.json?.data?.name === patchedName,
  );

  const removed = await call("DELETE", `/api/departments/${createdId}`, token);
  deleted = removed.status === 200 || removed.status === 204;
  check("delete department (200/204)", deleted);

  const after = await call("GET", `/api/departments/${createdId}`, token);
  check("deleted department returns 404", after.status === 404);
} catch (err) {
  console.error(JSON.stringify({ error: String(err?.message ?? err) }));
  if (createdId && !deleted) {
    try {
      const login = await call("POST", "/api/auth/login", null, { email, password });
      const token = login.json?.token;
      if (token) {
        const cleanup = await call("DELETE", `/api/departments/${createdId}`, token);
        console.log(JSON.stringify({ cleanup: "delete test department", status: cleanup.status }));
      }
    } catch {
      console.error("تعذر تنظيف قسم الاختبار — احذفه يدويًا.");
    }
  }
}
const allOk = checks.length > 0 && checks.every((c) => c.ok);
console.log(JSON.stringify({ done: true, allChecksPassed: allOk, checks }));
process.exit(allOk ? 0 : 1);
