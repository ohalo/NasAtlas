#!/usr/bin/env python3
"""Merge data/parts/*.json into a single data/catalog.json, with validation.

Usage: python3 scripts/build.py
"""

import glob
import json
import os
import re
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PARTS_DIR = os.path.join(ROOT, "data", "parts")
OUTPUT = os.path.join(ROOT, "data", "catalog.json")

SECTION_ORDER = [
    "nas",
    "database",
    "storage",
    "cache",
    "framework",
    "middleware",
    "devops",
    "learning",
]

META = {
    "name": "NasAtlas",
    "nameZh": "NasAtlas",
    "slogan": "探索你的 NAS、自托管与开源工具",
    "description": "面向 NAS 玩家、开发者与运维工程师的开源工具导航站。收录自托管应用、数据库、存储、缓存、开发框架、中间件与学习资料，一站式找到你需要的全部工具。",
    "repo": "https://github.com/ohalo/NasAtlas",
}


def fail(message):
    print(f"[build] ERROR: {message}", file=sys.stderr)
    sys.exit(1)


def main():
    part_files = sorted(glob.glob(os.path.join(PARTS_DIR, "*.json")))
    if not part_files:
        fail(f"no data files found in {PARTS_DIR}")

    sections = []
    for path in part_files:
        with open(path, encoding="utf-8") as handle:
            chunk = json.load(handle)
        if not isinstance(chunk, list):
            fail(f"{path}: top level must be a JSON array")
        sections.extend(chunk)

    sections.sort(
        key=lambda section: SECTION_ORDER.index(section["id"])
        if section.get("id") in SECTION_ORDER
        else len(SECTION_ORDER)
    )

    seen_sections = set()
    seen_items = set()
    item_count = 0
    url_pattern = re.compile(r"^https://")

    for section in sections:
        sid = section.get("id")
        if not sid or sid in seen_sections:
            fail(f"duplicate or missing section id: {sid}")
        seen_sections.add(sid)

        for group in section.get("groups", []):
            for item in group.get("items", []):
                iid = item.get("id")
                if not iid or iid in seen_items:
                    fail(f"duplicate or missing item id: {iid}")
                seen_items.add(iid)
                if not item.get("name") or not item.get("desc"):
                    fail(f"item {iid}: name and desc are required")
                for key in ("website", "docs"):
                    if key in item and not url_pattern.match(item[key]):
                        fail(f"item {iid}: {key} must be an https URL")
                if "github" in item and not re.match(r"^[\w.-]+/[\w.-]+$", item["github"]):
                    fail(f"item {iid}: github must be owner/repo")
                item.setdefault("stars", None)
                item.setdefault("pushedAt", None)
                item_count += 1

    previous_updated = None
    if os.path.exists(OUTPUT):
        try:
            with open(OUTPUT, encoding="utf-8") as handle:
                previous_updated = json.load(handle).get("meta", {}).get("updatedAt")
        except (json.JSONDecodeError, OSError):
            pass

    catalog = {
        "meta": {
            **META,
            "total": item_count,
            "sectionCount": len(sections),
            "updatedAt": previous_updated or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        },
        "sections": sections,
    }

    with open(OUTPUT, "w", encoding="utf-8") as handle:
        json.dump(catalog, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print(f"[build] wrote {OUTPUT}: {len(sections)} sections, {item_count} items")


if __name__ == "__main__":
    main()
