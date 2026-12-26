"use client";

import { useActionState, useState } from "react";
import { saveSmsSettings } from "@/lib/actions/appointment-sms";
import { REMINDER_TIMES } from "@/lib/sms-text";
import { clock12, fmtDateTime } from "@/lib/format";

function Switch({ name, checked, onChange, title, children }: {
  name: string; checked: boolean; onChange: (v: boolean) => void; title: string; children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">{title}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">{children}</span>
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input type="checkbox" role="switch" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span aria-hidden className="block h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-teal-600 peer-focus-visible:ring-2 peer-focus-visible:ring-teal-500 peer-focus-visible:ring-offset-2 dark:bg-slate-600" />
        <span aria-hidden className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export default function SmsSettingsForm({ settings, timerReady, last }: {
  settings: { smsConfirm: boolean; smsReminder: boolean; smsReminderTime: string };
  /** false until the server has the key Google's timer signs in with */
  timerReady: boolean;
  last: { at: Date; sent: number; failed: number; reason: string | null } | null;
}) {
  const [state, action, pending] = useActionState(saveSmsSettings, {});
  const [confirm, setConfirm] = useState(settings.smsConfirm);
  const [remind, setRemind] = useState(settings.smsReminder);
  const [time, setTime] = useState(settings.smsReminderTime);
  // onReset: React resets the form once saved, which would flip the switches back
  const changed = confirm !== settings.smsConfirm || remind !== settings.smsReminder || time !== settings.smsReminderTime;
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appointment SMS</h2>
      <Switch name="smsConfirm" checked={confirm} onChange={setConfirm} title="Confirmation when booking">
        The booking form offers to send one, and staff can untick it. When off, the form does not offer it.
      </Switch>
      <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
        <Switch name="smsReminder" checked={remind} onChange={setRemind} title="Automatic reminder the evening before">
          Everyone booked for the next day gets one, without anyone pressing a button.
        </Switch>
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          Send at
          <select name="smsReminderTime" value={time} onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            {REMINDER_TIMES.map((t) => <option key={t} value={t}>{clock12(t)}</option>)}
          </select>
        </label>
        {remind && !timerReady && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">The daily timer is not connected on this server, so reminders will not go out yet.</p>}
        {last && (
          <p className={`mt-3 text-sm ${last.failed ? "text-rose-700 dark:text-rose-300" : "text-slate-500 dark:text-slate-400"}`}>
            Last reminders, {fmtDateTime(last.at)}: {last.sent} sent{last.failed ? `, ${last.failed} failed (${last.reason ?? "no reason given"})` : ""}.
          </p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button disabled={pending || !changed} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
        {state.error && <span role="alert" className="text-sm text-rose-600 dark:text-rose-400">{state.error}</span>}
        {state.savedAt && !changed && !state.error && <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">Saved</span>}
      </div>
    </form>
  );
}
