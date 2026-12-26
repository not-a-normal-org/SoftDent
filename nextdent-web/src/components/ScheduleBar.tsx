"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { STATUSES } from "@/lib/appointment-constants";
import { addDays, isIsoDate } from "@/lib/date-range";
import DateInput from "@/components/DateInput";

const box = "rounded-lg border border-slate-300 bg-white text-sm text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800";

/** Changes search params, keeping the rest; an empty value drops one. */
function useParams() {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (changes: Record<string, string>) => {
    const u = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries({ page: "", appt: "", ...changes })) if (v) u.set(k, v); else u.delete(k);
    start(() => router.push(u.size ? `${path}?${u}` : path, { scroll: false }));
  };
  return { set, pending };
}

/** Steps a day (or a week) at a time, or jumps to a date. */
export function DayNav({ date, today, step }: { date: string; today: string; step: 1 | 7 }) {
  const { set, pending } = useParams();
  const go = (d: string) => set({ date: d === today ? "" : d, from: "", to: "" });
  const arrow = `${box} grid h-9 w-9 place-items-center`;
  const word = step === 1 ? "day" : "week";
  return (
    <div role="group" aria-label="Date" className={`flex items-center gap-1.5 ${pending ? "opacity-60" : ""}`}>
      <button type="button" className={arrow} aria-label={`Previous ${word}`} onClick={() => go(addDays(date, -step))}>◀</button>
      {/* keyed so that it follows the arrows, and holds a half-typed date until it is a real one */}
      <DateInput key={date} aria-label="Go to date" defaultValue={date} onChange={(v) => { if (isIsoDate(v) && v !== date) go(v); }}
        className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
      <button type="button" className={arrow} aria-label={`Next ${word}`} onClick={() => go(addDays(date, step))}>▶</button>
      <button type="button" className={`${box} h-9 px-3 font-medium`} onClick={() => go(today)}>Today</button>
    </div>
  );
}

export function ScheduleFilters({ doctors, doctor, status }: { doctors: { id: number; name: string }[]; doctor: number | null; status: string | null }) {
  const { set, pending } = useParams();
  const cls = `${box} max-w-52 px-3 py-2 ${pending ? "opacity-60" : ""}`;
  return (
    <>
      <select aria-label="Doctor" value={doctor ?? ""} onChange={(e) => set({ doctor: e.target.value })} className={cls}>
        <option value="">All doctors</option>
        {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <select aria-label="Status" value={status ?? ""} onChange={(e) => set({ status: e.target.value })} className={cls}>
        <option value="">All statuses</option>
        {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
    </>
  );
}
