"use client";

import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { dayFirst, parseDayFirst } from "@/lib/format";

/*
 * A date box that always reads dd/mm/yyyy. A native date input takes its order from the
 * browser's language, so the same date showed as 12/29/2026 on one computer and
 * 29/12/2026 on another. Here the date is typed as text, the calendar is still the
 * browser's own, and what is posted under `name` is still "yyyy-MM-dd".
 */

const MESSAGE = "Enter the date as day/month/year, for example 29/12/2026.";
// margins and widths belong to the box as a whole, the rest of the look to the text input
const OUTER = /^(?:[a-z]+:)?(?:m[trblxy]?|w|min-w|max-w)-/;

export type DateInputHandle = { open: () => void };

export type DateInputProps = {
  name?: string;
  /** yyyy-MM-dd; with `value` the parent holds the date, with `defaultValue` this box does */
  value?: string;
  defaultValue?: string;
  /** yyyy-MM-dd, or "" while the box is empty or the date is unfinished */
  onChange?: (iso: string) => void;
  onBlur?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  required?: boolean;
  /** id of the form it posts with, when it sits outside that form */
  form?: string;
  className?: string;
  "aria-label"?: string;
  ref?: Ref<DateInputHandle>;
};

export default function DateInput({
  name, value, defaultValue = "", onChange, onBlur, onKeyDown, required, form, className = "", "aria-label": label, ref,
}: DateInputProps) {
  const incoming = value ?? defaultValue;
  const [text, setText] = useState(() => dayFirst(incoming));
  // the date last taken from, or handed to, the parent: only a different one coming in
  // may replace what is being typed
  const [known, setKnown] = useState(incoming);
  if (incoming !== known) {
    setKnown(incoming);
    setText(dayFirst(incoming));
  }
  const iso = parseDayFirst(text) ?? "";
  const unfinished = text.trim() !== "" && !iso;

  const box = useRef<HTMLInputElement>(null);
  const calendar = useRef<HTMLInputElement>(null);

  useEffect(() => { box.current?.setCustomValidity(unfinished ? MESSAGE : ""); }, [unfinished]);

  // React resets a form after its action has run; go back to the default, as a native input would
  useEffect(() => {
    const f = box.current?.form;
    if (!f || value !== undefined) return;
    const reset = () => setText(dayFirst(defaultValue));
    f.addEventListener("reset", reset);
    return () => f.removeEventListener("reset", reset);
  }, [defaultValue, value]);

  const change = (t: string) => {
    setText(t);
    const next = parseDayFirst(t) ?? "";
    if (next === iso) return;
    if (value !== undefined) setKnown(next);
    onChange?.(next);
  };

  const type = (el: HTMLInputElement) => {
    let t = el.value.replace(/[\u09E6-\u09EF]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
    // the slashes come by themselves, but only while typing forwards at the end
    if (t.length > text.length && el.selectionStart === el.value.length)
      t = t.replace(/\/{2,}/g, "/").replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{1,2}\/\d{2})(\d)/, "$1/$2")
        .replace(/^(\d{2}|\d{1,2}\/\d{2})$/, "$1/");
    change(t);
  };

  const open = () => {
    try { calendar.current?.showPicker(); } catch { /* the browser has no way to open it from here; typing still works */ }
  };
  useImperativeHandle(ref, () => ({ open: () => { box.current?.focus(); open(); } }));

  const classes = className.split(/\s+/).filter(Boolean);
  return (
    <span className={`relative block ${classes.filter((c) => OUTER.test(c)).join(" ")}`}>
      <input
        ref={box} type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/yyyy" size={10}
        required={required} form={form} aria-label={label} aria-invalid={unfinished || undefined}
        value={text}
        onChange={(e) => type(e.currentTarget)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => { if (iso) setText(dayFirst(iso)); onBlur?.(); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && e.altKey) { e.preventDefault(); open(); }
          onKeyDown?.(e);
        }}
        className={`${classes.filter((c) => !OUTER.test(c)).join(" ")} w-full pr-7`}
      />
      {name && <input type="hidden" name={name} value={iso} form={form} />}
      <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"
        className="pointer-events-none absolute inset-y-0 right-2 my-auto h-4 w-4 text-slate-500 dark:text-slate-400">
        <path d="M3.5 5.5h13v11h-13zM3.5 9h13M7 3.5v3M13 3.5v3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {/* The browser's own date input, unseen, lies over the icon, so that a tap opens
          the calendar even where showPicker does not exist (older iPads). */}
      <input ref={calendar} type="date" aria-hidden tabIndex={-1} title="Open the calendar" value={iso}
        onChange={(e) => change(dayFirst(e.target.value))} onClick={open}
        className="date-calendar absolute inset-y-0 right-0 w-8 cursor-pointer opacity-0" />
    </span>
  );
}
