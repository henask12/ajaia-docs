import type { ShareRole } from "@/db/schema";

export type Access = "owner" | ShareRole;
export type Action = "read" | "comment" | "edit" | "share" | "delete";

/** Resolve a user's access level to a document. `null` means no access at all. */
export function resolveAccess(
  ownerId: string,
  userId: string,
  shareRole: ShareRole | null | undefined,
): Access | null {
  if (ownerId === userId) return "owner";
  return shareRole ?? null;
}

// Viewers can comment but not change content, like Google Docs' "commenter" role.
const ALLOWED: Record<Access, readonly Action[]> = {
  owner: ["read", "comment", "edit", "share", "delete"],
  editor: ["read", "comment", "edit"],
  viewer: ["read", "comment"],
};

export function can(access: Access | null, action: Action): boolean {
  return access !== null && ALLOWED[access].includes(action);
}
