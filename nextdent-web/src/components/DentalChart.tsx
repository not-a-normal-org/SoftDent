"use client";

// Odontogram (FDI notation). Each tooth is coloured by the work recorded on it, a
// click shows that tooth's history, and the same selection can be turned straight
// into a planned treatment. Several teeth can be picked at once (a bridge, a
// quadrant of scaling) — each click adds or removes one.

import { startTransition, useActionState, useCallback, useEffect, useMemo, useState } from "react";
import { addToothPlanInline, removeLineInline, type InlineState } from "@/lib/actions/billing";
import ConfirmRemove from "@/components/ConfirmRemove";
import {
  TOOTH_CATEGORIES, categoryMeta, dominantCategory, toothPhrase,
  type ToothCategory, type ToothEntry,
} from "@/lib/tooth-chart";
import { caseStatusTone } from "@/lib/case-constants";
import Combo, { type ComboOption } from "@/components/Combo";
import { fmtDate, taka, toDateInput } from "@/lib/format";
import DateInput from "@/components/DateInput";

const Q1 = ["18", "17", "16", "15", "14", "13", "12", "11"]; // upper right
const Q2 = ["21", "22", "23", "24", "25", "26", "27", "28"]; // upper left
const Q4 = ["48", "47", "46", "45", "44", "43", "42", "41"]; // lower right
const Q3 = ["31", "32", "33", "34", "35", "36", "37", "38"]; // lower left
const Q5 = ["55", "54", "53", "52", "51"]; // primary upper right
const Q6 = ["61", "62", "63", "64", "65"]; // primary upper left
const Q8 = ["85", "84", "83", "82", "81"]; // primary lower right
const Q7 = ["71", "72", "73", "74", "75"]; // primary lower left

const field =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500";

const isPlanned = (e: ToothEntry) => e.caseStatus === "Planned";
const isLive = (e: ToothEntry) => e.caseStatus !== "Cancelled";

type CaseOption = { id: number; name: string | null; status: string | null };
type DoctorOption = { id: number; name: string };

function Tooth({
  fdi, entries, selected, onClick, small,
}: { fdi: string; entries: ToothEntry[]; selected: boolean; onClick: () => void; small?: boolean }) {
  const live = entries.filter(isLive);
  const done = live.filter((e) => !isPlanned(e));
  const planned = live.filter(isPlanned);
  const doneCat = dominantCategory(done.map((e) => e.category));
  const planCat = dominantCategory(planned.map((e) => e.category));
  const cats = [...new Set(live.map((e) => e.category))] as ToothCategory[];
  const fill = doneCat ? categoryMeta(doneCat) : null;
  const outline = !fill && planCat ? categoryMeta(planCat) : null;

  const title = live.length
    ? `Tooth ${fdi}: ${[...new Set(live.map((e) => e.name))].join(", ")}`
    : `Tooth ${fdi} — no recorded work. Click to plan treatment.`;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      aria-label={`Tooth ${fdi}${live.length ? `, ${live.length} procedure${live.length > 1 ? "s" : ""}` : ""}`}
      className={`group flex shrink-0 flex-col items-center gap-0.5 rounded-md p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${small ? "w-6" : "w-8"}`}
    >
      <span
        className={`relative grid place-items-center rounded-md border-2 text-[10px] font-bold transition group-hover:scale-110 ${small ? "h-6 w-6" : "h-9 w-8"} ${
          fill
            ? `${fill.swatch} border-transparent text-white shadow-sm`
            : outline
              ? `${outline.ring} border-dashed bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300`
              : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500"
        } ${selected ? "ring-2 ring-teal-600 ring-offset-2 ring-offset-white dark:ring-teal-400 dark:ring-offset-slate-900" : ""}`}
      >
        {fill && doneCat === "extraction" ? "✕" : live.length > 1 ? live.length : ""}
        {fill && planned.length > 0 && (
          // planned work on a tooth that already has history: a small dashed corner
          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-dashed border-white bg-sky-400" />
        )}
      </span>
      <span className={`text-[10px] tabular-nums ${live.length ? "font-semibold text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"} ${selected ? "text-teal-700 dark:text-teal-300" : ""}`}>
        {fdi}
      </span>
      {/* every kind of work on the tooth, so a crowned root-canal tooth shows both */}
      <span className="flex h-1.5 gap-px">
        {cats.slice(0, 4).map((c) => <span key={c} className={`h-1.5 w-1.5 rounded-full ${categoryMeta(c).swatch}`} />)}
      </span>
    </button>
  );
}

function Arch({
  rows, teeth, selected, toggle, small,
}: {
  rows: [string[], string[]][];
  teeth: Record<string, ToothEntry[]>;
  selected: Set<string>;
  toggle: (t: string) => void;
  small?: boolean;
}) {
  return (
    <div className="space-y-1">
      {rows.map(([left, right], i) => (
        <div key={i}>
          {i === 1 && <div className="mx-auto mb-1 h-px w-full max-w-xl bg-slate-200 dark:bg-slate-700" />}
          <div className="flex items-start justify-center gap-0.5">
            <div className="flex gap-0.5">
              {left.map((f) => <Tooth key={f} fdi={f} entries={teeth[f] ?? []} selected={selected.has(f)} onClick={() => toggle(f)} small={small} />)}
            </div>
            <div className="mx-1 self-stretch border-l border-dashed border-slate-300 dark:border-slate-600" />
            <div className="flex gap-0.5">
              {right.map((f) => <Tooth key={f} fdi={f} entries={teeth[f] ?? []} selected={selected.has(f)} onClick={() => toggle(f)} small={small} />)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
      {TOOTH_CATEGORIES.map((c) => (
        <span key={c.key} className="inline-flex items-center gap-1.5">
          <span className={`h-3 w-3 rounded ${c.swatch}`} />
          {c.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded border-2 border-dashed border-slate-500 dark:border-slate-400" />
        Dashed = planned, not yet done
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800" />
        No recorded work
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-3 rounded ring-2 ring-teal-600 ring-offset-1 dark:ring-teal-400" />
        Selected
      </span>
    </div>
  );
}

function History({ teeth, selected }: { teeth: Record<string, ToothEntry[]>; selected: string[] }) {
  return (
    <div className="max-h-[30rem] min-w-0 space-y-3 overflow-y-auto pr-1">
      {selected.map((t) => {
        const list = teeth[t] ?? [];
        return (
          <div key={t}>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Tooth {t} · {list.length ? `${list.length} procedure${list.length > 1 ? "s" : ""}` : "no recorded work"}
            </h3>
            {list.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {list.map((e) => {
                  const m = categoryMeta(e.category);
                  return (
                    <li key={`${t}-${e.lineId}`} className="flex items-start gap-2.5 px-3 py-2 text-sm">
                      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${m.swatch}`} title={m.label} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{e.name}</span>
                          {e.amount > 0 && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{taka(e.amount)}</span>}
                        </div>
                        {e.description && <div className="text-xs text-slate-500 dark:text-slate-400">{e.description}</div>}
                        <a href={`/cases/${e.caseId}`} className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-[11px] text-slate-400 hover:text-teal-700 dark:text-slate-500 dark:hover:text-teal-400">
                          <span className="truncate">{e.caseName ?? `Case #${e.caseId}`}</span>
                          {e.caseStatus && <span className={`rounded-full px-1.5 py-px text-[10px] ${caseStatusTone(e.caseStatus)}`}>{e.caseStatus}</span>}
                        </a>
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-slate-400 dark:text-slate-500">
                        {e.date ? fmtDate(e.date) : "—"}
                        {/* a mistaken plan (wrong tooth, added twice) can be taken back;
                            anything with money against it stays */}
                        {e.lineId > 0 && !e.paid && (
                          <ConfirmRemove
                            title="Remove this procedure?"
                            buttonLabel={`Remove ${e.name}`}
                            onConfirm={() => removeLineInline(e.lineId)}
                          >
                            <p className="font-medium text-slate-800 dark:text-slate-200">{e.name}{e.description ? ` ${e.description}` : ""}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {e.caseName ?? `Case #${e.caseId}`}{e.caseStatus ? ` (${e.caseStatus})` : ""} · {taka(e.amount)}
                            </p>
                            {e.caseStatus === "Planned" && (
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">If it is the last procedure in this planned case, the empty case goes too.</p>
                            )}
                          </ConfirmRemove>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PlanForm({
  patientId, selected, cases, procedures, doctors, consultantId, onSaved,
}: {
  patientId: number;
  selected: string[];
  cases: CaseOption[];
  procedures: ComboOption[];
  doctors: DoctorOption[];
  consultantId: number | null;
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState<InlineState, FormData>(addToothPlanInline.bind(null, patientId), {});
  const [name, setName] = useState("");
  const [caseId, setCaseId] = useState("new");
  // a clean save closes the panel (the parent clears the selection); the effect,
  // not render, tells the parent, since that updates another component's state
  useEffect(() => {
    if (state.savedAt) onSaved();
  }, [state.savedAt, onSaved]);
  // only a Planned case takes a plan — see addToothPlanInline
  const open = cases.filter((c) => c.status === "Planned");

  return (
    <form
      // submitted by hand so React does not reset the form after an error, which
      // would put the "Add to" select back on "New case" while state still says otherwise
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-900 dark:bg-teal-500/5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Plan treatment</h3>
        <span className="text-xs font-medium text-teal-800 dark:text-teal-300">{toothPhrase(selected)}</span>
      </div>
      <input type="hidden" name="teeth" value={selected.join(",")} />
      <label className="block text-xs text-slate-500 dark:text-slate-400">
        Procedure
        <Combo name="treatmentName" options={procedures} value={name} onChange={setName} allowCustom
          placeholder="e.g. RCT, LCF, Crown…" aria-label="Procedure" className={`${field} mt-1 w-full`} />
      </label>
      <label className="block text-xs text-slate-500 dark:text-slate-400">
        Detail (optional)
        <input name="detail" placeholder="e.g. distal caries, mobile grade II" className={`${field} mt-1 w-full`} />
      </label>
      <label className="block text-xs text-slate-500 dark:text-slate-400">
        Add to
        <select name="caseId" value={caseId} onChange={(e) => setCaseId(e.target.value)} className={`${field} mt-1 w-full`}>
          <option value="new">New case — Planned</option>
          {open.map((c) => (
            <option key={c.id} value={String(c.id)}>{c.name ?? `Case #${c.id}`}{c.status ? ` (${c.status})` : ""}</option>
          ))}
        </select>
      </label>
      {caseId === "new" && (
        <input name="caseName" placeholder={name ? `${name} — ${selected.length === 1 ? `tooth ${selected[0]}` : `teeth ${selected.join(", ")}`}` : "Case name (optional)"}
          aria-label="New case name" className={`${field} w-full`} />
      )}
      <label className="block text-xs text-slate-500 dark:text-slate-400">
        Operating doctor
        {/* the consultant unless someone else will do it */}
        <select name="operatingDoctorId" defaultValue={consultantId === null ? "" : String(consultantId)}
          className={`${field} mt-1 w-full`}>
          {consultantId === null && <option value="">Choose…</option>}
          {doctors.map((d) => (
            <option key={d.id} value={String(d.id)}>{d.name}{d.id === consultantId ? " (consultant)" : ""}</option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-slate-500 dark:text-slate-400">
          Date
          <DateInput name="treatmentDate" defaultValue={toDateInput(new Date())} className={`${field} mt-1 w-full`} />
        </label>
        <label className="block text-xs text-slate-500 dark:text-slate-400" title="Counts toward the patient's bill — leave empty until the work is priced">
          Fee ৳ (optional)
          <input type="number" name="totalAmount" min="0" placeholder="0" className={`${field} mt-1 w-full text-right`} />
        </label>
      </div>
      {state.error && <p className="text-xs text-rose-600 dark:text-rose-400">{state.error}</p>}
      <button type="submit" disabled={pending || !name.trim()}
        className="w-full rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
        {pending ? "Adding…" : `+ Add to treatment plan`}
      </button>
    </form>
  );
}

export default function DentalChart({
  patientId, teeth, cases, procedures, doctors, consultantId,
}: {
  patientId: number;
  teeth: Record<string, ToothEntry[]>;
  cases: CaseOption[];
  procedures: ComboOption[];
  doctors: DoctorOption[];
  consultantId: number | null;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);
  const hasPrimary = useMemo(() => Object.keys(teeth).some((t) => +t[0] >= 5), [teeth]);
  const [showPrimary, setShowPrimary] = useState(hasPrimary);
  const sel = new Set(selected);
  const toggle = (t: string) => {
    setFlash(false);
    setSelected((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  };

  const onSaved = useCallback(() => { setSelected([]); setFlash(true); }, []);

  const charted = Object.values(teeth).filter((l) => l.some(isLive)).length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dental chart</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {charted ? `${charted} ${charted === 1 ? "tooth" : "teeth"} with recorded work` : "No charted work yet"} · click a tooth for its history or to plan treatment
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selected.length > 0 && (
            <button type="button" onClick={() => setSelected([])}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              Clear selection ({selected.length})
            </button>
          )}
          <button type="button" onClick={() => setShowPrimary((v) => !v)} aria-pressed={showPrimary}
            className={`rounded-lg border px-2.5 py-1 text-xs ${showPrimary ? "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-500/10 dark:text-teal-300" : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
            Primary teeth
          </button>
        </div>
      </div>

      <div className="space-y-3 overflow-x-auto pb-1">
        <div className="flex justify-between px-1 text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
          <span>Patient&apos;s right</span><span>Upper</span><span>Patient&apos;s left</span>
        </div>
        <Arch rows={[[Q1, Q2], [Q4, Q3]]} teeth={teeth} selected={sel} toggle={toggle} />
        {showPrimary && (
          <div className="rounded-lg bg-slate-50 py-2 dark:bg-slate-800/40">
            <div className="mb-1 text-center text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Primary (deciduous)</div>
            <Arch rows={[[Q5, Q6], [Q8, Q7]]} teeth={teeth} selected={sel} toggle={toggle} small />
          </div>
        )}
        <div className="text-center text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">Lower</div>
      </div>

      <Legend />

      {flash && selected.length === 0 && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
          Added to the treatment plan — it is in Treatment &amp; billing below.
        </p>
      )}

      {selected.length > 0 && (
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <History teeth={teeth} selected={selected} />
          <PlanForm patientId={patientId} selected={selected} cases={cases} procedures={procedures}
            doctors={doctors} consultantId={consultantId}
            onSaved={onSaved} />
        </div>
      )}
    </section>
  );
}
