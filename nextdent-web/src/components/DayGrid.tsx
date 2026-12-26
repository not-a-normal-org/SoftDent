import Link from "next/link";
import { clock12 } from "@/lib/format";
import { statusMeta } from "@/lib/appointment-constants";
import { toHhmm, toMinutes, type Busy } from "@/lib/appointment-busy";

const ROW = 48; // px per slot
const NO_UNIT = "No unit";

/** Side-by-side places for bookings that overlap in one unit, so none hides another. */
function inLanes(list: (Busy & { status: string | null })[]) {
  const out: { b: (typeof list)[number]; lane: number; lanes: number }[] = [];
  let group: typeof out = [], groupEnd = -1, ends: number[] = [];
  const flush = () => { for (const g of group) g.lanes = ends.length; out.push(...group); group = []; ends = []; };
  for (const b of [...list].sort((x, y) => x.start - y.start || x.id - y.id)) {
    if (b.start >= groupEnd) flush();
    let lane = ends.findIndex((e) => e <= b.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = b.end;
    groupEnd = Math.max(group.length ? groupEnd : 0, b.end);
    group.push({ b, lane, lanes: 1 });
  }
  flush();
  return out;
}

/** One day, a column per unit. An empty slot is a link that books it. */
export default function DayGrid({ date, bookings, units, open, close, slotMinutes }: {
  date: string;
  bookings: (Busy & { status: string | null })[];
  units: string[];
  open: string;
  close: string;
  slotMinutes: number;
}) {
  const step = Math.max(5, slotMinutes);
  const openAt = toMinutes(open), closeAt = toMinutes(close);
  // stretched in whole slots to take in bookings outside opening hours
  const first = Math.min(openAt, ...bookings.map((b) => b.start));
  const from = Math.max(0, openAt - Math.ceil((openAt - first) / step) * step);
  const to = Math.max(closeAt, ...bookings.map((b) => b.end));
  const rows: number[] = [];
  for (let t = from; t < to && t < 24 * 60; t += step) rows.push(t);

  // a unit no longer in Settings, or none at all, still gets its column
  const extra = [...new Set(bookings.map((b) => b.unit ?? NO_UNIT))].filter((u) => !units.includes(u)).sort();
  const columns = [...units, ...extra];
  const outside = (t: number) => t < openAt || t >= closeAt;

  return (
    // scrolls sideways on a phone, with the times held in place
    <div className="overflow-x-auto">
      <div className="grid min-w-max sm:min-w-0" style={{ gridTemplateColumns: `4.75rem repeat(${columns.length}, minmax(8.5rem, 1fr))` }}>
        <div className="sticky left-0 z-20 border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900" />
        {columns.map((u) => (
          <div key={u} className="border-b border-l border-slate-200 px-2 py-2 text-center text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">{u}</div>
        ))}

        <div className="sticky left-0 z-20 bg-white dark:bg-slate-900">
          {rows.map((t) => (
            <div key={t} style={{ height: ROW }} className="border-b border-slate-100 pr-2 pt-1 text-right text-xs tabular-nums text-slate-500 dark:border-slate-800 dark:text-slate-400">{clock12(toHhmm(t))}</div>
          ))}
        </div>

        {columns.map((u) => (
          <div key={u} className="relative border-l border-slate-200 dark:border-slate-700">
            {rows.map((t) => (
              <Link key={t} prefetch={false}
                href={`/appointments/new?${new URLSearchParams({ date, time: toHhmm(t), ...(u === NO_UNIT ? {} : { unit: u }) })}`}
                aria-label={`Book ${u} at ${clock12(toHhmm(t))}`} style={{ height: ROW }}
                className={`flex items-center justify-center border-b border-slate-100 text-sm text-slate-300 transition hover:bg-teal-50 hover:text-teal-700 focus-visible:bg-teal-50 focus-visible:text-teal-700 focus-visible:outline-none dark:border-slate-800 dark:text-slate-600 dark:hover:bg-teal-500/10 dark:hover:text-teal-300 dark:focus-visible:bg-teal-500/10 ${outside(t) ? "bg-slate-50 dark:bg-slate-800/40" : ""}`}>
                +
              </Link>
            ))}
            {inLanes(bookings.filter((b) => (b.unit ?? NO_UNIT) === u)).map(({ b, lane, lanes }) => {
              const time = `${clock12(toHhmm(b.start))} – ${clock12(toHhmm(b.end))}`;
              const m = statusMeta(b.status);
              return (
                <Link key={b.id} href={`/appointments/${b.id}/edit`} prefetch={false}
                  title={[time, b.name, b.doctorName, m.label].filter(Boolean).join("\n")}
                  style={{
                    top: ((b.start - from) / step) * ROW + 2, height: Math.max(20, ((b.end - b.start) / step) * ROW - 4),
                    left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`,
                  }}
                  className="absolute z-10 overflow-hidden rounded-md bg-white shadow-sm ring-1 ring-black/5 hover:ring-2 hover:ring-teal-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:bg-slate-900 dark:ring-white/10">
                  {/* the status colours are see-through in dark mode, hence the solid layer under them */}
                  <span className={`block h-full px-2 py-1 text-xs leading-tight ${m.chip}`}>
                    <span className="block truncate font-semibold">{b.name}</span>
                    <span className="block truncate opacity-80">{b.doctorName ?? "No doctor"}</span>
                    <span className="sr-only">{time}, {m.label}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
