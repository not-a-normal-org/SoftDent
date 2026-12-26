"use client";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { moveAppointment, changeStatus, type Conflict } from "@/lib/actions/appointments";
import { clock12, fmtDateTime, initials } from "@/lib/format";
import { LEGEND, STATUSES, statusMeta } from "@/lib/appointment-constants";
import { findClashes, freeSlots, slotRows, toHhmm, toMinutes, type Booking } from "@/lib/appointment-busy";
import ApptSms from "@/components/ApptSms";
import GuestBadge from "@/components/GuestBadge";

const ROW = 78; // px per slot: room for four lines
const NO_UNIT = "No unit";
const HOLD_MS = 350; // a finger rests this long before a card lifts, so the page still scrolls
const HEADERS = ["bg-blue-800", "bg-teal-700", "bg-violet-800", "bg-green-700", "bg-sky-800", "bg-rose-800"];

type Timed = Booking & { start: number; end: number };
type Place = { unit: string; start: number };
const isTimed = (b: Booking): b is Timed => b.start !== null && b.end !== null;
const span = (start: number, end: number) => `${clock12(toHhmm(start))} – ${clock12(toHhmm(end))}`;

/** Side-by-side places for bookings that overlap in one unit, so none hides another. */
function inLanes(list: Timed[]) {
  const out: { b: Timed; lane: number; lanes: number }[] = [];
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

/** One day, a column per unit: click a booking for its details, drag it to move it, click a free slot to book. */
export default function Schedule({ date, bookings, units, open, close, slotMinutes, now, doctorId, status, selectedId }: {
  date: string;
  bookings: Booking[];
  units: string[];
  open: string;
  close: string;
  slotMinutes: number;
  /** minutes gone of this day by the clinic's clock: 0 for a day to come, 1440 for one past */
  now: number;
  /** filters: bookings that do not match are faded, never hidden, or their time would look free */
  doctorId: number | null;
  status: string | null;
  selectedId: number | null;
}) {
  const [shown, place] = useOptimistic(bookings, (list, m: Place & { id: number }) =>
    list.map((b) => (b.id === m.id && isTimed(b) ? { ...b, unit: m.unit, start: m.start, end: m.start + b.end - b.start } : b)));
  const [selected, setSelected] = useState(selectedId);
  const [drag, setDrag] = useState<{ b: Timed; to: Place } | null>(null);
  const [ask, setAsk] = useState<{ b: Timed; to: Place; conflict: Conflict } | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean; undo?: { b: Timed; to: Place } } | null>(null);
  const [pending, start] = useTransition();
  const scroller = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const dragged = useRef(false); // the click that follows a drop is not a click
  useEffect(() => () => stopDrag.current?.(), []);
  // the message covers part of a phone's screen, so it goes by itself; an error stays
  useEffect(() => {
    if (!note || note.error) return;
    const t = setTimeout(() => setNote(null), 8000);
    return () => clearTimeout(t);
  }, [note]);
  useEffect(() => { if (ask) dialog.current?.showModal(); else dialog.current?.close(); }, [ask]);

  const step = Math.max(5, slotMinutes);
  const openAt = toMinutes(open), closeAt = toMinutes(close);
  const onGrid = shown.filter(isTimed), offGrid = shown.filter((b) => !isTimed(b));
  const rows = slotRows(openAt, closeAt, step, onGrid);
  const from = rows[0] ?? openAt;
  // a unit no longer in Settings, or none at all, still gets its column
  const columns = [...units, ...[...new Set(onGrid.map((b) => b.unit ?? NO_UNIT))].filter((u) => !units.includes(u)).sort()];
  const matches = (b: Booking) => (!doctorId || b.doctorId === doctorId) && (!status || statusMeta(b.status).key === status);
  // the last text about a booking still to come did not go out
  const unsent = shown.filter((b) => b.canText && b.sms[0] && b.sms[0].status !== "SENT");
  const chosen = shown.find((b) => b.id === selected) ?? null;

  const move = (b: Timed, to: Place, accepted: number[] = []) => start(async () => {
    setNote(null);
    place({ id: b.id, ...to });
    const r = await moveAppointment({ id: b.id, date, unit: to.unit, start: toHhmm(to.start), accepted })
      .catch(() => ({ error: "Could not move it. Check the connection and try again." }) as Awaited<ReturnType<typeof moveAppointment>>);
    if (r.conflict) setAsk({ b, to, conflict: r.conflict });
    else {
      setAsk(null);
      if (r.error) setNote({ text: r.error, error: true });
      else setNote({
        text: `${b.name} moved to ${to.unit}, ${clock12(toHhmm(to.start))}.`,
        // back to where it was, unless that is a column nothing can be dropped on
        undo: b.unit && units.includes(b.unit) ? { b: { ...b, unit: to.unit, start: to.start, end: to.start + b.end - b.start }, to: { unit: b.unit, start: b.start } } : undefined,
      });
    }
  });

  function onPointerDown(e: React.PointerEvent<HTMLElement>, b: Timed) {
    dragged.current = false;
    if (e.button !== 0 || pending || statusMeta(b.status).key === "COMPLETED") return;
    const col = e.currentTarget.closest("[data-unit]")!;
    const touch = e.pointerType !== "mouse", id = e.pointerId;
    const x0 = e.clientX, y0 = e.clientY - col.getBoundingClientRect().top;
    let active = false, to: Place = { unit: b.unit ?? "", start: b.start };
    const lift = () => { active = true; dragged.current = true; setDrag({ b, to }); };
    const timer = touch ? setTimeout(lift, HOLD_MS) : undefined;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!active) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0 - col.getBoundingClientRect().top) < 6) return;
        if (touch) { end(); return; } // a swipe, so the page scrolls
        lift();
      }
      const s = scroller.current, box = s?.getBoundingClientRect();
      if (s && box) { if (ev.clientX > box.right - 32) s.scrollLeft += 16; else if (ev.clientX < box.left + 100) s.scrollLeft -= 16; }
      const over = document.elementsFromPoint(ev.clientX, ev.clientY).map((el) => el.closest<HTMLElement>("[data-unit]")).find(Boolean);
      const unit = over?.dataset.unit;
      if (!over || !unit || !units.includes(unit)) { to = { unit: b.unit ?? "", start: b.start }; }
      else {
        // counted in whole slots from where it was, so a 3:15 booking stays on the quarter
        const slots = Math.round((ev.clientY - over.getBoundingClientRect().top - y0) / ROW);
        const last = rows[rows.length - 1] ?? b.start;
        to = { unit, start: Math.min(Math.max(b.start + slots * step, from), Math.max(last, b.start), 24 * 60 - (b.end - b.start) - 1) };
      }
      setDrag({ b, to });
    };
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchmove", hold);
      window.removeEventListener("keydown", onKey);
      stopDrag.current = null;
      setDrag(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const go = active;
      end();
      if (go && to.unit && (to.unit !== b.unit || to.start !== b.start)) move(b, to);
    };
    const hold = (ev: TouchEvent) => { if (active) ev.preventDefault(); };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") end(); };
    stopDrag.current?.();
    stopDrag.current = end;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", end);
    window.addEventListener("touchmove", hold, { passive: false });
    window.addEventListener("keydown", onKey);
  }

  const blocks = drag ? findClashes({
    // as the save does: another unit at the same time is no new clash for the doctor
    id: drag.b.id, unit: drag.to.unit, doctorId: drag.to.start === drag.b.start ? null : drag.b.doctorId, start: drag.to.start, end: drag.to.start + drag.b.end - drag.b.start,
  }, onGrid.filter((b) => statusMeta(b.status).key !== "CANCELLED")) : [];
  const top = (min: number) => ((min - from) / step) * ROW;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-3">
        <section aria-label="Units" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {/* scrolls sideways on a phone, with the times held in place */}
          <div ref={scroller} className="overflow-x-auto">
            <div className={`grid min-w-max sm:min-w-0 ${drag ? "cursor-grabbing select-none" : ""}`}
              style={{ gridTemplateColumns: `4.75rem repeat(${columns.length}, minmax(10rem, 1fr))` }}>
              <div className="sticky left-0 z-20 grid place-items-center border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Time</div>
              {columns.map((u, i) => (
                <h3 key={u} className={`border-l border-white/40 px-2 py-3 text-center text-base font-semibold text-white ${units.includes(u) ? HEADERS[i % HEADERS.length] : "bg-slate-500"}`}>{u}</h3>
              ))}

              <div className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-800">
                {rows.map((t) => (
                  <div key={t} style={{ height: ROW }} className="border-b border-slate-200 pt-1.5 text-center text-xs font-medium tabular-nums text-slate-700 dark:border-slate-700 dark:text-slate-200">{clock12(toHhmm(t))}</div>
                ))}
              </div>

              {columns.map((u) => {
                const mine = onGrid.filter((b) => (b.unit ?? NO_UNIT) === u);
                const free = new Set(units.includes(u) ? freeSlots(rows, step, openAt, closeAt, now, mine) : []);
                return (
                  <div key={u} data-unit={u} className="relative border-l border-slate-200 dark:border-slate-700">
                    {rows.map((t) => (
                      <Link key={t} prefetch={false} draggable={false}
                        href={`/appointments/new?${new URLSearchParams({ date, time: toHhmm(t), ...(u === NO_UNIT ? {} : { unit: u }) })}`}
                        aria-label={`Book ${u} at ${clock12(toHhmm(t))}`} style={{ height: ROW }}
                        className={`group flex border-b border-slate-100 p-1 focus-visible:outline-none dark:border-slate-800 ${t < openAt || t >= closeAt ? "bg-slate-50 dark:bg-slate-800/40" : ""}`}>
                        <span className={`grid w-full place-items-center rounded-md border border-dashed text-xs transition group-hover:border-blue-500 group-hover:bg-blue-50 group-hover:text-blue-700 group-focus-visible:border-blue-500 group-focus-visible:bg-blue-50 group-focus-visible:text-blue-700 dark:group-hover:bg-blue-500/10 dark:group-hover:text-blue-300 dark:group-focus-visible:bg-blue-500/10 ${free.has(t)
                          ? "border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400" : "border-transparent text-transparent"}`}>
                          + {free.has(t) ? "Available" : "Book"}
                        </span>
                      </Link>
                    ))}

                    {inLanes(mine).map(({ b, lane, lanes }) => {
                      const m = statusMeta(b.status);
                      return (
                        <button key={b.id} type="button" aria-pressed={b.id === selected}
                          onPointerDown={(e) => onPointerDown(e, b)}
                          onContextMenu={(e) => { if (drag) e.preventDefault(); }}
                          onClick={() => { if (!dragged.current) setSelected(b.id); }}
                          title={[span(b.start, b.end), b.name, b.doctorName, b.treatment, m.label].filter(Boolean).join("\n")}
                          style={{
                            top: top(b.start) + 2, height: Math.max(22, ((b.end - b.start) / step) * ROW - 4),
                            left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)`,
                          }}
                          className={`absolute z-10 select-none overflow-hidden rounded-md bg-white text-left shadow-sm transition-opacity [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:bg-slate-900 ${m.key === "COMPLETED" ? "" : "cursor-grab"} ${b.id === selected ? "ring-2 ring-blue-600 dark:ring-blue-400" : ""} ${drag?.b.id === b.id ? "pointer-events-none opacity-40" : matches(b) ? "" : "opacity-30"}`}>
                          {/* the status colours are see-through in dark mode, hence the solid layer under them */}
                          <span className={`block h-full rounded-md border px-2 py-0.5 text-xs leading-[1.0625rem] ${m.card}`}>
                            <span className="flex items-start justify-between gap-1">
                              <span className="min-w-0 truncate font-semibold text-slate-900 dark:text-slate-50">{b.name}</span>
                              {lanes === 1 && <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-medium leading-4 text-white ${m.dot}`}>{m.short}</span>}
                            </span>
                            <span className="block truncate text-slate-700 dark:text-slate-200">{b.doctorName ?? "No doctor"}</span>
                            {b.treatment && <span className="block truncate text-slate-700 dark:text-slate-200">{b.treatment}</span>}
                            <span className="block truncate tabular-nums text-slate-700 dark:text-slate-200">{span(b.start, b.end)}</span>
                          </span>
                        </button>
                      );
                    })}

                    {drag && drag.to.unit === u && (
                      <div aria-hidden className={`pointer-events-none absolute inset-x-1 z-20 rounded-md border-2 border-dashed px-2 py-1 text-xs font-medium ${blocks.length
                        ? "border-rose-600 bg-rose-100/90 text-rose-900 dark:bg-rose-950/90 dark:text-rose-200" : "border-blue-600 bg-blue-100/90 text-blue-900 dark:bg-blue-950/90 dark:text-blue-200"}`}
                        style={{ top: top(drag.to.start) + 2, height: ((drag.b.end - drag.b.start) / step) * ROW - 4 }}>
                        <span className="block truncate">{drag.b.name}</span>
                        <span className="block truncate">{blocks.length ? `Busy: ${blocks[0].name}` : span(drag.to.start, drag.to.start + drag.b.end - drag.b.start)}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {unsent.length > 0 && (
          <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
            <span>SMS not sent:</span>
            {unsent.map((b) => <button key={b.id} type="button" onClick={() => setSelected(b.id)} className="font-semibold underline">{b.name}</button>)}
          </div>
        )}

        {offGrid.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>Cancelled or no time:</span>
            {offGrid.map((b) => (
              <button key={b.id} type="button" aria-pressed={b.id === selected} onClick={() => setSelected(b.id)}
                className={`rounded-full border px-2.5 py-1 ${statusMeta(b.status).card} ${b.id === selected ? "ring-2 ring-blue-600" : ""} ${matches(b) ? "" : "opacity-40"}`}>
                <span className={statusMeta(b.status).key === "CANCELLED" ? "line-through" : ""}>{b.name}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          {LEGEND.map((k) => { const m = statusMeta(k); return <span key={k} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded-full ${m.dot}`} />{m.short}</span>; })}
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-dashed border-slate-500" />Available</span>
          <span className="text-slate-500 lg:ml-auto dark:text-slate-400">Drag a booking to move it. On a touch screen, hold it first.</span>
        </div>
      </div>

      {chosen
        ? <Details key={chosen.id} b={chosen} onClose={() => setSelected(null)} />
        : <aside className="hidden rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 lg:block dark:border-slate-700 dark:text-slate-400">Click a booking to see its details here.</aside>}

      <div aria-live="polite">
        {note && (
          <div className={`fixed bottom-4 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-white shadow-xl ${note.error ? "bg-rose-700" : "bg-slate-800 dark:bg-slate-700"}`}>
            <span>{note.text}</span>
            {note.undo && <button type="button" disabled={pending} onClick={() => move(note.undo!.b, note.undo!.to)} className="font-semibold text-sky-300 hover:underline">Undo</button>}
            <button type="button" aria-label="Dismiss" onClick={() => setNote(null)} className="text-white/70 hover:text-white">✕</button>
          </div>
        )}
      </div>

      <dialog ref={dialog} aria-label="Already booked" onClose={() => setAsk(null)}
        className="m-auto w-[min(27rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xl backdrop:bg-slate-900/40 dark:border-slate-700 dark:bg-slate-900">
        {ask && (
          <>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">⚠ {ask.conflict.subject} already booked at this time</h3>
            <ul className="mt-2 list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">
              {ask.conflict.with.map((c) => <li key={c.id}>{c.time}: {c.name}{c.where && ` (${c.where})`}</li>)}
            </ul>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{ask.b.name} has not been moved.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" autoFocus disabled={pending} onClick={() => setAsk(null)} className={plain}>Keep it where it was</button>
              <button type="button" disabled={pending} onClick={() => move(ask.b, ask.to, ask.conflict.with.map((c) => c.id))}
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50">{pending ? "Moving…" : "Move anyway"}</button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}

const plain = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">{children}</dd>
    </div>
  );
}

/** The booking clicked on: beside the units on a computer, a sheet from the bottom on a phone. */
function Details({ b, onClose }: { b: Booking; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const m = statusMeta(b.status), cancelled = m.key === "CANCELLED";
  const set = (key: string) => start(async () => {
    const r = await changeStatus(b.id, key).catch(() => ({ error: "Could not save. Please try again." }));
    setError(r.error ?? null);
    if (!r.error) setAsking(false);
  });

  return (
    <aside aria-label="Appointment details"
      className="fixed inset-x-0 bottom-0 z-40 max-h-[80vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl lg:static lg:max-h-none lg:rounded-xl lg:shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="sticky top-0 flex items-center justify-between bg-slate-900 px-4 py-2.5 text-white lg:static dark:bg-slate-800">
        <h2 className="text-sm font-semibold">Appointment details</h2>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded px-1.5 text-lg leading-none text-white/80 hover:text-white">✕</button>
      </div>
      <div className="space-y-4 p-4">
        <div className="flex items-center gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-blue-100 text-sm font-semibold text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">{initials(b.name)}</span>
          <div className="min-w-0">
            {b.patientId
              ? <Link href={`/patients/${b.patientId}`} className="block break-words font-semibold text-slate-900 hover:text-blue-700 hover:underline dark:text-slate-100 dark:hover:text-blue-300">{b.name}</Link>
              : <p className="break-words font-semibold text-slate-900 dark:text-slate-100">{b.name} <GuestBadge /></p>}
            {b.phone && <a href={`tel:${b.phone}`} className="text-sm text-slate-600 hover:text-blue-700 dark:text-slate-300">{b.phone}</a>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <Line label="Time">{isTimed(b) ? span(b.start, b.end) : b.time ?? "No time set"}</Line>
          <Line label="Unit">{b.unit ?? "None"}</Line>
          <Line label="Doctor">{b.doctorName ?? "None"}</Line>
          <Line label="Treatment">{b.treatment ?? "Not entered"}</Line>
          {isTimed(b) && <Line label="Duration">{b.end - b.start} min</Line>}
          <Line label="Entered by">
            {b.enteredBy ? <>{b.enteredBy.name}<span className="block text-xs font-normal text-slate-500 dark:text-slate-400">{fmtDateTime(b.enteredBy.at)}</span></> : "Not recorded"}
          </Line>
          {b.changedBy && (
            <Line label="Last changed by">{b.changedBy.name}<span className="block text-xs font-normal text-slate-500 dark:text-slate-400">{fmtDateTime(b.changedBy.at)}</span></Line>
          )}
        </dl>
        {cancelled ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">Cancelled. The unit and the doctor are free at this time. To book it again, press Edit and change the status.</p>
        ) : (
          <label className="block">
            <span className="text-xs text-slate-500 dark:text-slate-400">Status</span>
            <span className="mt-1 flex items-center gap-2">
              <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${m.dot}`} />
              <select value={m.key} disabled={pending} onChange={(e) => set(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                {STATUSES.filter((s) => s.key !== "CANCELLED").map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </span>
          </label>
        )}
        {b.note && (
          <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-slate-800 dark:bg-blue-500/10 dark:text-slate-200">
            <p className="font-semibold">Note</p>
            <p className="whitespace-pre-wrap break-words">{b.note}</p>
          </div>
        )}
        <ApptSms b={b} />
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
        <div className="space-y-2 text-center text-sm font-medium">
          <Link href={`/appointments/${b.id}/edit`} className="block rounded-lg bg-blue-700 px-3 py-2 text-white hover:bg-blue-800">Edit</Link>
          {!cancelled && (asking ? (
            <div className="rounded-lg border border-rose-300 p-3 text-left dark:border-rose-500/40">
              <p className="text-slate-800 dark:text-slate-200">Cancel this appointment? Its time becomes free.</p>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" autoFocus disabled={pending} onClick={() => setAsking(false)} className={plain}>Keep it</button>
                <button type="button" disabled={pending} onClick={() => set("CANCELLED")} className="rounded-lg bg-rose-600 px-3 py-1.5 text-white hover:bg-rose-700 disabled:opacity-50">{pending ? "Cancelling…" : "Yes, cancel"}</button>
              </div>
            </div>
          ) : (
            <>
              <Link href={`/appointments/${b.id}/edit?reschedule=1`} className="block rounded-lg border border-blue-700 px-3 py-2 text-blue-700 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-500/10">Reschedule</Link>
              <button type="button" onClick={() => setAsking(true)} className="block w-full rounded-lg border border-rose-600 px-3 py-2 text-rose-600 hover:bg-rose-50 dark:border-rose-400 dark:text-rose-300 dark:hover:bg-rose-500/10">Cancel appointment</button>
            </>
          ))}
        </div>
      </div>
    </aside>
  );
}
