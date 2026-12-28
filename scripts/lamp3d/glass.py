"""Glass shades: the right round shape, with the photo's own mosaic wrapped the whole way round, or a
pressed pattern worked out exactly where the glass is clear or plain."""
import cv2
import numpy as np

from castings import blur, carving, normal_map, read, step
from mesh import join, lathe, tube

# Radius from top to bottom as a share of the shade's height, measured from the photos.
TULIP = [.332, .335, .322, .306, .295, .289, .288, .294, .306, .322, .340, .358, .375, .388, .396, .396, .385, .358, .315, .255, .185]
EGG = [.362, .377, .391, .405, .420, .433, .445, .455, .462, .466, .466, .462, .454, .441, .424, .402, .374, .337, .292, .242, .190]
SHAPES = {
    "opal-tulip": [.300, .322, .343, .362, .380, .396, .410, .420, .427, .431, .433, .432, .429, .421, .409, .391, .367, .336, .296, .246, .190],
    "amber-chevron": [.350, .392, .422, .442, .455, .463, .466, .466, .463, .457, .449, .439, .426, .411, .394, .374, .351, .325, .295, .262, .222],
    "amber-leaf": [.300, .345, .383, .415, .443, .467, .488, .506, .521, .534, .544, .550, .552, .549, .541, .526, .505, .476, .435, .365, .235],
    "champagne-ruffle": [.400, .352, .303, .268, .246, .232, .225, .222, .223, .228, .237, .250, .265, .281, .296, .308, .314, .310, .290, .250, .190],
    "quilted-frost": [.485, .498, .508, .515, .520, .523, .523, .521, .516, .509, .500, .488, .474, .457, .438, .416, .391, .362, .329, .285, .215],
    "etched-leaf": [.300, .306, .313, .321, .330, .340, .350, .360, .370, .379, .386, .391, .394, .394, .390, .382, .367, .343, .308, .260, .205],
    "opal-bell": [.432, .420, .407, .393, .377, .360, .343, .327, .313, .302, .292, .284, .278, .274, .272, .271, .272, .275, .278, .275, .225],
    "opal-cone": [.232, .276, .293, .309, .324, .339, .354, .369, .384, .399, .414, .429, .444, .459, .474, .489, .503, .517, .528, .528, .440],
    "smoke-diamond-cut": [.452, .447, .425, .403, .385, .370, .359, .352, .348, .345, .343, .342, .341, .340, .338, .334, .327, .315, .295, .258, .195],
    "rose-lantern": [.330, .420, .487, .537, .576, .606, .628, .643, .651, .654, .653, .647, .636, .619, .595, .563, .522, .470, .405, .325, .240],
}
SHAPES["clear-diamond-cut"] = SHAPES["smoke-diamond-cut"]
# The brass cup is the same size whatever it holds. This is its radius as a share of each shade's height.
CUP = {"amber-chevron": .220, "amber-leaf": .222, "champagne-ruffle": .190, "opal-cone": .205, "quilted-frost": .206, "opal-bell": .215,
       "smoke-diamond-cut": .190, "clear-diamond-cut": .190, "etched-leaf": .204, "rose-lantern": .240}
# How each glass behaves. "see": how much of what's behind shows through.
PRESSED = {
    "amber-chevron": {"kind": "pressed", "see": .22, "tint": (.92, .705, .39)},
    "amber-leaf": {"kind": "pressed", "see": .26, "tint": (.93, .77, .53)},
    "champagne-ruffle": {"kind": "clear", "see": .70, "tint": (.97, .85, .70)},
    "smoke-diamond-cut": {"kind": "clear", "see": .60, "tint": (.66, .67, .69)},
    "clear-diamond-cut": {"kind": "clear", "see": .62, "tint": (.90, .91, .92)},
    "quilted-frost": {"kind": "opal", "see": 0, "tint": (.96, .94, .90)},
    "opal-bell": {"kind": "opal", "see": 0, "tint": (.97, .94, .89)},
    "opal-cone": {"kind": "opal", "see": 0, "tint": (.97, .94, .89)},
    "opal-tulip": {"kind": "opal", "see": 0, "tint": (.97, .94, .89)},
}
CLOSED = {"opal-cone"}


def shape_of(glass):
    return SHAPES.get(glass) or (EGG if glass in ("confetti-mosaic", "lagoon-mosaic") else TULIP)


def height(glass, cup):
    """How tall the shade is, given its brass cup's radius."""
    return cup / CUP.get(glass, .188)


def widest(glass, cup):
    return max(shape_of(glass)) * height(glass, cup)


def wave(glass):
    if glass == "champagne-ruffle":
        def ruffle(a, v, r):
            lip = step(.16, 0, v)
            return 1 + .016 * np.cos(18 * a) * step(1, .85, v) + lip * .075 * np.cos(8 * a), lip * .030 * np.cos(8 * a + 2.2)
        return ruffle
    if glass == "amber-leaf":
        return lambda a, v, r: (1 + .016 * np.abs(np.cos(4 * a)) * np.sin(np.pi * np.clip(v, 0, 1)), 0 * a)
    if glass == "amber-chevron":  # the ribs show in the outline
        def ribs(a, v, r):
            tri = np.abs(((a / 2 / np.pi * 16) % 1) * 2 - 1)
            return 1 + .010 * np.cos(2 * np.pi * (v * 15 + tri * 1.4)) * step(0, .06, v) * step(1, .95, v), 0 * a
        return ribs
    if glass.endswith("diamond-cut"):
        return lambda a, v, r: (1 + .008 * np.cos(64 * a) * step(.03, 0, v), 0 * a)


def shells(glass, tall):
    """Outer and inner surfaces, open at the top, standing on y = 0 at the bottom of the glass."""
    t = np.linspace(0, 1, 21)
    fine = {"amber-chevron": 91, "champagne-ruffle": 49}.get(glass, 37)
    around = {"champagne-ruffle": 108, "amber-chevron": 96, "smoke-diamond-cut": 64, "clear-diamond-cut": 64}.get(glass, 56)
    from scipy.interpolate import PchipInterpolator
    f = PchipInterpolator(t, shape_of(glass))
    at = np.linspace(0, 1, fine)
    r = f(at)
    wall = .016
    w = wave(glass)
    outer = np.stack([r, 1 - at], 1)
    if glass in CLOSED:
        cap = [(0, 1.018), (.12, 1.016), (.19, 1.010)]
        outer = np.concatenate([cap, outer])
        foot = [(.36, -.012), (.2, -.014)]
        outer = np.concatenate([outer, foot])
        m = lathe(outer * tall, around, sharp=3)
        m["uv"][:, 1] = np.clip(1 - m["p"][:, 1] / tall, 0, 1)
        return m, None
    n = lathe(outer * tall, around, wave=scaled(w, tall), sharp=3)
    inner_at = np.linspace(0, .985, max(13, fine // 3) if not w else fine // 2 + 1)
    inner = np.stack([f(inner_at) - wall, 1 - inner_at - .002], 1)
    i = lathe(inner * tall, around if w else 40, wave=scaled(w, tall), inside=True, sharp=3)
    lip_r = f(0)
    lip = lathe(np.array([(lip_r - wall, .998), (lip_r - wall * .75, 1.004), (lip_r - wall * .25, 1.004), (lip_r, 1.0)])[:, :] * tall, around, wave=scaled(w, tall, 0), sharp=3)
    lip["n"], lip["i"] = -lip["n"] if lip["n"][:, 1].mean() < 0 else lip["n"], lip["i"]
    q = lip["p"][lip["i"]]
    if np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 1].mean() < 0:
        lip["i"] = lip["i"][:, ::-1]
    lip["uv"][:, 1] = .004
    return join(n, lip), i


def scaled(w, tall, fixed=None):
    if not w:
        return None

    def out(a, v, r):
        f, lift = w(a, np.full_like(v, fixed) if fixed is not None else v, r)
        return f, lift * tall
    return out


# ---- surfaces ----

def unwrap(folder, light, glass, size=(1280, 512)):
    """The mosaic laid flat. The camera sees the front clearly, so a third of the way round is taken from
    there and repeated, joined along the line where the pieces match best."""
    W, H = size
    photo = read(folder, light["cutout"]["photo"])
    S = photo.shape[0] / 100, photo.shape[1] / 100
    boxes = light["cutout"]["shades"]
    x0, y0, x1, y1 = boxes[1 if len(boxes) == 5 else 0]
    prof = np.array(shape_of(glass)) / max(shape_of(glass))
    third = W // 3
    over = third // 5
    v = (np.arange(H) + .5) / H
    a = (np.arange(third + over) + .5 - (third + over) / 2) / third * (2 * np.pi / 3)
    A, V = np.meshgrid(a, v)
    r = np.interp(V, np.linspace(0, 1, 21), prof) * (x1 - x0) / 2 * .985
    X = (x0 + x1) / 2 + r * np.sin(A)
    top = 2.2 if glass.startswith(("etched", "rose")) else 1.6
    # The rim and the foot curve away from the camera's eye line.
    Y = y0 + (y1 - y0) * (top / 100 + V * (.985 - top / 100)) - (1 - np.cos(A)) * .012 * (y1 - y0) * np.sign(V - .5) * np.abs(2 * V - 1)
    flat = cv2.remap(photo, (X * S[1]).astype(np.float32), (Y * S[0]).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).clip(0, 1)
    # Even out the glow of the bulb; the viewer adds its own.
    lum = flat @ np.array([.3, .59, .11], np.float32)
    base = cv2.GaussianBlur(lum, (0, 0), H * .11, borderType=cv2.BORDER_REPLICATE)
    flat = np.clip(flat * np.clip(np.median(base) / base, .55, 1.9)[..., None] ** .85, 0, 1)
    # Overlap the two ends and cut between them where they differ least.
    left, right = flat[:, :over], flat[:, third:third + over]
    cost = ((left - right) ** 2).sum(2)
    cost = cost + cv2.blur(cost, (3, 3))
    total = cost.copy()
    for y in range(1, H):
        up = np.pad(total[y - 1], 1, constant_values=1e9)
        total[y] += np.minimum(np.minimum(up[:-2], up[1:-1]), up[2:])
    cut = np.zeros(H, int)
    cut[-1] = over // 6 + np.argmin(total[-1][over // 6:-over // 6])
    for y in range(H - 2, -1, -1):
        lo = max(cut[y + 1] - 1, 1)
        cut[y] = lo + np.argmin(total[y][lo:min(cut[y + 1] + 2, over - 1)])
    k = np.clip((np.arange(over)[None] - cut[:, None]) / 3 + .5, 0, 1)[..., None]
    tile = flat[:, :third].copy()
    tile[:, :over] = right * (1 - k) + left * k
    out = np.tile(tile, (1, 4, 1))[:, :W]
    return out if out.shape[1] == W else cv2.resize(out, size)


def wrapped(f, a, *args):
    """Runs an image filter so its two sides still meet."""
    n = a.shape[1] // 8
    pad = np.concatenate([a[:, -n:], a, a[:, :n]], 1)
    return f(pad, *args)[:, n:-n]


def pattern(glass, W=1024, H=512):
    """Height of a pressed or cut pattern, 0 to 1, and how much of the surface is patterned."""
    u, v = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
    tri = lambda x: np.abs((x % 1) * 2 - 1)
    if glass == "amber-chevron":
        h = np.cos(2 * np.pi * (v * 15 + tri(u * 16) * 1.4)) * .5 + .5
        return h ** .8 * step(0, .03, v)
    if glass == "amber-leaf":
        lobe = u * 16
        side = np.where(np.floor(lobe) % 2 == 0, lobe % 1, 1 - lobe % 1)
        h = np.cos(2 * np.pi * (v * 21 + side * 2.3)) * .5 + .5
        vein = step(.0, .10, np.minimum(lobe % 1, 1 - lobe % 1))
        return (.25 + .75 * h * vein) * step(0, .06, v) * step(1, .95, v)
    if glass == "champagne-ruffle":
        return np.abs(np.cos(18 * np.pi * u)) ** .55
    if glass == "quilted-frost":
        a, b = u * 26 + v * 9, u * 26 - v * 9
        line = np.minimum(np.minimum(a % 1, 1 - a % 1), np.minimum(b % 1, 1 - b % 1))
        return step(0, .11, line)
    if glass.endswith("diamond-cut"):
        rows = 6
        k = (v - .16) / .74 * rows
        a, b = u * 22 + k / 2, u * 22 - k / 2
        cone = 1 - np.maximum(tri(a), tri(b)) * 1.0
        zone = step(.155, .175, v + .012 * tri(u * 22)) * step(.925, .90, v - .012 * tri(u * 22))
        bead = (np.cos(2 * np.pi * u * 64) * .5 + .5) * step(.032, .022, v)
        return np.clip(cone * 1.1, 0, 1) * zone + bead * .7 + (1 - zone) * (v > .04) * .45
    return np.full((H, W), .5)


def surface(folder, light, glass):
    """Colour, bumps, and how the glass should be drawn."""
    if glass in PRESSED:
        look = dict(PRESSED[glass])
        tint = np.array(look.pop("tint"))
        if glass in ("opal-bell", "opal-cone", "opal-tulip"):
            return np.full((8, 8, 3), tint), None, look
        h = pattern(glass).astype(np.float32)
        slope = {"amber-chevron": 5, "amber-leaf": 4.5, "champagne-ruffle": 3, "quilted-frost": 1.6}.get(glass, 9)
        # Light bends in the grooves, so they look deeper in colour, with a bright line on each crest.
        soft = wrapped(blur, h, 1.0)
        deep = {"quilted-frost": .10, "champagne-ruffle": .28, "amber-chevron": .24, "amber-leaf": .26}.get(glass, .34)
        shade = 1 - deep * (1 - soft)
        colour = (tint ** 2.2) ** (1 / shade[..., None] ** 1.6) * shade[..., None]
        colour = colour + (.10 if look["kind"] != "opal" else 0) * step(.8, 1, soft)[..., None]
        if glass.endswith("diamond-cut"):
            colour = colour * (.72 + .5 * wrapped(facets, h)[..., None])
        return np.clip(colour, 0, 1) ** (1 / 2.2), wrapped(normal_map, wrapped(blur, h, .8), slope), look
    flat = unwrap(folder, light, glass)
    tone = carve(flat)
    kind = "etched" if glass == "etched-leaf" else "mosaic"
    return flat, wrapped(normal_map, wrapped(blur, tone, .9), 1.1 if kind == "etched" else 1.9), {"kind": kind, "see": 0}


def carve(flat):
    n = flat.shape[1] // 8
    pad = np.concatenate([flat[:, -n:], flat, flat[:, :n]], 1)
    return carving(pad, np.ones(pad.shape[:2]), 16)[:, n:-n]


def facets(h):
    """Cut glass sparkles because neighbouring faces catch different light."""
    dy, dx = np.gradient(h)
    return np.clip(.5 + 9 * (dx * .6 - dy * .8), 0, 1)


def bulb(r, clear):
    """A lamp in its holder. Behind clear glass it's a long filament bulb. Returns (glass, glowing parts,
    holder); y = 0 is the bottom of the shade, r the brass cup's radius."""
    long = lambda y: .8 + (y - .8) * 1.5
    body = np.array([(0, long(2.62)), (.24, long(2.58)), (.46, long(2.44)), (.58, long(2.2)), (.61, long(1.95)), (.55, long(1.6)), (.43, long(1.25)), (.34, long(1.0)), (.31, .8)]) if clear \
        else np.array([(0, 2.15), (.25, 2.1), (.46, 1.94), (.57, 1.68), (.57, 1.45), (.49, 1.2), (.37, .98), (.31, .78)])
    y = .34
    envelope = lathe((body + [0, -y]) * r, 28, sharp=3)
    thread = [(.33, .84)] + [(.33 - .03 * (k % 2), .80 - .05 * k) for k in range(8)] + [(.42, .42), (.46, .36), (.46, 0)]
    holder = lathe((np.array(thread) + [0, -y]) * r, 24)
    wires = None
    if clear:
        rods = []
        for k in range(6):
            a = k * np.pi / 3
            b = a + .5
            rods.append(tube(np.array([[.13 * np.cos(a), long(1.05) - y, .13 * np.sin(a)], [.21 * np.cos(b), long(1.6) - y, .21 * np.sin(b)], [.11 * np.cos(a + 1), long(2.15) - y, .11 * np.sin(a + 1)]]) * r, .022 * r, 6))
        wires = join(*rods)
    return envelope, wires, holder
