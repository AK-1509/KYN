import { setCsrfToken, setTransport } from "./api";

/** Fixed clock for the demo so fictional forecasts are reproducible. */
export const DEMO_NOW = new Date("2026-12-01T12:00:00Z");

let booting: Promise<void> | null = null;

/**
 * Boots the isolated demo workspace: a fresh in-memory SQLite database (sql.js/WebAssembly) with
 * the real sponsor catalog plus clearly labeled fictional demo records, served by the same API code
 * the Worker runs. Nothing here touches the network or a real account.
 */
export function bootDemo(): Promise<void> {
  if (booting) return booting;
  booting = (async () => {
    const migrationFiles = import.meta.glob("../../../../packages/database/migrations/*.sql", { query: "?raw", import: "default" });
    const [sqlJsModule, { default: wasmUrl }, seedSql, migrations, { createApp }, { applyMigrations, drizzleSqlJs }, demo] = await Promise.all([
      import("sql.js"),
      import("sql.js/dist/sql-wasm.wasm?url"),
      import("../../../../packages/database/seed/sponsors.sql?raw").then((m) => m.default),
      Promise.all(
        Object.keys(migrationFiles)
          .sort()
          .map((k) => (migrationFiles[k] as () => Promise<string>)()),
      ),
      import("@kyn/api/app"),
      import("@kyn/api/sqljs"),
      import("@kyn/api/demo"),
    ]);
    // sql.js is CommonJS; depending on the bundler the init function is the default export or the module itself.
    const initSqlJs = ((sqlJsModule as unknown as { default?: unknown }).default ?? sqlJsModule) as typeof import("sql.js").default;
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const sqlite = new SQL.Database();
    applyMigrations(sqlite, migrations);
    sqlite.exec(seedSql);
    const db = drizzleSqlJs(sqlite);
    await demo.seedDemo(db, { now: DEMO_NOW });
    const app = createApp(() => db, { mode: "demo", demoUserId: demo.DEMO_USER_ID, now: () => DEMO_NOW });
    setCsrfToken(null);
    setTransport((path, init) => Promise.resolve(app.request(`https://demo.kyn.local/api${path}`, init)));
  })();
  booting.catch(() => {
    booting = null;
  });
  return booting;
}

export function resetDemo() {
  booting = null;
}
