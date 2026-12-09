# Sponsor seed record format (canonical contract)

Owned by the coordinating agent. Catalog contributors MUST emit records in exactly this shape.
Files: `packages/sponsor-catalog/seed-data/*.json` — each file is a JSON array of `SponsorSeed`.

```ts
type Industry =
  | "fitness_nutrition_wellness" | "software_productivity" | "gaming_entertainment"
  | "consumer_technology" | "lifestyle_personal_care" | "education_professional";

type ProgramStatus = "verified_open" | "historical" | "prospective" | "unavailable";
// verified_open  = an official, currently reachable program/application page was verified on verifiedAt
// historical     = only evidence is a past public sponsorship (e.g. disclosed YouTube integration); NOT proof of current recruiting
// prospective    = brand is relevant and has a business contact path but no public program found
// unavailable    = program page states closed / paused / invite-only with no public path

type CompensationModel =
  | "cps_percent"        // % of order value per sale
  | "cps_flat"           // flat amount per sale
  | "cpl"                // per qualified lead
  | "cpa_trial"          // per free trial / signup
  | "recurring_percent"  // % of recurring subscription revenue
  | "cpi"                // per app install / registration
  | "flat_fee"           // guaranteed sponsorship fee
  | "product_seeding"    // free product / gifting
  | "hybrid"
  | "unknown";

type ConversionEvent = "purchase" | "lead" | "trial" | "paid_subscription" | "install" | "registration";

interface SponsorSeed {
  id: string;                    // kebab-case slug of brand, unique, e.g. "nordvpn"
  brandName: string;
  website: string;               // official homepage https URL
  description: string;           // 1–2 neutral sentences, written by you, no marketing claims
  industry: Industry;
  productVerticals: string[];    // slugs from the vertical taxonomy below
  targetMarkets: string[];       // ISO-3166 alpha-2 codes where program/product is available; ["GLOBAL"] only if stated
  programs: Array<{
    name: string;                // e.g. "NordVPN Affiliate Program"
    programType: "affiliate" | "creator_partnership" | "ambassador" | "sponsorship" | "referral";
    status: ProgramStatus;
    network: string | null;      // "in-house", "Impact", "CJ", "Awin", "ShareASale", "PartnerStack", "Rakuten", ... or null if unknown
    programUrl: string | null;   // official page describing the program
    applicationUrl: string | null;
    compensationModels: CompensationModel[];
    commissionRatePct: number | null;      // ONLY if publicly stated on an official or network page; if a range, use the lower bound and put the range in termsExcerpt
    commissionRateMaxPct: number | null;
    payoutPerConversionMinor: number | null; // integer minor units (cents) ONLY if publicly stated
    currency: string | null;     // ISO-4217
    cookieDays: number | null;   // attribution window in days ONLY if publicly stated
    conversionEvent: ConversionEvent | null;
    termsExcerpt: string | null; // short verbatim/near-verbatim quote of the stated terms (<= 300 chars)
    termsSourceUrl: string | null;
  }>;
  products: Array<{
    name: string;
    vertical: string;
    priceMinMinor: number | null; // integer cents, only from official pricing page
    priceMaxMinor: number | null;
    currency: string | null;
    sourceUrl: string | null;
  }>;
  contacts: Array<{
    type: "creator_application" | "affiliate_signup" | "partnership_email" | "contact_form" | "business_representative";
    value: string;               // URL or a PUBLICLY PUBLISHED role/partnership email (never a guessed or personal address)
    sourceUrl: string;           // page where it is published
  }>;
  sources: Array<{ url: string; title: string; kind: "official_program" | "official_site" | "network_listing" | "public_disclosure" | "pricing" }>;
  verifiedAt: string;            // ISO date you fetched/verified, e.g. "2026-12-09"
  verificationMethod: "fetched_official_page" | "fetched_network_listing" | "search_result_only";
  notes: string | null;          // caveats, e.g. "terms page requires login; commission not public"
}
```

## Vertical taxonomy (use these slugs)

- fitness_nutrition_wellness: `supplements`, `meal_kits`, `fitness_equipment`, `activewear`, `wellness_apps`, `functional_beverages`, `sleep`
- software_productivity: `vpn_security`, `productivity_saas`, `website_builders`, `password_managers`, `personal_finance`, `creator_tools`, `cloud_storage`, `ai_tools`
- gaming_entertainment: `mobile_games`, `pc_console_games`, `streaming_services`, `gaming_peripherals`, `audiobooks_media`
- consumer_technology: `audio`, `smart_home`, `computing_accessories`, `mobile_accessories`, `cameras_creator_gear`
- lifestyle_personal_care: `grooming`, `fragrance`, `skincare`, `apparel`, `home_goods`, `subscription_boxes`, `travel`
- education_professional: `online_courses`, `language_learning`, `coding_education`, `books`, `career_services`

If a brand truly does not fit, add a new snake_case vertical and list it in your final report.

## Hard rules
- Never invent commission rates, payouts, cookie windows, prices or contact details. Unknown = `null`.
- Never guess personal email addresses. Only publicly published role/partnership addresses or official URLs.
- A historical YouTube sponsorship does not make a program `verified_open`.
- Every record needs at least one source URL that you actually fetched (or, if fetching was blocked, mark `verificationMethod: "search_result_only"` and explain in `notes`).
