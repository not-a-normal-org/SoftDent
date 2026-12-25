"use client";

import { useRef, useState, useTransition } from "react";
import { removeStaff, restoreStaff } from "@/lib/actions/team";

const button = "rounded-md px-2 py-1 text-xs hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800";

/** Put a removed team member back. Shown to the owner only. */
export function StaffRestore({ personId, name }: { personId: number; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" disabled={pending} aria-label={`Put back ${name}`} className={`${button} text-teal-700 dark:text-teal-400`}
        onClick={() => start(async () => { setError((await restoreStaff(personId)).error ?? null); })}>
        {pending ? "Saving…" : "Put back"}
      </button>
      {error && <span role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
    </>
  );
}

/** Remove a team member, after asking. Shown to the owner only. */
export default function StaffRemove({ personId, name, hasWork }: {
  personId: number; name: string;
  /** clinic records name them, so they are kept under "Removed" rather than deleted */
  hasWork: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () => start(async () => {
    const r = await removeStaff(personId, !hasWork);
    if (r.error) setError(r.error);
    else dialog.current?.close();
  });
  const verb = hasWork ? "Remove" : "Delete";
  const title = `${verb} ${name}`;

  return (
    <>
      <button type="button" disabled={pending} aria-label={title}
        onClick={() => { setError(null); dialog.current?.showModal(); }}
        className={`${button} text-rose-600 dark:text-rose-400`}>
        {verb}
      </button>
      <dialog ref={dialog} aria-label={title}
        onClick={(e) => { if (e.target === dialog.current && !pending) dialog.current?.close(); }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-0 text-left shadow-xl backdrop:bg-slate-900/40 dark:border-slate-700 dark:bg-slate-900">
        <div className="p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}?</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {hasWork
              ? "They leave the team list and can no longer log in. Clinic records name them, so those stay as they are. You can put them back at any time."
              : "No patients, appointments, treatments or prescriptions name them, so they and their login are deleted completely. This can't be undone."}
          </p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" autoFocus disabled={pending} onClick={() => dialog.current?.close()}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Cancel</button>
            <button type="button" disabled={pending} onClick={run}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50">
              {pending ? "Removing…" : verb}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
