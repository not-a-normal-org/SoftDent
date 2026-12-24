import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getPrescription, getRxLetterhead } from "@/lib/prescriptions";
import { getClinicConfig } from "@/lib/settings";
import { formatRxText } from "@/lib/rx-safety";
import { softDeleteRx } from "@/lib/actions/prescriptions";
import { fmtDate, age } from "@/lib/format";
import RxPrintMode from "@/components/RxPrintMode";
import { RX_LABELS, asRxLang, type RxNoteKey } from "@/lib/rx-language";
import { RX_FIELDS } from "@/lib/rx-fields";
import { parseTerms } from "@/lib/history-terms";
import { RX_BULLET, rxAdviceLines, rxCornerFromDetails, rxCornerLines, rxCornerStyle, rxNameSize, rxPageMargin } from "@/lib/rx-print";

export default async function PrescriptionViewPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  await requireUser();
  const { id } = await params;
  // ?mode=body|full fixes the print format — the PDF renderer passes it, since it has
  // no stored preference of its own (see RxPrintMode)
  const { mode } = await searchParams;
  const forceMode = mode === "body" || mode === "full" ? mode : undefined;
  const rid = Number.parseInt(id, 10);
  if (Number.isNaN(rid)) notFound();

  const [rx, letterhead, clinic] = await Promise.all([
    getPrescription(rid),
    getRxLetterhead(),
    getClinicConfig(),
  ]);
  if (!rx) notFound();

  // The clinic's long-standing default — "Body" means print onto pre-printed paper.
  const defaultBodyOnly = (clinic.settings?.defaultRxType ?? "Body") === "Body";

  const p = rx.patient;
  const dentist = rx.dentist;
  const name = p?.fullName ?? rx.randomName ?? "Anonymous";
  const years = p ? age(p.dob) : null;
  const patientAge = years != null ? `${years} yrs` : (p ? null : rx.randomAge);
  const sex = p ? p.gender : rx.randomSex;
  // legacy Access import stored the registration number as a float ("5790.0")
  const regNo = dentist?.regNo?.replace(/\.0+$/, "");
  // written by the doctor in Team, or made from their details
  const cornerLines = rxCornerLines(dentist?.rxHeader ?? (dentist && rxCornerFromDetails({
    ...dentist, name: dentist.person?.fullName, regLabel: letterhead?.heading7,
  })));

  // One heading per clinical field, in the consultant's own order of consultation —
  // the clinic's marked-up stationery (Nov 2026), which is exactly the editor's field
  // list, so the paper and the form can no longer drift apart. Advice and follow-up
  // are not here: they print in their own column beside the medicines.
  //
  // A heading is printed only when something is written under it. An empty
  // "Investigation Advised" on a patient's copy reads as work skipped rather than
  // work not needed.
  //
  // Medical and drug history are the two a dentist must not miss (a bleeding disorder,
  // warfarin, a penicillin allergy). A prescription written without them falls back to
  // the patient's own record, so the history is on every copy, not only on the ones
  // where the doctor filled it in. They print in black like the rest; the red is for
  // the screen.
  const L = RX_LABELS[asRxLang(rx.language)];
  const notes = RX_FIELDS
    .filter((f): f is typeof f & { key: RxNoteKey } => f.key !== "advise" && f.key !== "followUpReason")
    .map((f) => {
      const history = f.key === "medicalHistory" || f.key === "drugHistory";
      const own = rx[f.key]?.trim() ?? "";
      const fallback = history && p ? (p[f.key as "medicalHistory" | "drugHistory"]?.trim() ?? "") : "";
      return { key: f.key, label: L[f.key], text: own || fallback };
    })
    .filter((n) => n.text);


  // Advice picked from the clinic's list posts as "• line • line"; the post-extraction
  // instructions are seven full sentences, so each gets its own printed line. Advice
  // typed as prose has no bullets and is left exactly as it was written.
  const picked = Boolean(rx.advise?.includes("\u2022"));
  const advise = picked ? parseTerms(rx.advise).join("\n") : rx.advise;
  const hasSide = Boolean(advise || rx.followUpDate || rx.followUpReason);

  // A quantity must never be split from its unit across a line ("০৫" / "দিন"), and a
  // dash stays with the word before it, so a wrapped dosing line can only break
  // between whole instructions. Non-breaking spaces do it without stopping a long
  // sentence — the suppository directions, the post-extraction advice — from wrapping.
  // A range ("7-10 days") stays whole too: a word joiner stops the break after its hyphen.
  const keepUnits = (t: string) =>
    t.replace(/([0-9\u09E6-\u09EF])[ \t]+(?=\S)/g, "$1\u00A0").replace(/([0-9\u09E6-\u09EF][-\u2013])(?=[0-9\u09E6-\u09EF])/g, "$1\u2060");

  // The PDF renderer asks for a format in the URL. Apply it in the server HTML itself
  // rather than waiting for RxPrintMode's effect, so the PDF can never be taken before
  // the page has hydrated (which printed the letterhead on "body" PDFs).
  const topMm = clinic.settings?.rxBodyTopMm ?? 56;
  const bottomMm = clinic.settings?.rxBodyBottomMm ?? 23;
  const forcedPageCss = forceMode
    ? `@page { size: A4; margin: ${rxPageMargin(forceMode === "body", topMm, bottomMm)}; }`
    : null;

  return (
    <div className={forceMode === "body" ? "rx-body-only space-y-4" : "space-y-4"}>
      {forcedPageCss && <style>{forcedPageCss}</style>}
      {/* action bar (hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href="/prescriptions" className="text-sm text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400">← All prescriptions</Link>
        <div className="flex items-center gap-2">
          {p && <Link href={`/patients/${p.id}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Patient</Link>}
          <Link href={`/prescriptions/${rx.id}/edit`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">✎ Edit</Link>
          <form action={softDeleteRx.bind(null, rx.id)}>
            <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-500/10">Delete</button>
          </form>
          <RxPrintMode
            rxId={rx.id}
            forceMode={forceMode}
            defaultBodyOnly={defaultBodyOnly}
            topMm={topMm}
            bottomMm={bottomMm}
          />
        </div>
      </div>

      {/* The printable sheet — a copy of the clinic's Rx stationery. Always paper-white,
          also in dark mode; sizes are in pt (see .rx-paper in globals.css). */}
      <div className="overflow-x-auto print:overflow-visible">
        <p className="rx-paper-hint no-print">Preview on your pre-printed paper. The faded parts are already on it and will not be printed. In the print window choose A4 paper and 100% scale.</p>
        <div className="rx-sheet">
        <article className="print-area rx-paper mx-auto shadow-sm ring-1 ring-slate-200 dark:ring-slate-700">
          <header className="rx-letterhead-header rx-head">
            <div className="rx-clinic">
              <div className="rx-clinic-name">{letterhead?.heading1 ?? "NextDent"}</div>
              {letterhead?.heading2 && <div className="rx-clinic-addr">{letterhead.heading2}</div>}
            </div>

            <Image src="/rx-logo.png" alt="NextDent" width={925} height={696} unoptimized loading="eager" className="rx-logo" />

            <div className="rx-doctor">
              {dentist?.person?.fullName && <div className="rx-doctor-name">{dentist.person.fullName}</div>}
              {dentist?.degree && <div className="rx-doctor-degree">{dentist.degree}</div>}
              {dentist?.designation1 && <div>{dentist.designation1}</div>}
              {dentist?.designation2 && <div>{dentist.designation2}</div>}
              {dentist?.clinicName && <div>{dentist.clinicName}</div>}
              {regNo && <div>{letterhead?.heading7 ?? "BMDC Reg. No:"} {regNo}</div>}
              {letterhead?.heading8 && <div>{letterhead.heading8}</div>}
              {letterhead?.heading9 && <div>{letterhead.heading9}</div>}
            </div>
          </header>

          {/* Pre-printed paper only, where the letterhead above is not printed; the paper
              names no doctor. A header group of its own, so that it repeats on every sheet. */}
          <div className="rx-corner">
            <div className="rx-corner-box">
              {cornerLines.map((line, i) => <div key={i} style={rxCornerStyle(cornerLines, i)}>{line.text}</div>)}
            </div>
          </div>

          <div className="rx-main">
          {/* Column positions are in globals.css, once for our own sheet and once for the
              pre-printed one. Absolutely positioned, so leaving one out moves nothing else. */}
          <div className="rx-patient">
            <div className="rx-patient-row">
              <div className="rx-p-name" style={{ "--rx-name-size": `${rxNameSize(name)}pt` } as CSSProperties}><b>{L.name}:</b>{name}</div>
              {sex && <div className="rx-p-sex"><b>{L.sex}:</b>{sex}</div>}
              {patientAge && <div className="rx-p-age"><b>{L.age}:</b>{patientAge}</div>}
              <div className="rx-p-date"><b>{L.date}:</b>{fmtDate(rx.rxDate)}</div>
            </div>
          </div>

          <div className="rx-body">
            <div className="rx-notes">
              {notes.map((n) => (
                <section key={n.key} className="rx-note">
                  <div className="rx-note-label">{n.label}</div>
                  <div className="rx-note-text">{n.text}</div>
                </section>
              ))}
            </div>

            {/* Medicines, then advice and follow-up beneath them, divided by a hairline —
                two columns, as the clinic asked, not three. The divider exists only when
                there is advice or a follow-up to put under it. */}
            <div className="rx-meds">
              <div>
                <Image src="/rx-mark.png" alt="Rx." width={372} height={190} unoptimized loading="eager" className="rx-mark" />
                {rx.drugs.length > 0 && (
                  <ol>
                    {rx.drugs.map((d, i) => (
                      <li key={d.id} className="rx-drug">
                        {/* ISMP: keep clear space between the number and the drug name, or
                            the number is read as part of the dose. */}
                        <span className="rx-drug-num tabular-nums">{i + 1}.</span>
                        <div className="min-w-0">
                          <div className="rx-drug-name">{keepUnits(formatRxText(d.drug))}</div>
                          {/* dosing is written in Bangla — needs the Bengali face */}
                          <div className="rx-dosing bn">
                            {keepUnits([d.dose, d.meal, d.duration].filter(Boolean).join("\u00A0— "))}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Advice reads as guidance to the patient, so it gets the stationery's own
                  heading style rather than colour — prescriptions get photocopied. */}
              {hasSide && (
                <aside className="rx-side">
                  {advise && (
                    <div className="rx-extra">
                      <div className="rx-note-label">{L.advice}</div>
                      <div className="rx-note-text bn">
                        {rxAdviceLines(advise, picked).map((l, i) => (
                          <div key={i} className="rx-advice-line">
                            {l.mark === RX_BULLET ? <span className="rx-advice-bullet" /> : l.mark && <span className="rx-advice-mark">{l.mark}</span>}
                            {/* a blank line keeps its height */}
                            <div>{keepUnits(l.text) || "\u00A0"}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {(rx.followUpDate || rx.followUpReason) && (
                    <div className="rx-extra">
                      <div className="rx-note-label">{L.followUp}</div>
                      <div className="rx-note-text">
                        {keepUnits([rx.followUpDate && fmtDate(rx.followUpDate), rx.followUpReason].filter(Boolean).join("\n"))}
                      </div>
                    </div>
                  )}
                </aside>
              )}
            </div>
          </div>

          </div>

          <footer className="rx-letterhead-footer rx-foot">{letterhead?.footer}</footer>
        </article>
        </div>
      </div>
    </div>
  );
}
