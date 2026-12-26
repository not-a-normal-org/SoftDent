"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { OFFICE_ROLES } from "@/lib/roles";
import { upcomingInUnit } from "@/lib/appointments";

export type UnitFormState = { error?: string; added?: string };

const changed = () => { revalidatePath("/settings/units"); revalidatePath("/appointments"); };

export async function addUnit(_prev: UnitFormState, fd: FormData): Promise<UnitFormState> {
  const user = await requireRole(...OFFICE_ROLES);
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { error: "Enter a name for the unit." };
  if (name.length > 20) return { error: "Use at most 20 characters." };
  try {
    const units = await prisma.unit.findMany();
    const same = units.find((u) => u.name.toLowerCase() === name.toLowerCase());
    if (same) return { error: `${same.name} is already in the list.` };
    const unit = await prisma.unit.create({ data: { name } });
    await prisma.auditLog.create({ data: { actorId: user.id, entity: "unit", entityId: String(unit.id), action: "create", diff: { name } } });
  } catch (e) {
    console.error("addUnit failed", e);
    return { error: "Could not add the unit. Please try again." };
  }
  changed();
  return { added: name };
}

/** Takes a unit off the schedule. Past bookings keep its name; ones still to come have to be moved first. */
export async function removeUnit(id: number): Promise<{ error?: string }> {
  const user = await requireRole(...OFFICE_ROLES);
  try {
    const unit = await prisma.unit.findUnique({ where: { id } });
    if (!unit) return {};
    if ((await prisma.unit.count()) <= 1) return { error: "The clinic needs at least one unit." };
    const n = await upcomingInUnit(unit.name);
    if (n > 0) return { error: `${unit.name} still has ${n} booking${n === 1 ? "" : "s"} today or later. Move or cancel ${n === 1 ? "it" : "them"} first.` };
    await prisma.unit.delete({ where: { id } });
    await prisma.auditLog.create({ data: { actorId: user.id, entity: "unit", entityId: String(id), action: "delete", diff: { name: unit.name } } });
  } catch (e) {
    console.error("removeUnit failed", e);
    return { error: "Could not remove the unit. Please try again." };
  }
  changed();
  return {};
}
