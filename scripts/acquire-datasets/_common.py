"""Shared helpers for KYN dataset acquisition scripts.

Downloads are treated as untrusted data: nothing in a downloaded file is ever
executed or imported. Files are only hashed, decompressed and parsed as text.

Standard library only (urllib honours HTTPS_PROXY and SSL_CERT_FILE).
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import time
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = REPO_ROOT / "research" / "datasets" / "raw"
CHECKSUM_FILE = Path(__file__).resolve().parent / "checksums.json"
USER_AGENT = "kyn-dataset-acquisition/1.0 (research; python-urllib)"


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def sha256_file(path: Path, chunk: int = 8 * 1024 * 1024) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            b = fh.read(chunk)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def head_size(url: str) -> int | None:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            cl = r.headers.get("Content-Length")
            return int(cl) if cl else None
    except Exception as e:  # noqa: BLE001
        log(f"HEAD failed for {url}: {e}")
        return None


def download(url: str, dest: Path, max_bytes: int = 5_500_000_000) -> Path:
    """Download url to dest with resume support. Refuses files above max_bytes."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    expected = head_size(url)
    if expected is not None and expected > max_bytes:
        raise SystemExit(f"Refusing {url}: {expected} bytes exceeds per-file cap {max_bytes}")
    if dest.exists() and expected is not None and dest.stat().st_size == expected:
        log(f"already complete: {dest} ({expected} bytes)")
        return dest
    part = dest.with_suffix(dest.suffix + ".part")
    start = part.stat().st_size if part.exists() else 0
    headers = {"User-Agent": USER_AGENT}
    if start:
        headers["Range"] = f"bytes={start}-"
        log(f"resuming {url} at byte {start}")
    else:
        log(f"downloading {url}")
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=120) as r:
        mode = "ab" if start and r.status == 206 else "wb"
        with open(part, mode) as out:
            shutil.copyfileobj(r, out, length=4 * 1024 * 1024)
    if expected is not None and part.stat().st_size != expected:
        raise SystemExit(f"Size mismatch for {dest}: got {part.stat().st_size}, expected {expected}")
    os.replace(part, dest)
    log(f"saved {dest} ({dest.stat().st_size} bytes)")
    return dest


def load_checksums() -> dict:
    if CHECKSUM_FILE.exists():
        return json.loads(CHECKSUM_FILE.read_text())
    return {}


def save_checksums(data: dict) -> None:
    CHECKSUM_FILE.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")


def verify_or_record(key: str, path: Path, record: bool, strict: bool = True) -> bool:
    """Compare a file's sha256/size with checksums.json[key].

    record=True stores the observed checksum when none is stored yet.
    strict=False only warns on mismatch (used for web pages that change).
    """
    sums = load_checksums()
    digest = sha256_file(path)
    size = path.stat().st_size
    stored = sums.get(key)
    if stored is None:
        if record:
            sums[key] = {"sha256": digest, "bytes": size, "recordedAt": time.strftime("%Y-%m-%d")}
            save_checksums(sums)
            log(f"recorded checksum for {key}: {digest}")
            return True
        log(f"WARNING no stored checksum for {key} (run with --record to store) sha256={digest}")
        return True
    ok = stored["sha256"] == digest and stored["bytes"] == size
    if ok:
        log(f"checksum OK {key}")
    else:
        msg = f"checksum MISMATCH {key}: stored {stored['sha256']} / {stored['bytes']} vs {digest} / {size}"
        if strict:
            log("ERROR " + msg)
        else:
            log("WARNING " + msg + " (non-strict: source page may have changed)")
            return True
    return ok


def fail(msg: str) -> None:
    log("ERROR " + msg)
    sys.exit(1)
