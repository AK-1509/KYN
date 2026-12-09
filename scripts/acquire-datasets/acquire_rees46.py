#!/usr/bin/env python3
"""Acquire + validate REES46 / Open CDP e-commerce behaviour datasets.

Source (publisher-hosted mirror of the Kaggle datasets by mkechinov / REES46):
  https://data.rees46.com/  (linked from https://rees46.com/en/datasets)
Kaggle listing: https://www.kaggle.com/datasets/mkechinov/ecommerce-behavior-data-from-multi-category-store
License field on Kaggle: "Data files (c) Original Authors"; description: "You can use this dataset
for free. Just mention the source of it: link to this page and link to REES46 Marketing Platform."
Commercial use is NOT explicitly addressed -> see research/LICENSE_AUDIT.md.

Usage:
  python3 -I scripts/acquire-datasets/acquire_rees46.py --store multicategory --months 2019-Oct 2019-Nov
  python3 -I scripts/acquire-datasets/acquire_rees46.py --store cosmetics --all
  python3 -I scripts/acquire-datasets/acquire_rees46.py --store multicategory --all --validate-only
"""
from __future__ import annotations

import argparse
import csv
import gzip
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import RAW_DIR, download, fail, log, verify_or_record  # noqa: E402

STORES = {
    "multicategory": {
        "base": "https://data.rees46.com/datasets/marketplace/",
        "months": ["2019-Oct", "2019-Nov", "2019-Dec", "2020-Jan", "2020-Feb", "2020-Mar", "2020-Apr"],
        "dir": "rees46_multicategory",
    },
    "cosmetics": {
        "base": "https://data.rees46.com/datasets/cosmetics/",
        "months": ["2019-Oct", "2019-Nov", "2019-Dec", "2020-Jan", "2020-Feb"],
        "dir": "rees46_cosmetics",
    },
}
EXPECTED_HEADER = [
    "event_time", "event_type", "product_id", "category_id", "category_code",
    "brand", "price", "user_id", "user_session",
]
EVENT_TYPES = {"view", "cart", "remove_from_cart", "purchase"}


def validate_file(path, sample_rows: int = 200_000) -> dict:
    """Schema check on the first `sample_rows` rows (streaming, no full load)."""
    stats = {"rows_checked": 0, "event_types": {}, "bad_rows": 0}
    with gzip.open(path, "rt", newline="", encoding="utf-8") as fh:
        reader = csv.reader(fh)
        header = next(reader)
        if header != EXPECTED_HEADER:
            fail(f"{path}: unexpected header {header}")
        for i, row in enumerate(reader):
            if i >= sample_rows:
                break
            stats["rows_checked"] += 1
            if len(row) != len(EXPECTED_HEADER):
                stats["bad_rows"] += 1
                continue
            et = row[1]
            stats["event_types"][et] = stats["event_types"].get(et, 0) + 1
            try:
                if not row[0].endswith(" UTC"):
                    raise ValueError("event_time")
                int(row[2]); int(row[3]); float(row[6]); int(row[7])
                if et not in EVENT_TYPES:
                    raise ValueError("event_type")
            except ValueError:
                stats["bad_rows"] += 1
    if stats["bad_rows"] > 0.001 * max(stats["rows_checked"], 1):
        fail(f"{path}: too many malformed rows {stats}")
    log(f"schema OK {path.name}: {stats}")
    return stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--store", choices=sorted(STORES), required=True)
    ap.add_argument("--months", nargs="*", default=[])
    ap.add_argument("--all", action="store_true", help="all months of the store")
    ap.add_argument("--validate-only", action="store_true")
    ap.add_argument("--record", action="store_true", help="record checksums not yet in checksums.json")
    args = ap.parse_args()
    cfg = STORES[args.store]
    months = cfg["months"] if args.all else args.months
    if not months:
        fail("give --months or --all")
    out_dir = RAW_DIR / cfg["dir"]
    ok = True
    for m in months:
        if m not in cfg["months"]:
            fail(f"unknown month {m}; valid: {cfg['months']}")
        dest = out_dir / f"{m}.csv.gz"
        if not args.validate_only:
            download(cfg["base"] + f"{m}.csv.gz", dest)
        if not dest.exists():
            fail(f"missing {dest}")
        ok &= verify_or_record(f"rees46/{args.store}/{m}.csv.gz", dest, record=args.record)
        validate_file(dest)
    if not ok:
        fail("one or more checksum mismatches")
    log("done")


if __name__ == "__main__":
    main()
