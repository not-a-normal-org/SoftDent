"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, type ForgotState } from "@/lib/actions/password-reset";
import { RESET_MINUTES } from "@/lib/password-rules";

const initial: ForgotState = {};

export default function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  const back = <p className="text-center text-sm"><Link href="/login" className="text-teal-700 hover:underline dark:text-teal-400">Back to sign in</Link></p>;

  if (state.sent)
    return (
      <div className="space-y-4">
        <div role="status" className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <p>If that account has an email address, we&apos;ve sent it a link to choose a new password. It works for {RESET_MINUTES} minutes.</p>
          <p>Nothing after a few minutes? Look in spam. If your account has no email address, ask the clinic owner to set a new password for you.</p>
        </div>
        {back}
      </div>
    );

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="who" className="block text-sm font-medium text-slate-700 dark:text-slate-300">Username or email</label>
        <input id="who" name="who" autoComplete="username" autoFocus required maxLength={200}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{state.error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-teal-600 px-4 py-2.5 font-medium text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60">
        {pending ? "Sending…" : "Email me a link"}
      </button>
      {back}
    </form>
  );
}
