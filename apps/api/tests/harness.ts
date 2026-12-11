import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { deriveAuthKey } from "@kyn/shared";
import initSqlJs, { type Database } from "sql.js";
import { createApp } from "../src/app";
import type { AppConfig } from "../src/context";
import { applyMigrations, drizzleSqlJs } from "../src/sqljs";
import { clearBenchmarkCache } from "../src/services/workspace";

const root = resolve(import.meta.dirname, "../../..");

export function migrationSql(): string[] {
  const dir = join(root, "packages/database/migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

export function seedSql(): string {
  return readFileSync(join(root, "packages/database/seed/sponsors.sql"), "utf8");
}

export async function makeDb(): Promise<Database> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  applyMigrations(db, migrationSql());
  db.exec(seedSql());
  clearBenchmarkCache();
  return db;
}

/** A cookie-jar client against the app running on sql.js, simulating a browser session. */
export class Client {
  cookie = "";
  csrf = "";
  constructor(
    public app: ReturnType<typeof createApp>,
    public origin = "https://kyn.test",
  ) {}
  async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...extra };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookie) headers.cookie = this.cookie;
    if (this.csrf && method !== "GET") headers["x-csrf-token"] = this.csrf;
    if (method !== "GET") headers.origin = extra.origin ?? this.origin;
    const res = await this.app.request(`${this.origin}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get("set-cookie");
    if (set) {
      const m = set.match(/kyn_session=([^;]*)/);
      if (m) this.cookie = m[1] ? `kyn_session=${m[1]}` : "";
    }
    const type = res.headers.get("content-type") ?? "";
    const data = type.includes("json") ? await res.json() : await res.text();
    if (data && typeof data === "object" && "csrfToken" in data && typeof (data as { csrfToken: unknown }).csrfToken === "string") this.csrf = (data as { csrfToken: string }).csrfToken;
    return { status: res.status, data: data as any, headers: res.headers };
  }
  get(p: string) {
    return this.req("GET", p);
  }
  post(p: string, b?: unknown) {
    return this.req("POST", p, b ?? {});
  }
  patch(p: string, b: unknown) {
    return this.req("PATCH", p, b);
  }
  del(p: string, b?: unknown) {
    return this.req("DELETE", p, b);
  }
  /** Sign up as the browser does: the password is stretched client-side and only the derived key is sent. */
  async signup(email: string, password: string, name: string) {
    return this.post("/auth/signup", { email, name, authKey: await deriveAuthKey(email, password), acceptTerms: true });
  }
  async login(email: string, password: string) {
    return this.post("/auth/login", { email, authKey: await deriveAuthKey(email, password) });
  }
}

/** Counts database round trips, to check the Workers Free limit of 50 D1 queries per request. */
export const queryCounter = { count: 0, maxParams: 0 };

export async function makeApp(config: Partial<AppConfig> = {}) {
  const sqlite = await makeDb();
  const db = drizzleSqlJs(sqlite, {
    onQuery: (n) => {
      queryCounter.count++;
      queryCounter.maxParams = Math.max(queryCounter.maxParams, n);
    },
  });
  const app = createApp(() => db, { mode: "production", ...config });
  return { app, sqlite, db };
}
