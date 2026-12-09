import { describe, expect, it } from "vitest";
import { purgeExpired } from "../src/services/maintenance";
import { Client, makeApp } from "./harness";

describe("daily maintenance", () => {
  it("purges expired sessions, OAuth states and stale rate-limit rows, keeping live ones", async () => {
    const { app, sqlite, db } = await makeApp();
    const cl = new Client(app);
    expect((await cl.post("/auth/signup", { email: "dora@example.com", password: "a long enough password", name: "Dora" })).status).toBe(201);
    const uid = sqlite.exec("SELECT id FROM users")[0]!.values[0]![0] as string;

    const now = new Date("2026-12-09T12:00:00Z");
    const nowSec = Math.floor(now.getTime() / 1000);
    sqlite.run("INSERT INTO sessions (id, user_id, csrf_token, expires_at) VALUES ('old', ?, 't', '2026-01-01T00:00:00.000Z')", [uid]);
    sqlite.run("INSERT INTO oauth_states (state, user_id, code_verifier, expires_at) VALUES ('s-old', ?, 'v', '2026-12-09T11:00:00.000Z'), ('s-live', ?, 'v', '2026-12-09T12:10:00.000Z')", [uid, uid]);
    sqlite.run("INSERT INTO rate_limits (key, window_start, count) VALUES ('signup:old', ?, 3), ('signup:recent', ?, 3)", [nowSec - 3 * 86400, nowSec - 3600]);

    await purgeExpired(db, now);

    const ids = (q: string) => (sqlite.exec(q)[0]?.values ?? []).map((r) => r[0]);
    expect(ids("SELECT id FROM sessions")).not.toContain("old");
    expect(ids("SELECT count(*) FROM sessions")[0]).toBe(1); // the live sign-up session survives
    expect(ids("SELECT state FROM oauth_states")).toEqual(["s-live"]);
    expect(ids("SELECT key FROM rate_limits")).toContain("signup:recent");
    expect(ids("SELECT key FROM rate_limits")).not.toContain("signup:old");
    // The surviving session still authenticates.
    expect((await cl.get("/creators")).status).toBe(200);
  });
});
