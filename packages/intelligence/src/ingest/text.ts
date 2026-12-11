/**
 * Deals from free text: recap emails, contracts, briefs, notes, a table pasted as prose.
 *
 * Rule-based and conservative. The text is split at each brand mention (a catalog name, a
 * "Brand:"/"Sponsor:" label or a sponsor phrase), and the numbers between one brand mention and
 * the next are read only when a metric word sits right next to them ("12,400 views",
 * "clicks: 380", "fee $2,500", "CTR 1.2%"). A brand with no such number produces nothing. Every
 * deal read from text is marked for review.
 */
import { brandsInText, sponsorPhraseNames, type BrandIndex } from "../sponsorship/detect";
import { emptyMetrics, placementOf, type DealRecord, type Metrics } from "./tables";
import { parseCount, parseDate, parseMoney, parsePercent } from "./values";

export interface RawText {
  source: string;
  text: string;
}

type CountKey = "views" | "clicks" | "sales" | "leads" | "trials" | "installs" | "approved" | "refunds" | "codeUses";

const METRIC_WORDS: Array<[string, CountKey]> = [
  ["approved sales|approved conversions|approved orders|confirmed sales", "approved"],
  ["code uses|code redemptions|redemptions|promo code uses|coupon uses|uses of the code", "codeUses"],
  ["video views|views|plays|downloads|impressions", "views"],
  ["link clicks|unique clicks|clicks", "clicks"],
  ["free trials|trial starts|trials", "trials"],
  ["app installs|installs", "installs"],
  ["sign-ups|sign ups|signups|registrations|leads", "leads"],
  ["purchases|orders|sales|conversions|new customers|customers|transactions", "sales"],
  ["refunds|returns|chargebacks|reversals|cancellations", "refunds"],
];

const NUM = "(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.(\\d+))?\\s?([kKmM])?(?![\\d%])";

function countsIn(seg: string): { metrics: Partial<Record<CountKey, number>>; words: string[] } {
  const metrics: Partial<Record<CountKey, number>> = {};
  const words: string[] = [];
  let rest = seg;
  for (const [alts, key] of METRIC_WORDS) {
    // "12,400 views" or "views: 12,400" / "views were 12.4k". The first hit per metric wins.
    const after = new RegExp(`(?<![$£€\\d.,])${NUM}\\s+(?:total\\s+|unique\\s+|link\\s+)?(?:${alts})\\b`, "i");
    const before = new RegExp(`\\b(?:${alts})\\b\\s*(?:[:=–-]|were|was|of|came to|totall?ed|:?\\s*)\\s*${NUM}`, "i");
    const m = rest.match(after) ?? rest.match(before);
    if (!m || metrics[key] !== undefined) continue;
    const n = parseCount(`${m[1]}${m[2] ? `.${m[2]}` : ""}${m[3] ?? ""}`);
    if (n == null) continue;
    metrics[key] = n;
    words.push(m[0].trim());
    // Remove the match so "approved sales" isn't read again as "sales".
    rest = rest.replace(m[0], " ");
  }
  return { metrics, words };
}

const MONEY = "((?:US|CA|C|AU|A|NZ)?[$£€₹]\\s?\\d[\\d,]*(?:\\.\\d+)?\\s?[kK]?(?:\\s?(?:USD|GBP|EUR|CAD|AUD))?|\\d[\\d,]*(?:\\.\\d+)?\\s?[kK]?\\s?(?:USD|GBP|EUR|CAD|AUD))";

function moneyIn(seg: string, currency: string | null) {
  const fee = seg.match(new RegExp(`\\b(?:flat fee|sponsorship fee|fee|rate|paid(?: us| me)?|payment|budget|price|compensation|deal value|contract value)\\b[^\\d$£€₹\\n]{0,24}${MONEY}`, "i")) ?? seg.match(new RegExp(`${MONEY}\\s+(?:flat\\s+)?(?:fee|sponsorship|integration|for the (?:video|integration|spot))`, "i"));
  const revenue = seg.match(new RegExp(`${MONEY}\\s+(?:in\\s+)?(?:revenue|in sales|of sales|gmv|order value)`, "i")) ?? seg.match(new RegExp(`\\b(?:revenue|gmv|sales value)\\b[^\\d$£€₹\\n]{0,16}${MONEY}`, "i"));
  const commission = seg.match(new RegExp(`${MONEY}\\s+(?:in\\s+)?(?:commission|affiliate earnings)`, "i")) ?? seg.match(new RegExp(`\\b(?:commission(?:s)? (?:earned|paid)|affiliate earnings|commissions?)\\b[^\\d$£€₹%\\n]{0,16}${MONEY}`, "i"));
  return {
    fee: fee ? parseMoney(fee[1]!, currency) : null,
    revenue: revenue ? parseMoney(revenue[1]!, currency) : null,
    commission: commission ? parseMoney(commission[1]!, currency) : null,
  };
}

interface Mention {
  name: string;
  at: number;
}

const LABEL = /\b(?:brand|sponsor|client|partner|advertiser|company)\s*[:–-]\s*([^\n,;|]{2,40}?)(?=\s*(?:[\n,;|(]|\.\s|\.?$))/gim;

function mentions(text: string, index: BrandIndex): Mention[] {
  const out: Mention[] = [];
  for (const { brand, at } of brandsInText(text, index)) out.push({ name: brand.name, at });
  for (const { name, at } of sponsorPhraseNames(text)) if (!out.some((m) => Math.abs(m.at - at) < 40 && m.name.toLowerCase() === name.toLowerCase())) out.push({ name, at });
  for (const m of text.matchAll(LABEL)) {
    const name = m[1]!.trim().replace(/[.!]+$/, "");
    if (name && !out.some((o) => Math.abs(o.at - m.index!) < 60)) out.push({ name, at: m.index! });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function dealsFromText(input: RawText, index: BrandIndex, defaultCurrency: string | null): DealRecord[] {
  const text = input.text.replace(/\r/g, "").slice(0, 200_000);
  const ms = mentions(text, index);
  // A brand repeated within one segment ("NordVPN … NordVPN's link") stays one segment.
  const segments: Array<{ name: string; start: number; end: number }> = [];
  for (const m of ms) {
    const last = segments[segments.length - 1];
    if (last && last.name.toLowerCase() === m.name.toLowerCase()) continue;
    if (last) last.end = m.at;
    segments.push({ name: m.name, start: m.at, end: text.length });
  }
  const deals: DealRecord[] = [];
  for (const s of segments) {
    const seg = text.slice(s.start, s.end);
    const { metrics, words } = countsIn(seg);
    const money = moneyIn(seg, defaultCurrency);
    const ctr = seg.match(/\b(?:ctr|click[- ]through(?: rate)?)\b[^\d\n]{0,12}(\d+(?:\.\d+)?)\s?%/i);
    const cvr = seg.match(/\bconversion rate\b[^\d\n]{0,12}(\d+(?:\.\d+)?)\s?%/i);
    const pct = seg.match(/(\d+(?:\.\d+)?)\s?%\s?(?:commission|rev(?:enue)?[- ]share)/i) ?? seg.match(/\bcommission(?: rate)?\b[^\d\n]{0,12}(\d+(?:\.\d+)?)\s?%/i);
    const anything = Object.keys(metrics).length > 0 || money.fee || money.revenue || money.commission || ctr || pct;
    if (!anything) continue;
    const m: Metrics = { ...emptyMetrics(), ...metrics };
    const derived = [`read from text: ${[...words, money.fee ? "fee" : ""].filter(Boolean).slice(0, 4).join("; ")}`];
    if (m.clicks == null && ctr && m.views != null) {
      m.clicks = Math.round((parsePercent(`${ctr[1]}%`) ?? 0) * m.views);
      derived.push("clicks = CTR × views");
    }
    if (m.sales == null && cvr && m.clicks != null) {
      m.sales = Math.round((parsePercent(`${cvr[1]}%`) ?? 0) * m.clicks);
      derived.push("conversions = conversion rate × clicks");
    }
    m.revenueMinor = money.revenue?.minor ?? null;
    m.commissionsMinor = money.commission?.minor ?? null;
    const url = seg.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{6,}/i);
    deals.push({
      ...m,
      brand: s.name.slice(0, 120),
      date: parseDate(seg),
      videoTitle: null,
      videoUrl: url?.[0] ?? null,
      placement: placementOf(seg.match(/\b(dedicated(?: video)?|integration|mid-?roll|pre-?roll|shout-?out|mention|short|reel)\b/i)?.[1] ?? null),
      feeMinor: money.fee?.minor ?? null,
      currency: money.fee?.currency ?? money.revenue?.currency ?? money.commission?.currency ?? defaultCurrency,
      currencyGuessed: money.fee?.currencyGuessed ?? money.revenue?.currencyGuessed ?? false,
      commissionPct: pct ? Number(pct[1]) : null,
      derived,
      source: input.source,
    });
  }
  return deals;
}
