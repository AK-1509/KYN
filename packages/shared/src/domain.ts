import { z } from "zod";
import { CONTENT_FORMATS, PLACEMENTS, PLATFORMS, COMMERCIAL_INTENTS } from "./taxonomy";

/**
 * A link a user enters, which the app later renders as an <a href>. Only http(s): z.string().url()
 * alone also accepts javascript: and data: URLs.
 */
export const webUrl = () => z.url({ protocol: /^https?$/, message: "Enter a link that starts with https:// or http://" });

/* ------------------------------------------------------------------ */
/* Enumerations                                                        */
/* ------------------------------------------------------------------ */

export const PROGRAM_STATUSES = ["verified_open", "historical", "prospective", "unavailable"] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];
export const PROGRAM_STATUS_LABELS: Record<ProgramStatus, string> = {
  verified_open: "Verified open program",
  historical: "Historical sponsor",
  prospective: "Prospective sponsor",
  unavailable: "Unavailable program",
};

export const COMPENSATION_MODELS = [
  "cps_percent",
  "cps_flat",
  "cpl",
  "cpa_trial",
  "recurring_percent",
  "cpi",
  "flat_fee",
  "product_seeding",
  "hybrid",
  "unknown",
] as const;
export type CompensationModel = (typeof COMPENSATION_MODELS)[number];
export const COMPENSATION_LABELS: Record<CompensationModel, string> = {
  cps_percent: "% commission per sale",
  cps_flat: "Flat payout per sale",
  cpl: "Payout per lead",
  cpa_trial: "Payout per trial / signup",
  recurring_percent: "Recurring % commission",
  cpi: "Payout per install",
  flat_fee: "Guaranteed sponsorship fee",
  product_seeding: "Product seeding",
  hybrid: "Hybrid",
  unknown: "Unknown",
};

export const CONVERSION_EVENTS = ["purchase", "lead", "trial", "paid_subscription", "install", "registration"] as const;
export type ConversionEvent = (typeof CONVERSION_EVENTS)[number];

/** Campaign funnels (spec §6.3). */
export const FUNNEL_TYPES = ["direct_sale", "lead_generation", "subscription", "app_install", "fixed_fee", "hybrid"] as const;
export type FunnelType = (typeof FUNNEL_TYPES)[number];
export const FUNNEL_LABELS: Record<FunnelType, string> = {
  direct_sale: "Direct-sale affiliate",
  lead_generation: "Lead generation",
  subscription: "Subscription & SaaS",
  app_install: "Mobile app & gaming",
  fixed_fee: "Fixed-fee sponsorship",
  hybrid: "Hybrid sponsorship",
};

/** Comparable conversion families. Rankings never mix families. */
export const CONVERSION_FAMILIES = ["sales", "subscriptions", "leads", "installs"] as const;
export type ConversionFamily = (typeof CONVERSION_FAMILIES)[number];
export const CONVERSION_FAMILY_LABELS: Record<ConversionFamily, { plural: string; singular: string; title: string }> = {
  sales: { plural: "approved sales", singular: "approved sale", title: "Direct sales" },
  subscriptions: { plural: "paid subscriptions", singular: "paid subscription", title: "Subscriptions & SaaS" },
  leads: { plural: "qualified leads", singular: "qualified lead", title: "Lead generation" },
  installs: { plural: "payable installs", singular: "payable install", title: "App installs & registrations" },
};

export function familyOfEvent(event: ConversionEvent | null | undefined): ConversionFamily {
  switch (event) {
    case "lead":
      return "leads";
    case "trial":
    case "paid_subscription":
      return "subscriptions";
    case "install":
    case "registration":
      return "installs";
    default:
      return "sales";
  }
}

export function funnelOfEvent(event: ConversionEvent | null | undefined): FunnelType {
  switch (familyOfEvent(event)) {
    case "leads":
      return "lead_generation";
    case "subscriptions":
      return "subscription";
    case "installs":
      return "app_install";
    default:
      return "direct_sale";
  }
}

/** Evidence classifications (spec §8.3). No numeric confidence scores. */
export const EVIDENCE_LABELS = [
  "creator_observed",
  "merchant_observed",
  "comparable_benchmark",
  "broad_proxy",
  "user_assumption",
  "unavailable",
] as const;
export type EvidenceLabel = (typeof EVIDENCE_LABELS)[number];
export const EVIDENCE_TEXT: Record<EvidenceLabel, string> = {
  creator_observed: "Creator observed",
  merchant_observed: "Merchant observed",
  comparable_benchmark: "Comparable industry benchmark",
  broad_proxy: "Broad proxy",
  user_assumption: "User assumption",
  unavailable: "Unavailable",
};
/** Lower is stronger. Used only to order evidence, never as a probability. */
export const EVIDENCE_RANK: Record<EvidenceLabel, number> = {
  creator_observed: 0,
  merchant_observed: 1,
  comparable_benchmark: 2,
  broad_proxy: 3,
  user_assumption: 4,
  unavailable: 5,
};

export const PIPELINE_STAGES = [
  "discovered",
  "shortlisted",
  "ready_to_contact",
  "contacted",
  "follow_up_due",
  "in_discussion",
  "negotiating",
  "secured",
  "campaign_active",
  "completed",
  "declined_closed",
] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export const PIPELINE_STAGE_LABELS: Record<PipelineStage, string> = {
  discovered: "Discovered",
  shortlisted: "Shortlisted",
  ready_to_contact: "Ready to contact",
  contacted: "Contacted",
  follow_up_due: "Follow-up due",
  in_discussion: "In discussion",
  negotiating: "Negotiating",
  secured: "Secured",
  campaign_active: "Campaign active",
  completed: "Completed",
  declined_closed: "Declined or closed",
};

export const TEMPLATE_KINDS = [
  "initial_inquiry",
  "affiliate_application",
  "follow_up_1",
  "follow_up_2",
  "sponsorship_proposal",
  "negotiation_response",
  "partnership_renewal",
] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export const TEMPLATE_LABELS: Record<TemplateKind, string> = {
  initial_inquiry: "Initial partnership inquiry",
  affiliate_application: "Affiliate application",
  follow_up_1: "First follow-up",
  follow_up_2: "Second follow-up",
  sponsorship_proposal: "Sponsorship proposal",
  negotiation_response: "Negotiation response",
  partnership_renewal: "Partnership renewal",
};

export const CONTACT_TYPES = [
  "creator_application",
  "affiliate_signup",
  "partnership_email",
  "contact_form",
  "business_representative",
  "creator_provided",
] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  creator_application: "Creator partnership application",
  affiliate_signup: "Affiliate program registration",
  partnership_email: "Published partnership email",
  contact_form: "Official contact form",
  business_representative: "Business representative",
  creator_provided: "Creator-provided contact",
};
/** Contact discovery priority (spec §17.3). */
export const CONTACT_PRIORITY: Record<ContactType, number> = {
  creator_application: 0,
  affiliate_signup: 1,
  partnership_email: 2,
  contact_form: 3,
  business_representative: 4,
  creator_provided: 5,
};

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

/** Integer minor units (e.g. cents). */
export const minorSchema = z.number().int().safe();
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);
export const probabilitySchema = z.number().min(0).max(1);

/* ------------------------------------------------------------------ */
/* Creator profile                                                     */
/* ------------------------------------------------------------------ */

export const distributionSchema = z.record(z.string().max(40), z.number().min(0).max(1));

export const videoInputSchema = z.object({
  externalId: z.string().max(64).optional(),
  title: z.string().min(1).max(300),
  description: z.string().max(5000).optional().default(""),
  transcript: z.string().max(20000).optional(),
  views: z.number().int().min(0).nullable().optional(),
  likes: z.number().int().min(0).nullable().optional(),
  comments: z.number().int().min(0).nullable().optional(),
  publishedAt: z.string().max(40).nullable().optional(),
  durationSeconds: z.number().int().min(0).nullable().optional(),
  thumbnailUrl: webUrl().max(500).nullable().optional(),
  isSponsored: z.boolean().optional(),
});
export type VideoInput = z.infer<typeof videoInputSchema>;

/** Creator fields with no defaults: the base for both create (defaults added) and patch. */
const creatorFields = z.object({
  creatorName: z.string().min(1).max(120),
  channelName: z.string().min(1).max(120),
  platform: z.enum(PLATFORMS),
  channelUrl: webUrl().max(300).nullable().optional(),
  subscribers: z.number().int().min(0).nullable().optional(),
  medianViews: z.number().int().min(0),
  uploadsPerMonth: z.number().min(0).max(200).nullable().optional(),
  primaryNiche: z.string().max(40),
  secondaryNiches: z.array(z.string().max(40)).max(6),
  geography: distributionSchema,
  ageDistribution: distributionSchema,
  genderDistribution: distributionSchema,
  /** Optional creator-supplied scenario assumption for outbound CTR (0–1). */
  scenarioCtr: probabilitySchema.nullable().optional(),
  avatarUrl: z.string().max(500).nullable().optional(),
  /** "new" (Beta) marks a channel without enough history: typical views is then the creator's own estimate. */
  stage: z.enum(["established", "new"]),
});

export const creatorInputSchema = creatorFields.extend({
  secondaryNiches: creatorFields.shape.secondaryNiches.default([]),
  geography: distributionSchema.default({}),
  ageDistribution: distributionSchema.default({}),
  genderDistribution: distributionSchema.default({}),
  stage: creatorFields.shape.stage.default("established"),
});
export type CreatorInput = z.infer<typeof creatorInputSchema>;
/**
 * Built from the fields without defaults. Zod 4 applies a default inside `.partial()`, so a patch
 * derived from `creatorInputSchema` turned every omitted field into its default: editing one setting
 * wiped the audience geography and secondary niches.
 */
export const creatorPatchSchema = creatorFields.partial();

/* ------------------------------------------------------------------ */
/* Forecast assumptions                                                */
/* ------------------------------------------------------------------ */

/** Explicit creator overrides. Any field set here is labeled "User assumption". */
const assumptionFields = z.object({
  placement: z.enum(PLACEMENTS),
  windowDays: z.number().int().min(1).max(365),
  expectedHits: z.number().int().min(0).nullable().optional(),
  eligibleExposure: probabilitySchema.nullable().optional(),
  ctr: probabilitySchema.nullable().optional(),
  cvr: probabilitySchema.nullable().optional(),
  /** lead_to_sale / trial_to_paid / install_to_qualified */
  secondaryCvr: probabilitySchema.nullable().optional(),
  approvalRate: probabilitySchema.nullable().optional(),
  averageOrderValueMinor: minorSchema.min(0).nullable().optional(),
  commissionPct: z.number().min(0).max(100).nullable().optional(),
  payoutPerConversionMinor: minorSchema.min(0).nullable().optional(),
  guaranteedFeeMinor: minorSchema.min(0),
  campaignCostsMinor: minorSchema.min(0),
  recurringMonths: z.number().int().min(1).max(24),
  monthlyRetention: probabilitySchema.nullable().optional(),
  currency: currencySchema,
  /** Prior strength m for Beta-Binomial personalization (explicit modeling assumption). */
  priorStrength: z.number().min(1).max(100000),
});
export const assumptionsSchema = assumptionFields.extend({
  placement: assumptionFields.shape.placement.default("integration"),
  windowDays: assumptionFields.shape.windowDays.default(30),
  guaranteedFeeMinor: assumptionFields.shape.guaranteedFeeMinor.default(0),
  campaignCostsMinor: assumptionFields.shape.campaignCostsMinor.default(0),
  recurringMonths: assumptionFields.shape.recurringMonths.default(1),
  currency: assumptionFields.shape.currency.default("USD"),
  priorStrength: assumptionFields.shape.priorStrength.default(200),
});
/** Only the keys sent, never defaults (see creatorPatchSchema): an override must not reset what it doesn't mention. */
export const assumptionsPatchSchema = assumptionFields.partial();
export type Assumptions = z.infer<typeof assumptionsSchema>;
export type AssumptionsInput = z.input<typeof assumptionsSchema>;

/* ------------------------------------------------------------------ */
/* Sponsor submissions / valuation                                     */
/* ------------------------------------------------------------------ */

export const sponsorSubmitSchema = z.object({
  brandName: z.string().min(1).max(120),
  website: webUrl().max(300).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  industry: z.string().max(40).nullable().optional(),
  productVertical: z.string().max(40),
  programUrl: webUrl().max(500).nullable().optional(),
  conversionEvent: z.enum(CONVERSION_EVENTS).default("purchase"),
  compensationModels: z.array(z.enum(COMPENSATION_MODELS)).default(["unknown"]),
  commissionPct: z.number().min(0).max(100).nullable().optional(),
  payoutPerConversionMinor: minorSchema.min(0).nullable().optional(),
  guaranteedFeeMinor: minorSchema.min(0).nullable().optional(),
  priceMinMinor: minorSchema.min(0).nullable().optional(),
  priceMaxMinor: minorSchema.min(0).nullable().optional(),
  currency: currencySchema.default("USD"),
  cookieDays: z.number().int().min(0).max(3650).nullable().optional(),
  contactEmail: z.string().email().max(200).nullable().optional(),
  contactUrl: webUrl().max(500).nullable().optional(),
  targetMarkets: z.array(z.string().max(10)).default([]),
  notes: z.string().max(2000).nullable().optional(),
});
export type SponsorSubmit = z.infer<typeof sponsorSubmitSchema>;

export const extractRequestSchema = z.object({ url: webUrl().max(2000) });

export const forecastRequestSchema = z.object({
  creatorId: z.string().max(64),
  sponsorId: z.string().max(80),
  programId: z.string().max(100).nullable().optional(),
  assumptions: assumptionsPatchSchema.optional(),
});
export type ForecastRequest = z.infer<typeof forecastRequestSchema>;

/* ------------------------------------------------------------------ */
/* Outreach                                                            */
/* ------------------------------------------------------------------ */

export const opportunityCreateSchema = z.object({
  sponsorId: z.string().max(80),
  programId: z.string().max(100).nullable().optional(),
  stage: z.enum(PIPELINE_STAGES).default("shortlisted"),
  forecastId: z.string().max(64).nullable().optional(),
});
export const opportunityPatchSchema = z.object({
  stage: z.enum(PIPELINE_STAGES).optional(),
  contactName: z.string().max(120).nullable().optional(),
  contactEmail: z.string().email().max(200).nullable().optional(),
  contactUrl: webUrl().max(500).nullable().optional(),
  proposedTerms: z.string().max(4000).nullable().optional(),
  agreedTerms: z.string().max(4000).nullable().optional(),
  agreedGuaranteedFeeMinor: minorSchema.min(0).nullable().optional(),
  agreedCommissionPct: z.number().min(0).max(100).nullable().optional(),
  agreedPayoutMinor: minorSchema.min(0).nullable().optional(),
  agreedCurrency: currencySchema.nullable().optional(),
  optedOut: z.boolean().optional(),
  forecastId: z.string().max(64).nullable().optional(),
});
export const draftRequestSchema = z.object({
  kind: z.enum(TEMPLATE_KINDS),
  includeProjections: z.boolean().default(false),
  conceptNote: z.string().max(1000).optional(),
});
export const messageCreateSchema = z.object({
  direction: z.enum(["outbound", "inbound"]),
  kind: z.enum(TEMPLATE_KINDS).nullable().optional(),
  subject: z.string().max(300),
  body: z.string().max(20000),
  status: z.enum(["draft", "sent", "received"]).default("draft"),
  channel: z.enum(["email", "application_form", "contact_form", "social_dm", "other"]).default("email"),
});
export const confirmSentSchema = z.object({ messageId: z.string().max(64), sentAt: z.string().max(40).optional() });
export const followUpSchema = z.object({ dueDate: z.string().max(40).optional(), note: z.string().max(500).optional() });
export const taskPatchSchema = z.object({
  status: z.enum(["open", "done", "skipped"]).optional(),
  dueDate: z.string().max(40).optional(),
});
export const noteCreateSchema = z.object({ body: z.string().min(1).max(5000) });
export const closeSchema = z.object({ reason: z.enum(["declined", "no_response", "opted_out", "not_a_fit", "other"]), note: z.string().max(1000).optional() });

/* ------------------------------------------------------------------ */
/* Campaigns                                                           */
/* ------------------------------------------------------------------ */

export const campaignCreateSchema = z.object({
  opportunityId: z.string().max(64).nullable().optional(),
  sponsorId: z.string().max(80),
  programId: z.string().max(100).nullable().optional(),
  name: z.string().max(200).optional(),
  product: z.string().max(200).nullable().optional(),
  funnelType: z.enum(FUNNEL_TYPES).default("direct_sale"),
  contentUrl: webUrl().max(500).nullable().optional(),
  publishedAt: z.string().max(40).nullable().optional(),
  measurementWindowDays: z.number().int().min(1).max(365).default(30),
  guaranteedFeeMinor: minorSchema.min(0).default(0),
  commissionPct: z.number().min(0).max(100).nullable().optional(),
  payoutPerConversionMinor: minorSchema.min(0).nullable().optional(),
  campaignCostsMinor: minorSchema.min(0).default(0),
  currency: currencySchema.default("USD"),
  forecastId: z.string().max(64).nullable().optional(),
});

export const observationSchema = z.object({
  observedAt: z.string().max(40).optional(),
  hits: z.number().int().min(0).nullable().optional(),
  qualifiedExposures: z.number().int().min(0).nullable().optional(),
  outboundClicks: z.number().int().min(0).nullable().optional(),
  leads: z.number().int().min(0).nullable().optional(),
  sales: z.number().int().min(0).nullable().optional(),
  approvedConversions: z.number().int().min(0).nullable().optional(),
  merchantRevenueMinor: minorSchema.min(0).nullable().optional(),
  commissionsMinor: minorSchema.min(0).nullable().optional(),
  refunds: z.number().int().min(0).nullable().optional(),
  guaranteedCompensationMinor: minorSchema.min(0).nullable().optional(),
  campaignCostsMinor: minorSchema.min(0).nullable().optional(),
  attributionMethod: z.enum(["affiliate_link", "promo_code", "link_and_code", "brand_reported", "other"]).default("affiliate_link"),
  maturity: z.enum(["in_progress", "mature"]).default("mature"),
  dataSource: z.enum(["manual", "csv_import", "affiliate_report", "youtube_analytics", "file_import"]).default("manual"),
  notes: z.string().max(1000).nullable().optional(),
});
export type ObservationInput = z.infer<typeof observationSchema>;

/**
 * Past sponsorships read from the creator's own files (spreadsheets, reports, documents) and
 * confirmed by them. Each becomes a completed campaign with one observation; no forecast.
 */
const count = () => z.number().int().min(0).nullable().optional();
export const historyDealSchema = z.object({
  key: z.string().max(240).optional(),
  brand: z.string().trim().min(1).max(120),
  /** Catalog sponsor the name matched, if any; otherwise matched by name or created privately. */
  sponsorId: z.string().max(80).nullable().optional(),
  vertical: z.string().max(60).nullable().optional(),
  date: z.string().max(40).nullable().optional(),
  videoTitle: z.string().max(300).nullable().optional(),
  videoUrl: webUrl().max(500).nullable().optional(),
  placement: z.enum(PLACEMENTS).nullable().optional(),
  family: z.enum(CONVERSION_FAMILIES).default("sales"),
  feeMinor: minorSchema.min(0).nullable().optional(),
  currency: currencySchema.nullable().optional(),
  commissionPct: z.number().min(0).max(100).nullable().optional(),
  views: count(),
  clicks: count(),
  sales: count(),
  leads: count(),
  trials: count(),
  installs: count(),
  approved: count(),
  refunds: count(),
  revenueMinor: minorSchema.min(0).nullable().optional(),
  commissionsMinor: minorSchema.min(0).nullable().optional(),
  attribution: z.enum(["affiliate_link", "promo_code", "link_and_code", "brand_reported", "other"]).default("other"),
  maturity: z.enum(["in_progress", "mature"]).default("mature"),
  notes: z.string().max(1000).nullable().optional(),
});
export type HistoryDeal = z.infer<typeof historyDealSchema>;
export const historyImportSchema = z.object({
  creatorId: z.string().max(64),
  filenames: z.array(z.string().max(200)).max(50).default([]),
  deals: z.array(historyDealSchema).min(1).max(200),
});

/* ------------------------------------------------------------------ */
/* Content classification                                              */
/* ------------------------------------------------------------------ */

export const classifyRequestSchema = z.object({
  creatorId: z.string().max(64).optional(),
  items: z.array(z.object({ id: z.string().max(64).optional(), title: z.string().max(300), description: z.string().max(5000).optional(), transcript: z.string().max(20000).optional() })).min(1).max(200),
});
export const classificationCorrectionSchema = z.object({
  contentId: z.string().max(64),
  primaryNiche: z.string().max(40).optional(),
  topic: z.string().max(60).optional(),
  format: z.enum(CONTENT_FORMATS).optional(),
  commercialIntent: z.enum(COMMERCIAL_INTENTS).optional(),
});

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

/** The browser sends a PBKDF2-derived key, never the password (see authKey.ts). Password length is checked client-side. */
const authKeyField = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Expected a derived key, not a password");
export const MIN_PASSWORD_LENGTH = 10;
/**
 * Versions of the legal texts. Bump TERMS_VERSION when the Terms change materially, and
 * DATA_SHARING_VERSION when what is pooled or how it is used changes: consent given to an older
 * version is then asked for again.
 */
export const TERMS_VERSION = "2026-12-11";
export const DATA_SHARING_VERSION = "2026-12-11";

export const signupSchema = z.object({
  email: z.string().email().max(200),
  authKey: authKeyField,
  name: z.string().min(1).max(120),
  acceptTerms: z.literal(true, { message: "Please accept the Terms of Service to create an account" }),
});
/** Re-acceptance after the Terms change. The client must echo the version it showed. */
export const acceptTermsSchema = z.object({ version: z.literal(TERMS_VERSION, { message: "These terms are out of date. Reload and try again." }) });

export const dataSharingSchema = z.object({ share: z.boolean() });
export const loginSchema = z.object({ email: z.string().email().max(200), authKey: authKeyField });
/** Deleting the account needs the typed confirmation and the password again, so a stolen session alone can't do it. */
export const deleteAccountSchema = z.object({ confirm: z.literal("DELETE"), authKey: authKeyField });

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

export { CONTENT_FORMATS, PLACEMENTS, PLATFORMS, COMMERCIAL_INTENTS };
