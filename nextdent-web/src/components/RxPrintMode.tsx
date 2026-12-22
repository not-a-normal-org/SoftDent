"use client";

import { useEffect, useRef } from "react";
import { rxPageMargin, rxSheetTopMm } from "@/lib/rx-print";

const KEY = "nd.rx.bodyOnly";
const STYLE_ID = "rx-page-margins";

// Browsers print the date, title and web address in the page margins. Declaring the
// margin boxes ourselves, empty, makes Chrome and Edge leave theirs out.
const NO_BROWSER_HEADER = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"]
  .map((box) => `@${box} { content: ""; }`)
  .join(" ");

/**
 * The reserved space must be an @page margin, not padding on the article: padding is
 * applied once to the element box, so a prescription running onto a second sheet would
 * print over the letterhead on page 2. @page applies to every page.
 *
 * Injected as literal millimetres rather than var(), because Chrome does not reliably
 * resolve custom properties inside @page descriptors.
 *
 * The sides are always zero, and Full prints get no margin at all: the sheet is a
 * copy of the clinic's stationery, laid out from the paper's edge (.rx-paper in
 * globals.css), so a browser margin would shift it off the pre-printed rules or clip
 * it. Set here rather than globally so other printable pages (invoices) keep the
 * default margins.
 */
function applyPrintMode(on: boolean, topMm: number, bottomMm: number) {
  document.documentElement.classList.toggle("rx-body-only", on);
  // where the on-screen preview puts the sheet on the drawn paper
  document.documentElement.style.setProperty("--rx-sheet-top", `${rxSheetTopMm(topMm)}mm`);
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  // Pre-printed paper is laid out from the sheet's top left corner, so it names no page
  // size: with the printer set to Letter, as Windows often is, a browser shrinks an A4
  // page to fit and every value misses its label. Unsized, it prints at 100% either way.
  // The plain sheet does fill A4, so shrinking is right for that one.
  const size = on ? "" : "size: A4; ";
  style.textContent = `@page { ${size}margin: ${rxPageMargin(on, topMm, bottomMm)}; ${NO_BROWSER_HEADER} }`;
}

/**
 * Chooses between the two prescription print formats the clinic has always had:
 *
 *   Body / Short — prints the prescription only, for paper that already carries the
 *                  clinic letterhead. Blank space is reserved top and bottom so the
 *                  content clears what is pre-printed (tunable in Settings → Clinic).
 *   Full         — prints the letterhead too, for plain paper.
 *
 * The choice sticks per browser; the clinic-wide default (ClinicSetting.defaultRxType)
 * is only used until the operator picks for themselves.
 *
 * Deliberately uncontrolled: the stored preference can only be read after mount, and
 * mirroring it into React state would mean setting state from an effect. Writing to
 * the input ref and to <html> keeps that out of the render path and avoids a
 * server/client hydration mismatch on the checkbox.
 */
/**
 * Safari on iPad (and iPhone) prints every web page with its own header and footer —
 * the address and the date — and ignores the sheet's A4 @page rule, so the prescription
 * spills onto a second page. There it prints the server-made PDF instead (see
 * app/prescriptions/[id]/pdf). iPadOS reports itself as a Mac, so touch support is
 * what gives it away.
 */
function isAppleMobile(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export default function RxPrintMode({
  rxId,
  forceMode,
  defaultBodyOnly,
  topMm,
  bottomMm,
}: {
  rxId: number;
  /** set by the PDF renderer, which has no stored preference: wins over everything */
  forceMode?: "body" | "full";
  defaultBodyOnly: boolean;
  topMm: number;
  bottomMm: number;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let on: boolean;
    if (forceMode) {
      on = forceMode === "body";
    } else {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem(KEY);
      } catch {
        // private window or blocked storage — fall back to the clinic default
      }
      on = stored === null ? defaultBodyOnly : stored === "1";
    }
    if (ref.current) ref.current.checked = on;
    applyPrintMode(on, topMm, bottomMm);

    return () => {
      document.documentElement.classList.remove("rx-body-only");
      document.documentElement.style.removeProperty("--rx-sheet-top");
      document.getElementById(STYLE_ID)?.remove();
    };
  }, [forceMode, defaultBodyOnly, topMm, bottomMm]);

  // the PDF in the format currently ticked
  const pdfUrl = () => `/prescriptions/${rxId}/pdf?mode=${ref.current?.checked ? "body" : "full"}`;

  function print() {
    if (isAppleMobile()) {
      // same tab: a new tab opened after a tap is often blocked, and the iPad's own
      // Share → Print on the PDF is one tap from there
      window.location.href = pdfUrl();
      return;
    }
    window.print();
  }

  function onToggle(on: boolean) {
    applyPrintMode(on, topMm, bottomMm);
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {
      // not being able to remember the choice must not stop them printing
    }
  }

  return (
    <div className="flex items-center gap-3">
      <label
        className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300"
        title="Leave the header and footer off, for paper that already has the letterhead printed on it"
      >
        <input
          ref={ref}
          type="checkbox"
          defaultChecked={defaultBodyOnly}
          onChange={(e) => onToggle(e.target.checked)}
          className="h-4 w-4 accent-teal-600"
        />
        Pre-printed letterhead
      </label>
      <button
        type="button"
        onClick={print}
        className="rounded-lg bg-teal-600 px-4 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-teal-700"
      >
        🖨 Print / PDF
      </button>
    </div>
  );
}
