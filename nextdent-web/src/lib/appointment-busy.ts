// Isomorphic rules for when two bookings clash. The day view, the booking form and the
// save action all use this file, so what the form calls free is what the save accepts.

/** A booking that holds a time, on one clinic day. Times are minutes after midnight. */
export type Busy = {
  id: number;
  name: string;
  unit: string | null;
  doctorId: number | null;
  doctorName: string | null;
  start: number;
  end: number;
};

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m; // NaN for anything that is not a time
};
export const toHhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

type Wanted = { id?: number | null; unit: string | null; doctorId: number | null; start: number; end: number };
export type Clash = Busy & { sameUnit: boolean; sameDoctor: boolean };

/** Bookings that need the same unit or the same doctor at the same time. Back-to-back is fine. */
export function findClashes(w: Wanted, busy: Busy[]): Clash[] {
  return busy.flatMap((b) => {
    if (b.id === w.id || b.start >= w.end || b.end <= w.start) return [];
    const sameUnit = !!w.unit && b.unit === w.unit;
    const sameDoctor = !!w.doctorId && b.doctorId === w.doctorId;
    return sameUnit || sameDoctor ? [{ ...b, sameUnit, sameDoctor }] : [];
  });
}

/** "Unit-1", "Dr. Karim" or "Unit-1 and Dr. Karim": whatever the clashes are about. */
export function clashSubject(clashes: { sameUnit: boolean; sameDoctor: boolean }[], unit: string | null, doctor: string | null) {
  return [clashes.some((c) => c.sameUnit) && unit, clashes.some((c) => c.sameDoctor) && (doctor ?? "The doctor")]
    .filter(Boolean).join(" and ");
}

/** The first slot free for this unit and doctor that is not over by `now`, or null. */
export function firstFreeSlot(slots: string[], minutes: number, w: { unit: string | null; doctorId: number | null }, busy: Busy[], now = 0) {
  return slots.find((s) => {
    const start = toMinutes(s);
    return start + minutes > now && findClashes({ ...w, start, end: start + minutes }, busy).length === 0;
  }) ?? null;
}

/** A booking as the day and week views show it. `start` and `end` are null when it holds no time. */
export type Booking = Omit<Busy, "start" | "end"> & {
  start: number | null;
  end: number | null;
  status: string | null;
  /** null for someone booked without a patient record */
  patientId: number | null;
  phone: string | null;
  treatment: string | null;
  note: string | null;
  /** the booked time in words, for a cancelled one, which no longer holds it */
  time: string | null;
  /** texts sent about it, latest first */
  sms: { id: number; key: string | null; status: string; error: string | null; at: Date; automatic: boolean; /** it told a time that has since changed */ oldTime: boolean }[];
  /** still to come, not cancelled, and with a mobile number */
  canText: boolean;
  /** null when the booking came from the old system, which did not record it */
  enteredBy: { name: string; at: Date } | null;
  /** the last person to change it, if anyone has */
  changedBy: { name: string; at: Date } | null;
};

/** The day's rows, in minutes: opening hours, stretched in whole slots to take in bookings outside them. */
export function slotRows(openAt: number, closeAt: number, step: number, bookings: { start: number; end: number }[]) {
  const first = Math.min(openAt, ...bookings.map((b) => b.start));
  const to = Math.min(24 * 60, Math.max(closeAt, ...bookings.map((b) => b.end)));
  const rows: number[] = [];
  for (let t = Math.max(0, openAt - Math.ceil((openAt - first) / step) * step); t < to; t += step) rows.push(t);
  return rows;
}

/** The slots of one unit still to come, within opening hours, that no booking touches. */
export const freeSlots = (rows: number[], step: number, openAt: number, closeAt: number, now: number, mine: { start: number; end: number }[]) =>
  rows.filter((t) => t >= openAt && t + step <= closeAt && t >= now && !mine.some((b) => b.start < t + step && b.end > t));

/** "Unit-2" before "Unit-10". */
export const byUnitName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
