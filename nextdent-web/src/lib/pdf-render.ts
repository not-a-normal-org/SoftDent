import "server-only";
import type { Browser } from "playwright-core";

/**
 * Renders one of the app's own pages to PDF in headless Chromium.
 *
 * Why: Safari on iPad cannot print the prescription faithfully. It always adds its own
 * header and footer (the page's web address and the date), which no page setting
 * can turn off, and it does not honour the sheet's zero-margin A4 @page rule, so the
 * A4-high prescription spills onto a second sheet. A PDF prints at its own page size
 * with nothing added, so the iPad prints this instead of the web page.
 *
 * The page is rendered exactly as Chrome prints it (print media, the page's own
 * @page size and margins), which is what the clinic signed off in the sample PDFs.
 *
 * One browser is shared by the instance and closed after a minute idle, so it costs
 * memory only while prescriptions are being printed. Renders are queued one at a time:
 * the container has 1 GiB and Chromium is the heaviest thing in it.
 */

let browser: Promise<Browser> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function getBrowser(): Promise<Browser> {
  if (idle) { clearTimeout(idle); idle = null; }
  if (!browser) {
    const { chromium } = await import("playwright-core");
    browser = chromium
      .launch({
        // the container's system Chromium (Dockerfile); locally, Playwright's own
        executablePath: process.env.CHROMIUM_PATH || undefined,
        // Cloud Run's sandbox does not allow Chromium's own; /dev/shm is tiny there
        args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      })
      .then((b) => {
        b.on("disconnected", () => { browser = null; });
        return b;
      })
      .catch((e) => { browser = null; throw e; });
  }
  return browser;
}

function scheduleClose() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(async () => {
    const b = browser;
    browser = null;
    idle = null;
    try { await (await b)?.close(); } catch { /* already gone */ }
  }, 60_000);
}

/**
 * @param url    absolute URL of the page to render (on this server)
 * @param cookie the caller's Cookie header, so the page renders as the signed-in user
 */
export function renderPdf(url: string, cookie: string | null): Promise<Buffer> {
  const run = async () => {
    const b = await getBrowser();
    const context = await b.newContext({ extraHTTPHeaders: cookie ? { cookie } : {} });
    try {
      const page = await context.newPage();
      // the session cookie rides on every request: let none of them leave this server
      const origin = new URL(url).origin;
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );
      const res = await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 });
      if (!res || !res.ok()) throw new Error(`render target answered ${res?.status() ?? "nothing"}`);
      // a redirect to /login means the session was not accepted
      if (new URL(page.url()).pathname === "/login") throw new Error("not signed in");
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => document.fonts.ready);
      return await page.pdf({ printBackground: true, preferCSSPageSize: true, format: "A4" });
    } finally {
      await context.close().catch(() => {});
      scheduleClose();
    }
  };
  const job = queue.then(run, run);
  queue = job.catch(() => {});
  return job;
}
