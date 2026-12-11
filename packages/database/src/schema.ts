/**
 * KYN database schema (Cloudflare D1 / SQLite) — spec §25.
 * Shared catalog tables (sponsors, sponsor_*, marketing_benchmarks, model_versions) are readable by
 * all users; rows with owner_user_id set are private user submissions. Every creator-owned table
 * carries user_id and is filtered server-side.
 * Money: integer minor units + ISO currency. Probabilities: REAL in [0,1]. Timestamps: ISO-8601 TEXT.
 */
import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const createdAt = () => text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const updatedAt = () => text("updated_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  passwordIterations: integer("password_iterations").notNull(),
  /** The Terms of Service version accepted at sign-up (null for accounts created before the Terms existed). */
  termsVersion: text("terms_version"),
  termsAcceptedAt: text("terms_accepted_at"),
  /**
   * Opt-in to pooling this account's creator-supplied data (typed-in numbers, CSV imports, audience
   * shares, campaign results) into KYN's de-identified dataset. Null: not asked yet. Data fetched
   * from YouTube is never pooled, whatever this says.
   */
  dataSharing: integer("data_sharing", { mode: "boolean" }),
  dataSharingVersion: text("data_sharing_version"),
  dataSharingAt: text("data_sharing_at"),
  createdAt: createdAt(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(), // SHA-256 of the session token; the raw token only lives in the cookie
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    csrfToken: text("csrf_token").notNull(),
    expiresAt: text("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const creatorProfiles = sqliteTable(
  "creator_profiles",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorName: text("creator_name").notNull(),
    channelName: text("channel_name").notNull(),
    platform: text("platform").notNull(),
    channelUrl: text("channel_url"),
    subscribers: integer("subscribers"),
    medianViews: integer("median_views").notNull(),
    uploadsPerMonth: real("uploads_per_month"),
    primaryNiche: text("primary_niche").notNull(),
    secondaryNiches: json<string[]>("secondary_niches").notNull().default(sql`'[]'`),
    scenarioCtr: real("scenario_ctr"),
    /** Creator-modified standardized campaign assumptions for hitlist/discovery forecasts. */
    campaignAssumptions: json<Record<string, unknown>>("campaign_assumptions").notNull().default(sql`'{}'`),
    avatarUrl: text("avatar_url"),
    /** "established": forecasts lean on the channel's history. "new" (Beta): little history, so views are the creator's own estimate. */
    stage: text("stage").notNull().default("established"),
    /** Where the profile's numbers came from: manual | csv_import | youtube_link | youtube. YouTube-derived numbers are never pooled. */
    profileSource: text("profile_source").notNull().default("manual"),
    version: integer("version").notNull().default(1),
    isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("creator_profiles_user_idx").on(t.userId)],
);

export const socialConnections = sqliteTable(
  "social_connections",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").references(() => creatorProfiles.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    externalChannelId: text("external_channel_id"),
    scopes: text("scopes"),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenExpiresAt: text("token_expires_at"),
    lastSyncedAt: text("last_synced_at"),
    status: text("status").notNull().default("connected"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("social_connections_user_provider").on(t.userId, t.provider)],
);

export const oauthStates = sqliteTable("oauth_states", {
  state: text("state").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeVerifier: text("code_verifier").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const audienceSnapshots = sqliteTable(
  "audience_snapshots",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    source: text("source").notNull(), // manual | csv_import | youtube
    geography: json<Record<string, number>>("geography").notNull().default(sql`'{}'`),
    ageDistribution: json<Record<string, number>>("age_distribution").notNull().default(sql`'{}'`),
    genderDistribution: json<Record<string, number>>("gender_distribution").notNull().default(sql`'{}'`),
    importBatchId: text("import_batch_id"),
    capturedAt: createdAt(),
  },
  (t) => [index("audience_creator_idx").on(t.creatorId, t.capturedAt)],
);

export const importBatches = sqliteTable(
  "import_batches",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").references(() => creatorProfiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // videos | audience | campaign
    filename: text("filename"),
    rowCount: integer("row_count").notNull().default(0),
    accepted: integer("accepted").notNull().default(0),
    rejected: integer("rejected").notNull().default(0),
    errors: json<string[]>("errors").notNull().default(sql`'[]'`),
    createdAt: createdAt(),
  },
  (t) => [index("import_batches_user_idx").on(t.userId)],
);

export const contentRecords = sqliteTable(
  "content_records",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    externalId: text("external_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    transcript: text("transcript"),
    views: integer("views"),
    likes: integer("likes"),
    comments: integer("comments"),
    publishedAt: text("published_at"),
    durationSeconds: integer("duration_seconds"),
    thumbnailUrl: text("thumbnail_url"),
    isSponsored: integer("is_sponsored", { mode: "boolean" }).notNull().default(false),
    source: text("source").notNull().default("manual"),
    importBatchId: text("import_batch_id").references(() => importBatches.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("content_creator_idx").on(t.creatorId)],
);

export const contentClassifications = sqliteTable("content_classifications", {
  id: id(),
  contentId: text("content_id").notNull().unique().references(() => contentRecords.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  primaryNiche: text("primary_niche"),
  secondaryNiche: text("secondary_niche"),
  topic: text("topic"),
  format: text("format").notNull(),
  commercialIntent: text("commercial_intent").notNull(),
  productVerticals: json<Array<{ label: string; score: number }>>("product_verticals").notNull().default(sql`'[]'`),
  placements: json<string[]>("placements").notNull().default(sql`'[]'`),
  offerTypes: json<string[]>("offer_types").notNull().default(sql`'[]'`),
  markets: json<string[]>("markets").notNull().default(sql`'[]'`),
  explanation: text("explanation").notNull(),
  evidence: json<unknown>("evidence"),
  confidenceNote: text("confidence_note"),
  isCorrected: integer("is_corrected", { mode: "boolean" }).notNull().default(false),
  classifierVersion: text("classifier_version").notNull(),
  createdAt: createdAt(),
});

/* ------------------------------- Shared catalog ------------------------------- */

export const sponsors = sqliteTable(
  "sponsors",
  {
    id: id(),
    brandName: text("brand_name").notNull(),
    website: text("website"),
    description: text("description"),
    logoUrl: text("logo_url"),
    industry: text("industry"),
    productVerticals: json<string[]>("product_verticals").notNull().default(sql`'[]'`),
    targetMarkets: json<string[]>("target_markets").notNull().default(sql`'[]'`),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    isFictional: integer("is_fictional", { mode: "boolean" }).notNull().default(false),
    catalogVersion: text("catalog_version"),
    verifiedAt: text("verified_at"),
    verificationMethod: text("verification_method"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sponsors_owner_idx").on(t.ownerUserId), index("sponsors_industry_idx").on(t.industry), index("sponsors_name_idx").on(t.brandName)],
);

export const sponsorProducts = sqliteTable(
  "sponsor_products",
  {
    id: id(),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vertical: text("vertical").notNull(),
    priceMinMinor: integer("price_min_minor"),
    priceMaxMinor: integer("price_max_minor"),
    currency: text("currency"),
    sourceUrl: text("source_url"),
  },
  (t) => [index("sponsor_products_sponsor_idx").on(t.sponsorId)],
);

export const sponsorPrograms = sqliteTable(
  "sponsor_programs",
  {
    id: id(),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    programType: text("program_type").notNull(),
    status: text("status").notNull(),
    network: text("network"),
    programUrl: text("program_url"),
    applicationUrl: text("application_url"),
    compensationModels: json<string[]>("compensation_models").notNull().default(sql`'[]'`),
    commissionRatePct: real("commission_rate_pct"),
    commissionRateMaxPct: real("commission_rate_max_pct"),
    payoutPerConversionMinor: integer("payout_per_conversion_minor"),
    currency: text("currency"),
    cookieDays: integer("cookie_days"),
    conversionEvent: text("conversion_event"),
    termsExcerpt: text("terms_excerpt"),
    termsSourceUrl: text("terms_source_url"),
    isFictional: integer("is_fictional", { mode: "boolean" }).notNull().default(false),
    /** Fictional per-program fallback assumptions; only ever set on fictional demo programs. */
    demoAssumptions: json<Record<string, unknown>>("demo_assumptions"),
    /** Guaranteed (flat) fee of a specific offer a creator entered themselves; null for catalog programs. */
    offeredFeeMinor: integer("offered_fee_minor"),
    version: integer("version").notNull().default(1),
    verifiedAt: text("verified_at"),
  },
  (t) => [index("sponsor_programs_sponsor_idx").on(t.sponsorId), index("sponsor_programs_status_idx").on(t.status)],
);

export const sponsorContacts = sqliteTable(
  "sponsor_contacts",
  {
    id: id(),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    value: text("value").notNull(),
    sourceUrl: text("source_url"),
    verifiedAt: text("verified_at"),
  },
  (t) => [index("sponsor_contacts_sponsor_idx").on(t.sponsorId)],
);

export const sponsorSources = sqliteTable(
  "sponsor_sources",
  {
    id: id(),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    title: text("title"),
    kind: text("kind"),
    accessedAt: text("accessed_at"),
  },
  (t) => [index("sponsor_sources_sponsor_idx").on(t.sponsorId)],
);

export const marketingBenchmarks = sqliteTable(
  "marketing_benchmarks",
  {
    id: id(),
    source: text("source").notNull(),
    sourceUrl: text("source_url").notNull(),
    license: text("license"),
    funnelStage: text("funnel_stage").notNull(),
    acquisitionChannel: text("acquisition_channel").notNull(),
    productVertical: text("product_vertical"),
    merchant: text("merchant"),
    rate: real("rate"),
    evidenceClass: text("evidence_class").notNull(),
    verifiedAt: text("verified_at"),
    record: json<Record<string, unknown>>("record").notNull(),
  },
  (t) => [index("benchmarks_stage_idx").on(t.funnelStage, t.productVertical)],
);

export const modelVersions = sqliteTable("model_versions", {
  id: id(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  kind: text("kind").notNull(),
  description: text("description"),
  metrics: json<Record<string, unknown>>("metrics"),
  artifactPath: text("artifact_path"),
  createdAt: createdAt(),
});

/* ------------------------------- Creator-owned ------------------------------- */

export const forecastSnapshots = sqliteTable(
  "forecast_snapshots",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    programId: text("program_id"),
    kind: text("kind").notNull(), // hitlist | saved | campaign_original
    label: text("label"),
    profileVersion: integer("profile_version"),
    programVersion: integer("program_version"),
    catalogVersion: text("catalog_version"),
    horizonDays: integer("horizon_days").notNull(),
    assumptions: json<Record<string, unknown>>("assumptions").notNull(),
    benchmarkIds: json<string[]>("benchmark_ids").notNull().default(sql`'[]'`),
    modelVersion: text("model_version").notNull(),
    dataAvailability: json<Record<string, unknown>>("data_availability").notNull(),
    limitations: json<string[]>("limitations").notNull().default(sql`'[]'`),
    family: text("family").notNull(),
    status: text("status").notNull(),
    expectedApproved: real("expected_approved"),
    netEarningsMinor: integer("net_earnings_minor"),
    currency: text("currency").notNull(),
    result: json<Record<string, unknown>>("result").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("forecasts_creator_idx").on(t.creatorId, t.sponsorId, t.createdAt), index("forecasts_user_idx").on(t.userId)],
);

export const creatorHitlists = sqliteTable(
  "creator_hitlists",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    programId: text("program_id"),
    latestForecastId: text("latest_forecast_id").references(() => forecastSnapshots.id, { onDelete: "set null" }),
    previousForecastId: text("previous_forecast_id").references(() => forecastSnapshots.id, { onDelete: "set null" }),
    notes: text("notes"),
    savedAt: createdAt(),
  },
  (t) => [uniqueIndex("hitlist_creator_sponsor").on(t.creatorId, t.sponsorId), index("hitlist_user_idx").on(t.userId)],
);

export const outreachOpportunities = sqliteTable(
  "outreach_opportunities",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    programId: text("program_id"),
    stage: text("stage").notNull(),
    forecastId: text("forecast_id").references(() => forecastSnapshots.id, { onDelete: "set null" }),
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactUrl: text("contact_url"),
    contactProvenance: text("contact_provenance"),
    contactVerifiedAt: text("contact_verified_at"),
    proposedTerms: text("proposed_terms"),
    agreedTerms: text("agreed_terms"),
    agreedGuaranteedFeeMinor: integer("agreed_guaranteed_fee_minor"),
    /** Currency of the agreed fee/payout (ISO 4217). Never converted. */
    agreedCurrency: text("agreed_currency"),
    agreedCommissionPct: real("agreed_commission_pct"),
    agreedPayoutMinor: integer("agreed_payout_minor"),
    optedOut: integer("opted_out", { mode: "boolean" }).notNull().default(false),
    followUpsSent: integer("follow_ups_sent").notNull().default(0),
    lastContactedAt: text("last_contacted_at"),
    closedReason: text("closed_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("opportunity_creator_sponsor").on(t.creatorId, t.sponsorId), index("opportunity_user_stage_idx").on(t.userId, t.stage)],
);

export const outreachMessages = sqliteTable(
  "outreach_messages",
  {
    id: id(),
    opportunityId: text("opportunity_id").notNull().references(() => outreachOpportunities.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    direction: text("direction").notNull(),
    kind: text("kind"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status").notNull(), // draft | sent | received
    channel: text("channel").notNull(),
    sentAt: text("sent_at"),
    createdAt: createdAt(),
  },
  (t) => [index("messages_opportunity_idx").on(t.opportunityId)],
);

export const outreachTasks = sqliteTable(
  "outreach_tasks",
  {
    id: id(),
    opportunityId: text("opportunity_id").notNull().references(() => outreachOpportunities.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // follow_up_1 | follow_up_2 | custom
    dueDate: text("due_date").notNull(),
    status: text("status").notNull().default("open"),
    note: text("note"),
    completedAt: text("completed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("tasks_user_due_idx").on(t.userId, t.status, t.dueDate)],
);

export const outreachNotes = sqliteTable(
  "outreach_notes",
  {
    id: id(),
    opportunityId: text("opportunity_id").notNull().references(() => outreachOpportunities.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("notes_opportunity_idx").on(t.opportunityId)],
);

export const campaigns = sqliteTable(
  "campaigns",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    creatorId: text("creator_id").notNull().references(() => creatorProfiles.id, { onDelete: "cascade" }),
    opportunityId: text("opportunity_id").references(() => outreachOpportunities.id, { onDelete: "set null" }),
    sponsorId: text("sponsor_id").notNull().references(() => sponsors.id, { onDelete: "cascade" }),
    programId: text("program_id"),
    name: text("name").notNull(),
    product: text("product"),
    funnelType: text("funnel_type").notNull(),
    placement: text("placement").notNull().default("integration"),
    contentUrl: text("content_url"),
    publishedAt: text("published_at"),
    measurementWindowDays: integer("measurement_window_days").notNull().default(30),
    guaranteedFeeMinor: integer("guaranteed_fee_minor").notNull().default(0),
    commissionPct: real("commission_pct"),
    payoutPerConversionMinor: integer("payout_per_conversion_minor"),
    campaignCostsMinor: integer("campaign_costs_minor").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    originalForecastId: text("original_forecast_id").references(() => forecastSnapshots.id, { onDelete: "set null" }),
    status: text("status").notNull().default("active"),
    appliedToForecastsAt: text("applied_to_forecasts_at"),
    createdAt: createdAt(),
  },
  (t) => [index("campaigns_user_idx").on(t.userId), index("campaigns_creator_idx").on(t.creatorId)],
);

export const campaignObservations = sqliteTable(
  "campaign_observations",
  {
    id: id(),
    campaignId: text("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    observedAt: text("observed_at").notNull(),
    hits: integer("hits"),
    qualifiedExposures: integer("qualified_exposures"),
    outboundClicks: integer("outbound_clicks"),
    leads: integer("leads"),
    sales: integer("sales"),
    approvedConversions: integer("approved_conversions"),
    merchantRevenueMinor: integer("merchant_revenue_minor"),
    commissionsMinor: integer("commissions_minor"),
    refunds: integer("refunds"),
    guaranteedCompensationMinor: integer("guaranteed_compensation_minor"),
    campaignCostsMinor: integer("campaign_costs_minor"),
    attributionMethod: text("attribution_method").notNull(),
    maturity: text("maturity").notNull(),
    dataSource: text("data_source").notNull(),
    importBatchId: text("import_batch_id").references(() => importBatches.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("observations_campaign_idx").on(t.campaignId, t.observedAt)],
);

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
});
