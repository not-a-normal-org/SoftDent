"use client";

import Link from "next/link";
import { useRef, useState, useActionState } from "react";
import { saveStaff, type StaffFormState } from "@/lib/actions/team";
import Combo from "@/components/Combo";
import { ROLE_LABEL } from "@/lib/roles";
import type { Role } from "@prisma/client";
import { RX_CORNER_MAX_LINES, rxCornerFromDetails, rxCornerLines, rxCornerProblem, rxCornerStyle, rxCornerText, type RxCornerLine } from "@/lib/rx-print";

type Staff = {
  id: number; fullName: string; nickName: string | null; primaryPhone: string | null; email: string | null; activeStatus: boolean;
  user: { username: string; role: Role; activeStatus: boolean } | null;
  doctor: { degree: string | null; designation1: string | null; designation2: string | null; rxHeader: string | null; regNo: string | null; consultantSharePct: number; operatorSharePct: number; deductLabBeforeSplit: boolean } | null;
};

const initial: StaffFormState = {};
const inputCls =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
// a worked-out value, not an input: grey so nobody tries to type into it
const readOnlyCls = inputCls.replace("bg-white", "bg-slate-100").replace("dark:bg-slate-800", "dark:bg-slate-900");

/** The corner box always shows every line it could hold. */
const cornerRows = (lines: RxCornerLine[]): RxCornerLine[] =>
  Array.from({ length: Math.max(RX_CORNER_MAX_LINES, lines.length) }, (_, i) => lines[i] ?? { text: "", bold: false });

export default function TeamForm({ staff, regLabel, roles, canSetActive, lastOwner = false }: {
  staff?: Staff; regLabel?: string | null;
  /** the roles this user may give */
  roles: readonly Role[];
  /** may switch the person on or off */
  canSetActive: boolean;
  /** the only working owner login: stays active, and an owner */
  lastOwner?: boolean;
}) {
  const [state, action, pending] = useActionState(saveStaff, initial);
  const [consultantPct, setConsultantPct] = useState(String(staff?.doctor?.consultantSharePct ?? 20));
  const [operatorPct, setOperatorPct] = useState(String(staff?.doctor?.operatorSharePct ?? 40));
  const chamberNum = Math.round((100 - (Number(consultantPct) || 0) - (Number(operatorPct) || 0)) * 10) / 10;
  const chamberPct = String(chamberNum);
  const [wantLogin, setWantLogin] = useState<boolean>(!!staff?.user);
  const [isDoctor, setIsDoctor] = useState<boolean>(!!staff?.doctor);
  const editing = !!staff;
  // the four details the prescription corner is made from until someone writes their own
  const [fullName, setFullName] = useState(staff?.fullName ?? "");
  const [degree, setDegree] = useState(staff?.doctor?.degree ?? "");
  const [designation, setDesignation] = useState(staff?.doctor?.designation1 ?? "");
  const [regNo, setRegNo] = useState(staff?.doctor?.regNo ?? "");
  // null: follow the details
  const [ownCorner, setOwnCorner] = useState<RxCornerLine[] | null>(staff?.doctor?.rxHeader ? cornerRows(rxCornerLines(staff.doctor.rxHeader)) : null);
  const cornerInputs = useRef<(HTMLInputElement | null)[]>([]);
  const autoCorner = rxCornerLines(rxCornerFromDetails({ name: fullName, degree, designation1: designation, designation2: staff?.doctor?.designation2, regNo, regLabel }));
  const rows = ownCorner ?? cornerRows(autoCorner);
  // an emptied box is saved as "no text of their own", so the preview shows the details
  const typedCorner = rxCornerText(rows);
  const cornerLines = typedCorner ? rxCornerLines(typedCorner) : autoCorner;
  const cornerProblem = rxCornerProblem(cornerLines);
  const setRow = (i: number, change: Partial<RxCornerLine>) => setOwnCorner(rows.map((r, k) => (k === i ? { ...r, ...change } : r)));
  // a whole block can be pasted into one line; the rest goes into the lines below it
  const pasteRows = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (pasted.length < 2) return;
    e.preventDefault();
    setOwnCorner(cornerRows([...rows.slice(0, i), ...pasted.map((text, k) => ({ text, bold: rows[i + k]?.bold ?? false })), ...rows.slice(i + pasted.length)]));
  };

  return (
    <form action={action} className="space-y-6">
      {editing && <input type="hidden" name="id" value={staff!.id} />}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <legend className="text-sm font-semibold text-slate-900 dark:text-slate-100">Person</legend>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Full name <span className="text-rose-500">*</span></span>
            <input name="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} required className={inputCls} /></label>
          <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Nickname</span>
            <input name="nickName" defaultValue={staff?.nickName ?? ""} className={inputCls} /></label>
          <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Phone</span>
            <input name="primaryPhone" defaultValue={staff?.primaryPhone ?? ""} className={inputCls} /></label>
          <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Email</span>
            <input type="email" name="email" defaultValue={staff?.email ?? ""} className={inputCls} /></label>
          {lastOwner ? (
            <p className="pt-6 text-sm text-slate-500 dark:text-slate-400">
              <input type="hidden" name="activeStatus" value="1" />
              The last active owner always stays active, and an owner.
            </p>
          ) : canSetActive && (
            <label className="flex items-center gap-2 pt-6 text-sm text-slate-700 dark:text-slate-300">
              <input type="checkbox" name="activeStatus" defaultChecked={staff ? staff.activeStatus : true} /> Active
            </label>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <input type="checkbox" checked={wantLogin} onChange={(e) => setWantLogin(e.target.checked)} /> Has a login account
        </label>
        {wantLogin && (
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Username</span>
              <input name="username" defaultValue={staff?.user?.username ?? ""} className={inputCls} /></label>
            <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Role</span>
              <Combo name="role" options={(lastOwner ? roles.filter((r) => r === "OWNER") : roles).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} defaultValue={staff?.user?.role ?? "RECEPTIONIST"}
                aria-label="Role" className={inputCls} /></label>
            <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">{editing ? "New password" : "Password"}</span>
              <input type="password" name="password" autoComplete="new-password" placeholder={editing ? "leave blank to keep" : ""} className={inputCls} /></label>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <input type="checkbox" name="isDoctor" checked={isDoctor} onChange={(e) => setIsDoctor(e.target.checked)} /> Is a doctor (for Rx letterhead)
        </label>
        {isDoctor && (
          <>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Degree</span>
                <input name="degree" value={degree} onChange={(e) => setDegree(e.target.value)} className={inputCls} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Designation</span>
                <input name="designation" value={designation} onChange={(e) => setDesignation(e.target.value)} className={inputCls} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">BMDC Reg No</span>
                <input name="regNo" value={regNo} onChange={(e) => setRegNo(e.target.value)} className={inputCls} /></label>
            </div>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div id="rx-corner-title" className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Top right corner of the prescription</div>
                {ownCorner !== null && (
                  <button type="button" onClick={() => setOwnCorner(null)} className="text-xs text-teal-700 hover:underline dark:text-teal-400">Use the details above instead</button>
                )}
              </div>
              <p id="rx-corner-hint" className="mt-0.5 text-xs text-slate-400">
                For pre-printed letterhead. Type it as it should print, up to {RX_CORNER_MAX_LINES} lines. Press B to make a line bold. The first line is always large and bold.
              </p>
              {/* empty when following the details, so later changes to them still reach the paper */}
              <input type="hidden" name="rxHeader" value={ownCorner ? rxCornerText(ownCorner) : ""} />
              <div className="grid gap-4 lg:grid-cols-2">
                <div role="group" aria-labelledby="rx-corner-title" aria-describedby="rx-corner-hint" className="mt-1 space-y-1">
                  {rows.map((row, i) => {
                    const bold = i === 0 || row.bold;
                    return (
                      <div key={i} className="flex gap-1">
                        <input ref={(el) => { cornerInputs.current[i] = el; }} value={row.text} aria-label={`Line ${i + 1}`}
                          onChange={(e) => setRow(i, { text: e.target.value })} onPaste={(e) => pasteRows(i, e)}
                          // Enter goes to the next line, as in a text box, rather than saving the form
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); cornerInputs.current[i + 1]?.focus(); } }}
                          className={`${inputCls.replace("mt-1 ", "").replace("py-2", "py-1")} ${bold ? "font-bold" : ""}`} />
                        <button type="button" disabled={i === 0} aria-pressed={bold} aria-label={`Bold line ${i + 1}`} title="Bold"
                          onClick={() => setRow(i, { bold: !row.bold })}
                          className={`w-9 shrink-0 rounded-lg border text-sm font-bold disabled:opacity-60 ${bold
                            ? "border-teal-600 bg-teal-600 text-white"
                            : "border-slate-300 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"}`}>B</button>
                      </div>
                    );
                  })}
                </div>
                <div aria-label="Preview" role="img" className="mt-1 flex min-h-32 flex-col justify-center overflow-x-auto whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-right text-black"
                  style={{ fontFamily: '"Times New Roman", Times, var(--font-bengali), serif' }}>
                  {cornerLines.map((line, i) => <div key={i} style={rxCornerStyle(cornerLines, i)}>{line.text}</div>)}
                </div>
              </div>
              {cornerProblem && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{cornerProblem}</p>}
            </div>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Revenue contract</div>
              <p className="mt-0.5 text-xs text-slate-400">Their cut of a treatment; the clinic (chamber) keeps the remainder.</p>
              <div className="mt-2 grid gap-4 sm:grid-cols-3">
                <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Consultant share %</span>
                  <input type="number" step="0.5" min="0" max="100" name="consultantSharePct" value={consultantPct}
                    onChange={(e) => setConsultantPct(e.target.value)} className={inputCls} /></label>
                <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Operator share %</span>
                  <input type="number" step="0.5" min="0" max="100" name="operatorSharePct" value={operatorPct}
                    onChange={(e) => setOperatorPct(e.target.value)} className={inputCls} /></label>
                {/* Not stored: the chamber is paid whatever the doctors' shares leave, so this
                    is worked out from the two boxes beside it and can never disagree with them. */}
                <label className="block"><span className="text-sm font-medium text-slate-700 dark:text-slate-300">Chamber share %</span>
                  <input readOnly tabIndex={-1} value={chamberPct}
                    aria-describedby="chamber-share-hint"
                    className={`${readOnlyCls} cursor-default tabular-nums ${chamberNum < 0 ? "border-rose-400 text-rose-600 dark:text-rose-400" : ""}`} />
                  <span id="chamber-share-hint" className={`mt-1 block text-xs ${chamberNum < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}`}>
                    {chamberNum < 0 ? "The two shares add up to more than 100%." : "What the clinic keeps when this doctor consults and operates."}
                  </span></label>
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" name="deductLabBeforeSplit" defaultChecked={staff?.doctor?.deductLabBeforeSplit ?? true} /> Deduct lab cost first
              </label>
            </div>
          </>
        )}
      </section>

      {state.error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{state.error}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-teal-600 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60">
          {pending ? "Saving…" : editing ? "Save changes" : "Add staff"}
        </button>
        <Link href="/team" className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">Cancel</Link>
      </div>
    </form>
  );
}
