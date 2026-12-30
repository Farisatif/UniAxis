/**
 * إشغال القاعات — مهمة «القاعات والمعامل» (30 ديسمبر 2026).
 *
 * مسار مخصص GET /api/rooms/occupancy بدل مورد lectures عام: لا
 * اعتماد على عمل الجداول غير المدموج، ولا كشف لصفوف محاضرات خام
 * (مقرر/دكتور/شعبة) لمن يحتاج عدّ القاعات فقط.
 *
 * البوابات بالترتيب:
 * 1) مصادقة ونطاق قسم (authorizeResource قراءة) — بلا جلسة 401.
 * 2) صلاحية halls:view من المنح الحية (role_permissions)؛ مدير
 *    النظام (النطاق العالمي) يتجاوز فحص المنحة كما يتجاوز عزل
 *    القسم، ومن لا منحة له 403 صريح.
 * 3) عزل القسم: القاعات داخل أقسام المنفّذ فقط (filterVisible على
 *    department_id مباشرة)، والمحاضرات تُجلب لقاعات مرئية حصرًا —
 *    محاضرة قاعة قسم آخر لا تدخل العدّ ولا تظهر.
 *
 * تعذّر جلب المحاضرات لا يكسر المسار ولا يخترع أصفارًا: الرد
 * occupancyAvailable=false وعدّادات null وتصنيف unknown، فتعرض
 * الشاشة «غير متاح» صراحة (قانون الأرقام الصادقة في CONTRIBUTING).
 */
import type { NextRequest } from "next/server";
import { forbidden } from "@/lib/errors/app-error";
import { successResponse, withErrorHandler } from "@/lib/errors/error-handler";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  buildRoomOccupancy,
  buildRoomOccupancyDetails,
  buildWeeklyOccupancyGrid,
  dayWeekWindow,
  type ApiLecture,
  type ApiRoom,
} from "@/lib/rooms/roomView";
import { authorizeResource, fetchActorPermissions, type Authorize } from "./authorize";
import { filterVisible } from "./departmentIsolation";
import { SupabaseResourceRepository } from "./resourceRepository";
import { specByPath } from "./resources";

export interface RoomOccupancyDeps {
  authorize?: Authorize;
  /** هل يملك المنفّذ منحة halls:view الحية؟ */
  hasHallsView?: (userId: string) => Promise<boolean>;
  listRooms?: () => Promise<ApiRoom[]>;
  /** محاضرات تبدأ داخل [fromIso, toIso) للقاعات المعطاة حصرًا. */
  listLectures?: (
    roomIds: readonly string[],
    fromIso: string,
    toIso: string,
  ) => Promise<ApiLecture[]>;
  now?: () => Date;
}

async function liveHasHallsView(userId: string): Promise<boolean> {
  const actor = await fetchActorPermissions(userId);
  return [...actor.grantsByRole.values()].some((grants) => grants.has("halls:view"));
}

async function liveListLectures(
  roomIds: readonly string[],
  fromIso: string,
  toIso: string,
): Promise<ApiLecture[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getAdminClient()
    .from("lectures")
    .select("id,room_id,starts_at,ends_at,status")
    .in("room_id", [...roomIds])
    .gte("starts_at", fromIso)
    .lt("starts_at", toIso);
  if (error) throw error;
  return (data ?? []) as ApiLecture[];
}

/** بناء معالج GET للإشغال فوق تبعيات قابلة للحقن للاختبارات. */
export function createRoomOccupancyHandler(deps: RoomOccupancyDeps = {}) {
  const authorize = deps.authorize ?? authorizeResource;
  const hasHallsView = deps.hasHallsView ?? liveHasHallsView;
  const listRooms =
    deps.listRooms ??
    (() =>
      new SupabaseResourceRepository(specByPath("rooms")).list() as Promise<unknown> as Promise<
        ApiRoom[]
      >);
  const listLectures = deps.listLectures ?? liveListLectures;
  const now = deps.now ?? (() => new Date());

  return withErrorHandler(async (request: NextRequest) => {
    const scope = await authorize(request, "read");
    if (!scope.global) {
      let allowed = false;
      try {
        allowed = await hasHallsView(scope.userId);
      } catch {
        allowed = false;
      }
      if (!allowed) {
        throw forbidden("لا صلاحية لعرض إشغال القاعات (halls:view).");
      }
    }
    const rooms = await listRooms();
    const visible = filterVisible(scope, rooms, (room) => ({
      departmentIds: [room.department_id],
    }));
    const at = now();
    const window = dayWeekWindow(at);
    let lectures: ApiLecture[] | null;
    try {
      lectures = await listLectures(
        visible.map((r) => r.id),
        new Date(window.weekStart).toISOString(),
        new Date(at.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      );
    } catch {
      // تعذر جلب المحاضرات: إشغال «غير متاح» صريح لا أصفار مخترعة.
      lectures = null;
    }
    return successResponse({
      generatedAt: at.toISOString(),
      occupancyAvailable: lectures !== null,
      rooms: buildRoomOccupancy(visible, lectures, at),
      // شبكة الأسبوع (أيام × صباح/ظهر/مساء) من المحاضرات نفسها
      // وللقاعات المرئية حصرًا؛ null عند تعذر الجلب لا أصفار.
      weeklyGrid: buildWeeklyOccupancyGrid(lectures, at),
      // نسبة/ساعات وأقرب محاضرة وعدّ مستقبلي 30 يومًا لتنبيه الصيانة.
      details: buildRoomOccupancyDetails(visible, lectures, at),
    });
  });
}
