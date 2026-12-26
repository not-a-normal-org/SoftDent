import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getBusy } from "@/lib/appointments";
import { isIsoDate } from "@/lib/date-range";

/** The times already held on one day, for the booking form: GET /api/appointments/busy?date=2026-12-27 */
export async function GET(request: Request) {
  // patient names are behind this, and the proxy only checks that a cookie exists
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const date = new URL(request.url).searchParams.get("date");
  if (!isIsoDate(date)) return NextResponse.json({ error: "bad_date" }, { status: 400 });
  try {
    return NextResponse.json({ busy: await getBusy(date) });
  } catch (e) {
    console.error("busy times failed", e);
    return NextResponse.json({ error: "busy_failed" }, { status: 500 });
  }
}
