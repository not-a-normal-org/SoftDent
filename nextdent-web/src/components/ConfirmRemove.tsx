"use client";

// A remove button that asks first. The question opens as a modal <dialog>, so it
// works the same inside a table cell, a case header or the dental chart's history
// list without disturbing their layout; Esc or "Keep it" backs out.

import { useRef, useState, useTransition } from "react";

export default function ConfirmRemove({
  title, children, confirmLabel = "Remove", onConfirm, onDone, buttonLabel, className, undoable = false,
}: {
  /** the question, e.g. "Remove this procedure?" */
  title: string;
  /** what exactly goes, shown under the question */
  children?: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<{ error?: string }>;
  onDone?: () => void;
  /** accessible name of the trigger, e.g. "Remove LCF on tooth 26" */
  buttonLabel: string;
  className?: string;
  /** it can be put back in the app, so the warning is left out */
  undoable?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const open = () => { setError(null); dialog.current?.showModal(); };
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={open}
        title={buttonLabel}
        aria-label={buttonLabel}
        className={className ?? "rounded px-1 text-slate-300 transition hover:text-rose-600 group-hover:text-slate-500 dark:text-slate-600 dark:hover:text-rose-400 dark:group-hover:text-slate-400"}
      >
        🗑
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] whitespace-normal break-words rounded-2xl border border-slate-200 bg-white p-0 text-left shadow-xl backdrop:bg-slate-900/40 dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => { if (e.target === dialog.current && !pending) close(); }}
      >
        <div className="p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          {children && <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">{children}</div>}
          {!undoable && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">This can&apos;t be undone from the app.</p>}
          {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={close} disabled={pending} autoFocus
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              Keep it
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => {
                const r = await onConfirm();
                if (r.error) { setError(r.error); return; }
                close();
                onDone?.();
              })}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {pending ? "Removing…" : confirmLabel}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
