// Isomorphic: shared by the profile loader (server) and the dental chart (client).

/**
 * What kind of work a procedure is, for colouring the dental chart. The clinic types
 * its own shorthand ("RCD with calcium", "LCF standerd", "T.F"), so this reads the
 * words that actually appear in the 8,505 imported lines rather than a textbook list.
 * Order matters: the first category whose words match wins.
 */
export const TOOTH_CATEGORIES = [
  { key: "extraction", label: "Extraction", swatch: "bg-rose-500", ring: "border-rose-500", text: "text-rose-700 dark:text-rose-300",
    words: [/\bext(?:raction|racted)?\b/, /extraction/, /exodontia/, /\bremoved? tooth/] },
  { key: "implant", label: "Implant", swatch: "bg-slate-600", ring: "border-slate-600", text: "text-slate-700 dark:text-slate-300",
    words: [/implant/] },
  { key: "crown", label: "Crown / bridge / denture", swatch: "bg-amber-500", ring: "border-amber-500", text: "text-amber-700 dark:text-amber-300",
    words: [/crown(?! lengthening)/, /bridge/, /\bpfm\b/, /zirconia/, /post core/, /^post$/, /\bveneer/, /\bcap\b/, /denture/, /\brpd\b/] },
  // checked before fillings: "RCS + GIC" is a root canal that ends in a filling.
  // "Pre endo build up" and "post endo LCF" carry none of these words, so they stay fillings.
  { key: "endo", label: "Root canal", swatch: "bg-violet-500", ring: "border-violet-500", text: "text-violet-700 dark:text-violet-300",
    words: [/\brc[dsot]\b/, /\brct\b/, /re-?rct/, /pulp/, /mechanical preparation/, /apex/, /metapex/] },
  { key: "filling", label: "Filling / restoration", swatch: "bg-sky-500", ring: "border-sky-500", text: "text-sky-700 dark:text-sky-300",
    words: [/\blcf\b/, /\bgic?\b/, /filling/, /ultrablend/, /restoration/, /carr?ies/, /build ?up/, /\bt\.? ?f\b/, /\bpost endo\b/, /composite/, /amalgam/] },
  { key: "gum", label: "Gum / surgery", swatch: "bg-emerald-500", ring: "border-emerald-500", text: "text-emerald-700 dark:text-emerald-300",
    words: [/scaling/, /polish/, /periodont/, /curr?ett?age/, /cyst/, /apicectomy/, /abscess/, /operculectomy/, /stit?ch|stiches/, /surg/, /pus drain/, /abgel/, /lengthening/, /gingiv/] },
  { key: "other", label: "Visit / X-ray / other", swatch: "bg-slate-400", ring: "border-slate-400", text: "text-slate-600 dark:text-slate-400",
    words: [] },
] as const;

export type ToothCategory = (typeof TOOTH_CATEGORIES)[number]["key"];

export function toothCategory(name: string | null | undefined): ToothCategory {
  const n = (name ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!n) return "other";
  for (const c of TOOTH_CATEGORIES) if (c.words.some((w) => w.test(n))) return c.key;
  return "other";
}

/** The colour a tooth takes when it carries several kinds of work: the most lasting one. */
const PRIORITY: ToothCategory[] = ["extraction", "implant", "crown", "endo", "filling", "gum", "other"];
export function dominantCategory(cats: ToothCategory[]): ToothCategory | null {
  for (const p of PRIORITY) if (cats.includes(p)) return p;
  return null;
}

export const categoryMeta = (k: ToothCategory) => TOOTH_CATEGORIES.find((c) => c.key === k)!;

/** One procedure, as the chart shows it against a tooth. */
export type ToothEntry = {
  lineId: number;
  caseId: number;
  caseName: string | null;
  /** canonical case status — "Planned" work is drawn outlined, not filled */
  caseStatus: string | null;
  date: string | null;
  name: string;
  description: string | null;
  amount: number;
  /** money is recorded against it — such a line can be edited but not removed */
  paid: boolean;
  category: ToothCategory;
};

/** "36" and "36, 37" → the description the clinic already writes beside a procedure. */
export function toothPhrase(teeth: string[]): string {
  const t = [...teeth].sort();
  return t.length === 1 ? `On tooth ${t[0]}` : `On teeth ${t.join(", ")}`;
}
