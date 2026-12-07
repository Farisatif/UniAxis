import { describe, expect, it } from "vitest";
import { generateRequestId, getRequestId, REQUEST_ID_HEADER } from "./request-id";

describe("generateRequestId", () => {
  it("يولّد معرّفاً بصيغة req_<uuid> وفريداً في كل مرة", () => {
    const first = generateRequestId();
    const second = generateRequestId();
    expect(first).toMatch(/^req_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(first).not.toBe(second);
  });
});

describe("getRequestId", () => {
  it("يقرأ معرّف الطلب من ترويسة x-request-id إن وجد", () => {
    const headers = new Headers({ [REQUEST_ID_HEADER]: "req_from-client-1" });
    expect(getRequestId({ headers })).toBe("req_from-client-1");
  });

  it("يولّد معرّفاً جديداً عند غياب الترويسة", () => {
    expect(getRequestId({ headers: new Headers() })).toMatch(/^req_/);
  });

  it("يولّد معرّفاً جديداً عند فراغ قيمة الترويسة", () => {
    const headers = new Headers({ [REQUEST_ID_HEADER]: "   " });
    expect(getRequestId({ headers })).toMatch(/^req_/);
  });
});
