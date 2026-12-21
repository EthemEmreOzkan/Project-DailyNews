#!/usr/bin/env python3
"""
Kisisel Dijital Gazete - Veri Cekme ve Normalizasyon Motoru
RSS kaynaklarindan ve kategori bazli YouTube RSS akislarindan guncel icerikleri
cekip data/latest.json dosyasina yazar.
"""

from __future__ import annotations

import calendar
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import feedparser
from dateutil import parser as date_parser

# Turkiye saati (UTC+3)
TR_TZ = timezone(timedelta(hours=3))
TIMEOUT_SECONDS = 10
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36 DailyGazetteBot/1.1"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCES_PATH = ROOT_DIR / "sources.json"
OUTPUT_PATH = ROOT_DIR / "data" / "latest.json"
ARCHIVE_DIR = ROOT_DIR / "data" / "archive"
ARCHIVE_INDEX_PATH = ARCHIVE_DIR / "index.json"
ARCHIVE_RETENTION_DAYS = 14

MAX_ITEMS_PER_CATEGORY = 32
FALLBACK_PER_SOURCE = 3
MIN_FRESH_ITEMS = 4
MAX_VIDEOS_PER_CATEGORY = 15
FALLBACK_VIDEOS_PER_CATEGORY = 4
VIDEO_WINDOW_HOURS = 48

TAG_RE = re.compile(r"<[^>]+>")
WHITESPACE_RE = re.compile(r"\s+")


def fetch_bytes(url: str) -> bytes:
    """URL icerigini 10 saniye timeout ile indirir."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
        return resp.read()


def fetch_feed(url: str) -> feedparser.FeedParserDict:
    """URL'yi indirip feedparser ile ayristirir."""
    return feedparser.parse(fetch_bytes(url))


def resolve_youtube_channel_id(channel_cfg: dict[str, Any]) -> str:
    """channel_id varsa dondurur; yoksa @handle uzerinden otomatik cozer."""
    cid = (channel_cfg.get("channel_id") or "").strip()
    if cid:
        return cid

    handle = (channel_cfg.get("handle") or "").strip()
    if not handle:
        return ""
    if not handle.startswith("@"):
        handle = f"@{handle}"

    body = fetch_bytes(f"https://www.youtube.com/{handle}").decode("utf-8", "ignore")
    m = re.search(r'"externalId":"(UC[^"]+)"', body) or re.search(
        r"channel_id=(UC[a-zA-Z0-9_-]+)", body
    )
    return m.group(1) if m else ""


def clean_text(raw: str | None, max_len: int = 240) -> str:
    """HTML etiketlerini temizler, bosluklari duzenler ve gerekirse kirpar."""
    if not raw:
        return ""
    text = html.unescape(TAG_RE.sub(" ", raw))
    text = WHITESPACE_RE.sub(" ", text).strip()
    if len(text) <= max_len:
        return text
    truncated = text[: max_len - 1].rsplit(" ", 1)[0].rstrip(".,;:-")
    return f"{truncated}..."


def normalize_url(url: str) -> str:
    """Tekrar eden URL'leri yakalamak icin basit normalizasyon."""
    if not url:
        return ""
    parsed = urllib.parse.urlsplit(url.strip())
    query_pairs = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith("utm_")
        and k.lower() not in {"ref", "fbclid", "gclid"}
    ]
    clean_query = urllib.parse.urlencode(query_pairs)
    path = parsed.path.rstrip("/") or "/"
    return urllib.parse.urlunsplit(
        (parsed.scheme.lower(), parsed.netloc.lower(), path, clean_query, "")
    )


def parse_entry_datetime(entry: Any) -> datetime | None:
    """RSS/Atom girdisinden UTC+3 (Turkiye saati) datetime uretir."""
    for field in ("published_parsed", "updated_parsed", "created_parsed"):
        parsed_struct = entry.get(field)
        if parsed_struct:
            try:
                ts = calendar.timegm(parsed_struct)
                return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(TR_TZ)
            except (ValueError, OverflowError, OSError):
                pass

    for field in ("published", "updated", "created"):
        raw_date = entry.get(field)
        if raw_date:
            try:
                dt = date_parser.parse(raw_date)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.astimezone(TR_TZ)
            except (ValueError, TypeError, OverflowError):
                pass

    return None


def format_time_display(dt: datetime, now: datetime) -> str:
    """Bugunse 'HH:MM', onceki gunlerse 'GG.AA HH:MM' formati dondurur."""
    if dt.date() == now.date():
        return dt.strftime("%H:%M")
    return dt.strftime("%d.%m %H:%M")


def extract_summary(entry: Any) -> str:
    """Manset haberleri icin temizlenmis kisa ozet cikarir."""
    raw = entry.get("summary") or entry.get("description") or ""
    if not raw and entry.get("content"):
        first_content = entry["content"][0]
        if isinstance(first_content, dict):
            raw = first_content.get("value", "")
    return clean_text(raw, max_len=240)


def load_previous_timestamp() -> datetime | None:
    """Bir onceki data/latest.json icindeki generated_at zamanini okur."""
    if not OUTPUT_PATH.exists():
        return None
    try:
        with OUTPUT_PATH.open("r", encoding="utf-8") as f:
            prev = json.load(f)
        raw = prev.get("generated_at")
        if not raw:
            return None
        dt = date_parser.parse(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TR_TZ)
        return dt.astimezone(TR_TZ)
    except Exception:
        return None


def extract_yt_video_id(entry: Any) -> str:
    """YouTube RSS girdisinden video ID'sini cikarir."""
    vid = entry.get("yt_videoid")
    if vid:
        return str(vid)
    link = entry.get("link") or ""
    parsed = urllib.parse.urlsplit(link)
    qs = urllib.parse.parse_qs(parsed.query)
    if "v" in qs and qs["v"]:
        return qs["v"][0]
    if "/shorts/" in parsed.path:
        return parsed.path.split("/shorts/")[-1].strip("/")
    return ""


def fetch_single_youtube_channel(
    ch_cfg: dict[str, Any],
    now: datetime,
    prev_dt: datetime | None,
    cache: dict[str, list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    """Tek bir YouTube kanalini ceker ve ayni calismada tekrar cekmemek icin onbellekler."""
    ch_name = ch_cfg.get("name", "YouTube")
    try:
        ch_id = resolve_youtube_channel_id(ch_cfg)
        if not ch_id:
            print(
                f"  [HATA] youtube        | {ch_name:<20} -> channel_id/handle bulunamadi",
                file=sys.stderr,
            )
            return []

        if ch_id in cache:
            return cache[ch_id]

        rss_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={ch_id}"
        parsed = fetch_feed(rss_url)
        entries = parsed.entries or []
        cutoff_48h = now - timedelta(hours=VIDEO_WINDOW_HOURS)
        items: list[dict[str, Any]] = []

        for entry in entries[:10]:
            title = clean_text(entry.get("title"), max_len=140)
            link = (entry.get("link") or "").strip()
            if not title or not link:
                continue

            dt = parse_entry_datetime(entry) or now
            if dt > now + timedelta(minutes=15):
                dt = now

            vid = extract_yt_video_id(entry)
            thumbnail = ""
            media_thumbs = entry.get("media_thumbnail")
            if media_thumbs and isinstance(media_thumbs, list):
                thumbnail = media_thumbs[0].get("url", "")
            if not thumbnail and vid:
                thumbnail = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"

            items.append(
                {
                    "title": title,
                    "url": link,
                    "channel": ch_name,
                    "thumbnail": thumbnail,
                    "published_at": dt.isoformat(),
                    "time_display": format_time_display(dt, now),
                    "is_within_48h": dt >= cutoff_48h,
                    "is_new": bool(prev_dt and dt > prev_dt),
                    "_ts": dt.timestamp(),
                }
            )

        cache[ch_id] = items
        recent_count = sum(1 for x in items if x["is_within_48h"])
        print(
            f"  [OK]   youtube        | {ch_name:<20} -> {len(items)} video ({recent_count} son 48s)"
        )
        return items

    except (urllib.error.URLError, TimeoutError, Exception) as exc:
        print(
            f"  [HATA] youtube        | {ch_name:<20} -> {type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return []


def load_previous_days_urls(today_str: str) -> set[str]:
    """Onceki gunlerin arsivlerinde yer almis haber URL'lerini toplar (dun gorulenler bugun tekrar gelmesin)."""
    seen: set[str] = set()
    if not ARCHIVE_DIR.exists():
        return seen
    for archive_file in sorted(ARCHIVE_DIR.glob("????-??-??.json"), reverse=True):
        if archive_file.stem >= today_str:
            continue
        try:
            with archive_file.open("r", encoding="utf-8") as f:
                data = json.load(f)
            for cat in data.get("categories", []):
                for item in cat.get("items", []):
                    norm = normalize_url(item.get("url", ""))
                    if norm:
                        seen.add(norm)
        except Exception:
            continue
    return seen


def is_excluded(title: str, summary: str, exclude_keywords: list[str]) -> bool:
    """Istenmeyen promosyon/kod spam iceriklerini eler."""
    if not exclude_keywords:
        return False
    haystack = f"{title} {summary}".lower()
    return any(kw in haystack for kw in exclude_keywords)


def fetch_category_data(
    cat_key: str,
    cat_config: dict[str, Any],
    now: datetime,
    prev_dt: datetime | None,
    yt_cache: dict[str, list[dict[str, Any]]],
    global_exclude: list[str],
    past_day_urls: set[str],
) -> dict[str, Any]:
    """Tek bir kategorideki RSS haberlerini ve kategoriye ait YouTube videolarini ceker."""
    label = cat_config.get("label", cat_key)
    icon = cat_config.get("icon", "newspaper")
    sources = cat_config.get("sources", [])
    yt_channels = cat_config.get("youtube", [])
    exclude_keywords = [
        k.lower() for k in (global_exclude + cat_config.get("exclude_keywords", [])) if k
    ]

    all_items: list[dict[str, Any]] = []
    per_source_items: dict[str, list[dict[str, Any]]] = {}
    seen_urls: set[str] = set()
    active_sources: list[str] = []

    cutoff_24h = now - timedelta(hours=24)
    cutoff_36h = now - timedelta(hours=36)

    for src in sources:
        src_name = src.get("name", "Bilinmeyen Kaynak")
        src_url = src.get("url", "")
        priority = int(src.get("priority", 2))
        lang = str(src.get("lang", "en")).lower()
        if not src_url:
            continue

        try:
            parsed = fetch_feed(src_url)
            entries = parsed.entries or []
            src_collected: list[dict[str, Any]] = []

            for entry in entries:
                title = clean_text(entry.get("title"), max_len=180)
                link = (entry.get("link") or "").strip()
                if not title or not link:
                    continue

                summary = extract_summary(entry)
                if is_excluded(title, summary, exclude_keywords):
                    continue

                norm_link = normalize_url(link)
                if norm_link in seen_urls:
                    continue

                dt = parse_entry_datetime(entry)
                if dt is None:
                    dt = now - timedelta(hours=30)
                elif dt > now + timedelta(minutes=15):
                    dt = now

                seen_urls.add(norm_link)
                item = {
                    "title": title,
                    "url": link,
                    "source": src_name,
                    "priority": priority,
                    "lang": lang,
                    "published_at": dt.isoformat(),
                    "time_display": format_time_display(dt, now),
                    "summary": summary,
                    "featured": False,
                    "is_new": bool(prev_dt and dt > prev_dt),
                    "is_seen_past_day": norm_link in past_day_urls,
                    "_ts": dt.timestamp(),
                    "_dt": dt,
                    "_lang_rank": 0 if lang == "tr" else 1,
                }
                src_collected.append(item)
                all_items.append(item)

            src_collected.sort(key=lambda x: x["_ts"], reverse=True)
            per_source_items[src_name] = src_collected
            if src_collected:
                active_sources.append(src_name)
            print(
                f"  [OK]   {cat_key:<14} | {src_name:<22} -> {len(src_collected)} haber"
            )

        except (urllib.error.URLError, TimeoutError, Exception) as exc:
            print(
                f"  [HATA] {cat_key:<14} | {src_name:<22} -> {type(exc).__name__}: {exc}",
                file=sys.stderr,
            )

    # Onceki gunlerin arsivinde yer almis haberleri ele (dun gorulenler bugun tekrar cikmasin)
    fresh_unseen = [i for i in all_items if not i["is_seen_past_day"]]
    fresh_24h = [i for i in fresh_unseen if i["_dt"] >= cutoff_24h]
    fresh_36h = [i for i in fresh_unseen if i["_dt"] >= cutoff_36h]

    if len(fresh_24h) >= MIN_FRESH_ITEMS:
        selected = fresh_24h
    elif len(fresh_36h) >= MIN_FRESH_ITEMS:
        selected = fresh_36h
    elif fresh_unseen:
        # Yeni haber sayisi azsa sadece henuz gorulmemis en guncel haberleri al
        selected_map: dict[str, dict[str, Any]] = {}
        for src_list in per_source_items.values():
            unseen_src = [x for x in src_list if not x["is_seen_past_day"]]
            for item in unseen_src[:FALLBACK_PER_SOURCE]:
                selected_map[normalize_url(item["url"])] = item
        selected = list(selected_map.values())
    else:
        # Kategori tamamen bos kalmasin diye en guncel 4 haber (fallback)
        selected = sorted(all_items, key=lambda x: x["_ts"], reverse=True)[:4]

    # Featured (one cikan) haber secimi:
    # Once son 24 saatteki priority:1 Turkce kaynaklar, yoksa priority:1 herhangi, yoksa en guncel
    featured_item: dict[str, Any] | None = None
    p1_tr_24h = [
        i
        for i in selected
        if i["priority"] == 1 and i["_lang_rank"] == 0 and i["_dt"] >= cutoff_24h
    ]
    p1_24h = [i for i in selected if i["priority"] == 1 and i["_dt"] >= cutoff_24h]
    if p1_tr_24h:
        featured_item = max(p1_tr_24h, key=lambda x: x["_ts"])
    elif p1_24h:
        featured_item = max(p1_24h, key=lambda x: x["_ts"])
    else:
        p1_tr = [i for i in selected if i["priority"] == 1 and i["_lang_rank"] == 0]
        p1_any = [i for i in selected if i["priority"] == 1]
        if p1_tr:
            featured_item = max(p1_tr, key=lambda x: x["_ts"])
        elif p1_any:
            featured_item = max(p1_any, key=lambda x: x["_ts"])
        elif selected:
            featured_item = max(selected, key=lambda x: x["_ts"])

    if featured_item is not None:
        featured_item["featured"] = True

    # Alt akis: son 24 saatte Turkce + priority agirligi, daha eskilerde saf kronolojik
    rest = [i for i in selected if i is not featured_item]
    recent_rest = [i for i in rest if i["_dt"] >= cutoff_24h]
    older_rest = [i for i in rest if i["_dt"] < cutoff_24h]

    recent_rest.sort(key=lambda x: (x["_lang_rank"], x["priority"], -x["_ts"]))
    older_rest.sort(key=lambda x: (x["_lang_rank"], -x["_ts"]))

    ordered = ([featured_item] if featured_item else []) + recent_rest + older_rest
    ordered = ordered[:MAX_ITEMS_PER_CATEGORY]

    clean_items = [
        {
            "title": item["title"],
            "url": item["url"],
            "source": item["source"],
            "priority": item["priority"],
            "lang": item["lang"],
            "published_at": item["published_at"],
            "time_display": item["time_display"],
            "summary": item["summary"],
            "featured": item["featured"],
            "is_new": item["is_new"],
        }
        for item in ordered
    ]

    # Kategoriye ait YouTube videolari (son 48 saat oncelikli)
    cat_videos_raw: list[dict[str, Any]] = []
    seen_vid_urls: set[str] = set()
    for ch in yt_channels:
        for v in fetch_single_youtube_channel(ch, now, prev_dt, yt_cache):
            if v["url"] not in seen_vid_urls:
                seen_vid_urls.add(v["url"])
                cat_videos_raw.append(v)

    cat_videos_raw.sort(key=lambda x: x["_ts"], reverse=True)
    videos_48h = [v for v in cat_videos_raw if v["is_within_48h"]]

    if videos_48h:
        chosen_videos = videos_48h[:MAX_VIDEOS_PER_CATEGORY]
        videos_mode = "48h"
    else:
        chosen_videos = cat_videos_raw[:FALLBACK_VIDEOS_PER_CATEGORY]
        videos_mode = "fallback"

    clean_videos = [
        {
            "title": v["title"],
            "url": v["url"],
            "channel": v["channel"],
            "thumbnail": v["thumbnail"],
            "published_at": v["published_at"],
            "time_display": v["time_display"],
            "is_within_48h": v["is_within_48h"],
            "is_new": v["is_new"],
        }
        for v in chosen_videos
    ]

    return {
        "key": cat_key,
        "label": label,
        "icon": icon,
        "sources": active_sources,
        "items": clean_items,
        "videos": clean_videos,
        "videos_mode": videos_mode,
    }


def main() -> int:
    if not SOURCES_PATH.exists():
        print(f"Hata: {SOURCES_PATH} bulunamadi.", file=sys.stderr)
        return 1

    with SOURCES_PATH.open("r", encoding="utf-8") as f:
        config = json.load(f)

    now = datetime.now(TR_TZ)
    prev_dt = load_previous_timestamp()

    prev_info = (
        f" (onceki: {prev_dt.strftime('%d.%m.%Y %H:%M')})" if prev_dt else " (ilk cekim)"
    )
    print(f"Veri cekimi basliyor ({now.strftime('%d.%m.%Y %H:%M')} TR){prev_info}...")

    yt_cache: dict[str, list[dict[str, Any]]] = {}
    categories_out: list[dict[str, Any]] = []
    all_videos_map: dict[str, dict[str, Any]] = {}
    global_exclude = config.get("exclude_keywords", [])
    today_str = now.strftime("%Y-%m-%d")
    past_day_urls = load_previous_days_urls(today_str)
    print(f"Onceki gunlerden elenecek arsiv URL sayisi: {len(past_day_urls)}")

    for cat_key, cat_config in config.get("categories", {}).items():
        cat_data = fetch_category_data(
            cat_key, cat_config, now, prev_dt, yt_cache, global_exclude, past_day_urls
        )
        categories_out.append(cat_data)
        for v in cat_data["videos"]:
            if v["url"] not in all_videos_map:
                all_videos_map[v["url"]] = {
                    **v,
                    "categories": [cat_key],
                }
            else:
                all_videos_map[v["url"]]["categories"].append(cat_key)

    # Tum kategorilerden gelen videolarin birlesik kronolojik listesi
    all_videos_out = sorted(
        all_videos_map.values(),
        key=lambda x: x["published_at"],
        reverse=True,
    )

    payload = {
        "generated_at": now.isoformat(),
        "generated_at_display": now.strftime("%d.%m.%Y %H:%M"),
        "previous_generated_at": prev_dt.isoformat() if prev_dt else None,
        "previous_generated_at_display": (
            prev_dt.strftime("%d.%m.%Y %H:%M") if prev_dt else None
        ),
        "categories": categories_out,
        "videos": all_videos_out,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # 14 gunluk statik arsiv (repo sisirmeden eski sayilar)
    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    today_str = now.strftime("%Y-%m-%d")
    today_archive_path = ARCHIVE_DIR / f"{today_str}.json"
    with today_archive_path.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # 14 gunden eski arsiv dosyalarini otomatik temizle
    archive_files = sorted(
        (p for p in ARCHIVE_DIR.glob("????-??-??.json") if p.is_file()),
        key=lambda p: p.stem,
        reverse=True,
    )
    for stale in archive_files[ARCHIVE_RETENTION_DAYS:]:
        try:
            stale.unlink()
        except OSError:
            pass

    kept_dates = [p.stem for p in archive_files[:ARCHIVE_RETENTION_DAYS]]
    with ARCHIVE_INDEX_PATH.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "updated_at": now.isoformat(),
                "retention_days": ARCHIVE_RETENTION_DAYS,
                "dates": kept_dates,
            },
            f,
            ensure_ascii=False,
            indent=2,
        )

    total_news = sum(len(c["items"]) for c in categories_out)
    new_news = sum(
        1 for c in categories_out for i in c["items"] if i.get("is_new")
    )
    print(
        f"Tamamlandi: {total_news} haber ({new_news} yeni), {len(all_videos_out)} tekil video -> {OUTPUT_PATH} (arsiv: {len(kept_dates)} gun)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
