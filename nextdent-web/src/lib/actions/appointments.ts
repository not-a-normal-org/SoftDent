"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { busyTime, getBusy } from "@/lib/appointments";
import { clashSubject, findClashes, toHhmm } from "@/lib/appointment-busy";
import { clock12, fromDateInput, toDateInput } from "@/lib/format";

export type ApptFormState = {
  error?: string;
  /** Not saved: the unit or the doctor is already taken. `slot` is the booking that was checked. */
  conflict?: { slot: string; subject: string; with: { id: number; name: string; time: string; where: string }[] };
};

const str = (fd: FormData, k: string) => {
  const s = String(fd.get(k) ?? "").trim();
  return s === "" ? null : s;
};
const int = (fd: FormData, k: string) => {
  const s = str(fd, k);
  const n = s ? Number.parseInt(s, 10) : NaN;
  return Number.isFinite(n) ? n : null;
};
/**
 * "2026-11-05" + "15:30" → the instant the clinic's own clock read that.
 *
 * `new Date("2026-11-05T15:30")` parses in the HOST's zone. That was right only for
 * as long as the host happened to be Dhaka; on a UTC machine every appointment moved
 * six hours. It must change together with `dayRange` in lib/appointments.ts, which
 * buckets the day — fixing one side alone shifts every appointment into the wrong
 * day rather than the wrong hour.
 */
const combine = (date: string | null, time: string | null) => {
  if (!date) return null;
  return fromDateInput(date, time ?? "00:00");
};

export async function saveAppointment(_prev: ApptFormState, fd: FormData): Promise<ApptFormState> {
  const user = await requireUser();

  const id = int(fd, "id");
  // booked for someone with no patient record: the name and phone go on the booking
  const guest = str(fd, "guest") === "1";
  const patientId = guest ? null : int(fd, "patientId");
  const guestName = guest ? str(fd, "guestName") : null;
  const dateStr = str(fd, "appointmentDate");
  if (guest && !guestName) return { error: "Enter the person's name." };
  if (!guest && !patientId) return { error: "Select a patient." };
  if (!dateStr) return { error: "Pick a date." };

  const startsAt = combine(dateStr, str(fd, "startTime"));
  const endsAt = combine(dateStr, str(fd, "endTime"));
  // Both times are paired with the one date this form submits, so an end "before" the
  // start is not an overnight booking — it is an appointment stored ending ~a day
  // before it begins, which every day view and duration then reads wrong.
  if (startsAt && endsAt && +endsAt <= +startsAt) {
    return { error: "The end time must be after the start time." };
  }

  const data = {
    patientId,
    guestName,
    guestPhone: guest ? str(fd, "guestPhone") : null,
    doctorId: int(fd, "doctorId"),
    allocatedUnit: str(fd, "allocatedUnit"),
    appointmentDate: combine(dateStr, null),
    startsAt,
    endsAt,
    status: str(fd, "status") ?? "PENDING",
    note: str(fd, "note"),
  };

  // the patient's timeline; a guest has none until the booking is moved to their record
  const addToTimeline = (pid: number, refId: number) => prisma.patientEvent.create({
    data: { patientId: pid, eventType: "appointment", refId, occurredAt: startsAt ?? data.appointmentDate ?? new Date(), summary: `Appointment${data.allocatedUnit ? ` (${data.allocatedUnit})` : ""}` },
  });

  try {
    const before = id
      ? await prisma.appointment.findUnique({
          where: { id },
          select: { patientId: true, doctorId: true, allocatedUnit: true, startsAt: true, endsAt: true, status: true },
        })
      : null;

    // A warning, not a rule: the clinic does double-book on purpose. Editing a note or a
    // status on a booking that already holds its place is not worth asking about again.
    const held = !!before && before.status !== "CANCELLED"
      && +(before.startsAt ?? 0) === +(startsAt ?? 0) && +(before.endsAt ?? 0) === +(endsAt ?? 0);
    const unit = held && before.allocatedUnit === data.allocatedUnit ? null : data.allocatedUnit;
    const doctorId = held && before.doctorId === data.doctorId ? null : data.doctorId;
    // the form always sends an end; without one, the shortest booking is checked
    const time = busyTime({ startsAt, endsAt, status: data.status }, 5);
    if (startsAt && time && (unit || doctorId)) {
      const conflicts = findClashes({ id, unit, doctorId, ...time }, await getBusy(toDateInput(startsAt)));
      // Only the bookings the user was shown are accepted, so one made by a colleague
      // since the warning appeared is still raised.
      const accepted = new Set((str(fd, "acceptedConflicts") ?? "").split(",").map(Number));
      if (conflicts.some((c) => !accepted.has(c.id))) {
        return {
          conflict: {
            slot: str(fd, "slot") ?? "",
            subject: clashSubject(conflicts, unit, conflicts.find((c) => c.sameDoctor)?.doctorName ?? null),
            with: conflicts.map((c) => ({
              id: c.id, name: c.name, time: `${clock12(toHhmm(c.start))} – ${clock12(toHhmm(c.end))}`,
              where: [c.unit, c.doctorName].filter(Boolean).join(", "),
            })),
          },
        };
      }
    }

    if (id) {
      await prisma.appointment.update({ where: { id }, data });
      if (before && before.patientId === null && patientId) await addToTimeline(patientId, id);
      await prisma.auditLog.create({ data: { actorId: user.id, entity: "appointment", entityId: String(id), action: "update" } });
    } else {
      const appt = await prisma.appointment.create({ data });
      if (patientId) await addToTimeline(patientId, appt.id);
      await prisma.auditLog.create({ data: { actorId: user.id, entity: "appointment", entityId: String(appt.id), action: "create" } });
    }
  } catch (e) {
    console.error("saveAppointment failed", e);
    return { error: "Could not save the appointment. Please try again." };
  }

  revalidatePath("/appointments");
  redirect(`/appointments?date=${dateStr}`);
}

// quick status change from the day view
export async function setAppointmentStatus(id: number, status: string) {
  const user = await requireUser();
  await prisma.appointment.update({ where: { id }, data: { status } });
  await prisma.auditLog.create({ data: { actorId: user.id, entity: "appointment", entityId: String(id), action: "status" } });
  revalidatePath("/appointments");
}
