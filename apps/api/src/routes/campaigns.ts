import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { campaignCreateSchema, historyImportSchema, industryOfVertical, observationSchema, sumMoney, verticalLabel, webUrl, type Assumptions, type ConversionFamily, type HistoryDeal } from "@kyn/shared";
import { brandSlug, leaveOneOutBacktest, type Forecast } from "@kyn/intelligence";
import type { AppEnv } from "../context";
import { schema, inIds, runRawBatch } from "../db";
import { ApiError, body, notFound } from "../middleware/errors";
import { newId } from "../services/crypto";
import { forecastFor, getOwnedSnapshot, saveSnapshot } from "../services/forecasts";
import { getOwnedCreator, getVisibleSponsor, loadOutcomes, visibleSponsorFilter } from "../services/workspace";
import { recalculateHitlist } from "./forecasts";

export const campaignRoutes = new Hono<AppEnv>();
type Ctx = { var: AppEnv["Variables"] };
type Obs = typeof schema.campaignObservations.$inferSelect;
type Camp = typeof schema.campaigns.$inferSelect;

async function ownedCampaign(c: Ctx, id: string) {
  const row = await c.var.db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.userId, c.var.user!.id))).get();
  if (!row) throw notFound("Campaign");
  return row;
}

/** Derived commercial metrics from the latest cumulative observation. */
export function campaignMetrics(camp: Camp, latest: Obs | undefined) {
  if (!latest) return null;
  const approved = latest.approvedConversions ?? (latest.sales != null ? Math.max(0, latest.sales - (latest.refunds ?? 0)) : null);
  const perf =
    latest.commissionsMinor ??
    (approved != null && camp.payoutPerConversionMinor != null
      ? approved * camp.payoutPerConversionMinor
      : approved != null && camp.commissionPct != null && latest.merchantRevenueMinor != null
        ? Math.round((latest.merchantRevenueMinor * camp.commissionPct) / 100)
        : null);
  const guaranteed = latest.guaranteedCompensationMinor ?? camp.guaranteedFeeMinor;
  const costs = latest.campaignCostsMinor ?? camp.campaignCostsMinor;
  const gross = perf == null && guaranteed === 0 ? null : (perf ?? 0) + guaranteed;
  const net = gross == null ? null : gross - costs;
  const hits = latest.hits;
  const clicks = latest.outboundClicks;
  return {
    hits,
    clicks,
    leads: latest.leads,
    sales: latest.sales,
    approved,
    refunds: latest.refunds,
    performanceEarningsMinor: perf,
    guaranteedMinor: guaranteed,
    costsMinor: costs,
    grossMinor: gross,
    netMinor: net,
    ctr: hits && clicks != null ? clicks / hits : null,
    cvr: clicks && latest.sales != null ? latest.sales / clicks : clicks && approved != null ? approved / clicks : null,
    approvalRate: latest.sales && approved != null ? approved / latest.sales : null,
    epcMinor: net != null && clicks ? net / clicks : null,
    epmMinor: net != null && hits ? (net / hits) * 1000 : null,
    maturity: latest.maturity,
    observedAt: latest.observedAt,
    currency: camp.currency,
  };
}

campaignRoutes.get("/campaigns", async (c) => {
  const db = c.var.db;
  const creatorId = c.req.query("creatorId");
  const conds = [eq(schema.campaigns.userId, c.var.user!.id)];
  if (creatorId) conds.push(eq(schema.campaigns.creatorId, creatorId));
  const camps = await db.select().from(schema.campaigns).where(and(...conds)).orderBy(desc(schema.campaigns.createdAt)).all();
  const obs = camps.length ? await db.select().from(schema.campaignObservations).where(inIds(schema.campaignObservations.campaignId, camps.map((x) => x.id))).orderBy(desc(schema.campaignObservations.observedAt), desc(schema.campaignObservations.createdAt)).all() : [];
  const sponsors = camps.length ? await db.select({ id: schema.sponsors.id, brandName: schema.sponsors.brandName, v: schema.sponsors.productVerticals, isFictional: schema.sponsors.isFictional }).from(schema.sponsors).where(inIds(schema.sponsors.id, camps.map((x) => x.sponsorId))).all() : [];
  const fids = camps.map((x) => x.originalForecastId).filter((x): x is string => !!x);
  const originals = fids.length
    ? await db
        .select({ id: schema.forecastSnapshots.id, expectedApproved: schema.forecastSnapshots.expectedApproved, netEarningsMinor: schema.forecastSnapshots.netEarningsMinor, currency: schema.forecastSnapshots.currency, createdAt: schema.forecastSnapshots.createdAt })
        .from(schema.forecastSnapshots)
        .where(and(eq(schema.forecastSnapshots.userId, c.var.user!.id), inIds(schema.forecastSnapshots.id, fids)))
        .all()
    : [];
  return c.json({
    campaigns: camps.map((camp) => ({
      ...camp,
      isFictional: !!sponsors.find((s) => s.id === camp.sponsorId)?.isFictional,
      originalForecast: originals.find((o) => o.id === camp.originalForecastId) ?? null,
      brandName: sponsors.find((s) => s.id === camp.sponsorId)?.brandName ?? "",
      vertical: ((sponsors.find((s) => s.id === camp.sponsorId)?.v as string[]) ?? [])[0] ?? null,
      metrics: campaignMetrics(camp, obs.find((o) => o.campaignId === camp.id)),
    })),
  });
});

/**
 * The creator's own rates, per conversion family (never pooled across families), from mature
 * results only, and their own fee per thousand views from deals with a fee and recorded views.
 * Each rate pools counts only from campaigns that report both its numerator and denominator.
 */
async function yourNumbers(db: AppEnv["Variables"]["db"], userId: string, creatorId: string, rows: Array<{ camp: Camp; m: ReturnType<typeof campaignMetrics> }>) {
  const outcomes = (await loadOutcomes(db, userId, creatorId)).filter((o) => o.mature);
  const pool = (pairs: Array<[number | null, number | null]>) => {
    let k = 0;
    let n = 0;
    let campaigns = 0;
    for (const [a, b] of pairs)
      if (a != null && b != null && b > 0 && a <= b) {
        k += a;
        n += b;
        campaigns++;
      }
    return { rate: n ? k / n : null, k, n, campaigns };
  };
  const families = (["sales", "subscriptions", "leads", "installs"] as const)
    .map((family) => {
      const os = outcomes.filter((o) => o.family === family);
      return {
        family,
        campaigns: os.length,
        ctr: pool(os.map((o) => [o.clicks, o.hits])),
        conversion: pool(os.map((o) => [o.conversions, o.clicks])),
        approval: pool(os.map((o) => [o.approved, o.secondaryConversions ?? o.conversions])),
      };
    })
    .filter((f) => f.campaigns > 0);
  const cpm = new Map<string, number[]>();
  for (const r of rows)
    if (r.camp.guaranteedFeeMinor > 0 && r.m?.hits) {
      const list = cpm.get(r.camp.currency) ?? [];
      list.push((r.camp.guaranteedFeeMinor / r.m.hits) * 1000);
      cpm.set(r.camp.currency, list);
    }
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const mid = s.length >> 1;
    return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  };
  return {
    families,
    feePerThousandViews: [...cpm.entries()].map(([currency, xs]) => ({ currency, medianMinor: Math.round(median(xs)), low: Math.round(Math.min(...xs)), high: Math.round(Math.max(...xs)), deals: xs.length })),
  };
}

campaignRoutes.get("/campaigns/summary", async (c) => {
  const db = c.var.db;
  const creatorId = c.req.query("creatorId");
  const conds = [eq(schema.campaigns.userId, c.var.user!.id)];
  if (creatorId) conds.push(eq(schema.campaigns.creatorId, creatorId));
  const camps = await db.select().from(schema.campaigns).where(and(...conds)).all();
  const obs = camps.length ? await db.select().from(schema.campaignObservations).where(inIds(schema.campaignObservations.campaignId, camps.map((x) => x.id))).orderBy(asc(schema.campaignObservations.observedAt)).all() : [];
  const sponsors = camps.length ? await db.select().from(schema.sponsors).where(inIds(schema.sponsors.id, camps.map((x) => x.sponsorId))).all() : [];
  const rows = camps.map((camp) => {
    const latest = [...obs].reverse().find((o) => o.campaignId === camp.id);
    const s = sponsors.find((x) => x.id === camp.sponsorId);
    return { camp, m: campaignMetrics(camp, latest), brand: s?.brandName ?? "", vertical: ((s?.productVerticals as string[]) ?? [])[0] ?? "unknown" };
  });
  const withM = rows.filter((r) => r.m);
  const earnings = sumMoney(withM.filter((r) => r.m!.netMinor != null).map((r) => ({ amountMinor: r.m!.netMinor!, currency: r.camp.currency })));
  const bySponsor = withM.map((r) => ({ campaignId: r.camp.id, brandName: r.brand, approved: r.m!.approved, netMinor: r.m!.netMinor, currency: r.camp.currency, ctr: r.m!.ctr, cvr: r.m!.cvr }));
  const byCat = new Map<string, { vertical: string; label: string; approved: number; clicks: number; hits: number; campaigns: number }>();
  for (const r of withM) {
    const cur = byCat.get(r.vertical) ?? { vertical: r.vertical, label: verticalLabel(r.vertical), approved: 0, clicks: 0, hits: 0, campaigns: 0 };
    cur.approved += r.m!.approved ?? 0;
    cur.clicks += r.m!.clicks ?? 0;
    cur.hits += r.m!.hits ?? 0;
    cur.campaigns++;
    byCat.set(r.vertical, cur);
  }
  // Cumulative earnings over time (latest observation per campaign, by publish/observed date), per currency.
  const timeline = withM
    .filter((r) => r.m!.netMinor != null)
    .map((r) => ({ date: (r.camp.publishedAt ?? r.m!.observedAt).slice(0, 10), netMinor: r.m!.netMinor!, approved: r.m!.approved ?? 0, currency: r.camp.currency, brand: r.brand }))
    .sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0;
  let cumApproved = 0;
  const primaryCurrency = earnings[0]?.currency ?? "USD";
  const cumulative = timeline.filter((t) => t.currency === primaryCurrency).map((t) => ({ date: t.date, brand: t.brand, cumulativeNetMinor: (cum += t.netMinor), cumulativeApproved: (cumApproved += t.approved) }));
  return c.json({
    yourNumbers: creatorId ? await yourNumbers(db, c.var.user!.id, creatorId, rows) : null,
    totals: {
      campaigns: camps.length,
      active: camps.filter((x) => x.status === "active").length,
      completed: camps.filter((x) => x.status === "completed").length,
      hits: withM.reduce((s, r) => s + (r.m!.hits ?? 0), 0),
      clicks: withM.reduce((s, r) => s + (r.m!.clicks ?? 0), 0),
      leads: withM.reduce((s, r) => s + (r.m!.leads ?? 0), 0),
      sales: withM.reduce((s, r) => s + (r.m!.sales ?? 0), 0),
      approved: withM.reduce((s, r) => s + (r.m!.approved ?? 0), 0),
      earningsByCurrency: earnings,
    },
    bySponsor,
    byCategory: [...byCat.values()].map((x) => ({ ...x, ctr: x.hits ? x.clicks / x.hits : null, cvr: x.clicks ? x.approved / x.clicks : null })),
    cumulative,
    cumulativeCurrency: primaryCurrency,
  });
});

campaignRoutes.post("/campaigns", async (c) => {
  const b = await body(c, campaignCreateSchema.extend({ creatorId: z.string().optional() }));
  const db = c.var.db;
  const userId = c.var.user!.id;
  let creatorId = b.creatorId;
  let opp = null;
  if (b.opportunityId) {
    opp = await db.select().from(schema.outreachOpportunities).where(and(eq(schema.outreachOpportunities.id, b.opportunityId), eq(schema.outreachOpportunities.userId, userId))).get();
    if (!opp) throw notFound("Opportunity");
    const dup = await db.select({ id: schema.campaigns.id }).from(schema.campaigns).where(eq(schema.campaigns.opportunityId, opp.id)).get();
    if (dup) throw new ApiError(409, "exists", "A campaign already exists for this opportunity");
    creatorId = opp.creatorId;
  }
  const creator = await getOwnedCreator(db, userId, creatorId);
  const sponsor = await getVisibleSponsor(db, userId, opp?.sponsorId ?? b.sponsorId);
  // Agreed terms flow from the opportunity when present.
  const fee = opp?.agreedGuaranteedFeeMinor ?? b.guaranteedFeeMinor;
  const pct = opp?.agreedCommissionPct ?? b.commissionPct ?? null;
  const payout = opp?.agreedPayoutMinor ?? b.payoutPerConversionMinor ?? null;
  const assumptions: Partial<Assumptions> = { guaranteedFeeMinor: fee, campaignCostsMinor: b.campaignCostsMinor, currency: opp?.agreedCurrency ?? b.currency, windowDays: b.measurementWindowDays };
  if (pct != null) assumptions.commissionPct = pct;
  if (payout != null) assumptions.payoutPerConversionMinor = payout;
  // Immutable original forecast under the agreed terms; preserved forever for forecast-vs-actual.
  const { forecast } = await forecastFor(db, userId, creator, sponsor.id, { programId: opp?.programId ?? b.programId, assumptions, now: c.var.config.now?.() });
  const originalId = b.forecastId && (await getOwnedSnapshot(db, userId, b.forecastId)) ? b.forecastId : await saveSnapshot(db, userId, creator, forecast, "campaign_original", "Original campaign forecast");
  const id = newId("cp_");
  await db.insert(schema.campaigns).values({
    id,
    userId,
    creatorId: creator.id,
    opportunityId: opp?.id ?? null,
    sponsorId: sponsor.id,
    programId: opp?.programId ?? b.programId ?? forecast.programId,
    name: b.name ?? `${sponsor.brandName} campaign`,
    product: b.product ?? null,
    funnelType: forecast.funnelType === "fixed_fee" || forecast.funnelType === "hybrid" ? forecast.funnelType : b.funnelType ?? forecast.funnelType,
    contentUrl: b.contentUrl ?? null,
    publishedAt: b.publishedAt ?? null,
    measurementWindowDays: b.measurementWindowDays,
    guaranteedFeeMinor: fee,
    commissionPct: pct,
    payoutPerConversionMinor: payout,
    campaignCostsMinor: b.campaignCostsMinor,
    currency: b.currency,
    originalForecastId: originalId,
    status: "active",
  });
  if (opp) await db.update(schema.outreachOpportunities).set({ stage: "campaign_active", updatedAt: new Date().toISOString() }).where(eq(schema.outreachOpportunities.id, opp.id));
  return c.json({ id, originalForecastId: originalId }, 201);
});

campaignRoutes.get("/campaigns/:id", async (c) => {
  const camp = await ownedCampaign(c, c.req.param("id"));
  const db = c.var.db;
  const [obs, sponsor, original] = await Promise.all([
    db.select().from(schema.campaignObservations).where(eq(schema.campaignObservations.campaignId, camp.id)).orderBy(asc(schema.campaignObservations.observedAt), asc(schema.campaignObservations.createdAt)).all(),
    db.select().from(schema.sponsors).where(eq(schema.sponsors.id, camp.sponsorId)).get(),
    camp.originalForecastId ? getOwnedSnapshot(db, c.var.user!.id, camp.originalForecastId) : Promise.resolve(null),
  ]);
  const metrics = campaignMetrics(camp, obs[obs.length - 1]);
  const f = original?.result as unknown as Forecast | undefined;
  const comparison = f && metrics
    ? [
        { key: "hits", label: "Hits", forecast: f.expectedHits, actual: metrics.hits },
        { key: "clicks", label: "Outbound clicks", forecast: f.expectedClicks, actual: metrics.clicks },
        { key: "approved", label: `Approved ${f.payableEventLabel.replace(/^approved /, "")}`, forecast: f.expectedApproved, actual: metrics.approved },
        { key: "net", label: "Net earnings", forecast: f.netEarningsMinor, actual: metrics.netMinor, money: true },
      ]
    : [];
  return c.json({ campaign: camp, sponsor, observations: obs, metrics, originalForecast: original ?? null, comparison });
});

campaignRoutes.patch("/campaigns/:id", async (c) => {
  const camp = await ownedCampaign(c, c.req.param("id"));
  const b = await body(c, z.object({ status: z.enum(["active", "completed"]).optional(), contentUrl: webUrl().max(500).nullable().optional(), publishedAt: z.string().max(40).nullable().optional(), name: z.string().max(200).optional() }));
  await c.var.db.update(schema.campaigns).set(b).where(eq(schema.campaigns.id, camp.id));
  if (b.status === "completed" && camp.opportunityId) await c.var.db.update(schema.outreachOpportunities).set({ stage: "completed" }).where(eq(schema.outreachOpportunities.id, camp.opportunityId));
  return c.json({ ok: true });
});

function validateObservation(o: z.infer<typeof observationSchema>): string[] {
  const errs: string[] = [];
  if (o.outboundClicks != null && o.hits != null && o.outboundClicks > o.hits) errs.push("Outbound clicks can't exceed hits.");
  if (o.sales != null && o.outboundClicks != null && o.sales > o.outboundClicks && o.attributionMethod === "affiliate_link") errs.push("Link-attributed sales can't exceed outbound clicks. Promo-code sales can, so change the attribution method if that's how they were tracked.");
  if (o.approvedConversions != null && o.sales != null && o.approvedConversions > o.sales) errs.push("Approved conversions can't exceed sales.");
  if (o.refunds != null && o.sales != null && o.refunds > o.sales) errs.push("Refunds can't exceed sales.");
  return errs;
}

/** Feedback loop (spec §18): validate, store, recalibrate comparable forecasts, refresh hitlist, explain changes. */
async function recordObservation(c: Ctx, camp: Camp, o: z.infer<typeof observationSchema>, batchId: string | null) {
  const errs = validateObservation(o);
  if (errs.length) throw new ApiError(400, "invalid_observation", errs.join(" "), errs);
  const id = newId("ob_");
  await c.var.db.insert(schema.campaignObservations).values({
    id,
    campaignId: camp.id,
    userId: c.var.user!.id,
    observedAt: o.observedAt ? new Date(o.observedAt).toISOString() : (c.var.config.now?.() ?? new Date()).toISOString(),
    hits: o.hits ?? null,
    qualifiedExposures: o.qualifiedExposures ?? null,
    outboundClicks: o.outboundClicks ?? null,
    leads: o.leads ?? null,
    sales: o.sales ?? null,
    approvedConversions: o.approvedConversions ?? null,
    merchantRevenueMinor: o.merchantRevenueMinor ?? null,
    commissionsMinor: o.commissionsMinor ?? null,
    refunds: o.refunds ?? null,
    guaranteedCompensationMinor: o.guaranteedCompensationMinor ?? null,
    campaignCostsMinor: o.campaignCostsMinor ?? null,
    attributionMethod: o.attributionMethod,
    maturity: o.maturity,
    dataSource: o.dataSource,
    importBatchId: batchId,
    notes: o.notes ?? null,
  });
  let recalibration = null;
  if (o.maturity === "mature") {
    recalibration = await recalculateHitlist(c, camp.creatorId);
    await c.var.db.update(schema.campaigns).set({ appliedToForecastsAt: new Date().toISOString() }).where(eq(schema.campaigns.id, camp.id));
  }
  return { id, recalibration, note: o.maturity === "mature" ? "Mature results were used to update your forecasts." : "In-progress results are stored but don't update forecasts until you mark them mature." };
}

campaignRoutes.post("/campaigns/:id/observations", async (c) => {
  const camp = await ownedCampaign(c, c.req.param("id"));
  const o = await body(c, observationSchema);
  return c.json(await recordObservation(c, camp, o, null), 201);
});

/**
 * CSV import of campaign results. Rows are parsed client-side (Papa Parse) and posted as JSON.
 * `rowsAre: "daily"` (default) sums per-period rows into one cumulative observation;
 * `rowsAre: "running_total"` takes the latest row (by date when present, else the last row),
 * so files of running totals are never double counted.
 */
const importSchema = z.object({
  campaignId: z.string(),
  filename: z.string().max(200).optional(),
  rows: z.array(observationSchema.pick({ observedAt: true, hits: true, outboundClicks: true, leads: true, sales: true, approvedConversions: true, merchantRevenueMinor: true, commissionsMinor: true, refunds: true })).min(1).max(5000),
  rowsAre: z.enum(["daily", "running_total"]).default("daily"),
  rejected: z.array(z.string().max(300)).max(5000).default([]),
  maturity: z.enum(["in_progress", "mature"]).default("mature"),
  attributionMethod: observationSchema.shape.attributionMethod,
});

campaignRoutes.post("/campaigns/import", async (c) => {
  const b = await body(c, importSchema);
  const camp = await ownedCampaign(c, b.campaignId);
  type Row = (typeof b.rows)[number];
  type NumKey = Exclude<keyof Row, "observedAt">;
  const dated = b.rows.filter((r) => r.observedAt && !Number.isNaN(Date.parse(r.observedAt)));
  const latestDate = dated.length ? dated.map((r) => r.observedAt!).sort((x, y) => Date.parse(x) - Date.parse(y)).at(-1)! : undefined;
  const lastRow = latestDate ? dated.filter((r) => r.observedAt === latestDate).at(-1)! : b.rows.at(-1)!;
  const sum = (k: NumKey) => {
    if (b.rowsAre === "running_total") return lastRow[k] ?? null;
    const vals = b.rows.map((r) => r[k]).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
  };
  const batchId = newId("ib_");
  await c.var.db.insert(schema.importBatches).values({ id: batchId, userId: c.var.user!.id, creatorId: camp.creatorId, kind: "campaign", filename: b.filename ?? null, rowCount: b.rows.length + b.rejected.length, accepted: b.rows.length, rejected: b.rejected.length, errors: b.rejected.slice(0, 50) });
  const o = observationSchema.parse({
    hits: sum("hits"),
    outboundClicks: sum("outboundClicks"),
    leads: sum("leads"),
    sales: sum("sales"),
    approvedConversions: sum("approvedConversions"),
    merchantRevenueMinor: sum("merchantRevenueMinor"),
    commissionsMinor: sum("commissionsMinor"),
    refunds: sum("refunds"),
    ...(latestDate ? { observedAt: latestDate } : {}),
    maturity: b.maturity,
    attributionMethod: b.attributionMethod,
    dataSource: "csv_import",
    notes: `Imported ${b.rows.length} rows${b.filename ? ` from ${b.filename}` : ""} (${b.rowsAre === "running_total" ? "latest running total" : "rows summed"})`,
  });
  return c.json({ ...(await recordObservation(c, camp, o, batchId)), rowsImported: b.rows.length, rowsRejected: b.rejected.length }, 201);
});

/* ------------------------- Past sponsorships ------------------------- */

const FUNNEL_OF: Record<ConversionFamily, "direct_sale" | "lead_generation" | "subscription" | "app_install"> = { sales: "direct_sale", leads: "lead_generation", subscriptions: "subscription", installs: "app_install" };
const EVENT_OF: Record<ConversionFamily, string> = { sales: "purchase", leads: "lead", subscriptions: "trial", installs: "install" };
const DAY_MS = 86_400_000;

/**
 * The observation a past deal implies. Families map to the stored columns the way loadOutcomes
 * reads them back: subscriptions keep trials in `leads` and paid conversions in `sales`; installs
 * are stored in `sales`.
 */
function historyObservation(d: HistoryDeal) {
  const first = d.family === "leads" ? { leads: d.leads ?? null, sales: null } : d.family === "subscriptions" ? { leads: d.trials ?? null, sales: d.sales ?? null } : d.family === "installs" ? { leads: null, sales: d.installs ?? null } : { leads: null, sales: d.sales ?? null };
  return observationSchema.parse({
    hits: d.views ?? null,
    outboundClicks: d.clicks ?? null,
    ...first,
    approvedConversions: d.approved ?? null,
    refunds: d.refunds ?? null,
    merchantRevenueMinor: d.revenueMinor ?? null,
    commissionsMinor: d.commissionsMinor ?? null,
    attributionMethod: d.attribution,
    maturity: d.maturity,
    dataSource: "file_import",
    notes: d.notes ?? null,
  });
}

/**
 * Bulk import of past sponsorships the creator confirmed after their files were read in the
 * browser. Each deal becomes a completed campaign (no original forecast: it happened before
 * KYN) with one observation. Brands are matched to visible sponsors by id or name; unknown
 * brands become private sponsors. Rows already imported (same sponsor and day) are skipped.
 * Everything is written in one batch, then forecasts are recalculated once.
 */
campaignRoutes.post("/campaigns/history", async (c) => {
  const b = await body(c, historyImportSchema);
  const db = c.var.db;
  const userId = c.var.user!.id;
  const creator = await getOwnedCreator(db, userId, b.creatorId);
  const [visible, ownCount, existing] = await Promise.all([
    db.select({ id: schema.sponsors.id, name: schema.sponsors.brandName, owner: schema.sponsors.ownerUserId }).from(schema.sponsors).where(visibleSponsorFilter(userId)).all(),
    db.select({ n: sql<number>`count(*)` }).from(schema.sponsors).where(eq(schema.sponsors.ownerUserId, userId)).get(),
    db.select({ sponsorId: schema.campaigns.sponsorId, publishedAt: schema.campaigns.publishedAt, name: schema.campaigns.name }).from(schema.campaigns).where(and(eq(schema.campaigns.userId, userId), eq(schema.campaigns.creatorId, creator.id))).all(),
  ]);
  const byId = new Map(visible.map((v) => [v.id, v]));
  // The user's own sponsors win a name tie with the catalog.
  const bySlug = new Map<string, string>();
  for (const v of [...visible].sort((x, y) => (x.owner ? 1 : 0) - (y.owner ? 1 : 0))) bySlug.set(brandSlug(v.name), v.id);
  const seen = new Set(existing.map((e) => `${e.sponsorId}|${e.publishedAt?.slice(0, 10) ?? ""}|${e.publishedAt ? "" : e.name}`));

  const now = c.var.config.now?.() ?? new Date();
  const statements = [];
  const skipped: Array<{ brand: string; reason: string }> = [];
  const created: Array<{ campaignId: string; brand: string; sponsorId: string; newSponsor: boolean }> = [];
  let ownSponsors = ownCount?.n ?? 0;
  let mature = 0;
  const batchId = newId("ib_");
  statements.push(
    db.insert(schema.importBatches).values({ id: batchId, userId, creatorId: creator.id, kind: "deals", filename: b.filenames.join(", ").slice(0, 200) || null, rowCount: b.deals.length, accepted: 0, rejected: 0, errors: [] }).getSQL(),
  );

  for (const d of b.deals) {
    const date = d.date && !Number.isNaN(Date.parse(d.date)) ? new Date(d.date).toISOString() : null;
    if (date && Date.parse(date) > now.getTime() + DAY_MS) {
      skipped.push({ brand: d.brand, reason: "dated in the future" });
      continue;
    }
    const o = historyObservation(d);
    const errs = validateObservation(o);
    if (errs.length) {
      skipped.push({ brand: d.brand, reason: errs.join(" ") });
      continue;
    }
    const slug = brandSlug(d.brand);
    let sponsorId = (d.sponsorId && byId.has(d.sponsorId) ? d.sponsorId : null) ?? bySlug.get(slug) ?? null;
    let newSponsor = false;
    if (!sponsorId) {
      if (ownSponsors >= 200) {
        skipped.push({ brand: d.brand, reason: "you've reached the limit of 200 custom sponsors" });
        continue;
      }
      sponsorId = newId("us_");
      newSponsor = true;
      ownSponsors++;
      bySlug.set(slug, sponsorId);
      byId.set(sponsorId, { id: sponsorId, name: d.brand, owner: userId });
      const vertical = d.vertical ?? null;
      statements.push(
        db.insert(schema.sponsors).values({ id: sponsorId, brandName: d.brand, industry: vertical ? (industryOfVertical(vertical) ?? null) : null, productVerticals: vertical ? [vertical] : [], targetMarkets: [], ownerUserId: userId, verificationMethod: "user_imported", notes: "Added from your imported sponsorship history." }).getSQL(),
        db
          .insert(schema.sponsorPrograms)
          .values({ id: `${sponsorId}--program`, sponsorId, name: `${d.brand} offer`, programType: d.feeMinor ? "sponsorship" : "affiliate", status: "prospective", compensationModels: [], commissionRatePct: d.commissionPct ?? null, offeredFeeMinor: d.feeMinor ?? null, currency: d.currency ?? null, conversionEvent: EVENT_OF[d.family] })
          .getSQL(),
      );
    }
    const name = `${byId.get(sponsorId)!.name}${d.videoTitle ? ` · ${d.videoTitle}` : date ? ` · ${date.slice(0, 10)}` : ""}`.slice(0, 200);
    const key = `${sponsorId}|${date?.slice(0, 10) ?? ""}|${date ? "" : name}`;
    if (seen.has(key)) {
      skipped.push({ brand: d.brand, reason: "already imported" });
      continue;
    }
    seen.add(key);
    const id = newId("cp_");
    const window = 30;
    // Results are as of the end of the measurement window, or today if that hasn't passed.
    const observedAt = date && d.maturity === "mature" ? new Date(Math.min(Date.parse(date) + window * DAY_MS, now.getTime())).toISOString() : now.toISOString();
    statements.push(
      db
        .insert(schema.campaigns)
        .values({
          id,
          userId,
          creatorId: creator.id,
          sponsorId,
          programId: newSponsor ? `${sponsorId}--program` : null,
          name,
          funnelType: FUNNEL_OF[d.family],
          placement: d.placement ?? "integration",
          contentUrl: d.videoUrl ?? null,
          publishedAt: date,
          measurementWindowDays: window,
          guaranteedFeeMinor: d.feeMinor ?? 0,
          commissionPct: d.commissionPct ?? null,
          currency: d.currency ?? "USD",
          originalForecastId: null,
          status: d.maturity === "mature" ? "completed" : "active",
          appliedToForecastsAt: d.maturity === "mature" ? now.toISOString() : null,
        })
        .getSQL(),
      db
        .insert(schema.campaignObservations)
        .values({
          id: newId("ob_"),
          campaignId: id,
          userId,
          observedAt,
          hits: o.hits ?? null,
          outboundClicks: o.outboundClicks ?? null,
          leads: o.leads ?? null,
          sales: o.sales ?? null,
          approvedConversions: o.approvedConversions ?? null,
          merchantRevenueMinor: o.merchantRevenueMinor ?? null,
          commissionsMinor: o.commissionsMinor ?? null,
          refunds: o.refunds ?? null,
          attributionMethod: o.attributionMethod,
          maturity: o.maturity,
          dataSource: "file_import",
          importBatchId: batchId,
          notes: o.notes ?? null,
        })
        .getSQL(),
    );
    if (d.maturity === "mature") mature++;
    created.push({ campaignId: id, brand: byId.get(sponsorId)!.name, sponsorId, newSponsor });
  }
  statements.push(
    db
      .update(schema.importBatches)
      .set({ accepted: created.length, rejected: skipped.length, errors: skipped.slice(0, 50).map((x) => `${x.brand}: ${x.reason}`) })
      .where(eq(schema.importBatches.id, batchId))
      .getSQL(),
  );
  await runRawBatch(db, statements);
  const recalibration = mature ? await recalculateHitlist(c, creator.id) : null;
  return c.json({ batchId, created, skipped, sponsorsCreated: created.filter((x) => x.newSponsor).length, mature, recalibration }, 201);
});

/** Leave-one-campaign-out validation of personalisation on this creator's own history. */
campaignRoutes.get("/campaigns/validation/:creatorId", async (c) => {
  const db = c.var.db;
  const creator = await getOwnedCreator(db, c.var.user!.id, c.req.param("creatorId"));
  const camps = await db.select().from(schema.campaigns).where(eq(schema.campaigns.creatorId, creator.id)).all();
  const obs = camps.length ? await db.select().from(schema.campaignObservations).where(and(inIds(schema.campaignObservations.campaignId, camps.map((x) => x.id)), eq(schema.campaignObservations.maturity, "mature"))).orderBy(desc(schema.campaignObservations.observedAt)).all() : [];
  const ctrRows = camps
    .map((camp) => obs.find((o) => o.campaignId === camp.id))
    .filter((o): o is Obs => !!o && o.hits != null && o.outboundClicks != null && o.hits > 0)
    .map((o) => ({ id: o.campaignId, k: o.outboundClicks!, n: o.hits! }));
  const assumptions = creator.campaignAssumptions as Partial<Assumptions>;
  const m = assumptions.priorStrength ?? 200;
  const p0 = creator.scenarioCtr;
  const backtest = p0 && p0 > 0 && p0 < 1 ? leaveOneOutBacktest(ctrRows, p0, m) : null;
  return c.json({
    matureCampaigns: ctrRows.length,
    ctrBacktest: backtest,
    message:
      ctrRows.length < 3
        ? "At least three campaigns with final results that include both views and link clicks are needed before KYN can check its forecasts against your own results. Until then, no accuracy claims are made."
        : backtest
          ? "Leave-one-campaign-out check of the CTR personalization against your scenario prior. Results cover only your own campaigns and are subject to selection bias, because you chose these sponsors."
          : "Set a scenario CTR in your profile to compare against.",
  });
});
