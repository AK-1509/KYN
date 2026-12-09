/**
 * Re-checks that every official program, application and source URL in the sponsor catalog still
 * responds. Read-only: it never edits seed data. Sites that refuse automated access are reported for
 * manual verification, never bypassed. Usage: pnpm verify:catalog [--limit N] [--out report.json]
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkUrl, type UrlCheck } from "../../packages/sponsor-catalog/src/verification";
import catalog from "../../packages/sponsor-catalog/generated/catalog.json" with { type: "json" };

type Sponsor = { id: string; brandName: string; website?: string | null; programs?: Array<{ programUrl?: string | null; applicationUrl?: string | null }>; sources?: Array<{ url: string }> };

const args = process.argv.slice(2);
const limit = Number(args[args.indexOf("--limit") + 1]) || Infinity;
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const sponsors = ((catalog as unknown as { sponsors: Sponsor[] }).sponsors ?? []).slice(0, limit);

const urls = new Map<string, string[]>();
for (const s of sponsors) {
  const add = (u: string | null | undefined) => {
    if (!u) return;
    urls.set(u, [...(urls.get(u) ?? []), s.id]);
  };
  add(s.website);
  for (const p of s.programs ?? []) {
    add(p.programUrl);
    add(p.applicationUrl);
  }
  for (const src of s.sources ?? []) add(src.url);
}

const results: Array<UrlCheck & { sponsors: string[] }> = [];
const queue = [...urls.entries()];
const CONCURRENCY = 4;
async function worker() {
  while (queue.length) {
    const [url, ids] = queue.shift()!;
    const r = await checkUrl(url);
    results.push({ ...r, sponsors: ids });
    process.stdout.write(r.ok ? "." : r.note?.includes("refused") ? "?" : "x");
    await new Promise((res) => setTimeout(res, 250)); // be polite
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
process.stdout.write("\n");

const failed = results.filter((r) => !r.ok && !r.note?.includes("refused"));
const manual = results.filter((r) => r.note?.includes("refused"));
console.log(`Checked ${results.length} URLs for ${sponsors.length} sponsors: ${results.length - failed.length - manual.length} ok, ${manual.length} need manual verification, ${failed.length} failing.`);
for (const f of failed) console.log(`  FAIL ${f.status ?? "-"} ${f.url} (${f.sponsors.join(", ")}) ${f.note ?? ""}`);
if (out) writeFileSync(resolve(out), JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
process.exitCode = failed.length ? 1 : 0;
