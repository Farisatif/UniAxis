import { describe, expect, it } from "vitest";
import { decideRoleRead, roleScopeKind, ROLE_SCOPE_MAP } from "./roleScope";

describe("تقييد البيانات حسب القسم: خريطة النطاقات", () => {
  it("مدير النظام وحده عالمي، والإداريون قسميون، والدكتور شعبه، والطالب نفسه", () => {
    expect(roleScopeKind(["admin"])).toBe("global");
    expect(roleScopeKind(["head"])).toBe("department");
    expect(roleScopeKind(["secretary"])).toBe("department");
    expect(roleScopeKind(["doctor"])).toBe("own_sections");
    expect(roleScopeKind(["student"])).toBe("self");
    expect(roleScopeKind(["unknown-role"])).toBe("none");
    expect(Object.keys(ROLE_SCOPE_MAP)).toContain("supervisor");
  });
  it("أوسع دور يفوز ولا يورث العالمي لغير المدير", () => {
    expect(roleScopeKind(["student", "head"])).toBe("department");
    expect(roleScopeKind(["doctor", "student"])).toBe("own_sections");
  });
});
describe("تقييد البيانات حسب القسم: قرار القراءة", () => {
  it("طالب يرى صفه فقط ولا قوائم أقسام أخرى", () => {
    const base = { roleNames: ["student"], userId: "u1" };
    expect(decideRoleRead({ ...base, resource: "students", row: { user_id: "u1" } })).toBe(true);
    expect(decideRoleRead({ ...base, resource: "students", row: { user_id: "u2" } })).toBe(false);
    expect(decideRoleRead({ ...base, resource: "sections", row: { id: "s1" } })).toBe(false);
    expect(decideRoleRead({ ...base, resource: "users", row: { id: "u2" } })).toBe(false);
  });
  it("دكتور يرى شعبه المسندة فقط، ورئيس القسم يرى قسمه", () => {
    expect(
      decideRoleRead({
        roleNames: ["doctor"],
        userId: "d1",
        resource: "sections",
        row: { id: "s1" },
        ownedSectionIds: ["s1"],
      }),
    ).toBe(true);
    expect(
      decideRoleRead({
        roleNames: ["doctor"],
        userId: "d1",
        resource: "sections",
        row: { id: "s2" },
        ownedSectionIds: ["s1"],
      }),
    ).toBe(false);
    expect(
      decideRoleRead({
        roleNames: ["head"],
        userId: "h1",
        resource: "sections",
        row: { id: "s2" },
      }),
    ).toBe(true);
  });
});
