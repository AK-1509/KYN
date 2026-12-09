import { sql, type SQL } from "drizzle-orm";
import type { BaseSQLiteDatabase, SQLiteColumn } from "drizzle-orm/sqlite-core";
import * as schema from "@kyn/database/schema";

/** Async SQLite database: Cloudflare D1 in production, sql.js via sqlite-proxy in the demo and tests. */
export type DB = BaseSQLiteDatabase<"async", any, typeof schema>; // eslint-disable-line @typescript-eslint/no-explicit-any
export { schema };


/**
 * `column IN (ids)` bound as a single JSON parameter. Cloudflare D1 allows at most 100 bound
 * parameters per query, so a plain `inArray` over the catalog (144+ sponsors) fails there.
 */
export function inIds(column: SQLiteColumn, ids: readonly (string | number)[]): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}

/** A built (not yet awaited) drizzle query. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BatchItem = any;

/**
 * Runs many write statements as one D1 batch. On the Workers Free plan an invocation may issue
 * at most 50 queries, and a batch counts as one; per-row awaits would exceed that on imports.
 * Statements are chunked so a single batch stays well within request size limits.
 */
export async function runBatch(db: DB, items: BatchItem[], chunk = 200): Promise<void> {
  const batch = (db as unknown as { batch?: (q: BatchItem[]) => Promise<unknown> }).batch;
  for (let i = 0; i < items.length; i += chunk) {
    const part = items.slice(i, i + chunk);
    if (!part.length) continue;
    if (batch) await batch.call(db, part);
    else for (const q of part) await q;
  }
}
