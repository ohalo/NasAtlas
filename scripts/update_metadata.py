#!/usr/bin/env python3
"""Refresh GitHub stars / last-push dates for catalog items via the GitHub API.

Usage:
    GITHUB_TOKEN=ghp_xxx python3 scripts/update_metadata.py

The token is optional locally but strongly recommended (60 req/h anonymous vs
5000 req/h authenticated). GitHub Actions supplies it automatically.
After refreshing, the script rebuilds data/catalog.json and writes an audit log.
"""

import glob
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS_DIR = os.path.join(ROOT, "data", "parts")
LOG_PATH = os.path.join(ROOT, "data", "update-log.json")
BUILD_SCRIPT = os.path.join(ROOT, "scripts", "build.py")

TOKEN = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
HEADERS = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "ToolHarbor-AutoUpdate",
    "X-GitHub-Api-Version": "2022-11-28",
}
if TOKEN:
    HEADERS["Authorization"] = "Bearer " + TOKEN

MAX_WORKERS = 8


def fetch_repo(slug):
    request = urllib.request.Request(
        "https://api.github.com/repos/" + slug, headers=HEADERS
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            payload = json.load(response)
        return slug, payload.get("stargazers_count"), payload.get("pushed_at"), None
    except urllib.error.HTTPError as error:
        return slug, None, None, "HTTP %d" % error.code
    except Exception as error:  # noqa: BLE001 - network errors are expected
        return slug, None, None, str(error)


def main():
    part_files = sorted(glob.glob(os.path.join(PARTS_DIR, "*.json")))
    documents = {}
    slugs = set()

    for path in part_files:
        with open(path, encoding="utf-8") as handle:
            documents[path] = json.load(handle)
        for section in documents[path]:
            for group in section.get("groups", []):
                for item in group.get("items", []):
                    if item.get("github"):
                        slugs.add(item["github"])

    print("[update] checking %d repositories" % len(slugs))
    if not TOKEN:
        print("[update] warning: no GITHUB_TOKEN, anonymous rate limit is 60/h", file=sys.stderr)

    results = {}
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = {pool.submit(fetch_repo, slug): slug for slug in slugs}
        for future in as_completed(futures):
            slug, stars, pushed_at, error = future.result()
            results[slug] = {"stars": stars, "pushedAt": pushed_at, "error": error}

    updated = 0
    failed = []
    for path, sections in documents.items():
        for section in sections:
            for group in section.get("groups", []):
                for item in group.get("items", []):
                    slug = item.get("github")
                    if not slug:
                        continue
                    result = results.get(slug, {})
                    if result.get("error"):
                        failed.append({"repo": slug, "error": result["error"]})
                        continue
                    if result.get("stars") is not None and item.get("stars") != result["stars"]:
                        updated += 1
                    item["stars"] = result.get("stars", item.get("stars"))
                    if result.get("pushedAt"):
                        item["pushedAt"] = result["pushedAt"]

        with open(path, "w", encoding="utf-8") as handle:
            json.dump(sections, handle, ensure_ascii=False, indent=2)
            handle.write("\n")

    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    log = {
        "lastRun": now,
        "repositoriesChecked": len(slugs),
        "starValuesChanged": updated,
        "failures": failed,
    }
    with open(LOG_PATH, "w", encoding="utf-8") as handle:
        json.dump(log, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    subprocess.check_call([sys.executable, BUILD_SCRIPT])

    catalog_path = os.path.join(ROOT, "data", "catalog.json")
    with open(catalog_path, encoding="utf-8") as handle:
        catalog = json.load(handle)
    catalog["meta"]["updatedAt"] = now[:10]
    with open(catalog_path, "w", encoding="utf-8") as handle:
        json.dump(catalog, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print("[update] done: %d stars changed, %d failures" % (updated, len(failed)))
    for entry in failed[:10]:
        print("[update] failed: %s (%s)" % (entry["repo"], entry["error"]), file=sys.stderr)


if __name__ == "__main__":
    main()
