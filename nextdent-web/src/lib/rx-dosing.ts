// The dose, meal and duration of a medicine line in either language, for the English /
// Bangla button on a prescription.
//
// A fixed phrase book, not a translator: every rule matches a whole phrase the clinic
// writes (the wordings in its lists and on its prescriptions, Dec 2026) and only the
// numbers in it vary. Anything else is left exactly as it was written. A half-understood
// dose must never be reworded, so "চামুচ দিনে ২ বার" (how many spoons?) stays as it is.

import type { RxLang } from "./rx-language";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toBn = (s: string) => s.replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
/** "০৭" → "7"; "4/5" and "2.5" stay. */
const num = (s: string) => s.replace(/^0+(?=\d)/, "");
/** The clinic writes days in two digits: "০৭ দিন". */
const days = (n: string) => toBn(num(n).padStart(2, "0"));

/** One spelling to match against: ASCII digits, single spaces, the common misspellings. */
const tidy = (s: string) =>
  toAscii(s.normalize("NFC"))
    .replace(/\s+/g, " ")
    .replace(/চামুচ/g, "চামচ")
    .replace(/ব্যাথা/g, "ব্যথা")
    // য় and ড় are one letter or two, depending on the keyboard; NFC settles on two
    .replace(/দের (?=চামচ)/g, "দেড় ".normalize("NFC"))
    .replace(/ঘণ্টা/g, "ঘন্টা")
    .trim()
    .replace(/\s*[।.]$/, "");

type Rule = [RegExp, (...m: string[]) => string];
const rule = (pattern: string, to: (...m: string[]) => string): Rule =>
  [new RegExp(`^(?:${pattern})$`.normalize("NFC"), "i"), to];

const N = String.raw`(\d+(?:[./]\d+)?)`;
const INT = String.raw`(\d+)`;
const SCHEDULE = String.raw`(\d+(?: ?\+ ?\d+){2,3})`;
const TIMES_BN = `দিনে ${N} বার`;
const TIMES_EN = `(once|${N} times?) (?:daily|a day)`;

const timesEn = (n: string) => (num(n) === "1" ? "once daily" : `${num(n)} times daily`);
// TIMES_EN captures twice: "once", or the phrase and its number
const timesBn = (all: string, n?: string) => `দিনে ${all.toLowerCase() === "once" ? "১" : toBn(num(n!))} বার`;
const spoonsEn = (n: string) =>
  n === "হাফ" ? "Half a spoonful" : /^\d/.test(n) ? `${num(n)} spoonful${num(n) === "1" ? "" : "s"}` : "One and a half spoonfuls";
const spoonsBn = (n: string) =>
  `${/^half/i.test(n) ? "হাফ" : /^one/i.test(n) ? "দেড়" : toBn(num(n))} চামচ`;
const unitEn = (n: string, unit: string) => `${num(n)} ${unit}${num(n) === "1" ? "" : "s"}`;

const TO_EN: Rule[] = [
  // dose
  rule(SCHEDULE, (s) => s.replace(/ /g, "")),
  rule(TIMES_BN, (n) => { const t = timesEn(n); return t[0].toUpperCase() + t.slice(1); }),
  rule(`${N} বার`, (n) => `${num(n)} times`),
  rule(`(\\d+|হাফ|দেড়) চামচ ${TIMES_BN}`, (q, n) => `${spoonsEn(q)} ${timesEn(n)}`),
  rule(`${INT} অ্যাম্পল (শিরায়|মাংশে|মাংসে) ${TIMES_BN}`, (q, where, n) =>
    `${unitEn(q, "ampoule")} into the ${where.startsWith("শ") ? "vein (IV)" : "muscle (IM)"} ${timesEn(n)}`),
  rule(`1 গ্লাস (কুসুম গরম )?পানিতে ${N} মিঃলিঃ পরিমা[নণ] মিশিয়ে কুলকুচি করবেন ${TIMES_BN}`, (warm, ml, n) =>
    `Mix ${num(ml)} mL in 1 glass of ${warm ? "lukewarm " : ""}water and rinse the mouth ${timesEn(n)}`),
  rule(`কুলকুচি করবেন ${TIMES_BN}`, (n) => `Rinse the mouth ${timesEn(n)}`),
  rule(`${TIMES_BN} (?:কুলি|কুলকুচি) করবেন`, (n) => `Rinse the mouth ${timesEn(n)}`),
  rule(`${INT} ?টি পায়খানার রাস্তায় দেবেন`, (n) => `Insert ${num(n)} into the rectum`),
  rule(`ব্যথা বেশি হলে ${INT} ?টি পায়খানার রাস্তায় দেবেন`, (n) => `Insert ${num(n)} into the rectum if the pain is severe`),
  rule(`${INT}টি ট্যাবলেট সকালে খাবেন`, (n) => `Take ${unitEn(n, "tablet")} in the morning`),
  rule(`${INT}টি ট্যাবলেট ঘুমানোর আগে খাবেন`, (n) => `Take ${unitEn(n, "tablet")} at bedtime`),
  rule(`${INT}টি ট্যাবলেট সকালে ও ${INT}টি ট্যাবলেট রাতে খাবেন`, (a, b) =>
    `Take ${unitEn(a, "tablet")} in the morning and ${unitEn(b, "tablet")} at night`),
  rule(`সকালে ${INT}টি ট্যাবলেট ?, ?দুপুরে ${INT}টি ট্যাবলেট ?, ?রাতে ${INT}টি ট্যাবলেট \\(${INT} ঘন্টা পর পর ওষুধ খাবেন\\)`, (a, b, c, h) =>
    `Take ${unitEn(a, "tablet")} in the morning, ${unitEn(b, "tablet")} at noon and ${unitEn(c, "tablet")} at night (every ${num(h)} hours)`),
  // meal
  rule("খাবার (?:পর|পরে)(?: খাবেন)?", () => "After meal"),
  rule("খাবার (?:আগে|পূর্বে)(?: খাবেন)?", () => "Before meal"),
  rule(`খাবার ${INT} মিনিট (?:আগে|পূর্বে)(?: খাবেন)?`, (n) => `${unitEn(n, "minute")} before meal`),
  rule(`খাবার ${INT} ঘন্টা (?:আগে|পূর্বে)(?: খাবেন)?`, (n) => `${unitEn(n, "hour")} before meal`),
  // duration
  rule(`${INT} দিন`, (n) => unitEn(n, "day")),
  rule(`${INT} সপ্তাহ`, (n) => unitEn(n, "week")),
  rule(`${INT} মাস`, (n) => unitEn(n, "month")),
  rule(`${INT} বছর`, (n) => unitEn(n, "year")),
  rule("চলবে", () => "Continue"),
  rule("ব্যথা হলে", () => "If pain"),
  rule("ব্যথার (?:ঔষধ|ওষুধ) খেলে", () => "When taking pain medicine"),
];

const TO_BN: Rule[] = [
  // dose
  rule(SCHEDULE, (s) => toBn(s.replace(/ /g, ""))),
  rule(TIMES_EN, (t, n) => timesBn(t, n)),
  rule(`${N} times`, (n) => `${toBn(num(n))} বার`),
  rule(`(\\d+|half a|one and a half) spoonfuls? ${TIMES_EN}`, (q, t, n) => `${spoonsBn(q)} ${timesBn(t, n)}`),
  rule(`${INT} ampoules? into the (vein|muscle) \\((?:IV|IM)\\) ${TIMES_EN}`, (q, where, t, n) =>
    `${toBn(num(q))} অ্যাম্পল ${/vein/i.test(where) ? "শিরায়" : "মাংসে"} ${timesBn(t, n)}`),
  rule(`mix ${N} mL in 1 glass of (lukewarm )?water and rinse the mouth ${TIMES_EN}`, (ml, warm, t, n) =>
    `১ গ্লাস ${warm ? "কুসুম গরম " : ""}পানিতে ${toBn(num(ml))} মিঃলিঃ পরিমাণ মিশিয়ে কুলকুচি করবেন ${timesBn(t, n)}`),
  rule(`(?:rinse the mouth|mouth rinse) ${TIMES_EN}`, (t, n) => `কুলকুচি করবেন ${timesBn(t, n)}`),
  rule(`insert ${INT} into the rectum`, (n) => `${toBn(num(n))} টি পায়খানার রাস্তায় দেবেন`),
  rule(`insert ${INT} into the rectum if the pain is severe`, (n) => `ব্যথা বেশি হলে ${toBn(num(n))} টি পায়খানার রাস্তায় দেবেন`),
  rule(`take ${INT} tablets? in the morning`, (n) => `${toBn(num(n))}টি ট্যাবলেট সকালে খাবেন`),
  rule(`take ${INT} tablets? at bedtime`, (n) => `${toBn(num(n))}টি ট্যাবলেট ঘুমানোর আগে খাবেন`),
  rule(`take ${INT} tablets? in the morning and ${INT} tablets? at night`, (a, b) =>
    `${toBn(num(a))}টি ট্যাবলেট সকালে ও ${toBn(num(b))}টি ট্যাবলেট রাতে খাবেন`),
  rule(`take ${INT} tablets? in the morning, ${INT} tablets? at noon and ${INT} tablets? at night \\(every ${INT} hours\\)`, (a, b, c, h) =>
    `সকালে ${toBn(num(a))}টি ট্যাবলেট, দুপুরে ${toBn(num(b))}টি ট্যাবলেট, রাতে ${toBn(num(c))}টি ট্যাবলেট (${toBn(num(h))} ঘন্টা পর পর ওষুধ খাবেন)`),
  // meal
  rule("after (?:meals?|food)", () => "খাবার পর"),
  rule("before (?:meals?|food)", () => "খাবার আগে"),
  rule(`${INT} (?:minutes?|mins?) before (?:meals?|food)`, (n) => `খাবার ${toBn(num(n))} মিনিট পূর্বে`),
  rule(`${INT} hours? before (?:meals?|food)`, (n) => `খাবার ${toBn(num(n))} ঘন্টা পূর্বে`),
  // duration
  rule(`${INT} days?`, (n) => `${days(n)} দিন`),
  rule(`${INT} weeks?`, (n) => `${toBn(num(n))} সপ্তাহ`),
  rule(`${INT} months?`, (n) => `${toBn(num(n))} মাস`),
  rule(`${INT} years?`, (n) => `${toBn(num(n))} বছর`),
  rule("continue", () => "চলবে"),
  rule("if pain", () => "ব্যথা হলে"),
  rule("when taking pain medicine", () => "ব্যথার ঔষধ খেলে"),
];

const apply = (rules: Rule[], text: string): string | null => {
  const t = tidy(text);
  for (const [re, to] of rules) {
    const m = re.exec(t);
    if (m) return to(...m.slice(1));
  }
  return null;
};

const HAS_BANGLA = /[\u0980-\u09FF]/;
export const hasBangla = (t: string | null | undefined): boolean => HAS_BANGLA.test(t ?? "");

/** Written in the other language, and so without a translation if it is still there after a switch. */
export const isOtherLang = (text: string, lang: RxLang): boolean =>
  lang === "bn" ? /[A-Za-z]{3,}/.test(text) : hasBangla(text);

/** The known English of a phrase in either language, as a key for "says the same thing". */
const meaning = (text: string): string =>
  (apply(TO_EN, text) ?? apply(TO_EN, apply(TO_BN, text) ?? "") ?? tidy(text)).toLowerCase();

/**
 * A dose, meal or duration in the given language. Into Bangla, the clinic's own wording
 * for it is used when its list has one, so the button writes what the list offers.
 */
export function dosingIn(text: string, lang: RxLang, clinicList: readonly string[] = []): string {
  if (!text.trim()) return text;
  if (lang === "en") return hasBangla(text) ? apply(TO_EN, text) ?? text : text;
  if (hasBangla(text)) return text;
  const translated = apply(TO_BN, text);
  if (translated === null) return text;
  const same = meaning(text);
  return clinicList.find((o) => hasBangla(o) && meaning(o) === same) ?? translated;
}

type Option = string | { value: string; label: string; hint?: string };
const valueOf = (o: Option) => (typeof o === "string" ? o : o.value);

/**
 * A dose, meal or duration list in one language, each entry once. What has no translation
 * is still offered, after the rest.
 */
export function dosingOptions(options: readonly Option[], lang: RxLang): { value: string; label: string; hint?: string }[] {
  const list = options.map(valueOf);
  const seen = new Set<string>();
  const out = options.flatMap((o) => {
    const v = dosingIn(valueOf(o), lang, list);
    if (seen.has(v.toLowerCase())) return [];
    seen.add(v.toLowerCase());
    return [{ value: v, label: v, hint: typeof o === "string" ? undefined : o.hint }];
  });
  return [...out.filter((o) => !isOtherLang(o.value, lang)), ...out.filter((o) => isOtherLang(o.value, lang))];
}
