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
