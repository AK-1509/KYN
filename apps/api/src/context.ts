import type { Context } from "hono";
import type { DB } from "./db";

export type AppMode = "production" | "staging" | "development" | "demo";

export interface AppConfig {
  mode: AppMode;
  /** Development-only auth shortcut. Refused in production/staging. */
  devAuth?: boolean;
  /** 32+ byte secret used to encrypt OAuth tokens at rest (AES-GCM). */
  tokenEncryptionKey?: string;
  youtube?: { clientId: string; clientSecret: string; redirectUri: string } | null;
  /** Free YouTube Data API key for channel lookups from a link. Without it lookups use the public feed. */
  youtubeApiKey?: string | null;
  /** Fetch used for outbound requests (URL extraction, YouTube). Injected for tests. */
  fetchImpl?: typeof fetch;
  /** Fixed demo user id when mode === "demo". */
  demoUserId?: string;
  /** "Now" override for deterministic tests and the demo workspace. */
  now?: () => Date;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  csrfToken: string | null;
  isDemo: boolean;
}

export type AppEnv = {
  Variables: {
    db: DB;
    config: AppConfig;
    user: SessionUser | null;
    sessionId: string | null;
  };
};

export type AppContext = Context<AppEnv>;
