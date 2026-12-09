/**
 * Pure catalog and forecast views, with no database access.
 *
 * The Worker uses these to answer the sponsor list, search and recommendation routes. The browser
 * runs the same functions over the static public catalog plus GET /discovery/context, so browsing
 * costs the Worker almost no CPU (the free plan allows 10 ms per request). `catalog-view.test.ts`
 * checks that both paths return identical results.
 */
import { z } from "zod";
import { NICHE_VERTICAL_AFFINITY, CONTACT_PRIORITY, type Assumptions, type ContactType, type ContentNiche } from "@kyn/shared";
import { forecast, type BenchmarkRecord, type CreatorContext, type CreatorOutcome, type Forecast, type SponsorContext } from "@kyn/intelligence";
import type { CompensationModel, ConversionEvent, ProgramStatus } from "@kyn/shared";
import type { ContactRow, ProductRow, ProgramRow, SponsorRow } from "./workspace";

/** Query-string boolean: only "true"/"1" are true (z.coerce.boolean would treat "false" as true). */
const queryBool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1").optional();

export const listSchema = z.object({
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
export type ListParams = z.infer<typeof listSchema>;

export const recommendSchema = z.object({ creatorId: z.string().max(64), limit: z.number().int().min(1).max(30).default(8) });

/** Sponsor rows plus the programs, products and contacts that belong to them. */
export interface CatalogRows {
  sponsors: SponsorRow[];
  programs: ProgramRow[];
  products: ProductRow[];
  contacts: ContactRow[];
}

/** Everything the engine needs about one creator, without the database. */
export interface ForecastInputs {
  creatorCtx: CreatorContext;
  benchmarks: BenchmarkRecord[];
  outcomes: CreatorOutcome[];
  campaignAssumptions: unknown;
}

/** What the recommendation ranking needs on top of the forecasts. */
export interface RecommendInputs {
  primaryNiche: string;
  secondaryNiches: unknown;
  contentVerticals: string[];
}

/** Picks the program used for comparable forecasts: open programs with stated terms first. */
export function defaultProgram(programs: ProgramRow[]): ProgramRow | null {
  const order: Record<string, number> = { verified_open: 0, prospective: 1, historical: 2, unavailable: 3 };
  const typeOrder: Record<string, number> = { affiliate: 0, creator_partnership: 1, referral: 2, ambassador: 3, sponsorship: 4 };
  const termsKnown = (p: ProgramRow) => (p.commissionRatePct != null || p.payoutPerConversionMinor != null ? 0 : 1);
  return (
    [...programs].sort(
      (a, b) =>
        (order[a.status] ?? 9) - (order[b.status] ?? 9) || termsKnown(a) - termsKnown(b) || (typeOrder[a.programType] ?? 9) - (typeOrder[b.programType] ?? 9),
    )[0] ?? null
  );
}

export function sponsorContext(s: SponsorRow, programs: ProgramRow[], products: ProductRow[], programId?: string | null): SponsorContext {
  const program = programId ? programs.find((p) => p.id === programId) ?? null : defaultProgram(programs);
  const vertical = (s.productVerticals as string[])[0] ?? "unknown";
  const priced = products.filter((p) => p.priceMinMinor != null && (p.vertical === vertical || products.length === 1));
  const priceMin = priced.length ? Math.min(...priced.map((p) => p.priceMinMinor!)) : null;
  const priceMax = priced.length ? Math.max(...priced.map((p) => p.priceMaxMinor ?? p.priceMinMinor!)) : null;
  const demo = program?.demoAssumptions as SponsorContext["fallbackAssumptions"] | null | undefined;
  return {
    id: s.id,
    brandName: s.brandName,
    industry: s.industry,
    vertical,
    targetMarkets: (s.targetMarkets as string[]) ?? [],
    priceMinMinor: priceMin,
    priceMaxMinor: priceMax,
    priceCurrency: priced[0]?.currency ?? null,
    priceSourceUrl: priced[0]?.sourceUrl ?? null,
    isFictional: s.isFictional,
    catalogVersion: s.catalogVersion ?? undefined,
    fallbackAssumptions: program?.isFictional && demo ? demo : undefined,
    program: program
      ? {
          id: program.id,
          name: program.name,
          status: program.status as ProgramStatus,
          conversionEvent: (program.conversionEvent as ConversionEvent | null) ?? null,
          compensationModels: program.compensationModels as CompensationModel[],
          commissionPct: program.commissionRatePct,
          payoutPerConversionMinor: program.payoutPerConversionMinor,
          currency: program.currency,
          cookieDays: program.cookieDays,
          termsSourceUrl: program.termsSourceUrl ?? program.programUrl,
          isFictional: program.isFictional,
        }
      : null,
  };
}



export function mergeAssumptions(base: unknown, override?: Partial<Assumptions> | null): Partial<Assumptions> {
  return { ...((base as Partial<Assumptions>) ?? {}), ...(override ?? {}) };
}

/**
 * Terms of an offer the creator entered themselves (e.g. "Evaluate an offer"): its flat fee becomes
 * the default fee assumption. Explicit assumption overrides still win. Catalog programs have none.
 */
export function offerDefaults(programs: Array<{ id: string; offeredFeeMinor: number | null }>, programId?: string | null): Partial<Assumptions> {
  const p = (programId ? programs.find((x) => x.id === programId) : null) ?? programs.find((x) => x.offeredFeeMinor != null);
  return p?.offeredFeeMinor != null ? { guaranteedFeeMinor: p.offeredFeeMinor } : {};
}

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

export function sortContacts(rows: ContactRow[]): ContactRow[] {
  return [...rows].sort((a, b) => (CONTACT_PRIORITY[a.type as ContactType] ?? 9) - (CONTACT_PRIORITY[b.type as ContactType] ?? 9));
}

/** Bulk forecasts over rows already in memory (the loop behind forecastMany). */
export function forecastRows(inputs: ForecastInputs, sponsors: SponsorRow[], programs: ProgramRow[], products: ProductRow[], now?: Date): Map<string, Forecast> {
  const out = new Map<string, Forecast>();
  const base = mergeAssumptions(inputs.campaignAssumptions);
  for (const s of sponsors) {
    const own = programs.filter((p) => p.sponsorId === s.id);
    const offer = offerDefaults(own);
    const assumptions = offer.guaranteedFeeMinor != null ? mergeAssumptions(inputs.campaignAssumptions, offer) : base;
    out.set(
      s.id,
      forecast({
        creator: inputs.creatorCtx,
        sponsor: sponsorContext(
          s,
          own,
          products.filter((p) => p.sponsorId === s.id),
        ),
        benchmarks: inputs.benchmarks,
        outcomes: inputs.outcomes,
        assumptions,
        now,
      }),
    );
  }
  return out;
}

/** SQLite's LIKE is case-insensitive for ASCII letters only. */
const asciiLower = (s: string) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase());

/**
 * The in-memory equivalent of the list route's SQL: text search, industry and vertical filters,
 * ordering by brand name and the row limit. `sponsors` must already be the ones the user may see.
 */
export function selectSponsors(sponsors: SponsorRow[], params: ListParams): SponsorRow[] {
  let rows = sponsors;
  if (params.q) {
    const term = asciiLower(params.q.replace(/[%_]/g, ""));
    rows = rows.filter((s) => [s.brandName, s.description, JSON.stringify(s.productVerticals), s.industry].some((v) => v != null && asciiLower(String(v)).includes(term)));
  }
  if (params.industry) rows = rows.filter((s) => s.industry === params.industry);
  if (params.vertical) {
    const needle = `"${params.vertical.replace(/[%_"]/g, "")}"`;
    rows = rows.filter((s) => asciiLower(JSON.stringify(s.productVerticals)).includes(asciiLower(needle)));
  }
  return [...rows].sort((a, b) => (a.brandName < b.brandName ? -1 : a.brandName > b.brandName ? 1 : 0)).slice(0, params.limit);
}

/** Filters that run after the SQL query, then forecasts and serialisation. Shared by the Worker and the browser. */
export function finishList(sponsors: SponsorRow[], rows: Omit<CatalogRows, "sponsors">, params: ListParams, inputs: ForecastInputs | null, saved: Set<string>, now?: Date) {
  const { programs, products, contacts } = rows;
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
  const forecasts = inputs ? forecastRows(inputs, sponsors, programs, products, now) : new Map<string, Forecast>();
  if (params.hasForecast) sponsors = sponsors.filter((s) => forecasts.get(s.id)?.status !== "needs_more_data" && forecasts.has(s.id));
  return sponsors.map((s) => serializeSponsor(s, programs, contacts, forecasts.get(s.id), { saved: saved.has(s.id) }));
}

export type SponsorSummaryView = ReturnType<typeof finishList>[number];

/** Recommendations: sponsors whose verticals fit the creator's niches and content, grouped by conversion family. */
export function recommendFrom(all: SponsorSummaryView[], creator: RecommendInputs, limit: number) {
  const niches = [creator.primaryNiche, ...((creator.secondaryNiches as string[]) ?? [])].filter((n): n is ContentNiche => n in NICHE_VERTICAL_AFFINITY);
  const affinity = new Set<string>(niches.flatMap((n) => NICHE_VERTICAL_AFFINITY[n]));
  for (const v of creator.contentVerticals) affinity.add(v);
  const relevant = all.filter((s) => (s.productVerticals as string[]).some((v) => affinity.has(v)) && s.forecast && s.forecast.status !== "needs_more_data" && s.programStatus !== "unavailable");
  // Conversion families are never ranked against each other: group by family, then rank within it.
  const familyOrder = ["sales", "subscriptions", "leads", "installs"];
  const fam = (s: SponsorSummaryView) => {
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
  return {
    sponsors: picked.slice(0, limit),
    basis: { niches, verticals: [...affinity] },
    note: "Relevance comes from your niches and content. Sponsors are grouped by conversion type (sales, subscriptions, leads, installs) and ranked only within their group, by expected approved conversions.",
  };
}

/** Payload of GET /discovery/context: the user's own rows and, with a creator, the forecast inputs. */
export interface DiscoveryContext {
  catalog: { version: string | null; publicCount: number; matches: boolean };
  own: CatalogRows;
  /** Benchmarks are not included: they ship in the static catalog, under the same version. */
  creator: (Omit<ForecastInputs, "benchmarks"> & RecommendInputs & { savedSponsorIds: string[] }) | null;
}

/** The static public catalog shipped with the web app (generated from the same seed as D1, benchmarks included). */
export interface PublicCatalog extends CatalogRows {
  catalogVersion: string | null;
  benchmarks: BenchmarkRecord[];
}

/** Answer a list request entirely in memory: what the browser runs instead of calling the Worker. */
export function localList(pub: PublicCatalog, ctx: DiscoveryContext, params: ListParams, now?: Date) {
  const rows = mergeCatalog(pub, ctx.own);
  const sponsors = selectSponsors(rows.sponsors, params);
  const saved = new Set(params.creatorId ? (ctx.creator?.savedSponsorIds ?? []) : []);
  const inputs = params.creatorId && ctx.creator ? { ...ctx.creator, benchmarks: pub.benchmarks } : null;
  const items = finishList(sponsors, rows, params, inputs, saved, now);
  return { sponsors: items, total: items.length };
}

export function localRecommend(pub: PublicCatalog, ctx: DiscoveryContext, creatorId: string, limit: number, now?: Date) {
  if (!ctx.creator) throw new Error("A creator context is required for recommendations");
  const all = localList(pub, ctx, { creatorId, limit: 300 }, now).sponsors;
  return recommendFrom(all, ctx.creator, limit);
}

function mergeCatalog(pub: PublicCatalog, own: CatalogRows): CatalogRows {
  return {
    sponsors: [...pub.sponsors, ...own.sponsors],
    programs: [...pub.programs, ...own.programs],
    products: [...pub.products, ...own.products],
    contacts: sortContacts([...pub.contacts, ...own.contacts]),
  };
}
