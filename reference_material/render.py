#!/usr/bin/env python3
"""
Procedural concept art for a 2D orbital rocket game.

Everything except the rocket, launch pad and VAB comes from a seed:
terrain, crust, grass, trees, clouds, rain, lightning, stars, Milky Way, moon.

Usage:  python3 render.py [seed] [out.png]
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 7
OUT = sys.argv[2] if len(sys.argv) > 2 else "planet_concept.png"

# ------------------------------------------------------------------ world
W, H = 2560, 1440          # final image size
SS = 2                     # supersampling for vector sprites
CX, CY = W / 2.0, 3100.0   # planet centre (below the frame)
R = 2200.0                 # planet radius in pixels
ATM = 380.0                # atmosphere thickness in pixels

S_VAB, S_PAD = -330.0, -40.0            # arc positions of the buildings
SITE_C, SITE_HALF = -190.0, 270.0       # flattened launch-complex zone
TREE_GAP = (-490.0, 105.0)              # no trees in here

L2 = np.array([-0.45, 0.9])
L2 /= np.linalg.norm(L2)                # sun comes from the upper left

rng = np.random.default_rng(SEED)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def mix(a, b, t):
    return a + (b - a) * t


# ------------------------------------------------------------------ noise
class Perlin:
    def __init__(self, seed):
        g = np.random.default_rng(seed)
        p = g.permutation(256)
        self.p = np.concatenate([p, p])
        ang = g.uniform(0, 2 * np.pi, 256)
        self.gx, self.gy = np.cos(ang), np.sin(ang)

    def noise(self, x, y):
        x = np.asarray(x, dtype=np.float64)
        y = np.asarray(y, dtype=np.float64)
        x0, y0 = np.floor(x), np.floor(y)
        fx, fy = x - x0, y - y0
        xi = x0.astype(np.int64) & 255
        yi = y0.astype(np.int64) & 255
        xj, yj = (xi + 1) & 255, (yi + 1) & 255
        p = self.p

        def grad(ix, iy, dx, dy):
            h = p[p[ix] + iy]
            return self.gx[h] * dx + self.gy[h] * dy

        n00 = grad(xi, yi, fx, fy)
        n10 = grad(xj, yi, fx - 1, fy)
        n01 = grad(xi, yj, fx, fy - 1)
        n11 = grad(xj, yj, fx - 1, fy - 1)
        u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
        v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        return mix(mix(n00, n10, u), mix(n01, n11, u), v) * 1.41

    def fbm(self, x, y, octaves=5, lac=2.0, gain=0.5):
        tot, amp, norm, f = 0.0, 1.0, 0.0, 1.0
        for i in range(octaves):
            tot = tot + amp * self.noise(x * f + i * 17.3, y * f + i * 31.7)
            norm += amp
            amp *= gain
            f *= lac
        return tot / norm


# ------------------------------------------------------------------ terrain
PT = Perlin(SEED + 11)
_ts = np.arange(-2200.0, 2200.0, 0.25)


def _terrain_raw(s):
    big = PT.fbm(s / 520.0, 3.7, 4)
    mid = PT.fbm(s / 130.0, 9.1, 3)
    mod = 0.55 + 0.9 * smoothstep(-0.25, 0.45, PT.noise(s / 1100.0, 21.3))
    t = (62 * big + 12 * mid) * mod
    flat = smoothstep(SITE_HALF, SITE_HALF + 240, np.abs(s - SITE_C))
    return t * flat


_tv = _terrain_raw(_ts)


def terrain(s):
    """Surface height above the base radius R at arc position s."""
    return np.interp(s, _ts, _tv)


# ------------------------------------------------------------------ geometry
def polar(s, b, scale=1.0):
    """Arc position s and altitude b above R -> pixel coords."""
    phi = s / R
    r = R + b
    return ((CX + r * math.sin(phi)) * scale, (CY - r * math.cos(phi)) * scale)


def frame_at(s_c, sink=0.0, on_terrain=True):
    """Local frame on the surface: a = along ground (right), b = up."""
    phi = s_c / R
    r0 = R + (float(terrain(s_c)) if on_terrain else 0.0) - sink
    tx, ty = math.cos(phi), math.sin(phi)
    nx, ny = math.sin(phi), -math.cos(phi)
    px, py = CX + r0 * nx, CY + r0 * ny

    def T(a, b):
        return ((px + a * tx + b * nx) * SS, (py + a * ty + b * ny) * SS)
    return T


def col(c, k=1.0, a=255):
    if isinstance(k, (int, float)):
        k = (k, k, k)
    return tuple(int(max(0, min(255, c[i] * k[i]))) for i in range(3)) + (a,)


def poly(dr, T, pts, fill):
    dr.polygon([T(a, b) for a, b in pts], fill=fill)


def rect(dr, T, a0, b0, a1, b1, fill):
    poly(dr, T, [(a0, b0), (a1, b0), (a1, b1), (a0, b1)], fill)


def disc(dr, T, a, b, rad, fill):
    x, y = T(a, b)
    r = rad * SS
    dr.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def seg(dr, T, pts, fill, w):
    dr.line([T(a, b) for a, b in pts], fill=fill, width=max(1, int(round(w * SS))))


def arc_band(dr, s0, s1, b0, b1, fill, step=3.0):
    n = max(2, int((s1 - s0) / step) + 1)
    ss = np.linspace(s0, s1, n)
    top = [polar(si, float(terrain(si)) + b1, SS) for si in ss]
    bot = [polar(si, float(terrain(si)) + b0, SS) for si in ss[::-1]]
    dr.polygon(top + bot, fill=fill)


def composite_layer(img, layer):
    arr = np.asarray(layer, dtype=np.float32) / 255.0
    a = arr[..., 3:4]
    prem = (arr[..., :3] * a).reshape(H, SS, W, SS, 3).mean(axis=(1, 3))
    a = a.reshape(H, SS, W, SS, 1).mean(axis=(1, 3))
    return img * (1.0 - a) + prem


print("pixel grid")
ys, xs = np.mgrid[0:H, 0:W].astype(np.float64)
xs += 0.5
ys += 0.5
DX, DY = xs - CX, ys - CY
RAD = np.hypot(DX, DY)
S = np.arctan2(DX, -DY) * R          # arc position of every pixel
ALT = RAD - R                         # altitude above base radius
HT = ALT - terrain(S)                 # height above actual terrain
GA = smoothstep(0.6, -0.6, HT)[..., None].astype(np.float32)   # ground alpha

# ------------------------------------------------------------------ sky
print("sky")
tt = ALT / ATM
sky_t = [0.00, 0.07, 0.28, 0.47, 0.62, 0.76, 0.89, 1.00]
sky_c = np.array([(198, 232, 255), (160, 215, 252), (124, 194, 247), (86, 152, 233),
                  (44, 88, 184), (17, 31, 88), (6, 9, 31), (3, 4, 11)], float) / 255.0
img = np.stack([np.interp(tt, sky_t, sky_c[:, k]) for k in range(3)], -1).astype(np.float32)

star_vis = smoothstep(0.58, 1.0, tt).astype(np.float32)

# Milky Way band
PM = Perlin(SEED + 31)
p0, p1 = np.array([0.0, 90.0]), np.array([W, 560.0])
dvec = (p1 - p0) / np.linalg.norm(p1 - p0)
dist_line = (xs - p0[0]) * (-dvec[1]) + (ys - p0[1]) * dvec[0]
band = np.exp(-(dist_line / 120.0) ** 2)
tex = PM.fbm(xs / 160.0, ys / 160.0, 5)
dust = smoothstep(0.05, 0.35, PM.fbm(xs / 70.0 + 9, ys / 70.0, 4)) * np.exp(-(dist_line / 45.0) ** 2)
mw = band * smoothstep(-0.25, 0.45, tex) * (1.0 - 0.7 * dust)
img += (mw * star_vis)[..., None] * np.array([0.085, 0.075, 0.13], np.float32)
img += (np.exp(-(dist_line / 50.0) ** 2) * smoothstep(0.0, 0.5, tex) * (1 - dust) * star_vis)[..., None] \
    * np.array([0.05, 0.04, 0.035], np.float32)

# ------------------------------------------------------------------ moon
MX, MY, MR = 360.0, 230.0, 64.0
print("moon")
mb = (slice(int(MY - MR - 40), int(MY + MR + 40)), slice(int(MX - MR - 40), int(MX + MR + 40)))
mdx, mdy = xs[mb] - MX, ys[mb] - MY
md = np.hypot(mdx, mdy)
inside = smoothstep(MR + 0.7, MR - 0.7, md)
nx, ny = mdx / MR, mdy / MR
nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
Lm = np.array([-0.62, -0.35, 0.70])
Lm /= np.linalg.norm(Lm)
lam = np.clip(nx * Lm[0] + ny * Lm[1] + nz * Lm[2], 0, 1) ** 0.8
PMo = Perlin(SEED + 51)
albedo = 0.66 + 0.10 * PMo.fbm(mdx / 22.0, mdy / 22.0, 4)
albedo -= 0.13 * smoothstep(0.05, 0.3, PMo.fbm(mdx / 55.0 + 4, mdy / 55.0, 3))   # maria
g_m = np.random.default_rng(SEED + 52)
for _ in range(26):
    ang, rr = g_m.uniform(0, 2 * np.pi), MR * math.sqrt(g_m.uniform(0, 0.85))
    ccx, ccy, cr = rr * math.cos(ang), rr * math.sin(ang), g_m.uniform(2.0, 9.0)
    cd = np.hypot(mdx - ccx, mdy - ccy) / cr
    albedo -= 0.10 * smoothstep(1.0, 0.7, cd)
    albedo += 0.07 * smoothstep(0.75, 1.0, cd) * smoothstep(1.3, 1.0, cd)
moon_col = (albedo * lam)[..., None] * np.array([0.93, 0.92, 0.89]) + np.array([0.025, 0.028, 0.04])
halo = np.exp(-np.clip(md - MR, 0, None) / 18.0) * (md > MR) * 0.10
img[mb] = img[mb] * (1 - inside[..., None]) + moon_col * inside[..., None]
img[mb] += halo[..., None] * np.array([0.6, 0.65, 0.8])

# ------------------------------------------------------------------ stars
print("stars")
stars = np.zeros((H, W, 3), np.float32)
g_s = np.random.default_rng(SEED + 61)
star_cols = np.array([(170, 192, 255), (205, 218, 255), (255, 255, 255),
                      (255, 241, 214), (255, 214, 170)], float) / 255.0
n_field, n_band = 4200, 2200
sx = np.concatenate([g_s.uniform(0, W, n_field), g_s.uniform(0, W, n_band)])
along = g_s.uniform(0, 1, n_band)
off = g_s.normal(0, 70, n_band)
bx = p0[0] + along * (p1[0] - p0[0]) - dvec[1] * off
by = p0[1] + along * (p1[1] - p0[1]) + dvec[0] * off
sx[n_field:] = bx
sy = np.concatenate([g_s.uniform(0, H, n_field), by])
bright = 0.10 + 0.90 * g_s.random(len(sx)) ** 7
bright[n_field:] *= 0.55
cidx = g_s.choice(5, len(sx), p=[0.12, 0.25, 0.38, 0.17, 0.08])
for x, y, b, ci in zip(sx, sy, bright, cidx):
    ix, iy = int(x), int(y)
    if not (2 <= ix < W - 2 and 2 <= iy < H - 2):
        continue
    v = star_vis[iy, ix]
    if v < 0.02 or (x - MX) ** 2 + (y - MY) ** 2 < (MR + 3) ** 2:
        continue
    sig = 0.5 + 1.0 * b ** 2
    k = int(math.ceil(3 * sig))
    x0, x1, y0, y1 = max(ix - k, 0), min(ix + k + 1, W), max(iy - k, 0), min(iy + k + 1, H)
    gx = np.arange(x0, x1) + 0.5 - x
    gy = np.arange(y0, y1) + 0.5 - y
    ker = np.exp(-(gy[:, None] ** 2 + gx[None, :] ** 2) / (2 * sig * sig))
    stars[y0:y1, x0:x1] += (ker * b * v)[..., None] * star_cols[ci]
    if b > 0.72:   # a few sparkle spikes on the brightest stars
        L = int(6 + 16 * b)
        for dxs, dys in ((1, 0), (0, 1)):
            for t in range(-L, L + 1):
                px, py = ix + dxs * t, iy + dys * t
                if 0 <= px < W and 0 <= py < H:
                    stars[py, px] += star_cols[ci] * v * 0.35 * b * (1 - abs(t) / L) ** 2
img += stars

# ------------------------------------------------------------------ crust
print("crust")
DEP = -HT
gm = DEP > -2
PS = Perlin(SEED + 71)
sg, dg = S[gm], DEP[gm]
d_eff = dg + 3.5 * PS.noise(sg / 22.0, 1.7) + 2.0 * PS.noise(sg / 7.0, 5.1)
cr_d = [0, 2.5, 7, 12, 17, 25, 38, 95, 175, 270, 390, 540]
cr_c = np.array([(142, 212, 88), (112, 190, 66), (82, 158, 52), (64, 130, 44), (82, 110, 46),
                 (112, 86, 52), (120, 83, 51), (101, 68, 42), (76, 50, 32), (46, 31, 21),
                 (18, 13, 10), (5, 4, 4)], float) / 255.0
crust = np.stack([np.interp(d_eff, cr_d, cr_c[:, k]) for k in range(3)], -1)
strata = 1.0 + 0.035 * np.sin(2 * np.pi * (dg + 22 * PS.fbm(sg / 220.0, dg / 80.0, 3)) / 31.0) * (0.6 + 0.4 * PS.noise(sg / 90.0, dg / 40.0 + 3))
grain = 1.0 + 0.07 * PS.fbm(sg / 5.0, dg / 5.0, 2)
stone_n = PS.noise(sg / 8.0 + 40, dg / 8.0)
stones = smoothstep(0.40, 0.52, stone_n) * smoothstep(20, 30, dg) * smoothstep(320, 180, dg)
crust = crust * (strata * grain)[..., None]
crust = mix(crust, np.array([0.55, 0.47, 0.38]) * (1.0 - dg / 420.0)[..., None], 0.45 * stones[..., None])
grass_tex = 1.0 + 0.10 * PS.noise(sg / 2.5, dg / 2.5) * smoothstep(16, 6, dg)
crust *= grass_tex[..., None]
ground = img.copy()
ground[gm] = crust.astype(np.float32)
img = img * (1 - GA) + ground * GA
del ground, crust

# ------------------------------------------------------------------ sprites: trees + grass
print("trees")
layer = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
dr = ImageDraw.Draw(layer)
P_for = Perlin(SEED + 23)
g_t = np.random.default_rng(SEED + 24)


def forest_density(s):
    return float(smoothstep(-0.32, 0.02, P_for.fbm(s / 240.0, 4.2, 3)))


def conifer_prob(s):
    return 0.12 + 0.72 * float(smoothstep(-6, 26, terrain(s)))


TRUNK = (92, 62, 40)


def draw_tree(s, conifer, scale, back, g):
    T = frame_at(s, sink=1.5)
    k = (0.68, 0.76, 0.84) if back else (1.0, 1.0, 1.0)
    hue = (g.uniform(0.92, 1.08), g.uniform(0.94, 1.06), g.uniform(0.9, 1.1))
    kk = tuple(k[i] * hue[i] for i in range(3))
    if conifer:
        Ht = 27 * scale
        rect(dr, T, -1.0, 0, 1.0, Ht * 0.3, col(TRUNK, k))
        for i in range(3):
            b0 = Ht * (0.15 + 0.23 * i)
            top = b0 + Ht * (0.48 - 0.05 * i)
            hw = Ht * (0.25 - 0.05 * i)
            poly(dr, T, [(-hw, b0), (hw, b0), (0, top)], col((32, 96, 56), kk))
            poly(dr, T, [(-hw, b0), (-hw * 0.1, b0), (0, top)], col((50, 126, 70), kk))
    else:
        Ht = 22 * scale
        rect(dr, T, -1.1, 0, 1.1, Ht * 0.52, col(TRUNK, k))
        cb, rc = Ht * 0.64, Ht * 0.31
        puffs = [(0, 0, 1.0), (-0.6, -0.28, 0.72), (0.6, -0.22, 0.74), (-0.28, 0.48, 0.70), (0.32, 0.42, 0.66)]
        puffs = [(a + g.uniform(-0.12, 0.12), b + g.uniform(-0.12, 0.12), r * g.uniform(0.9, 1.1))
                 for a, b, r in puffs]
        for a, b, r in puffs:
            disc(dr, T, a * rc, cb + b * rc, r * rc * 1.06, col((44, 102, 42), kk))
        for a, b, r in puffs:
            disc(dr, T, a * rc - 0.12 * rc, cb + b * rc + 0.12 * rc, r * rc * 0.86, col((74, 150, 56), kk))
        for a, b, r in puffs[::2]:
            disc(dr, T, a * rc - 0.32 * rc, cb + b * rc + 0.30 * rc, r * rc * 0.42, col((122, 188, 78), kk))


def draw_bush(s, g):
    T = frame_at(s, sink=1.0)
    w = g.uniform(3.0, 5.5)
    for a, b, r in ((-0.6, 0.6, 0.7), (0.5, 0.5, 0.75), (0, 1.0, 0.9)):
        disc(dr, T, a * w, b * w, r * w, col((52, 112, 44)))
    disc(dr, T, -0.3 * w, 1.25 * w, 0.45 * w, col((96, 166, 64)))


for back in (True, False):
    s = -1560.0
    while s < 1560.0:
        d = forest_density(s)
        if back:
            if d < 0.35:
                s += 10
                continue
            step = mix(16.0, 7.0, d)
        else:
            step = mix(38.0, 8.0, d)
        s += step * g_t.uniform(0.55, 1.45)
        if TREE_GAP[0] < s < TREE_GAP[1]:
            continue
        if not back and d < 0.3 and g_t.random() < 0.35:
            draw_bush(s + g_t.uniform(-15, 15), g_t)
        conifer = g_t.random() < conifer_prob(s)
        scale = g_t.uniform(0.72, 1.25) * (1.15 if back else 1.0)
        draw_tree(s, conifer, scale, back, g_t)

print("grass")
NO_GRASS = [(-452.0, 24.0)]
greens = [(96, 172, 60), (120, 190, 70), (78, 150, 50), (140, 204, 86), (66, 136, 46)]
s = -1560.0
while s < 1560.0:
    s += g_t.uniform(0.5, 1.2)
    if any(a < s < b for a, b in NO_GRASS):
        continue
    T = frame_at(s, sink=0.7)
    L = g_t.uniform(1.6, 4.4)
    lean = g_t.uniform(-0.5, 0.5)
    c = greens[g_t.integers(len(greens))]
    seg(dr, T, [(0, 0), (lean * L, L)], col(c, g_t.uniform(0.9, 1.1)), 0.6)
    if g_t.random() < 0.035:
        fc = [(255, 255, 240), (255, 222, 90), (255, 160, 190), (190, 170, 255)][g_t.integers(4)]
        disc(dr, T, lean * L, L, 0.75, fc + (255,))

# ------------------------------------------------------------------ launch complex (hand-made)
print("buildings")
CONC = (178, 179, 175)
arc_band(dr, -452, -212, -4.5, 1.0, col(CONC))                 # VAB apron
arc_band(dr, -215, -100, -3.0, 0.6, col((150, 150, 146)))       # crawlerway
for sd in np.arange(-206, -106, 9):                              # lane dashes
    arc_band(dr, sd, sd + 4, 0.1, 0.6, col((222, 214, 160)))

# VAB
T = frame_at(S_VAB)
BODY, BODY_S1, BODY_S2 = (216, 220, 225), (198, 202, 208), (184, 188, 196)
ROOF = (148, 154, 163)
rect(dr, T, -118, 0, -64, 46, col((202, 206, 212)))              # annex
rect(dr, T, -119, 46, -63, 49.5, col(ROOF))
for bb in (10, 22, 34):
    for aa in range(-113, -70, 7):
        rect(dr, T, aa, bb, aa + 3.6, bb + 5, col((74, 94, 120)))
rect(dr, T, -104, 0, -95, 10, col((86, 98, 114)))
rect(dr, T, -65, 0, 65, 135, col(BODY))                           # main block
rect(dr, T, 28, 0, 65, 135, col(BODY_S1))
rect(dr, T, 50, 0, 65, 135, col(BODY_S2))
for aa in (-47, -27, 27, 47):
    rect(dr, T, aa - 0.6, 0, aa + 0.6, 135, col((188, 193, 200)))
for bb in range(14, 96, 13):
    for aa in (32, 38, 54, 59):
        rect(dr, T, aa, bb, aa + 2.6, bb + 5, col((70, 92, 118)))
rect(dr, T, -67, 135, 67, 139.5, col(ROOF))
rect(dr, T, -40, 139.5, -26, 146, col((170, 175, 182)))
rect(dr, T, 18, 139.5, 26, 143, col((170, 175, 182)))
seg(dr, T, [(40, 139.5), (40, 154)], col((120, 124, 130)), 0.7)
rect(dr, T, -24.5, 0, 24.5, 121, col((128, 132, 140)))           # door frame
rect(dr, T, -22, 0, 22, 118, col((94, 114, 140)))                # door
for bb in np.arange(6, 118, 7):
    rect(dr, T, -22, bb, 22, bb + 0.8, col((78, 96, 120)))
rect(dr, T, -0.4, 0, 0.4, 118, col((78, 96, 120)))
rect(dr, T, -59, 101, -31, 127, col((34, 70, 132)))              # emblem panel
disc(dr, T, -45, 114, 6.2, col((112, 192, 92)))
ell = [(-45 + 11 * math.cos(t), 114 + 4 * math.sin(t)) for t in np.linspace(0.1, 2 * np.pi - 0.1, 40)]
ell = [(a + (b - 114) * 0.5, b + (a + 45) * 0.25) for a, b in ell]
seg(dr, T, ell, col((240, 244, 255)), 0.7)
disc(dr, T, ell[8][0], ell[8][1], 1.1, col((255, 140, 60)))

# launch pad
T = frame_at(S_PAD)
rect(dr, T, -64, -6, 64, 3, col(CONC))
rect(dr, T, -64, 2, 64, 3.2, col((206, 206, 202)))
rect(dr, T, -17, 3, 17, 10, col((128, 130, 134)))
rect(dr, T, -8, 3, 8, 10, col((38, 38, 42)))
B0 = 10.0                                                         # rocket base
TW = (182, 66, 46)
ta0, ta1, ttop = -33.0, -23.0, 128.0
for a in (ta0, ta1):
    rect(dr, T, a - 0.7, 3, a + 0.7, ttop, col(TW))
for bb in np.arange(3, ttop - 7, 8):
    seg(dr, T, [(ta0, bb), (ta1, bb + 8)], col(TW, 0.9), 0.45)
    seg(dr, T, [(ta1, bb), (ta0, bb + 8)], col(TW, 0.9), 0.45)
    seg(dr, T, [(ta0, bb), (ta1, bb)], col(TW), 0.5)
rect(dr, T, ta0 - 1.5, ttop, ta1 + 1.5, ttop + 3, col(TW, 0.85))
seg(dr, T, [(ta0 + 5, ttop + 3), (ta0 + 5, ttop + 16)], col((90, 90, 95)), 0.5)
disc(dr, T, ta0 + 5, ttop + 16, 1.0, col((255, 70, 60)))
rect(dr, T, ta1, B0 + 62, -8.2, B0 + 64.5, col(TW, 0.9))         # swing arms
rect(dr, T, ta1, B0 + 86, -4.0, B0 + 88.3, col(TW, 0.9))
for a, h in ((-52, 34), (60, 30)):                                # floodlights
    seg(dr, T, [(a, 3), (a, h)], col((110, 112, 118)), 0.8)
    rect(dr, T, a - 3, h, a + 3, h + 3, col((90, 92, 98)))
    rect(dr, T, a - 2.4, h + 0.4, a + 2.4, h + 1.4, col((255, 248, 210)))
for a in (34, 47):                                                # propellant spheres
    seg(dr, T, [(a - 4, 3), (a - 3, 9)], col((120, 120, 126)), 0.6)
    seg(dr, T, [(a + 4, 3), (a + 3, 9)], col((120, 120, 126)), 0.6)
    disc(dr, T, a, 13, 6.2, col((226, 228, 230)))
    disc(dr, T, a + 1.8, 11.5, 4.0, col((200, 203, 208)))
    disc(dr, T, a - 2.2, 15.2, 1.8, col((248, 248, 248)))


def cyl(T, a0, a1, b0, b1, base):
    w = a1 - a0
    rect(dr, T, a0, b0, a1, b1, col(base))
    rect(dr, T, a0 + 0.62 * w, b0, a1, b1, col(base, 0.9))
    rect(dr, T, a0 + 0.84 * w, b0, a1, b1, col(base, 0.8))
    rect(dr, T, a0 + 0.14 * w, b0, a0 + 0.26 * w, b1, col(base, 1.06))


# rocket
WHITE, DARK, ORANGE, FIN = (236, 236, 233), (44, 46, 52), (232, 120, 40), (214, 78, 42)
W1, W2 = 8.5, 7.0
poly(dr, T, [(-4.6, B0 + 7), (4.6, B0 + 7), (6.6, B0), (-6.6, B0)], col((70, 72, 78)))
poly(dr, T, [(1.5, B0 + 7), (4.6, B0 + 7), (6.6, B0), (3.0, B0)], col((52, 54, 60)))
cyl(T, -W1, W1, B0 + 7, B0 + 54, WHITE)
cyl(T, -W1, 0, B0 + 38, B0 + 47, DARK)
cyl(T, 0, W1, B0 + 29, B0 + 38, DARK)
cyl(T, -W1, W1, B0 + 13, B0 + 16, ORANGE)
poly(dr, T, [(-W1, B0 + 23), (-W1 - 8.5, B0 + 5), (-W1 - 8.5, B0 - 1), (-W1, B0 + 7)], col(FIN))
poly(dr, T, [(W1, B0 + 23), (W1 + 8.5, B0 + 5), (W1 + 8.5, B0 - 1), (W1, B0 + 7)], col(FIN, 0.8))
poly(dr, T, [(-1.2, B0 + 20), (1.2, B0 + 20), (1.2, B0 + 1), (-1.2, B0 + 1)], col(FIN, 0.9))
cyl(T, -W1 - 0.5, W1 + 0.5, B0 + 54, B0 + 57, DARK)
cyl(T, -W2, W2, B0 + 57, B0 + 76, WHITE)
cyl(T, -W2, W2, B0 + 66, B0 + 68, DARK)
poly(dr, T, [(-W2, B0 + 76), (W2, B0 + 76), (3.0, B0 + 90), (-3.0, B0 + 90)], col((92, 96, 108)))
poly(dr, T, [(2.0, B0 + 76), (W2, B0 + 76), (3.0, B0 + 90), (1.0, B0 + 90)], col((72, 76, 88)))
disc(dr, T, -1.6, B0 + 81.5, 1.7, col((160, 218, 245)))
rect(dr, T, -1.7, B0 + 90, 1.7, B0 + 92.5, col(DARK))
seg(dr, T, [(0, B0 + 92.5), (0, B0 + 101)], col((205, 64, 44)), 1.0)
poly(dr, T, [(-1.3, B0 + 99), (1.3, B0 + 99), (0, B0 + 104)], col((205, 64, 44)))

img = composite_layer(img, layer)
del layer, dr

# ------------------------------------------------------------------ weather
CLOUDS = [   # arc position, base altitude, width, height, kind
    (-1190, 150, 190, 62, "fair"),
    (-880, 100, 260, 88, "rain"),
    (-590, 220, 130, 44, "fair"),
    (250, 180, 160, 52, "fair"),
    (520, 130, 210, 74, "fair"),
    (905, 68, 380, 235, "storm"),
    (1265, 96, 230, 90, "rain"),
]
PAL = {
    "fair": dict(lit=(1.0, 1.0, 1.0), shade=(0.70, 0.77, 0.87), base=0.80),
    "rain": dict(lit=(0.70, 0.72, 0.78), shade=(0.36, 0.40, 0.48), base=0.68),
    "storm": dict(lit=(0.72, 0.74, 0.80), shade=(0.26, 0.28, 0.35), base=0.62),
}
PC = Perlin(SEED + 41)
g_c = np.random.default_rng(SEED + 42)


def make_puffs(g, w, ht, hb, kind):
    out = []     # a, b, rx, ry, brightness
    if kind == "storm":
        # anvil: flat, lumpy, sheared downwind (drawn first = behind)
        for i in range(10):
            a = mix(-w * 0.22, w * 0.50, (i + 0.5) / 10) + g.uniform(-5, 5)
            taper = max(0.35, 1.0 - 0.6 * abs((a - w * 0.08) / (w * 0.42)))
            ry = ht * g.uniform(0.11, 0.14) * taper
            out.append((a, hb + ht * 0.85 + g.uniform(-3, 5), w * g.uniform(0.09, 0.12), ry, 1.22, 0))
        # tower: stacked column of billows rising into the anvil
        for i in range(16):
            f = i / 15.0
            b = hb + ht * mix(0.20, 0.80, f)
            half = w * mix(0.17, 0.09, f)
            a = g.uniform(-half, half) + w * 0.06 * f
            r = ht * g.uniform(0.13, 0.18) * mix(1.0, 0.85, f)
            out.append((a, b, r, r, mix(0.95, 1.12, f), 1))
        # wide dark base skirt
        for i in range(8):
            a = mix(-w * 0.36, w * 0.38, (i + 0.5) / 8) + g.uniform(-6, 6)
            r = g.uniform(0.10, 0.14) * ht * (1.0 - 0.35 * abs(a) / (w * 0.4))
            out.append((a, hb + r * 0.8, r * 1.1, r, 0.92, 2))
        return out
    else:
        flat = 0.75 if kind == "rain" else 1.0
        n = max(4, int(w / (ht * 0.45)))
        for i in range(n):
            a = -w / 2 + w * (i + 0.5) / n + g.uniform(-0.3, 0.3) * w / n
            prof = max(0.0, 1 - (2 * a / w) ** 2) ** 0.5
            r = ht * g.uniform(0.32, 0.45) * (0.55 + 0.45 * prof)
            out.append((a, hb + r * 0.55 + ht * 0.35 * prof * g.uniform(0.5, 1.0) * flat, r * (1.15 if kind == "rain" else 1.0), r, 1.0))
        for _ in range(n // 2 + 1):
            a = g.uniform(-w * 0.28, w * 0.28)
            r = ht * g.uniform(0.22, 0.33)
            out.append((a, hb + ht * 0.55 * flat + g.uniform(0, ht * 0.2), r, r, 1.0))
    out.sort(key=lambda p: -p[2] * p[3])
    return out


def region(s_c, a0, a1, b0, b1):
    pts = [polar(s_c + a, b) for a in np.linspace(a0, a1, 7) for b in (b0, b1)]
    x0 = max(0, int(min(p[0] for p in pts)) - 3)
    x1 = min(W, int(max(p[0] for p in pts)) + 4)
    y0 = max(0, int(min(p[1] for p in pts)) - 3)
    y1 = min(H, int(max(p[1] for p in pts)) + 4)
    if x0 >= x1 or y0 >= y1:
        return None
    return slice(y0, y1), slice(x0, x1)


SLANT = -0.22
BOLT = None


def storm_shadow(img, cl):
    s_c, hb, w, ht, kind = cl
    if kind == "fair":
        return
    reg = region(s_c, -w * 1.1, w * 1.1, -80, hb + ht)
    if reg is None:
        return
    A = S[reg] - s_c
    B = ALT[reg]
    prof = smoothstep(w * 0.85, w * 0.25, np.abs(A + 0.5 * SLANT * hb))
    vert = smoothstep(hb + ht * 0.8, hb * 0.6, B) * smoothstep(-14, -3, HT[reg])
    k = (0.42 if kind == "storm" else 0.2) * prof * vert
    slate = np.array([0.30, 0.34, 0.42], np.float32)
    sub = img[reg]
    img[reg] = mix(sub, sub * 0.55 + slate * 0.22, k[..., None])


def rain_veil(img, cl):
    s_c, hb, w, ht, kind = cl
    if kind == "fair":
        return
    halfw = w * 0.36
    reg = region(s_c, -halfw + SLANT * hb * 1.2 - 10, halfw + 10, -80, hb + 4)
    if reg is None:
        return
    A = S[reg] - s_c
    B = ALT[reg]
    Ash = A - SLANT * (hb - B)
    n = PC.fbm(Ash / 18.0, B / 90.0 + 7, 3)
    prof = smoothstep(halfw, halfw * 0.4, np.abs(Ash) + 14 * n)
    streak = 0.55 + 0.45 * smoothstep(-0.3, 0.4, PC.noise(Ash / 2.6 + 50, B / 55.0))
    vert = smoothstep(hb + 3, hb - 16, B)
    air = 1.0 - GA[reg][..., 0]
    amax, c = ((0.70, (0.40, 0.44, 0.53)) if kind == "storm" else (0.50, (0.55, 0.60, 0.69)))
    a = (amax * prof * streak * vert * air)[..., None]
    img[reg] = mix(img[reg], np.array(c, np.float32), a)


def rain_streaks(dr, cl, g):
    s_c, hb, w, ht, kind = cl
    if kind == "fair":
        return
    halfw = w * 0.36
    count = int(halfw * 2 * hb / (12 if kind == "storm" else 22))
    for _ in range(count):
        a = g.uniform(-halfw * 0.85, halfw * 0.85)
        b = g.uniform(-40, hb - 2)
        aw = a + SLANT * (hb - b)
        L = g.uniform(5, 13)
        gnd = float(terrain(s_c + aw + SLANT * L))
        if b - L < gnd + 1 or b < gnd + 3:
            continue
        p0_ = polar(s_c + aw, b, SS)
        p1_ = polar(s_c + aw + SLANT * L, b - L, SS)
        dr.line([p0_, p1_], fill=(214, 226, 244, int(g.uniform(70, 150))), width=2)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return mix(b, a, h) - k * h * (1.0 - h)


def cloud_field(A, B, puffs, k, seed_off, namp):
    d = None
    for pa, pb, rx, ry, *_ in puffs:
        da, db = (A - pa) / rx, (B - pb) / ry
        sd = (np.sqrt(da * da + db * db) - 1.0) * min(rx, ry)
        d = sd if d is None else smin(d, sd, k)
    return d + namp * PC.fbm(A / 11.0 + seed_off, B / 11.0, 4)


def render_cloud(img, cl, g):
    s_c, hb, w, ht, kind = cl
    puffs = make_puffs(g, w, ht, hb, kind)
    amin = min(p[0] - p[2] for p in puffs) - 12
    amax = max(p[0] + p[2] for p in puffs) + 12
    bmax = max(p[1] + p[3] for p in puffs) + 12
    reg = region(s_c, amin, amax, hb - 8, bmax)
    if reg is None:
        return
    A = S[reg] - s_c
    B = ALT[reg]
    pal = PAL[kind]
    k = {"fair": 5.0, "rain": 7.0, "storm": 12.0}[kind]
    namp = {"fair": 3.0, "rain": 4.0, "storm": 4.5}[kind]
    so = s_c * 0.011
    F = cloud_field(A, B, puffs, k, so, namp)
    alpha = smoothstep(1.4, -1.4, F)
    # self-shadowing: march toward the sun and count cloud in the way
    step = max(4.0, ht * 0.055)
    occ = np.zeros_like(F)
    for i in range(1, 7):
        Fi = cloud_field(A + L2[0] * step * i, B + L2[1] * step * i, puffs, k, so, namp)
        occ += smoothstep(2.0, -8.0, Fi) * (1.0 - 0.08 * i)
    light = np.exp(-occ * 0.42)
    # billow detail inside: per-puff bumps lit from the sun side
    bump = np.zeros_like(F)
    for pa, pb, rx, ry, *_ in puffs:
        da, db = (A - pa) / rx, (B - pb) / ry
        e = np.sqrt(da * da + db * db)
        inside = smoothstep(1.05, 0.7, e)
        bump = np.maximum(bump, inside * np.clip(da * L2[0] + db * L2[1], 0, 1) * smoothstep(0.35, 0.9, e))
    vert = smoothstep(hb, hb + ht * 0.85, B)
    t = np.clip(0.16 + 0.70 * light + 0.24 * bump + 0.12 * vert, 0, 1)
    if kind == "storm":
        t = np.clip(t + 0.22 * smoothstep(hb + ht * 0.78, hb + ht * 0.9, B), 0, 1)   # sunlit anvil
    lit, shade = np.array(pal["lit"]), np.array(pal["shade"])
    c = mix(shade, lit, t[..., None]) * mix(pal["base"], 1.0, smoothstep(hb, hb + ht * 0.35, B))[..., None]
    rim = 0.10 * smoothstep(-5.0, 0.0, F) * smoothstep(0.6, 1.0, light)
    c = c + rim[..., None]
    if kind == "storm" and BOLT is not None:
        fa, fb = BOLT
        c = c + np.exp(-((A - fa) ** 2 + (B - fb) ** 2) / (2 * 38.0 ** 2))[..., None] * np.array([0.26, 0.26, 0.34])
    nb = PC.noise(A / 9.0, 3.3) * (2.5 if kind != "fair" else 0.8)
    alpha *= smoothstep(hb - 1.0 + nb, hb + 2.5 + nb, B)
    a = alpha[..., None]
    img[reg] = img[reg] * (1 - a) + c * a


def bolt_path(g, a0, b0, a1, b1, rough, depth):
    pts = [(a0, b0), (a1, b1)]
    disp = rough
    for _ in range(depth):
        new = [pts[0]]
        for (pa, pb), (qa, qb) in zip(pts, pts[1:]):
            new += [((pa + qa) / 2 + g.normal(0, disp), (pb + qb) / 2), (qa, qb)]
        pts = new
        disp *= 0.55
    return pts


print("weather")
storm = [c for c in CLOUDS if c[4] == "storm"][0]
g_b = np.random.default_rng(SEED + 81)
bs, bhb = storm[0], storm[1]
ba0, ba1 = 25.0, 58.0
BOLT = (ba0, bhb + 20)

for cl in CLOUDS:
    storm_shadow(img, cl)
for cl in CLOUDS:
    rain_veil(img, cl)
rl = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
rdr = ImageDraw.Draw(rl)
for cl in CLOUDS:
    rain_streaks(rdr, cl, g_c)
img = composite_layer(img, rl)
del rl, rdr

for cl in CLOUDS:
    render_cloud(img, cl, g_c)

# lightning
print("lightning")
gnd_b = float(terrain(bs + ba1))
main = bolt_path(g_b, ba0, bhb + 4, ba1, gnd_b, 16, 6)
branches = []
for idx in g_b.choice(range(8, len(main) - 20), 3, replace=False):
    a, b = main[idx]
    branches.append(bolt_path(g_b, a, b, a + g_b.choice([-1, 1]) * g_b.uniform(15, 30),
                              b - g_b.uniform(18, 34), 5, 4))
glow = Image.new("L", (W, H), 0)
gdr = ImageDraw.Draw(glow)
to_px = lambda pts, sc: [polar(bs + a, b, sc) for a, b in pts]
gdr.line(to_px(main, 1), fill=255, width=3)
for br in branches:
    gdr.line(to_px(br, 1), fill=150, width=2)
g1 = np.asarray(glow.filter(ImageFilter.GaussianBlur(5)), np.float32) / 255.0
g2 = np.asarray(glow.filter(ImageFilter.GaussianBlur(20)), np.float32) / 255.0
img += g1[..., None] * np.array([0.9, 0.85, 1.4], np.float32) * 0.9
img += g2[..., None] * np.array([0.7, 0.72, 1.0], np.float32) * 0.9
gx_, gy_ = polar(bs + ba1, gnd_b)
gd = np.hypot(xs - gx_, ys - gy_)
img += (np.exp(-(gd / 14.0) ** 2) * 0.5)[..., None] * np.array([0.9, 0.9, 1.0], np.float32)
bl = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
bdr = ImageDraw.Draw(bl)
bdr.line(to_px(main, SS), fill=(255, 255, 255, 255), width=4, joint="curve")
for br in branches:
    bdr.line(to_px(br, SS), fill=(230, 232, 255, 230), width=3, joint="curve")
img = composite_layer(img, bl)
del bl, bdr

# ------------------------------------------------------------------ post
print("post")
lum = img.max(axis=2)
brt = np.clip(img * smoothstep(0.78, 1.05, lum)[..., None], 0, 1)
b8 = Image.fromarray((brt * 255).astype(np.uint8))
img += 0.10 * np.asarray(b8.filter(ImageFilter.GaussianBlur(4)), np.float32) / 255.0
img += 0.08 * np.asarray(b8.filter(ImageFilter.GaussianBlur(24)), np.float32) / 255.0
xn, yn = (xs / W) * 2 - 1, (ys / H) * 2 - 1
vig = 1.0 - 0.22 * ((xn ** 2 + yn ** 2) / 2.0) ** 1.3
img *= vig[..., None].astype(np.float32)
img += np.random.default_rng(SEED + 99).normal(0, 0.005, (H, W, 1)).astype(np.float32)
out = (np.clip(img, 0, 1) ** (1 / 1.0) * 255 + 0.5).astype(np.uint8)
Image.fromarray(out).save(OUT, optimize=True)
print("saved", OUT)
