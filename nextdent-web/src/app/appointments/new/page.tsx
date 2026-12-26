import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAppointmentEditorData, getBusy } from "@/lib/appointments";
import { smsForForm } from "@/lib/appointment-sms";
import { firstFreeSlot, toMinutes } from "@/lib/appointment-busy";
import { clinicToday, isIsoDate } from "@/lib/date-range";
import { toTimeInput } from "@/lib/format";
import AppointmentForm from "@/components/AppointmentForm";

export default async function NewAppointmentPage({ searchParams }: { searchParams: Promise<{ patientId?: string; date?: string; time?: string; unit?: string }> }) {
  await requireUser();
  const sp = await searchParams;
  const { patientId } = sp;
  const today = clinicToday();
  const date = isIsoDate(sp.date) ? sp.date : today;
  const pid = patientId ? Number.parseInt(patientId, 10) : NaN;

  const [data, busy, patient, sms] = await Promise.all([
    getAppointmentEditorData(),
    getBusy(date),
    Number.isFinite(pid) ? prisma.patient.findUnique({ where: { id: pid }, select: { id: true, fullName: true, primaryPhone: true } }) : null,
    smsForForm(),
  ]);

  // the slot clicked in the day view, or else the first one still free
  const unit = data.units.find((u) => u === sp.unit) ?? data.units[0];
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(sp.time ?? "") ? sp.time : firstFreeSlot(
    data.schedule.slots, data.schedule.slotMinutes, { unit: unit ?? null, doctorId: null },
    busy, date === today ? toMinutes(toTimeInput(new Date())) : 0,
  ) ?? undefined;

  return (
    <div className="space-y-6">
      <Link href={`/appointments?date=${date}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← Appointments</Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">New appointment</h1>
      <AppointmentForm
        doctors={data.doctors}
        units={data.units}
        treatments={data.treatments}
        schedule={data.schedule}
        defaultDate={date}
        defaultUnit={unit}
        defaultStart={time}
        initialBusy={busy}
        sms={sms}
        initialPatient={patient ? { id: patient.id, name: patient.fullName, phone: patient.primaryPhone } : null}
      />
    </div>
  );
}
