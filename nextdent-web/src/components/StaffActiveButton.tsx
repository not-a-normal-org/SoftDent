"use client";

import { useRef, useState, useTransition } from "react";
import { setStaffActive } from "@/lib/actions/team";

/** Deactivate (asks first) or activate a team member. Shown to the owner only. */
export default function StaffActiveButton({ personId, name, active }: { personId: number; name: string; active: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () => start(async () => {
    const r = await setStaffActive(personId, !active);
    if (r.error) { setError(r.error); dialog.current?.showModal(); return; }
    dialog.current?.close();
  });
  const title = `${active ? "Deactivate" : "Activate"} ${name}`;

  return (
    <>
      <button type="button" disabled={pending} aria-label={title}
        onClick={() => { setError(null); if (active) dialog.current?.showModal(); else run(); }}
        className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800">
        {active ? "Deactivate" : "Activate"}
      </button>
      <dialog ref={dialog} aria-label={title}
        onClick={(e) => { if (e.target === dialog.current && !pending) dialog.current?.close(); }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-0 text-left shadow-xl backdrop:bg-slate-900/40 dark:border-slate-700 dark:bg-slate-900">
        <div className="p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}?</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            They will be signed out and can no longer log in. Their prescriptions, payments and payouts stay, and an owner can activate them again.
          </p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" autoFocus disabled={pending} onClick={() => dialog.current?.close()}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Cancel</button>
            <button type="button" disabled={pending} onClick={run}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50">
              {pending ? "Saving…" : active ? "Deactivate" : "Activate"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
