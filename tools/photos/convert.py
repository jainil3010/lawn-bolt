"""Turns the Poly Haven originals into the small files in public/assets.
Usage: python convert.py <folder with the originals> <public/assets>      (needs Pillow and numpy)"""
import sys, os
import numpy as np
from PIL import Image
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
W = np.array([.2126, .7152, .0722])
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
load = lambda p, m='RGB': np.asarray(Image.open(f'{src}/{p}').convert(m)).astype(np.float64) / 255
def save(a, name, size, q, grey=False):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    if im.size != tuple(size): im = im.resize(size, Image.LANCZOS)
    im.save(f'{out}/{name}.jpg', quality=q, subsampling=0 if name.split('@')[0].endswith('nor') else 2, optimize=True, progressive=True)
def grade(diff, target, sat=1.0, only_red=False):
    """move a photo's average colour to `target` (linear light), keeping its contrast"""
    a = lin(diff); l = (a @ W)[..., None]
    k = sat if not only_red else np.where(a[..., 1:2] > a[..., 0:1] * 1.02, 1.0, sat)
    a = l + (a - l) * k
    return srgb(np.clip(a * (np.array(target) / a.mean((0, 1))), 0, 1))
def surface(name, diff, nor, rough, big, small, nq=84):
    h, w = diff.shape[:2]
    for tag, s in (('', big), ('@s', small)):
        size = (s * w // max(w, h), s * h // max(w, h))
        save(diff, f'{name}-diff{tag}', size, 80); save(nor, f'{name}-nor{tag}', size, nq); rough is None or save(rough, f'{name}-rough{tag}', (size[0] // 2, size[1] // 2), 80)
    a = diff.mean((0, 1)); print(name, 'average #%02x%02x%02x' % tuple(int(v * 255) for v in a))
def turn(diff, nor, rough):
    """rotate a surface a quarter turn anticlockwise, and its bump directions with it"""
    n = np.rot90(nor).copy(); x, y = n[..., 0].copy(), n[..., 1].copy(); n[..., 0] = 1 - y; n[..., 1] = x
    return np.rot90(diff), n, np.rot90(rough)
def trio(i): return load(f'tex/{i}/diff.jpg'), load(f'tex/{i}/nor.jpg'), load(f'tex/{i}/rough.jpg', 'L')

# slabs: same photo, less terracotta, so the red brick edge still stands out
d, n, r = trio('overgrown_concrete_pavers'); surface('pavers', grade(d, [.27, .235, .18], .5, True), n, r, 2048, 1024)

# dirt: darker earth, with wheel ruts and tread prints pressed into it (u runs across the track, v along it)
d, n, r = trio('dirt_floor'); N = d.shape[0]; v, u = np.mgrid[0:N, 0:N] / N; tau = 2 * np.pi
wig = .006 * np.sin(tau * v + 1) + .004 * np.sin(tau * 3 * v + 2) + .002 * np.sin(tau * 7 * v)
patch = .5 + .25 * np.sin(tau * (2 * v + u)) + .25 * np.sin(tau * (3 * v - 2 * u) + 2)
rut = np.zeros((N, N)); mark = np.zeros((N, N))
for c in (.28, .4, .61, .73):
    x = (u + wig - c) / .034; g = np.exp(-x * x); rut += g * (.6 + .4 * patch)
    mark += g * (np.abs(x) < 1) / (1 + np.exp(-14 * np.sin(tau * 46 * v + np.abs(x) * 2.6))) * patch
H = -.1 * rut - .035 * mark; px = N / 13
gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * px / 2; gy = -(np.roll(H, -1, 0) - np.roll(H, 1, 0)) * px / 2
m = n * 2 - 1; m[..., 0] = m[..., 0] * 1.5 - gx * 1.6; m[..., 1] = m[..., 1] * 1.5 - gy * 1.6; m /= np.linalg.norm(m, axis=2, keepdims=True)
d = srgb(lin(grade(d, [.25, .16, .092], .85)) * (1 - .42 * np.clip(rut, 0, 1) - .12 * mark)[..., None])
surface('dirt', d, m * .5 + .5, r - .12 * np.clip(rut, 0, 1), 2048, 1024, 70)

d, n, r = trio('short_bricks_floor'); surface('brick', grade(d, [.2, .095, .062]), n, r, 1024, 512)
d, n, r = trio('leafy_grass'); surface('lawn', grade(d, [.105, .128, .034], .8), n, None, 1024, 512)
surface('bark', *turn(*trio('bark_brown_02')), 1024, 512)

# wood: the whole deck with boards side by side, and a "timber" cut from the middle of three boards
d, n, r = turn(*trio('weathered_brown_planks')); d = grade(d, [.27, .2, .14], .8); surface('deck', d, n, r, 2048, 1024)
N = d.shape[1]; col = (lin(d) @ W).mean(0); step = N / 13; gaps = []
first = min(range(int(step)), key=lambda x: sum(col[int(x + k * step) % N] for k in range(13)))
for k in range(13): c = int(first + k * step); s = range(c - 9, c + 10); gaps.append(min(s, key=lambda x: col[x % N]))
print('board joints', gaps)
def timber(a, picks, trim=11, soft=14):
    parts = [np.take(a, range(gaps[k] + trim, gaps[k + 1] - trim), axis=1, mode='wrap') for k in picks]; res = parts[0]
    ramp = np.linspace(0, 1, soft).reshape((1, soft) + (1,) * (a.ndim - 2))
    for p in parts[1:]: res = np.concatenate([res[:, :-soft], res[:, -soft:] * (1 - ramp) + p[:, :soft] * ramp, p[:, soft:]], 1)
    wrap = res[:, -soft:] * (1 - ramp) + res[:, :soft] * ramp
    return np.concatenate([wrap, res[:, soft:-soft]], 1)
tone = [(lin(d)[:, gaps[k]:gaps[k + 1]] @ W).std() / (lin(d)[:, gaps[k]:gaps[k + 1]] @ W).mean() if gaps[k] >= 0 and gaps[k + 1] <= N else 9 for k in range(12)]
picks = sorted(range(12), key=lambda k: tone[k])[:3]; print('boards used', picks)
surface('timber', grade(timber(d, picks), [.27, .2, .14]), timber(n, picks), timber(r, picks), 2048, 1024)

# ----- sky. The sun is taken out (the game has its own sun, which can cast shadows) and measured.
f = open(f'{src}/sky/suburban_garden_4k.hdr', 'rb')
while f.readline() != b'\n': pass
h, w = [int(x) for x in f.readline().split()[1::2]]; b = np.frombuffer(f.read(), np.uint8); img = np.zeros((h, w, 4), np.uint8); p = 0
for y in range(h):
    assert b[p] == 2 and b[p + 1] == 2; p += 4
    for c in range(4):
        x = 0
        while x < w:
            k = int(b[p]); p += 1
            if k > 128: img[y, x:x + k - 128, c] = b[p]; p += 1; x += k - 128
            else: img[y, x:x + k, c] = b[p:p + k]; p += k; x += k
F = img[..., :3] * np.exp2(img[..., 3:].astype(float) - 136)
TOP = 1.0      # brightest value kept in the picture
el = np.pi / 2 - np.pi * (np.arange(h) + .5) / h; solid = (np.cos(el) * np.pi / h * 2 * np.pi / w)[:, None, None]
sun = np.clip(F - TOP, 0, None); up = np.arange(h) < h // 2
Es = (sun * solid).sum((0, 1)); Ek = (np.minimum(F, TOP) * solid * np.sin(el)[:, None, None])[up].sum((0, 1))
print('sunlight', Es.round(3), 'skylight on flat ground', Ek.round(3), 'ratio', round(float((Es @ W) / (Ek @ W)), 2))
band = F[(el > .02) & (el < .12)].reshape(-1, 3); print('horizon median', np.median(band, 0).round(3))
# a thatched hut stood next to the camera and would tower over our fence: cover it with a mirrored piece of the same skyline
C = np.minimum(F, TOP); sx = lambda v: int(v * w / 2000); ya, yb = sx(330), sx(620); wide = sx(350)
dst = (np.arange(wide) + sx(1780)) % w; patch = C[ya:yb, sx(90):sx(90) + wide][:, ::-1].copy()
patch *= C[ya:ya + 30][:, dst].mean((0, 1)) / patch[:30].mean((0, 1))
ease = lambda n, f: np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / f, 0, 1)
m = (ease(wide, sx(40))[None, :] * ease(yb - ya, sx(50))[:, None])[..., None]; C[ya:yb, dst] = C[ya:yb, dst] * (1 - m) + patch * m
# the ground is never seen, it only bounces light: make it less green, as half of our garden is stone and earth
low = np.clip(-el / .2, 0, 1)[:, None, None] * .55; C = C + ((C @ W)[..., None] * np.array([1.06, 1, .86]) - C) * low
S = srgb(C / TOP); rng = np.random.default_rng(1); S = S + (rng.random(S.shape) - .5) / 255   # a trace of noise hides banding
save(S, 'sky', (4096, 2048), 84); save(S, 'sky@s', (2048, 1024), 82)

# ----- pictures for the garden objects (roughness/metal/shade packed in one file)
P = {'duck': ('rubber_duck_toy', 'rubber_duck_toy'), 'pot': ('planter_pot_clay', 'planter_pot_clay'), 'gnome': ('garden_gnome', 'garden_gnome'), 'can': ('watering_can_metal_01', 'watering_can_metal_01'),
     'hose': ('garden_hose_wall_mounted_01', 'garden_hose_wall_mounted_01'), 'rocks': ('rock_moss_set_02', 'rock_moss_set_02'), 'table': ('wooden_picnic_table', 'wooden_picnic_table_bottom'), 'tabletop': ('wooden_picnic_table', 'wooden_picnic_table_top')}
for k, (a, t) in P.items():
    for part, names in (('diff', ['diff']), ('nor', ['nor_gl']), ('arm', ['arm', 'rough'])):
        q = next(f'models/{a}/textures/{t}_{x}_1k.jpg' for x in names if os.path.exists(f'{src}/models/{a}/textures/{t}_{x}_1k.jpg'))
        s = 1024 if part == 'diff' else 512; i = load(q)
        save(i, f'{k}-{part}', (s, s), 80); save(i, f'{k}-{part}@s', (s // 2, s // 2), 78)
