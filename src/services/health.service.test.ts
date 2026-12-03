import { describe, expect, it } from "vitest";
import { buildHealthStatus } from "./health.service";

describe("buildHealthStatus", () => {
  it("تعيد حالة سلامة سليمة بالخدمة والإصدار", () => {
    const health = buildHealthStatus();
    expect(health.service).toBe("uniaxis-backend");
    expect(health.status).toBe("ok");
    expect(health.version).toBe("0.1.0");
    expect(Date.parse(health.timestamp)).not.toBeNaN();
  });
});
