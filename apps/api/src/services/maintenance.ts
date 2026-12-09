import { lt } from "drizzle-orm";
import { runBatch, schema, type DB } from "../db";

/** Longest rate-limit window in use (signup, extract: 1 hour). Rows older than a day are inert. */
const RATE_LIMIT_RETENTION_SEC = 24 * 3600;

/**
 * Deletes rows that can no longer affect anything: expired sessions, expired OAuth states and
 * rate-limit windows long past. Run daily from the Worker's Cron Trigger. One batch = one D1 query.
 */
export async function purgeExpired(db: DB, now: Date = new Date()): Promise<void> {
  const iso = now.toISOString();
  const cutoff = Math.floor(now.getTime() / 1000) - RATE_LIMIT_RETENTION_SEC;
  const statements = [
    db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, iso)),
    db.delete(schema.oauthStates).where(lt(schema.oauthStates.expiresAt, iso)),
    db.delete(schema.rateLimits).where(lt(schema.rateLimits.windowStart, cutoff)),
  ];
  await runBatch(db, statements);
}
