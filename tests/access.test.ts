import { describe, expect, it } from "vitest";
import { can, resolveAccess } from "@/server/access";

describe("access rules", () => {
  it("gives the owner full control", () => {
    const access = resolveAccess("alice", "alice", null);
    expect(access).toBe("owner");
    for (const action of ["read", "edit", "share", "delete"] as const) {
      expect(can(access, action)).toBe(true);
    }
  });

  it("lets editors read and edit but not share or delete", () => {
    const access = resolveAccess("alice", "bob", "editor");
    expect([can(access, "read"), can(access, "edit"), can(access, "share"), can(access, "delete")]).toEqual([
      true, true, false, false,
    ]);
  });

  it("keeps viewers read-only, but lets them comment (Google Docs' 'commenter')", () => {
    const access = resolveAccess("alice", "bob", "viewer");
    expect(can(access, "read")).toBe(true);
    expect(can(access, "comment")).toBe(true);
    expect(can(access, "edit")).toBe(false);
    expect(can(access, "share")).toBe(false);
  });

  it("denies everything without a share", () => {
    const access = resolveAccess("alice", "carol", null);
    expect(access).toBeNull();
    expect(can(access, "read")).toBe(false);
  });
});
