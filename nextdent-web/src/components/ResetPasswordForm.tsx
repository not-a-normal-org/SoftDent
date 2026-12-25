"use client";

import Link from "next/link";
import { useActionState, useSyncExternalStore } from "react";
import { resetPassword, type ResetState } from "@/lib/actions/password-reset";
import { MIN_PASSWORD } from "@/lib/password-rules";

const initial: ResetState = {};
const onHash = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };
const inputCls =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

export default function ResetPasswordForm() {
  const [state, action, pending] = useActionState(resetPassword, initial);
  // the token is after the "#", which only the browser sees; null until it has loaded
  const token = useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => null);
  const again = <p className="text-center text-sm"><Link href="/forgot-password" className="text-teal-700 hover:underline dark:text-teal-400">Ask for a new link</Link></p>;

  if (token === "")
    return (
      <div className="space-y-4">
        <p role="alert" className="text-sm text-slate-600 dark:text-slate-300">This link is not complete. Open it from the email again, or ask for a new one.</p>
        {again}
      </div>
    );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token ?? ""} />
      <div>
        <label htmlFor="password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" autoFocus required minLength={MIN_PASSWORD} aria-describedby="password-hint" className={inputCls} />
        <p id="password-hint" className="mt-1 text-xs text-slate-500 dark:text-slate-400">At least {MIN_PASSWORD} characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="block text-sm font-medium text-slate-700 dark:text-slate-300">New password again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required className={inputCls} />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{state.error}</p>}
      <button type="submit" disabled={pending || !token} className="w-full rounded-lg bg-teal-600 px-4 py-2.5 font-medium text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60">
        {pending ? "Saving…" : "Save new password"}
      </button>
      {again}
    </form>
  );
}
