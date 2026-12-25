"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore, useActionState } from "react";
import { saveRx, type RxFormState } from "@/lib/actions/prescriptions";
import { toDateInput } from "@/lib/format";
import DrugPicker, { type Drug } from "@/components/DrugPicker";
import PatientPicker from "@/components/PatientPicker";
import Combo, { type ComboOption } from "@/components/Combo";
import { GENDERS } from "@/lib/patient-constants";
import { composeDrug } from "@/lib/drug-format";
import { RX_FIELDS, type RxField, type RxFieldKey } from "@/lib/rx-fields";
import { FOLLOW_UP_AFTER, RX_ADVICE_SETS, RX_VOCAB, mergeVocab } from "@/lib/rx-vocab";
import { RX_LANGS, DEFAULT_RX_LANG, asRxLang, type RxLang } from "@/lib/rx-language";
import { dosingIn, dosingOptions, hasBangla, isOtherLang } from "@/lib/rx-dosing";
import { TermPickerField, DrugHistoryField } from "@/components/HistoryFields";
import { seedTerms, splitFollowUp } from "@/lib/history-terms";
import DateInput from "@/components/DateInput";

type Line = { drug: string; dose: string; meal: string; duration: string };
/** The selected patient; the history comes with them so the editor can warn and prefill. */
export type RxPatient = { id: number; name: string; medicalHistory?: string | null; drugHistory?: string | null };
const HISTORY_KEYS = ["medicalHistory", "drugHistory"] as const;
type HistoryKey = (typeof HISTORY_KEYS)[number];
type History = Record<HistoryKey, string>;
const historyOf = (p: RxPatient | null | undefined): History => ({
  medicalHistory: p?.medicalHistory ?? "",
  drugHistory: p?.drugHistory ?? "",
});
type Doctor = { id: number; name: string };
type Template = {
  name: string;
  complaints: string | null; findingsOnExamination: string | null; provisionalDiagnosis: string | null;
  differentialDiagnosis: string | null; investigationAdvised: string | null; confirmatoryDiagnosis: string | null;
  treatmentPlan: string | null; procedurePerformed: string | null; advise: string | null; followUpReason: string | null;
  drugs: { drug: string | null; dose: string | null; meal: string | null; duration: string | null }[];
};
type RxLike = {
  id: number; dentistId: number | null; rxDate: Date | string | null;
  followUpDate: Date | string | null; followUpReason: string | null;
  randomName: string | null; randomAge: string | null; randomSex: string | null;
  language?: string | null;
  drugs: { drug: string | null; dose: string | null; meal: string | null; duration: string | null }[];
} & Record<string, unknown>;

const CLINICAL = RX_FIELDS;

// Advice and follow-up are split out of the clinical-notes block: the notes are
// recorded *before* prescribing (they justify it), while these two are written last,
// after the medicines.
const TAIL_KEYS = new Set<RxFieldKey>(["advise", "followUpReason"]);
const NOTES = CLINICAL.filter((c) => !TAIL_KEYS.has(c.key));
const ADVICE = CLINICAL.find((c) => c.key === "advise")!;
const FOLLOW_UP = CLINICAL.find((c) => c.key === "followUpReason")!;

// Every field that renders as a picker posts through its own hidden input, so it has
// to stay out of the hidden-input loop below or the value would arrive twice.
const PICKED = new Set<RxFieldKey>(["drugHistory", ...(Object.keys(RX_VOCAB) as RxFieldKey[])]);

// Fallbacks only, for a database with no history yet. The real lists come from the
// clinic's own data (getRxEditorData → drugOptions) and use the clinic's spelling.
const DOSE_PRESETS = ["১+০+১", "১+১+১", "০+০+১", "১+০+০"];
const MEAL_PRESETS = ["খাবার পর", "খাবার আগে", "খাবার ৩০ মিনিট পূর্বে"];
const DURATION_PRESETS = ["০৩ দিন", "০৫ দিন", "০৭ দিন", "১৫ দিন", "চলবে"];
type DrugLineOptions = Record<"dose" | "meal" | "duration", ComboOption[]>;

const DOSING = ["dose", "meal", "duration"] as const;

// The language last chosen in this browser. Read through useSyncExternalStore, so that the
// server's page and the first render agree and the button never shows the wrong one.
const noSubscription = () => () => {};
const storedLang = (): RxLang => {
  try { return asRxLang(window.localStorage.getItem("rxLang")); } catch { return DEFAULT_RX_LANG; }
};

const initial: RxFormState = {};
const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500";

export default function RxEditor({
  rx, initialPatient, doctors, templates, defaultDentistId, medicalTerms = [], drugOptions,
}: {
  rx?: RxLike;
  initialPatient?: RxPatient | null;
  doctors: Doctor[];
  templates: Template[];
  defaultDentistId?: number | null;
  medicalTerms?: string[];
  /** dose / meal / duration dropdowns, from the clinic's lists and past prescriptions */
  drugOptions?: DrugLineOptions;
}) {
  const [state, action, pending] = useActionState(saveRx, initial);
  const editing = !!rx;

  // The language of the doses and the advice; the rest of the sheet is always in English
  // (clinic's choice, Dec 2026). Remembered per browser, because a clinic that prints in
  // Bangla prints in Bangla all day and should not have to choose it on every
  // prescription. One being edited shows the language its doses are written in: those
  // from before the button did this are in Bangla whatever they were saved as.
  const lastLang = useSyncExternalStore(noSubscription, storedLang, () => DEFAULT_RX_LANG);
  const [picked, setPicked] = useState<RxLang | null>(() => {
    if (!rx) return null;
    return rx.drugs.some((d) => DOSING.some((k) => hasBangla(d[k]))) ? "bn" : asRxLang(rx.language);
  });
  const lang = picked ?? lastLang;
  // counted, so that pressing the language already chosen still converts what was added since
  const [langPresses, setLangPresses] = useState(0);

  const clinicOptions = useMemo(() => ({
    dose: drugOptions?.dose.length ? drugOptions.dose : DOSE_PRESETS,
    meal: drugOptions?.meal.length ? drugOptions.meal : MEAL_PRESETS,
    duration: drugOptions?.duration.length ? drugOptions.duration : DURATION_PRESETS,
  }), [drugOptions]);
  const lineOptions = useMemo(() => ({
    dose: dosingOptions(clinicOptions.dose, lang),
    meal: dosingOptions(clinicOptions.meal, lang),
    duration: dosingOptions(clinicOptions.duration, lang),
  }), [clinicOptions, lang]);
  /** A medicine line with its dose, meal and duration in the given language; never the drug. */
  const lineIn = (l: Line, to: RxLang): Line => {
    const out = { ...l };
    for (const k of DOSING) out[k] = dosingIn(l[k], to, clinicOptions[k].map((o) => (typeof o === "string" ? o : o.value)));
    return out;
  };
  function pickLang(v: RxLang) {
    setPicked(v);
    setLangPresses((n) => n + 1);
    setLines((ls) => ls.map((l) => lineIn(l, v)));
    try { window.localStorage.setItem("rxLang", v); } catch { /* private window */ }
  }

  const [patient, setPatient] = useState<RxPatient | null>(initialPatient ?? null);
  // editing an Rx that has no linked patient ⇒ it's an anonymous/walk-in prescription
  const [anonymous, setAnonymous] = useState<boolean>(!!rx && !initialPatient);

  // A new prescription starts from the patient's recorded medical and drug history, so
  // the doctor confirms or amends it rather than retyping it. The stored strings go in
  // untouched as the pickers' starting values, so an unedited history posts back byte
  // for byte. An existing prescription keeps what it was written with.
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const f: Record<string, string> = {};
    for (const c of CLINICAL) f[c.key] = (rx?.[c.key] as string) ?? "";
    f.followUpReason = splitFollowUp(rx?.followUpReason).reason;
    if (!rx) for (const k of HISTORY_KEYS) if (!f[k].trim()) f[k] = historyOf(initialPatient)[k];
    return f;
  });
  const [followUpAfter, setFollowUpAfter] = useState(() => splitFollowUp(rx?.followUpReason).after);
  // What the editor itself put into each history field. A field still holding exactly
  // that has not been touched by the doctor, so it follows the patient if they change;
  // anything the doctor wrote is left alone.
  const prefilled = useRef<History>(rx ? historyOf(null) : historyOf(initialPatient));
  const formRef = useRef<HTMLFormElement>(null);
  const pickSeq = useRef(0);
  const [lines, setLines] = useState<Line[]>(
    () => (rx?.drugs ?? []).map((d) => ({ drug: d.drug ?? "", dose: d.dose ?? "", meal: d.meal ?? "", duration: d.duration ?? "" }))
  );

  const setField = (k: string, v: string) => setFields((f) => ({ ...f, [k]: v }));
  const addDrug = (d: Drug) => setLines((ls) => [...ls, { drug: composeDrug(d), dose: "", meal: "", duration: "" }]);
  const addBlank = () => setLines((ls) => [...ls, { drug: "", dose: "", meal: "", duration: "" }]);
  const updateLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, j) => j !== i));
  const move = (i: number, dir: -1 | 1) => setLines((ls) => {
    const j = i + dir;
    if (j < 0 || j >= ls.length) return ls;
    const c = [...ls]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });

  // Bumped when a template is loaded: the pickers below keep their own state, seeded
  // once from `fields`, so they have to be remounted to show what the template wrote.
  const [loadCount, setLoadCount] = useState(0);

  /**
   * `fields` plus what the pickers hold now. The pickers keep their own rows and post
   * through hidden inputs, so `fields` only knows what they started with; read the
   * posted values back before remounting them, or whatever was typed into them since
   * would be thrown away.
   */
  function currentFields(): Record<string, string> {
    const form = formRef.current;
    const now = { ...fields };
    if (!form) return now;
    for (const k of PICKED) {
      const el = form.elements.namedItem(k);
      if (el instanceof HTMLInputElement) now[k] = el.value;
    }
    return now;
  }

  /** Bring the untouched history fields in line with the newly selected patient (or none). */
  function followPatientHistory(next: RxPatient | null) {
    if (editing) return;
    const now = currentFields();
    const want = historyOf(next);
    let changed = false;
    for (const k of HISTORY_KEYS) {
      if (now[k].trim() && now[k] !== prefilled.current[k]) continue; // the doctor's own
      if (now[k] !== want[k]) { now[k] = want[k]; changed = true; }
      prefilled.current[k] = want[k];
    }
    if (!changed) return;
    setFields(now);
    setLoadCount((n) => n + 1);
  }

  /** The type-ahead gives id and name; the history is fetched to warn and prefill. */
  async function pickPatient(p: { id: number; name: string }) {
    const seq = ++pickSeq.current;
    setPatient(p);
    try {
      const res = await fetch(`/api/patients/${p.id}/history`);
      if (!res.ok) return;
      const h = (await res.json()) as { medicalHistory: string | null; drugHistory: string | null };
      if (seq !== pickSeq.current) return; // another patient was picked meanwhile
      const full = { ...p, medicalHistory: h.medicalHistory, drugHistory: h.drugHistory };
      setPatient(full);
      followPatientHistory(full);
    } catch { /* offline: the doctor writes the history by hand, as before */ }
  }

  function clearPatient() {
    pickSeq.current++;
    setPatient(null);
    followPatientHistory(null);
  }

  function loadTemplate(name: string) {
    const t = templates.find((x) => x.name === name);
    if (!t) return;
    // from what the pickers hold now, so remounting them keeps the history and anything
    // else already written
    const f = currentFields();
    setLoadCount((n) => n + 1);
    setFields({
      ...f,
      complaints: t.complaints ?? f.complaints,
      findingsOnExamination: t.findingsOnExamination ?? f.findingsOnExamination,
      provisionalDiagnosis: t.provisionalDiagnosis ?? f.provisionalDiagnosis,
      differentialDiagnosis: t.differentialDiagnosis ?? f.differentialDiagnosis,
      investigationAdvised: t.investigationAdvised ?? f.investigationAdvised,
      confirmatoryDiagnosis: t.confirmatoryDiagnosis ?? f.confirmatoryDiagnosis,
      treatmentPlan: t.treatmentPlan ?? f.treatmentPlan,
      procedurePerformed: t.procedurePerformed ?? f.procedurePerformed,
      advise: t.advise ?? f.advise,
    });
    if (t.drugs.length)
      setLines((ls) => [...ls, ...t.drugs.map((d) => lineIn({ drug: d.drug ?? "", dose: d.dose ?? "", meal: d.meal ?? "", duration: d.duration ?? "" }, lang))]);
  }

  const historyAlert = [
    { label: "Medical history", terms: seedTerms(patient?.medicalHistory) },
    { label: "Drug history", terms: seedTerms(patient?.drugHistory) },
  ].filter((h) => h.terms.length > 0);

  // The clinic's own history vocabulary — mined from the records and ranked by use —
  // widened by the consultant's curated list for anything nobody has typed yet.
  const medicalOptions = useMemo(() => mergeVocab(medicalTerms, RX_VOCAB.medicalHistory), [medicalTerms]);

  /** A heading with a vocabulary gets a picker; one without stays prose. */
  function fieldInput(c: RxField) {
    if (c.key === "drugHistory")
      return <DrugHistoryField key={`drugHistory-${loadCount}`} name="drugHistory" defaultValue={fields.drugHistory} />;
    const options = c.key === "medicalHistory" ? medicalOptions : RX_VOCAB[c.key];
    if (!options)
      return (
        <textarea value={fields[c.key]} onChange={(e) => setField(c.key, e.target.value)} rows={2} className={`mt-1 ${inputCls}`} />
      );
    return (
      <TermPickerField
        key={`${c.key}-${loadCount}`}
        name={c.key}
        defaultValue={fields[c.key]}
        options={options}
        placeholder={`Add ${c.label.toLowerCase()}…`}
        ariaLabel={c.label}
        rowLabel={c.label}
        sets={c.key === "advise" ? RX_ADVICE_SETS : undefined}
        setsLang={lang}
        setsLangPresses={langPresses}
      />
    );
  }

  return (
    <form ref={formRef} action={action} className="space-y-6">
      {editing && <input type="hidden" name="id" value={rx!.id} />}
      <input type="hidden" name="isAnonymous" value={anonymous ? "1" : "0"} />
      <input type="hidden" name="patientId" value={patient?.id ?? ""} />
      <input type="hidden" name="drugsJson" value={JSON.stringify(lines)} />
      {CLINICAL.filter((c) => !PICKED.has(c.key)).map((c) => (
        <input key={c.key} type="hidden" name={c.key} value={fields[c.key]} />
      ))}

      {/* header: patient + dentist + date + template */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-300">
              Patient
              <label className="flex items-center gap-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                <input type="checkbox" checked={anonymous} onChange={(e) => { setAnonymous(e.target.checked); if (e.target.checked) clearPatient(); }} />
                Anonymous / walk-in
              </label>
            </label>
            {anonymous ? (
              <div className="grid grid-cols-3 gap-2">
                <input name="randomName" defaultValue={rx?.randomName ?? ""} placeholder="Name" className={inputCls} />
                <input name="randomAge" defaultValue={rx?.randomAge ?? ""} placeholder="Age" className={inputCls} />
                <Combo name="randomSex" options={GENDERS} defaultValue={rx?.randomSex ?? ""}
                  placeholder="Sex" emptyLabel="—" aria-label="Sex" className={inputCls} />
              </div>
            ) : patient ? (
              <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                <span className="font-medium text-slate-800 dark:text-slate-200">{patient.name} <span className="text-slate-400">#{patient.id}</span></span>
                <button type="button" onClick={clearPatient} className="text-xs text-teal-700 hover:underline dark:text-teal-400">change</button>
              </div>
            ) : (
              <PatientPicker onPick={pickPatient} />
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Prescribing doctor</span>
              <Combo
                name="dentistId"
                options={doctors.map((d) => ({ value: String(d.id), label: d.name }))}
                defaultValue={String(rx?.dentistId ?? defaultDentistId ?? "")}
                placeholder="Choose a doctor…" emptyLabel="—"
                className={`mt-1 ${inputCls}`}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Date</span>
              <DateInput name="rxDate" defaultValue={toDateInput(rx?.rxDate) || toDateInput(new Date())} className={`mt-1 ${inputCls}`} />
            </label>
            <div className="col-span-2">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Print language</span>
              <input type="hidden" name="language" value={lang} />
              <div className="mt-1 inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
                {RX_LANGS.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    onClick={() => pickLang(l.value)}
                    aria-pressed={lang === l.value}
                    className={`rounded-md px-3 py-1.5 text-sm transition ${
                      lang === l.value
                        ? "bg-teal-600 font-medium text-white"
                        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Sets the doses and the advice. Headings, clinical notes and medicine names stay as they are.
              </p>
            </div>
          </div>
        </div>

        {templates.length > 0 && (
          <div className="mt-4 flex items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">Load template:</span>
            <div className="w-64">
              <Combo
                options={templates.map((t) => t.name)}
                value="" onChange={(v) => { if (v) loadTemplate(v); }}
                placeholder="Choose…" aria-label="Load template"
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-teal-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
        )}
      </section>

      {/* The patient's recorded history, in red, where it is seen before anything is
          prescribed: a reminder only. What prints is what is in the fields below. */}
      {!anonymous && patient && historyAlert.length > 0 && (
        <section
          aria-label="Patient's medical and drug history"
          className="rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-red-800 shadow-sm dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
        >
          <h2 className="text-sm font-semibold">⚠ {patient.name}&rsquo;s history — check before prescribing</h2>
          <dl className="mt-2 space-y-1.5 text-sm">
            {historyAlert.map((h) => (
              <div key={h.label} className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">{h.label}:</dt>
                <dd>{h.terms.join(" • ")}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* clinical notes — above the medicines: the findings justify what is prescribed */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Clinical notes</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {NOTES.map((c) => (
            <div key={c.key} className={`block ${c.full ? "sm:col-span-2" : ""}`}>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{c.label}</span>
              {fieldInput(c)}
            </div>
          ))}
        </div>
      </section>

      {/* drug lines */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">℞ Medicines</h2>
          <button type="button" onClick={addBlank} className="text-xs text-teal-700 hover:underline dark:text-teal-400">+ blank line</button>
        </div>
        <DrugPicker onPick={addDrug} />

        {lines.length > 0 && (
          <ul className="mt-4 space-y-2">
            {lines.map((l, i) => (
              <li key={i} className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
                <div className="flex items-start gap-2">
                  <span className="mt-2 w-5 shrink-0 text-center text-xs text-slate-400">{i + 1}.</span>
                  <div className="grid flex-1 gap-2 sm:grid-cols-12">
                    <input value={l.drug} onChange={(e) => updateLine(i, { drug: e.target.value })} placeholder="Drug" className={`sm:col-span-5 ${inputCls}`} />
                    <div className="sm:col-span-3">
                      <Combo options={lineOptions.dose} value={l.dose} onChange={(v) => updateLine(i, { dose: v })}
                        allowCustom placeholder={lang === "bn" ? "Dose ১+০+১" : "Dose 1+0+1"} aria-label="Dose" className={inputCls} />
                    </div>
                    <div className="sm:col-span-2">
                      <Combo options={lineOptions.meal} value={l.meal} onChange={(v) => updateLine(i, { meal: v })}
                        allowCustom placeholder="Meal" aria-label="Meal" className={inputCls} />
                    </div>
                    <div className="sm:col-span-2">
                      <Combo options={lineOptions.duration} value={l.duration} onChange={(v) => updateLine(i, { duration: v })}
                        allowCustom placeholder="Duration" aria-label="Duration" className={inputCls} />
                    </div>
                    {DOSING.some((k) => isOtherLang(l[k], lang)) && (
                      <p className="text-xs text-amber-700 sm:col-span-12 dark:text-amber-400">
                        {lang === "bn" ? "Part of this line has no Bangla version" : "Part of this line has no English version"}. It prints as written.
                      </p>
                    )}
                  </div>
                  <div className="mt-1 flex shrink-0 flex-col text-slate-400">
                    <button type="button" onClick={() => move(i, -1)} className="px-1 hover:text-slate-700 dark:hover:text-slate-200" aria-label="Move up">▲</button>
                    <button type="button" onClick={() => move(i, 1)} className="px-1 hover:text-slate-700 dark:hover:text-slate-200" aria-label="Move down">▼</button>
                  </div>
                  <button type="button" onClick={() => removeLine(i)} className="mt-1 shrink-0 px-1 text-rose-500 hover:text-rose-700" aria-label="Remove">✕</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {lines.length === 0 && <p className="mt-3 text-center text-sm text-slate-400 dark:text-slate-500">Search a drug above to add it, or add a blank line.</p>}
      </section>

      {/* advice & follow-up — last, written after the prescription itself */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Advice &amp; follow-up</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="block sm:col-span-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{ADVICE.label}</span>
            {fieldInput(ADVICE)}
          </div>
          <div className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Follow-up date</span>
              <DateInput name="followUpDate" defaultValue={toDateInput(rx?.followUpDate)} className={`mt-1 ${inputCls}`} />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Follow-up after</span>
              <Combo name="followUpAfter" options={FOLLOW_UP_AFTER} value={followUpAfter} onChange={setFollowUpAfter} allowCustom wholeWords
                placeholder="After 7 days, after 15 days…" emptyLabel="—" aria-label="Follow-up after" className={`mt-1 ${inputCls}`} />
            </label>
          </div>
          <div className="block">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{FOLLOW_UP.label}</span>
            {fieldInput(FOLLOW_UP)}
          </div>
        </div>
      </section>

      {state.error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" role="alert">{state.error}</p>}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-teal-600 px-5 py-2.5 font-medium text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60">
          {pending ? "Saving…" : editing ? "Save changes" : "Create prescription"}
        </button>
        <Link href={editing ? `/prescriptions/${rx!.id}` : "/prescriptions"} className="text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">Cancel</Link>
      </div>
    </form>
  );
}
