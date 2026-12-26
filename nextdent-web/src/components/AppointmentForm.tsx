"use client";

import Link from "next/link";
import { useEffect, useState, useActionState } from "react";
import { saveAppointment, type ApptFormState } from "@/lib/actions/appointments";
import { toDateInput, toTimeInput, clock12, fmtDate, fmtTime, fromDateInput } from "@/lib/format";
import { STATUSES } from "@/lib/appointment-constants";
import { clashSubject, findClashes, toMinutes, type Busy } from "@/lib/appointment-busy";
import { countSegments, normalisePhone, renderTemplate } from "@/lib/sms-text";
import type { SmsForForm } from "@/lib/appointment-sms";
import PatientPicker from "@/components/PatientPicker";
import Combo from "@/components/Combo";
import DateInput from "@/components/DateInput";

type ApptLike = {
  id: number;
  guestName: string | null;
  guestPhone: string | null;
  doctorId: number | null;
  allocatedUnit: string | null;
  treatment: string | null;
  appointmentDate: Date | string | null;
  startsAt: Date | string | null;
  endsAt: Date | string | null;
  status: string | null;
  note: string | null;
};

const initial: ApptFormState = {};
const inputCls =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function AppointmentForm({
  appt, initialPatient, doctors, units, treatments, defaultDate, defaultUnit, defaultStart, initialBusy, sms, schedule, reschedule = false,
}: {
  appt?: ApptLike;
  initialPatient?: { id: number; name: string; phone: string | null } | null;
  doctors: { id: number; name: string }[];
  units: string[];
  treatments: string[];
  defaultDate: string;
  defaultUnit?: string;
  defaultStart?: string;
  /** what already holds a unit or a doctor on the date the form opens with */
  initialBusy: Busy[];
  /** the texts to offer on saving, or null when Settings has them off */
  sms: SmsForForm;
  /** opened to move the booking: the status is set to Rescheduled, which can still be changed */
  reschedule?: boolean;
  schedule?: { workingDays: number[]; slotMinutes: number; slots: string[] };
}) {
  const [state, action, pending] = useActionState(saveAppointment, initial);
  const [patient, setPatient] = useState(initialPatient ?? null);
  // someone with no patient record: the booking keeps the name and phone itself
  const [guest, setGuest] = useState(!!appt && !initialPatient);
  const [guestName, setGuestName] = useState(appt?.guestName ?? "");
  const [guestPhone, setGuestPhone] = useState(appt?.guestPhone ?? "");
  const [unit, setUnit] = useState(appt ? appt.allocatedUnit ?? "" : defaultUnit ?? units[0] ?? "");
  // blank on a new booking, so that nobody is booked under a doctor by default
  const [doctorId, setDoctorId] = useState(String(appt?.doctorId ?? ""));
  const [treatment, setTreatment] = useState(appt?.treatment ?? "");
  // held in state because React clears uncontrolled fields after every submit, and a
  // warning or an error brings the user back to this form
  const [note, setNote] = useState(appt?.note ?? "");
  const editing = !!appt;

  const slots = schedule?.slots ?? [];
  const [date, setDate] = useState<string>(defaultDate);
  const [start, setStart] = useState<string>(toTimeInput(appt?.startsAt) || defaultStart || slots[0] || "");

  const addMinutes = (hhmm: string, mins: number) => {
    const [h, m] = hhmm.split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
    const t = h * 60 + m + mins;
    // The old `% 24` wrapped a 23:45 start to an end of "00:15", which the action
    // then paired with the SAME date — storing an end ~23.5 hours before the start.
    // The form has one date field, so an end on the next calendar day cannot be
    // expressed here: clamp to the last minute of the day, which still reads as an
    // odd end the clinician can correct, and never inverts the pair.
    if (t >= 24 * 60) return "23:59";
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };

  // The end used to be derived and read-only, which made a double-length appointment
  // impossible to book. It still defaults to one slot after the start — that is right
  // nearly always — but it can now be changed, and goes back to following the start
  // as soon as the start moves.
  const [endOverride, setEndOverride] = useState<string | null>(toTimeInput(appt?.endsAt) || null);
  const derivedEnd = start ? addMinutes(start, schedule?.slotMinutes ?? 30) : toTimeInput(appt?.endsAt);
  const end = endOverride ?? derivedEnd;

  function onStartChange(v: string) {
    setStart(v);
    setEndOverride(null); // the end follows the start again
  }

  // Who already holds what on the chosen day. A failed fetch only costs the hints: the
  // save checks again.
  const [day, setDay] = useState({ date: defaultDate, busy: initialBusy });
  useEffect(() => {
    if (!date || day.date === date) return;
    const stop = new AbortController();
    fetch(`/api/appointments/busy?date=${date}`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => { if (r) setDay({ date, busy: r.busy }); })
      .catch(() => {});
    return () => stop.abort();
  }, [date, day.date]);
  const busy = day.date === date ? day.busy : [];
  const doctor = Number(doctorId) || null;
  const doctorName = doctors.find((d) => d.id === doctor)?.name ?? null;
  const clashesFor = (w: { unit?: string; start?: string; end?: string }) => findClashes({
    id: appt?.id, unit: w.unit ?? (unit || null), doctorId: w.unit === undefined ? doctor : null,
    start: toMinutes(w.start ?? start), end: toMinutes(w.end ?? end),
  }, busy);
  const now = clashesFor({});

  /** Slot labels in AM/PM; the submitted value stays 24-hour. */
  const asOptions = (list: string[]) => list.map((t) => ({ value: t, label: clock12(t) }));
  // each start is checked as a one-slot booking, and says what is taken then
  const startOptions = asOptions([...new Set([start, ...slots])].filter(Boolean).sort()).map((o) => {
    const taken = clashesFor({ start: o.value, end: addMinutes(o.value, schedule?.slotMinutes ?? 30) });
    const what = [taken.some((c) => c.sameUnit) && unit, taken.some((c) => c.sameDoctor) && "Doctor"].filter(Boolean);
    return what.length ? { ...o, hint: `${what.join(" and ")} busy` } : o;
  });
  const unitOptions = units.map((u) => ({ value: u, label: u, hint: clashesFor({ unit: u }).length ? "Busy then" : undefined }));
  // ends are the slots after the start, plus one slot beyond the last so the final
  // appointment of the day can be closed off
  const endCandidates = (() => {
    const after = slots.filter((t) => !start || t > start);
    const tail = slots.length ? addMinutes(slots[slots.length - 1], schedule?.slotMinutes ?? 30) : "";
    const all = [...after, tail].filter(Boolean) as string[];
    if (end && !all.includes(end)) all.unshift(end);
    return asOptions([...new Set(all)]).map((o) => {
      const mins = toMinutes(o.value) - toMinutes(start);
      return mins > 0 ? { ...o, hint: `${mins} min` } : o;
    });
  })();
  const dow = date ? new Date(`${date}T00:00`).getDay() : -1;
  const closedDay = schedule && dow >= 0 && !schedule.workingDays.includes(dow);

  // A text goes with a new booking, or with one whose time is being changed. The server
  // builds it again from the saved booking; this is the same text, shown first.
  const [status, setStatus] = useState(reschedule ? "RESCHEDULED" : appt?.status ?? "PENDING");
  const [wantsSms, setWantsSms] = useState(true);
  const [opened] = useState(() => new Date());
  const when = fromDateInput(date, start);
  const moved = editing && (date !== toDateInput(appt!.appointmentDate) || start !== toTimeInput(appt!.startsAt));
  const template = editing ? (moved ? sms?.moved : null) : sms?.booked;
  const smsOffered = !!template && !!when && !!start && when > opened && !["CANCELLED", "COMPLETED", "WAITLISTED"].includes(status);
  const smsTo = normalisePhone(guest ? guestPhone : patient?.phone);
  const smsBody = smsOffered ? renderTemplate(template, { ...sms!.clinic, name: guest ? guestName : patient?.name, date: fmtDate(when), time: fmtTime(when) }) : "";

  // the warning is about one slot; moving the booking elsewhere makes it out of date
  const slot = [date, start, end, unit, doctorId].join("|");
  const conflict = state.conflict?.slot === slot ? state.conflict : null;

  // React resets the form after each attempt to save, which would tick the SMS box again
  return (
    <form action={action} onReset={(e) => e.preventDefault()} className="space-y-6">
      {editing && <input type="hidden" name="id" value={appt!.id} />}
      <input type="hidden" name="slot" value={slot} />
      <input type="hidden" name="acceptedConflicts" value={conflict?.with.map((c) => c.id).join(",") ?? ""} />
      <input type="hidden" name="patientId" value={patient?.id ?? ""} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Patient <span className="text-rose-500">*</span></span>
              <div role="group" aria-label="Patient type" className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium dark:bg-slate-800">
                {([[false, "Registered"], [true, "Unregistered"]] as const).map(([value, label]) => (
                  <button key={label} type="button" aria-pressed={guest === value} onClick={() => setGuest(value)}
                    className={`rounded-md px-3 py-1 transition ${guest === value
                      ? "bg-white text-teal-700 shadow-sm dark:bg-slate-700 dark:text-teal-300"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {guest ? (
              <>
                <input type="hidden" name="guest" value="1" />
                <div className="grid gap-x-4 sm:grid-cols-2">
                  <input name="guestName" required maxLength={120} value={guestName} onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Name" aria-label="Name" autoComplete="off" className={inputCls} />
                  <input name="guestPhone" type="tel" maxLength={30} value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="Phone (optional)" aria-label="Phone" autoComplete="off" className={inputCls} />
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {editing
                    ? "Once they are registered, switch to Registered and pick their record."
                    : "Books the time without creating a patient record."}
                </p>
              </>
            ) : patient ? (
              <div className="mt-1 flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <span className="font-medium text-slate-800 dark:text-slate-200">{patient.name} <span className="text-slate-400">#{patient.id}</span></span>
                <button type="button" onClick={() => setPatient(null)} className="text-xs text-teal-700 hover:underline dark:text-teal-400">change</button>
              </div>
            ) : (
              <div className="mt-1"><PatientPicker onPick={setPatient} /></div>
            )}
          </div>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Doctor {!editing && <span className="text-rose-500">*</span>}</span>
            <Combo name="doctorId"
              options={doctors.map((d) => ({ value: String(d.id), label: d.name }))}
              value={doctorId} onChange={setDoctorId}
              required={!editing} placeholder="Choose a doctor…" emptyLabel="—" aria-label="Doctor" className={inputCls} />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Chair / unit</span>
            <Combo name="allocatedUnit" options={unitOptions} value={unit} onChange={setUnit}
              placeholder="Choose a chair…" emptyLabel="—" aria-label="Chair / unit" className={inputCls} />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Date <span className="text-rose-500">*</span></span>
            <DateInput name="appointmentDate" required value={date} onChange={setDate} className={inputCls} />
            {closedDay && <span className="mt-1 block text-xs text-amber-600 dark:text-amber-400">⚠ The clinic is normally closed on {DAY_NAMES[dow]}.</span>}
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Status</span>
            <Combo name="status"
              options={STATUSES.map((s) => ({ value: s.key, label: s.label }))}
              value={status} onChange={setStatus} aria-label="Status" className={inputCls} />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Start time</span>
            {slots.length > 0 ? (
              <Combo name="startTime"
                options={startOptions}
                value={start} onChange={onStartChange}
                placeholder="Pick a slot…" aria-label="Start time" className={inputCls} />
            ) : (
              <input type="time" name="startTime" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
            )}
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">End time</span>
            {slots.length > 0 ? (
              <Combo name="endTime" options={endCandidates} value={end} onChange={setEndOverride}
                placeholder="Pick a slot…" aria-label="End time" className={inputCls} />
            ) : (
              <input type="time" name="endTime" value={end} onChange={(e) => setEndOverride(e.target.value)} className={inputCls} />
            )}
          </label>

          <label className="block sm:col-span-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Treatment</span>
            <Combo name="treatment" options={treatments} value={treatment} onChange={setTreatment} allowCustom
              placeholder="Choose, or type your own (optional)" emptyLabel="—" aria-label="Treatment" className={inputCls} />
          </label>

          <label className="block sm:col-span-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Note</span>
            <textarea name="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={inputCls} />
          </label>
        </div>
      </section>

      {smsOffered && (guest || patient) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {smsTo ? (
            <>
              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                <input type="checkbox" name="sendSms" value="1" checked={wantsSms} onChange={(e) => setWantsSms(e.target.checked)} className="h-4 w-4 accent-teal-600" />
                {editing ? "Send an SMS with the new time" : "Send SMS confirmation"}
              </label>
              {wantsSms && (
                <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800">
                  <p className="bn break-words text-sm text-slate-900 dark:text-slate-100">{smsBody}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">To {smsTo} · {countSegments(smsBody).segments} SMS</p>
                </div>
              )}
            </>
          ) : <p className="text-sm text-slate-500 dark:text-slate-400">No SMS: there is no valid mobile number for this person.</p>}
        </section>
      )}

      {!conflict && now.length > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          ⚠ {clashSubject(now, unit, doctorName)} already booked at this time: {now.map((c) => c.name).join(", ")}.
        </p>
      )}

      {state.error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" role="alert">{state.error}</p>}

      {conflict && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-medium">⚠ {conflict.subject} already booked at this time</p>
          <ul className="mt-1 list-disc pl-5">
            {conflict.with.map((c) => <li key={c.id}>{c.time}: {c.name}{c.where && ` (${c.where})`}</li>)}
          </ul>
          <p className="mt-1">Not saved yet. Change the time, unit or doctor, or {editing ? "save" : "book"} it anyway.</p>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={`rounded-lg px-5 py-2.5 font-medium text-white shadow-sm transition disabled:opacity-60 ${conflict ? "bg-amber-700 hover:bg-amber-800" : "bg-teal-600 hover:bg-teal-700"}`}>
          {pending ? "Saving…" : conflict ? (editing ? "Save anyway" : "Book anyway") : editing ? "Save changes" : "Book appointment"}
        </button>
        <Link href={date ? `/appointments?date=${date}` : "/appointments"} className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">Cancel</Link>
      </div>
    </form>
  );
}
