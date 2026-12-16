"""The photo surfaces and skies of the two street maps. Downloads 20 Poly Haven files (CC0, about 51 MB) and turns them into
the small files in public/assets.   Usage: python city.py <folder for the originals> <public/assets>      (needs Pillow and numpy)"""
import sys, os, json, urllib.request
from urllib.parse import urlparse
import numpy as np
from PIL import Image
src, out = sys.argv[1:3]; W = np.array([.2126, .7152, .0722])
SURF = ['asphalt_02', 'asphalt_04', 'concrete_pavers_02', 'white_rough_plaster', 'sandstone_blocks_05', 'painted_metal_shutter']
SKY = dict(coast='kloofendal_48d_partly_cloudy_puresky', dust='qwantani_late_afternoon_puresky')
def op(u): assert urlparse(u).hostname.endswith(('polyhaven.org', 'polyhaven.com')), u; return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'lawn-asset-fetch/1.0'}), timeout=120)
def grab(e, p):
    if os.path.exists(p): return
    b = op(e['url']).read(); assert len(b) == e['size'], p; os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'wb').write(b)
for n in SURF:
    if all(os.path.exists(f'{src}/tex/{n}/{k}.jpg') for k in ('diff', 'nor', 'rough')): continue
    f = json.load(op('https://api.polyhaven.com/files/' + n))
    for q, k in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')): grab(f[q]['1k']['jpg'], f'{src}/tex/{n}/{k}.jpg')
for n in SKY.values():
    if not os.path.exists(f'{src}/{n}.hdr'): grab(json.load(op('https://api.polyhaven.com/files/' + n))['hdri']['4k']['hdr'], f'{src}/{n}.hdr')

lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
def save(a, name, size, q):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); im = im if im.size == tuple(size) else im.resize(size, Image.LANCZOS)
    im.save(f'{out}/{name}.jpg', quality=q, subsampling=0 if name.split('@')[0].endswith('nor') else 2, optimize=True, progressive=True)
def wide_blur(a, s):      # blur that wraps round the edges, for evening out the light over a tile
    f = np.fft.fft2(a, axes=(0, 1)); n = a.shape[0]; k = np.fft.fftfreq(n); g = np.exp(-2 * (np.pi * s) ** 2 * (k[:, None] ** 2 + k[None, :] ** 2)); return np.real(np.fft.ifft2(f * (g[..., None] if a.ndim == 3 else g), axes=(0, 1)))
# target: average colour in linear light. sat: how much of the photo's own colour stays. even: how far large blotches are
# evened out, so the repeat does not show. punch: contrast
def surface(name, i, target, sat=1.0, even=.6, punch=1.0):
    d = lin(np.asarray(Image.open(f'{src}/tex/{i}/diff.jpg').convert('RGB')) / 255.); n = np.asarray(Image.open(f'{src}/tex/{i}/nor.jpg').convert('RGB')) / 255.; r = np.asarray(Image.open(f'{src}/tex/{i}/rough.jpg').convert('L')) / 255.
    l = (d @ W)[..., None]; d = l + (d - l) * sat; m = wide_blur((d @ W), 90)[..., None]; d = d * (1 - even + even * (d @ W).mean() / np.clip(m, 1e-3, None))
    d = d.mean((0, 1)) * (np.clip(d, 1e-4, None) / d.mean((0, 1))) ** punch; d = d * (np.array(target) / d.mean((0, 1)))
    for tag, s in (('', 1024), ('@s', 512)): save(srgb(d), f'{name}-diff{tag}', (s, s), 82); save(n, f'{name}-nor{tag}', (s, s), 82); save(r, f'{name}-rough{tag}', (s // 2, s // 2), 80)
    print(name, 'rough', r.mean().round(2), 'spread', (d @ W).std().round(3))
surface('tar', 'asphalt_02', [.125, .122, .118], .5, .75, 1.1)
surface('tarpale', 'asphalt_04', [.2, .182, .155], .6, .75, 1.1)
surface('path', 'concrete_pavers_02', [.33, .315, .295], .35, .7, 1.1)
surface('plaster', 'white_rough_plaster', [.62, .6, .565], .8, .5)
surface('stone', 'sandstone_blocks_05', [.46, .37, .25], .9, .5)
surface('shutter', 'painted_metal_shutter', [.4, .4, .4], .4, .5)

def hdr(p):
    f = open(p, 'rb')
    while f.readline() != b'\n': pass
    h, w = [int(x) for x in f.readline().split()[1::2]]; b = f.read(); img = np.zeros((h, w, 4), np.uint8); p = 0; raw = np.frombuffer(b, np.uint8)
    for y in range(h):
        assert b[p] == 2 and b[p + 1] == 2; p += 4
        for c in range(4):
            x = 0
            while x < w:
                k = b[p]; p += 1
                if k > 128: img[y, x:x + k - 128, c] = b[p]; p += 1; x += k - 128
                else: img[y, x:x + k, c] = raw[p:p + k]; p += k; x += k
    return img[..., :3] * np.exp2(img[..., 3:].astype(float) - 136)
# brightest value kept, colour of the haze, colour of the ground below, how high the haze reaches (radians)
LOOK = dict(coast=(1.15, [.66, .72, .76], [.2, .19, .17], .13), dust=(.8, [.78, .68, .53], [.25, .2, .14], .2))
rng = np.random.default_rng(1)
for name, i in SKY.items():
    F = hdr(f'{src}/{i}.hdr'); h, w = F.shape[:2]; el = np.pi / 2 - np.pi * (np.arange(h) + .5) / h; L = F @ W
    y, x = np.unravel_index(np.argmax(L), L.shape); print(name, 'sun up', round(float(np.degrees(el[y])), 1), 'deg, across', round(x / w, 4))
    F = np.roll(F, w // 2 - x, 1)                                                      # the sun in the middle: theme.js turns it to where the light comes from
    top, haze, floor, thick = LOOK[name]; print('   horizon', np.median(F[(el > .03) & (el < .12)].reshape(-1, 3), 0).round(3), 'overhead', np.median(F[el > 1.1].reshape(-1, 3), 0).round(3))
    C = F / top; C = np.where(C < .7, C, .7 + .3 * (1 - np.exp(-(C - .7) / .3)))         # bright clouds and the glow round the sun roll off softly
    k = (np.exp(-np.clip(el, 0, None) / thick) * .82)[:, None, None]; glow = np.clip(C @ W, 0, 1)[..., None]; C = C * (1 - k) + np.array(haze) * (.8 + .35 * glow) * k      # town air: pale and thick low down
    g = np.clip((.012 - el) / .03, 0, 1)[:, None, None]; C = C * (1 - g) + np.array(floor) * g                                                     # the ground only bounces light
    S = srgb(np.clip(C, 0, 1)); S = S + (rng.random(S.shape) - .5) / 255
    save(S, f'sky-{name}', (4096, 2048), 84); save(S, f'sky-{name}@s', (2048, 1024), 82)
