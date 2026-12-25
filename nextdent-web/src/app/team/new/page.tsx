import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { OFFICE_ROLES, assignableRoles, canRemoveStaff } from "@/lib/roles";
import { getRxLetterhead } from "@/lib/prescriptions";
import TeamForm from "@/components/TeamForm";

export default async function NewStaffPage() {
  const user = await requireRole(...OFFICE_ROLES);
  const letterhead = await getRxLetterhead();
  return (
    <div className="space-y-6">
      <Link href="/team" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← Team</Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Add staff member</h1>
      <TeamForm regLabel={letterhead?.heading7} roles={assignableRoles(user.role)} canSetActive={canRemoveStaff(user.role)} />
    </div>
  );
}
