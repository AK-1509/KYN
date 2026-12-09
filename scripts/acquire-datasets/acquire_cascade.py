#!/usr/bin/env python3
"""Acquire + validate daily shards of CASCADE (alimamaTech/CASCADE on Hugging Face).

License: Apache-2.0 (dataset card metadata; https://huggingface.co/datasets/alimamaTech/CASCADE).
Paper: arXiv 2601.19965 (WWW 2026). The paper states that active users with high refund rates were
UPSAMPLED and that "This dataset does not represent real-world business metrics" -> do NOT use its
raw rates as benchmarks. See research/LICENSE_AUDIT.md and research/DATA_LIMITATIONS.md.

Format: tab-separated, no header, 25 fields per row:
  0 click_time (unix seconds)
  1 pay_time   (empty if no payment, else a CSV-quoted list of unix-second strings; may repeat)
  2 refund_time(empty if no payment, "[]" if paid but not refunded, else list of unix seconds)
  3..24 22 anonymised (hashed) categorical features (8 user, 6 item, 8 context per the paper;
        the column-to-field mapping is NOT published)

Usage:
  python3 -I scripts/acquire-datasets/acquire_cascade.py --days 20250501 20250502 20250503 --record
  python3 -I scripts/acquire-datasets/acquire_cascade.py --days 20250501 --validate-only
"""
from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import RAW_DIR, download, fail, log, verify_or_record  # noqa: E402

REPO = "alimamaTech/CASCADE"
# Pinned revision (HF commit sha observed 2026-12-09, lastModified 2026-02-02).
REVISION = "dcca178668b60d937f66535a60a0a92c74c1dfde"
VALID_DAYS = [f"202505{d:02d}" for d in range(1, 26)]
N_FIELDS = 25


def validate_shard(path, sample_rows: int = 200_000) -> dict:
    n = bad = paid = refunded = 0
    with open(path, "r", encoding="utf-8", errors="strict") as fh:
        for line in fh:
            if n >= sample_rows:
                break
            n += 1
            f = line.rstrip("\n").split("\t")
            if len(f) != N_FIELDS:
                bad += 1
                continue
            try:
                ts = int(f[0])
                if not (1_700_000_000 < ts < 1_800_000_000):
                    raise ValueError
            except ValueError:
                bad += 1
                continue
            paid += f[1] not in ("", "[]")
            refunded += f[2] not in ("", "[]")
    if bad > 0.001 * max(n, 1):
        fail(f"{path}: {bad}/{n} malformed rows")
    stats = {"rows_checked": n, "bad_rows": bad, "rows_with_pay": paid, "rows_with_refund": refunded}
    log(f"schema OK {path.name}: {stats}")
    return stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", nargs="+", required=True, help="YYYYMMDD within 20250501..20250525")
    ap.add_argument("--validate-only", action="store_true")
    ap.add_argument("--record", action="store_true")
    args = ap.parse_args()
    out_dir = RAW_DIR / "cascade"
    ok = True
    for d in args.days:
        if d not in VALID_DAYS:
            fail(f"invalid day {d}")
        name = f"data_{d}.txt"
        dest = out_dir / name
        url = f"https://huggingface.co/datasets/{REPO}/resolve/{REVISION}/data/{name}"
        if not args.validate_only:
            download(url, dest, max_bytes=1_300_000_000)
        ok &= verify_or_record(f"cascade/{name}", dest, record=args.record)
        validate_shard(dest)
    if not ok:
        fail("checksum mismatch")
    log("done")


if __name__ == "__main__":
    main()
