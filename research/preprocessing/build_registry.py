#!/usr/bin/env python3
"""Build packages/intelligence/benchmarks/registry.json (format: REGISTRY_FORMAT.md).

Inputs:
  research/preprocessing/published_benchmarks.json        hand-verified published figures
  research/preprocessing/outputs/rees46_*_funnel_stats.json  computed by rees46_funnel_stats.py

Only REES46 groups with >= MIN_DENOMINATOR units are emitted. All REES46-derived records are
broad_proxy (on-site e-commerce sessions, unknown traffic source) with commercialUseVerified=null.

Usage: python3 -I research/preprocessing/build_registry.py
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PRE = REPO / "research" / "preprocessing"
OUT = REPO / "packages" / "intelligence" / "benchmarks" / "registry.json"
VERIFIED_AT = "2026-12-09"
MIN_DENOMINATOR = 20_000

FIELDS = ["id", "source", "sourceUrl", "datasetVersion", "license", "commercialUseVerified",
          "funnelStage", "acquisitionChannel", "platform", "publisherType", "contentNiche",
          "productVertical", "merchant", "contentFormat", "geography", "priceBand", "numerator",
          "denominator", "rate", "valueMinor", "currency", "distribution", "measurementPeriod",
          "attributionWindow", "conversionDefinition", "aggregationMethod", "evidenceClass",
          "limitations", "verifiedAt", "derivation"]
STAGES = {"exposure_to_click", "click_to_purchase", "click_to_lead", "lead_to_sale", "click_to_trial",
          "trial_to_paid", "click_to_install", "install_to_qualified", "view_to_purchase",
          "cart_to_purchase", "approval_rate", "average_order_value"}
CHANNELS = {"organic_creator_video", "influencer_social", "affiliate_network_mixed", "paid_search",
            "paid_social", "display", "ecommerce_onsite", "landing_page_all_channels",
            "livestream_commerce", "unknown"}
EVIDENCE = {"merchant_observed", "comparable_benchmark", "broad_proxy"}
VERTICALS = {
    "supplements", "meal_kits", "fitness_equipment", "activewear", "wellness_apps", "functional_beverages", "sleep",
    "vpn_security", "productivity_saas", "website_builders", "password_managers", "personal_finance", "creator_tools",
    "cloud_storage", "ai_tools", "mobile_games", "pc_console_games", "streaming_services", "gaming_peripherals",
    "audiobooks_media", "audio", "smart_home", "computing_accessories", "mobile_accessories", "cameras_creator_gear",
    "grooming", "fragrance", "skincare", "apparel", "home_goods", "subscription_boxes", "travel", "online_courses",
    "language_learning", "coding_education", "books", "career_services"}

REES46_LICENSE = ("Data files © Original Authors (Kaggle); publisher grants free use with attribution "
                  "(\"You can use this dataset for free. Just mention the source of it\"); commercial use not addressed")
REES46_SOURCE = "REES46 Marketing Platform – eCommerce behavior data (Open CDP), via data.rees46.com"
GROUP_LABEL = {
    "audio": "electronics.audio.* excl. music_tools and microphone",
    "computing_accessories": "computers.peripherals.mouse + keyboard",
    "cameras_creator_gear": "electronics.camera.* + electronics.audio.microphone + computers.peripherals.camera",
    "fitness_equipment": "sport.trainer",
    "apparel": "apparel.*",
    "grooming": "appliances.personal.hair_cutter",
    "home_goods": "furniture.*",
}


def rees46_records() -> list[dict]:
    recs = []
    mc = PRE / "outputs" / "rees46_multicategory_funnel_stats.json"
    if mc.exists():
        d = json.loads(mc.read_text())
        months = sorted(d["months"].keys(), key=lambda m: dt.datetime.strptime(m, "%Y-%b"))
        period = f"{months[0]}..{months[-1]} ({len(months)} monthly files)"
        groups = d["pooled"]["groups"]
        rows = sum(v["base"]["rows"] for v in d["months"].values())
        cat_missing_pct = round(100 * sum(v["base"]["cat_missing"] for v in d["months"].values()) / rows)
        no_cart_pct = round(100 * groups["all_store"]["share_purchases_without_cart_event"])
        for g, gd in groups.items():
            if g.startswith("ctx_"):
                continue
            m = gd["view_to_purchase_session_product"]
            if not m["denominator"] or m["denominator"] < MIN_DENOMINATOR:
                continue
            vert = gd["kyn_product_vertical"]
            scope = "all categories" if g == "all_store" else f"category_code {GROUP_LABEL[g]}"
            recs.append({
                "id": f"rees46-multicategory-view-to-purchase-{g.replace('_', '-')}",
                "source": REES46_SOURCE + " (multi-category store)",
                "sourceUrl": "https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store",
                "datasetVersion": f"Kaggle lastUpdated 2019-12-09; files {period}",
                "license": REES46_LICENSE,
                "commercialUseVerified": None,
                "funnelStage": "view_to_purchase",
                "acquisitionChannel": "ecommerce_onsite",
                "platform": "web",
                "publisherType": None,
                "contentNiche": None,
                "productVertical": vert,
                "merchant": "anonymous large multi-category online store (REES46 client)",
                "contentFormat": "product page view",
                "geography": None,
                "priceBand": None,
                "numerator": m["numerator"],
                "denominator": m["denominator"],
                "rate": round(m["rate"], 6),
                "valueMinor": None,
                "currency": None,
                "distribution": None,
                "measurementPeriod": period,
                "attributionWindow": "same user_session",
                "conversionDefinition": (f"Share of (user_session, product) pairs with >=1 product view that also contain a purchase "
                                         f"event of the same product in the same session; {scope}. Exact-duplicate log rows removed."),
                "aggregationMethod": "pooled ratio of counts over all months",
                "evidenceClass": "broad_proxy",
                "limitations": ("Broad proxy for creator traffic. On-site e-commerce sessions of one anonymous store (traffic "
                                "source unknown; not creator traffic, not exposure-to-purchase). Category taxonomy is the store's own "
                                f"and partly noisy; ~{cat_missing_pct}% of deduplicated events lack category_code. 2019-2020 data, pre-/early-COVID, includes Black Friday/holiday months. "
                                "Same-session window undercounts purchases completed in later sessions. Geography and currency not published."),
                "verifiedAt": VERIFIED_AT,
                "derivation": (f"research/preprocessing/rees46_funnel_stats.py --store multicategory -> "
                               f"outputs/rees46_multicategory_funnel_stats.json pooled.groups.{g}.view_to_purchase_session_product"),
            })
        c = groups["all_store"]["cart_to_purchase_user_product_7d"]
        recs.append({
            "id": "rees46-multicategory-cart-to-purchase-7d-all-store",
            "source": REES46_SOURCE + " (multi-category store)",
            "sourceUrl": "https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store",
            "datasetVersion": f"Kaggle lastUpdated 2019-12-09; files {period}",
            "license": REES46_LICENSE, "commercialUseVerified": None,
            "funnelStage": "cart_to_purchase", "acquisitionChannel": "ecommerce_onsite", "platform": "web",
            "publisherType": None, "contentNiche": None, "productVertical": None,
            "merchant": "anonymous large multi-category online store (REES46 client)",
            "contentFormat": "add-to-cart event", "geography": None, "priceBand": None,
            "numerator": c["numerator"], "denominator": c["denominator"], "rate": round(c["rate"], 6),
            "valueMinor": None, "currency": None, "distribution": None, "measurementPeriod": period,
            "attributionWindow": "7 days after first cart event (same user, same product)",
            "conversionDefinition": ("Share of (user, product) pairs whose first logged cart event in a monthly file is followed by a "
                                     "purchase of the same product by the same user within 7 days; carts in the last 7 days of each "
                                     "file are excluded (censoring guard)."),
            "aggregationMethod": "pooled ratio of counts over all months",
            "evidenceClass": "broad_proxy",
            "limitations": ("Broad proxy for creator traffic. Cart events are incompletely logged in this dataset "
                            f"(~{no_cart_pct}% of purchased session-products have no cart event in the same session), "
                            "so this is P(purchase | logged cart), not a full checkout funnel. On-site sessions of one store; "
                            "traffic source unknown; not creator traffic."),
            "verifiedAt": VERIFIED_AT,
            "derivation": ("research/preprocessing/rees46_funnel_stats.py --store multicategory -> "
                           "pooled.groups.all_store.cart_to_purchase_user_product_7d"),
        })
    cs = PRE / "outputs" / "rees46_cosmetics_funnel_stats.json"
    if cs.exists():
        d = json.loads(cs.read_text())
        months = sorted(d["months"].keys(), key=lambda m: dt.datetime.strptime(m, "%Y-%b"))
        period = f"{months[0]}..{months[-1]} ({len(months)} monthly files)"
        m = d["pooled"]["groups"]["all_store"]["view_to_purchase_user_product_7d"]
        recs.append({
            "id": "rees46-cosmetics-view-to-purchase-7d-all-store",
            "source": REES46_SOURCE + " (cosmetics shop)",
            "sourceUrl": "https://www.kaggle.com/datasets/mkechinov/ecommerce-events-history-in-cosmetics-shop",
            "datasetVersion": f"Kaggle lastUpdated 2020-03-16; files {period}",
            "license": REES46_LICENSE, "commercialUseVerified": None,
            "funnelStage": "view_to_purchase", "acquisitionChannel": "ecommerce_onsite", "platform": "web",
            "publisherType": None, "contentNiche": None, "productVertical": None,
            "merchant": "anonymous medium-sized cosmetics online shop (REES46 client)",
            "contentFormat": "product page view", "geography": None, "priceBand": None,
            "numerator": m["numerator"], "denominator": m["denominator"], "rate": round(m["rate"], 6),
            "valueMinor": None, "currency": None, "distribution": None, "measurementPeriod": period,
            "attributionWindow": "7 days after first product view (same user, same product)",
            "conversionDefinition": ("Share of (user, product) pairs whose first view in a monthly file is followed by a purchase of "
                                     "the same product by the same user within 7 days; views in the last 7 days of each file excluded."),
            "aggregationMethod": "pooled ratio of counts over all months",
            "evidenceClass": "broad_proxy",
            "limitations": ("Broad proxy for creator traffic. Single cosmetics/beauty-supplies shop (mostly low-priced nail and beauty items; ~98% of events lack "
                            "category_code, so it is not mapped to a KYN vertical). In this log ~81% of purchased session-products have "
                            "no view of that product in the same session, so the user-level 7-day definition is used. Traffic source unknown; "
                            "not creator traffic; 2019-2020."),
            "verifiedAt": VERIFIED_AT,
            "derivation": ("research/preprocessing/rees46_funnel_stats.py --store cosmetics -> "
                           "pooled.groups.all_store.view_to_purchase_user_product_7d"),
        })
    return recs


def validate(rec: dict) -> None:
    rid = rec.get("id")
    assert list(rec.keys()) == FIELDS, f"{rid}: field order/set mismatch {set(rec) ^ set(FIELDS)}"
    assert rec["funnelStage"] in STAGES, rid
    assert rec["acquisitionChannel"] in CHANNELS, rid
    assert rec["evidenceClass"] in EVIDENCE, rid
    assert rec["productVertical"] is None or rec["productVertical"] in VERTICALS, rid
    if rec["funnelStage"] == "average_order_value":
        assert rec["rate"] is None and isinstance(rec["valueMinor"], int) and rec["currency"], rid
    else:
        assert rec["rate"] is not None and 0 <= rec["rate"] <= 1, rid
    if rec["numerator"] is not None:
        assert rec["derivation"], f"{rid}: counts require a derivation"
        assert abs(rec["numerator"] / rec["denominator"] - rec["rate"]) < 1e-5, rid
    if rec["evidenceClass"] != "broad_proxy" and rec["acquisitionChannel"] in {"ecommerce_onsite", "paid_search", "landing_page_all_channels"}:
        raise AssertionError(f"{rid}: on-site/paid-search/landing-page rates must be broad_proxy")
    assert rec["sourceUrl"].startswith("https://"), rid
    assert rec["conversionDefinition"] and rec["limitations"] and rec["verifiedAt"], rid


def main() -> None:
    published = json.loads((PRE / "published_benchmarks.json").read_text())
    records = [{k: r.get(k) for k in FIELDS} for r in published] + rees46_records()
    ids = [r["id"] for r in records]
    assert len(ids) == len(set(ids)), "duplicate ids"
    for r in records:
        validate(r)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n")
    json.loads(OUT.read_text())
    print(f"wrote {len(records)} records to {OUT}")
    for r in records:
        val = r["rate"] if r["rate"] is not None else f"{r['valueMinor']} {r['currency']} (minor)"
        print(f"  {r['id']:62s} {r['funnelStage']:20s} {str(r['productVertical']):22s} {val} {r['evidenceClass']}")


if __name__ == "__main__":
    main()
