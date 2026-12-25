import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { activeOwnerPersonIds, getStaff } from "@/lib/team";
import { OFFICE_ROLES, assignableRoles, canEditStaff, canRemoveStaff } from "@/lib/roles";
import { getRxLetterhead } from "@/lib/prescriptions";
import TeamForm from "@/components/TeamForm";

export default async function EditStaffPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole(...OFFICE_ROLES);
  const { id } = await params;
  const pid = Number.parseInt(id, 10);
  if (Number.isNaN(pid)) notFound();
  const [staff, letterhead, owners] = await Promise.all([getStaff(pid), getRxLetterhead(), activeOwnerPersonIds()]);
  if (!staff) notFound();
  if (!canEditStaff(user.role, staff)) redirect("/team");

  return (
    <div className="space-y-6">
      <Link href="/team" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← Team</Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">Edit — {staff.fullName}</h1>
      <TeamForm staff={staff} regLabel={letterhead?.heading7} roles={assignableRoles(user.role)}
        canSetActive={canRemoveStaff(user.role)} lastOwner={owners.length === 1 && owners[0] === staff.id} />
    </div>
  );
}
