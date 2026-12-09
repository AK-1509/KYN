import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { NICHE_VERTICAL_AFFINITY, extractRequestSchema, sponsorSubmitSchema, industryOfVertical, type ContentNiche } from "@kyn/shared";
import type { Forecast } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema } from "../db";
import { ApiError, body } from "../middleware/errors";
import { durableRateLimit } from "../middleware/security";
import { ExtractionError, extractFromUrl } from "../integrations/extract";
import { newId } from "../services/crypto";
import { forecastMany } from "../services/forecasts";
import { defaultProgram, getOwnedCreator, getVisibleSponsor, loadContacts, loadSponsorBundle, visibleSponsorFilter, type ContactRow, type ProgramRow, type SponsorRow } from "../services/workspace";

export const sponsorRoutes = new Hono<AppEnv>();

/** Query-string boolean: only "true"/"1" are true (z.coerce.boolean would treat "false" as true). */
const queryBool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1").optional();

const listSchema = z.object({
  q: z.string().max(100).optional(),
  industry: z.string().max(40).optional(),
  vertical: z.string().max(40).optional(),
  status: z.string().max(40).optional(),
  programType: z.string().max(40).optional(),
  compensation: z.string().max(40).optional(),
  market: z.string().max(6).optional(),
  verifiedOnly: queryBool,
  hasContact: queryBool,
  hasForecast: queryBool,
  creatorId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(300).default(300),
});

export function forecastSummary(f: Forecast | undefined) {
  if (!f) return null;
  return {
    status: f.status,
    family: f.family,
    conversionEvent: f.conversionEvent,
    payableEventLabel: f.payableEventLabel,
    expectedHits: f.expectedHits,
    expectedClicks: f.expectedClicks,
    expectedApproved: f.expectedApproved,
    netEarningsMinor: f.netEarningsMinor,
    conservativeNetMinor: f.scenarios.conservative?.netMinor ?? null,
    epmMinor: f.epmMinor,
    earningsStatus: f.earningsStatus,
    weakestEvidence: f.weakestEvidence,
    currency: f.currency,
    missing: f.missing,
  };
}

export function serializeSponsor(s: SponsorRow, programs: ProgramRow[], contacts: ContactRow[], f?: Forecast, extra: Record<string, unknown> = {}) {
  const own = programs.filter((p) => p.sponsorId === s.id);
  const best = defaultProgram(own);
  const sc = contacts.filter((c) => c.sponsorId === s.id);
  return {
    id: s.id,
    brandName: s.brandName,
    website: s.website,
    description: s.description,
    industry: s.industry,
    productVerticals: s.productVerticals,
    targetMarkets: s.targetMarkets,
    isUserSubmitted: s.ownerUserId != null,
    isFictional: s.isFictional,
    verifiedAt: s.verifiedAt,
    verificationMethod: s.verificationMethod,
    programStatus: best?.status ?? "prospective",
    program: best
      ? {
          id: best.id,
          name: best.name,
          programType: best.programType,
          network: best.network,
          compensationModels: best.compensationModels,
          commissionRatePct: best.commissionRatePct,
          commissionRateMaxPct: best.commissionRateMaxPct,
          payoutPerConversionMinor: best.payoutPerConversionMinor,
          currency: best.currency,
          cookieDays: best.cookieDays,
          conversionEvent: best.conversionEvent,
          isFictional: best.isFictional,
        }
      : null,
    programCount: own.length,
    contactPathway: sc[0] ? { type: sc[0].type, value: sc[0].value } : best?.applicationUrl ? { type: "creator_application", value: best.applicationUrl } : null,
    forecast: forecastSummary(f),
    ...extra,
  };
}

async function listSponsors(c: Context<AppEnv>, params: z.infer<typeof listSchema>) {
  const db = c.var.db;
  const userId = c.var.user!.id;
  const conds = [visibleSponsorFilter(userId)];
  if (params.q) {
    const term = `%${params.q.replace(/[%_]/g, "")}%`;
    conds.push(or(like(schema.sponsors.brandName, term), like(schema.sponsors.description, term), like(schema.sponsors.productVerticals, term), like(schema.sponsors.industry, term))!);
  }
  if (params.industry) conds.push(eq(schema.sponsors.industry, params.industry));
  if (params.vertical) conds.push(like(schema.sponsors.productVerticals, `%"${params.vertical.replace(/[%_"]/g, "")}"%`));
  let sponsors = await db.select().from(schema.sponsors).where(and(...conds)).orderBy(schema.sponsors.brandName).limit(params.limit).all();
  const { programs } = await loadSponsorBundle(db, sponsors.map((s) => s.id));
  const contacts = await loadContacts(db, userId, sponsors.map((s) => s.id));
  if (params.market) {
    const m = params.market.toUpperCase();
    sponsors = sponsors.filter((s) => {
      const t = (s.targetMarkets as string[]) ?? [];
      return t.length === 0 || t.includes(m) || t.includes("GLOBAL");
    });
  }
  if (params.status || params.verifiedOnly) {
    const want = params.verifiedOnly ? "verified_open" : params.status;
    sponsors = sponsors.filter((s) => defaultProgram(programs.filter((p) => p.sponsorId === s.id))?.status === want);
  }
  if (params.programType) sponsors = sponsors.filter((s) => programs.some((p) => p.sponsorId === s.id && p.programType === params.programType));
  if (params.compensation) sponsors = sponsors.filter((s) => programs.some((p) => p.sponsorId === s.id && (p.compensationModels as string[]).includes(params.compensation!)));
  if (params.hasContact) sponsors = sponsors.filter((s) => contacts.some((ct) => ct.sponsorId === s.id) || programs.some((p) => p.sponsorId === s.id && p.applicationUrl));
  let forecasts = new Map<string, Forecast>();
  if (params.creatorId) {
    const creator = await getOwnedCreator(db, userId, params.creatorId);
    forecasts = await forecastMany(db, userId, creator, sponsors, c.var.config.now?.());
  }
  if (params.hasForecast) sponsors = sponsors.filter((s) => forecasts.get(s.id)?.status !== "needs_more_data" && forecasts.has(s.id));
  const saved = params.creatorId
    ? new Set((await db.select({ s: schema.creatorHitlists.sponsorId }).from(schema.creatorHitlists).where(eq(schema.creatorHitlists.creatorId, params.creatorId)).all()).map((r) => r.s))
    : new Set<string>();
  return sponsors.map((s) => serializeSponsor(s, programs, contacts, forecasts.get(s.id), { saved: saved.has(s.id) }));
}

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

/** Recommendations: sponsors whose verticals fit the creator's niches and content, ranked by forecast. */
sponsorRoutes.post("/discovery/recommend", async (c) => {
  const { creatorId, limit } = await body(c, z.object({ creatorId: z.string().max(64), limit: z.number().int().min(1).max(30).default(8) }));
  const db = c.var.db;
  const creator = await getOwnedCreator(db, c.var.user!.id, creatorId);
  const niches = [creator.primaryNiche, ...((creator.secondaryNiches as string[]) ?? [])].filter((n): n is ContentNiche => n in NICHE_VERTICAL_AFFINITY);
  const classified = await db
    .select({ v: schema.contentClassifications.productVerticals })
    .from(schema.contentClassifications)
    .innerJoin(schema.contentRecords, eq(schema.contentRecords.id, schema.contentClassifications.contentId))
    .where(eq(schema.contentRecords.creatorId, creator.id))
    .all();
  const affinity = new Set<string>(niches.flatMap((n) => NICHE_VERTICAL_AFFINITY[n]));
  for (const row of classified) for (const v of (row.v as Array<{ label: string }>) ?? []) affinity.add(v.label);
  const all = await listSponsors(c, { creatorId, limit: 300 });
  const relevant = all.filter((s) => (s.productVerticals as string[]).some((v) => affinity.has(v)) && s.forecast && s.forecast.status !== "needs_more_data" && s.programStatus !== "unavailable");
  // Conversion families are never ranked against each other: group by family, then rank within it.
  const familyOrder = ["sales", "subscriptions", "leads", "installs"];
  const fam = (s: (typeof relevant)[number]) => {
    const i = familyOrder.indexOf(s.forecast?.family ?? "");
    return i === -1 ? familyOrder.length : i;
  };
  relevant.sort(
    (a, b) =>
      fam(a) - fam(b) ||
      (b.forecast?.expectedApproved ?? 0) - (a.forecast?.expectedApproved ?? 0) ||
      (b.forecast?.netEarningsMinor ?? -1) - (a.forecast?.netEarningsMinor ?? -1),
  );
  // Take the strongest few from each family so one family cannot crowd out the others.
  const perFamily = Math.max(2, Math.ceil(limit / 2));
  const counts = new Map<string, number>();
  const picked = relevant.filter((s) => {
    const k = s.forecast?.family ?? "other";
    const n = counts.get(k) ?? 0;
    counts.set(k, n + 1);
    return n < perFamily;
  });
  return c.json({
    sponsors: picked.slice(0, limit),
    basis: { niches, verticals: [...affinity] },
    note: "Relevance comes from your niches and content. Sponsors are grouped by conversion type (sales, subscriptions, leads, installs) and ranked only within their group, by expected approved conversions.",
  });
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
  return c.var.db.select().from(schema.sponsors).where(and(inArray(schema.sponsors.id, ids), visibleSponsorFilter(c.var.user!.id))).all();
}
