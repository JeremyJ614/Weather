"""The moon the TV's Astronomy page shows: the side that faces Earth (100 degrees either side of the
middle, which covers the slow rocking of libration), brightness on top and height below, in one
gray WebP. Both maps are NASA's CGI Moon Kit (LROC and LOLA, public domain):
https://svs.gsfc.nasa.gov/4720

    python3 scripts/build-moon-hd.py   ->  public/sky/moon-hd.webp
"""

import io
import urllib.request

from PIL import Image, ImageFilter

BASE = "https://assets.science.nasa.gov/dynamicimage/assets/science/cds/svs/a000000/a004700/a004720/"
W, H, SPAN = 2048, 1024, 100


def read(name: str) -> Image.Image:
    with urllib.request.urlopen(f"{BASE}{name}?w={W}", timeout=60) as r:
        im = Image.open(io.BytesIO(r.read())).convert("L")
    assert im.size == (W, H), im.size
    left = round(W * (180 - SPAN) / 360)
    return im.crop((left, 0, W - left, H))


color = read("lroc_color_poles_2k.tif")
# One level is 128 m; a light blur takes out the steps between levels before slopes are taken.
height = read("ldem_16_uint.tif").filter(ImageFilter.GaussianBlur(0.6))
out = Image.new("L", (color.width, H * 2))
out.paste(color, (0, 0))
out.paste(height, (0, H))
out.save("public/sky/moon-hd.webp", quality=82, method=6)
print(out.size)
