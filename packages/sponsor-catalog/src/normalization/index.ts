import { z } from "zod";
import { COMPENSATION_MODELS, CONVERSION_EVENTS, INDUSTRIES, PROGRAM_STATUSES, VERTICALS } from "@kyn/shared";

const url = z.string().url().refine((u) => /^https:\/\//.test(u) || /^http:\/\//.test(u), "must be http(s)");
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

export const programSeedSchema = z.object({
  name: z.string().min(1),
  programType: z.enum(["affiliate", "creator_partnership", "ambassador", "sponsorship", "referral"]),
  status: z.enum(PROGRAM_STATUSES),
  network: z.string().nullable(),
  programUrl: url.nullable(),
  applicationUrl: url.nullable(),
  compensationModels: z.array(z.enum(COMPENSATION_MODELS)).min(1),
  commissionRatePct: z.number().min(0).max(100).nullable(),
  commissionRateMaxPct: z.number().min(0).max(100).nullable(),
  payoutPerConversionMinor: z.number().int().min(0).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  cookieDays: z.number().int().min(0).max(3650).nullable(),
  conversionEvent: z.enum(CONVERSION_EVENTS).nullable(),
  termsExcerpt: z.string().max(600).nullable(),
  termsSourceUrl: url.nullable(),
});

export const sponsorSeedSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  brandName: z.string().min(1),
  website: url,
  description: z.string().min(1).max(600),
  industry: z.enum(INDUSTRIES),
  productVerticals: z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1),
  targetMarkets: z.array(z.string().min(2).max(6)).default([]),
  programs: z.array(programSeedSchema).default([]),
  products: z
    .array(
      z.object({
        name: z.string().min(1),
        vertical: z.string(),
        priceMinMinor: z.number().int().min(0).nullable(),
        priceMaxMinor: z.number().int().min(0).nullable(),
        currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
        sourceUrl: url.nullable(),
      }),
    )
    .default([]),
  contacts: z
    .array(
      z.object({
        type: z.enum(["creator_application", "affiliate_signup", "partnership_email", "contact_form", "business_representative"]),
        value: z.string().min(3),
        sourceUrl: url,
      }),
    )
    .default([]),
  sources: z.array(z.object({ url, title: z.string(), kind: z.string() })).min(1),
  verifiedAt: isoDay,
  verificationMethod: z.enum(["fetched_official_page", "fetched_network_listing", "search_result_only"]),
  notes: z.string().nullable().optional(),
});
export type SponsorSeed = z.infer<typeof sponsorSeedSchema>;

const KNOWN_VERTICALS = new Set(Object.values(VERTICALS).flat());

export interface NormalizeReport {
  accepted: SponsorSeed[];
  rejected: Array<{ id: string; errors: string[] }>;
  warnings: string[];
  duplicates: string[];
}

function normalizeUrl(u: string | null): string | null {
  if (!u) return u;
  try {
    const x = new URL(u.trim());
    x.hash = "";
    for (const p of [...x.searchParams.keys()]) if (/^utm_|^(ref|fbclid|gclid)$/i.test(p)) x.searchParams.delete(p);
    return x.toString();
  } catch {
    return u;
  }
}

export function normalizeSeeds(raw: unknown[]): NormalizeReport {
  const accepted: SponsorSeed[] = [];
  const rejected: NormalizeReport["rejected"] = [];
  const warnings: string[] = [];
  const duplicates: string[] = [];
  const seen = new Map<string, SponsorSeed>();
  const seenDomains = new Map<string, string>();

  for (const r of raw) {
    const parsed = sponsorSeedSchema.safeParse(r);
    const rid = (r as { id?: string })?.id ?? "(no id)";
    if (!parsed.success) {
      rejected.push({ id: rid, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
      continue;
    }
    const s = parsed.data;
    s.website = normalizeUrl(s.website)!;
    s.targetMarkets = [...new Set(s.targetMarkets.map((m) => m.toUpperCase()))];
    for (const p of s.programs) {
      p.programUrl = normalizeUrl(p.programUrl);
      p.applicationUrl = normalizeUrl(p.applicationUrl);
      p.termsSourceUrl = normalizeUrl(p.termsSourceUrl);
      // A publicly stated rate must have a source; otherwise drop it rather than keep an unsourced number.
      if ((p.commissionRatePct != null || p.payoutPerConversionMinor != null || p.cookieDays != null) && !p.termsSourceUrl && !p.programUrl) {
        warnings.push(`${s.id}: commercial terms without a source URL were removed`);
        p.commissionRatePct = null;
        p.commissionRateMaxPct = null;
        p.payoutPerConversionMinor = null;
        p.cookieDays = null;
      }
      if (p.payoutPerConversionMinor != null && !p.currency) warnings.push(`${s.id}: payout without currency`);
      if (p.status === "verified_open" && !p.programUrl && !p.applicationUrl) {
        warnings.push(`${s.id}: verified_open program without a program/application URL downgraded to prospective`);
        p.status = "prospective";
      }
    }
    for (const c of s.contacts) {
      if (c.type === "partnership_email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.value)) warnings.push(`${s.id}: malformed partnership email`);
    }
    for (const v of s.productVerticals) if (!KNOWN_VERTICALS.has(v)) warnings.push(`${s.id}: non-taxonomy vertical "${v}"`);

    const domain = (() => {
      try {
        return new URL(s.website).hostname.replace(/^www\./, "");
      } catch {
        return s.website;
      }
    })();
    // Same id, or same website domain AND same normalized brand name (marketplaces like amazon.com host many brands).
    const nameKey = s.brandName.toLowerCase().replace(/[^a-z0-9]/g, "");
    const domainHit = seenDomains.get(`${domain}|${nameKey}`);
    const prior = seen.get(s.id) ?? (domainHit ? seen.get(domainHit) : undefined);
    if (prior) {
      duplicates.push(`${s.id} (duplicate of ${prior.id})`);
      // merge programs/sources/contacts into the first record
      prior.programs.push(...s.programs.filter((p) => !prior.programs.some((q) => q.name === p.name)));
      prior.sources.push(...s.sources.filter((x) => !prior.sources.some((y) => y.url === x.url)));
      prior.contacts.push(...s.contacts.filter((x) => !prior.contacts.some((y) => y.value === x.value)));
      continue;
    }
    seen.set(s.id, s);
    seenDomains.set(`${domain}|${nameKey}`, s.id);
    accepted.push(s);
  }
  return { accepted, rejected, warnings, duplicates };
}

/** Best program status for display: verified open beats prospective beats historical beats unavailable. */
export function bestStatus(programs: Array<{ status: string }>): string {
  const order = ["verified_open", "prospective", "historical", "unavailable"];
  const sorted = programs.map((p) => p.status).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return sorted[0] ?? "prospective";
}
