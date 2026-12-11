/**
 * Repeat-sponsorship engine. All channels, brands and videos here are synthetic test fixtures.
 */
import { describe, expect, it } from "vitest";
import { analyzeSponsorships, buildBrandIndex, detectSponsors, type SponsorBrand, type SponsorVideo, type SponsorshipChannel } from "../src";

const BRANDS: SponsorBrand[] = [
  { id: "whey", name: "Alpha Whey", website: "https://www.alphawhey.com", vertical: "supplements", priceMinor: 3000, priceCurrency: "USD" },
  { id: "greens", name: "Daily Greens", website: "https://dailygreens.com", vertical: "supplements", priceMinor: 4000, priceCurrency: "USD" },
  { id: "creat", name: "Creatino", website: "https://creatino.com", vertical: "supplements", priceMinor: 2500, priceCurrency: "USD" },
  { id: "elec", name: "Electra Salts", website: "https://electrasalts.com", vertical: "supplements", priceMinor: 3500, priceCurrency: "USD" },
  { id: "vpn1", name: "TunnelGuard", website: "https://tunnelguard.com", vertical: "vpn_security", priceMinor: 9000, priceCurrency: "USD" },
  { id: "vpn2", name: "ShieldLine", website: "https://shieldline.com", vertical: "vpn_security", priceMinor: 8000, priceCurrency: "USD" },
  { id: "vpn3", name: "Hidely", website: "https://hidely.com", vertical: "vpn_security", priceMinor: 10000, priceCurrency: "USD" },
  { id: "vpn4", name: "PortGate", website: "https://portgate.com", vertical: "vpn_security", priceMinor: 12000, priceCurrency: "USD" },
];

const T0 = Date.parse("2022-01-10T00:00:00Z");
const at = (d: number) => new Date(T0 + d * 86_400_000).toISOString();
const ASOF = at(1200);

const v = (id: string, day: number, description: string, extra: Partial<SponsorVideo> = {}): SponsorVideo => ({ id, title: `Video ${id}`, description, publishedAt: at(day), views: 10000, ...extra });
const supp = (b: SponsorBrand) => `This video is sponsored by ${b.name}. Use code TEST for 20% off at ${b.website!.replace("https://", "")}`;
const vpn = (b: SponsorBrand) => `Thanks to ${b.name} for sponsoring! Try it free at ${b.website!.replace("https://", "")}`;

/** Supplements come back every 90 days (3 bookings each); VPNs are booked once and never return. */
function channel(id: string, niche = "fitness"): SponsorshipChannel {
  const videos: SponsorVideo[] = [];
  BRANDS.slice(0, 4).forEach((b, i) => [0, 90, 180].forEach((d, j) => videos.push(v(`${id}-${b.id}-${j}`, 10 + i * 5 + d, supp(b), { format: "review", topic: "supplement_reviews" }))));
  BRANDS.slice(4).forEach((b, i) => videos.push(v(`${id}-${b.id}`, 30 + i * 7, vpn(b), { format: "vlog", topic: "daily_vlogs" })));
  for (let i = 0; i < 10; i++) videos.push(v(`${id}-plain-${i}`, 300 + i * 20, "Full workout below. No equipment needed."));
  return { id, niche, videos };
}

describe("sponsor detection", () => {
  const index = buildBrandIndex(BRANDS);

  it("counts a brand only when its line carries a disclosure or offer cue", () => {
    expect(detectSponsors(v("a", 0, supp(BRANDS[0]!)), index).map((d) => d.brandId)).toEqual(["whey"]);
    expect(detectSponsors(v("b", 0, "I compared Alpha Whey and Daily Greens for this review."), index)).toEqual([]);
  });

  it("matches by website domain and records offers and discount depth", () => {
    const [d] = detectSponsors(v("c", 0, "Go to https://dailygreens.com/kyn and use code KYN for 25% off"), index);
    expect(d).toMatchObject({ brandId: "greens", inCatalog: true, discountPct: 25 });
    expect(d!.offers).toEqual(expect.arrayContaining(["promo_code", "discount"]));
    expect(d!.evidence[0]!.matchedBy).toBe("domain");
  });

  it("keeps sponsors outside the catalog under a slug id", () => {
    const found = detectSponsors(v("d", 0, "Thanks to Moonbrew Coffee for sponsoring today's video."), index);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ brandId: "ext:moonbrewcoffee", inCatalog: false });
  });

  it("carries a sponsor header to the next line and ignores platform links", () => {
    const found = detectSponsors(v("e", 0, "TODAY'S SPONSOR:\nhttps://hidely.com/creator\n\nSponsored by my Patreon supporters: https://patreon.com/me"), index);
    expect(found.map((d) => d.brandId)).toEqual(["vpn3"]);
  });
});

describe("repeat-sponsorship signals", () => {
  it("groups packages into one booking and censors bookings whose window is still open", () => {
    const ch: SponsorshipChannel = {
      id: "c",
      niche: "fitness",
      videos: [
        v("p1", 0, supp(BRANDS[0]!)),
        v("p2", 14, supp(BRANDS[0]!)),
        v("p3", 28, supp(BRANDS[0]!)), // same package
        v("p4", 150, supp(BRANDS[0]!)), // renewal (122 days after the package ended)
        v("q1", 900, supp(BRANDS[1]!)), // lapsed: window elapsed, never returned
        v("r1", 1150, supp(BRANDS[2]!)), // censored: 50 days before asOf
        // Ordinary uploads in between: identical sponsor copy across a package is not a template.
        ...Array.from({ length: 12 }, (_, i) => v(`f${i}`, 7 + i * 14, "Full workout below.")),
      ],
    };
    const r = analyzeSponsorships([ch], BRANDS, { asOf: ASOF });
    const byBrand = (id: string) => r.bookings.filter((b) => b.brandId === id).map((b) => [b.placements, b.renewed]);
    expect(byBrand("whey")).toEqual([[3, true], [1, false]]);
    expect(byBrand("greens")).toEqual([[1, false]]);
    expect(byBrand("creat")).toEqual([[1, null]]);
    const c = r.channels[0]!;
    expect(c.retention).toMatchObject({ bookings: 4, eligible: 3, censored: 1, renewals: 1, indexStatus: "no_cross_channel_baseline", index: null });
    expect(c.repeatBrands).toBe(1);
    expect(c.limitations.join(" ")).toMatch(/renewal window/);
  });

  it("treats a brand line repeated in most videos as a standing link, not repeat bookings", () => {
    const line = "My gear: Alpha Whey (use code GEAR) https://alphawhey.com/gear";
    const videos = Array.from({ length: 8 }, (_, i) => v(`g${i}`, i * 60, `Episode notes.\n${line}`));
    const r = analyzeSponsorships([{ id: "g", niche: "fitness", videos }], BRANDS, { asOf: ASOF });
    expect(r.bookings).toHaveLength(0);
    expect(r.channels[0]!.standingPartnerships).toEqual([expect.objectContaining({ brandId: "whey", videos: 8 })]);
  });

  it("infers category, price, format and timing assumptions from which brands come back", () => {
    const r = analyzeSponsorships([channel("fit")], BRANDS, { asOf: ASOF });
    const a = r.channels[0]!.audience;
    const cat = Object.fromEntries(a.categoryInterests.segments.map((s) => [s.key, s]));
    expect(cat.supplements).toMatchObject({ eligible: 12, renewals: 8, signal: "above" });
    expect(cat.vpn_security).toMatchObject({ eligible: 4, renewals: 0, signal: "below" });
    expect(a.priceSensitivity.conclusion).toBe("price_sensitive");
    expect(a.priceSensitivity.byListedPrice!.segments.find((s) => s.key === "below_median_price")!.signal).toBe("above");
    expect(a.videoType.byFormat.segments[0]!.key).toBe("review");
    expect(a.seasonality.returnMonths.reduce((s, m) => s + m.renewals, 0)).toBe(8);
    expect(a.seasonality.summary).toMatch(/not conversion dates/);
    // Shrunk rates stay probabilities and sit between the raw rate and the group rate.
    for (const s of a.categoryInterests.segments) {
      expect(s.posteriorMean!).toBeGreaterThanOrEqual(0);
      expect(s.posteriorMean!).toBeLessThanOrEqual(1);
    }
    expect(cat.supplements!.posteriorMean!).toBeLessThan(cat.supplements!.rawRate!);
  });

  it("marks segments with too few finished bookings as insufficient", () => {
    const r = analyzeSponsorships([{ id: "s", niche: "fitness", videos: [v("1", 0, supp(BRANDS[0]!)), v("2", 100, supp(BRANDS[0]!)), v("3", 10, vpn(BRANDS[4]!))] }], BRANDS, { asOf: ASOF });
    expect(r.channels[0]!.audience.categoryInterests.segments.every((s) => s.signal === "insufficient")).toBe(true);
    expect(r.channels[0]!.audience.priceSensitivity.conclusion).toBe("insufficient_data");
  });

  it("adjusts for brand mix with a leave-one-channel-out baseline", () => {
    // Channel "same" renews exactly the brands that renew elsewhere; channel "better" also keeps VPNs that lapse elsewhere.
    const better = channel("better");
    BRANDS.slice(4).forEach((b, i) => better.videos.push(v(`better-${b.id}-r`, 30 + i * 7 + 120, vpn(b), { format: "vlog" })));
    const r = analyzeSponsorships([channel("base1"), channel("base2"), channel("same"), better], BRANDS, { asOf: ASOF });
    const idx = (id: string) => r.channels.find((c) => c.channelId === id)!.retention;
    expect(idx("same").indexStatus).toBe("available");
    expect(idx("same").index!).toBeLessThan(idx("better").index!);
    expect(idx("better").index!).toBeGreaterThan(1);
    const niche = r.niches.find((n) => n.niche === "fitness")!;
    expect(niche).toMatchObject({ channels: 4, channelsWithBaseline: 4 });
  });

  it("never infers a CPM from renewals; money comes only from the user's own fees", () => {
    const r = analyzeSponsorships([channel("fit")], BRANDS, { asOf: ASOF });
    expect(r.channels[0]!.cpm).toMatchObject({ status: "unavailable", byCurrency: [] });
    const anchored = analyzeSponsorships([channel("fit")], BRANDS, { asOf: ASOF }, [
      { channelId: "fit", feeMinor: 150000, currency: "USD", views: 60000, label: "Campaign A" },
      { channelId: "fit", feeMinor: 100000, currency: "USD", views: 50000, label: "Campaign B" },
    ]);
    expect(anchored.channels[0]!.cpm).toMatchObject({ status: "observed", byCurrency: [{ currency: "USD", medianCpmMinor: 2250, deals: 2 }] });
    expect(anchored.niches[0]!.cpm.status).toBe("observed");
  });

  it("is deterministic and depends on asOf, not the clock", () => {
    const a = analyzeSponsorships([channel("x")], BRANDS, { asOf: ASOF });
    const b = analyzeSponsorships([channel("x")], BRANDS, { asOf: ASOF });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const early = analyzeSponsorships([channel("x")], BRANDS, { asOf: at(200) });
    expect(early.channels[0]!.retention.censored).toBeGreaterThan(a.channels[0]!.retention.censored);
  });
});
