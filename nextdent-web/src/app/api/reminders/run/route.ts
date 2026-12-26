import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { runReminders } from "@/lib/appointment-sms";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Sends tomorrow's appointment reminders: POST /api/reminders/run, called by Google Cloud
 * Scheduler. No one is signed in, so it needs `Authorization: Bearer <REMINDER_KEY>`, and
 * with no key set it is closed. The answer holds counts only, never names or numbers.
 */
export async function POST(request: Request) {
  const key = process.env.REMINDER_KEY ?? "";
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  // hashed first, so that both sides are the same length for the comparison
  if (key.length < 20 || !timingSafeEqual(digest(given), digest(key))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const result = await runReminders();
    if (result.ran) console.log("appointment reminders", result);
    return NextResponse.json(result);
  } catch (e) {
    console.error("appointment reminders failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
