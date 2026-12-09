#!/usr/bin/env python3
"""Derive on-site e-commerce funnel statistics from the REES46 / Open CDP behaviour logs.

These are BROAD PROXIES for KYN: they describe sessions that are already on one (anonymous,
multi-category) store, irrespective of traffic source. They are NOT creator-traffic conversion
rates and NOT exposure-to-purchase rates. See research/DATA_LIMITATIONS.md.

License note: Kaggle license field "Data files (c) Original Authors"; the publisher states
"You can use this dataset for free. Just mention the source of it" (link to the Kaggle page and
REES46 Marketing Platform). Commercial use is not explicitly addressed -> registry records derived
from this script carry commercialUseVerified = null.
Source: REES46 Marketing Platform (https://rees46.com) via
https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store

Pipeline (DuckDB, streaming, bounded memory):
  1. each monthly CSV.gz -> parquet in research/datasets/cache/rees46/ with exact-duplicate rows removed
  2. per month, aggregate to (user_session, product_id) pairs and (user_session) units
  3. sum numerators / denominators across months (sessions crossing a month boundary are split;
     negligible) and report pooled ratios + Wilson 95% intervals + per-month spread.

Metrics (all within the same user_session):
  view_to_purchase_session_product : P(purchase of product p | session viewed product p)
  view_to_purchase_session_group   : P(any purchase in group g | session viewed any product in g)
  session_conversion (store-wide)  : P(session has >=1 purchase | session has >=1 view)
  cart_to_purchase_session_product : P(purchase of p | session carted p). NOTE: cart events are
                                     incompletely logged (many purchases have no cart event).
  purchase price stats per group   : item-level purchase prices (currency NOT stated by source)
  session order value (store-wide): sum of purchase prices per purchasing session (the source says
                                     multiple purchases in a session are one order); currency unknown.

Usage:
  python3 -I research/preprocessing/rees46_funnel_stats.py --store multicategory
  python3 -I research/preprocessing/rees46_funnel_stats.py --store cosmetics
"""
from __future__ import annotations

import argparse
import json
import math
import time
from pathlib import Path

import duckdb

REPO = Path(__file__).resolve().parents[2]
RAW = REPO / "research" / "datasets" / "raw"
CACHE = REPO / "research" / "datasets" / "cache" / "rees46"
OUT = REPO / "research" / "preprocessing" / "outputs"

STORE_DIRS = {"multicategory": "rees46_multicategory", "cosmetics": "rees46_cosmetics"}

# group_id -> (KYN productVertical slug or None, SQL predicate on category_code)
# Mappings are deliberately narrow; see research/DATA_DICTIONARY.md for the rationale.
GROUPS = {
    "all_store": (None, "TRUE"),
    "audio": ("audio", "category_code LIKE 'electronics.audio.%' AND category_code NOT LIKE 'electronics.audio.music_tools%' AND category_code <> 'electronics.audio.microphone'"),
    "computing_accessories": ("computing_accessories", "category_code IN ('computers.peripherals.mouse','computers.peripherals.keyboard')"),
    "cameras_creator_gear": ("cameras_creator_gear", "category_code LIKE 'electronics.camera.%' OR category_code IN ('electronics.audio.microphone','computers.peripherals.camera')"),
    "fitness_equipment": ("fitness_equipment", "category_code = 'sport.trainer'"),
    "apparel": ("apparel", "category_code LIKE 'apparel.%'"),
    "grooming": ("grooming", "category_code = 'appliances.personal.hair_cutter'"),
    "home_goods": ("home_goods", "category_code LIKE 'furniture.%'"),
    # context-only groups (no KYN vertical)
    "ctx_smartphone": (None, "category_code = 'electronics.smartphone'"),
    "ctx_category_code_missing": (None, "category_code IS NULL"),
}
PRICE_BANDS = [("lt25", 0, 25), ("25_100", 25, 100), ("100_300", 100, 300), ("ge300", 300, 1e12)]


def wilson(k: int, n: int, z: float = 1.959964) -> tuple[float | None, float | None]:
    if n == 0:
        return None, None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return c - h, c + h


def to_parquet(con, csv_gz: Path, store: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    pq = CACHE / f"{store}_{csv_gz.name.replace('.csv.gz', '')}.dedup.parquet"
    if pq.exists():
        return pq
    cols = ("{'event_time':'VARCHAR','event_type':'VARCHAR','product_id':'BIGINT','category_id':'BIGINT',"
            "'category_code':'VARCHAR','brand':'VARCHAR','price':'DOUBLE','user_id':'BIGINT','user_session':'VARCHAR'}")
    tmp = pq.with_suffix(".tmp")
    con.execute(f"""
        COPY (SELECT DISTINCT * FROM read_csv('{csv_gz}', header=true, columns={cols}))
        TO '{tmp}' (FORMAT parquet)""")
    tmp.rename(pq)
    return pq


def month_counts(con, pq: Path) -> dict:
    src = f"read_parquet('{pq}')"
    res: dict = {"groups": {}, "price_bands": {}}
    base = con.execute(f"""
        SELECT count(*) rows, count(DISTINCT user_id) users, count(DISTINCT user_session) sessions,
               min(event_time) t0, max(event_time) t1,
               sum((event_type='view')::INT) views, sum((event_type='cart')::INT) carts,
               sum((event_type='purchase')::INT) purchases,
               sum((event_type='remove_from_cart')::INT) removes,
               sum((category_code IS NULL)::INT) cat_missing, sum((brand IS NULL)::INT) brand_missing,
               sum((user_session IS NULL)::INT) session_missing
        FROM {src}""").fetchone()
    keys = ["rows", "users", "sessions", "t0", "t1", "views", "carts", "purchases", "removes",
            "cat_missing", "brand_missing", "session_missing"]
    res["base"] = dict(zip(keys, base))
    # session-product pairs (rows with NULL session excluded)
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE sp AS
        SELECT user_session, product_id, any_value(category_code) category_code, max(price) price,
               max((event_type='view')::INT) v, max((event_type='cart')::INT) c,
               max((event_type='purchase')::INT) p
        FROM {src} WHERE user_session IS NOT NULL GROUP BY 1, 2""")
    for g, (_, pred) in GROUPS.items():
        r = con.execute(f"""
            WITH s AS (SELECT * FROM sp WHERE {pred}),
                 sess AS (SELECT user_session, max(v) v, max(p) p FROM s GROUP BY 1)
            SELECT (SELECT sum(v) FROM s), (SELECT sum(v*p) FROM s),
                   (SELECT sum(c) FROM s), (SELECT sum(c*p) FROM s),
                   (SELECT sum(p) FROM s), (SELECT sum(p*(1-v)) FROM s),
                   (SELECT sum(v) FROM sess), (SELECT sum(v*p) FROM sess)""").fetchone()
        res["groups"][g] = {
            "sp_viewed": int(r[0] or 0), "sp_viewed_purchased": int(r[1] or 0),
            "sp_carted": int(r[2] or 0), "sp_carted_purchased": int(r[3] or 0),
            "sp_purchased": int(r[4] or 0), "sp_purchased_without_view": int(r[5] or 0),
            "sess_viewed": int(r[6] or 0), "sess_viewed_purchased": int(r[7] or 0),
        }
    # user-product pairs: purchase of p by the same user within 7 days after the first view (or
    # first cart) of p in this month file. Only first views/carts that are >= 7 days before the
    # file's last event are counted, so every unit has a full 7-day window (right-censoring guard).
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE up AS
        WITH e AS (SELECT user_id, product_id, category_code, price, event_type,
                          CAST(replace(event_time, ' UTC', '') AS TIMESTAMP) ts FROM {src}),
             lim AS (SELECT max(ts) - INTERVAL 7 DAY AS cutoff FROM e),
             f AS (SELECT user_id, product_id, any_value(category_code) category_code, max(price) price,
                          min(ts) FILTER (WHERE event_type='view') fv,
                          min(ts) FILTER (WHERE event_type='cart') fc
                   FROM e GROUP BY 1, 2),
             p AS (SELECT user_id, product_id, ts FROM e WHERE event_type='purchase')
        SELECT f.user_id, f.product_id, f.category_code, f.price,
               (f.fv IS NOT NULL AND f.fv <= (SELECT cutoff FROM lim))::INT AS v_ok,
               (f.fc IS NOT NULL AND f.fc <= (SELECT cutoff FROM lim))::INT AS c_ok,
               coalesce(max((p.ts >= f.fv AND p.ts <= f.fv + INTERVAL 7 DAY)::INT), 0) AS pv,
               coalesce(max((p.ts >= f.fc AND p.ts <= f.fc + INTERVAL 7 DAY)::INT), 0) AS pc
        FROM f LEFT JOIN p ON p.user_id = f.user_id AND p.product_id = f.product_id
        GROUP BY f.user_id, f.product_id, f.category_code, f.price, f.fv, f.fc""")
    for g, (_, pred) in GROUPS.items():
        r = con.execute(f"""SELECT sum(v_ok), sum(v_ok*pv), sum(c_ok), sum(c_ok*pc)
                            FROM up WHERE {pred}""").fetchone()
        res["groups"][g].update({
            "up7_viewed": int(r[0] or 0), "up7_viewed_purchased": int(r[1] or 0),
            "up7_carted": int(r[2] or 0), "up7_carted_purchased": int(r[3] or 0)})
    for b, lo, hi in PRICE_BANDS:
        r = con.execute(f"SELECT sum(v), sum(v*p) FROM sp WHERE price >= {lo} AND price < {hi}").fetchone()
        r2 = con.execute(f"SELECT sum(v_ok), sum(v_ok*pv) FROM up WHERE price >= {lo} AND price < {hi}").fetchone()
        res["price_bands"][b] = {"sp_viewed": int(r[0] or 0), "sp_viewed_purchased": int(r[1] or 0),
                                 "up7_viewed": int(r2[0] or 0), "up7_viewed_purchased": int(r2[1] or 0)}
    # daily store-wide session-product rate (for temporal spread)
    res["daily"] = con.execute(f"""
        WITH d AS (SELECT user_session, product_id, min(substr(event_time,1,10)) AS dday,
                          max((event_type='view')::INT) v, max((event_type='purchase')::INT) p
                   FROM {src} WHERE user_session IS NOT NULL GROUP BY 1,2)
        SELECT dday, sum(v), sum(v*p) FROM d GROUP BY 1 ORDER BY 1""").fetchall()
    return res


def price_stats(con, pqs: list[Path]) -> dict:
    files = "[" + ",".join(f"'{p}'" for p in pqs) + "]"
    out = {}
    for g, (_, pred) in GROUPS.items():
        r = con.execute(f"""
            SELECT count(*), avg(price), quantile_cont(price, [0.1,0.25,0.5,0.75,0.9])
            FROM read_parquet({files}) WHERE event_type='purchase' AND ({pred})""").fetchone()
        if r[0]:
            q = r[2]
            out[g] = {"n_purchase_events": r[0], "mean": round(r[1], 2),
                      "p10": round(q[0], 2), "p25": round(q[1], 2), "median": round(q[2], 2),
                      "p75": round(q[3], 2), "p90": round(q[4], 2)}
    r = con.execute(f"""
        WITH o AS (SELECT user_session, sum(price) v FROM read_parquet({files})
                   WHERE event_type='purchase' AND user_session IS NOT NULL GROUP BY 1)
        SELECT count(*), avg(v), quantile_cont(v, [0.1,0.25,0.5,0.75,0.9]) FROM o""").fetchone()
    q = r[2]
    out["_session_order_value_all_store"] = {
        "n_orders": r[0], "mean": round(r[1], 2), "p10": round(q[0], 2), "p25": round(q[1], 2),
        "median": round(q[2], 2), "p75": round(q[3], 2), "p90": round(q[4], 2)}
    return out


def ratio(k: int, n: int) -> dict:
    lo, hi = wilson(k, n)
    return {"numerator": k, "denominator": n, "rate": (k / n) if n else None,
            "wilson95": [lo, hi]}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--store", choices=sorted(STORE_DIRS), required=True)
    ap.add_argument("--memory-limit", default="4GB")
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()
    t0 = time.time()
    con = duckdb.connect()
    con.execute("SET enable_progress_bar=false")
    con.execute(f"SET memory_limit='{args.memory_limit}'")
    con.execute(f"SET threads={args.threads}")
    con.execute("SET preserve_insertion_order=false")
    con.execute(f"SET temp_directory='{CACHE / 'duckdb_tmp'}'")
    files = sorted((RAW / STORE_DIRS[args.store]).glob("*.csv.gz"))
    if not files:
        raise SystemExit("no input files; run scripts/acquire-datasets/acquire_rees46.py first")
    months, pqs = {}, []
    for f in files:
        pq = to_parquet(con, f, args.store)
        pqs.append(pq)
        month = f.name.replace(".csv.gz", "")
        # per-month counts are cached so an interrupted run (e.g. OOM) resumes where it stopped
        mc_cache = CACHE / f"{args.store}_{month}.counts.json"
        if mc_cache.exists() and mc_cache.stat().st_mtime >= pq.stat().st_mtime:
            print(f"cached {f.name}", flush=True)
            months[month] = json.loads(mc_cache.read_text())
            continue
        print(f"aggregating {f.name}", flush=True)
        months[month] = month_counts(con, pq)
        mc_cache.write_text(json.dumps(months[month], default=str))

    pooled: dict = {"groups": {}, "price_bands": {}}
    for g, (vertical, pred) in GROUPS.items():
        tot = {}
        for m in months.values():
            for k, v in m["groups"][g].items():
                tot[k] = tot.get(k, 0) + v
        per_month = {mk: (m["groups"][g]["sp_viewed_purchased"] / m["groups"][g]["sp_viewed"])
                     if m["groups"][g]["sp_viewed"] else None for mk, m in months.items()}
        pooled["groups"][g] = {
            "kyn_product_vertical": vertical,
            "category_predicate": pred,
            "view_to_purchase_session_product": ratio(tot["sp_viewed_purchased"], tot["sp_viewed"]),
            "view_to_purchase_session_group": ratio(tot["sess_viewed_purchased"], tot["sess_viewed"]),
            "cart_to_purchase_session_product": ratio(tot["sp_carted_purchased"], tot["sp_carted"]),
            "view_to_purchase_user_product_7d": ratio(tot["up7_viewed_purchased"], tot["up7_viewed"]),
            "cart_to_purchase_user_product_7d": ratio(tot["up7_carted_purchased"], tot["up7_carted"]),
            "share_purchases_without_cart_event": (1 - tot["sp_carted_purchased"] / tot["sp_purchased"]) if tot["sp_purchased"] else None,
            "share_purchases_without_view_event": (tot["sp_purchased_without_view"] / tot["sp_purchased"]) if tot["sp_purchased"] else None,
            "view_to_purchase_session_product_by_month": per_month,
        }
    for b, lo, hi in PRICE_BANDS:
        k = sum(m["price_bands"][b]["sp_viewed_purchased"] for m in months.values())
        n = sum(m["price_bands"][b]["sp_viewed"] for m in months.values())
        k7 = sum(m["price_bands"][b]["up7_viewed_purchased"] for m in months.values())
        n7 = sum(m["price_bands"][b]["up7_viewed"] for m in months.values())
        pooled["price_bands"][b] = {"price_range": [lo, hi],
                                    "view_to_purchase_session_product": ratio(k, n),
                                    "view_to_purchase_user_product_7d": ratio(k7, n7)}
    daily_rates = sorted(k / n for m in months.values() for (_, n, k) in m["daily"] if n and n > 10000)
    def q(p):
        return daily_rates[min(len(daily_rates) - 1, int(p * (len(daily_rates) - 1) + 0.5))] if daily_rates else None
    pooled["daily_store_session_product_rate"] = {
        "n_days": len(daily_rates), "p10": q(0.1), "p25": q(0.25), "median": q(0.5),
        "p75": q(0.75), "p90": q(0.9),
        "note": "spread of daily pooled rates (days with >10k viewed session-products); temporal variability only"}
    result = {
        "dataset": f"REES46 {args.store}",
        "source_url": "https://data.rees46.com/ (mirror of Kaggle datasets by mkechinov)",
        "license": "Data files (c) Original Authors; free use with attribution (commercial use not addressed)",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "script": "research/preprocessing/rees46_funnel_stats.py",
        "months": {k: {kk: vv for kk, vv in v.items() if kk != "daily"} for k, v in months.items()},
        "pooled": pooled,
        "purchase_price_stats_currency_unspecified": price_stats(con, pqs),
        "runtime_seconds": round(time.time() - t0, 1),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f"rees46_{args.store}_funnel_stats.json"
    out.write_text(json.dumps(result, indent=2, default=str) + "\n")
    # compact CSV summary
    lines = ["group,kyn_vertical,sp_view_to_purchase,sp_viewed,sp_viewed_purchased,session_group_view_to_purchase,cart_to_purchase_sp,share_purchases_without_cart,share_purchases_without_view,up7_view_to_purchase,up7_viewed,up7_viewed_purchased,up7_cart_to_purchase"]
    for g, d in pooled["groups"].items():
        a = d["view_to_purchase_session_product"]; s = d["view_to_purchase_session_group"]; c = d["cart_to_purchase_session_product"]
        fmt = lambda x: "" if x is None else f"{x:.6f}"  # noqa: E731
        u = d["view_to_purchase_user_product_7d"]; uc = d["cart_to_purchase_user_product_7d"]
        lines.append(f"{g},{d['kyn_product_vertical'] or ''},{fmt(a['rate'])},{a['denominator']},{a['numerator']},{fmt(s['rate'])},{fmt(c['rate'])},{fmt(d['share_purchases_without_cart_event'])},{fmt(d['share_purchases_without_view_event'])},{fmt(u['rate'])},{u['denominator']},{u['numerator']},{fmt(uc['rate'])}")
    (OUT / f"rees46_{args.store}_funnel_summary.csv").write_text("\n".join(lines) + "\n")
    print(f"wrote {out} in {result['runtime_seconds']}s")


if __name__ == "__main__":
    main()
