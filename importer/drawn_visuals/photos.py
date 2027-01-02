# Labels the photos found online. Usage: python3 photos.py PHOTO_DIR OUT_DIR (sources: CREDITS below)
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageEnhance
import numpy as np
SRC, OUT = map(Path, sys.argv[1:3])
CREDITS = {
    'r11-14': 'photo: NASA/Aubrey Gemignani (public domain), brightened, cropped and labeled, https://science.nasa.gov/resource/baileys-beads',
    'r12-16': 'image: Kim et al. 2020, EHT Collaboration, A&A 640, A69 (CC BY 4.0), cropped and labeled, https://doi.org/10.1051/0004-6361/202037493',
    'r14-2': 'photo: James St. John (CC BY 2.0), cropped, https://www.flickr.com/photos/jsjgeology/32899321587/',
    'r14-14': 'photo: Carlin J. Green, USGS (public domain), labeled, https://www.usgs.gov/media/images/azurite-and-malachite',
    'sb12-16': 'photo: National Park Service, Great Sand Dunes (public domain), cropped and labeled, https://www.nps.gov/grsa/learn/nature/dune-types.htm',
}
FONT = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'

def label(im, letter, at, tip, size=70, color='#ffffff'):
    d = ImageDraw.Draw(im); a, t = np.array(at, float), np.array(tip, float); u = (t - a) / np.hypot(*(t - a)); n = np.array([-u[1], u[0]])
    s = a + u * size * .75; w = size * .11; h = size * .42
    d.line([tuple(s), tuple(t - u * h * .8)], fill=color, width=int(w))
    d.polygon([tuple(t), tuple(t - u * h + n * h * .45), tuple(t - u * h - n * h * .45)], fill=color)
    d.text(tuple(a), letter, font=ImageFont.truetype(FONT, size), fill=color, anchor='mm', stroke_width=3, stroke_fill='black')

def credit(im, t):
    d = ImageDraw.Draw(im); d.text((im.width - 12, im.height - 10), t, font=ImageFont.truetype(FONT.replace('-Bold', '-Regular'), max(18, im.width // 50)), fill='white', anchor='rs', stroke_width=3, stroke_fill='black')

def save(im, n): im.save(OUT / f'{n}.png')

im = Image.open(SRC / 'eclipse.jpg').convert('RGB'); W, H = im.size
im = im.crop((int(W*.22), int(H*.05), int(W*.78), int(H*.93))); im.thumbnail((1400, 1400))
im = Image.fromarray((255 * (np.asarray(im) / 255) ** .5).astype('uint8')); w, h = im.size
k = lambda x, y: ((x/900 - .22) / .56 * w, (y/584 - .05) / .88 * h)
label(im, 'A', k(675, 120), k(592, 205)); label(im, 'B', k(262, 455), k(362, 380)); save(im, 'r11-14')

im = Image.open(SRC / '3c279.png').convert('RGB'); s = im.width / 898
im = im.crop(tuple(int(v*s) for v in (220, 20, 800, 865))); im.thumbnail((1400, 1400)); k = lambda x, y: ((x-220)/580*im.width, (y-20)/845*im.height)
label(im, 'A', k(725, 560), k(615, 610)); credit(im, 'Kim et al. 2020, CC BY 4.0'); save(im, 'r12-16')

im = Image.open(SRC / 'spinifex.jpg').convert('RGB'); s = im.width / 900
im = im.crop(tuple(int(v*s) for v in (60, 235, 790, 620))); credit(im, 'James St. John, CC BY 2.0'); save(im, 'r14-2')

im = Image.open(SRC / 'azurite-malachite.jpg').convert('RGB'); im = ImageEnhance.Brightness(im).enhance(1.35); im.thumbnail((1400, 1400)); s = im.width / 853
label(im, 'A', (190*s, 200*s), (368*s, 215*s), 84); label(im, 'B', (725*s, 300*s), (590*s, 440*s), 84); save(im, 'r14-14')

im = Image.open(SRC / 'parabolic-dunes.jpg').convert('RGB'); im = im.crop((380, 190, 2000, 1230)); im.thumbnail((1400, 1400))
im = ImageEnhance.Brightness(im).enhance(1.15); d = ImageDraw.Draw(im); x, y0, y1 = 110, 840, 560
for w, c, g in ((26, 'black', 5), (16, 'white', 0)):
    d.line([(x, y0 + g), (x, y1)], fill=c, width=w); d.polygon([(x, y1 - 62 - g * 2), (x - 36 - g * 1.6, y1 + g), (x + 36 + g * 1.6, y1 + g)], fill=c)
d.text((x + 55, 715), 'wind', font=ImageFont.truetype(FONT, 62), fill='white', anchor='lm', stroke_width=5, stroke_fill='black'); save(im, 'sb12-16')
