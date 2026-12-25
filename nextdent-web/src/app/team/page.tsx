import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { activeOwnerPersonIds, listStaff } from "@/lib/team";
import { OFFICE_ROLES, ROLE_LABEL, canEditStaff, canRemoveStaff } from "@/lib/roles";
import StaffRemove, { StaffRestore } from "@/components/StaffRemove";
import { initials } from "@/lib/format";

const roleChip: Record<string, string> = {
  OWNER: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
  ADMIN: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  MANAGER: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  DOCTOR: "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
  RECEPTIONIST: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  ASSISTANT: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export default async function TeamPage() {
  const user = await requireRole(...OFFICE_ROLES);
  const [staff, owners] = await Promise.all([listStaff(), activeOwnerPersonIds()]);
  const team = staff.filter((s) => s.activeStatus), removed = staff.filter((s) => !s.activeStatus);
  const canRemove = canRemoveStaff(user.role);
  const isLastOwner = (personId: number) => owners.length === 1 && owners[0] === personId;

  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Team</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{team.length} people · manage logins, roles & doctor profiles</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/team/payouts" className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Payouts</Link>
          <Link href="/team/new" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-teal-700">+ Add staff</Link>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {team.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">{initials(s.fullName)}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{s.fullName}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {s.user ? `@${s.user.username}` : "no login"}{s.primaryPhone ? ` · ${s.primaryPhone}` : ""}{s.doctor ? " · 🩺 doctor" : ""}
                </div>
              </div>
              {s.user && <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${roleChip[s.user.role] ?? roleChip.ASSISTANT}`}>{ROLE_LABEL[s.user.role]}</span>}
              {canRemove && (isLastOwner(s.id)
                ? <span className="px-2 py-1 text-xs text-slate-400 dark:text-slate-500" title="The last active owner can't be removed">Last owner</span>
                : <StaffRemove personId={s.id} name={s.fullName} hasWork={s.hasWork} />)}
              {canEditStaff(user.role, s) && <Link href={`/team/${s.id}/edit`} className="text-xs text-teal-700 hover:underline dark:text-teal-400">Edit</Link>}
            </li>
          ))}
        </ul>
      </section>

      {canRemove && removed.length > 0 && (
        <details className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-slate-600 dark:text-slate-300">Removed ({removed.length})</summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
            {removed.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-600 dark:text-slate-300">{s.fullName}</div>
                  <div className="text-xs text-slate-400 dark:text-slate-500">
                    {s.user ? `@${s.user.username} · can't log in` : "no login"}{s.hasWork ? " · named in clinic records" : ""}
                  </div>
                </div>
                <StaffRestore personId={s.id} name={s.fullName} />
                {!s.hasWork && <StaffRemove personId={s.id} name={s.fullName} hasWork={false} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
