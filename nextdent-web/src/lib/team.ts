import "server-only";
import { prisma } from "./prisma";

const STAFF_USER = { username: true, role: true, activeStatus: true } as const;

export function listStaff() {
  return prisma.person.findMany({
    orderBy: { id: "asc" },
    // never the password hash: what a page loads can reach the browser
    include: { user: { select: STAFF_USER }, doctor: true },
  });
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
