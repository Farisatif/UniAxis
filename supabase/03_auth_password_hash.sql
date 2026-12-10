-- ترحيل مهمة تسجيل الدخول (الخادم الخلفي) — قرار المدير لإعادة التقديم، 10 ديسمبر 2026.
-- إضافة عمود كلمة المرور المُجزَّأة إلى جدول users.
-- يُشغَّل مرة واحدة في Supabase (SQL Editor)، وآمن لإعادة التشغيل (IF NOT EXISTS).
-- لا تُخزَّن كلمة المرور أبدًا كنص صريح؛ القيم في هذا العمود تجزئات scrypt فقط
-- بالصيغة: scrypt$16384$8$1$<saltHex>$<hashHex> (انظر supabase/03_auth_test_users.sql).

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
