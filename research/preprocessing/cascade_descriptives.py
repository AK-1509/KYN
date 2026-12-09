#!/usr/bin/env python3
"""Descriptive statistics for downloaded CASCADE shards (alimamaTech/CASCADE, Apache-2.0).

PURPOSE: document the dataset, NOT to produce KYN benchmarks. The CASCADE paper (arXiv 2601.19965,
Appendix B.1) states: "we upsample active users exhibiting high refund rates. This dataset does not
represent real-world business metrics or operational conditions." Therefore the click->pay and
pay->refund rates printed here are properties of a deliberately re-sampled benchmark, and are NOT
written to packages/intelligence/benchmarks/registry.json.

Rows are ad clicks (Taobao display advertising). Labels follow the paper's convention:
  converted = at least one pay timestamp within W days of click_time (W = 3, the paper's setting)
  refunded  = converted and at least one refund timestamp within W days of the first in-window pay
Also reported: "any" versions with no window (all timestamps present in the file).

Usage:
  python3 -I research/preprocessing/cascade_descriptives.py [--days 20250501 20250502 20250503]
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
RAW = REPO / "research" / "datasets" / "raw" / "cascade"
OUT = REPO / "research" / "preprocessing" / "outputs"
WINDOW = 3 * 86400


def parse_list(field: str) -> list[int]:
    # field looks like: "[""1746118432"",""1746073852""]"  or  []  or empty
    if not field or field == "[]":
        return []
    digits = field.replace('"', "").strip("[]")
    return [int(x) for x in digits.split(",") if x.strip().isdigit()]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", nargs="*", default=None)
    args = ap.parse_args()
    files = sorted(RAW.glob("data_*.txt"))
    if args.days:
        files = [f for f in files if f.stem.split("_")[1] in set(args.days)]
    t0 = time.time()
    tot = {"clicks": 0, "pay_any": 0, "pay_3d": 0, "refund_any_given_pay": 0, "refund_3d_given_pay3d": 0,
           "multi_pay_rows": 0, "pay_before_click_rows": 0}
    per_file = {}
    delays = []
    for f in files:
        c = {k: 0 for k in tot}
        with open(f, "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.rstrip("\n").split("\t", 3)
                if len(parts) < 3:
                    continue
                click = int(parts[0])
                pays = parse_list(parts[1])
                refs = parse_list(parts[2])
                c["clicks"] += 1
                if pays:
                    c["pay_any"] += 1
                    c["refund_any_given_pay"] += bool(refs)
                    c["multi_pay_rows"] += len(set(pays)) > 1
                    c["pay_before_click_rows"] += min(pays) < click
                in_w = [p for p in pays if 0 <= p - click <= WINDOW]
                if in_w:
                    c["pay_3d"] += 1
                    first = min(in_w)
                    if any(0 <= r - first <= WINDOW for r in refs):
                        c["refund_3d_given_pay3d"] += 1
                    if len(delays) < 2_000_000:
                        delays.append(first - click)
        per_file[f.name] = c
        for k in tot:
            tot[k] += c[k]
        print(f"{f.name}: {c}", flush=True)
    delays.sort()
    q = lambda p: delays[int(p * (len(delays) - 1))] if delays else None  # noqa: E731
    res = {
        "dataset": "CASCADE (alimamaTech/CASCADE, HF revision dcca178668b60d937f66535a60a0a92c74c1dfde)",
        "license": "Apache-2.0",
        "warning": "Re-sampled benchmark (refund-heavy users upsampled; paper: 'does not represent real-world business metrics'). NOT a KYN benchmark.",
        "files": per_file,
        "totals": tot,
        "rates": {
            "click_to_pay_any": tot["pay_any"] / tot["clicks"] if tot["clicks"] else None,
            "click_to_pay_3d": tot["pay_3d"] / tot["clicks"] if tot["clicks"] else None,
            "refund_any_given_pay_any": tot["refund_any_given_pay"] / tot["pay_any"] if tot["pay_any"] else None,
            "refund_3d_given_pay_3d": tot["refund_3d_given_pay3d"] / tot["pay_3d"] if tot["pay_3d"] else None,
        },
        "pay_delay_seconds_quantiles_3d_window": {"p10": q(0.1), "p50": q(0.5), "p90": q(0.9)},
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "runtime_seconds": round(time.time() - t0, 1),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "cascade_descriptives.json").write_text(json.dumps(res, indent=2) + "\n")
    print(json.dumps(res["rates"], indent=2))


if __name__ == "__main__":
    main()
