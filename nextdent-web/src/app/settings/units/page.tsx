import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { OFFICE_ROLES } from "@/lib/roles";
import { listUnits } from "@/lib/appointments";
import UnitList from "@/components/UnitList";

export default async function UnitsPage() {
  await requireRole(...OFFICE_ROLES);
  const units = await listUnits();
  return (
    <div className="max-w-xl space-y-6">
      <Link href="/settings" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← Settings</Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Dental units</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Each unit is a column on the appointment schedule.</p>
      </div>
      <UnitList units={units} />
    </div>
  );
}
