import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { doctorList } from "./lookups";
import { CLOSED_STATUSES, PRESENT_STATUSES, STATUSES, type StatusKey } from "./appointment-constants";
import { byUnitName, toMinutes, type Booking, type Busy } from "./appointment-busy";
import { fmtTime, fromDateInput, toDateInput, toTimeInput } from "./format";
import { rangeBounds, type DateRange } from "./date-range";
import { patientSearchSql } from "./patients";
import { sqlInstant } from "./sql";
import { normalisePhone } from "./sms-text";

/**
 * The clinic's calendar day containing `date`, as an instant range.
 *
 * Host-local before, which paired with a host-local `combine()` and so happened to
 * work while the host was Dhaka. Both sides now reckon in Asia/Dhaka explicitly, so
 * the schedule is the same whatever machine serves it.
 */
const dayRange = (date: Date) => {
  const start = fromDateInput(toDateInput(date), "00:00")!;
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
};

const apptInclude = {
  patient: { select: { id: true, fullName: true, primaryPhone: true } },
  doctor: { include: { person: true } },
};
const apptOrder = [{ startsAt: "asc" as const }, { id: "asc" as const }];

export const APPT_PAGE_SIZE = 100;

export type ApptFilter = { doctorId?: number | null; status?: StatusKey | null };
const filterWhere = (f: ApptFilter): Prisma.AppointmentWhereInput => ({
  ...(f.doctorId ? { doctorId: f.doctorId } : {}),
  // no status, or one this app does not know, shows as Pending everywhere
  ...(f.status === "PENDING" ? { OR: [{ status: null }, { status: { notIn: STATUSES.map((s) => s.key).filter((k) => k !== "PENDING") } }] }
    : f.status ? { status: f.status } : {}),
});

/** Every appointment booked on the range's days, in calendar order, a page at a time. */
export async function getAppointmentsInRange(range: DateRange, page = 1, filter: ApptFilter = {}) {
  const { start, end } = rangeBounds(range);
  const where = { appointmentDate: { gte: start, lt: end }, ...filterWhere(filter) };
  const total = await prisma.appointment.count({ where });
  const pages = Math.max(1, Math.ceil(total / APPT_PAGE_SIZE));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await prisma.appointment.findMany({
    where,
    include: apptInclude,
    // the day first: a booking with no start time still belongs under its own date
    orderBy: [{ appointmentDate: "asc" }, ...apptOrder],
    skip: (p - 1) * APPT_PAGE_SIZE,
    take: APPT_PAGE_SIZE,
  });
  return { rows, total, page: p, pages };
}

// ── missed appointments ────────────────────────────────────────────────────────
// Booked for a time that has passed and never closed (marked done or cancelled).
// The old "Overdue" panel showed the 50 oldest of these with no way to reach the
// rest; there are hundreds, so they are now listed per day on the page and in full,
// searchable and paged, in a dialog fed by /api/appointments/missed.

export const MISSED_SORTS = ["date", "patient", "doctor", "status"] as const;
export type MissedSort = (typeof MISSED_SORTS)[number];
export const MISSED_PAGE_SIZE = 25;

/** The statuses a missed appointment can carry — everything that does not close it. */
export const OPEN_STATUS_KEYS = STATUSES.map((s) => s.key).filter((k) => !CLOSED_STATUSES.includes(k));

export type MissedRow = {
  id: number;
  appointmentDate: Date | null;
  startsAt: Date | null;
  endsAt: Date | null;
  status: StatusKey;
  allocatedUnit: string | null;
  note: string | null;
  /** null for someone booked without a patient record */
  patientId: number | null;
  patientName: string;
  phone: string | null;
  doctorId: number | null;
  doctorName: string | null;
};

/**
 * "Missed" as of `now`: the booked start time has passed (or, with no start time, the
 * whole booked day has) and the status does not close it. Past the start rather than
 * past the day, so the 3pm patient who has not been marked done shows up as missed at
 * 3:01 on the day itself, not only from tomorrow.
 */
function missedSql(now: Date): Prisma.Sql {
  const { start: today } = dayRange(now);
  return Prisma.sql`(a.status IS NULL OR a.status NOT IN (${Prisma.join(CLOSED_STATUSES)}))
    AND NOT (a.status IS NOT NULL AND a.status IN (${Prisma.join(PRESENT_STATUSES)}) AND a."appointmentDate" >= ${sqlInstant(today)})
    AND (a."startsAt" < ${sqlInstant(now)} OR (a."startsAt" IS NULL AND a."appointmentDate" < ${sqlInstant(today)}))`;
}

// A null or unrecognised status reads as Pending everywhere (`statusMeta`), so it
// counts, filters and sorts as Pending here too.
const STATUS_KEY_SQL = Prisma.sql`(CASE WHEN a.status IN (${Prisma.join(OPEN_STATUS_KEYS)}) THEN a.status ELSE 'PENDING' END)`;

// Column names cannot be bound as parameters, so the sort comes from this fixed map
// and nothing the visitor sent ever reaches the ORDER BY as text.
const MISSED_SORT_SQL: Record<MissedSort, Prisma.Sql> = {
  date: Prisma.sql`COALESCE(a."startsAt", a."appointmentDate")`,
  patient: Prisma.sql`lower(COALESCE(p."fullName", a."guestName"))`,
  doctor: Prisma.sql`lower(dp."fullName")`,
  status: STATUS_KEY_SQL,
};

/** `patientSearchSql`'s rules for the name and phone kept on a booking with no patient. */
function guestSearchSql(q: string): Prisma.Sql {
  const term = q.trim();
  const dg = /^[\d\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  return dg
    ? Prisma.sql`regexp_replace(a."guestPhone", '[^0-9]', '', 'g') LIKE ${"%" + dg + "%"}`
    : Prisma.sql`a."guestName" ILIKE ${`%${term}%`}`;
}

export async function listMissed(opts: {
  q?: string;
  /** null: any date */
  range?: DateRange | null;
  doctorId?: number | null;
  status?: StatusKey | null;
  sort?: MissedSort;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}) {
  const bounds = opts.range ? rangeBounds(opts.range) : null;
  const size = opts.pageSize ?? MISSED_PAGE_SIZE;
  const from = Prisma.sql`
    FROM "Appointment" a
    LEFT JOIN "Patient" p ON p.id = a."patientId"
    LEFT JOIN "Doctor" d ON d.id = a."doctorId"
    LEFT JOIN "Person" dp ON dp.id = d."personId"
    WHERE ${missedSql(new Date())}
      AND (${patientSearchSql(opts.q ?? "")} OR ${guestSearchSql(opts.q ?? "")})
      AND ${bounds ? Prisma.sql`a."appointmentDate" >= ${sqlInstant(bounds.start)} AND a."appointmentDate" < ${sqlInstant(bounds.end)}` : Prisma.sql`TRUE`}
      AND ${opts.doctorId ? Prisma.sql`a."doctorId" = ${opts.doctorId}` : Prisma.sql`TRUE`}`;

  // Counts per status under every other filter, for the status chips. Fetched before
  // the rows because they fix how many pages exist, so a page past the end lands on
  // the last page rather than an empty one.
  const byStatus = await prisma.$queryRaw<{ status: StatusKey; n: number }[]>`
    SELECT ${STATUS_KEY_SQL} AS status, COUNT(*)::int AS n ${from} GROUP BY 1`;
  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Partial<Record<StatusKey, number>>;
  const all = byStatus.reduce((s, r) => s + r.n, 0);
  const total = opts.status ? counts[opts.status] ?? 0 : all;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, opts.page ?? 1), pages);
  const dir = opts.dir === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  const rows = await prisma.$queryRaw<MissedRow[]>`
    SELECT a.id, a."appointmentDate", a."startsAt", a."endsAt", ${STATUS_KEY_SQL} AS status,
           a."allocatedUnit", a.note,
           p.id AS "patientId", COALESCE(p."fullName", a."guestName") AS "patientName", COALESCE(p."primaryPhone", a."guestPhone") AS phone,
           a."doctorId", dp."fullName" AS "doctorName"
    ${from}
      AND ${opts.status ? Prisma.sql`${STATUS_KEY_SQL} = ${opts.status}` : Prisma.sql`TRUE`}
    ORDER BY ${MISSED_SORT_SQL[opts.sort ?? "date"]} ${dir} NULLS LAST,
             COALESCE(a."startsAt", a."appointmentDate") DESC, a.id DESC
    LIMIT ${size} OFFSET ${(page - 1) * size}`;

  return { rows, total, all, counts, page, pages };
}

/** How many appointments are missed in all, for the "show all" button. */
export async function countMissed() {
  const [{ n }] = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "Appointment" a WHERE ${missedSql(new Date())}`;
  return n;
}

/** Doctors by name, for the missed list's filter. */
export async function listDoctorOptions() {
  const doctors = await prisma.doctor.findMany({ include: { person: true }, orderBy: { id: "asc" } });
  return doctors.map((d) => ({ id: d.id, name: d.person.fullName }));
}

export function getUpcoming(limit = 25) {
  const { start: today } = dayRange(new Date());
  return prisma.appointment.findMany({
    where: { appointmentDate: { gte: today } },
    include: apptInclude,
    orderBy: apptOrder,
    take: limit,
  });
}

/** Today's and tomorrow's schedule, for the dashboard's agenda panel. */
export async function getTodayAndTomorrow() {
  const today = dayRange(new Date());
  const tomorrow = dayRange(new Date(today.start.getTime() + 24 * 60 * 60 * 1000));
  const [todayList, tomorrowList] = await Promise.all([
    prisma.appointment.findMany({
      where: { appointmentDate: { gte: today.start, lt: today.end } },
      include: apptInclude,
      orderBy: apptOrder,
    }),
    prisma.appointment.findMany({
      where: { appointmentDate: { gte: tomorrow.start, lt: tomorrow.end } },
      include: apptInclude,
      orderBy: apptOrder,
    }),
  ]);
  return { today: todayList, tomorrow: tomorrowList, todayDate: today.start, tomorrowDate: tomorrow.start };
}

export function getAppointment(id: number) {
  return prisma.appointment.findUnique({ where: { id }, include: apptInclude });
}

/**
 * How long a booking holds its unit and doctor, in minutes after clinic midnight; null when
 * it holds nothing. Midnight is how a booking with no start time is stored, a cancelled one
 * has freed its place, and a missing or backwards end counts as a single slot.
 */
export function busyTime(a: { startsAt: Date | null; endsAt: Date | null; status: string | null }, slotMinutes: number) {
  const start = a.startsAt ? toMinutes(toTimeInput(a.startsAt)) : 0;
  if (!a.startsAt || !start || a.status === "CANCELLED") return null;
  const length = a.endsAt ? Math.round((+a.endsAt - +a.startsAt) / 60_000) : 0;
  return { start, end: start + (length > 0 ? length : slotMinutes) };
}

/** Everything holding a unit or a doctor on one clinic day, "yyyy-MM-dd", earliest first. */
export async function getBusy(day: string): Promise<Busy[]> {
  const { start, end } = rangeBounds({ from: day, to: day });
  const [rows, settings] = await Promise.all([
    prisma.appointment.findMany({
      where: { appointmentDate: { gte: start, lt: end } },
      select: {
        id: true, startsAt: true, endsAt: true, status: true, allocatedUnit: true, guestName: true, doctorId: true,
        patient: { select: { fullName: true } }, doctor: { select: { person: { select: { fullName: true } } } },
      },
      orderBy: apptOrder,
    }),
    prisma.clinicSetting.findFirst({ select: { slotMinutes: true } }),
  ]);
  return rows.flatMap((a) => {
    const time = busyTime(a, settings?.slotMinutes ?? 30);
    return time ? [{
      id: a.id, name: a.patient?.fullName ?? a.guestName ?? "Unnamed", unit: a.allocatedUnit,
      doctorId: a.doctorId, doctorName: a.doctor?.person.fullName ?? null, ...time,
    }] : [];
  });
}

/** Every booking on the range's days for the day and week views, with who entered it and who last changed it. */
export async function getSchedule(range: DateRange, filter: ApptFilter = {}): Promise<(Booking & { day: string })[]> {
  const { start, end } = rangeBounds(range);
  const [rows, settings] = await Promise.all([
    prisma.appointment.findMany({
      where: { appointmentDate: { gte: start, lt: end }, ...filterWhere(filter) },
      include: { ...apptInclude, smsLogs: { orderBy: { id: "desc" } } }, orderBy: [{ appointmentDate: "asc" }, ...apptOrder],
    }),
    prisma.clinicSetting.findFirst({ select: { slotMinutes: true } }),
  ]);
  const log = rows.length ? await prisma.auditLog.findMany({
    where: { entity: "appointment", entityId: { in: rows.map((a) => String(a.id)) } },
    select: { entityId: true, action: true, at: true, actor: { select: { username: true, person: { select: { fullName: true } } } } },
    orderBy: { id: "asc" },
  }) : [];
  const entered = new Map<string, Booking["enteredBy"]>(), changed = new Map<string, Booking["changedBy"]>();
  for (const l of log) {
    const who = { name: l.actor?.person.fullName ?? l.actor?.username ?? "Someone since removed", at: l.at };
    (l.action === "create" ? entered : changed).set(l.entityId!, who);
  }
  const now = new Date();
  return rows.map((a) => {
    const held = busyTime(a, settings?.slotMinutes ?? 30);
    const timed = a.startsAt && toTimeInput(a.startsAt) !== "00:00";
    return {
      id: a.id, day: toDateInput(a.appointmentDate), name: a.patient?.fullName ?? a.guestName ?? "Unnamed",
      patientId: a.patientId, phone: a.patient?.primaryPhone ?? a.guestPhone, unit: a.allocatedUnit, status: a.status, treatment: a.treatment, note: a.note,
      doctorId: a.doctorId, doctorName: a.doctor?.person.fullName ?? null, start: held?.start ?? null, end: held?.end ?? null,
      time: timed ? [fmtTime(a.startsAt), fmtTime(a.endsAt)].filter(Boolean).join(" – ") : null,
      sms: a.smsLogs.map((m) => ({
        id: m.id, key: m.templateKey, status: m.status, error: m.error, at: m.sentAt, automatic: m.automatic,
        oldTime: +(m.forTime ?? 0) !== +(a.startsAt ?? 0),
      })),
      canText: !!timed && a.startsAt! > now && !["CANCELLED", "COMPLETED", "WAITLISTED"].includes(a.status ?? "")
        && normalisePhone(a.patient?.primaryPhone ?? a.guestPhone) !== null,
      enteredBy: entered.get(String(a.id)) ?? null, changedBy: changed.get(String(a.id)) ?? null,
    };
  });
}

/** Bookings in a unit today or later that still need it. */
export function upcomingInUnit(name: string) {
  return prisma.appointment.count({
    where: {
      allocatedUnit: name, appointmentDate: { gte: dayRange(new Date()).start },
      OR: [{ status: null }, { status: { notIn: CLOSED_STATUSES } }],
    },
  });
}

/** The units, for Settings. */
export async function listUnits() {
  const units = (await prisma.unit.findMany()).sort((a, b) => byUnitName(a.name, b.name));
  return Promise.all(units.map(async (u) => ({ ...u, upcoming: await upcomingInUnit(u.name) })));
}

// generate "HH:MM" slot start times from open→close at slot-minute steps
function buildSlots(open: string, close: string, minutes: number): string[] {
  const [oh, om] = open.split(":").map(Number);
  const [ch, cm] = close.split(":").map(Number);
  const start = oh * 60 + om, end = ch * 60 + cm, step = Math.max(5, minutes);
  const out: string[] = [];
  for (let t = start; t + step <= end; t += step) out.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  return out;
}

export async function getAppointmentEditorData() {
  const [doctors, units, settings, treatments] = await Promise.all([
    doctorList(),
    prisma.unit.findMany(),
    prisma.clinicSetting.findFirst(),
    prisma.treatment.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const open = settings?.openTime ?? "15:00", close = settings?.closeTime ?? "19:00", slot = settings?.slotMinutes ?? 30;
  return {
    doctors,
    units: units.map((u) => u.name).sort(byUnitName),
    treatments: treatments.map((t) => t.name),
    schedule: { open, close, workingDays: settings?.workingDays ?? [6, 0, 1, 2, 3], slotMinutes: slot, slots: buildSlots(open, close, slot) },
  };
}
export type ApptSchedule = Awaited<ReturnType<typeof getAppointmentEditorData>>["schedule"];
