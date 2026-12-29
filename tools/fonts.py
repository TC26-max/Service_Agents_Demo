#!/usr/bin/env python3
"""tools/fonts.py: cuts the site's two fonts down to the characters and weights it uses.

Sources (SIL Open Font License 1.1, no Reserved Font Names, license in backend/public/fonts/OFL.txt):
  @fontsource-variable/archivo 6.0.1    headings and the sign: weight 700 to 900, width 75 to 100
  @fontsource-variable/overpass 6.0.1   everything else: weight 400 to 700

  npm i --no-save @fontsource-variable/archivo@6.0.1 @fontsource-variable/overpass@6.0.1
  pip install fonttools brotli
  python3 tools/fonts.py

The version is in each file name, so a browser can keep the files for good.
"""
import os

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "node_modules", "@fontsource-variable")
OUT = os.path.join(ROOT, "backend", "public", "fonts")
# printable ASCII, plus: no-break space, middle dot, times, e acute, curly quotes, bullet, ellipsis, minus
EXTRA = [0xA0, 0xB7, 0xD7, 0xE9, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2212]


def cut(source, target, axes):
    font = TTFont(os.path.join(SOURCE, source))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "liga", "calt", "tnum", "lnum", "case"]
    options.name_IDs = ["*"]
    options.hinting = False
    options.desubroutinize = True
    options.notdef_outline = True
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=list(range(0x20, 0x7F)) + EXTRA)
    cutter.subset(font)
    font = instancer.instantiateVariableFont(font, axes)
    font.flavor = "woff2"
    font.save(os.path.join(OUT, target))
    print(target, os.path.getsize(os.path.join(OUT, target)), "bytes")


cut("archivo/files/archivo-latin-standard-normal.woff2", "archivo-6.0.1.woff2", {"wght": (700, 900), "wdth": (75, 100)})
cut("overpass/files/overpass-latin-wght-normal.woff2", "overpass-6.0.1.woff2", {"wght": (400, 700)})
