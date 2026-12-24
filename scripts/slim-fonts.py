"""Slims the bundled fonts (upgrade 8.1, zzw5:11): python3 scripts/slim-fonts.py [--write]

Each file in src/lib/theme/fonts keeps every letter it has, and loses what the site never uses: weights
lighter than 400 or heavier than 900, code ligatures, automatic fractions and local variants. Running it
again changes nothing. Needs fonttools and brotli. Without --write it only reports.
"""

import glob
import io
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

DIR = os.path.join(os.path.dirname(__file__), "..", "src/lib/theme/fonts")
LOW, HIGH = 400, 900
# Headings only, never lighter than semi-bold; its light half is a second drawing that weighs 17 kB.
FROM = {"raleway.woff2": 600}
# Kept: how letters sit together, and figures of one width for clocks and tables.
KEEP = ["kern", "mark", "mkmk", "ccmp", "tnum", "lnum", "pnum", "rlig", "rvrn"]
# Two serif faces whose fi and fl need joining.
LIGA = {"playfair_display.woff2", "cinzel.woff2"}


def slim(path):
    font = TTFont(path)
    if "fvar" in font:
        axis = font["fvar"].axes[0]
        low = max(FROM.get(os.path.basename(path), LOW), axis.minValue)
        high = min(HIGH, axis.maxValue)
        if (low, high) != (axis.minValue, axis.maxValue):
            font = instancer.instantiateVariableFont(font, {"wght": (low, high)})
            # Opened again from its own bytes: the cutter trips over half-edited tables.
            step = io.BytesIO()
            font.flavor = None
            font.save(step)
            step.seek(0)
            font = TTFont(step)
    options = subset.Options()
    options.layout_features = KEEP + (["liga"] if os.path.basename(path) in LIGA else [])
    options.flavor = "woff2"
    options.hinting = False
    options.name_IDs = [1, 2, 4, 6, 13, 14]  # its names and its license
    options.notdef_outline = True
    cut = subset.Subsetter(options)
    cut.populate(unicodes=font.getBestCmap().keys())
    cut.subset(font)
    out = io.BytesIO()
    font.flavor = "woff2"
    font.save(out)
    return out.getvalue()


total = [0, 0]
for path in sorted(glob.glob(os.path.join(DIR, "*.woff2"))):
    before = os.path.getsize(path)
    data = slim(path)
    better = len(data) < before * 0.97
    after = len(data) if better else before
    total[0] += before
    total[1] += after
    print(f"{os.path.basename(path):32} {before:7} -> {after:7}")
    if better and "--write" in sys.argv:
        with open(path, "wb") as f:
            f.write(data)
print("all", *total)
