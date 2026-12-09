#!/usr/bin/env python3
"""Archive the published benchmark sources cited in packages/intelligence/benchmarks/registry.json.

Files are saved under research/datasets/raw/reports/ (gitignored) and hashed so a later reviewer
can confirm the exact document the figures were read from.

- Agentio "2026 YouTube Creator Marketing Playbook" PDF (vendor report; facts cited).
- Beichert et al. 2024, J. Marketing 88(4) author PDF (CC BY-NC 4.0 article; facts cited only).
- CASCADE paper HTML (arXiv 2601.19965, CC BY 4.0) - documents sampling bias of CASCADE.
- AppTweak 2025 app conversion-rate article (markdown export).

Unbounce Conversion Benchmark Report pages return HTTP 403 (Cloudflare bot protection) to scripted
clients; they were verified on 2026-12-09 through an interactive fetch and cannot be archived here.
Their URLs are listed in UNARCHIVABLE for manual re-verification.

Usage:
  python3 -I scripts/acquire-datasets/acquire_reports.py [--record]
"""
from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import RAW_DIR, download, log, verify_or_record  # noqa: E402

SOURCES = [
    # key, url, filename, strict checksum?
    ("reports/agentio_2026_playbook.pdf",
     "https://static.agentio.com/blog/2026-YouTube-Creator-Marketing-Playbook.pdf",
     "agentio_2026_playbook.pdf", True),
    ("reports/beichert2024_jm.pdf",
     "https://madoc.bib.uni-mannheim.de/66227/1/beichert-et-al-2024-revenue-generation-through-influencer-marketing.pdf",
     "beichert2024_jm.pdf", True),
    ("reports/cascade_arxiv_2601.19965v2.html",
     "https://arxiv.org/html/2601.19965v2",
     "cascade_arxiv_2601.19965v2.html", False),
    ("reports/apptweak_conversion_2025.md",
     "https://www.apptweak.com/en/aso-blog/average-app-conversion-rate-per-category?format=md",
     "apptweak_conversion_2025.md", False),
]

UNARCHIVABLE = [
    "https://unbounce.com/conversion-benchmark-report/",
    "https://unbounce.com/conversion-benchmark-report/methodology/",
    "https://unbounce.com/conversion-benchmark-report/saas-conversion-rate/",
    "https://unbounce.com/conversion-benchmark-report/education-conversion-rate/",
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--record", action="store_true")
    args = ap.parse_args()
    out = RAW_DIR / "reports"
    all_ok = True
    for key, url, fname, strict in SOURCES:
        dest = out / fname
        try:
            download(url, dest, max_bytes=50_000_000)
        except Exception as e:  # noqa: BLE001
            log(f"WARNING could not download {url}: {e}")
            all_ok = False
            continue
        all_ok &= verify_or_record(key, dest, record=args.record, strict=strict)
    for u in UNARCHIVABLE:
        log(f"manual verification required (blocks scripted fetch): {u}")
    if not all_ok:
        sys.exit(1)
    log("done")


if __name__ == "__main__":
    main()
