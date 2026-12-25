import "server-only";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { prisma } from "./prisma";
import { requireUser } from "./auth";
import { canSeeAllPayouts } from "./roles";

export type PayoutViewer = { role: Role; all: true } | { role: Role; all: false; doctorId: number };

/**
 * Who is looking at payouts: someone who may see everyone's, or a doctor who may see
 * their own. Anyone else is sent away. Every payout page starts here.
 */
export async function requirePayoutViewer(): Promise<PayoutViewer> {
  const user = await requireUser();
  if (canSeeAllPayouts(user.role)) return { role: user.role, all: true };
  if (user.role === "DOCTOR") {
    const doctor = await prisma.doctor.findFirst({ where: { person: { user: { id: user.id } } }, select: { id: true } });
    if (doctor) return { role: user.role, all: false, doctorId: doctor.id };
  }
  redirect("/patients?forbidden=1");
}
