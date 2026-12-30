"use client";

/**
 * شاشة القاعات والمعامل — مهمة «القاعات والمعامل» (30 ديسمبر 2026).
 * الربط حي: GET/POST/PATCH/DELETE على /api/rooms (بما فيه
 * building/floor/equipment من خدمة PR #80)، والأقسام من
 * /api/departments، والإشغال من /api/rooms/occupancy (عدّ محاضرات
 * اليوم والأسبوع وشبكة أيام×فترات من lectures الحية بصلاحية
 * halls:view) والحجز اليدوي على /api/room-bookings بفحص تعارض
 * خادمي — وكلها
 * مقيدة بنطاق قسم المستخدم خادميًا. لا بيانات تجريبية؛ غياب الجلسة
 * أو 401/403 رسالة صريحة، وتعذّر الإشغال وحده يعرض «غير متاح» في
 * عموده دون كسر القائمة ولا أصفار مخترعة.
 * حد صادق: حذف القاعة صلاحية halls:delete (مدير النظام في مصفوفة
 * الصلاحيات المعتمدة)؛ رفض الخادم يظهر كما هو.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getSession } from "@/lib/auth/session";
import {
  buildEquipmentRegistry,
  filterRooms,
  isDuplicateRoomInBuilding,
  parseEquipment,
  similarRooms,
  isDuplicateRoomCode,
  joinRooms,
  roomBuildings,
  roomEquipmentValues,
  roomTypeLabel,
  roomTypes,
  roomsOverview,
  validateRoomForm,
  DAY_PERIODS,
  ROOM_LOAD_LABELS,
  ROOM_STATUS_LABELS,
  ROOM_TYPE_LABELS,
  type ApiDepartment,
  type ApiRoom,
  type RoomOccupancy,
  type RoomOccupancyDetail,
  type RoomRow,
  type WeeklyOccupancyGrid,
} from "@/lib/rooms/roomView";

type OccupancyState =
  | {
      kind: "available";
      byRoom: Record<string, RoomOccupancy>;
      details: Record<string, RoomOccupancyDetail>;
      weeklyGrid: WeeklyOccupancyGrid | null;
    }
  | { kind: "unavailable"; reason: string };

type LoadState =
  | { kind: "loading" }
  | { kind: "no-session" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      rows: RoomRow[];
      departments: ApiDepartment[];
      occupancy: OccupancyState;
    };

interface OccupancyResponse {
  generatedAt: string;
  occupancyAvailable: boolean;
  rooms: RoomOccupancy[];
  details?: RoomOccupancyDetail[];
  weeklyGrid: WeeklyOccupancyGrid | null;
}

const EMPTY = {
  department_id: "",
  code: "",
  name: "",
  capacity: "",
  room_type: "classroom",
  status: "active",
  building: "",
  floor: "",
  equipment: "",
};
const inputClass = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (res.status === 401) throw Object.assign(new Error("no-session"), { status: 401 });
  if (res.status === 403) throw Object.assign(new Error("forbidden"), { status: 403 });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? "تعذّر تنفيذ الطلب.");
  return (body?.data ?? body) as T;
}

/** الإشغال وحده: فشله لا يكسر القائمة، بل «غير متاح» بسبب صريح. */
async function loadOccupancy(token: string): Promise<OccupancyState> {
  try {
    const data = await api<OccupancyResponse>("/api/rooms/occupancy", token);
    if (!data.occupancyAvailable) {
      return { kind: "unavailable", reason: "تعذّر جلب محاضرات الجدول من الخدمة." };
    }
    return {
      kind: "available",
      byRoom: Object.fromEntries(data.rooms.map((o) => [o.room_id, o])),
      details: Object.fromEntries((data.details ?? []).map((d) => [d.room_id, d])),
      weeklyGrid: data.weeklyGrid ?? null,
    };
  } catch (e) {
    const s = (e as { status?: number }).status;
    return {
      kind: "unavailable",
      reason:
        s === 403
          ? "لا صلاحية لعرض إشغال القاعات (halls:view)."
          : "تعذّر جلب إشغال القاعات من الخدمة.",
    };
  }
}

export default function RoomsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [building, setBuilding] = useState("");
  const [minCapacity, setMinCapacity] = useState("");
  const [equipment, setEquipment] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmMaintenanceId, setConfirmMaintenanceId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [booking, setBooking] = useState({ room_id: "", starts_at: "", ends_at: "" });

  const load = useCallback(async () => {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    try {
      const [rooms, departments, occupancy] = await Promise.all([
        api<ApiRoom[]>("/api/rooms", session.token),
        api<ApiDepartment[]>("/api/departments", session.token),
        loadOccupancy(session.token),
      ]);
      setState({ kind: "ready", rows: joinRooms(rooms, departments), departments, occupancy });
    } catch (e) {
      const s = (e as { status?: number }).status;
      setState(
        s === 401
          ? { kind: "no-session" }
          : s === 403
            ? { kind: "forbidden" }
            : {
                kind: "error",
                message: "تعذّر تحميل القاعات من الخدمة. تحقق من الاتصال ثم أعد المحاولة.",
              },
      );
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => (state.kind === "ready" ? state.rows : []), [state]);
  const visible = useMemo(
    () =>
      filterRooms(rows, {
        query,
        departmentId: dept || null,
        roomType: type || null,
        status: status || null,
        building: building || null,
        minCapacity:
          minCapacity.trim() !== "" && Number.isFinite(Number(minCapacity))
            ? Number(minCapacity)
            : null,
        equipment: equipment || null,
      }),
    [rows, query, dept, type, status, building, minCapacity, equipment],
  );
  const occupancyRows = useMemo(
    () =>
      state.kind === "ready" && state.occupancy.kind === "available"
        ? Object.values(state.occupancy.byRoom)
        : null,
    [state],
  );
  const overview = roomsOverview(rows, occupancyRows);
  const types = useMemo(() => roomTypes(rows), [rows]);
  const buildings = useMemo(() => roomBuildings(rows), [rows]);
  const equipmentValues = useMemo(() => roomEquipmentValues(rows), [rows]);
  const registry = useMemo(() => buildEquipmentRegistry(rows), [rows]);

  async function save() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    const errs = validateRoomForm(form);
    if (isDuplicateRoomCode(rows, form, editingId ?? undefined)) {
      errs.code = "يوجد رمز قاعة مكرر داخل القسم نفسه.";
    }
    if (isDuplicateRoomInBuilding(rows, form, editingId ?? undefined)) {
      errs.code = "يوجد رمز قاعة مكرر داخل المبنى نفسه.";
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        department_id: form.department_id,
        code: form.code.trim(),
        name: form.name.trim(),
        status: form.status,
      };
      if (form.capacity.trim()) payload.capacity = Number(form.capacity);
      if (form.room_type.trim()) payload.room_type = form.room_type.trim();
      if (form.building.trim()) payload.building = form.building.trim();
      if (form.floor.trim()) payload.floor = Number(form.floor);
      if (form.equipment.trim()) payload.equipment = form.equipment.trim();
      if (editingId)
        await api(`/api/rooms/${editingId}`, session.token, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      else
        await api("/api/rooms", session.token, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      setForm(EMPTY);
      setEditingId(null);
      setMessage(editingId ? "حُفظ تعديل القاعة." : "أُنشئت القاعة وربطت بقسمها.");
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحفظ.");
    } finally {
      setSaving(false);
    }
  }

  /** حجز يدوي: الخادم يرفض التداخل مع اختبار أو حجز قائم برسالة عربية. */
  async function bookRoom() {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    if (!booking.room_id || !booking.starts_at || !booking.ends_at) {
      setMessage("اختر القاعة ووقتي بداية الحجز ونهايته.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await api("/api/room-bookings", session.token, {
        method: "POST",
        body: JSON.stringify({
          room_id: booking.room_id,
          starts_at: new Date(booking.starts_at).toISOString(),
          ends_at: new Date(booking.ends_at).toISOString(),
          status: "confirmed",
        }),
      });
      setBooking({ room_id: "", starts_at: "", ends_at: "" });
      setMessage("تم حجز القاعة دون تعارض مع اختبار أو حجز قائم.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الحجز.");
    } finally {
      setSaving(false);
    }
  }

  /** إيقاف صيانة/إعادة تفعيل: PATCH حالة فقط، بلا نقل تلقائي للمحاضرات. */
  async function setRoomStatus(row: RoomRow, status: string) {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await api(`/api/rooms/${row.id}`, session.token, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setConfirmMaintenanceId(null);
      setMessage(
        status === "maintenance"
          ? `أُوقفت القاعة ${row.code} للصيانة. المحاضرات المستقبلية لم تُنقل تلقائيًا — راجعها يدويًا.`
          : `أُعيد تفعيل القاعة ${row.code} وصارت متاحة في قوائم الجدولة والحجز.`,
      );
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر تغيير حالة القاعة.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: RoomRow) {
    const session = getSession();
    if (!session) {
      setState({ kind: "no-session" });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await api(`/api/rooms/${row.id}`, session.token, { method: "DELETE" });
      setConfirmDeleteId(null);
      if (editingId === row.id) {
        setEditingId(null);
        setForm(EMPTY);
      }
      setMessage(`حُذفت القاعة ${row.code}.`);
      await load();
    } catch (e) {
      const s = (e as { status?: number }).status;
      setMessage(
        s === 403
          ? "لا صلاحية لحذف القاعات (halls:delete لمدير النظام)."
          : e instanceof Error
            ? e.message
            : "تعذّر الحذف.",
      );
      setConfirmDeleteId(null);
    } finally {
      setSaving(false);
    }
  }

  if (state.kind === "loading")
    return (
      <main className="p-6" dir="rtl">
        جارٍ تحميل القاعات…
      </main>
    );
  if (state.kind === "no-session")
    return (
      <main className="p-6" dir="rtl">
        سجّل الدخول أولًا لعرض القاعات والمعامل.{" "}
        <a className="text-blue-700 underline" href="/login">
          تسجيل الدخول
        </a>
      </main>
    );
  if (state.kind === "forbidden")
    return (
      <main className="p-6" dir="rtl">
        لا صلاحية لعرض قاعات هذا القسم.
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="p-6" dir="rtl">
        {state.message}{" "}
        <button type="button" className="text-blue-700 underline" onClick={() => void load()}>
          إعادة المحاولة
        </button>
      </main>
    );

  return (
    <main className="mx-auto max-w-6xl p-4" dir="rtl">
      <h1 className="text-2xl font-bold">القاعات والمعامل</h1>
      <section className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["القاعات", overview.total],
          ["نشطة", overview.active],
          ["في الصيانة", overview.maintenance],
          ["مجموع السعة المعروفة", overview.totalCapacity ?? "—"],
          ["مزدحمة هذا الأسبوع", overview.crowded ?? "غير متاح"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-xl font-bold">{value}</p>
          </div>
        ))}
      </section>
      {state.occupancy.kind === "unavailable" && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          إشغال القاعات غير متاح: {state.occupancy.reason} القائمة نفسها حية من الخدمة.
        </p>
      )}

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            className={inputClass}
            type="search"
            placeholder="بحث بالرمز أو الاسم أو القسم أو النوع أو المبنى أو التجهيزات"
            aria-label="بحث"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className={inputClass}
            aria-label="فلتر القسم"
            value={dept}
            onChange={(e) => setDept(e.target.value)}
          >
            <option value="">كل الأقسام</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name ?? d.code ?? d.id}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر النوع"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">كل الأنواع</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {roomTypeLabel(t)}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر الحالة"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">كل الحالات</option>
            {Object.entries(ROOM_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            aria-label="فلتر المبنى"
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
          >
            <option value="">كل المباني</option>
            {buildings.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <input
            className={inputClass}
            type="number"
            min={1}
            aria-label="سعة دنيا"
            placeholder="سعة دنيا (مثال 40)"
            value={minCapacity}
            onChange={(e) => setMinCapacity(e.target.value)}
          />
          <input
            className={inputClass}
            type="search"
            aria-label="فلتر التجهيزات"
            placeholder="تجهيزات (مثال: جهاز عرض)"
            list="room-equipment-values"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value)}
          />
          <datalist id="room-equipment-values">
            {equipmentValues.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2">القاعة</th>
                <th className="py-2">القسم</th>
                <th className="py-2">النوع</th>
                <th className="py-2">المبنى / الطابق</th>
                <th className="py-2">التجهيزات</th>
                <th className="py-2">السعة</th>
                <th className="py-2">الحالة</th>
                <th className="py-2">الإشغال (اليوم/الأسبوع)</th>
                <th className="py-2">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const occ =
                  state.occupancy.kind === "available" ? state.occupancy.byRoom[row.id] : undefined;
                const detail =
                  state.occupancy.kind === "available"
                    ? state.occupancy.details[row.id]
                    : undefined;
                return (
                  <tr
                    key={row.id}
                    className={`border-b border-slate-100 ${occ?.level === "crowded" ? "bg-amber-50" : ""}`}
                  >
                    <td className="py-2 font-medium">
                      {row.code} — {row.name}
                    </td>
                    <td className="py-2">{row.departmentLabel}</td>
                    <td className="py-2">{roomTypeLabel(row.room_type)}</td>
                    <td className="py-2">
                      {row.building?.trim() ? row.building : "—"}
                      {row.floor !== null && row.floor !== undefined ? ` / طابق ${row.floor}` : ""}
                    </td>
                    <td className="py-2">{row.equipment?.trim() ? row.equipment : "—"}</td>
                    <td className="py-2">{row.capacity ?? "—"}</td>
                    <td className="py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          (row.status ?? "active") === "active"
                            ? "bg-emerald-100 text-emerald-800"
                            : row.status === "maintenance"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {ROOM_STATUS_LABELS[row.status ?? "active"] ?? row.status}
                      </span>
                      {occ && (
                        <span className="mr-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800">
                          {ROOM_LOAD_LABELS[occ.level]}
                        </span>
                      )}
                    </td>
                    <td className="py-2">
                      {occ && occ.todayCount !== null && occ.weekCount !== null ? (
                        <>
                          {occ.todayCount}/{occ.weekCount} محاضرة
                          {detail && detail.weekHours !== null && (
                            <>
                              {" "}
                              · {detail.weekHours} ساعة ({detail.occupancyPercent}٪)
                            </>
                          )}
                          {detail?.nextLecture && (
                            <span className="block text-xs text-slate-500">
                              أقرب محاضرة:{" "}
                              {new Date(detail.nextLecture.starts_at).toLocaleString("ar", {
                                timeZone: "Asia/Aden",
                              })}
                            </span>
                          )}
                        </>
                      ) : (
                        "غير متاح"
                      )}
                    </td>
                    <td className="py-2">
                      {confirmMaintenanceId === row.id ? (
                        <>
                          <span className="text-amber-800">
                            إيقاف {row.code} للصيانة؟
                            {detail && detail.futureCount !== null
                              ? ` لها ${detail.futureCount} محاضرة مستقبلية خلال 30 يومًا ستتأثر ولن تُنقل تلقائيًا.`
                              : " تعذّر عدّ محاضراتها المستقبلية الآن."}
                            {similarRooms(row, rows).length > 0 &&
                              ` بدائل مشابهة: ${similarRooms(row, rows)
                                .map((a) => a.room.code)
                                .join("، ")}.`}{" "}
                          </span>
                          <button
                            type="button"
                            disabled={saving}
                            className="rounded-lg bg-amber-600 px-3 py-1 text-white disabled:opacity-50"
                            onClick={() => void setRoomStatus(row, "maintenance")}
                          >
                            تأكيد الإيقاف
                          </button>{" "}
                          <button
                            type="button"
                            className="rounded-lg bg-slate-100 px-3 py-1"
                            onClick={() => setConfirmMaintenanceId(null)}
                          >
                            إلغاء
                          </button>
                        </>
                      ) : confirmDeleteId === row.id ? (
                        <>
                          <span className="text-red-700">حذف {row.code} نهائيًا؟ </span>
                          <button
                            type="button"
                            disabled={saving}
                            className="rounded-lg bg-red-600 px-3 py-1 text-white disabled:opacity-50"
                            onClick={() => void remove(row)}
                          >
                            تأكيد الحذف
                          </button>{" "}
                          <button
                            type="button"
                            className="rounded-lg bg-slate-100 px-3 py-1"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="rounded-lg bg-slate-100 px-3 py-1"
                            onClick={() => {
                              setEditingId(row.id);
                              setConfirmDeleteId(null);
                              setForm({
                                department_id: row.department_id,
                                code: row.code,
                                name: row.name,
                                capacity: row.capacity?.toString() ?? "",
                                room_type: row.room_type ?? "",
                                status: row.status ?? "active",
                                building: row.building ?? "",
                                floor: row.floor?.toString() ?? "",
                                equipment: row.equipment ?? "",
                              });
                            }}
                          >
                            تعديل
                          </button>{" "}
                          {(row.status ?? "active") === "active" ? (
                            <button
                              type="button"
                              className="rounded-lg bg-amber-50 px-3 py-1 text-amber-800"
                              onClick={() => setConfirmMaintenanceId(row.id)}
                            >
                              إيقاف للصيانة
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={saving}
                              className="rounded-lg bg-emerald-50 px-3 py-1 text-emerald-800 disabled:opacity-50"
                              onClick={() => void setRoomStatus(row, "active")}
                            >
                              إعادة تفعيل
                            </button>
                          )}{" "}
                          <button
                            type="button"
                            className="rounded-lg bg-red-50 px-3 py-1 text-red-700"
                            onClick={() => setConfirmDeleteId(row.id)}
                          >
                            حذف
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-500">
                    {rows.length === 0
                      ? "لا قاعات في نطاق قسمك بعد — أنشئ أول قاعة من النموذج أسفله"
                      : "لا قاعات مطابقة للبحث والفلاتر"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">{editingId ? "تعديل قاعة" : "إنشاء قاعة"}</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            القسم
            <select
              className={inputClass}
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value })}
            >
              <option value="">اختر قسمًا</option>
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name ?? d.code ?? d.id}
                </option>
              ))}
            </select>
            {errors.department_id && <span className="text-red-600">{errors.department_id}</span>}
          </label>
          <label className="text-sm">
            رمز القاعة
            <input
              className={inputClass}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
            {errors.code && <span className="text-red-600">{errors.code}</span>}
          </label>
          <label className="text-sm">
            اسم القاعة
            <input
              className={inputClass}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            {errors.name && <span className="text-red-600">{errors.name}</span>}
          </label>
          <label className="text-sm">
            السعة (اختياري)
            <input
              className={inputClass}
              type="number"
              min={1}
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
            {errors.capacity && <span className="text-red-600">{errors.capacity}</span>}
          </label>
          <label className="text-sm">
            نوع القاعة (نص حر)
            <input
              className={inputClass}
              list="room-types"
              value={form.room_type}
              onChange={(e) => setForm({ ...form, room_type: e.target.value })}
            />
            <datalist id="room-types">
              {[...new Set([...Object.keys(ROOM_TYPE_LABELS), ...types])].map((t) => (
                <option key={t} value={t}>
                  {roomTypeLabel(t)}
                </option>
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            الحالة
            <select
              className={inputClass}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              {Object.entries(ROOM_STATUS_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            المبنى (اختياري)
            <input
              className={inputClass}
              list="room-buildings"
              value={form.building}
              onChange={(e) => setForm({ ...form, building: e.target.value })}
            />
            <datalist id="room-buildings">
              {buildings.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            الطابق (اختياري، السالب لقبو)
            <input
              className={inputClass}
              type="number"
              min={-10}
              max={200}
              value={form.floor}
              onChange={(e) => setForm({ ...form, floor: e.target.value })}
            />
            {errors.floor && <span className="text-red-600">{errors.floor}</span>}
          </label>
          <label className="text-sm">
            التجهيزات (اختياري، نص حر)
            <input
              className={inputClass}
              placeholder="مثال: جهاز عرض، سبورة ذكية"
              value={form.equipment}
              onChange={(e) => setForm({ ...form, equipment: e.target.value })}
            />
          </label>
        </div>
        {message && <p className="mt-3 text-sm">{message}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="rounded-lg bg-blue-700 px-5 py-2 text-white disabled:opacity-50"
          >
            {saving ? "جارٍ الحفظ…" : editingId ? "حفظ التعديل" : "إنشاء القاعة"}
          </button>
          {editingId && (
            <button
              type="button"
              className="rounded-lg bg-slate-100 px-5 py-2"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
                setErrors({});
              }}
            >
              إلغاء التعديل
            </button>
          )}
        </div>
      </section>
      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">سجل التجهيزات</h2>
        <p className="mt-1 text-sm text-slate-600">
          كل تجهيز مسجل والقاعات التي تحمله وحالتها، من نص التجهيزات الحر القائم. فلتر التجهيزات
          أعلى القائمة يصفّي القاعات به.
        </p>
        {registry.activeWithoutEquipment.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            تنبيه نقص: قاعات نشطة بلا تجهيزات مسجلة:{" "}
            {registry.activeWithoutEquipment.map((r) => r.code).join("، ")}.
          </p>
        )}
        {registry.items.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">لا تجهيزات مسجلة في قاعات نطاقك بعد.</p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {registry.items.map((item) => (
              <li key={item.name} className="rounded-lg bg-slate-50 p-3 text-sm">
                <span className="font-bold">{item.name}</span>{" "}
                <span className="text-slate-500">({item.rooms.length} قاعة)</span>
                {item.scarce && (
                  <span className="mr-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                    تجهيز وحيد — نقص عند إيقاف قاعته
                  </span>
                )}
                <span className="block text-xs text-slate-600">
                  {item.rooms
                    .map((r) => `${r.code} (${ROOM_STATUS_LABELS[r.status] ?? r.status})`)
                    .join("، ")}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-500">
          تجهيزات كل قاعة كما سُجلت:{" "}
          {rows
            .filter((r) => parseEquipment(r.equipment).length > 0)
            .map((r) => `${r.code}: ${parseEquipment(r.equipment).join(" + ")}`)
            .join("؛ ") || "لا شيء مسجل بعد"}
        </p>
      </section>
      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">الإشغال الأسبوعي (أيام × فترات)</h2>
        <p className="mt-1 text-sm text-slate-600">
          عدّ محاضرات تبدأ في كل يوم وفترة (صباح 6–12، ظهر 12–17، مساء 17–22 بتوقيت اليمن) في قاعات
          نطاقك المرئية، من lectures الحية — لكشف أيام الفراغ والازدحام. محاضرة تبدأ خارج الفترات
          تُعدّ في مجموع يومها وتُذكر صراحة.
        </p>
        {state.occupancy.kind === "available" && state.occupancy.weeklyGrid ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2">اليوم</th>
                  {DAY_PERIODS.map((period) => (
                    <th key={period.key} className="py-2">
                      {period.label}
                    </th>
                  ))}
                  <th className="py-2">خارج الفترات</th>
                  <th className="py-2">المجموع</th>
                  <th className="py-2">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {state.occupancy.weeklyGrid.days.map((day) => (
                  <tr
                    key={day.dayIndex}
                    className={`border-b border-slate-100 ${day.level === "crowded" ? "bg-amber-50" : ""}`}
                  >
                    <td className="py-2 font-medium">
                      {day.label} <span className="text-slate-400">{day.date}</span>
                    </td>
                    {DAY_PERIODS.map((period) => (
                      <td key={period.key} className="py-2">
                        {day.periods[period.key]}
                      </td>
                    ))}
                    <td className="py-2">{day.outsidePeriods}</td>
                    <td className="py-2 font-bold">{day.total}</td>
                    <td className="py-2">{ROOM_LOAD_LABELS[day.level]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              مجموع محاضرات الأسبوع في قاعاتك المرئية: {state.occupancy.weeklyGrid.totalWeek}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-amber-800">
            شبكة الإشغال الأسبوعي غير متاحة الآن — لا تُعرض أصفار مخترعة.
          </p>
        )}
      </section>
      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">حجز قاعة يدويًا</h2>
        <p className="mt-1 text-sm text-slate-600">
          يُفحص قبل الحفظ عدم وجود اختبار أو حجز متداخل في القاعة نفسها والوقت نفسه، ويُرفض التداخل
          برسالة واضحة.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            className={inputClass}
            aria-label="قاعة الحجز"
            value={booking.room_id}
            onChange={(e) => setBooking({ ...booking, room_id: e.target.value })}
          >
            <option value="">اختر القاعة</option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} — {r.name}
              </option>
            ))}
          </select>
          <input
            className={inputClass}
            type="datetime-local"
            aria-label="بداية الحجز"
            value={booking.starts_at}
            onChange={(e) => setBooking({ ...booking, starts_at: e.target.value })}
          />
          <input
            className={inputClass}
            type="datetime-local"
            aria-label="نهاية الحجز"
            value={booking.ends_at}
            onChange={(e) => setBooking({ ...booking, ends_at: e.target.value })}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void bookRoom()}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            حجز القاعة
          </button>
        </div>
      </section>
    </main>
  );
}
