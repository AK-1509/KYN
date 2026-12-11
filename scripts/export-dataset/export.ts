/**
 * Exports KYN's pooled dataset: creators who opted in to data sharing, their creator-supplied data
 * only, pseudonymised (see apps/api/src/services/dataset.ts). Writes to research/datasets/pooled/,
 * which git ignores. Nothing here is committed or sent anywhere.
 *
 *   DATASET_SALT=<secret> pnpm dataset:export --env production
 *
 * Keep DATASET_SALT the same between exports so a creator's pseudonym stays stable, and keep it
 * secret: with the salt and database access, pseudonyms can be linked back to accounts.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildDataset, datasetQueries, type DatasetRows, type Row } from "../../apps/api/src/services/dataset";

const args = process.argv.slice(2);
const env = args[args.indexOf("--env") + 1];
if (!args.includes("--env") || !["staging", "production"].includes(env ?? "")) {
  console.error("Usage: DATASET_SALT=<secret> pnpm dataset:export --env staging|production");
  process.exit(1);
}
const salt = process.env.DATASET_SALT;
if (!salt || salt.length < 16) {
  console.error("Set DATASET_SALT to a secret of at least 16 characters (and reuse it for later exports).");
  process.exit(1);
}
const database = env === "production" ? "kyn-db" : "kyn-db-staging";
const root = join(import.meta.dirname, "../..");

function query(sql: string): Row[] {
  const out = execFileSync("pnpm", ["--filter", "@kyn/api", "exec", "wrangler", "d1", "execute", database, "--remote", "--env", env!, "--json", "--command", sql.replace(/\s+/g, " ")], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const parsed = JSON.parse(out) as Array<{ results: Row[] }>;
  return parsed.flatMap((r) => r.results);
}

const q = datasetQueries();
const rows: DatasetRows = { creators: query(q.creators), audience: query(q.audience), content: query(q.content), campaigns: query(q.campaigns) };
const pseudonym = (id: string) => createHash("sha256").update(`${salt}:${id}`).digest("hex").slice(0, 16);
const data = buildDataset(rows, pseudonym, new Date());
const dir = join(root, "research/datasets/pooled");
mkdirSync(dir, { recursive: true });
const file = join(dir, `kyn-dataset-${env}-${data.exportedAt.slice(0, 10)}.json`);
writeFileSync(file, JSON.stringify(data, null, 2));
console.log(`Wrote ${file}: ${data.counts.creators} creators, ${data.counts.videos} videos, ${data.counts.campaignObservations} campaign observations.`);
