import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { medicalHistoryTerms } from "./clinical-vocab";
import { rangeBounds, type DateRange } from "./date-range";

export type DrugHit = {
  id: number;
  brandName: string | null;
  genericName: string | null;
  strength: string | null;
  dosageForm: string | null;
};

// Everything a doctor might type at: "Napa 500", "cap seclo 20", "tab amox".
const DRUG_HAYSTACK = Prisma.sql`(
  COALESCE("brandName", '') || ' ' || COALESCE("genericName", '') || ' ' ||
  COALESCE("strength", '') || ' ' || COALESCE("dosageForm", '')
)`;

// A token only has to *resemble* a word in the row. Trigram similarity handles
// letters well but is blind to short numeric slips ("4oo" scores 0.25 against
// "400"), so edit distance backs it up — one slip in a short token, two in a longer.
const WORD_SIMILARITY = 0.45;
const editBudget = (t: string) => (t.length <= 2 ? 1 : t.length <= 5 ? 2 : 3);

// user input goes into LIKE patterns, so its wildcards must not act as wildcards
const likeEscape = (s: string) => s.replace(/[\\%_]/g, "\\$&");
const hasLetter = (s: string) => /\p{L}/u.test(s);

/**
 * Drug search over the 46k catalog, in two passes:
 *   1. literal — every token must appear somewhere in the row, in any order, so
 *      "napa 500" and "cap seclo" match on strength and form as well as the names.
 *   2. fuzzy   — nothing matched, so the doctor probably misspelled it. Trigram
 *      similarity on the indexed name columns proposes candidates, then each token
 *      is matched against the row's individual words by similarity or edit distance.
 *
 * Both passes rank the same way: how squarely the brand was hit, then how often the
 * clinic prescribes it, then trigram similarity and edit distance.
 */
export async function searchDrugs(q: string, limit = 15): Promise<DrugHit[]> {
  const term = q.trim().replace(/\s+/g, " ").slice(0, 120);
  if (term.length < 1) return [];
  const tokens = term.split(" ").slice(0, 6).map((t) => t.toLowerCase());
  const literal = (t: string) => Prisma.sql`hay LIKE ${`%${likeEscape(t)}%`}`;

  // Brands the doctor has started spelling come first, and among those the ones this
  // clinic actually prescribes — so "f" leads with Flamex, a regular, rather than with
  // the obscure brand named exactly "F". Exactness is not its own tier: it falls out of
  // the similarity and length tiebreaks below once weight has had its say.
  const ranking = Prisma.sql`
    CASE WHEN ${Prisma.join(
      tokens.map((t) => Prisma.sql`brand LIKE ${`${likeEscape(t)}%`}`),
      " OR "
    )} THEN 0 ELSE 1 END,
    "usageCount" DESC,
    GREATEST(${Prisma.join([
      ...tokens.map((t) => Prisma.sql`similarity(brand, ${t})`),
      Prisma.sql`similarity(lower(COALESCE("genericName", '')), ${term})`,
    ])}) DESC,
    LEAST(${Prisma.join(tokens.map((t) => Prisma.sql`levenshtein(${t}, left(brand, 255))`))}),
    length(brand), id`;

  const select = Prisma.sql`
    SELECT id, "brandName", "genericName", "strength", "dosageForm", "usageCount",
           lower(COALESCE("brandName", '')) AS brand, lower(${DRUG_HAYSTACK}) AS hay
    FROM "Drug"`;

  const hits = await prisma.$queryRaw<DrugHit[]>`
    SELECT id, "brandName", "genericName", "strength", "dosageForm"
    FROM (${select}) d
    WHERE ${Prisma.join(tokens.map(literal), " AND ")}
    ORDER BY ${ranking}
    LIMIT ${limit}`;
  if (hits.length > 0) return hits;

  // `%` against the bare columns keeps candidate-picking on the gin_trgm_ops indexes
  // (a few ms rather than a scan of all 46k rows); the token filters then run over
  // that short list, where the per-word edit distance is cheap.
  const named = tokens.filter(hasLetter);
  const candidates = Prisma.join(
    (named.length ? named : tokens).flatMap((t) => [
      Prisma.sql`"brandName" % ${t}`,
      Prisma.sql`"genericName" % ${t}`,
    ]),
    " OR "
  );
  const resembles = (t: string) => Prisma.sql`(
    ${literal(t)}
    OR word_similarity(${t}, hay) >= ${WORD_SIMILARITY}
    OR EXISTS (
      SELECT 1 FROM unnest(string_to_array(hay, ' ')) AS w
      WHERE w <> '' AND levenshtein(${t}, left(w, 255)) <= ${editBudget(t)}
    )
  )`;

  return prisma.$queryRaw<DrugHit[]>`
    SELECT id, "brandName", "genericName", "strength", "dosageForm"
    FROM (${select} WHERE ${candidates}) d
    WHERE ${Prisma.join(tokens.map(resembles), " AND ")}
    ORDER BY ${ranking}
    LIMIT ${limit}`;
}

/** Bump a drug's weight when it is picked, so the type-ahead learns what gets used. */
export async function recordDrugUse(drugId: number) {
  await prisma.drug.update({
    where: { id: drugId },
    data: { usageCount: { increment: 1 }, lastUsedAt: new Date() },
  });
}

export const RX_PAGE_SIZE = 40;

/**
 * Prescriptions written in a date range (null: any date), newest first, optionally
 * searched by patient name / Rx id, a page at a time. A prescription with no date
 * (two in the import) belongs to no range, so it shows only under "All time".
 */
export async function listPrescriptions(opts: { q?: string; range: DateRange | null; page?: number }) {
  const term = (opts.q ?? "").trim();
  const asId = Number.parseInt(term, 10);
  const bounds = opts.range ? rangeBounds(opts.range) : null;
  const where: Prisma.PrescriptionWhereInput = {
    deletedAt: null,
    ...(bounds ? { rxDate: { gte: bounds.start, lt: bounds.end } } : {}),
    ...(term ? {
      OR: [
        ...(Number.isFinite(asId) ? [{ id: asId }] : []),
        { patient: { fullName: { contains: term, mode: "insensitive" as const } } },
        { randomName: { contains: term, mode: "insensitive" as const } },
      ],
    } : {}),
  };
  const total = await prisma.prescription.count({ where });
  const pages = Math.max(1, Math.ceil(total / RX_PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page ?? 1), pages);
  const rows = await prisma.prescription.findMany({
    where,
    orderBy: [{ rxDate: "desc" }, { id: "desc" }],
    skip: (page - 1) * RX_PAGE_SIZE,
    take: RX_PAGE_SIZE,
    include: { patient: { select: { id: true, fullName: true } }, dentist: { include: { person: true } } },
  });
  return { rows, total, page, pages };
}

export function getPrescription(id: number) {
  return prisma.prescription.findFirst({
    where: { id, deletedAt: null },
    include: {
      patient: true,
      dentist: { include: { person: true } },
      drugs: { orderBy: { sortOrder: "asc" } },
    },
  });
}

/** Options + context for the Rx editor. */
export async function getRxEditorData() {
  const [doctors, templates, settings, medicalTerms, dose, meal, duration] = await Promise.all([
    prisma.doctor.findMany({ include: { person: true }, orderBy: { id: "asc" } }),
    prisma.rxTemplate.findMany({ orderBy: { name: "asc" }, include: { drugs: { orderBy: { sortOrder: "asc" } } } }),
    prisma.clinicSetting.findFirst(),
    medicalHistoryTerms(),
    drugLineOptions("dose"),
    drugLineOptions("meal"),
    drugLineOptions("duration"),
  ]);
  return {
    doctors: doctors.map((d) => ({ id: d.id, name: d.person.fullName })),
    templates,
    defaultRxType: settings?.defaultRxType ?? "Body",
    medicalTerms,
    drugOptions: { dose, meal, duration },
  };
}

export type DrugLineOption = { value: string; label: string; hint?: string };
export type DrugLineOptions = Record<"dose" | "meal" | "duration", DrugLineOption[]>;

// whitelisted identifiers: the field name never reaches SQL from user input
const DRUG_LINE_COLS = {
  dose: { line: "dose", snippet: "drugDose", order: "drugDoseSortOrder" },
  meal: { line: "meal", snippet: "drugMeal", order: "drugMealSortOrder" },
  duration: { line: "duration", snippet: "drugDuration", order: "drugDurationSortOrder" },
} as const;

/**
 * The dose / meal / duration dropdowns on a prescription's medicine rows.
 *
 * First the clinic's own lists from the legacy app (RxSnippet), in the order the
 * clinic set there — "১+০+০, ০+০+১, ১+১+১ …", the gargle, the suppository, the
 * syrup and injection doses. Then every other wording that has actually been written
 * on a prescription or a template, most used first. Spacing and case variants fold
 * together ("১   চামুচ" is "১ চামুচ"), shown in their commonest spelling.
 *
 * Because past prescriptions feed the list, anything a doctor types by hand is offered
 * from the next prescription on — nothing else has to remember it.
 */
async function drugLineOptions(field: keyof typeof DRUG_LINE_COLS): Promise<DrugLineOption[]> {
  const c = DRUG_LINE_COLS[field];
  const line = Prisma.raw(`"${c.line}"`);
  const snip = Prisma.raw(`"${c.snippet}"`);
  const ord = Prisma.raw(`"${c.order}"`);
  const rows = await prisma.$queryRaw<{ value: string; n: number; legacy: boolean }[]>`
    WITH legacy AS (
      SELECT DISTINCT ON (k) k, v, ord FROM (
        SELECT lower(regexp_replace(trim(${snip}), '\s+', ' ', 'g')) AS k,
               regexp_replace(trim(${snip}), '\s+', ' ', 'g') AS v,
               COALESCE(${ord}, 100000) AS ord
        FROM "RxSnippet" WHERE trim(COALESCE(${snip}, '')) <> ''
      ) x ORDER BY k, ord
    ),
    written AS (
      SELECT regexp_replace(trim(${line}), '\s+', ' ', 'g') AS v FROM "PrescriptionDrug"
      WHERE trim(COALESCE(${line}, '')) <> ''
      UNION ALL
      SELECT regexp_replace(trim(${line}), '\s+', ' ', 'g') FROM "RxTemplateDrug"
      WHERE trim(COALESCE(${line}, '')) <> ''
    ),
    used AS (
      SELECT k, (array_agg(v ORDER BY cnt DESC, v))[1] AS v, SUM(cnt)::int AS n FROM (
        SELECT lower(v) AS k, v, COUNT(*) AS cnt FROM written GROUP BY v
      ) y GROUP BY k
    )
    SELECT COALESCE(l.v, u.v) AS value, COALESCE(u.n, 0) AS n, (l.k IS NOT NULL) AS legacy
    FROM legacy l FULL JOIN used u ON u.k = l.k
    ORDER BY l.ord NULLS LAST, n DESC, value
    LIMIT 150`;
  return rows.map((r) => ({
    value: r.value,
    label: r.value,
    hint: r.n ? `used ${r.n.toLocaleString()}×` : undefined,
  }));
}

/** Clinic letterhead (header/footer) for the printed prescription. */
export async function getRxLetterhead() {
  return prisma.documentTemplate.findFirst({ where: { docName: "Prescription" } });
}

export const listRxTemplates = () =>
  prisma.rxTemplate.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { drugs: true } } } });
export const getRxTemplateFull = (id: number) =>
  prisma.rxTemplate.findUnique({ where: { id }, include: { drugs: { orderBy: { sortOrder: "asc" } } } });
