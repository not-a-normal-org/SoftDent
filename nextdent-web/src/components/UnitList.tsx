"use client";

import { useActionState } from "react";
import { addUnit, removeUnit } from "@/lib/actions/units";
import ConfirmRemove from "@/components/ConfirmRemove";

/** "Unit-5" after "Unit-4"; nothing when the names carry no number. */
function nextName(names: string[]) {
  const last = names.map((n) => /^(.*?)(\d+)$/.exec(n)).filter((m) => m !== null).sort((a, b) => +b[2] - +a[2])[0];
  return last ? `${last[1]}${+last[2] + 1}` : "";
}

export default function UnitList({ units }: { units: { id: number; name: string; upcoming: number }[] }) {
  const [state, action, pending] = useActionState(addUnit, {});
  const suggested = nextName(units.map((u) => u.name));
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {units.map((u) => (
          <li key={u.id} className="flex items-center gap-3 px-5 py-3">
            <span className="font-medium text-slate-900 dark:text-slate-100">{u.name}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{u.upcoming ? `${u.upcoming} booked today or later` : "Nothing booked"}</span>
            <span className="ml-auto">
              <ConfirmRemove undoable title={`Remove ${u.name}?`} buttonLabel={`Remove ${u.name}`} onConfirm={() => removeUnit(u.id)}
                className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10">
                Its column leaves the schedule. Past bookings keep the unit&apos;s name, and you can add it again later.
              </ConfirmRemove>
            </span>
          </li>
        ))}
      </ul>
      <form action={action} className="border-t border-slate-200 p-5 dark:border-slate-800">
        <label htmlFor="unit-name" className="text-sm font-medium text-slate-700 dark:text-slate-300">Add a unit</label>
        <div className="mt-1 flex gap-2">
          <input id="unit-name" key={suggested} name="name" required maxLength={20} defaultValue={suggested} placeholder="Unit-5" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          <button disabled={pending} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-60">{pending ? "Adding…" : "Add"}</button>
        </div>
        {state.error && <p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">{state.error}</p>}
        {state.added && <p role="status" className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">{state.added} added.</p>}
      </form>
    </section>
  );
}
