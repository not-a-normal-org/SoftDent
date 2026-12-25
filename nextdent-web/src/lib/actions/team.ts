"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, hashPassword } from "@/lib/auth";
import { staffHasWork } from "@/lib/team";
import { rxCornerLines, rxCornerProblem, rxCornerText } from "@/lib/rx-print";
import { OFFICE_ROLES, assignableRoles, canEditStaff, canRemoveStaff } from "@/lib/roles";
import type { Prisma } from "@prisma/client";

export type StaffFormState = { error?: string };

const s = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v === "" ? null : v; };
const i = (fd: FormData, k: string) => { const v = s(fd, k); const n = v ? parseInt(v, 10) : NaN; return Number.isFinite(n) ? n : null; };
const f = (fd: FormData, k: string, dflt: number) => { const v = s(fd, k); const n = v ? parseFloat(v) : NaN; return Number.isFinite(n) ? n : dflt; };
const b = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "1";

/** A refusal the person should read, thrown inside a transaction so nothing is half saved. */
class Refused extends Error {}

/**
 * Refuses if this person is the clinic's last working owner login: without one, nobody
 * could let anyone back in. The owner rows are locked first, so two owners deactivating
 * each other at the same moment cannot both succeed.
 */
async function keepAnOwner(tx: Prisma.TransactionClient, personId: number) {
  const owners = await tx.$queryRaw<{ personId: number; activeStatus: boolean }[]>`
    SELECT "personId", "activeStatus" FROM "User" WHERE role = 'OWNER' ORDER BY id FOR UPDATE`;
  const active = owners.filter((o) => o.activeStatus);
  if (active.length === 1 && active[0].personId === personId)
    throw new Refused("This is the last active owner. Make someone else an owner first, or nobody could manage the clinic's logins.");
}

export async function saveStaff(_prev: StaffFormState, fd: FormData): Promise<StaffFormState> {
  const actor = await requireRole(...OFFICE_ROLES);

  const id = i(fd, "id");
  const fullName = s(fd, "fullName");
  if (!fullName) return { error: "Full name is required." };

  const personData = {
    fullName,
    nickName: s(fd, "nickName"),
    primaryPhone: s(fd, "primaryPhone"),
    email: s(fd, "email"),
  };

  const username = s(fd, "username");
  const password = s(fd, "password");
  const roleRaw = s(fd, "role");
  const role = assignableRoles(actor.role).find((r) => r === roleRaw);
  if (username && !role) return { error: roleRaw ? "You can't give someone that role." : "Choose a role." };
  const isDoctor = b(fd, "isDoctor");

  const rxCorner = rxCornerLines(s(fd, "rxHeader"));
  const cornerProblem = isDoctor ? rxCornerProblem(rxCorner) : null;
  if (cornerProblem) return { error: cornerProblem };

  // The chamber keeps what the doctors' shares leave, so the shares can never total
  // more than 100% — past that the payouts page would pay out money never collected.
  if (isDoctor) {
    const cons = f(fd, "consultantSharePct", 20), op = f(fd, "operatorSharePct", 40);
    if (cons < 0 || cons > 100 || op < 0 || op > 100) return { error: "Each share must be between 0 and 100%." };
    if (cons + op > 100) return { error: `Consultant and operator shares add up to ${cons + op}%, leaving the chamber nothing. Keep them at 100% or less.` };
  }

  const passwordHash = username && password ? await hashPassword(password) : null;

  try {
    await prisma.$transaction(async (tx) => {
      const before = id ? await tx.person.findUnique({ where: { id }, include: { user: true, doctor: true } }) : null;
      if (id && !before) throw new Refused("That team member no longer exists.");
      if (before && !canEditStaff(actor.role, before)) throw new Refused("Only an owner can edit this team member.");

      // only an owner switches someone on or off; for anyone else it stays as it is
      const active = canRemoveStaff(actor.role) ? b(fd, "activeStatus") : before?.activeStatus ?? true;
      const loginActive = canRemoveStaff(actor.role) ? active : before?.user?.activeStatus ?? active;
      if (before?.user?.role === "OWNER" && before.user.activeStatus && (!active || (username && role !== "OWNER")))
        await keepAnOwner(tx, before.id);

      // person
      const data = { ...personData, activeStatus: active };
      const personId = id
        ? (await tx.person.update({ where: { id }, data })).id
        : (await tx.person.create({ data })).id;

      // login account
      if (username && role) {
        const taken = await tx.user.findFirst({ where: { username, personId: { not: personId } } });
        if (taken) throw new Refused(`Username “${username}” is already taken.`);
        if (!before?.user && !passwordHash) throw new Refused("Set a password for the new login.");
        const pwd = passwordHash ? { passwordHash, needsPasswordReset: false } : {};
        await tx.user.upsert({
          where: { personId },
          update: { username, role, activeStatus: loginActive, ...pwd },
          create: { personId, username, role, activeStatus: loginActive, ...pwd },
        });
        // a password set here also ends any reset link already in someone's inbox
        if (passwordHash) await tx.passwordReset.updateMany({ where: { user: { personId }, usedAt: null }, data: { usedAt: new Date() } });
      } else if (before?.user) {
        // the login is left alone, but never working for someone switched off
        await tx.user.update({ where: { personId }, data: { activeStatus: loginActive } });
      }

      // doctor profile + revenue contract
      if (isDoctor) {
        const contract = {
          degree: s(fd, "degree"), designation1: s(fd, "designation"), regNo: s(fd, "regNo"),
          rxHeader: rxCornerText(rxCorner) || null,
          consultantSharePct: f(fd, "consultantSharePct", 20),
          operatorSharePct: f(fd, "operatorSharePct", 40),
          deductLabBeforeSplit: b(fd, "deductLabBeforeSplit"),
        };
        await tx.doctor.upsert({
          where: { personId },
          update: contract,
          create: { personId, isOwner: false, activeStatus: "Active", ...contract },
        });
      }

      const from = before?.user?.role ?? null, to = username ? role! : from;
      await tx.auditLog.create({
        data: {
          actorId: actor.id, entity: "staff", entityId: String(personId), action: id ? "update" : "create",
          ...(from !== to ? { diff: { role: { from, to } } } : {}),
        },
      });
    });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error("saveStaff failed", e);
    return { error: "Could not save the staff member." };
  }

  revalidatePath("/team");
  redirect("/team");
}

/**
 * Take someone off the team. With clinic records to their name they are switched off and
 * moved to "Removed"; without any they are deleted. `expectDelete` is what the screen
 * said would happen, so nobody is deleted after a question that promised otherwise.
 */
export async function removeStaff(personId: number, expectDelete: boolean): Promise<{ error?: string }> {
  const actor = await requireRole("OWNER");
  try {
    await prisma.$transaction(async (tx) => {
      await keepAnOwner(tx, personId);
      // locked, so that no record can start naming them between the check and the delete
      await tx.$queryRaw`SELECT id FROM "Doctor" WHERE "personId" = ${personId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE "personId" = ${personId} FOR UPDATE`;
      const del = !(await staffHasWork(tx, personId));
      if (del !== expectDelete) throw new Refused("This person's records have just changed. Reload the page and try again.");

      // signed out for good, so an old session does not come back to life with the login
      await tx.session.deleteMany({ where: { user: { personId } } });
      const person = await tx.person.findUniqueOrThrow({ where: { id: personId }, select: { fullName: true } });
      if (del) {
        await tx.calendarConnection.deleteMany({ where: { user: { personId } } });
        await tx.user.deleteMany({ where: { personId } });
        await tx.doctor.deleteMany({ where: { personId } });
        await tx.person.delete({ where: { id: personId } });
      } else {
        await tx.person.update({ where: { id: personId }, data: { activeStatus: false } });
        await tx.user.updateMany({ where: { personId }, data: { activeStatus: false } });
      }
      await tx.auditLog.create({
        data: { actorId: actor.id, entity: "staff", entityId: String(personId), action: del ? "delete" : "remove", diff: { name: person.fullName } },
      });
    });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error("removeStaff failed", e);
    return { error: "Could not remove them. Please try again." };
  }
  revalidatePath("/team");
  return {};
}

/** Put a removed person back on the team, login included. */
export async function restoreStaff(personId: number): Promise<{ error?: string }> {
  const actor = await requireRole("OWNER");
  try {
    await prisma.$transaction([
      prisma.person.update({ where: { id: personId }, data: { activeStatus: true } }),
      prisma.user.updateMany({ where: { personId }, data: { activeStatus: true } }),
      prisma.auditLog.create({ data: { actorId: actor.id, entity: "staff", entityId: String(personId), action: "restore" } }),
    ]);
  } catch (e) {
    console.error("restoreStaff failed", e);
    return { error: "Could not put them back. Please try again." };
  }
  revalidatePath("/team");
  return {};
}
