import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/patients/:id/history → { medicalHistory, drugHistory }
 *
 * For the Rx editor: a patient picked in the type-ahead arrives as just id and name,
 * and the editor then needs their medical and drug history to warn the doctor and to
 * start the prescription from. The values are the stored strings, untouched, so the
 * history pickers can post them back byte for byte.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  // The proxy only checks that a session cookie exists; medical history is behind this.
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = Number.parseInt((await params).id, 10);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad_id" }, { status: 400 });

  const patient = await prisma.patient.findUnique({
    where: { id },
    select: { medicalHistory: true, drugHistory: true },
  });
  if (!patient) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(patient);
}
