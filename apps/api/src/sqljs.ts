/**
 * sql.js (SQLite compiled to WebAssembly) adapter. Used for the isolated demo workspace in the
 * browser and for API integration tests in Node. Production uses Cloudflare D1.
 */
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { Database, SqlValue } from "sql.js";
import { schema, type DB } from "./db";

/** `onQuery` is called once per query or per batch (D1 counts a batch as one query). */
export function drizzleSqlJs(sqlite: Database, opts: { onQuery?: (maxParams: number) => void } = {}): DB {
  const run = (sql: string, params: unknown[], method: "run" | "all" | "values" | "get") => {
    const stmt = sqlite.prepare(sql);
    try {
      stmt.bind(params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : p === undefined ? null : p)) as SqlValue[]);
      if (method === "run") {
        stmt.step();
        return { rows: [] };
      }
      const rows: SqlValue[][] = [];
      while (stmt.step()) rows.push(stmt.get());
      if (method === "get") return { rows: rows[0] as unknown as SqlValue[][] };
      return { rows };
    } finally {
      stmt.free();
    }
  };
  return drizzle(
    async (sql, params, method) => {
      opts.onQuery?.(params.length);
      return run(sql, params, method);
    },
    async (queries) => {
      opts.onQuery?.(Math.max(0, ...queries.map((q) => q.params.length)));
      // A D1 batch is one transaction: all statements apply or none do. Match that here.
      sqlite.run("BEGIN");
      try {
        const results = queries.map((q) => run(q.sql, q.params, q.method));
        sqlite.run("COMMIT");
        return results;
      } catch (e) {
        sqlite.run("ROLLBACK");
        throw e;
      }
    },
    { schema },
  ) as unknown as DB;
}

/** Applies migration files in order (drizzle "--> statement-breakpoint" separated). */
export function applyMigrations(sqlite: Database, migrations: string[]): void {
  sqlite.run("PRAGMA foreign_keys = ON;");
  for (const m of migrations) sqlite.exec(m.replace(/--> statement-breakpoint/g, ""));
}
