"use client";

import { useState, useTransition } from "react";
import { previewSms, sendSmsNow } from "@/lib/actions/appointment-sms";
import { APPT_SMS, isApptSmsKey, type ApptSmsKey } from "@/lib/sms-text";
import { fmtDateTime } from "@/lib/format";
import type { Booking } from "@/lib/appointment-busy";

/** In the details panel: what has been texted about this booking, and buttons to send more. */
export default function ApptSms({ b }: { b: Booking }) {
  const [draft, setDraft] = useState<{ key: ApptSmsKey; to: string; body: string; segments: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!b.canText && b.sms.length === 0) return null;

  const open = (key: ApptSmsKey) => start(async () => {
    setError(null);
    const r = await previewSms(b.id, key).catch(() => ({ error: "Could not prepare the message. Please try again." }) as Awaited<ReturnType<typeof previewSms>>);
    if (r.error || !r.body) setError(r.error ?? "Nothing to send.");
    else setDraft({ key, to: r.to ?? "", body: r.body, segments: r.segments ?? 1 });
  });
  const send = () => start(async () => {
    const r = await sendSmsNow(b.id, draft!.key).catch(() => ({ error: "The connection dropped. Check the messages listed here before trying again." }));
    setError(r.error ?? null);
    setDraft(null);
  });
  const sent = (key: ApptSmsKey) => b.sms.some((m) => m.key === key && m.status === "SENT" && !m.oldTime);
  const button = "rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
      <h3 className="text-xs text-slate-500 dark:text-slate-400">SMS</h3>
      {b.sms.length === 0 && <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">Nothing sent yet.</p>}
      <ul className="mt-1 space-y-1.5">
        {b.sms.map((m) => (
          <li key={m.id} className="text-sm text-slate-800 dark:text-slate-200">
            <span className={m.status === "SENT" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-300"}>
              {m.status === "SENT" ? "✓" : "✕"} {isApptSmsKey(m.key) ? APPT_SMS[m.key] : "Message"} {m.status === "SENT" ? "sent" : m.status === "SENDING" ? "may not have been sent" : "not sent"}
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              {fmtDateTime(m.at)}{m.automatic ? ", automatic" : ""}{m.oldTime ? ", for the old time" : ""}{m.error ? `: ${m.error}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {b.canText && !draft && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={pending} onClick={() => open(b.sms.some((m) => m.status === "SENT" && m.oldTime) ? "APPT_RESCHEDULED" : "APPT_CONFIRMED")} className={button}>
            {b.sms.some((m) => m.status === "SENT" && m.oldTime) ? "Send new time" : sent("APPT_CONFIRMED") ? "Confirm again" : "Send confirmation"}
          </button>
          <button type="button" disabled={pending} onClick={() => open("APPT_REMINDED")} className={button}>{sent("APPT_REMINDED") ? "Remind again" : "Send reminder"}</button>
        </div>
      )}
      {draft && (
        <div className="mt-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
          <p className="text-xs text-slate-500 dark:text-slate-400">To {draft.to} · {draft.segments} SMS</p>
          <p className="bn mt-1 break-words text-sm text-slate-900 dark:text-slate-100">{draft.body}</p>
          {sent(draft.key) && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">They already have this message.</p>}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" disabled={pending} onClick={() => setDraft(null)} className={button}>Don&apos;t send</button>
            <button type="button" disabled={pending} onClick={send} className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50">{pending ? "Sending…" : "Send"}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
    </div>
  );
}
