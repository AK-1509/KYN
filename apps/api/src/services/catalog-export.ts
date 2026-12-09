import { isNull } from "drizzle-orm";
import { schema, type DB } from "../db";
import type { PublicCatalog } from "./catalog-view";
import { loadBenchmarks } from "./workspace";

/**
 * The public sponsor catalog (rows with no owner) and the benchmark registry, exactly as the
 * database returns them. The build
 * runs this against the seed in sql.js and ships the result as a static file, so the browser can
 * list and forecast sponsors without asking the Worker. Rows keep database order, which is the
 * order the Worker's own queries return them in.
 */
export async function exportPublicCatalog(db: DB): Promise<PublicCatalog> {
  const sponsors = await db.select().from(schema.sponsors).where(isNull(schema.sponsors.ownerUserId)).all();
  const ids = new Set(sponsors.map((s) => s.id));
  const [programs, products, contacts] = await Promise.all([
    db.select().from(schema.sponsorPrograms).all(),
    db.select().from(schema.sponsorProducts).all(),
    db.select().from(schema.sponsorContacts).where(isNull(schema.sponsorContacts.ownerUserId)).all(),
  ]);
  const versions = [...new Set(sponsors.map((s) => s.catalogVersion))];
  // Insertion timestamps differ on every load and nothing in the views reads them; dropping them keeps the file deterministic.
  const strip = <T extends object>(rows: T[]): T[] => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "createdAt" && k !== "updatedAt")) as T);
  return {
    catalogVersion: versions.length === 1 ? (versions[0] ?? null) : null,
    sponsors: strip(sponsors),
    programs: strip(programs.filter((p) => ids.has(p.sponsorId))),
    products: strip(products.filter((p) => ids.has(p.sponsorId))),
    contacts: strip(contacts.filter((c) => ids.has(c.sponsorId))),
    benchmarks: await loadBenchmarks(db),
  };
}
