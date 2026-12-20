# Иконка: искра на фиолетовом фоне → icon.ico и mipmap для Android
from PIL import Image, ImageDraw, ImageFilter
import os, math
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = 1024
bg = Image.new('RGB', (N, N))
px = bg.load()
for y in range(N):
    for x in range(N):
        k = (x + y) / (2 * N)
        px[x, y] = (int(92 + 130 * k), int(70 - 10 * k), int(255 - 75 * k))
def star(cx, cy, r, q=.16):
    p = []
    for i in range(160):
        a = i / 160 * 2 * math.pi
        c, s = math.cos(a), math.sin(a)
        e = 2 / 5.2 * 2.0
        rr = r * (abs(c) ** .62 + abs(s) ** .62) ** (-1 / .62) * 1.0
        p.append((cx + c * rr, cy + s * rr))
    return p
glow = Image.new('L', (N, N), 0)
ImageDraw.Draw(glow).polygon(star(480, 540, 400), fill=255)
glow = glow.filter(ImageFilter.GaussianBlur(50))
bg.paste((255, 235, 180), mask=glow.point(lambda v: int(v * .75)))
d = ImageDraw.Draw(bg)
d.polygon(star(480, 540, 390), fill=(255, 255, 255))
d.polygon(star(780, 250, 150), fill=(255, 226, 120))
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, N - 1, N - 1), 220, fill=255)
ic = bg.convert('RGBA'); ic.putalpha(mask)
ic.save(os.path.join(R, 'desktop', 'icon.ico'), sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
res = os.path.join(R, 'android', 'app', 'src', 'main', 'res')
for n, s in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    p = os.path.join(res, 'mipmap-' + n); os.makedirs(p, exist_ok=True)
    ic.resize((s, s), Image.LANCZOS).save(os.path.join(p, 'ic_launcher.png'))
ic.resize((256, 256), Image.LANCZOS).save(os.path.join(R, 'tools', 'icon_preview.png'))
