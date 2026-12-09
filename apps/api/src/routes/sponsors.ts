import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { extractRequestSchema, sponsorSubmitSchema, industryOfVertical } from "@kyn/shared";
import type { AppEnv } from "../context";
import { schema, inIds } from "../db";
import { ApiError, body } from "../middleware/errors";
import { durableRateLimit } from "../middleware/security";
import { ExtractionError, extractFromUrl } from "../integrations/extract";
import { newId } from "../services/crypto";
import { finishList, listSchema, recommendFrom, recommendSchema, serializeSponsor, type DiscoveryContext, type ForecastInputs, type ListParams } from "../services/catalog-view";
import { forecastContext } from "../services/forecasts";
import { getOwnedCreator, getVisibleSponsor, loadContacts, loadSponsorBundle, visibleSponsorFilter } from "../services/workspace";

export const sponsorRoutes = new Hono<AppEnv>();

export { forecastSummary, serializeSponsor } from "../services/catalog-view";

async function listSponsors(c: Context<AppEnv>, params: ListParams) {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const conds = [visibleSponsorFilter(userId)];
  if (params.q) {
    const term = `%${params.q.replace(/[%_]/g, "")}%`;
    conds.push(or(like(schema.sponsors.brandName, term), like(schema.sponsors.description, term), like(schema.sponsors.productVerticals, term), like(schema.sponsors.industry, term))!);
  }
  if (params.industry) conds.push(eq(schema.sponsors.industry, params.industry));
  if (params.vertical) conds.push(like(schema.sponsors.productVerticals, `%"${params.vertical.replace(/[%_"]/g, "")}"%`));
  const sponsors = await db.select().from(schema.sponsors).where(and(...conds)).orderBy(schema.sponsors.brandName).limit(params.limit).all();
  const ids = sponsors.map((s) => s.id);
  const [bundle, contacts] = await Promise.all([loadSponsorBundle(db, ids), loadContacts(db, userId, ids)]);
  let inputs: ForecastInputs | null = null;
  let saved = new Set<string>();
  if (params.creatorId) {
    const creator = await getOwnedCreator(db, userId, params.creatorId);
    const [ctx, hits] = await Promise.all([
      forecastContext(db, userId, creator),
      db.select({ s: schema.creatorHitlists.sponsorId }).from(schema.creatorHitlists).where(eq(schema.creatorHitlists.creatorId, creator.id)).all(),
    ]);
    inputs = { ...ctx, campaignAssumptions: creator.campaignAssumptions };
    saved = new Set(hits.map((r) => r.s));
  }
  return finishList(sponsors, { ...bundle, contacts }, params, inputs, saved, c.var.config.now?.());
}

/* The web app answers the next three routes in the browser (lib/localDiscovery.ts) with the same
   functions, using GET /discovery/context. They stay here for the demo, for other clients, and as
   the fallback when the browser's catalog does not match the database. */

sponsorRoutes.get("/sponsors", async (c) => {
  const params = listSchema.parse(c.req.query());
  const items = await listSponsors(c, params);
  return c.json({ sponsors: items, total: items.length });
});

sponsorRoutes.post("/discovery/search", async (c) => {
  const params = await body(c, listSchema);
  const items = await listSponsors(c, params);
  return c.json({ sponsors: items, total: items.length });
});

async function contentVerticals(c: Context<AppEnv>, creatorId: string): Promise<string[]> {
  const classified = await c.var.db
    .select({ v: schema.contentClassifications.productVerticals })
    .from(schema.contentClassifications)
    .innerJoin(schema.contentRecords, eq(schema.contentRecords.id, schema.contentClassifications.contentId))
    .where(eq(schema.contentRecords.creatorId, creatorId))
    .all();
  const out = new Set<string>();
  for (const row of classified) for (const v of (row.v as Array<{ label: string }>) ?? []) out.add(v.label);
  return [...out];
}

/** Recommendations: sponsors whose verticals fit the creator's niches and content, ranked by forecast. */
sponsorRoutes.post("/discovery/recommend", async (c) => {
  const { creatorId, limit } = await body(c, recommendSchema);
  const creator = await getOwnedCreator(c.var.db, c.var.user!.id, creatorId);
  const [verticals, all] = await Promise.all([contentVerticals(c, creator.id), listSponsors(c, { creatorId, limit: 300 })]);
  return c.json(recommendFrom(all, { primaryNiche: creator.primaryNiche, secondaryNiches: creator.secondaryNiches, contentVerticals: verticals }, limit));
});

/**
 * What the browser needs to list, search and recommend sponsors itself: the user's own sponsors and
 * contacts, whether its static public catalog still matches the database, and (with a creator) the
 * forecast inputs. Only reads; the CPU-heavy forecasting then happens in the browser.
 */
sponsorRoutes.get("/discovery/context", async (c) => {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const q = z.object({ creatorId: z.string().max(64).optional(), catalogVersion: z.string().max(64).optional(), catalogCount: z.coerce.number().int().min(0).optional() }).parse(c.req.query());
  const [ownSponsors, ownContacts, pub] = await Promise.all([
    db.select().from(schema.sponsors).where(eq(schema.sponsors.ownerUserId, userId)).all(),
    db.select().from(schema.sponsorContacts).where(eq(schema.sponsorContacts.ownerUserId, userId)).all(),
    db
      .select({ total: sql<number>`count(*)`, matching: sql<number>`coalesce(sum(${schema.sponsors.catalogVersion} = ${q.catalogVersion ?? ""}), 0)` })
      .from(schema.sponsors)
      .where(isNull(schema.sponsors.ownerUserId))
      .get(),
  ]);
  const bundle = await loadSponsorBundle(db, ownSponsors.map((s) => s.id));
  let creator: DiscoveryContext["creator"] = null;
  if (q.creatorId) {
    const row = await getOwnedCreator(db, userId, q.creatorId);
    const [ctx, hits, verticals] = await Promise.all([
      forecastContext(db, userId, row),
      db.select({ s: schema.creatorHitlists.sponsorId }).from(schema.creatorHitlists).where(eq(schema.creatorHitlists.creatorId, row.id)).all(),
      contentVerticals(c, row.id),
    ]);
    creator = {
      ...ctx,
      campaignAssumptions: row.campaignAssumptions,
      primaryNiche: row.primaryNiche,
      secondaryNiches: row.secondaryNiches,
      contentVerticals: verticals,
      savedSponsorIds: hits.map((h) => h.s),
    };
  }
  const total = Number(pub?.total ?? 0);
  const payload: DiscoveryContext = {
    catalog: { version: q.catalogVersion ?? null, publicCount: total, matches: q.catalogVersion != null && total === q.catalogCount && Number(pub?.matching ?? 0) === total },
    own: { sponsors: ownSponsors, ...bundle, contacts: ownContacts },
    creator,
  };
  c.header("cache-control", "private, no-store");
  return c.json(payload);
});

sponsorRoutes.get("/sponsors/recent", async (c) => {
  const db = c.var.db;
  const rows = await db.select().from(schema.sponsors).where(visibleSponsorFilter(c.var.user!.id)).orderBy(desc(schema.sponsors.verifiedAt)).limit(8).all();
  const { programs } = await loadSponsorBundle(db, rows.map((r) => r.id));
  const contacts = await loadContacts(db, c.var.user!.id, rows.map((r) => r.id));
  return c.json({ sponsors: rows.map((s) => serializeSponsor(s, programs, contacts)) });
});

sponsorRoutes.get("/sponsors/:id", async (c) => {
  const db = c.var.db;
  const s = await getVisibleSponsor(db, c.var.user!.id, c.req.param("id"));
  const [{ programs, products }, contacts, sources] = await Promise.all([
    loadSponsorBundle(db, [s.id]),
    loadContacts(db, c.var.user!.id, [s.id]),
    db.select().from(schema.sponsorSources).where(eq(schema.sponsorSources.sponsorId, s.id)).all(),
  ]);
  return c.json({ sponsor: { ...serializeSponsor(s, programs, contacts), notes: s.notes }, programs, products, contacts, sources });
});

sponsorRoutes.get("/sponsors/:id/programs", async (c) => {
  const s = await getVisibleSponsor(c.var.db, c.var.user!.id, c.req.param("id"));
  const { programs } = await loadSponsorBundle(c.var.db, [s.id]);
  return c.json({ programs });
});

sponsorRoutes.get("/sponsors/:id/contacts", async (c) => {
  const s = await getVisibleSponsor(c.var.db, c.var.user!.id, c.req.param("id"));
  const contacts = await loadContacts(c.var.db, c.var.user!.id, [s.id]);
  const { programs } = await loadSponsorBundle(c.var.db, [s.id]);
  const applicationLinks = programs.filter((p) => p.applicationUrl).map((p) => ({ type: "creator_application", value: p.applicationUrl!, sourceUrl: p.programUrl, program: p.name }));
  return c.json({ contacts, applicationLinks, policy: "KYN lists only official application pages and publicly published business contacts. Personal email addresses are never guessed." });
});

/** Manually add a sponsor that isn't in the catalog. Private to the submitting user. */
sponsorRoutes.post("/sponsors/submit", async (c) => {
  const b = await body(c, sponsorSubmitSchema);
  const db = c.var.db;
  const userId = c.var.user!.id;
  const count = await db.select({ n: sql<number>`count(*)` }).from(schema.sponsors).where(eq(schema.sponsors.ownerUserId, userId)).get();
  if ((count?.n ?? 0) >= 200) throw new ApiError(400, "limit", "You've reached the limit of 200 custom sponsors");
  const id = newId("us_");
  const industry = b.industry ?? industryOfVertical(b.productVertical) ?? null;
  await db.insert(schema.sponsors).values({
    id,
    brandName: b.brandName,
    website: b.website ?? null,
    description: b.description ?? null,
    industry,
    productVerticals: [b.productVertical],
    targetMarkets: b.targetMarkets.map((m) => m.toUpperCase()),
    ownerUserId: userId,
    verificationMethod: "user_submitted",
    notes: b.notes ?? null,
  });
  const pid = `${id}--program`;
  await db.insert(schema.sponsorPrograms).values({
    id: pid,
    sponsorId: id,
    name: `${b.brandName} offer`,
    programType: b.guaranteedFeeMinor ? "sponsorship" : "affiliate",
    status: "prospective",
    programUrl: b.programUrl ?? null,
    applicationUrl: b.programUrl ?? null,
    compensationModels: b.compensationModels,
    commissionRatePct: b.commissionPct ?? null,
    payoutPerConversionMinor: b.payoutPerConversionMinor ?? null,
    offeredFeeMinor: b.guaranteedFeeMinor ?? null,
    currency: b.currency,
    cookieDays: b.cookieDays ?? null,
    conversionEvent: b.conversionEvent,
    termsExcerpt: b.notes ?? null,
    termsSourceUrl: b.programUrl ?? null,
  });
  if (b.priceMinMinor != null)
    await db.insert(schema.sponsorProducts).values({ id: `${id}--prod`, sponsorId: id, name: b.brandName, vertical: b.productVertical, priceMinMinor: b.priceMinMinor, priceMaxMinor: b.priceMaxMinor ?? b.priceMinMinor, currency: b.currency, sourceUrl: b.programUrl ?? null });
  if (b.contactEmail) await db.insert(schema.sponsorContacts).values({ id: newId("sc_"), sponsorId: id, ownerUserId: userId, type: "creator_provided", value: b.contactEmail, verifiedAt: new Date().toISOString() });
  if (b.contactUrl) await db.insert(schema.sponsorContacts).values({ id: newId("sc_"), sponsorId: id, ownerUserId: userId, type: "creator_provided", value: b.contactUrl, verifiedAt: new Date().toISOString() });
  if (b.website || b.programUrl) await db.insert(schema.sponsorSources).values({ id: newId("ss_"), sponsorId: id, url: (b.programUrl ?? b.website)!, title: "Submitted by you", kind: "user_submitted", accessedAt: new Date().toISOString() });
  return c.json({ sponsorId: id, programId: pid }, 201);
});

sponsorRoutes.post("/sponsors/extract", async (c) => {
  await durableRateLimit(c, "extract", 30, 3600);
  const { url } = await body(c, extractRequestSchema);
  if (c.var.config.mode === "demo") throw new ApiError(400, "demo", "Reading external pages is disabled in the demo. Enter the terms manually.");
  try {
    const meta = await extractFromUrl(url, c.var.config.fetchImpl ?? fetch);
    return c.json({ metadata: meta });
  } catch (e) {
    if (e instanceof ExtractionError) throw new ApiError(422, "extraction_failed", e.message);
    throw e;
  }
});

/** User-submitted sponsors can be deleted by their owner. */
sponsorRoutes.delete("/sponsors/:id", async (c) => {
  const s = await c.var.db.select().from(schema.sponsors).where(and(eq(schema.sponsors.id, c.req.param("id")), eq(schema.sponsors.ownerUserId, c.var.user!.id))).get();
  if (!s) throw new ApiError(404, "not_found", "Sponsor not found");
  await c.var.db.delete(schema.sponsors).where(eq(schema.sponsors.id, s.id));
  return c.json({ ok: true });
});

export async function sponsorsByIds(c: { var: AppEnv["Variables"] }, ids: string[]) {
  if (!ids.length) return [];
  return c.var.db.select().from(schema.sponsors).where(and(inIds(schema.sponsors.id, ids), visibleSponsorFilter(c.var.user!.id))).all();
}
