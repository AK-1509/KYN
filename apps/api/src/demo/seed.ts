/**
 * Isolated demo workspace seed (spec: demo mode). Runs in the browser against a throwaway sql.js
 * copy of the database that already holds the migrations and the real sponsor catalog, and in Node
 * tests. Must not import node: modules.
 *
 * Everything created here is fictional demo data and labeled as such:
 *  - the demo creator "AK" / VestigialHeart and its videos, audience and campaign results;
 *  - fictional sponsor rows for seven real brand names (owned by the demo user, so no other user can
 *    ever see them), with fictional programs, payout terms and per-program assumptions.
 * The real catalog rows for those seven brands are removed from this throwaway demo database only,
 * so Discover never shows a real and a fictional "Factor" side by side.
 *
 * Forecast numbers are produced by the real engine (forecastMany / forecastFor + saveSnapshot, the
 * same code path as the hitlist and campaign routes). Nothing here hardcodes a forecast result or a
 * ranking: the fictional per-program assumptions were back-solved so that, after the completed
 * Everyday Dose campaign updates the Beta-Binomial posteriors, the engine yields the demo numbers.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { classifyChannel } from "@kyn/intelligence";
import type { Assumptions, CompensationModel, ConversionEvent } from "@kyn/shared";
import type { DB } from "../db";
import { schema } from "../db";
import { forecastFor, forecastMany, saveSnapshot } from "../services/forecasts";
import { CLASSIFIER_VERSION } from "../routes/creators";

export const DEMO_USER_ID = "demo-user";
export const DEMO_CREATOR_ID = "demo-creator-ak";
export const DEMO_CAMPAIGN_ID = "demo-campaign-everyday-dose";
/** Default fixed clock for the demo workspace. */
export const DEMO_NOW = new Date("2026-12-01T12:00:00Z");
export const FICTIONAL_LABEL = "Fictional demo assumption";

type DemoAssumptions = { ctr: number; cvr: number; approvalRate?: number; secondaryCvr?: number };

export interface DemoSponsorSpec {
  key: string;
  /** Real catalog sponsor id replaced (in the demo database only) by this fictional record. */
  replacesCatalogId: string;
  brandName: string;
  industry: string;
  vertical: string;
  targetMarkets: string[];
  conversionEvent: ConversionEvent;
  compensationModels: CompensationModel[];
  /** Fictional flat payout per payable conversion, USD cents. */
  payoutMinor: number;
  payoutLabel: string;
  status: "prospective" | "historical";
  product: string;
  /** Fictional per-program assumptions (back-solved; see the demo test for the resulting forecasts). */
  assumptions: DemoAssumptions;
}

/**
 * Fictional programs. The first-stage rates (and the last-stage rate, to the last binary digit) were
 * back-solved against the real engine so the demo hitlist reproduces the scripted demo figures; they
 * are fictional and are labeled "Fictional demo assumption" everywhere they appear.
 */
export const DEMO_SPONSORS: DemoSponsorSpec[] = [
  {
    key: "everyday-dose",
    replacesCatalogId: "everyday-dose",
    brandName: "Everyday Dose",
    industry: "fitness_nutrition_wellness",
    vertical: "functional_beverages",
    targetMarkets: ["US", "CA", "GB", "AU"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 1000,
    payoutLabel: "$10.00 per approved sale",
    status: "historical",
    product: "Mushroom coffee",
    assumptions: { ctr: 0.024, cvr: 0.08300857341284494, approvalRate: 0.97 },
  },
  {
    key: "factor",
    replacesCatalogId: "factor",
    brandName: "Factor",
    industry: "fitness_nutrition_wellness",
    vertical: "meal_kits",
    targetMarkets: ["US", "CA"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 1000,
    payoutLabel: "$10.00 per approved first order",
    status: "prospective",
    product: "Prepared meal delivery",
    assumptions: { ctr: 0.022, cvr: 0.06675234403647656, approvalRate: 0.9 },
  },
  {
    key: "manscaped",
    replacesCatalogId: "manscaped",
    brandName: "MANSCAPED",
    industry: "lifestyle_personal_care",
    vertical: "grooming",
    targetMarkets: ["US", "CA", "GB", "AU"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 1000,
    payoutLabel: "$10.00 per approved sale",
    status: "prospective",
    product: "Men's grooming kits",
    assumptions: { ctr: 0.021, cvr: 0.039801553149763365, approvalRate: 0.92 },
  },
  {
    key: "scentbird",
    replacesCatalogId: "scentbird",
    brandName: "Scentbird",
    industry: "lifestyle_personal_care",
    vertical: "fragrance",
    targetMarkets: ["US"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 1000,
    payoutLabel: "$10.00 per approved first order",
    status: "prospective",
    product: "Fragrance subscription",
    assumptions: { ctr: 0.02, cvr: 0.04393891147291502, approvalRate: 0.88 },
  },
  {
    key: "nordvpn",
    replacesCatalogId: "nordvpn",
    brandName: "NordVPN",
    industry: "software_productivity",
    vertical: "vpn_security",
    targetMarkets: ["GLOBAL"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 2000,
    payoutLabel: "$20.00 per approved plan purchase",
    status: "prospective",
    product: "VPN subscription plans",
    assumptions: { ctr: 0.028, cvr: 0.01822819020552232, approvalRate: 0.94 },
  },
  {
    key: "raycon",
    replacesCatalogId: "raycon",
    brandName: "Raycon",
    industry: "consumer_technology",
    vertical: "audio",
    targetMarkets: ["US"],
    conversionEvent: "purchase",
    compensationModels: ["cps_flat"],
    payoutMinor: 1500,
    payoutLabel: "$15.00 per approved sale",
    status: "prospective",
    product: "Wireless earbuds",
    assumptions: { ctr: 0.02, cvr: 0.019843379374864845, approvalRate: 0.93 },
  },
  {
    key: "raid-shadow-legends",
    replacesCatalogId: "raid-shadow-legends",
    brandName: "RAID: Shadow Legends",
    industry: "gaming_entertainment",
    vertical: "mobile_games",
    targetMarkets: ["GLOBAL"],
    conversionEvent: "install",
    compensationModels: ["cpi"],
    payoutMinor: 2000,
    payoutLabel: "$20.00 per payable install (new player reaching the qualifying level)",
    status: "prospective",
    product: "Mobile RPG",
    assumptions: { ctr: 0.03, cvr: 0.11, secondaryCvr: 0.04595148504903768 },
  },
];

export const demoSponsorId = (key: string) => `demo-${key}`;
export const demoProgramId = (key: string) => `demo-${key}--program`;

/* ------------------------------- Demo creator ------------------------------- */

const DEMO_VIDEOS: Array<{ title: string; description: string; views: number; publishedAt: string; durationSeconds: number; isSponsored?: boolean }> = [
  { title: "My 2024 Fitness Transformation", description: "Twelve months of training and nutrition: my transformation, progress photos and what changed.", views: 402100, publishedAt: "2025-03-15T15:00:00.000Z", durationSeconds: 1140 },
  { title: "Everything I Learned From a Year of Lifting", description: "One year of lifting weights: strength progress, training mistakes and what I'd do differently.", views: 212400, publishedAt: "2025-12-06T15:00:00.000Z", durationSeconds: 1320 },
  { title: "Building Muscle on a Budget", description: "How to build muscle without spending a fortune on food, gym memberships or supplements.", views: 176900, publishedAt: "2026-01-17T15:00:00.000Z", durationSeconds: 1080 },
  { title: "My Current Workout Split", description: "The 5-day push/pull/legs workout split I'm running right now, with sets, reps and how I progress.", views: 141300, publishedAt: "2026-03-07T15:00:00.000Z", durationSeconds: 960 },
  { title: "Cardio vs Weights for Fat Loss", description: "What the research says about cardio and strength training for fat loss.", views: 118600, publishedAt: "2026-04-11T15:00:00.000Z", durationSeconds: 840 },
  { title: "Supplements I Actually Use", description: "The supplements I take every day, which ones are worth it, and which I stopped buying.", views: 152800, publishedAt: "2026-05-16T15:00:00.000Z", durationSeconds: 1010 },
  { title: "5 Training Mistakes Killing Your Gains", description: "Common gym mistakes that stall muscle growth and how to fix them.", views: 138000, publishedAt: "2026-06-20T15:00:00.000Z", durationSeconds: 780 },
  { title: "High Protein Meal Prep for the Week", description: "Five high-protein meal prep recipes for the whole week.", views: 126500, publishedAt: "2026-07-18T15:00:00.000Z", durationSeconds: 900 },
  {
    title: "What I Eat in a Day",
    description: "A full day of eating while building muscle: high-protein meals, snacks and my morning coffee. Includes a sponsored segment (fictional demo campaign).",
    views: 61800,
    publishedAt: "2026-08-22T15:00:00.000Z",
    durationSeconds: 870,
    isSponsored: true,
  },
  { title: "My Morning Fitness Routine", description: "My morning workout routine: mobility drills, a short training session and a high-protein breakfast before the gym.", views: 133700, publishedAt: "2026-09-26T15:00:00.000Z", durationSeconds: 720 },
  { title: "Full Push Day Workout", description: "Chest, shoulders and triceps workout with every set explained.", views: 104200, publishedAt: "2026-10-24T15:00:00.000Z", durationSeconds: 1020 },
  { title: "My Gym Bag Essentials", description: "Everything I carry to the gym for training: lifting belt, straps, shaker and more.", views: 38900, publishedAt: "2026-11-21T15:00:00.000Z", durationSeconds: 540 },
];

const AUDIENCE = {
  geography: { US: 0.64, CA: 0.09, GB: 0.08, AU: 0.05, OTHER: 0.14 },
  ageDistribution: { "13-17": 0.04, "18-24": 0.31, "25-34": 0.41, "35-44": 0.15, "45-54": 0.06, "55+": 0.03 },
  genderDistribution: { male: 0.78, female: 0.21, user_specified: 0.01 },
};

const iso = (d: Date) => d.toISOString();
const daysBefore = (now: Date, days: number, hourUtc = 15) => {
  const d = new Date(now.getTime() - days * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
};

/* --------------------------------- Seeding --------------------------------- */

async function removeReplacedCatalogRows(db: DB) {
  const ids = DEMO_SPONSORS.map((s) => s.replacesCatalogId);
  const names = DEMO_SPONSORS.map((s) => s.brandName.toLowerCase());
  const catalog = await db.select({ id: schema.sponsors.id, name: schema.sponsors.brandName }).from(schema.sponsors).where(and(isNull(schema.sponsors.ownerUserId), eq(schema.sponsors.isFictional, false))).all();
  const remove = catalog
    .filter((s) => ids.includes(s.id) || names.some((n) => s.name.toLowerCase() === n || s.name.toLowerCase().startsWith(`${n} (`)))
    .map((s) => s.id);
  if (!remove.length) return;
  // Explicit child deletes so this works whether or not foreign-key cascades are enabled.
  await db.delete(schema.sponsorPrograms).where(inArray(schema.sponsorPrograms.sponsorId, remove));
  await db.delete(schema.sponsorProducts).where(inArray(schema.sponsorProducts.sponsorId, remove));
  await db.delete(schema.sponsorContacts).where(inArray(schema.sponsorContacts.sponsorId, remove));
  await db.delete(schema.sponsorSources).where(inArray(schema.sponsorSources.sponsorId, remove));
  await db.delete(schema.sponsors).where(inArray(schema.sponsors.id, remove));
}

async function insertFictionalSponsors(db: DB, createdAt: string) {
  for (const s of DEMO_SPONSORS) {
    const id = demoSponsorId(s.key);
    await db.insert(schema.sponsors).values({
      id,
      brandName: s.brandName,
      website: null,
      description: `Fictional demo sponsor record. ${s.brandName} is a real brand, but the program, payout terms, conversion statistics and campaign results shown for it in this demo workspace are fictional demo data — not ${s.brandName}'s real terms or performance.`,
      industry: s.industry,
      productVerticals: [s.vertical],
      targetMarkets: s.targetMarkets,
      ownerUserId: DEMO_USER_ID,
      isFictional: true,
      catalogVersion: "demo-fictional",
      verifiedAt: null,
      verificationMethod: "fictional_demo",
      notes: "Fictional demo data. All commercial terms and statistics on this record are invented for the demo workspace.",
      createdAt,
      updatedAt: createdAt,
    });
    await db.insert(schema.sponsorPrograms).values({
      id: demoProgramId(s.key),
      sponsorId: id,
      name: `${s.brandName} creator program (fictional demo)`,
      programType: "affiliate",
      status: s.status,
      network: null,
      programUrl: null,
      applicationUrl: null,
      compensationModels: s.compensationModels,
      commissionRatePct: null,
      commissionRateMaxPct: null,
      payoutPerConversionMinor: s.payoutMinor,
      currency: "USD",
      cookieDays: 30,
      conversionEvent: s.conversionEvent,
      termsExcerpt: `Fictional demo terms: ${s.payoutLabel}, 30-day attribution window. These are not ${s.brandName}'s real program terms; the conversion-rate assumptions are fictional demo statistics.`,
      termsSourceUrl: null,
      isFictional: true,
      demoAssumptions: { ...s.assumptions, label: FICTIONAL_LABEL },
      version: 1,
      verifiedAt: null,
    });
    await db.insert(schema.sponsorProducts).values({ id: `demo-${s.key}--product`, sponsorId: id, name: `${s.product} (fictional demo listing)`, vertical: s.vertical, priceMinMinor: null, priceMaxMinor: null, currency: null, sourceUrl: null });
    await db.insert(schema.sponsorContacts).values({
      id: `demo-${s.key}--contact`,
      sponsorId: id,
      ownerUserId: DEMO_USER_ID,
      type: "partnership_email",
      value: `partnerships@${s.key.replace(/[^a-z0-9]/g, "")}.example`,
      sourceUrl: null,
      verifiedAt: null,
    });
  }
}

async function insertCreator(db: DB, now: Date) {
  const createdAt = iso(daysBefore(now, 130, 10)); // late July
  await db.insert(schema.creatorProfiles).values({
    id: DEMO_CREATOR_ID,
    userId: DEMO_USER_ID,
    creatorName: "AK",
    channelName: "VestigialHeart",
    platform: "youtube",
    channelUrl: null,
    subscribers: 170_000,
    medianViews: 135_850,
    uploadsPerMonth: 2.5,
    primaryNiche: "fitness",
    secondaryNiches: ["nutrition"],
    scenarioCtr: null,
    campaignAssumptions: {},
    avatarUrl: null,
    version: 1,
    isDemo: true,
    createdAt,
    updatedAt: createdAt,
  });
  await db.insert(schema.audienceSnapshots).values({ id: "demo-audience-1", userId: DEMO_USER_ID, creatorId: DEMO_CREATOR_ID, source: "manual", ...AUDIENCE, capturedAt: createdAt });
  // Same classifier the API runs on imported videos.
  const profile = classifyChannel(DEMO_VIDEOS.map((v) => ({ title: v.title, description: v.description, durationSeconds: v.durationSeconds })));
  for (let i = 0; i < DEMO_VIDEOS.length; i++) {
    const v = DEMO_VIDEOS[i]!;
    const cid = `demo-video-${String(i + 1).padStart(2, "0")}`;
    await db.insert(schema.contentRecords).values({
      id: cid,
      userId: DEMO_USER_ID,
      creatorId: DEMO_CREATOR_ID,
      externalId: null,
      title: v.title,
      description: v.description,
      transcript: null,
      views: v.views,
      likes: Math.round(v.views * 0.041),
      comments: Math.round(v.views * 0.0032),
      publishedAt: v.publishedAt,
      durationSeconds: v.durationSeconds,
      thumbnailUrl: null,
      isSponsored: v.isSponsored ?? false,
      source: "manual",
      importBatchId: null,
      createdAt,
    });
    const k = profile.items[i]!;
    await db.insert(schema.contentClassifications).values({
      id: `${cid}--class`,
      contentId: cid,
      userId: DEMO_USER_ID,
      primaryNiche: k.primaryNiche,
      secondaryNiche: k.secondaryNiche,
      topic: k.topic,
      format: k.format,
      commercialIntent: k.commercialIntent,
      productVerticals: k.productVerticals.map((p) => ({ label: p.label, score: p.score })),
      placements: k.placements,
      offerTypes: k.offerTypes,
      markets: k.markets,
      explanation: k.explanation,
      evidence: { topics: k.topics, format: k.formatEvidence, intent: k.intentEvidence },
      confidenceNote: k.confidenceNote,
      classifierVersion: CLASSIFIER_VERSION,
      createdAt,
    });
  }
}

async function creatorRow(db: DB) {
  const row = await db.select().from(schema.creatorProfiles).where(eq(schema.creatorProfiles.id, DEMO_CREATOR_ID)).get();
  if (!row) throw new Error("demo creator missing");
  return row;
}

async function fictionalSponsorRows(db: DB) {
  return db.select().from(schema.sponsors).where(inArray(schema.sponsors.id, DEMO_SPONSORS.map((s) => demoSponsorId(s.key)))).all();
}

/** Hitlist forecasts through the same path as POST /hitlist/recalculate (forecastMany + saveSnapshot). */
async function snapshotHitlist(db: DB, at: Date, suffix: string): Promise<Map<string, string>> {
  const creator = await creatorRow(db);
  const sponsors = await fictionalSponsorRows(db);
  const fresh = await forecastMany(db, DEMO_USER_ID, creator, sponsors, at);
  const ids = new Map<string, string>();
  for (const s of DEMO_SPONSORS) {
    const f = fresh.get(demoSponsorId(s.key));
    if (!f) continue;
    const id = await saveSnapshot(db, DEMO_USER_ID, creator, f, "hitlist", null, { id: `demo-fc-${s.key}-${suffix}`, createdAt: iso(at) });
    ids.set(s.key, id);
  }
  return ids;
}

const MSG = {
  factorOut: {
    subject: "Partnership inquiry — VestigialHeart (fitness & nutrition, 170K subscribers)",
    body: "Hi Factor partnerships team,\n\nI'm AK from VestigialHeart, a fitness and nutrition YouTube channel with 170K subscribers. My What I Eat in a Day and meal-prep videos are a natural fit for prepared meals, and I'd love to talk about an integration.\n\n(Fictional demo message.)\n\nThanks,\nAK",
  },
  factorIn: {
    subject: "Re: Partnership inquiry — VestigialHeart (fitness & nutrition, 170K subscribers)",
    body: "Hi AK,\n\nThanks for reaching out! Your meal-prep content looks like a great fit. Could you share your audience breakdown and a couple of dates that work for a call next week?\n\n(Fictional demo reply.)\n\nFactor Partnerships",
  },
  manscapedOut: {
    subject: "Sponsorship inquiry — VestigialHeart",
    body: "Hi MANSCAPED team,\n\nI run VestigialHeart, a fitness channel with 170K subscribers (64% US, 78% male). I'd like to discuss a mid-roll integration in an upcoming gym-routine video.\n\n(Fictional demo message.)\n\nBest,\nAK",
  },
  scentbirdDraft: {
    subject: "Creator partnership — VestigialHeart",
    body: "Hi Scentbird team,\n\nI'm AK from VestigialHeart (fitness, 170K subscribers). My morning-routine videos could be a good home for a fragrance segment. Would you be open to a conversation?\n\n(Fictional demo draft.)\n\nAK",
  },
  rayconOut: {
    subject: "Integration idea — VestigialHeart training videos",
    body: "Hi Raycon team,\n\nI make training videos for 170K subscribers and wear earbuds in nearly every workout. I'd love to explore a sponsored segment.\n\n(Fictional demo message.)\n\nAK",
  },
  rayconFollow: {
    subject: "Re: Integration idea — VestigialHeart training videos",
    body: "Hi again — just following up on my note from last week in case it got buried. Happy to share audience data.\n\n(Fictional demo message.)\n\nAK",
  },
};

/**
 * Seeds the isolated demo workspace. Deterministic: every id and timestamp derives from `now`.
 * Returns the demo user and creator ids. Calling it again on an already-seeded database is a no-op.
 */
export async function seedDemo(db: DB, opts: { now?: Date } = {}): Promise<{ userId: string; creatorId: string }> {
  const now = opts.now ?? DEMO_NOW;
  const existing = await db.select({ id: schema.creatorProfiles.id }).from(schema.creatorProfiles).where(eq(schema.creatorProfiles.id, DEMO_CREATOR_ID)).get();
  if (existing) return { userId: DEMO_USER_ID, creatorId: DEMO_CREATOR_ID };

  const t = (days: number, hour = 15) => iso(daysBefore(now, days, hour));
  const savedAt = daysBefore(now, 120); // 2026-08-03
  const campaignCreated = daysBefore(now, 111); // 2026-08-12
  const observedAt = daysBefore(now, 68, 12); // 2026-09-24

  await db.insert(schema.users).values({
    id: DEMO_USER_ID,
    email: "demo@kyn.local",
    name: "Demo",
    passwordHash: "!demo-account-cannot-sign-in",
    passwordSalt: "",
    passwordIterations: 0,
    createdAt: t(130, 10),
  });
  await removeReplacedCatalogRows(db);
  await insertFictionalSponsors(db, t(130, 10));
  await insertCreator(db, now);

  // 1. The creator saved the seven sponsors in early August (before any campaign results).
  const early = await snapshotHitlist(db, savedAt, "2026-08");
  for (const s of DEMO_SPONSORS) {
    await db.insert(schema.creatorHitlists).values({
      id: `demo-hl-${s.key}`,
      userId: DEMO_USER_ID,
      creatorId: DEMO_CREATOR_ID,
      sponsorId: demoSponsorId(s.key),
      programId: demoProgramId(s.key),
      latestForecastId: early.get(s.key) ?? null,
      previousForecastId: null,
      notes: null,
      savedAt: iso(savedAt),
    });
  }

  // 2. Outreach pipeline (fictional).
  const opp = (key: string, stage: string, extra: Partial<typeof schema.outreachOpportunities.$inferInsert> = {}) => ({
    id: `demo-op-${key}`,
    userId: DEMO_USER_ID,
    creatorId: DEMO_CREATOR_ID,
    sponsorId: demoSponsorId(key),
    programId: demoProgramId(key),
    stage,
    forecastId: early.get(key) ?? null,
    contactEmail: `partnerships@${key.replace(/[^a-z0-9]/g, "")}.example`,
    contactProvenance: "partnership_email — fictional demo contact",
    createdAt: iso(savedAt),
    updatedAt: iso(savedAt),
    ...extra,
  });
  await db.insert(schema.outreachOpportunities).values([
    opp("everyday-dose", "completed", {
      contactName: "Jordan (fictional contact)",
      proposedTerms: "Fictional demo terms: one mid-roll integration, $25 per approved sale, 30-day window.",
      agreedTerms: "Fictional demo terms: one mid-roll integration in “What I Eat in a Day”, $25.00 per approved sale, no guaranteed fee, 30-day attribution window.",
      agreedGuaranteedFeeMinor: 0,
      agreedPayoutMinor: 2500,
      lastContactedAt: t(119),
      updatedAt: iso(observedAt),
    }),
    opp("factor", "in_discussion", { contactName: "Factor Partnerships (fictional contact)", lastContactedAt: t(14, 16), updatedAt: t(7, 18) }),
    opp("manscaped", "contacted", { lastContactedAt: t(5, 17), updatedAt: t(5, 17) }),
    opp("nordvpn", "shortlisted", { updatedAt: t(20) }),
    opp("scentbird", "ready_to_contact", { updatedAt: t(2) }),
    opp("raycon", "follow_up_due", { lastContactedAt: t(12), followUpsSent: 1, updatedAt: t(12) }),
    opp("raid-shadow-legends", "negotiating", {
      contactName: "Partner team (fictional contact)",
      proposedTerms: "Fictional demo terms under negotiation: $20.00 per payable install (new player reaching the qualifying level) — counter-offer pending.",
      lastContactedAt: t(9),
      updatedAt: t(3),
    }),
  ]);
  const msg = (id: string, key: string, m: { subject: string; body: string }, direction: "outbound" | "inbound", status: string, kind: string | null, at: string | null, createdAt: string) => ({
    id,
    opportunityId: `demo-op-${key}`,
    userId: DEMO_USER_ID,
    direction,
    kind,
    subject: m.subject,
    body: m.body,
    status,
    channel: "email",
    sentAt: at,
    createdAt,
  });
  await db.insert(schema.outreachMessages).values([
    msg("demo-msg-factor-1", "factor", MSG.factorOut, "outbound", "sent", "initial_inquiry", t(14, 16), t(14, 15)),
    msg("demo-msg-factor-2", "factor", MSG.factorIn, "inbound", "received", null, t(7, 18), t(7, 18)),
    msg("demo-msg-manscaped-1", "manscaped", MSG.manscapedOut, "outbound", "sent", "initial_inquiry", t(5, 17), t(5, 16)),
    msg("demo-msg-scentbird-1", "scentbird", MSG.scentbirdDraft, "outbound", "draft", "initial_inquiry", null, t(2)),
    msg("demo-msg-raycon-1", "raycon", MSG.rayconOut, "outbound", "sent", "initial_inquiry", t(19), t(19)),
    msg("demo-msg-raycon-2", "raycon", MSG.rayconFollow, "outbound", "sent", "follow_up_1", t(12), t(12)),
  ]);
  await db.insert(schema.outreachTasks).values([
    { id: "demo-task-factor-1", opportunityId: "demo-op-factor", userId: DEMO_USER_ID, kind: "follow_up_1", dueDate: t(9).slice(0, 10), status: "skipped", note: "Suggested: 5 business days after first contact", completedAt: t(7, 18), createdAt: t(14, 16) },
    { id: "demo-task-manscaped-1", opportunityId: "demo-op-manscaped", userId: DEMO_USER_ID, kind: "follow_up_1", dueDate: t(-2).slice(0, 10), status: "open", note: "Suggested: 5 business days after first contact", createdAt: t(5, 17) },
    { id: "demo-task-raycon-1", opportunityId: "demo-op-raycon", userId: DEMO_USER_ID, kind: "follow_up_1", dueDate: t(14).slice(0, 10), status: "done", note: "Suggested: 5 business days after first contact", completedAt: t(12), createdAt: t(19) },
    { id: "demo-task-raycon-2", opportunityId: "demo-op-raycon", userId: DEMO_USER_ID, kind: "follow_up_2", dueDate: t(1).slice(0, 10), status: "open", note: "Suggested: 7 business days after the first follow-up (last automatic follow-up)", createdAt: t(12) },
    { id: "demo-task-scentbird-1", opportunityId: "demo-op-scentbird", userId: DEMO_USER_ID, kind: "custom", dueDate: t(0).slice(0, 10), status: "open", note: "Review the draft and send it", createdAt: t(2) },
  ]);
  await db.insert(schema.outreachNotes).values([
    { id: "demo-note-ed-1", opportunityId: "demo-op-everyday-dose", userId: DEMO_USER_ID, body: "Fictional demo note: agreed $25 per approved sale for one integration. Brand asked for the code in the pinned comment as well as the link.", createdAt: t(112) },
    { id: "demo-note-ed-2", opportunityId: "demo-op-everyday-dose", userId: DEMO_USER_ID, body: "Fictional demo note: final report received — 81 approved sales from 1,420 clicks. Recorded as mature results.", createdAt: iso(observedAt) },
    { id: "demo-note-factor-1", opportunityId: "demo-op-factor", userId: DEMO_USER_ID, body: "Fictional demo note: they want audience geography and two call slots. Send the audience snapshot.", createdAt: t(7, 19) },
    { id: "demo-note-nordvpn-1", opportunityId: "demo-op-nordvpn", userId: DEMO_USER_ID, body: "Fictional demo note: worth pitching alongside the gym-wifi travel video idea.", createdAt: t(20) },
    { id: "demo-note-raid-1", opportunityId: "demo-op-raid-shadow-legends", userId: DEMO_USER_ID, body: "Fictional demo note: installs pay differently from sales — compare earnings, not counts.", createdAt: t(3) },
  ]);

  // 3. The completed Everyday Dose campaign: original forecast under the agreed terms (immutable),
  //    then mature results, which update the Beta-Binomial posteriors for every later forecast.
  const creator = await creatorRow(db);
  const agreed: Partial<Assumptions> = { guaranteedFeeMinor: 0, campaignCostsMinor: 0, currency: "USD", windowDays: 30, payoutPerConversionMinor: 2500 };
  const { forecast: original } = await forecastFor(db, DEMO_USER_ID, creator, demoSponsorId("everyday-dose"), { programId: demoProgramId("everyday-dose"), assumptions: agreed, now: campaignCreated });
  const originalId = await saveSnapshot(db, DEMO_USER_ID, creator, original, "campaign_original", "Original campaign forecast", { id: "demo-fc-everyday-dose-campaign-original", createdAt: iso(campaignCreated) });
  await db.insert(schema.campaigns).values({
    id: DEMO_CAMPAIGN_ID,
    userId: DEMO_USER_ID,
    creatorId: DEMO_CREATOR_ID,
    opportunityId: "demo-op-everyday-dose",
    sponsorId: demoSponsorId("everyday-dose"),
    programId: demoProgramId("everyday-dose"),
    name: "Everyday Dose — What I Eat in a Day (fictional demo campaign)",
    product: "Mushroom coffee",
    funnelType: "direct_sale",
    placement: "integration",
    contentUrl: null,
    publishedAt: DEMO_VIDEOS.find((v) => v.title === "What I Eat in a Day")!.publishedAt,
    measurementWindowDays: 30,
    guaranteedFeeMinor: 0,
    commissionPct: null,
    payoutPerConversionMinor: 2500,
    campaignCostsMinor: 0,
    currency: "USD",
    originalForecastId: originalId,
    status: "completed",
    appliedToForecastsAt: iso(observedAt),
    createdAt: iso(campaignCreated),
  });
  await db.insert(schema.campaignObservations).values({
    id: "demo-obs-everyday-dose-1",
    campaignId: DEMO_CAMPAIGN_ID,
    userId: DEMO_USER_ID,
    observedAt: iso(observedAt),
    hits: 54_200,
    qualifiedExposures: null,
    outboundClicks: 1_420,
    leads: null,
    sales: 84,
    approvedConversions: 81,
    merchantRevenueMinor: null,
    commissionsMinor: 202_500,
    refunds: 3,
    guaranteedCompensationMinor: 0,
    campaignCostsMinor: 0,
    attributionMethod: "affiliate_link",
    maturity: "mature",
    dataSource: "affiliate_report",
    importBatchId: null,
    notes: "Fictional demo campaign results (30-day window, affiliate report).",
    createdAt: iso(observedAt),
  });

  // 4. Recalculate the hitlist with the mature results (same path as POST /hitlist/recalculate).
  const latest = await snapshotHitlist(db, now, "latest");
  for (const s of DEMO_SPONSORS) {
    const fid = latest.get(s.key);
    if (!fid) continue;
    await db.update(schema.creatorHitlists).set({ previousForecastId: early.get(s.key) ?? null, latestForecastId: fid }).where(eq(schema.creatorHitlists.id, `demo-hl-${s.key}`));
    if (s.key !== "everyday-dose") await db.update(schema.outreachOpportunities).set({ forecastId: fid }).where(eq(schema.outreachOpportunities.id, `demo-op-${s.key}`));
  }
  await db.update(schema.outreachOpportunities).set({ forecastId: originalId }).where(eq(schema.outreachOpportunities.id, "demo-op-everyday-dose"));

  return { userId: DEMO_USER_ID, creatorId: DEMO_CREATOR_ID };
}
