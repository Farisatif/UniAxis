import { describe, expect, it } from "vitest";
import { allocationCapacityGuard, allocationCapacityRejection } from "./allocationCapacity";

describe("حارس سعة قاعة التوزيع خادميًا", () => {
  it("يرفض allocated_students أكبر من room_capacity عند الإنشاء", async () => {
    const rejection = await allocationCapacityGuard({
      values: { allocated_students: 61, room_capacity: 60 },
      existing: null,
    });
    expect(rejection).toContain("يتجاوزون سعة القاعة (60)");
  });

  it("يرفض PATCH جزئيًا يرفع المخصص فوق سعة السجل القائم", () => {
    const rejection = allocationCapacityRejection({
      values: { allocated_students: 36 },
      existing: { allocated_students: 35, room_capacity: 35 },
    });
    expect(rejection).not.toBeNull();
  });

  it("يسمح بالمساواة وبغياب السعة", () => {
    expect(
      allocationCapacityRejection({
        values: { allocated_students: 60, room_capacity: 60 },
        existing: null,
      }),
    ).toBeNull();
    expect(
      allocationCapacityRejection({ values: { allocated_students: 60 }, existing: null }),
    ).toBeNull();
  });
});
