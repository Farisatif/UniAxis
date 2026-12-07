import { clearAllUserData } from '@/lib/storage/localDb';

// حالة مؤقتة قابلة للاستبدال لاحقاً عند الربط بالخادم
export const mockAuth = {
  isAuthenticated: true, // لتجربة التحويل لصفحة الدخول غيّرها إلى false
  role: "admin", // الأدوار الممكنة: "admin" | "academic" | "student"
};

// دالة تسجيل الخروج المربوطة بمسح التخزين المحلي (IndexedDB)
export async function logoutUser() {
  mockAuth.isAuthenticated = false;
  await clearAllUserData();
  if (typeof window !== 'undefined') {
    window.localStorage.clear();
  }
  console.log('[authMock] تم تسجيل الخروج ومسح جميع بيانات المستخدم المحلية.');
}