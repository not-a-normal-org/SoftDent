import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchPatients } from "@/lib/patients";

// type-ahead endpoint: GET /api/patients/search?q=...
export async function GET(request: Request) {
  // the proxy only checks that a session cookie exists, not that it is a real one
  if (!(await getCurrentUser())) return NextResponse.json({ results: [], error: "unauthorized" }, { status: 401 });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (q.trim().length < 2) return NextResponse.json({ results: [] });
  try {
    const results = await searchPatients(q, 20);
    return NextResponse.json({ results });
  } catch (e) {
    console.error("patient search failed", e);
    return NextResponse.json({ results: [], error: "search_failed" }, { status: 500 });
  }
}
