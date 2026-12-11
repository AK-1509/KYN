/**
 * API client. In the live workspace requests go to the Worker at /api with the session cookie and
 * CSRF token. In the demo workspace the same Hono API runs inside the browser against an isolated
 * sql.js database (see lib/demo.ts), so demo data can never reach a real account.
 */
export type Transport = (path: string, init: RequestInit) => Promise<Response>;

const network: Transport = (path, init) => fetch(`/api${path}`, { ...init, credentials: "same-origin" });

/** Read-only requests the browser answers itself (lib/localDiscovery.ts), to keep the Worker within its CPU budget. */
const LOCAL = /^(GET \/sponsors(\?|$)|POST \/discovery\/(search|recommend)$)/;
let discovery: typeof import("./localDiscovery") | null = null;

const liveTransport: Transport = async (path, init) => {
  const method = init.method ?? "GET";
  if (LOCAL.test(`${method} ${path}`)) {
    discovery ??= await import("./localDiscovery");
    const local = await discovery.answerLocally(path, init, network);
    if (local) return local;
  } else if (method !== "GET") {
    discovery?.invalidateDiscovery();
  }
  return network(path, init);
};

let transport: Transport = liveTransport;
let csrfToken = "";

export function restoreLiveTransport() {
  transport = liveTransport;
  csrfToken = "";
  discovery?.invalidateDiscovery();
}
export function setTransport(t: Transport) {
  transport = t;
}
export function setCsrfToken(t: string | null | undefined) {
  csrfToken = t ?? "";
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown, opts: { raw?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET" && csrfToken) headers["x-csrf-token"] = csrfToken;
  let res: Response;
  try {
    res = await transport(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "network", "Can't reach KYN right now. Check your connection and try again.");
  }
  if (opts.raw) {
    if (!res.ok) throw new ApiError(res.status, "error", `Request failed (${res.status})`);
    return (await res.text()) as T;
  }
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? "error", err?.message ?? `Something went wrong (${res.status})`, err?.details);
  }
  if (data && typeof data === "object" && "csrfToken" in data && typeof (data as { csrfToken: unknown }).csrfToken === "string") {
    csrfToken = (data as { csrfToken: string }).csrfToken;
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => request<T>("POST", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  del: <T>(path: string, body?: unknown) => request<T>("DELETE", path, body),
  text: (path: string) => request<string>("GET", path, undefined, { raw: true }),
};

export function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
