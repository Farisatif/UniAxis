/**
 * حارس سعة قاعة التوزيع خادميًا (إصلاح الإرجاع النهائي): يرفض
 * قبل الكتابة أي توزيع يتجاوز فيه allocated_students سعة
 * room_capacity عند وجودها، فلا يعتمد المنع على الواجهة وحدها.
 * يقابله قيد CHECK في supabase/23_exam_room_allocations.sql.
 * PATCH جزئي يُدمج مع السجل القائم قبل الفحص.
 */
export function allocationCapacityRejection(event: {
  values: Record<string, unknown>;
  existing: Record<string, unknown> | null;
}): string | null {
  const merged = { ...(event.existing ?? {}), ...event.values };
  const allocated = merged.allocated_students;
  const capacity = merged.room_capacity;
  if (typeof allocated !== "number" || typeof capacity !== "number") return null;
  if (allocated > capacity) {
    return `الطلاب المخصصون للقاعة (${allocated}) يتجاوزون سعة القاعة (${capacity}).`;
  }
  return null;
}

/** خطاف beforeWrite لمسارات /api/exam-allocations. */
export async function allocationCapacityGuard(event: {
  values: Record<string, unknown>;
  existing: Record<string, unknown> | null;
}): Promise<string | null> {
  return allocationCapacityRejection(event);
}
