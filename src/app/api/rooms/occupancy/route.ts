import { createRoomOccupancyHandler } from "@/lib/api/roomOccupancy";

/**
 * /api/rooms/occupancy — إشغال القاعات من lectures الحية
 * (مهمة «القاعات والمعامل»، 30 ديسمبر 2026). GET فقط: عدّ محاضرات
 * اليوم والأسبوع وتصنيف فراغ/ازدحام لكل قاعة مرئية، بصلاحية
 * halls:view وعزل قسم القاعة؛ تعذر جلب المحاضرات يعيد
 * occupancyAvailable=false وعدّادات null لا أصفارًا مخترعة.
 * مقطع ثابت يسبق [id] في App Router فلا يلتبس بمعرّف قاعة.
 */
export const GET = createRoomOccupancyHandler();
