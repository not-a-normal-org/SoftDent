import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  getAppointmentsInRange, getSchedule, getUpcoming, listMissed, countMissed, listDoctorOptions, getAppointmentEditorData, type MissedRow,
} from "@/lib/appointments";
import { setAppointmentStatus } from "@/lib/actions/appointments";
import { toDateInput, toTimeInput, fmtDate, fmtTime, fromDateInput } from "@/lib/format";
import { freeSlots, slotRows, toMinutes } from "@/lib/appointment-busy";
import { isStatus, statusMeta, type StatusKey } from "@/lib/appointment-constants";
import { addDays, clinicToday, parseRange, rangeDates, rangeLabel, rangeQuery, weekday } from "@/lib/date-range";
import DateRangePicker from "@/components/DateRangePicker";
import GuestBadge from "@/components/GuestBadge";
import MissedAppointments from "@/components/MissedAppointments";
import Pager from "@/components/Pager";
import Schedule from "@/components/Schedule";
import { DayNav, ScheduleFilters } from "@/components/ScheduleBar";

type Appt = Awaited<ReturnType<typeof getAppointmentsInRange>>["rows"][number];
type Params = { from?: string; to?: string; date?: string; page?: string; view?: string; doctor?: string; status?: string; appt?: string };

// Cards in the missed grid. The busiest day on record has 10 missed, so a single day
// always shows in full; a longer range shows the latest and hands the rest to the dialog.
const MISSED_GRID = 12;

function StatusBadge({ status }: { status: string | null }) {
  const m = statusMeta(status);
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${m.chip}`}>{m.label}</span>;
}

const quickBtn = {
  confirm: "rounded-md px-2 py-1 text-xs text-sky-700 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/10",
  done: "rounded-md px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10",
  cancel: "rounded-md px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10",
};

function ApptRow({ appt, showDate = false, quick = false }: { appt: Appt; showDate?: boolean; quick?: boolean }) {
  const name = appt.patient?.fullName ?? appt.guestName ?? "—";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      {/* w-36, not w-24: the 12-hour range "3:30 PM–4:00 PM" needs the width. On a
          phone the time, the patient and the actions each take a line, or the name is
          squeezed to a word per line beside them. */}
      <div className="w-full shrink-0 sm:w-36 whitespace-nowrap text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
        {showDate ? fmtDate(appt.appointmentDate) : (fmtTime(appt.startsAt) || "—")}
        {!showDate && appt.endsAt ? <span className="font-normal text-slate-400">–{fmtTime(appt.endsAt)}</span> : null}
      </div>
      <div className="min-w-0 grow basis-full sm:basis-0">
        {appt.patient ? (
          <Link href={`/patients/${appt.patient.id}`} className="text-sm font-medium text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-400">{name}</Link>
        ) : (
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            {name} <GuestBadge />
            {/* not in the narrow Upcoming column, where it runs into the status */}
            {!showDate && appt.guestPhone && <a href={`tel:${appt.guestPhone}`} className="text-xs font-normal text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">{appt.guestPhone}</a>}
          </span>
        )}
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {appt.allocatedUnit ?? "—"}{appt.doctor ? ` · ${appt.doctor.person.fullName}` : ""}{appt.treatment ? ` · ${appt.treatment}` : ""}{appt.note ? ` · ${appt.note}` : ""}
        </div>
      </div>
      <StatusBadge status={appt.status} />
      {quick && appt.status !== "CANCELLED" && (
        <div className="flex items-center gap-1">
          <form action={setAppointmentStatus.bind(null, appt.id, "CONFIRMED")}><button className={quickBtn.confirm}>Confirm</button></form>
          <form action={setAppointmentStatus.bind(null, appt.id, "COMPLETED")}><button className={quickBtn.done}>Done</button></form>
          <form action={setAppointmentStatus.bind(null, appt.id, "CANCELLED")}><button className={quickBtn.cancel}>Cancel</button></form>
        </div>
      )}
      <Link href={`/appointments/${appt.id}/edit`} className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">✎</Link>
    </div>
  );
}

/** One missed appointment, with what the front desk does next: it happened after all, it is off, or rebook it. */
function MissedCard({ m, showDate }: { m: MissedRow; showDate: boolean }) {
  return (
    <li className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/70 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 tabular-nums">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{fmtTime(m.startsAt) || "No time"}</div>
          {showDate && (
            <div className="truncate text-[11px] text-slate-400 dark:text-slate-500">
              {fmtDate(m.appointmentDate ?? m.startsAt)}
            </div>
          )}
        </div>
        <StatusBadge status={m.status} />
      </div>
      {m.patientId ? (
        <Link href={`/patients/${m.patientId}`} className="mt-1.5 truncate text-sm font-medium text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-400">
          {m.patientName}
        </Link>
      ) : <span className="mt-1.5 truncate text-sm font-medium text-slate-900 dark:text-slate-100">{m.patientName}</span>}
      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
        {m.patientId ? `#${m.patientId}` : <GuestBadge />}
        {m.phone && <> · <a href={`tel:${m.phone}`} className="hover:text-teal-700 dark:hover:text-teal-400">{m.phone}</a></>}
      </div>
      <div className="truncate text-xs text-slate-500 dark:text-slate-400">
        {m.doctorName ?? "No doctor"}{m.allocatedUnit ? ` · ${m.allocatedUnit}` : ""}
      </div>
      <div className="mt-2.5 flex items-center gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
        <form action={setAppointmentStatus.bind(null, m.id, "COMPLETED")}><button className={quickBtn.done}>Done</button></form>
        <form action={setAppointmentStatus.bind(null, m.id, "CANCELLED")}><button className={quickBtn.cancel}>Cancel</button></form>
        <Link href={`/appointments/${m.id}/edit`} className="ml-auto rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200">
          Reschedule
        </Link>
      </div>
    </li>
  );
}

function Panel({ title, sub, count, empty, children, footer }: {
  title: string; sub?: string; count: number; empty: string; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}{sub && <span className="font-normal text-slate-400 dark:text-slate-500"> · {sub}</span>}
        </h2>
        <span className="text-xs tabular-nums text-slate-400">{count.toLocaleString()}</span>
      </div>
      {count === 0 ? <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">{empty}</p>
        : <div className="divide-y divide-slate-100 dark:divide-slate-800">{children}</div>}
      {footer}
    </section>
  );
}

const dayTitle = (day: string) => `${weekday(day)}, ${fmtDate(fromDateInput(day))}`;

type View = "day" | "week" | "list";
type Filter = { doctorId: number | null; status: StatusKey | null };

const LONG_DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const longDay = (day: string) => LONG_DAY.format(new Date(`${day}T00:00:00Z`)); // the day is already the clinic's
/** The clinic's week, which starts on Saturday. */
const weekOf = (day: string) => {
  const from = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 1) % 7));
  return { from, to: addDays(from, 6) };
};

export default async function AppointmentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const sp = await searchParams;
  const today = clinicToday();
  const range = parseRange(sp, today);
  // a range of days, as old links and bookmarks carry, only makes sense as a list
  const view: View = sp.view === "week" || sp.view === "list" ? sp.view : range.from !== range.to ? "list" : "day";
  const day = view === "week" && range.from <= today && today <= range.to ? today : range.from;

  const [doctors, missedAll] = await Promise.all([listDoctorOptions(), countMissed()]);
  const filter: Filter = {
    doctorId: doctors.find((d) => d.id === Number(sp.doctor))?.id ?? null,
    status: sp.status && isStatus(sp.status) ? sp.status : null,
  };

  const viewHref = (v: View) => {
    const u = new URLSearchParams();
    if (v !== "day") u.set("view", v);
    if (day !== today) u.set("date", day);
    if (filter.doctorId) u.set("doctor", String(filter.doctorId));
    if (filter.status) u.set("status", filter.status);
    return u.size ? `/appointments?${u}` : "/appointments";
  };

  return (
    // wider than other pages, so four units and the details fit side by side
    <div className="space-y-4 lg:mx-[calc(50%-min(46rem,50vw-1.5rem))]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Appointment schedule</h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
            {view === "day" ? longDay(day) : view === "week" ? `Week of ${rangeDates(weekOf(day))}` : rangeLabel(range, today)}
            {view === "day" && day === today ? " · Today" : ""}
          </p>
        </div>
        {view !== "list" && <DayNav date={day} today={today} step={view === "week" ? 7 : 1} />}
      </div>

      {view === "day" && <DayView day={day} today={today} filter={filter} appt={Number(sp.appt) || null}
        toolbar={<Toolbar view={view} href={viewHref} day={day} today={today} doctors={doctors} filter={filter} missed={missedAll} />} />}
      {view !== "day" && <Toolbar view={view} href={viewHref} day={day} today={today} doctors={doctors} filter={filter} missed={missedAll} />}
      {view === "week" && <WeekView day={day} today={today} filter={filter} />}
      {view === "list" && <ListView sp={sp} range={range} today={today} filter={filter} doctors={doctors} missedAll={missedAll} />}
    </div>
  );
}

function Toolbar({ view, href, day, today, doctors, filter, missed }: {
  view: View; href: (v: View) => string; day: string; today: string; doctors: { id: number; name: string }[]; filter: Filter; missed: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="View" className="flex gap-1.5">
        {(["day", "week", "list"] as const).map((v) => (
          <Link key={v} href={href(v)} aria-current={v === view ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${v === view ? "bg-blue-700 text-white" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"}`}>
            {v === "day" ? "Day" : v === "week" ? "Week" : "List"}
          </Link>
        ))}
      </nav>
      <ScheduleFilters doctors={doctors} doctor={filter.doctorId} status={filter.status} />
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {/* the list view has its own */}
        {view !== "list" && missed > 0 && <MissedAppointments doctors={doctors} today={today} label={`Missed (${missed.toLocaleString()})`} />}
        <Link href={`/appointments/new?date=${day}`} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-800">+ New appointment</Link>
      </div>
    </div>
  );
}

function Stat({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <span aria-hidden className={`h-10 w-1.5 shrink-0 rounded-full ${tone}`} />
      <div>
        <div className="text-2xl font-semibold leading-7 tabular-nums text-slate-900 dark:text-slate-100">{n}</div>
        <div className="text-xs text-slate-600 dark:text-slate-300">{label}</div>
      </div>
    </div>
  );
}

async function DayView({ day, today, filter, appt, toolbar }: { day: string; today: string; filter: Filter; appt: number | null; toolbar: React.ReactNode }) {
  const [bookings, { units, schedule }] = await Promise.all([getSchedule({ from: day, to: day }), getAppointmentEditorData()]);
  const now = day < today ? 24 * 60 : day > today ? 0 : toMinutes(toTimeInput(new Date()));
  const live = bookings.filter((b) => statusMeta(b.status).key !== "CANCELLED");
  const step = Math.max(5, schedule.slotMinutes), open = toMinutes(schedule.open), close = toMinutes(schedule.close);
  const timed = bookings.flatMap((b) => (b.start !== null && b.end !== null ? [{ unit: b.unit, start: b.start, end: b.end }] : []));
  const rows = slotRows(open, close, step, timed);
  const free = units.reduce((n, u) => n + freeSlots(rows, step, open, close, now, timed.filter((b) => b.unit === u)).length, 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat n={live.length} label="Appointments" tone="bg-blue-600" />
        <Stat n={units.length} label="Dental units" tone="bg-teal-600" />
        <Stat n={new Set(live.flatMap((b) => b.doctorId ?? [])).size} label="Doctors with bookings" tone="bg-violet-700" />
        <Stat n={free} label={day === today ? "Available slots left" : "Available slots"} tone="bg-green-600" />
      </div>
      {toolbar}
      {/* keyed by day, so nothing selected or being asked carries over to another date */}
      <Schedule key={`${day}-${appt}`} date={day} bookings={bookings} units={units} open={schedule.open} close={schedule.close} slotMinutes={schedule.slotMinutes}
        now={now} doctorId={filter.doctorId} status={filter.status} selectedId={appt} />
    </>
  );
}

async function WeekView({ day, today, filter }: { day: string; today: string; filter: Filter }) {
  const week = weekOf(day);
  const bookings = await getSchedule(week, filter);
  const href = (d: string, appt?: number) => `/appointments?${new URLSearchParams({ date: d, ...(appt ? { appt: String(appt) } : {}) })}`;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="grid min-w-[70rem] grid-cols-7 divide-x divide-slate-200 dark:divide-slate-800">
        {Array.from({ length: 7 }, (_, i) => addDays(week.from, i)).map((d) => {
          const list = bookings.filter((b) => b.day === d);
          return (
            <section key={d} aria-label={dayTitle(d)} className="flex min-h-72 flex-col">
              <Link href={href(d)} className={`block border-b border-slate-200 px-2 py-2.5 text-center text-sm font-semibold hover:underline dark:border-slate-800 ${d === today ? "bg-blue-800 text-white" : "bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-100"}`}>
                {dayTitle(d).replace(/ \d{4}$/, "")}
              </Link>
              <div className="flex-1 space-y-1.5 p-1.5">
                {list.map((b) => {
                  const m = statusMeta(b.status);
                  return (
                    <Link key={b.id} href={href(d, b.id)} prefetch={false} title={m.label}
                      className={`block rounded-md border px-2 py-1.5 text-xs leading-[1.1rem] hover:ring-2 hover:ring-blue-600 ${m.card} ${m.key === "CANCELLED" ? "opacity-60" : ""}`}>
                      <span className="flex items-center gap-1.5 font-medium tabular-nums text-slate-700 dark:text-slate-200"><span className={`h-2 w-2 shrink-0 rounded-full ${m.dot}`} />{b.time?.split(" – ")[0] ?? "No time"}</span>
                      <span className={`block truncate font-semibold text-slate-900 dark:text-slate-50 ${m.key === "CANCELLED" ? "line-through" : ""}`}>{b.name}</span>
                      <span className="block truncate text-slate-600 dark:text-slate-300">{[b.unit, b.doctorName].filter(Boolean).join(" · ")}</span>
                      {b.treatment && <span className="block truncate text-slate-600 dark:text-slate-300">{b.treatment}</span>}
                      <span className="sr-only">{m.label}</span>
                    </Link>
                  );
                })}
                <Link href={`/appointments/new?date=${d}`} prefetch={false} aria-label={`Book on ${dayTitle(d)}`}
                  className="block rounded-md border border-dashed border-slate-300 py-1.5 text-center text-xs text-slate-500 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:text-slate-400 dark:hover:text-blue-300">+ Book</Link>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

async function ListView({ sp, range, today, filter, doctors, missedAll }: {
  sp: Params; range: ReturnType<typeof parseRange>; today: string; filter: Filter; doctors: { id: number; name: string }[]; missedAll: number;
}) {
  const single = range.from === range.to;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const [list, missed, upcoming] = await Promise.all([
    getAppointmentsInRange(range, page, filter),
    // a day reads in clock order, like the list above it; a range newest first, like the dialog
    listMissed({ range, sort: "date", dir: single ? "asc" : "desc", pageSize: MISSED_GRID }),
    getUpcoming(),
  ]);

  // a range's appointments, under a heading per day
  const byDay = new Map<string, Appt[]>();
  for (const a of list.rows) {
    const k = toDateInput(a.appointmentDate ?? a.startsAt);
    const g = byDay.get(k);
    if (g) g.push(a); else byDay.set(k, [a]);
  }

  const label = rangeLabel(range, today);
  const title = single ? dayTitle(range.from) : label;
  // a preset name ("Last 7 days") gets its dates alongside; a plain date is its own subtitle
  const sub = single ? (range.from === today ? "Today" : undefined) : label === rangeDates(range) ? undefined : rangeDates(range);
  const pageHref = (n: number) => {
    const u = new URLSearchParams({ view: "list", ...rangeQuery(range, today) });
    if (filter.doctorId) u.set("doctor", String(filter.doctorId));
    if (filter.status) u.set("status", filter.status);
    if (n > 1) u.set("page", String(n));
    return `/appointments?${u}`;
  };

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <DateRangePicker value={range} today={today} label="Appointment dates" />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Panel title={title} sub={sub} count={list.total} empty={`No appointments ${single ? "this day" : "in these dates"}${filter.doctorId || filter.status ? " match the filters" : ""}.`}
            footer={list.pages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">Page {list.page} of {list.pages}</span>
                <Pager page={list.page} pages={list.pages} href={pageHref} />
              </div>
            )}>
            {single
              ? list.rows.map((a) => <ApptRow key={a.id} appt={a} quick />)
              : [...byDay].map(([day, rows]) => (
                <div key={day}>
                  <div className="flex items-center justify-between bg-slate-50 px-4 py-1.5 text-xs font-medium text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <span>{dayTitle(day)}{day === today ? " · Today" : ""}</span>
                    <span className="tabular-nums">{rows.length}</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((a) => <ApptRow key={a.id} appt={a} quick />)}
                  </div>
                </div>
              ))}
          </Panel>

          <section aria-labelledby="missed-heading" className="rounded-2xl border border-amber-200/70 bg-amber-50/40 shadow-sm dark:border-amber-500/20 dark:bg-amber-500/5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-amber-200/60 px-4 py-2.5 dark:border-amber-500/15">
              <div className="min-w-0">
                <h2 id="missed-heading" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Missed <span className="font-normal text-slate-400 dark:text-slate-500">· {single ? fmtDate(fromDateInput(range.from)) : label}</span>
                  <span className="ml-2 text-xs font-normal tabular-nums text-slate-400">{missed.total.toLocaleString()}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Time has passed, never marked done or cancelled.</p>
              </div>
              <MissedAppointments doctors={doctors} today={today} label={`Show all missed appointments (${missedAll.toLocaleString()})`} />
            </div>
            {missed.total === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                {single ? "Nothing missed this day." : "Nothing missed in these dates."}
              </p>
            ) : (
              <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {missed.rows.map((m) => <MissedCard key={m.id} m={m} showDate={!single} />)}
              </ul>
            )}
            {missed.total > missed.rows.length && (
              // a div, not a p: the dialog inside is not allowed in a paragraph
              <div className="border-t border-amber-200/60 px-4 py-2.5 text-xs text-slate-500 dark:border-amber-500/15 dark:text-slate-400">
                Showing {single ? "the first" : "the latest"} {missed.rows.length} of {missed.total.toLocaleString()}.{" "}
                <MissedAppointments doctors={doctors} today={today} range={range} variant="link"
                  label={`See all ${missed.total.toLocaleString()} from these dates`} />
              </div>
            )}
          </section>
        </div>
        <div className="min-w-0">
          <Panel title="Upcoming" count={upcoming.length} empty="No upcoming appointments.">
            {upcoming.map((a) => <ApptRow key={a.id} appt={a} showDate />)}
          </Panel>
        </div>
      </div>
    </>
  );
}
