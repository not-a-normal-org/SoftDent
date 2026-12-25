import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const STAFF_USER = { username: true, role: true, activeStatus: true } as const;

// what a person has done, other than signing in and out
const WORK = {
  user: { _count: { select: { auditLogs: { where: { entity: { not: "auth" } } } } } },
  doctor: { _count: { select: { patients: true, appointments: true, treatmentLines: true, prescriptions: true } } },
} as const;

type Counted = { user: { _count: { auditLogs: number } } | null; doctor: { _count: Record<string, number> } | null };

/**
 * Whether clinic records name this person. If so they are only ever taken off the team:
 * deleting them would blank the doctor on patients and prescriptions, and lose payouts.
 */
const hasWork = (p: Counted): boolean =>
  (p.user?._count.auditLogs ?? 0) > 0 || Object.values(p.doctor?._count ?? {}).some((n) => n > 0);

/** `hasWork` for one person, inside the transaction that removes them. */
export async function staffHasWork(tx: Prisma.TransactionClient, personId: number): Promise<boolean> {
  const p = await tx.person.findUniqueOrThrow({
    where: { id: personId },
    select: { user: { select: WORK.user }, doctor: { select: WORK.doctor } },
  });
  return hasWork(p);
}

export async function listStaff() {
  const people = await prisma.person.findMany({
    orderBy: { id: "asc" },
    // never the password hash: what a page loads can reach the browser
    include: { user: { select: { ...STAFF_USER, ...WORK.user } }, doctor: { include: WORK.doctor } },
  });
  return people.map((p) => ({ ...p, hasWork: hasWork(p) }));
}

/** Everyone who could log in and run the clinic. The last of them can't be deactivated. */
export const activeOwnerPersonIds = async (): Promise<number[]> =>
  (await prisma.user.findMany({ where: { role: "OWNER", activeStatus: true }, select: { personId: true } })).map((u) => u.personId);

export function getStaff(personId: number) {
  return prisma.person.findUnique({
    where: { id: personId },
    include: { user: { select: STAFF_USER }, doctor: true },
  });
}
