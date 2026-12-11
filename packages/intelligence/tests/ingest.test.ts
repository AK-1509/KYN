/**
 * Import interpreter. Every table, brand and number here is a synthetic test fixture.
 */
import { describe, expect, it } from "vitest";
import { countryCode, dealsFromText, buildBrandIndex, interpretData, mapColumns, parseCount, parseDate, parseMoney, parsePercent, tableKind, type RawTable, type SponsorBrand } from "../src";

const BRANDS: SponsorBrand[] = [
  { id: "tg", name: "TunnelGuard", website: "https://tunnelguard.com", vertical: "vpn_security" },
  { id: "aw", name: "Alpha Whey", website: "https://alphawhey.com", vertical: "supplements" },
  { id: "ln", name: "Lingonaut", website: "https://lingonaut.app", vertical: "education" },
];
const ASOF = "2025-06-01T00:00:00Z";
const t = (source: string, headers: string[], rows: Array<Array<string | number | null>>): RawTable => ({ source, headers, rows });

describe("cell values", () => {
  it("reads counts, percentages, money and dates in common spreadsheet spellings", () => {
    expect(parseCount("12,400")).toBe(12400);
    expect(parseCount("12.4K")).toBe(12400);
    expect(parseCount("1.2M")).toBe(1_200_000);
    expect(parsePercent("2.5%")).toBeCloseTo(0.025);
    expect(parsePercent(0.025)).toBeCloseTo(0.025);
    expect(parseMoney("£1,500")).toMatchObject({ minor: 150000, currency: "GBP", currencyGuessed: false });
    expect(parseMoney("$2.5k")).toMatchObject({ minor: 250000, currency: "USD", currencyGuessed: true });
    expect(parseMoney("¥50000", "JPY")).toMatchObject({ minor: 50000, currency: "JPY" });
    expect(parseDate("Mar 4, 2024")).toBe("2024-03-04T00:00:00.000Z");
    expect(parseDate("2024-03-04T10:00:00Z")).toBe("2024-03-04T00:00:00.000Z");
    expect(parseDate("13/02/2024")).toBe("2024-02-13T00:00:00.000Z");
    expect(parseDate(45000, true)).toBe("2023-03-15T00:00:00.000Z");
    expect(parseDate(45000)).toBeNull();
    expect(countryCode("United States")).toBe("US");
    expect(countryCode("UK")).toBe("GB");
    expect(countryCode("Total")).toBeNull();
  });
});

describe("table recognition", () => {
  it("tells videos, geography, deals, performance and transactions apart by their headers", () => {
    const kind = (h: string[]) => tableKind(mapColumns(h));
    expect(kind(["Content", "Video title", "Video publish time", "Views", "Watch time (hours)"])).toBe("videos");
    expect(kind(["Geography", "Views", "Views (%)"])).toBe("geography");
    expect(kind(["Viewer age", "Views (%)"])).toBe("demographics");
    expect(kind(["Brand", "Fee", "Video", "Views", "Clicks", "Sales"])).toBe("deals");
    expect(kind(["Advertiser", "Date", "Clicks", "Sales", "Commission"])).toBe("performance");
    expect(kind(["Merchant", "Order ID", "Date", "Sale amount", "Status"])).toBe("transactions");
    expect(kind(["foo", "bar"])).toBe("unknown");
  });
});

describe("interpretData", () => {
  const studio = t("Table data.csv", ["Content", "Video title", "Video publish time", "Views", "Description"], [
    ["Total", "", "", 999999, ""],
    ["vid00001", "Budget travel in Lisbon", "Mar 1, 2025", 41000, "This video is sponsored by TunnelGuard. Get 60% off at tunnelguard.com/me"],
    ["vid00002", "Night trains of Europe", "Apr 2, 2025", 38000, "Thanks to Alpha Whey for sponsoring! Use code ME for 20% off"],
    ["vid00003", "Packing list", "Apr 20, 2025", 30000, "My gear list."],
    ["vid00004", "Cheap eats", "May 25, 2025", 20000, "My gear list."],
  ]);

  it("builds deals from a deal sheet and fills views from the channel export", () => {
    const deals = t("Deals.xlsx — 2025", ["Brand", "Go-live date", "Video", "Flat fee", "Link clicks", "Conversions"], [
      ["TunnelGuard", "2025-03-01", "Budget travel in Lisbon", "$2,500", 410, 31],
      ["Total", "", "", "$2,500", 410, 31],
    ]);
    const r = interpretData({ tables: [studio, deals], texts: [], brands: BRANDS, asOf: ASOF });
    expect(r.videos).toHaveLength(4);
    const tg = r.deals.find((d) => d.brand === "TunnelGuard")!;
    expect(tg).toMatchObject({ catalogBrandId: "tg", vertical: "vpn_security", date: "2025-03-01T00:00:00.000Z", views: 41000, clicks: 410, sales: 31, feeMinor: 250000, currency: "USD", currencyGuessed: true, family: "sales", attribution: "affiliate_link", maturity: "mature", hasResults: true, origin: "table", needsReview: false });
    expect(tg.notes.join(" ")).toMatch(/"\$" read as USD/);
    expect(tg.notes.join(" ")).toMatch(/views taken from the matching video/);
    // The description sponsor with no deal row is still listed, without results, for review.
    const aw = r.deals.find((d) => d.brand === "Alpha Whey")!;
    expect(aw).toMatchObject({ origin: "description", hasResults: false, date: "2025-04-02T00:00:00.000Z", videoTitle: "Night trains of Europe" });
    expect(r.profile.medianViews).toBe(34000);
    expect(r.datasets.find((d) => d.source === "Table data.csv")).toMatchObject({ kind: "videos", used: 4, skipped: 1 });
  });

  it("attaches a dated affiliate report to the deal it followed and adds approvals from statuses", () => {
    const deals = t("deals.csv", ["Sponsor", "Date", "Video URL", "Fee (GBP)"], [["Lingonaut", "2025-02-10", "https://youtu.be/abcdefgh", "1500"]]);
    const tx = t("network-export.csv", ["Merchant", "Order ID", "Transaction date", "Sale amount", "Commission", "Status"], [
      ["Lingonaut", "o1", "2025-02-11", "40.00", "4.00", "Approved"],
      ["Lingonaut", "o2", "2025-02-12", "40.00", "4.00", "Approved"],
      ["Lingonaut", "o3", "2025-02-15", "40.00", "4.00", "Reversed"],
      ["Lingonaut", "o4", "2024-01-01", "40.00", "4.00", "Approved"],
    ]);
    const r = interpretData({ tables: [deals, tx], texts: [], brands: BRANDS, asOf: ASOF, defaultCurrency: "GBP" });
    const main = r.deals.find((d) => d.date?.startsWith("2025-02-10"))!;
    expect(main).toMatchObject({ feeMinor: 150000, currency: "GBP", sales: 3, approved: 2, refunds: 1, revenueMinor: 12000, commissionsMinor: 1200, attribution: "affiliate_link", maturity: "mature" });
    // The 2024 order is before the deal: it becomes its own record rather than being folded in.
    const old = r.deals.find((d) => d.date?.startsWith("2024-01-01"))!;
    expect(old).toMatchObject({ sales: 1, approved: 1, origin: "table" });
  });

  it("derives clicks from CTR and keeps pending conversions out of approvals", () => {
    const sheet = t("tracker.csv", ["Brand", "Date", "Views", "CTR", "Sales", "Pending"], [["Alpha Whey", "2025-05-20", "10k", "1.5%", 12, null]]);
    const r = interpretData({ tables: [sheet], texts: [], brands: BRANDS, asOf: ASOF });
    const d = r.deals[0]!;
    expect(d.clicks).toBe(150);
    expect(d.notes.join(" ")).toMatch(/clicks = CTR × views/);
    expect(d.maturity).toBe("in_progress");
  });

  it("drops contradictory values instead of repairing them", () => {
    const sheet = t("bad.csv", ["Brand", "Date", "Views", "Clicks", "Sales", "Approved", "Refunds"], [["Alpha Whey", "2024-05-20", 100, 500, 40, 90, 70]]);
    const d = interpretData({ tables: [sheet], texts: [], brands: BRANDS, asOf: ASOF }).deals[0]!;
    expect(d.views).toBeNull();
    expect(d.approved).toBeNull();
    expect(d.refunds).toBeNull();
    expect(d.notes.join(" ")).toMatch(/views .* dropped/);
  });

  it("classifies families and attribution from which counts are present", () => {
    const sheet = t("mix.csv", ["Brand", "Date", "Clicks", "Trials", "Sales", "Installs", "Code uses", "Leads"], [
      ["A1", "2024-01-01", 100, 20, 5, null, null, null],
      ["A2", "2024-01-02", 100, null, null, 30, null, null],
      ["A3", "2024-01-03", null, null, null, null, 12, null],
      ["A4", "2024-01-04", 50, null, null, null, 4, null],
      ["A5", "2024-01-05", 50, null, null, null, null, 9],
    ]);
    const r = interpretData({ tables: [sheet], texts: [], brands: BRANDS, asOf: ASOF });
    const by = (b: string) => r.deals.find((d) => d.brand === b)!;
    expect(by("A1").family).toBe("subscriptions");
    expect(by("A2").family).toBe("installs");
    expect(by("A3")).toMatchObject({ family: "sales", attribution: "promo_code", sales: 12 });
    expect(by("A4").attribution).toBe("link_and_code");
    expect(by("A5").family).toBe("leads");
  });

  it("reads deals out of a recap email and merges them with the sheet row for the same deal", () => {
    const text = [
      "Hi! Quick recap of the TunnelGuard integration that went live on March 1, 2025:",
      "the video reached 41,200 views, link clicks: 415 and 33 new customers. Fee $2,500.",
      "",
      "Separately, Lingonaut — the spot from Jan 12, 2025 got 12k views, CTR 2% and 18 sign-ups.",
    ].join("\n");
    const found = dealsFromText({ source: "email.txt", text }, buildBrandIndex(BRANDS), "USD");
    expect(found.map((d) => d.brand)).toEqual(["TunnelGuard", "Lingonaut"]);
    expect(found[0]).toMatchObject({ views: 41200, clicks: 415, sales: 33, feeMinor: 250000, date: "2025-03-01T00:00:00.000Z" });
    expect(found[1]).toMatchObject({ views: 12000, clicks: 240, leads: 18, date: "2025-01-12T00:00:00.000Z" });

    const sheet = t("deals.csv", ["Brand", "Date", "Fee"], [["TunnelGuard", "2025-03-01", "USD 2500"]]);
    const r = interpretData({ tables: [sheet], texts: [{ source: "email.txt", text }], brands: BRANDS, asOf: ASOF });
    const tg = r.deals.filter((d) => d.brand === "TunnelGuard");
    expect(tg).toHaveLength(1);
    expect(tg[0]).toMatchObject({ clicks: 415, sales: 33, origin: "table" });
    expect(r.deals.find((d) => d.brand === "Lingonaut")).toMatchObject({ origin: "text", needsReview: true, family: "leads", attribution: "brand_reported" });
  });

  it("takes an unknown brand's name from a label and stops at the end of the sentence", () => {
    const found = dealsFromText({ source: "paste", text: "Sponsor: Tiny Kettle Co. The April 1, 2024 spot got 39,000 views, 200 link clicks and 12 sales." }, buildBrandIndex(BRANDS), null);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ brand: "Tiny Kettle Co", views: 39000, clicks: 200, sales: 12, date: "2024-04-01T00:00:00.000Z" });
  });

  it("keeps two bookings of the same brand apart when a report has no deal rows", () => {
    const report = t("network.csv", ["Advertiser", "Date", "Clicks", "Sales"], [
      ["Alpha Whey", "2024-01-02", 50, 2],
      ["Alpha Whey", "2024-01-05", 30, 1],
      ["Alpha Whey", "2024-06-01", 40, 3],
    ]);
    const deals = interpretData({ tables: [report], texts: [], brands: BRANDS, asOf: ASOF }).deals;
    expect(deals.map((d) => [d.date?.slice(0, 10), d.clicks, d.sales])).toEqual([["2024-06-01", 40, 3], ["2024-01-02", 80, 3]]);
  });

  it("reads Studio audience exports into shares and warns about unreadable tables", () => {
    const geo = t("Geography.csv", ["Geography", "Views", "Views (%)"], [["Total", 1000, "100%"], ["United States", 600, "60%"], ["United Kingdom", 300, "30%"], ["Brazil", 100, "10%"]]);
    const ages = t("Viewer age.csv", ["Viewer age", "Views (%)"], [["age18-24", "40"], ["age25-34", "60"]]);
    const junk = t("notes.csv", ["foo", "bar"], [["1", "2"]]);
    const r = interpretData({ tables: [geo, ages, junk], texts: [], brands: BRANDS, asOf: ASOF });
    expect(r.geography).toEqual({ US: 0.6, GB: 0.3, BR: 0.1 });
    expect(r.age).toEqual({ "18-24": 0.4, "25-34": 0.6 });
    expect(r.warnings.join(" ")).toMatch(/notes\.csv: no recognisable columns/);
  });

  it("is deterministic", () => {
    const sheet = t("deals.csv", ["Brand", "Date", "Clicks", "Sales"], [["Alpha Whey", "2024-01-01", 100, 3]]);
    const a = interpretData({ tables: [sheet], texts: [], brands: BRANDS, asOf: ASOF });
    const b = interpretData({ tables: [sheet], texts: [], brands: BRANDS, asOf: ASOF });
    expect(a).toEqual(b);
  });
});
