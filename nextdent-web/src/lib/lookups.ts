import "server-only";
import { prisma } from "./prisma";
import type { PatientFormLists } from "./patient-constants";
import { medicalHistoryTerms } from "./clinical-vocab";

export type { PatientFormLists };

// Options for the patient form's selects / type-ahead datalists.
export async function getPatientFormLists(): Promise<PatientFormLists> {
  const [occupations, relations, doctors, medicalTerms, addresses] = await Promise.all([
    prisma.occupation.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    prisma.relation.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
    doctorList(),
    medicalHistoryTerms(),
    addressList(),
  ]);
  return {
    occupations: occupations.map((o) => o.name),
    relations: relations.map((r) => r.name),
    doctors,
    medicalTerms,
    addresses,
  };
}

/**
 * Every doctor, for the dropdowns. Those removed from the team come last and say so. They
 * cannot be left out: an old record that names one would then show, and save, someone else.
 */
export async function doctorList(): Promise<{ id: number; name: string }[]> {
  const ds = await prisma.doctor.findMany({ include: { person: true }, orderBy: [{ person: { activeStatus: "desc" } }, { id: "asc" }] });
  return ds.map((d) => ({ id: d.id, name: d.person.activeStatus ? d.person.fullName : `${d.person.fullName} (removed)` }));
}

/**
 * The address box's suggestions: the clinic's own list (AddressPreset — the legacy
 * app's common addresses, plus every address typed since), never an outside service.
 * Ordered by how many patients live there, so "Barishal Sadar" (two thirds of the
 * patients) is at the top before anything is typed. Matching is case-insensitive
 * because the data has "kuriana" and "Kuriana" style variants.
 */
async function addressList(): Promise<{ value: string; label: string; hint?: string }[]> {
  const rows = await prisma.$queryRaw<{ value: string; patients: number }[]>`
    SELECT ap.value, COUNT(p.id)::int AS patients
    FROM "AddressPreset" ap
    LEFT JOIN "Patient" p ON lower(trim(p.address)) = lower(trim(ap.value))
    GROUP BY ap.value
    ORDER BY patients DESC, lower(ap.value) ASC`;
  return rows.map((r) => ({
    value: r.value,
    label: r.value,
    hint: r.patients ? `${r.patients.toLocaleString()} ${r.patients === 1 ? "patient" : "patients"}` : undefined,
  }));
}

/**
 * Procedure names for the dental chart's "plan treatment" box: what the clinic has
 * actually written, most used first, in its most recent spelling. Rows
 * that are really payments ("Cash paid", "Bikash paid") or bare visits are left out —
 * nobody plans a visit against a tooth.
 */
export async function procedureList(): Promise<{ value: string; label: string; hint?: string }[]> {
  const rows = await prisma.$queryRaw<{ value: string; n: number }[]>`
    SELECT (array_agg(trim("treatmentName") ORDER BY id DESC))[1] AS value, COUNT(*)::int AS n
    FROM "TreatmentLine"
    WHERE trim(coalesce("treatmentName", '')) <> ''
      AND lower("treatmentName") !~ '(paid|cash|bikash|bkash|nagad|payment|^visit|follow ?up|^bank|^card)'
    GROUP BY lower(regexp_replace(trim("treatmentName"), '\\s+', ' ', 'g'))
    HAVING COUNT(*) >= 2
    ORDER BY n DESC
    LIMIT 150`;
  return rows.map((r) => ({ value: r.value.replace(/\s+/g, " "), label: r.value.replace(/\s+/g, " "), hint: `used ${r.n.toLocaleString()}×` }));
}
