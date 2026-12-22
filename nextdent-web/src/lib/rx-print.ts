/** The part of a pre-printed sheet's header that holds the doctor's details. */
const RX_HEADER_MM = 32;

/**
 * The @page margin for a prescription. `topMm` is where the name strip starts on the
 * pre-printed paper; the sheet begins RX_HEADER_MM above it so that the doctor's block
 * can print beside the logo (see "Pre-printed letterhead" in globals.css, which counts
 * its positions from there).
 */
export const rxSheetTopMm = (topMm: number) => Math.max(0, topMm - RX_HEADER_MM);

export const rxPageMargin = (bodyOnly: boolean, topMm: number, bottomMm: number) =>
  bodyOnly ? `${rxSheetTopMm(topMm)}mm 0 ${bottomMm}mm 0` : "0";

export const RX_CORNER_MAX_LINES = 6;

/** What the top right corner says for a doctor who has not written their own text. */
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

/** Typed text, tidied to what will print: no blank lines, no stray spaces. */
export const rxCornerLines = (text: string | null | undefined): string[] =>
  (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Why this text would not fit the space beside the printed logo, or null when it does. */
export const rxCornerProblem = (lines: string[]): string | null => {
  if (lines.length > RX_CORNER_MAX_LINES) return `Only ${RX_CORNER_MAX_LINES} lines fit in the top right corner of the prescription. Join or remove some.`;
  const long = lines.find((l, i) => l.length > (i === 0 ? 45 : 60));
  return long ? `This line is too long for the top right corner of the prescription: “${long.slice(0, 40)}…”. Split it in two.` : null;
};
