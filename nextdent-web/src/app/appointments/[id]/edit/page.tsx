import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getAppointment, getAppointmentEditorData, getBusy } from "@/lib/appointments";
import { smsForForm } from "@/lib/appointment-sms";
import { clinicToday } from "@/lib/date-range";
import { toDateInput } from "@/lib/format";
import AppointmentForm from "@/components/AppointmentForm";

export default async function EditAppointmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ reschedule?: string }> }) {
  await requireUser();
  const [{ id }, { reschedule }] = await Promise.all([params, searchParams]);
  const aid = Number.parseInt(id, 10);
  if (Number.isNaN(aid)) notFound();

  const [appt, data, sms] = await Promise.all([getAppointment(aid), getAppointmentEditorData(), smsForForm()]);
  if (!appt) notFound();
  const date = toDateInput(appt.appointmentDate) || clinicToday();
  const busy = await getBusy(date);

  return (
    <div className="space-y-6">
      <Link href={`/appointments?date=${date}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← Appointments</Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{reschedule ? "Reschedule appointment" : "Edit appointment"}</h1>
      <AppointmentForm
        appt={appt}
        reschedule={!!reschedule}
        defaultDate={date}
        initialBusy={busy}
        sms={sms}
        initialPatient={appt.patient ? { id: appt.patient.id, name: appt.patient.fullName, phone: appt.patient.primaryPhone } : null}
        doctors={data.doctors}
        units={data.units}
        treatments={data.treatments}
        schedule={data.schedule}
      />
    </div>
  );
}
