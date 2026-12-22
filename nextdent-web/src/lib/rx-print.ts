/** The part of a pre-printed sheet's header that holds the doctor's details. */
const RX_HEADER_MM = 36;

/**
 * The @page margin for a prescription. `topMm` is where the name strip starts on the
 * pre-printed paper; the sheet begins RX_HEADER_MM above it so that the doctor's block
 * can print beside the logo (see "Pre-printed letterhead" in globals.css, which counts
 * its positions from there).
 */
export const rxSheetTopMm = (topMm: number) => Math.max(0, topMm - RX_HEADER_MM);

export const rxPageMargin = (bodyOnly: boolean, topMm: number, bottomMm: number) =>
  bodyOnly ? `${rxSheetTopMm(topMm)}mm 0 ${bottomMm}mm 0` : "0";
