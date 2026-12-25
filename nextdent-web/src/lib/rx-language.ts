// The two languages a prescription's doses and advice can be written in (rx-dosing.ts,
// RX_ADVICE_SETS), and the printed headings, which are in English in both.

import type { RxFieldKey } from "./rx-fields";

export type RxLang = "en" | "bn";
export const RX_LANGS: { value: RxLang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "bn", label: "বাংলা (Bangla)" },
];
export const DEFAULT_RX_LANG: RxLang = "en";

export const asRxLang = (v: string | null | undefined): RxLang =>
  v === "bn" || v === "en" ? v : DEFAULT_RX_LANG;

/** The clinical fields that print as headings in the notes column, in RX_FIELDS order. */
export type RxNoteKey = Exclude<RxFieldKey, "advise" | "followUpReason">;

type Labels = Record<RxNoteKey, string> & {
  advice: string; followUp: string; name: string; sex: string; age: string; date: string;
};

/**
 * The English headings follow the clinic's own marked-up stationery (Nov 2026): one
 * heading per field the editor has, in the consultant's order of consultation, in
 * place of the old grouped C/C, Known Case of, O/E, Investigations, Diagnosis and
 * Treatment Done. Where the mark-up used ditto marks ("Investigation ″") the wording
 * is the editor's own label for that field.
 */
export const RX_LABELS: Labels = {
  complaints: "Chief Complaint",
  medicalHistory: "Medical History",
  drugHistory: "Drug History",
  perniciousHabit: "Pernicious Habit",
  findingsOnExamination: "Findings on Examination",
  provisionalDiagnosis: "Provisional Diagnosis",
  differentialDiagnosis: "Differential Diagnosis",
  investigationAdvised: "Investigation Advised",
  investigationInterpretation: "Findings on Investigation",
  confirmatoryDiagnosis: "Confirmatory Diagnosis",
  treatmentPlan: "Treatment Plan",
  procedurePerformed: "Procedure Performed",
  advice: "Advice", followUp: "Follow-up",
  name: "Name", sex: "Sex", age: "Age", date: "Date",
};
