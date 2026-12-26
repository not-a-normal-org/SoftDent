// Pure SMS text maths, shared by the server (which sends) and the browser (which
// previews). It lives apart from lib/sms.ts because that module is server-only —
// same split as billing-math.ts against billing.ts.

/** The messages about an appointment, by template key, as staff see them named. */
export const APPT_SMS = { APPT_CONFIRMED: "Confirmation", APPT_RESCHEDULED: "New time", APPT_REMINDED: "Reminder" } as const;
export type ApptSmsKey = keyof typeof APPT_SMS;
export const isApptSmsKey = (k: string | null): k is ApptSmsKey => !!k && Object.hasOwn(APPT_SMS, k);

/** When reminders can go out: 4 PM to 10 PM. Google's timer runs through these hours only. */
export const REMINDER_TIMES = Array.from({ length: 13 }, (_, i) => `${16 + Math.floor(i / 2)}:${i % 2 ? "30" : "00"}`);

/**
 * Normalise a Bangladeshi mobile number to the gateway's format: 8801XXXXXXXXX,
 * country code included, no plus sign, no separators.
 * Returns null if it does not look like a BD mobile number.
 */
export function normalisePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, "");
  if (/^8801\d{9}$/.test(d)) return d;
  if (/^01\d{9}$/.test(d)) return `88${d}`;
  if (/^1\d{9}$/.test(d)) return `880${d}`;
  return null;
}

/** Why the gateway would refuse this text, or null. Our sender name may only send Bangla (code 1012). */
export function checkBody(body: string): string | null {
  if (!body.trim()) return "The message is empty.";
  if (/\{\w+\}/.test(body)) return "The message still has an unfilled {placeholder}.";
  return /[\u0980-\u09FF]/.test(body) ? null : "The message must be in Bangla.";
}

export type SmsValues = Record<string, string | number | null | undefined>;

/**
 * Billable segment count. Any non-Latin character forces UCS-2 encoding, which holds
 * 70 characters in a single message and 67 per part once concatenated — against 160
 * and 153 for GSM-7. A Bangla reminder therefore costs about twice a Latin one.
 */
export function countSegments(body: string): { segments: number; unicode: boolean; chars: number } {
  const unicode = /[^\u0000-\u007F]/.test(body);
  const chars = [...body].length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi);
  return { segments, unicode, chars };
}

/** Every {placeholder} a template asks for, in order, without duplicates. */
export const placeholdersIn = (body: string): string[] => [
  ...new Set([...body.matchAll(/\{(\w+)\}/g)].map((m) => m[1])),
];

/**
 * The placeholders a template needs that this patient has no value for. A message
 * with holes in it ("মোট খরচ  টাকা") is worse than no message, so the caller is
 * expected to show these rather than send blind.
 */
export const missingPlaceholders = (body: string, values: SmsValues): string[] =>
  placeholdersIn(body).filter((k) => {
    const v = values[k];
    return v === null || v === undefined || String(v).trim() === "";
  });

/** Fill {placeholders}. Anything with no value is dropped rather than left as "{x}". */
export function renderTemplate(body: string, values: SmsValues): string {
  return body
    .replace(/\{(\w+)\}/g, (_m, k: string) => {
      const v = values[k];
      return v === null || v === undefined ? "" : String(v);
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
