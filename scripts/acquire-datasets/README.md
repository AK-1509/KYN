# Dataset acquisition & validation

Reproducible download + checksum + schema validation for every dataset/report KYN uses.
Standard library only (Python ≥ 3.10). Downloads go to `research/datasets/raw/<dataset>/`
(git-ignored). Downloaded files are treated as untrusted data: they are hashed and parsed, never
executed. Run Python with `-I` (isolated mode).

Checksums observed on 2026-12-09 are stored in `checksums.json`. A run fails on a checksum
mismatch for data files; for web pages (`strict=False`) it only warns, because pages change.

| Script | What it fetches | Size | License (see `research/LICENSE_AUDIT.md`) |
|---|---|---|---|
| `acquire_rees46.py` | REES46 multi-category store (7 months) and cosmetics shop (5 months) from the publisher host `data.rees46.com` | ~17 GB + ~0.45 GB gz | "Data files © Original Authors"; free use with attribution; commercial use not addressed |
| `acquire_cascade.py` | CASCADE daily shards from Hugging Face, pinned revision `dcca1786…` | ~0.63–1.2 GB per day (21.4 GB total) | Apache-2.0 (used for documentation only) |
| `acquire_reports.py` | Archived copies of cited reports (Agentio PDF, Beichert et al. PDF, CASCADE paper HTML, AppTweak article) | < 10 MB | facts cited |

## Commands

```bash
# REES46 – what the registry was built from (all months, both stores)
python3 -I scripts/acquire-datasets/acquire_rees46.py --store multicategory --all
python3 -I scripts/acquire-datasets/acquire_rees46.py --store cosmetics --all
# quicker smoke test: one month
python3 -I scripts/acquire-datasets/acquire_rees46.py --store multicategory --months 2019-Oct

# CASCADE – the 3 shards inspected
python3 -I scripts/acquire-datasets/acquire_cascade.py --days 20250501 20250502 20250503

# Cited reports
python3 -I scripts/acquire-datasets/acquire_reports.py

# Re-validate already-downloaded files without network
python3 -I scripts/acquire-datasets/acquire_rees46.py --store multicategory --all --validate-only
python3 -I scripts/acquire-datasets/acquire_cascade.py --days 20250501 20250502 20250503 --validate-only

# Store checksums for files not yet in checksums.json
python3 -I scripts/acquire-datasets/acquire_rees46.py --store cosmetics --all --validate-only --record
```

Then compute derived statistics and rebuild the registry:

```bash
pip install duckdb            # tested with duckdb 2.0.1
python3 -I research/preprocessing/rees46_funnel_stats.py --store multicategory   # ~36 min here; DuckDB 4 GB RAM cap, 4 threads; per-month results cached, so reruns resume
python3 -I research/preprocessing/rees46_funnel_stats.py --store cosmetics       # ~15 s
python3 -I research/preprocessing/cascade_descriptives.py                         # documentation only
python3 -I research/preprocessing/build_registry.py                               # writes packages/intelligence/benchmarks/registry.json
python3 -m pytest -q research/tests/test_registry.py                              # registry invariants (12 tests)
```

## Validation performed

* **Size**: `Content-Length` from a HEAD request must equal the downloaded size; resume via HTTP Range.
* **Checksum**: SHA-256 compared with `checksums.json`.
* **Schema**: REES46 – exact 9-column header, parseable timestamp/ids/price, `event_type` in
  {view, cart, remove_from_cart, purchase}, ≤0.1% malformed rows in the first 200k rows.
  CASCADE – 25 tab-separated fields, plausible unix `click_time`, ≤0.1% malformed rows.

## Not scriptable / blocked (documented, not silently skipped)

* **Kaggle** (`kaggle.com`) returned HTTP 404 to `curl` from this environment and the Kaggle CLI
  needs an API token; REES46 is therefore fetched from the publisher's own host. Retailrocket and
  Olist were not downloaded (CC BY-NC-SA – rejected anyway).
* **Unbounce** pages return HTTP 403 (Cloudflare) to scripted clients; figures were verified
  interactively on 2026-12-09 and must be re-verified manually (URLs listed by `acquire_reports.py`).
* **Mendeley Data** file downloads (10.17632/yprfjybw88.1) return a Cloudflare JS challenge; only
  the metadata API was readable.
* **GitHub REST API** was not enabled for this session; raw.githubusercontent.com was used for
  public README/LICENSE files.
