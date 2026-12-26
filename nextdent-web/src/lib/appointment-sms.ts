import "server-only";
import { prisma } from "./prisma";
import { fmtDate, fmtTime, fromDateInput, toDateInput, toTimeInput } from "./format";
import { addDays, clinicToday } from "./date-range";
import { toMinutes } from "./appointment-busy";
import { getSmsTemplate, isAccountProblem, normalisePhone, sendSms } from "./sms";
import { APPT_SMS, checkBody, countSegments, missingPlaceholders, renderTemplate, type ApptSmsKey, type SmsValues } from "./sms-text";

// Text messages about one appointment: the confirmation sent when it is booked or moved,
// and the reminder the evening before. Both go through here, so the text staff are shown
// is built the same way as the text that goes out.

/** Reminders go out for this long after the set time, so one held up is not sent at midnight. */
const WINDOW_MIN = 120;

/** An appointment in one of these has nothing to confirm or remind about. */
const NO_SMS = ["CANCELLED", "COMPLETED", "WAITLISTED"];

export async function smsSettings() {
  const s = await prisma.clinicSetting.findFirst({ select: { smsConfirm: true, smsReminder: true, smsReminderTime: true } });
  return s ?? { smsConfirm: true, smsReminder: false, smsReminderTime: "21:00" };
}

/** The clinic's name and number, as they stand on the prescription. */
async function clinicValues(): Promise<SmsValues> {
  const doc = await prisma.documentTemplate.findFirst({ where: { docName: "Prescription" }, select: { heading1: true, heading8: true } });
  return { clinic: doc?.heading1 ?? "NextDent", phone: doc?.heading8?.replace(/\D/g, "") ?? "" };
}

/** What the booking form needs to show the message before it is sent. Null when the clinic has it off. */
export async function smsForForm() {
  const [{ smsConfirm }, clinic, booked, moved] = await Promise.all([
    smsSettings(), clinicValues(), getSmsTemplate("APPT_CONFIRMED"), getSmsTemplate("APPT_RESCHEDULED"),
  ]);
  if (!smsConfirm) return null;
  return { clinic, booked: booked?.body ?? null, moved: moved?.body ?? null };
}
export type SmsForForm = Awaited<ReturnType<typeof smsForForm>>;

async function prepare(id: number, key: ApptSmsKey, now = new Date()) {
  const [a, template, clinic] = await Promise.all([
    prisma.appointment.findUnique({ where: { id }, include: { patient: { select: { fullName: true, primaryPhone: true } } } }),
    getSmsTemplate(key), clinicValues(),
  ]);
  if (!a) return { error: "Appointment not found." };
  if (a.status && NO_SMS.includes(a.status)) return { error: "This appointment is cancelled, completed or on the waiting list, so there is nothing to send." };
  if (!a.startsAt || toTimeInput(a.startsAt) === "00:00") return { error: "The appointment has no time yet." };
  if (a.startsAt <= now) return { error: "The appointment time has already passed." };
  const to = normalisePhone(a.patient?.primaryPhone ?? a.guestPhone);
  if (!to) return { error: "No valid mobile number for this person." };
  if (!template?.body || !template.active) return { error: `The "${APPT_SMS[key]}" message has no text. Add it in Settings, under SMS.` };
  const values = { ...clinic, name: a.patient?.fullName ?? a.guestName ?? "", date: fmtDate(a.startsAt), time: fmtTime(a.startsAt) };
  const missing = missingPlaceholders(template.body, values);
  if (missing.length) return { error: `The message needs {${missing.join("}, {")}}, which an appointment does not have.` };
  const body = renderTemplate(template.body, values);
  const bad = checkBody(body);
  if (bad) return { error: bad };
  return { a, to, body };
}

export async function previewAppointmentSms(id: number, key: ApptSmsKey) {
  const p = await prepare(id, key);
  return "error" in p ? { error: p.error } : { to: p.to, body: p.body, segments: countSegments(p.body).segments };
}

/** Sends one message about an appointment. A confirmation that went out also marks a pending booking Confirmed. */
export async function sendAppointmentSms(id: number, key: ApptSmsKey, autoKey?: string): Promise<{ ok: boolean; code: string; error?: string }> {
  const p = await prepare(id, key);
  if ("error" in p) return { ok: false, code: "skipped", error: p.error };
  const r = await sendSms({
    to: p.to, body: p.body, patientId: p.a.patientId, templateKey: key, appointmentId: id, forTime: p.a.startsAt, autoKey,
  });
  if (r.ok && key === "APPT_CONFIRMED") {
    // the patient has just been told so
    await prisma.appointment.updateMany({ where: { id, OR: [{ status: null }, { status: "PENDING" }] }, data: { status: "CONFIRMED" } });
  }
  return { ok: r.ok, code: r.code, error: r.ok ? undefined : r.message };
}

/**
 * Sends tomorrow's reminders, if the clinic has them on and it is time. Google's timer calls
 * this every ten minutes through the evening, so it must be safe to run any number of times:
 * `autoKey` is unique in the database, which gives each booked time one automatic attempt.
 */
export async function runReminders(now = new Date()) {
  const out = { ran: false, sent: 0, failed: 0, skipped: 0 };
  const s = await smsSettings();
  const from = toMinutes(s.smsReminderTime), at = toMinutes(toTimeInput(now));
  if (!s.smsReminder || at < from || at >= Math.min(from + WINDOW_MIN, 23 * 60 + 30)) return out;
  out.ran = true;

  const today = clinicToday(), tomorrow = addDays(today, 1);
  const windowStart = fromDateInput(today, s.smsReminderTime)!;
  const list = await prisma.appointment.findMany({
    where: {
      appointmentDate: { gte: fromDateInput(tomorrow)!, lt: fromDateInput(addDays(tomorrow, 1))! },
      startsAt: { not: null }, OR: [{ status: null }, { status: { notIn: NO_SMS } }],
    },
    select: { id: true, startsAt: true, smsLogs: { select: { templateKey: true, forTime: true, status: true, sentAt: true, autoKey: true } } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  for (const a of list) {
    const autoKey = `reminder:${a.id}:${toDateInput(a.startsAt)}T${toTimeInput(a.startsAt)}`;
    const told = a.smsLogs.some((l) => l.autoKey === autoKey || (l.status === "SENT" && +(l.forTime ?? 0) === +a.startsAt!
      // reminded by hand already, or booked and confirmed only this evening
      && (l.templateKey === "APPT_REMINDED" || l.sentAt >= windowStart)));
    if (told) { out.skipped++; continue; }
    const r = await sendAppointmentSms(a.id, "APPT_REMINDED", autoKey);
    if (r.ok) out.sent++;
    else if (r.code === "skipped" || r.code === "duplicate") out.skipped++;
    else {
      out.failed++;
      // no credit, or a refused account: the rest would fail too. The next run tries again.
      if (isAccountProblem(r.code)) break;
    }
  }
  return out;
}

/** The last evening's automatic reminders, for Settings. */
export async function lastReminders() {
  const last = await prisma.smsLog.findFirst({ where: { templateKey: "APPT_REMINDED", automatic: true }, orderBy: { id: "desc" }, select: { sentAt: true } });
  if (!last) return null;
  const day = toDateInput(last.sentAt);
  const rows = await prisma.smsLog.findMany({
    where: { templateKey: "APPT_REMINDED", automatic: true, sentAt: { gte: fromDateInput(day)!, lt: fromDateInput(addDays(day, 1))! } },
    select: { status: true, error: true }, orderBy: { id: "asc" },
  });
  const failed = rows.filter((r) => r.status !== "SENT");
  return { at: last.sentAt, sent: rows.length - failed.length, failed: failed.length, reason: failed.at(-1)?.error ?? null };
}
