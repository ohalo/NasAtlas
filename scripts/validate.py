#!/usr/bin/env python3
"""Validate catalog data quality.

Usage:
    python3 scripts/validate.py
    python3 scripts/validate.py --links       # also HEAD-check all URLs (slow)

Exit code is non-zero when hard errors are found.
"""

import argparse
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "data", "catalog.json")
URL_RE = re.compile(r"^https://[^\s]+$")
REPO_RE = re.compile(r"^[\w.-]+/[\w.-]+$")
REQUIRED = ("id", "name", "desc")
KNOWN_TAGS = {
    "Docker部署", "NAS必备", "开源免费", "国产", "AI相关", "轻量", "企业级",
    "自托管", "进阶", "影音", "下载", "相册", "监控", "网络", "笔记",
    "密码管理", "学习资料", "分布式", "高性能", "前端", "后端", "云原生",
}


def check_link(url):
    request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "ToolHarbor-LinkCheck"})
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            return url, response.status, None
    except urllib.error.HTTPError as error:
        return url, error.code, None
    except Exception as error:  # noqa: BLE001
        return url, None, str(error)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--links", action="store_true", help="HEAD-check every URL")
    args = parser.parse_args()

    with open(CATALOG, encoding="utf-8") as handle:
        catalog = json.load(handle)

    errors = []
    warnings = []
    items = []
    ids = set()
    urls = set()

    for section in catalog.get("sections", []):
        if not section.get("id") or not section.get("name"):
            errors.append("section missing id/name: %s" % section.get("id"))
        for group in section.get("groups", []):
            if not group.get("name"):
                errors.append("group in %s missing name" % section.get("id"))
            for item in group.get("items", []):
                items.append(item)
                iid = item.get("id", "<unknown>")
                for field in REQUIRED:
                    if not item.get(field):
                        errors.append("%s: missing %s" % (iid, field))
                if iid in ids:
                    errors.append("duplicate item id: %s" % iid)
                ids.add(iid)
                if len(item.get("desc", "")) < 10:
                    warnings.append("%s: description looks too short" % iid)
                for field in ("website", "docs"):
                    if field in item and not URL_RE.match(item[field]):
                        errors.append("%s: invalid %s URL" % (iid, field))
                    if field in item:
                        urls.add(item[field])
                if "github" in item and not REPO_RE.match(item["github"]):
                    errors.append("%s: invalid github slug" % iid)
                for tag in item.get("tags", []):
                    if tag not in KNOWN_TAGS:
                        warnings.append("%s: unrecognized tag %s" % (iid, tag))
                if item.get("stars") is not None and item["stars"] < 0:
                    errors.append("%s: negative stars" % iid)

    print("[validate] %d sections, %d items, %d distinct URLs" % (
        len(catalog.get("sections", [])), len(items), len(urls)))
    print("[validate] %d errors, %d warnings" % (len(errors), len(warnings)))

    for message in errors[:30]:
        print("  ERROR   " + message, file=sys.stderr)
    for message in warnings[:30]:
        print("  WARNING " + message)

    if args.links:
        print("[validate] checking %d URLs…" % len(urls))
        with ThreadPoolExecutor(max_workers=10) as pool:
            futures = [pool.submit(check_link, url) for url in sorted(urls)]
            broken = []
            for future in as_completed(futures):
                url, status, error = future.result()
                if error or (status and status >= 400):
                    broken.append((url, error or status))
        print("[validate] %d URLs unreachable" % len(broken))
        for url, reason in broken[:40]:
            print("  LINK    %s -> %s" % (url, reason))

    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
