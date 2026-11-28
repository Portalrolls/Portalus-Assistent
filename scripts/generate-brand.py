#!/usr/bin/env python3
"""Render source-controlled Portalus branding: pip install cairosvg pillow."""
from pathlib import Path
import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
source = (ROOT / 'assets/portalus-mark.svg').read_bytes()
for name, size in [('icon', 1024), ('splash-icon', 512), ('favicon', 128),
                   ('android-icon-foreground', 1024), ('android-icon-background', 1024),
                   ('android-icon-monochrome', 1024)]:
    output = ROOT / 'assets/images' / (name + '.png')
    if name == 'android-icon-background':
        Image.new('RGBA', (size, size), '#101114').save(output)
        continue
    value = source
    if name in ('android-icon-foreground', 'android-icon-monochrome'):
        value = value.replace(b'<rect width="1024" height="1024" fill="#101114"/>', b'')
    if name == 'android-icon-monochrome':
        value = value.replace(b'#B8ACFF', b'#FFFFFF')
    cairosvg.svg2png(bytestring=value, write_to=str(output), output_width=size, output_height=size)
print('Portalus branding generated from assets/portalus-mark.svg')
