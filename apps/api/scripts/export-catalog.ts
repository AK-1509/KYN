/**
 * Writes the public sponsor catalog for the browser (apps/web/src/generated/catalog.json) from the
 * same seed SQL that D1 is loaded with. Run by `pnpm seed:sponsors`.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import initSqlJs from "sql.js";
import { exportPublicCatalog } from "../src/services/catalog-export";
import { applyMigrations, drizzleSqlJs } from "../src/sqljs";

const root = resolve(import.meta.dirname, "../../..");
const migDir = join(root, "packages/database/migrations");
const SQL = await initSqlJs();
const sqlite = new SQL.Database();
applyMigrations(
  sqlite,
  readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(migDir, f), "utf8")),
);
sqlite.exec(readFileSync(join(root, "packages/database/seed/sponsors.sql"), "utf8"));
const catalog = await exportPublicCatalog(drizzleSqlJs(sqlite));
const outDir = join(root, "apps/web/src/generated");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "catalog.json"), JSON.stringify(catalog) + "\n");
console.log(`browser catalog ${catalog.catalogVersion}: ${catalog.sponsors.length} sponsors, ${catalog.programs.length} programs, ${catalog.products.length} products, ${catalog.contacts.length} contacts`);
