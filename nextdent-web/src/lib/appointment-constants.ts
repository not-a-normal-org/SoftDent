// Isomorphic appointment status config (no server-only imports).
//
// DECODED from the legacy Access DB (see data-model.md §7):
// `tbl_Appointments.AppointmentStatusID` is a foreign key into `tbl_Sms.SmsID` —
// the old app used the SMS-template table as its status list, so changing a status
// could fire the matching SMS (hence IsAppointSmsSend / AppointmentSmsLog).
// SmsID 1–5 are payment/welcome templates; 6–14 are the appointment lifecycle.
// Evidence: the only codes in the data (12, 14) decode to Overdue / Completed and
// match the appointment dates; the labels appear nowhere in the compiled front-end
// (they were bound from the table, not hardcoded).

export type StatusKey =
  | "CONFIRMED" | "ARRIVED" | "WAITING" | "IN_TREATMENT" | "REMINDED" | "RESCHEDULED" | "CANCELLED"
  | "WAITLISTED" | "LATE" | "OVERDUE" | "PENDING" | "COMPLETED";

/**
 * `chip` is the label in lists; `short`, `dot` and `card` are the schedule's. Arrived, waiting
 * and in treatment are this app's own, so the old system has no code for them.
 */
export const STATUSES: {
  key: StatusKey; label: string; legacyCode: number | null; chip: string; short: string; dot: string; card: string;
}[] = [
  { key: "PENDING",     label: "Pending confirmation", legacyCode: 13, chip: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    short: "Pending", dot: "bg-slate-500", card: "border-slate-300 bg-slate-50 dark:border-slate-500/50 dark:bg-slate-500/15" },
  { key: "CONFIRMED",   label: "Confirmed",            legacyCode: 6,  chip: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
    short: "Confirmed", dot: "bg-blue-600", card: "border-blue-300 bg-blue-50 dark:border-blue-500/50 dark:bg-blue-500/15" },
  { key: "ARRIVED",     label: "Arrived",              legacyCode: null, chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    short: "Arrived", dot: "bg-emerald-600", card: "border-emerald-300 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/15" },
  { key: "WAITING",     label: "Waiting",              legacyCode: null, chip: "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
    short: "Waiting", dot: "bg-orange-600", card: "border-orange-300 bg-orange-50 dark:border-orange-500/50 dark:bg-orange-500/15" },
  { key: "IN_TREATMENT", label: "In treatment",        legacyCode: null, chip: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300",
    short: "In treatment", dot: "bg-indigo-800", card: "border-indigo-300 bg-indigo-50 dark:border-indigo-500/50 dark:bg-indigo-500/15" },
  { key: "REMINDED",    label: "Reminded",             legacyCode: 7,  chip: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
    short: "Reminded", dot: "bg-violet-600", card: "border-violet-300 bg-violet-50 dark:border-violet-500/50 dark:bg-violet-500/15" },
  { key: "RESCHEDULED", label: "Rescheduled",          legacyCode: 8,  chip: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
    short: "Rescheduled", dot: "bg-fuchsia-700", card: "border-fuchsia-300 bg-fuchsia-50 dark:border-fuchsia-500/50 dark:bg-fuchsia-500/15" },
  { key: "WAITLISTED",  label: "Waitlisted",           legacyCode: 10, chip: "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
    short: "Waitlisted", dot: "bg-cyan-700", card: "border-cyan-300 bg-cyan-50 dark:border-cyan-500/50 dark:bg-cyan-500/15" },
  { key: "LATE",        label: "Late",                 legacyCode: 11, chip: "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
    short: "Late", dot: "bg-amber-700", card: "border-amber-300 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/15" },
  { key: "OVERDUE",     label: "Overdue",              legacyCode: 12, chip: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
    short: "Overdue", dot: "bg-yellow-700", card: "border-yellow-300 bg-yellow-50 dark:border-yellow-500/50 dark:bg-yellow-500/15" },
  { key: "COMPLETED",   label: "Completed",            legacyCode: 14, chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    short: "✓ Completed", dot: "bg-green-800", card: "border-green-300 bg-green-50 dark:border-green-500/50 dark:bg-green-500/15" },
  { key: "CANCELLED",   label: "Cancelled",            legacyCode: 9,  chip: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
    short: "Cancelled", dot: "bg-rose-600", card: "border-rose-300 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-500/15" },
];

/** legacy AppointmentStatusID → status key (used by the ETL / backfill) */
export const LEGACY_STATUS_BY_CODE: Record<number, StatusKey> = Object.fromEntries(
  STATUSES.flatMap((s) => (s.legacyCode === null ? [] : [[s.legacyCode, s.key]]))
) as Record<number, StatusKey>;

/** statuses that close an appointment (excluded from the overdue/open lists) */
export const CLOSED_STATUSES: StatusKey[] = ["COMPLETED", "CANCELLED"];

/** The patient is in the clinic, so a start time that has passed today does not make them missed. */
export const PRESENT_STATUSES: StatusKey[] = ["ARRIVED", "WAITING", "IN_TREATMENT"];

/** The statuses named under the schedule: the ones a normal day goes through. */
export const LEGEND: StatusKey[] = ["PENDING", "CONFIRMED", "ARRIVED", "WAITING", "IN_TREATMENT", "COMPLETED"];

export const isStatus = (s: string): s is StatusKey => STATUSES.some((x) => x.key === s);

export function statusMeta(status: string | null) {
  return STATUSES.find((s) => s.key === status) ?? STATUSES[0]; // null/unknown → Pending
}
