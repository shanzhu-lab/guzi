#!/usr/bin/env python3
"""Paint Guzi's app icons: the seal's 顾, reversed out of a glossy accent plate.

The first half of the signet the header wears, alone and big enough to read at a
home screen's size, under a sheet of glass lit from above: a body gradient, a
sheen over the upper half, a shade at the foot and a bevelled rim, all of it laid
over the ink as well as the plate.

Like `src/lib/export.ts`, this works in two passes — measure where the face
actually puts the ink, then paint — because a Han glyph does not fill its em box
evenly, so only a rendered sample says where its ink really sits.

Needs Inkscape (renders SVG text with the system CJK face) and ImageMagick (`magick`,
for the ink bounding box). Run it on a machine that has Songti SC, i.e. macOS:

    uv run scripts/icons.py

The PNGs it writes are committed, so neither tool is needed to build or deploy.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "static" / "icons"

SEAL = "顾"  # the seal's first half, on its own
FACE = "Songti SC"
WEIGHT = 700
PLATE = "#b3261e"  # --accent, light theme
INK = "#fffdf8"  # --surface, light theme

# The lit and shaded ends of the plate's body, either side of the accent itself.
PLATE_LIT = "#c4342a"
PLATE_SHADE = "#8c1a14"
# How far down the tile the sheen reaches, as a fraction of its height.
SHEEN = 0.46

# Squircle radius of the standalone icons, as a fraction of their width.
CORNER = 12 / 64


@dataclass(frozen=True)
class Metrics:
    """Where one glyph's ink sits relative to its anchor, in font-size units."""

    dx: float  # ink's left edge, from the (centred) anchor
    dy: float  # ink's top edge, from the baseline
    w: float
    h: float


def fontconfig() -> None:
    """Make sure Inkscape can find the system faces, or it silently renders no text.

    A macOS install has no /etc/fonts, and a Nix-packaged Inkscape brings none either,
    so hand it a stopgap config naming the places macOS keeps its fonts. A machine that
    has fontconfig set up already keeps whatever it has.
    """
    if os.environ.get("FONTCONFIG_FILE") or Path("/etc/fonts/fonts.conf").exists():
        return
    conf = Path(tempfile.gettempdir()) / "guzi-icons-fonts.conf"
    conf.write_text(
        "<?xml version='1.0'?><fontconfig>"
        "<dir>/System/Library/Fonts</dir><dir>/Library/Fonts</dir><dir>~/Library/Fonts</dir>"
        f"<cachedir>{tempfile.gettempdir()}/guzi-fontconfig-cache</cachedir>"
        "</fontconfig>"
    )
    os.environ["FONTCONFIG_FILE"] = str(conf)


def svg(size: float, body: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        f'viewBox="0 0 {size} {size}">{body}</svg>'
    )


def glyph(char: str, font_size: float, x: float, y: float, fill: str = INK) -> str:
    return (
        f'<text x="{x:.3f}" y="{y:.3f}" font-size="{font_size:.3f}" font-weight="{WEIGHT}" '
        f'text-anchor="middle" font-family="{FACE}" fill="{fill}">{char}</text>'
    )


def render(markup: str, px: int, dest: Path, transparent: bool = False) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
        f.write(markup)
        src = Path(f.name)
    try:
        cmd = [
            "inkscape",
            "--export-type=png",
            f"--export-filename={dest}",
            "-w",
            str(px),
            "-h",
            str(px),
        ]
        if transparent:
            cmd.append("--export-background-opacity=0")
        subprocess.run([*cmd, str(src)], check=True, capture_output=True)
    finally:
        src.unlink()


def measure(char: str) -> Metrics:
    """Render one glyph large on a generous canvas and read back its ink box."""
    size, em = 1024, 400.0
    anchor_x, baseline = size / 2, size * 0.75
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "probe.png"
        render(svg(size, glyph(char, em, anchor_x, baseline)), size, png, transparent=True)
        # %@ is the trim box — the bounds of everything that is not fully transparent.
        box = subprocess.run(
            ["magick", str(png), "-format", "%@", "info:"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()
    m = re.fullmatch(r"(\d+)x(\d+)\+(-?\d+)\+(-?\d+)", box)
    if not m:
        sys.exit(f"could not read the ink box of {char!r}: {box!r}")
    w, h, left, top = (int(g) for g in m.groups())
    if not w or not h:
        sys.exit(f"{char!r} came out blank — is {FACE} installed and visible to fontconfig?")
    return Metrics(
        dx=(left - anchor_x) / em, dy=(top - baseline) / em, w=w / em, h=h / em
    )


def gloss(size: float, corner: float) -> tuple[str, str]:
    """The plate's lighting, as (defs + face, overlay) — the ink goes between them.

    The overlay is glass over the whole tile, ink included, not a treatment of the
    plate alone: a sheen across the upper half, a specular bloom off to one side, a
    shade gathering at the foot, and — on a tile that carries its own edge — a lip.
    """
    r = corner * size
    # A wide, shallow arc over the upper half. Its gradient runs out exactly at the
    # flat of the arc, so the curve that closes the shape below leaves no visible rim.
    sweep = (
        f'M 0 0 H {size} V {SHEEN * size:.3f} '
        f'C {0.74 * size:.3f} {0.62 * size:.3f} {0.26 * size:.3f} {0.62 * size:.3f} '
        f'0 {SHEEN * size:.3f} Z'
    )
    defs = f"""<defs>
<linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="{PLATE_LIT}" /><stop offset="0.52" stop-color="{PLATE}" />
<stop offset="1" stop-color="{PLATE_SHADE}" /></linearGradient>
<linearGradient id="sheen" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="{SHEEN * size:.3f}">
<stop offset="0" stop-color="#fff" stop-opacity="0.13" />
<stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
<radialGradient id="spec" cx="0.34" cy="0.08" r="0.62">
<stop offset="0" stop-color="#fff" stop-opacity="0.09" />
<stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
<linearGradient id="foot" x1="0" y1="0" x2="0" y2="1">
<stop offset="0.5" stop-color="#000" stop-opacity="0" />
<stop offset="1" stop-color="#000" stop-opacity="0.12" /></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#fff" stop-opacity="0.38" />
<stop offset="0.45" stop-color="#fff" stop-opacity="0.03" />
<stop offset="1" stop-color="#000" stop-opacity="0.18" /></linearGradient>
<clipPath id="tile"><rect width="{size}" height="{size}" rx="{r:.3f}" /></clipPath>
</defs>"""
    face = f'<rect width="{size}" height="{size}" rx="{r:.3f}" fill="url(#body)" />'
    overlay = (
        f'<g clip-path="url(#tile)">'
        f'<path d="{sweep}" fill="url(#sheen)" />'
        f'<rect width="{size}" height="{size}" fill="url(#spec)" />'
        f'<rect width="{size}" height="{size}" fill="url(#foot)" />'
    )
    if corner:
        # The lip is this tile's own edge catching the light. A bleeding icon has the
        # launcher's mask for an edge instead, which would cut the lip to pieces.
        stroke = 0.009 * size
        inset = stroke / 2
        overlay += (
            f'<rect x="{inset:.3f}" y="{inset:.3f}" width="{size - stroke:.3f}" '
            f'height="{size - stroke:.3f}" rx="{r - inset:.3f}" fill="none" '
            f'stroke="url(#rim)" stroke-width="{stroke:.3f}" />'
        )
    return defs + face, overlay + "</g>"


def plate(size: int, ink_fraction: float, corner: float, m: Metrics) -> str:
    """The lit plate with the seal on it, its ink centred and `ink_fraction` across."""
    # One glyph, so its longer side is what the frame binds.
    em = ink_fraction * size / max(m.w, m.h)
    # Place the ink box, not the em box: undo the offsets we measured.
    x = size / 2 - (m.dx + m.w / 2) * em
    y = (size - m.h * em) / 2 - m.dy * em
    face, overlay = gloss(size, corner)
    return svg(size, face + glyph(SEAL, em, x, y) + overlay)


def main() -> None:
    for tool in ("inkscape", "magick"):
        if not shutil.which(tool):
            sys.exit(f"{tool} is not on PATH — see the note at the top of this script")

    fontconfig()
    m = measure(SEAL)
    print(f"  {SEAL}  ink {m.w:.3f}×{m.h:.3f} em at ({m.dx:+.3f}, {m.dy:+.3f})")

    OUT.mkdir(parents=True, exist_ok=True)
    # A plain icon is shown as it comes, so it carries its own rounded plate and can sit
    # close to the edge. A maskable one is cropped to whatever shape the launcher likes,
    # so it bleeds to the edge and keeps its ink well inside the safe circle — a square
    # of ink fits that circle only up to 0.8/√2 of the width. iOS rounds the
    # apple-touch-icon itself, which makes it a bleeding icon with roomy ink.
    sheet = [
        ("icon-180.png", 180, 0.70, 0.0),
        ("icon-192.png", 192, 0.70, CORNER),
        ("icon-512.png", 512, 0.70, CORNER),
        ("icon-maskable-192.png", 192, 0.55, 0.0),
        ("icon-maskable-512.png", 512, 0.55, 0.0),
    ]
    for name, px, fraction, corner in sheet:
        render(plate(512, fraction, corner, m), px, OUT / name)
        print(f"  → static/icons/{name}  {px}×{px}")


if __name__ == "__main__":
    main()
