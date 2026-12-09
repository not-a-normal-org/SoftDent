import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { renderPdf } from "@/lib/pdf-render";

/**
 * GET /prescriptions/:id/pdf?mode=body|full → the printed prescription as an A4 PDF.
 *
 * For Safari on iPad, which adds the web address to every printed page and ignores
 * the sheet's A4 page rule (see lib/pdf-render.ts). `mode` is the "Pre-printed
 * letterhead" choice: body leaves the letterhead off and keeps the clinic's top and
 * bottom margins; full prints it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // the proxy only checks a cookie exists; this checks it is a live session
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = Number.parseInt((await params).id, 10);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad_id" }, { status: 400 });
  const mode = new URL(request.url).searchParams.get("mode") === "full" ? "full" : "body";

  // Render through this same server instance. On Cloud Run the public URL would send
  // the request out to Google's front end and back; 127.0.0.1:PORT stays in the box.
  const origin = process.env.PORT ? `http://127.0.0.1:${process.env.PORT}` : new URL(request.url).origin;
  try {
    const pdf = await renderPdf(`${origin}/prescriptions/${id}?mode=${mode}`, request.headers.get("cookie"));
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="Rx-${id}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("prescription pdf failed", id, e);
    return NextResponse.json({ error: "Could not make the PDF. Try again, or print from a computer." }, { status: 500 });
  }
}
