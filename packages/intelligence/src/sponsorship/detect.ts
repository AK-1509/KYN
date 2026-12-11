/**
 * Sponsor-placement detection from public video text (title and description).
 *
 * A brand counts as a sponsor of a video only when a line that names it (by brand name, alias or
 * website domain) also carries a disclosure or offer cue ("sponsored by", "#ad", "use code",
 * "20% off", "free trial"), or when an explicit sponsor phrase names it ("thanks to X for
 * sponsoring"). A brand that is merely mentioned (a review, a comparison) is not a sponsor.
 * Brands outside the catalog are kept under a slug id, because a repeat does not need a catalog
 * record to be counted.
 *
 * Detection never produces a rate. It records which brands paid to appear, with the evidence.
 */

export interface SponsorBrand {
  id: string;
  name: string;
  aliases?: string[];
  website?: string | null;
  /** Product vertical from the catalog (null for brands without one). */
  vertical: string | null;
  /** Listed price of the brand's main product, in minor units, when the catalog has a source for it. */
  priceMinor?: number | null;
  priceCurrency?: string | null;
}

export interface SponsorVideo {
  id: string;
  title: string;
  description?: string | null;
  publishedAt: string | null;
  views?: number | null;
  format?: string | null;
  topic?: string | null;
}

export type OfferMechanic = "promo_code" | "discount" | "free_trial" | "free_gift";

export interface DetectionEvidence {
  line: string;
  cues: string[];
  matchedBy: "name" | "domain" | "sponsor_phrase";
}

export interface DetectedSponsor {
  brandId: string;
  brandName: string;
  inCatalog: boolean;
  offers: OfferMechanic[];
  /** Largest "N% off" stated on a line naming this brand. */
  discountPct: number | null;
  evidence: DetectionEvidence[];
  /** Normalised supporting lines, used to recognise description templates repeated in every video. */
  lineKeys: string[];
}

const SPONSOR_CUES: Array<[RegExp, string]> = [
  [/\bsponsor(?:ed|ing|s)?\b/i, "sponsor"],
  [/\bbrought to you by\b/i, "brought_to_you_by"],
  [/\b(?:in (?:paid )?partnership with|partnered with|paid partnership)\b/i, "partnership"],
  [/(?:^|[\s(])#(?:ad|sponsored)\b/i, "hashtag_ad"],
];

const OFFER_CUES: Array<[RegExp, OfferMechanic]> = [
  [/\b(?:use|with|enter|apply) (?:my |our |the )?(?:promo |discount |coupon )?code\b|\b(?:promo|discount|coupon) code\b/i, "promo_code"],
  [/\b\d{1,3} ?% off\b|\bpercent off\b/i, "discount"],
  [/\bfree trial\b|\btry (?:it )?(?:for )?free\b/i, "free_trial"],
  [/\bfree (?:gift|shipping|months?|bottle|sample)\b/i, "free_gift"],
];

/** Hosts that are platforms or link shorteners, never the sponsoring brand. */
const PLATFORM_HOSTS = new Set([
  "youtube", "youtu", "instagram", "twitter", "x", "tiktok", "facebook", "fb", "patreon", "discord", "discordapp", "twitch",
  "amzn", "amazon", "bit", "linktr", "linktree", "geni", "kit", "spotify", "apple", "google", "goo", "reddit", "threads",
  "snapchat", "pinterest", "linkedin", "github", "medium", "substack", "tinyurl", "ow", "t", "lnk", "beacons", "gofundme", "ko-fi", "buymeacoffee",
]);

/** Explicit sponsor phrases in original case: the captured group is the brand name. */
const NAME = "([A-Z0-9][\\w&'+-]*(?:\\.(?:com|io|co|org|net|app|gg|ai|tv))?(?:[ ](?:[A-Z0-9][\\w&'+-]*))?(?:[ ](?:[A-Z0-9][\\w&'+-]*))?)";
const SPONSOR_PHRASES: RegExp[] = [
  new RegExp(`\\b[Ss]ponsored by ${NAME}`, "g"),
  new RegExp(`\\b[Tt]hanks? (?:to )?${NAME} for sponsoring`, "g"),
  new RegExp(`\\b[Bb]rought to you by ${NAME}`, "g"),
  new RegExp(`\\b[Tt]oday'?s (?:video |episode )?sponsor(?: is|:|,)? ${NAME}`, "g"),
  new RegExp(`\\b(?:[Ii]n (?:paid )?partnership with|[Pp]artnered with) ${NAME}`, "g"),
];

const RUN = /[a-z0-9]+/g;
const HOST = /(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?=[/\s?#)\]]|$)/g;

export function brandSlug(s: string): string {
  return s.toLowerCase().replace(/\.(com|io|co|org|net|app|gg|ai|tv)$/, "").replace(/[^a-z0-9]+/g, "");
}

/** Registrable label of a host: "shop.example.co.uk" → "example". */
function hostLabel(host: string): string {
  const parts = host.split(".");
  if (parts.length >= 3 && parts[parts.length - 2]!.length <= 3 && parts[parts.length - 1]!.length === 2) return parts[parts.length - 3]!;
  return parts[parts.length - 2] ?? host;
}

export interface BrandIndex {
  /** First token → candidate phrases (token arrays) and their brand. */
  byFirstToken: Map<string, Array<{ tokens: string[]; brand: SponsorBrand }>>;
  byHost: Map<string, SponsorBrand>;
  bySlug: Map<string, SponsorBrand>;
}

export function buildBrandIndex(brands: SponsorBrand[]): BrandIndex {
  const byFirstToken: BrandIndex["byFirstToken"] = new Map();
  const byHost = new Map<string, SponsorBrand>();
  const bySlug = new Map<string, SponsorBrand>();
  for (const b of brands) {
    for (const phrase of [b.name, ...(b.aliases ?? [])]) {
      const tokens = phrase.toLowerCase().match(RUN) ?? [];
      // A single short token ("X", "Go") would match ordinary words.
      if (!tokens.length || (tokens.length === 1 && tokens[0]!.length < 3)) continue;
      const list = byFirstToken.get(tokens[0]!) ?? [];
      list.push({ tokens, brand: b });
      byFirstToken.set(tokens[0]!, list);
      if (!bySlug.has(brandSlug(phrase))) bySlug.set(brandSlug(phrase), b);
    }
    if (b.website) {
      try {
        const host = new URL(b.website).hostname.replace(/^www\./, "");
        byHost.set(host, b);
        if (!bySlug.has(hostLabel(host))) bySlug.set(hostLabel(host), b);
      } catch {
        /* a malformed website simply isn't indexed */
      }
    }
  }
  return { byFirstToken, byHost, bySlug };
}

/** Every cue regex needs one of these substrings, so lines without any skip the regexes. */
const CUE_HINT = /sponsor|brought|partner|#ad|code|% ?off|percent|free/;
const PHRASE_HINT = /sponsor|brought|partner/;
const NO_CUES = { sponsor: [] as string[], offers: [] as OfferMechanic[] };

function lineCues(line: string, lower: string): { sponsor: string[]; offers: OfferMechanic[] } {
  if (!CUE_HINT.test(lower)) return NO_CUES;
  return {
    sponsor: SPONSOR_CUES.filter(([re]) => re.test(line)).map(([, c]) => c),
    offers: OFFER_CUES.filter(([re]) => re.test(line)).map(([, c]) => c),
  };
}

function namesInLine(lower: string, index: BrandIndex): SponsorBrand[] {
  const tokens = lower.match(RUN) ?? [];
  const out: SponsorBrand[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (const cand of index.byFirstToken.get(tokens[i]!) ?? []) {
      if (cand.tokens.every((t, j) => tokens[i + j] === t)) out.push(cand.brand);
    }
  }
  return out;
}

function hostsInLine(lower: string): string[] {
  return [...lower.matchAll(HOST)].map((m) => m[1]!).filter((h) => !/\.(?:png|jpe?g|gif|mp4)$/.test(h));
}

/** Exact host, then each parent domain ("go.brand.com" → "brand.com"). */
function brandForHost(host: string, index: BrandIndex): SponsorBrand | null {
  for (let h = host; h.includes("."); h = h.slice(h.indexOf(".") + 1)) {
    const b = index.byHost.get(h);
    if (b) return b;
  }
  return null;
}

const normLine = (line: string) => line.toLowerCase().replace(/\s+/g, " ").trim();

/** Detects the sponsors of one video. Deterministic; order follows first appearance. */
export function detectSponsors(video: SponsorVideo, index: BrandIndex): DetectedSponsor[] {
  const lines = [video.title, ...(video.description ?? "").split(/\r?\n/)].map((l) => l.trim()).filter(Boolean);
  const found = new Map<string, DetectedSponsor>();
  const add = (id: string, name: string, inCatalog: boolean, line: string, cues: string[], offers: OfferMechanic[], matchedBy: DetectionEvidence["matchedBy"]) => {
    let d = found.get(id);
    if (!d) found.set(id, (d = { brandId: id, brandName: name, inCatalog, offers: [], discountPct: null, evidence: [], lineKeys: [] }));
    for (const o of offers) if (!d.offers.includes(o)) d.offers.push(o);
    const pct = [...line.matchAll(/\b(\d{1,3}) ?% off\b/gi)].map((m) => Number(m[1])).filter((n) => n > 0 && n <= 100);
    if (pct.length) d.discountPct = Math.max(d.discountPct ?? 0, ...pct);
    if (!d.evidence.some((e) => e.line === line)) d.evidence.push({ line: line.slice(0, 200), cues: [...cues, ...offers], matchedBy });
    const key = normLine(line);
    if (!d.lineKeys.includes(key)) d.lineKeys.push(key);
  };

  // A header line such as "TODAY'S SPONSOR:" with no brand passes its cue to the next line.
  let carried: string[] = [];
  for (const line of lines) {
    const lower = line.toLowerCase();
    const cues = lineCues(line, lower);
    const sponsorCues = [...cues.sponsor, ...carried];
    const qualifies = sponsorCues.length > 0 || cues.offers.length > 0;
    let matchedHere = false;

    if (qualifies) {
      for (const b of namesInLine(lower, index)) {
        add(b.id, b.name, true, line, sponsorCues, cues.offers, "name");
        matchedHere = true;
      }
      for (const host of lower.includes(".") ? hostsInLine(lower) : []) {
        const b = brandForHost(host, index);
        if (b) {
          add(b.id, b.name, true, line, sponsorCues, cues.offers, "domain");
          matchedHere = true;
        } else if (cues.offers.length > 0 || sponsorCues.length > 0) {
          const label = hostLabel(host);
          if (PLATFORM_HOSTS.has(label) || label.length < 3) continue;
          const known = index.bySlug.get(label);
          if (known) add(known.id, known.name, true, line, sponsorCues, cues.offers, "domain");
          else add(`ext:${label}`, label, false, line, sponsorCues, cues.offers, "domain");
          matchedHere = true;
        }
      }
    }
    for (const re of PHRASE_HINT.test(lower) ? SPONSOR_PHRASES : []) {
      for (const m of line.matchAll(re)) {
        const raw = m[1]!.replace(/[.,!:;]+$/, "");
        const slug = brandSlug(raw);
        if (slug.length < 3 || PLATFORM_HOSTS.has(slug)) continue;
        const known = index.bySlug.get(slug) ?? namesInLine(raw.toLowerCase(), index)[0];
        if (known) add(known.id, known.name, true, line, ["sponsor_phrase"], cues.offers, "sponsor_phrase");
        else add(`ext:${slug}`, raw, false, line, ["sponsor_phrase"], cues.offers, "sponsor_phrase");
        matchedHere = true;
      }
    }
    carried = cues.sponsor.length > 0 && !matchedHere ? cues.sponsor : [];
  }
  return [...found.values()];
}

/** A brand named in free text: an exact catalog name or alias, else null. */
export function matchBrand(name: string, index: BrandIndex): SponsorBrand | null {
  const slug = brandSlug(name);
  return index.bySlug.get(slug) ?? namesInLine(name.toLowerCase(), index)[0] ?? null;
}

/** Catalog brands named anywhere in a line of text, in order of appearance (with their offsets). */
export function brandsInText(text: string, index: BrandIndex): Array<{ brand: SponsorBrand; at: number }> {
  const toks = [...text.toLowerCase().matchAll(RUN)].map((m) => ({ t: m[0], at: m.index! }));
  const out: Array<{ brand: SponsorBrand; at: number }> = [];
  toks.forEach((tok, i) => {
    for (const cand of index.byFirstToken.get(tok.t) ?? [])
      if (cand.tokens.every((t, j) => toks[i + j]?.t === t) && !out.some((o) => o.at === tok.at && o.brand.id === cand.brand.id)) out.push({ brand: cand.brand, at: tok.at });
  });
  return out;
}

/** Names captured by explicit sponsor phrases ("sponsored by X", "thanks to X for sponsoring"), with offsets. */
export function sponsorPhraseNames(text: string): Array<{ name: string; at: number }> {
  const out: Array<{ name: string; at: number }> = [];
  for (const re of SPONSOR_PHRASES)
    for (const m of text.matchAll(re)) {
      const name = m[1]!.replace(/[.,!:;]+$/, "");
      if (brandSlug(name).length >= 3 && !PLATFORM_HOSTS.has(brandSlug(name))) out.push({ name, at: m.index! });
    }
  return out.sort((a, b) => a.at - b.at);
}
