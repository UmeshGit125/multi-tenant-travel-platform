import { describe, it, expect } from "vitest";
import { ACTIONS, ROLES, type Role, type Action } from "@wl/config";
import { can, type AuthUser } from "@wl/auth";

const T1 = "11111111-1111-1111-1111-111111111111";
const T2 = "22222222-2222-2222-2222-222222222222";
const user = (role: Role, tenantId = T1, id = `${role}-1`): AuthUser => ({ id, role, tenantId });

// Expected matrix, written independently from the implementation, from the PRD "Personas and roles" table.
// "tenant" = allowed on own tenant only. "all" = any tenant (Super Admin).
const PRD: Record<Role, Partial<Record<Action, true>>> = {
  super_admin: Object.fromEntries(ACTIONS.map((a) => [a, true])),
  agency_admin: { "tenant:read": true, "tenant:config:edit": true, "markup:edit": true, "agent:invite": true, "agent:remove": true, "asset:upload": true, "booking:create": true, "booking:read:tenant": true, "booking:read:own": true, "profile:read:own": true },
  agent: { "booking:create": true, "booking:read:tenant": true, "booking:read:own": true, "profile:read:own": true },
  traveler: { "booking:create": true, "booking:read:own": true, "profile:read:own": true },
};

describe("can(): role x action matrix on own tenant", () => {
  for (const role of ROLES) for (const action of ACTIONS) {
    const expected = !!PRD[role][action];
    it(`${role} ${expected ? "CAN" : "cannot"} ${action}`, () => {
      expect(can(user(role), action, { tenantId: T1, ownerId: `${role}-1` })).toBe(expected);
    });
  }
});

describe("can(): tenant confinement", () => {
  for (const role of ["agency_admin", "agent", "traveler"] as Role[]) {
    it(`${role} is denied EVERY action on another tenant's resource`, () => {
      for (const a of ACTIONS) expect(can(user(role), a, { tenantId: T2 }), `${role}:${a}`).toBe(false);
    });
  }
  it("super_admin may act on any tenant", () => {
    for (const a of ACTIONS) expect(can(user("super_admin"), a, { tenantId: T2 })).toBe(true);
  });
  it("missing resource.tenantId does not widen beyond role grants", () => {
    expect(can(user("traveler"), "tenant:create")).toBe(false);
    expect(can(user("agent"), "markup:edit")).toBe(false);
  });
});

describe("can(): ownership", () => {
  it("traveler cannot read another traveler's booking", () => {
    expect(can(user("traveler", T1, "t-1"), "booking:read:own", { tenantId: T1, ownerId: "t-2" })).toBe(false);
  });
  it("traveler can read their own booking", () => {
    expect(can(user("traveler", T1, "t-1"), "booking:read:own", { tenantId: T1, ownerId: "t-1" })).toBe(true);
  });
  it("traveler cannot read tenant-wide bookings", () => {
    expect(can(user("traveler"), "booking:read:tenant", { tenantId: T1 })).toBe(false);
  });
  it("profile:read:own for someone else's profile is denied for non-admin", () => {
    expect(can(user("agent", T1, "a-1"), "profile:read:own", { tenantId: T1, ownerId: "x" })).toBe(false);
  });
});

describe("can(): deny by default", () => {
  it.each([null, undefined])("%s user", (u) => expect(can(u as never, "booking:create", { tenantId: T1 })).toBe(false));
  it("user without tenant / id", () => {
    expect(can({ id: "x", role: "agent", tenantId: "" }, "booking:create")).toBe(false);
    expect(can({ id: "", role: "agent", tenantId: T1 }, "booking:create")).toBe(false);
  });
  it("unknown role", () => expect(can({ id: "x", role: "hacker" as Role, tenantId: T1 }, "booking:create")).toBe(false));
  // deny-by-default: even super_admin ("all") must not be granted an action that is not in ACTIONS
  it("unknown action is denied even for super_admin", () => expect(can(user("super_admin"), "nope" as Action)).toBe(false));
});

describe("PRD role rules", () => {
  it("only super admin creates/suspends tenants, manages domains and reads audit logs", () => {
    for (const a of ["tenant:create", "tenant:suspend", "domain:manage", "audit:read"] as Action[]) {
      expect(ROLES.filter((r) => can(user(r), a, { tenantId: T1 }))).toEqual(["super_admin"]);
    }
  });
  it("agency admin edits own branding/markup/modules and invites agents", () => {
    for (const a of ["tenant:config:edit", "markup:edit", "agent:invite", "agent:remove"] as Action[]) expect(can(user("agency_admin"), a, { tenantId: T1 })).toBe(true);
  });
});
