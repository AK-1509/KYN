import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "@kyn/database/schema";

/** Async SQLite database: Cloudflare D1 in production, sql.js via sqlite-proxy in the demo and tests. */
export type DB = BaseSQLiteDatabase<"async", any, typeof schema>; // eslint-disable-line @typescript-eslint/no-explicit-any
export { schema };
