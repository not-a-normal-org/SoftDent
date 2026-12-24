/** The part of a pre-printed sheet's header that holds the doctor's details. */
const RX_HEADER_MM = 44;

/**
 * The @page margin for a prescription. `topMm` is where the name strip starts on the
 * pre-printed paper; the sheet begins RX_HEADER_MM above it so that the doctor's block
 * can print beside the logo (see "Pre-printed letterhead" in globals.css, which counts
 * its positions from there).
 */
export const rxSheetTopMm = (topMm: number) => Math.max(0, topMm - RX_HEADER_MM);

export const rxPageMargin = (bodyOnly: boolean, topMm: number, bottomMm: number) =>
  bodyOnly ? `${rxSheetTopMm(topMm)}mm 0 ${bottomMm}mm 0` : "0";

/** Roughly how wide text is in Times, in ems: the server cannot measure it. Errs wide. */
const textEms = (text: string): number => {
  let ems = 0;
  for (const ch of text) ems += /[ .,'\-ijltfrI]/.test(ch) ? 0.34 : /[mwMW]/.test(ch) ? 0.9 : /[A-Z]/.test(ch) ? 0.72 : /[a-z0-9]/.test(ch) ? 0.5 : 0.7;
  return ems;
};
/** The largest size, in pt, up to `max` at which the text stays within `widthMm`. */
const fitPt = (text: string, widthMm: number, max: number) =>
  Math.min(max, Math.floor((widthMm * 72 / 25.4 / textEms(text)) * 10) / 10);

/**
 * Size, in pt, that keeps a patient's name on one line of the pre-printed strip (72mm,
 * .rx-p-name in globals.css). Never under 8pt: past that the name wraps, but is never cut.
 */
export const rxNameSize = (name: string): number => Math.max(8, fitPt(name, 72, 11));

export const RX_BULLET = "◾";

/**
 * Splits advice into lines, each with the bullet or number it was typed with set apart, so
 * that a line too long for the column wraps under its own text and not under the bullet.
 * A number followed straight by another ("1.5 ml") is part of the sentence, not a marker.
 * Every bullet comes back as RX_BULLET, whichever one was typed. `bulleted` gives one to each
 * line that has neither, for advice from the picker, which stores no bullet of its own.
 */
export const rxAdviceLines = (advice: string, bulleted = false): { mark: string; text: string }[] =>
  advice.replace(/\s+$/, "").split(/\r?\n/).map((line) => {
    const m = /^\s*([◾◼■▪•●]\uFE0F?|[0-9০-৯]{1,2}[.)](?![0-9০-৯]))\s*(\S.*)$/.exec(line);
    if (!m) return { mark: bulleted && line.trim() ? RX_BULLET : "", text: line };
    return { mark: /[0-9০-৯]/.test(m[1]) ? m[1] : RX_BULLET, text: m[2] };
  });

// ── the doctor's corner ─────────────────────────────────────────────────────────
// Stored as plain text, one line each; a bold line is wrapped in **two stars**.

export type RxCornerLine = { text: string; bold: boolean };
export const RX_CORNER_MAX_LINES = 9;

/** Stored text → what will print: no blank lines, no stray spaces. */
export const rxCornerLines = (stored: string | null | undefined): RxCornerLine[] =>
  (stored ?? "").split(/\r?\n/).map((l) => {
    const m = /^\s*\*\*(.*)\*\*\s*$/.exec(l);
    return { text: (m ? m[1] : l).trim(), bold: !!m };
  }).filter((l) => l.text);

export const rxCornerText = (lines: RxCornerLine[]): string =>
  lines.filter((l) => l.text.trim()).map((l) => (l.bold ? `**${l.text.trim()}**` : l.text.trim())).join("\n");

/** What the corner says for a doctor who has not written their own text. */
export const rxCornerFromDetails = (d: {
  name?: string | null; degree?: string | null; designation1?: string | null; designation2?: string | null; regNo?: string | null;
  /** the clinic's wording for the registration number, from its letterhead settings */
  regLabel?: string | null;
}): string => {
  // legacy Access import stored the registration number as a float ("5790.0")
  const reg = d.regNo?.trim().replace(/\.0+$/, "");
  return [d.name, d.degree, d.designation1, d.designation2, reg && `${d.regLabel?.trim() || "BMDC Reg. No:"} ${reg}`]
    .map((l) => l?.trim()).filter(Boolean).join("\n");
};

/**
 * How one line of the corner prints. The first is the doctor's name, large and bold. The
 * space between the paper's top band and its name strip is fixed (41.5mm), so the text is
 * smaller at eight and nine lines; and a line too wide to clear the logo shrinks to fit.
 */
export const rxCornerStyle = (lines: RxCornerLine[], index: number) => {
  const n = lines.length;
  const [name, rest] = n <= 7 ? [[17, 20], [12.5, 15]] : n === 8 ? [[16, 19], [12, 14]] : [[16, 18.4], [11, 12.4]];
  const [size, leading] = index === 0 ? name : rest;
  const bold = index === 0 || lines[index].bold;
  // bold letters run about 6% wider
  return { fontSize: `${fitPt(lines[index].text, bold ? 116 : 124, size)}pt`, lineHeight: `${leading}pt`, fontWeight: bold ? 700 : 400 };
};

/** Why this text would not fit the space beside the printed logo, or null when it does. */
export const rxCornerProblem = (lines: RxCornerLine[]): string | null => {
  if (lines.length > RX_CORNER_MAX_LINES) return `Only ${RX_CORNER_MAX_LINES} lines fit in the top right corner of the prescription. Join or remove some.`;
  const long = lines.find((l) => l.text.length > 80);
  return long ? `This line is too long for the top right corner of the prescription: “${long.text.slice(0, 40)}…”. Split it in two.` : null;
};
