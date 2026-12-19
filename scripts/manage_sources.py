#!/usr/bin/env python3
"""
sources.json Kolay Yonetim Araci

Ornek kullanimlar:
  python scripts/manage_sources.py list
  python scripts/manage_sources.py add-category --key science --label "Bilim" --icon "🔬"
  python scripts/manage_sources.py add-rss --category ai --name "Anthropic" --url "https://..." --priority 1
  python scripts/manage_sources.py add-youtube --category tech --name "Baris Ozcan" --handle "@BarisOzcan"
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCES_PATH = ROOT_DIR / "sources.json"


def load_sources() -> dict[str, Any]:
    with SOURCES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_sources(data: dict[str, Any]) -> None:
    with SOURCES_PATH.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def resolve_handle(handle: str) -> str:
    h = handle.strip()
    if not h.startswith("@"):
        h = f"@{h}"
    req = urllib.request.Request(
        f"https://www.youtube.com/{h}",
        headers={"User-Agent": "Mozilla/5.0"},
    )
    body = urllib.request.urlopen(req, timeout=10).read().decode("utf-8", "ignore")
    m = re.search(r'"externalId":"(UC[^"]+)"', body) or re.search(
        r"channel_id=(UC[a-zA-Z0-9_-]+)", body
    )
    if not m:
        raise ValueError(f"{h} icin channel_id bulunamadi.")
    return m.group(1)


def cmd_list(data: dict[str, Any]) -> None:
    for key, cat in data.get("categories", {}).items():
        icon = cat.get("icon", "📄")
        label = cat.get("label", key)
        print(f"\n{icon} {label} ({key})")
        print("  RSS Kaynaklari:")
        for s in cat.get("sources", []):
            print(f"    - [P{s.get('priority', 2)}] {s['name']} -> {s['url']}")
        print("  YouTube Kanallari:")
        for y in cat.get("youtube", []):
            cid = y.get("channel_id") or y.get("handle")
            print(f"    - {y['name']} ({cid})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Daily Gazette sources.json yoneticisi")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("list", help="Tum kategorileri, RSS ve YouTube kanallarini listeler")

    p_cat = sub.add_parser("add-category", help="Yeni kategori ekler")
    p_cat.add_argument("--key", required=True, help="Benzersiz anahtar (orn: science)")
    p_cat.add_argument("--label", required=True, help="Gorunen ad (orn: Bilim)")
    p_cat.add_argument("--icon", default="📄", help="Kategori ikonu/emojisi")

    p_rss = sub.add_parser("add-rss", help="Kategoriye RSS kaynagi ekler")
    p_rss.add_argument("--category", required=True, help="Kategori anahtari")
    p_rss.add_argument("--name", required=True, help="Kaynak adi")
    p_rss.add_argument("--url", required=True, help="RSS URL")
    p_rss.add_argument("--priority", type=int, choices=[1, 2], default=2)

    p_yt = sub.add_parser("add-youtube", help="Kategoriye YouTube kanali ekler")
    p_yt.add_argument("--category", required=True, help="Kategori anahtari")
    p_yt.add_argument("--name", required=True, help="Kanal adi")
    p_yt.add_argument("--channel-id", dest="channel_id", help="UC... ile baslayan kanal ID")
    p_yt.add_argument("--handle", help="@kullaniciadi (otomatik channel_id cozer)")

    args = parser.parse_args()
    data = load_sources()
    categories = data.setdefault("categories", {})

    if args.cmd == "list":
        cmd_list(data)
        return 0

    if args.cmd == "add-category":
        if args.key in categories:
            print(f"Hata: '{args.key}' kategorisi zaten mevcut.", file=sys.stderr)
            return 1
        categories[args.key] = {
            "label": args.label,
            "icon": args.icon,
            "sources": [],
            "youtube": [],
        }
        save_sources(data)
        print(f"Kategori eklendi: {args.icon} {args.label} ({args.key})")
        return 0

    if args.cmd == "add-rss":
        if args.category not in categories:
            print(f"Hata: '{args.category}' kategorisi bulunamadi.", file=sys.stderr)
            return 1
        categories[args.category].setdefault("sources", []).append(
            {"name": args.name, "url": args.url, "priority": args.priority}
        )
        save_sources(data)
        print(f"RSS eklendi: [{args.category}] {args.name}")
        return 0

    if args.cmd == "add-youtube":
        if args.category not in categories:
            print(f"Hata: '{args.category}' kategorisi bulunamadi.", file=sys.stderr)
            return 1
        cid = args.channel_id
        if not cid and args.handle:
            print(f"Kanal ID cozuluyor: {args.handle}...")
            cid = resolve_handle(args.handle)
        if not cid:
            print("Hata: --channel-id veya --handle belirtmelisiniz.", file=sys.stderr)
            return 1
        categories[args.category].setdefault("youtube", []).append(
            {"name": args.name, "channel_id": cid}
        )
        save_sources(data)
        print(f"YouTube kanali eklendi: [{args.category}] {args.name} ({cid})")
        return 0

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
