"""Invariant checks for packages/intelligence/benchmarks/registry.json.

Contract: packages/intelligence/benchmarks/REGISTRY_FORMAT.md
Run:  python3 -m pytest -q research/tests/test_registry.py
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "packages" / "intelligence" / "benchmarks" / "registry.json"
SEED_FORMAT = ROOT / "packages" / "sponsor-catalog" / "SEED_FORMAT.md"

FIELDS = [
    "id", "source", "sourceUrl", "datasetVersion", "license", "commercialUseVerified", "funnelStage",
    "acquisitionChannel", "platform", "publisherType", "contentNiche", "productVertical", "merchant",
    "contentFormat", "geography", "priceBand", "numerator", "denominator", "rate", "valueMinor", "currency",
    "distribution", "measurementPeriod", "attributionWindow", "conversionDefinition", "aggregationMethod",
    "evidenceClass", "limitations", "verifiedAt", "derivation",
]
FUNNEL_STAGES = {
    "exposure_to_click", "click_to_purchase", "click_to_lead", "lead_to_sale", "click_to_trial",
    "trial_to_paid", "click_to_install", "install_to_qualified", "view_to_purchase", "cart_to_purchase",
    "approval_rate", "average_order_value",
}
CHANNELS = {
    "organic_creator_video", "influencer_social", "affiliate_network_mixed", "paid_search", "paid_social",
    "display", "ecommerce_onsite", "landing_page_all_channels", "livestream_commerce", "unknown",
}
EVIDENCE = {"merchant_observed", "comparable_benchmark", "broad_proxy"}
# Channels that REGISTRY_FORMAT.md says are only broad proxies for creator traffic.
PROXY_ONLY_CHANNELS = {"paid_search", "ecommerce_onsite", "landing_page_all_channels"}
DIST_KEYS = {"p10", "p25", "median", "p75", "p90", "sd"}
RATE_TOL = 0.005


def _vertical_slugs() -> set[str]:
    text = SEED_FORMAT.read_text(encoding="utf-8")
    section = text.split("## Vertical taxonomy", 1)[1].split("\n## ", 1)[0]
    return set(re.findall(r"`([a-z0-9_]+)`", section))


@pytest.fixture(scope="module")
def records() -> list[dict]:
    data = json.loads(REGISTRY.read_text(encoding="utf-8"))
    assert isinstance(data, list), "registry.json must be a JSON array"
    return data


def test_registry_not_empty(records):
    assert len(records) > 0


def test_ids_unique(records):
    ids = [r["id"] for r in records]
    assert len(ids) == len(set(ids))


def test_exact_field_set(records):
    for r in records:
        assert list(r.keys()) == FIELDS, r.get("id")


def test_enums(records):
    for r in records:
        assert r["funnelStage"] in FUNNEL_STAGES, r["id"]
        assert r["acquisitionChannel"] in CHANNELS, r["id"]
        assert r["evidenceClass"] in EVIDENCE, r["id"]
        assert r["commercialUseVerified"] in (True, False, None), r["id"]


def test_source_url_is_http(records):
    for r in records:
        assert re.match(r"^https?://\S+$", r["sourceUrl"]), r["id"]


def test_numerator_denominator_paired(records):
    for r in records:
        assert (r["numerator"] is None) == (r["denominator"] is None), r["id"]
        if r["numerator"] is not None:
            assert isinstance(r["numerator"], int) and isinstance(r["denominator"], int), r["id"]
            assert 0 <= r["numerator"] <= r["denominator"] and r["denominator"] > 0, r["id"]


def test_rate_matches_counts(records):
    for r in records:
        if r["numerator"] is not None:
            assert r["rate"] is not None, r["id"]
            assert abs(r["rate"] - r["numerator"] / r["denominator"]) <= RATE_TOL, r["id"]


def test_rate_bounds_and_aov(records):
    for r in records:
        if r["funnelStage"] == "average_order_value":
            assert r["rate"] is None, r["id"]
            assert isinstance(r["valueMinor"], int) and r["valueMinor"] > 0, r["id"]
            assert isinstance(r["currency"], str) and re.fullmatch(r"[A-Z]{3}", r["currency"]), r["id"]
            assert r["numerator"] is None and r["denominator"] is None, r["id"]
        else:
            assert r["rate"] is not None and 0.0 <= r["rate"] <= 1.0, r["id"]
            assert r["valueMinor"] is None, r["id"]


def test_distribution_keys(records):
    for r in records:
        d = r["distribution"]
        if d is not None:
            assert set(d) <= DIST_KEYS and d, r["id"]
            assert all(isinstance(v, (int, float)) for v in d.values()), r["id"]


def test_product_vertical_slugs(records):
    slugs = _vertical_slugs()
    assert len(slugs) >= 30, "failed to parse vertical taxonomy from SEED_FORMAT.md"
    for r in records:
        assert r["productVertical"] is None or r["productVertical"] in slugs, r["id"]


def test_proxy_channels_are_broad_proxy(records):
    for r in records:
        if r["acquisitionChannel"] in PROXY_ONLY_CHANNELS:
            assert r["evidenceClass"] == "broad_proxy", r["id"]
            assert "proxy" in r["limitations"].lower(), r["id"]


def test_required_text_and_dates(records):
    for r in records:
        assert r["conversionDefinition"].strip() and r["limitations"].strip(), r["id"]
        dt.date.fromisoformat(r["verifiedAt"])
        if r["derivation"] is not None:
            # computed records must point at a script in the repo
            script = r["derivation"].split()[0]
            assert (ROOT / script).exists(), r["id"]
