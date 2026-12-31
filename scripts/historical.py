#!/usr/bin/env python3
"""Fetch the historical forms of Guzi's characters from Wikimedia Commons.

The Ancient Chinese Characters project on Commons draws excavated forms as SVGs
named `{glyph}-{suffix}.svg` (後-oracle.svg, 後-oracle-2.svg, 後-bronze-warring.svg)
and files each in a category for its script and period. The suffix is not to be
trusted (後-slip.svg is a Qin slip, 後-silk.svg a Chu slip), the category is. So
this lists the members of each category in CATEGORIES, 500 to a request, keeps
the files of every headword and traditional form in `data/characters.json`,
downloads them to `static/historical/` under their Commons file name, and writes
`data/historical.json`:

    {
      "meta": { "source", "generated", "eras" },
      "forms": {
        "後": {
          "shang": [ { "file": "後-oracle.svg", "script": "oracle", "licence": "Public domain" },
                     { "file": "後-oracle-2.svg", … } ],
          "warring": [ { "file": "後-silk.svg", "script": "chu-slip", … }, … ],
          …
        }
      }
    }

Forms are kept per glyph and never merged across the glyphs of one entry: 后 and
後 are different characters with different histories, and Guder discusses both.
Within an era they come in the order of SCRIPTS, one form of each script: a
dated one before an undated one, then the one with the lowest number. A form
whose category gives no period carries `"undated": true`, and one copied from a
book rather than drawn from an excavated object names the book, `"book": "shuowen"`.

Left out: the Liushutong 六書通 (the `-bigseal` files, a 17th-century compilation),
the Guwen Sishengyun 古文四聲韻 (Song), the 古文 and 籀文 of the Shuowen, which
are copied forms, and the undated silk category. The small seal of the Shuowen
is copied too, but kept: for most characters it is the only record of the Qin
standard script, the era it goes with, while the book is of about 100 CE.

A file redirected to another counts for the glyph of the redirect too (的-seal.svg
→ 旳-seal.svg), and ALIASES sends a glyph to the files of another code point of
the same character.

Commons asks automated clients for a User-Agent with contact details, hence
--contact (an email address, or a URL of a page that has one). The category
listings are cached in `data/source/commons-historical.json` as they come in and
the files are written atomically, so a run that stops picks up where it left
off. Requests go one at a time, at the PACE of each host. Every 429 or 503 slows
that pace down for good, and after MAX_RETRIES in a row the script stops,
keeping what it has.

Usage:
    uv run scripts/historical.py --contact you@example.org
    uv run scripts/historical.py --contact you@example.org --limit 20   # files of the first 20 entries
    uv run scripts/historical.py --contact you@example.org --glyphs 后後  # files of these glyphs only

The files come as Commons has them. `node scripts/svgmin.ts` minifies the new
ones afterwards.

No third-party dependencies (stdlib only).
"""
from __future__ import annotations

import argparse
import datetime
import email.utils
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHARACTERS = ROOT / "data/characters.json"
INDEX = ROOT / "data/historical.json"
CACHE = ROOT / "data/source/commons-historical.json"
SVG_DIR = ROOT / "static/historical"

API = "https://commons.wikimedia.org/w/api.php"

# The eras, oldest first. They are the columns of the strip in view Z.
ERAS = ["shang", "zhou", "spring", "warring", "qin", "han"]
# Commons category, without its „ script characters (SVG)“ or „ script radicals (SVG)“, to
# era, script and whether the category dates its files. Undated oracle bones go with the Shang,
# undated bronzes with the Western Zhou, where nearly all of them belong.
CATEGORIES: dict[str, tuple[str, str, bool]] = {
    "Shang oracle": ("shang", "oracle", True),
    "Oracle": ("shang", "oracle", False),
    "Shang bronze": ("shang", "bronze", True),
    "Western Zhou bronze": ("zhou", "bronze", True),
    "Bronze": ("zhou", "bronze", False),
    "Western Zhou oracle": ("zhou", "oracle", True),
    "Zhouyuan oracle": ("zhou", "oracle", True),
    "Spring and Autumn bronze": ("spring", "bronze", True),
    "Chu slip": ("warring", "chu-slip", True),
    "Chu silk": ("warring", "chu-silk", True),
    "Warring States bronze": ("warring", "bronze", True),
    "Shuowen seal": ("qin", "seal", True),
    "Qin slip": ("qin", "qin-slip", True),
    "Clerical Han": ("han", "clerical", True),
    "Hanjian": ("han", "hanjian", True),
}
# Scripts whose forms are copied from a book handed down, not drawn from an excavated object, to
# that book. The era is the script's, not the book's: the Shuowen is of about 100 CE.
BOOKS = {"seal": "shuowen"}
# Within an era, which script shows first.
SCRIPTS = ["oracle", "bronze", "chu-slip", "chu-silk", "seal", "qin-slip", "clerical", "hanjian"]
# Glyphs Commons files under another code point of the same character, each checked by hand:
# 爲-seal.svg is missing, 為-seal.svg is there.
ALIASES = {"爲": "為"}
# Files of a short form that draw the same as a file of its long form, from another tracing of
# one rubbing (体-seal.svg, 體-seal.svg). Each checked by eye. The form says so with `same`, and
# view Z leaves it out of the short form's row, which would show it twice.
SAME = {
    "体-bronze.svg": "體-bronze.svg",
    "体-seal.svg": "體-seal.svg",
    "黄-seal.svg": "黃-seal.svg",
    "举-bronze.svg": "舉-bronze.svg",
    "举-seal.svg": "舉-seal.svg",
    "杀-seal.svg": "殺-seal.svg",
    "劳-seal.svg": "勞-seal.svg",
    "孙-seal.svg": "孫-seal.svg",
    "闹-seal.svg": "鬧-seal.svg",
    "狱-bronze.svg": "獄-bronze.svg",
    "狱-seal.svg": "獄-seal.svg",
}
# The licence categories of the project. A file in neither has its licence looked up.
FREE = {"Category:PD ancient script": "Public domain", "Category:CC-Zero": "CC0"}

# Seconds between two requests to a host. Every 429 doubles it for the rest of the run: Commons
# answers with Retry-After: 1 and then with 429 again, so honouring that alone does not do.
PACE = {"commons.wikimedia.org": 2.0, "upload.wikimedia.org": 1.0}
MAX_PACE = 60.0
MAX_RETRIES = 5  # 429s or 503s in a row before giving up
MAX_WAIT = 600.0
last_request: dict[str, float] = {}


def get(url: str, agent: str) -> bytes:
    """GET *url* at the pace of its host, slowing down on 429s and 503s."""
    host = urllib.parse.urlsplit(url).netloc
    for _ in range(MAX_RETRIES):
        wait = last_request.get(host, 0.0) + PACE.setdefault(host, 2.0) - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        last_request[host] = time.monotonic()
        request = urllib.request.Request(url, headers={"User-Agent": agent})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read()
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 503):
                raise
            PACE[host] = min(PACE[host] * 2, MAX_PACE)
            wait = max(retry_after(exc.headers.get("Retry-After"), 0.0), 10 * PACE[host])
            print(f"  {exc.code} from {host}, waiting {wait:.0f} s, then one request every {PACE[host]:.0f} s", file=sys.stderr)
            time.sleep(wait)
    sys.exit(f"Commons answered {MAX_RETRIES} times in a row with 429 or 503. Run again later, what is done is kept.")


def retry_after(header: str | None, default: float) -> float:
    """The seconds a Retry-After header asks for, given as a number or as an HTTP date."""
    if header:
        try:
            return min(float(header), MAX_WAIT)
        except ValueError:
            when = email.utils.parsedate_to_datetime(header)
            return min(max(when.timestamp() - time.time(), 1.0), MAX_WAIT)
    return default


def api(params: dict[str, str], agent: str) -> list[dict]:
    """The pages of a query, followed through all its continuations and merged."""
    params = {"action": "query", "format": "json", "formatversion": "2", "maxlag": "5", **params}
    pages: dict[int, dict] = {}
    cont: dict[str, str] = {}
    while True:
        body = json.loads(get(f"{API}?{urllib.parse.urlencode({**params, **cont})}", agent))
        if body.get("error", {}).get("code") == "maxlag":
            print("  Commons is lagging, waiting 5 s", file=sys.stderr)
            time.sleep(5)
            continue
        if "error" in body:
            raise RuntimeError(body["error"])
        # a continuation may bring more of a page's lists, or the next pages
        for page in body.get("query", {}).get("pages", []):
            seen = pages.setdefault(page.get("pageid", id(page)), {})
            for key, value in page.items():
                if isinstance(value, list) and key in seen:
                    seen[key] += value
                else:
                    seen[key] = value
        if "continue" not in body:
            return list(pages.values())
        cont = body["continue"]


def members(category: str, agent: str) -> list[dict]:
    """The SVG files of a Commons category, with URL, the files redirected to them and whether they are free."""
    pages = api(
        {
            "generator": "categorymembers",
            "gcmtitle": f"Category:{category}",
            "gcmtype": "file",
            "gcmlimit": "max",
            "prop": "imageinfo|redirects|categories",
            "iiprop": "url",
            "rdprop": "title",
            "rdnamespace": "6",
            "rdlimit": "max",
            "clcategories": "|".join(FREE),
            "cllimit": "max",
        },
        agent,
    )
    records = []
    for page in pages:
        name = page["title"].removeprefix("File:")
        if not name.endswith(".svg") or not page.get("imageinfo"):
            continue
        records.append(
            {
                "file": name,
                "url": page["imageinfo"][0]["url"].split("?")[0],
                "redirects": [r["title"].removeprefix("File:") for r in page.get("redirects", [])],
                "licence": next((FREE[c["title"]] for c in page.get("categories", []) if c["title"] in FREE), None),
            }
        )
    return records


def plain(value: str) -> str:
    """The text of an HTML snippet from `extmetadata`."""
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", value)).split())


def licences(files: list[str], agent: str) -> dict[str, dict]:
    """Licence and artist of files outside the licence categories, 50 to a request."""
    found = {}
    for i in range(0, len(files), 50):
        pages = api(
            {
                "titles": "|".join(f"File:{f}" for f in files[i : i + 50]),
                "prop": "imageinfo",
                "iiprop": "extmetadata",
                "iiextmetadatafilter": "LicenseShortName|Artist",
            },
            agent,
        )
        for page in pages:
            meta = (page.get("imageinfo") or [{}])[0].get("extmetadata", {})
            found[page["title"].removeprefix("File:")] = {
                "licence": plain(meta.get("LicenseShortName", {}).get("value", "")) or "unknown",
                "artist": plain(meta.get("Artist", {}).get("value", "")),
            }
    return found


def glyph_of(name: str) -> str:
    return name.split("-", 1)[0]


def number_of(name: str) -> int:
    """後-oracle-2.svg is the second oracle form, 後-oracle.svg the first."""
    m = re.search(r"-(\d+)\.svg$", name)
    return int(m.group(1)) if m else 1


def write_atomic(path: Path, data: bytes) -> None:
    """Write *data* to *path* so that an interrupted run leaves no half file behind."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".part")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def save_json(path: Path, value: object) -> None:
    write_atomic(path, (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode())


def collect(cache: dict, glyphs: list[str]) -> dict[str, dict[str, list[dict]]]:
    """The forms of each glyph by era, in the order the strip shows them."""
    # every file, under its own glyph and under the glyph of each redirect to it, as some files
    # have only a number of the project for a name (ACC-B00014.svg, redirected from 一-bronze-spring.svg)
    by_glyph: dict[str, list[tuple[str, dict, str, str, bool]]] = {}
    for category, (era, script, dated) in CATEGORIES.items():
        for kind in ("characters", "radicals"):
            for record in cache["categories"].get(f"{category} script {kind} (SVG)", []):
                for name in [record["file"], *record["redirects"]]:
                    by_glyph.setdefault(glyph_of(name), []).append((name, record, era, script, dated))

    forms: dict[str, dict[str, list[dict]]] = {}
    for glyph in glyphs:
        seen: set[str] = set()
        entries = []
        for name, record, era, script, dated in by_glyph.get(ALIASES.get(glyph, glyph), []):
            if record["file"] in seen:
                continue
            seen.add(record["file"])
            entries.append((ERAS.index(era), SCRIPTS.index(script), not dated, number_of(name), name, record, era, script, dated))
        shown: set[tuple[str, str]] = set()
        for *_, record, era, script, dated in sorted(entries, key=lambda e: e[:5]):
            if (era, script) in shown:
                continue
            shown.add((era, script))
            form = {"file": record["file"], "script": script}
            if not dated:
                form["undated"] = True
            if script in BOOKS:
                form["book"] = BOOKS[script]
            if record["file"] in SAME:
                form["same"] = SAME[record["file"]]
            extra = cache["licences"].get(record["file"], {})
            form["licence"] = record["licence"] or extra.get("licence", "unknown")
            if not record["licence"] and extra.get("artist"):
                form["artist"] = extra["artist"]
            forms.setdefault(glyph, {}).setdefault(era, []).append(form)
    return forms


def write_index(forms: dict[str, dict[str, list[dict]]]) -> None:
    """data/historical.json, with the forms that are on disk."""
    kept: dict[str, dict[str, list[dict]]] = {}
    for glyph, eras in forms.items():
        for era, fs in eras.items():
            on_disk = [f for f in fs if (SVG_DIR / f["file"]).exists()]
            if on_disk:
                kept.setdefault(glyph, {})[era] = on_disk
    meta = {"source": "https://commons.wikimedia.org/", "generated": datetime.date.today().isoformat(), "eras": ERAS}
    save_json(INDEX, {"meta": meta, "forms": kept})
    count = sum(len(fs) for eras in kept.values() for fs in eras.values())
    print(f"{INDEX.relative_to(ROOT)}: {count} forms of {len(kept)} glyphs")
    for era in ERAS:
        print(f"  {era:8} {sum(era in e for e in kept.values()):5} glyphs")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--contact", required=True, help="email address or URL for the User-Agent Commons asks for")
    parser.add_argument("--limit", type=int, help="download for the first LIMIT entries only")
    parser.add_argument("--glyphs", help="download for these glyphs only, written together: 后後")
    args = parser.parse_args()
    py = f"{sys.version_info.major}.{sys.version_info.minor}"
    agent = f"Guzi-historical/3.0 ({args.contact}) Python-urllib/{py}"

    characters = json.loads(CHARACTERS.read_text(encoding="utf-8"))["characters"]

    def glyphs_of(entries: list[dict]) -> list[str]:
        # in rank order, so a run that stops early has the frequent characters
        return list(dict.fromkeys(g for e in entries for g in (e["char"], e["traditional"]) if g))

    glyphs = glyphs_of(characters)
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    cache.setdefault("categories", {})
    cache.setdefault("licences", {})
    forms: dict[str, dict[str, list[dict]]] = {}

    try:
        for category in CATEGORIES:
            for kind in ("characters", "radicals"):
                name = f"{category} script {kind} (SVG)"
                if name in cache["categories"]:
                    continue
                cache["categories"][name] = members(name, agent)
                save_json(CACHE, cache)
                print(f"  {name}: {len(cache['categories'][name])} files")

        forms = collect(cache, glyphs)
        unlicensed = sorted(
            {
                f["file"]
                for eras in forms.values()
                for fs in eras.values()
                for f in fs
                if f["licence"] == "unknown" and f["file"] not in cache["licences"]
            }
        )
        if unlicensed:
            print(f"looking up the licence of {len(unlicensed)} files")
            cache["licences"].update(licences(unlicensed, agent))
            save_json(CACHE, cache)
            forms = collect(cache, glyphs)

        wanted = set(glyphs_of(characters[: args.limit])) if args.limit else set(glyphs)
        if args.glyphs:
            wanted &= set(args.glyphs)
        urls = {
            r["file"]: r["url"]
            for records in cache["categories"].values()
            for r in records
        }
        files = list(dict.fromkeys(f["file"] for g in glyphs if g in wanted for fs in forms.get(g, {}).values() for f in fs))
        missing = [f for f in files if not (SVG_DIR / f).exists()]
        print(f"{len(files)} files for {len(wanted)} glyphs, {len(missing)} to download")
        for n, file in enumerate(missing, 1):
            try:
                data = get(urls[file], agent)
            except urllib.error.HTTPError as exc:
                print(f"  {file}: {exc}, skipped", file=sys.stderr)
                continue
            if b"<svg" not in data:
                print(f"  {file}: no SVG in the answer, skipped", file=sys.stderr)
            else:
                write_atomic(SVG_DIR / file, data)
            if n % 50 == 0 or n == len(missing):
                print(f"  {n}/{len(missing)} downloaded")
    finally:
        write_index(forms or collect(cache, glyphs))


if __name__ == "__main__":
    main()
