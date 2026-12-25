// Who may do what, in one place. The pages and actions enforce it on the server; the
// same functions decide what the screens offer, so the two cannot disagree.
//
// The clinic's rules (Dec 2026):
//   Owner    everything, and the only one who can remove (deactivate) a team member
//   Admin    adds team members and edits everyone but owners and admins; Accounts,
//            Settings, the audit log and all payouts
//   Manager  all payouts
//   Doctor   their own payouts
// Isomorphic: types only from Prisma, nothing server-side.

import type { Role } from "@prisma/client";

export const ROLES: readonly Role[] = ["OWNER", "ADMIN", "MANAGER", "DOCTOR", "RECEPTIONIST", "ASSISTANT"];

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner", ADMIN: "Admin", MANAGER: "Manager", DOCTOR: "Doctor", RECEPTIONIST: "Receptionist", ASSISTANT: "Assistant",
};

/** Team, Accounts, Settings and the audit log. */
export const OFFICE_ROLES: readonly Role[] = ["OWNER", "ADMIN"];
/** Everyone's payouts, the chamber's included. */
export const PAYOUT_ROLES: readonly Role[] = ["OWNER", "ADMIN", "MANAGER"];

export const canSeeTeam = (role: Role) => OFFICE_ROLES.includes(role);
export const canRemoveStaff = (role: Role) => role === "OWNER";
export const canSeeAllPayouts = (role: Role) => PAYOUT_ROLES.includes(role);

/** The roles this user may give someone. An admin can never make an owner or an admin. */
export const assignableRoles = (role: Role): readonly Role[] =>
  role === "OWNER" ? ROLES : role === "ADMIN" ? ROLES.filter((r) => r !== "OWNER" && r !== "ADMIN") : [];

/**
 * Whether this user may edit that team member. Someone with no login is editable by an
 * admin too, unless they are down as an owner of the clinic.
 */
export const canEditStaff = (
  role: Role, target: { user: { role: Role } | null; doctor: { isOwner: boolean } | null },
): boolean =>
  role === "OWNER" ||
  (role === "ADMIN" && !target.doctor?.isOwner && (!target.user || assignableRoles(role).includes(target.user.role)));
