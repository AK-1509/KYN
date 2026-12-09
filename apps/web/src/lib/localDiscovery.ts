/**
 * Answers sponsor listing, search and recommendation in the browser.
 *
 * Forecasting the whole catalog costs tens of milliseconds of CPU, more than a Worker on the free
 * plan may use per request (10 ms). So the live workspace computes these here instead: the public
 * catalog is a static file built from the same seed as the database, and GET /discovery/context
 * supplies the user's own sponsors, contacts and forecast inputs. The functions are the Worker's
 * own (`@kyn/api/catalog-view`), and apps/api/tests/catalog-view.test.ts checks that both paths
 * return identical results.
 *
 * Anything unexpected (an invalid request, a catalog that no longer matches the database, an error)
 * returns null, and the caller sends the request to the Worker as before.
 */
import catalogUrl from "@/generated/catalog.json?url";
import { listSchema, localList, localRecommend, recommendSchema, type DiscoveryContext, type PublicCatalog } from "@kyn/api/catalog-view";
import type { Transport } from "./api";

const CONTEXT_TTL_MS = 30_000;

let catalog: Promise<PublicCatalog | null> | null = null;
let generation = 0;
const contexts = new Map<string, { at: number; gen: number; value: Promise<DiscoveryContext | Response> }>();

/** Called on every write, sign-in and sign-out: saved flags, private sponsors or inputs may have changed. */
export function invalidateDiscovery() {
  generation++;
  contexts.clear();
}

function loadCatalog(): Promise<PublicCatalog | null> {
  catalog ??= fetch(catalogUrl)
    .then((r) => (r.ok ? (r.json() as Promise<PublicCatalog>) : null))
    .catch(() => null)
    .then((c) => {
      if (!c) catalog = null; // try again next time
      return c;
    });
  return catalog;
}

function loadContext(net: Transport, pub: PublicCatalog, creatorId: string | undefined): Promise<DiscoveryContext | Response> {
  const key = creatorId ?? "";
  const hit = contexts.get(key);
  if (hit && hit.gen === generation && Date.now() - hit.at < CONTEXT_TTL_MS) return hit.value;
  const qs = new URLSearchParams({ catalogVersion: pub.catalogVersion ?? "", catalogCount: String(pub.sponsors.length) });
  if (creatorId) qs.set("creatorId", creatorId);
  const value = net(`/discovery/context?${qs}`, { method: "GET", headers: { accept: "application/json" } }).then<DiscoveryContext | Response>((r) => (r.ok ? (r.json() as Promise<DiscoveryContext>) : r));
  const entry = { at: Date.now(), gen: generation, value };
  contexts.set(key, entry);
  value.then(
    (v) => {
      if (v instanceof Response && contexts.get(key) === entry) contexts.delete(key);
    },
    () => contexts.get(key) === entry && contexts.delete(key),
  );
  return value;
}

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });

export async function answerLocally(path: string, init: RequestInit, net: Transport): Promise<Response | null> {
  try {
    const url = new URL(path, "https://kyn.local");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : {};
    let run: (pub: PublicCatalog, ctx: DiscoveryContext) => unknown;
    let creatorId: string | undefined;
    if (method === "GET" && url.pathname === "/sponsors") {
      const p = listSchema.safeParse(Object.fromEntries(url.searchParams));
      if (!p.success) return null;
      creatorId = p.data.creatorId;
      run = (pub, ctx) => localList(pub, ctx, p.data);
    } else if (method === "POST" && url.pathname === "/discovery/search") {
      const p = listSchema.safeParse(body);
      if (!p.success) return null;
      creatorId = p.data.creatorId;
      run = (pub, ctx) => localList(pub, ctx, p.data);
    } else if (method === "POST" && url.pathname === "/discovery/recommend") {
      const p = recommendSchema.safeParse(body);
      if (!p.success) return null;
      creatorId = p.data.creatorId;
      run = (pub, ctx) => localRecommend(pub, ctx, p.data.creatorId, p.data.limit);
    } else {
      return null;
    }
    const pub = await loadCatalog();
    if (!pub) return null;
    const ctx = await loadContext(net, pub, creatorId);
    if (ctx instanceof Response) return ctx.status === 401 || ctx.status === 404 ? ctx.clone() : null;
    if (!ctx.catalog.matches || (creatorId && !ctx.creator)) return null;
    return json(run(pub, ctx));
  } catch {
    return null;
  }
}
