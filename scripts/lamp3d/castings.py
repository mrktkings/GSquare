"""Turns traced photos of the brass castings into solid shapes: wall plates (flat back, carved front) and
arms (rounded, the same on both sides). castings.json holds the traces, in thousandths of the photo."""
import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import cg

from mesh import join, mesh, smooth_normals, triangulate

DARK, MID, BRIGHT = (np.array(c) for c in ((0.060, 0.036, 0.017), (0.47, 0.315, 0.132), (0.86, 0.64, 0.335)))  # antique brass, linear


def read(folder, file):
    im = cv2.imdecode(np.fromfile(folder / file, np.uint8), cv2.IMREAD_COLOR)
    return im[..., ::-1].astype(np.float32) / 255


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def carving(rgb, mask, size):
    """The pattern without the photo's lighting, from -1 (deep, dark) to 1 (raised, worn bright).
    Antique brass is dark in its recesses, so brightness is a good guide to height."""
    lum = np.sqrt((rgb ** 2.2) @ np.array([0.3, 0.59, 0.11], np.float32))
    m = mask.astype(np.float32) + 1e-4
    out = 0
    for s, w in ((size, 0.72), (size / 3.5, 0.28)):
        mean = blur(lum * m, s) / blur(m, s)
        spread = np.sqrt(np.maximum(blur((lum - mean) ** 2 * m, s) / blur(m, s), 0)) + 0.03
        out = out + w * np.clip((lum - mean) / spread, -2.2, 2.2)
    return np.clip(out / 1.45, -1, 1).astype(np.float32)


def metal(tone):
    """Brass colour (sRGB) and roughness for a tone from -1 to 1."""
    t = tone[..., None]
    lin = np.where(t < 0, MID + (DARK - MID) * step(0, 0.8, -t), MID + (BRIGHT - MID) * np.clip(t, 0, 1))
    return np.clip(lin, 0, 1) ** (1 / 2.2), np.clip(0.42 - 0.10 * tone + 0.26 * step(0.1, 0.9, -tone), 0.3, 0.78)


def normal_map(height, strength):
    dy, dx = np.gradient(height)
    n = np.dstack([-dx * strength, dy * strength, np.ones_like(height)])
    return n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5


def fill(shape, points, at):
    """A traced outline as a mask, with quarter-pixel edges."""
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round((np.asarray(points) * at[2] - at[:2]) * 16).astype(np.int32)], 1, cv2.LINE_8, 4)
    return m


def snap(rgb, trace, near, far):
    """Moves a hand-drawn outline to the edge in the photo, if there is one close by."""
    disc = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1,) * 2)
    m = np.full(trace.shape, cv2.GC_BGD, np.uint8)
    m[cv2.dilate(trace, disc(far)) > 0] = cv2.GC_PR_BGD
    m[trace > 0] = cv2.GC_PR_FGD
    m[cv2.erode(trace, disc(near)) > 0] = cv2.GC_FGD
    cv2.setRNGSeed(1)
    cv2.grabCut((rgb[..., ::-1] * 255).astype(np.uint8), m, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    return ((m == 1) | (m == 3)).astype(np.uint8)


def largest(m):
    _, labels, stats, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8))
    return labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])


def rings(mask, gap, least=0.0006):
    """The mask's outlines as evenly spaced points (x, y)."""
    pad = cv2.copyMakeBorder(mask.astype(np.float32), 2, 2, 2, 2, cv2.BORDER_CONSTANT)
    big = cv2.resize(pad, None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)
    found, _ = cv2.findContours((big > 0.5).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in found:
        if cv2.contourArea(c) < least * big.size:
            continue
        c = (c[:, 0].astype(np.float64) + 0.5) / 2 - 2.5
        k = np.exp(-0.5 * (np.arange(-9, 10) / 3.5) ** 2)
        c = np.stack([np.convolve(np.pad(v, 9, "wrap"), k / k.sum(), "valid") for v in c.T], 1)
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.vstack([c, c[:1]]), axis=0).T))])
        n = max(8, round(run[-1] / gap))
        at = np.linspace(0, run[-1], n, endpoint=False)
        out.append(np.stack([np.interp(at, run, np.append(v, v[0])) for v in c.T], 1))
    return out


def scatter(mask, gap, rim):
    """Points inside the mask: a honeycomb, plus a row just inside the edge where the surface curves most."""
    h, w = mask.shape
    dist = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    y, x = np.mgrid[0:h:gap * 0.87, 0:w:gap]
    x = x + (np.arange(len(x)) % 2)[:, None] * gap / 2
    p = np.stack([x.ravel(), y.ravel()], 1)
    d = lambda q: dist[np.clip(np.round(q[:, 1]).astype(int), 0, h - 1), np.clip(np.round(q[:, 0]).astype(int), 0, w - 1)]
    keep = [p[d(p) > rim * 1.7]]
    lip = cv2.findContours((dist > rim).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]
    keep += [c[:: max(1, round(gap * 0.9)), 0].astype(float) for c in lip if len(c) > 12]
    return np.concatenate(keep)


def sample(a, p):
    return cv2.remap(a.astype(np.float32), p[:, 0].astype(np.float32)[None], p[:, 1].astype(np.float32)[None], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]


def inflate(mask):
    """How far a rounded casting of this outline bulges: a rod comes out exactly round."""
    k = min(1, 420 / max(mask.shape))
    m = cv2.resize(mask.astype(np.float32), None, fx=k, fy=k, interpolation=cv2.INTER_AREA) > 0.5
    m[[0, -1]] = m[:, [0, -1]] = False
    at = -np.ones(m.shape, int)
    at[m] = np.arange(m.sum())
    n = m.sum()
    row, col = [np.arange(n)], [np.arange(n)]
    val = [np.full(n, 4.0)]
    for a, b in ((at[1:], at[:-1]), (at[:, 1:], at[:, :-1])):
        both = (a >= 0) & (b >= 0)
        row += [a[both], b[both]]; col += [b[both], a[both]]; val += [np.full(both.sum(), -1.0)] * 2
    A = coo_matrix((np.concatenate(val), (np.concatenate(row), np.concatenate(col))), (n, n)).tocsr()
    u, _ = cg(A, np.full(n, 2.0), rtol=1e-4, maxiter=3000)
    z = np.zeros(m.shape, np.float32)
    z[m] = np.sqrt(np.maximum(u, 0))
    return cv2.resize(z, mask.shape[::-1], interpolation=cv2.INTER_CUBIC) / k


def arm(folder, c, thick=1.0, limit=None, gap=11):
    """A cast arm: seen from the side in the photo, so its outline is exact, and rounded in depth.
    x runs away from the wall, starting at c['from']; y is up, from c['level']."""
    photo = read(folder, c["photo"])
    S = photo.shape[0] / 1000
    o = np.array(c["outline"])
    x0, y0 = np.maximum(np.floor(o.min(0) * S - 30), 0).astype(int)
    x1, y1 = np.ceil(o.max(0) * S + 30).astype(int)
    rgb = photo[y0:y1, x0:x1]
    at = (x0, y0, S)
    trace = fill(rgb.shape[:2], c["outline"], at)
    for h in c.get("holes", []):
        trace &= 1 - fill(rgb.shape[:2], h, at)
    m = snap(rgb, trace, 5, 8) | cv2.erode(trace, np.ones((7, 7), np.uint8))
    if "grow" in c:  # open wall behind this part: take in any brass the trace cut off
        gx0, gy0, gx1, gy1 = (np.array(c["grow"]) * S - [x0, y0, x0, y0]).round().astype(int)
        high, low = rgb.max(2), rgb.min(2)
        brass = (high < 0.60) | ((high - low) / (high + 1e-3) > 0.42)
        zone = np.zeros_like(m)
        zone[max(gy0, 0):gy1, max(gx0, 0):gx1] = 1
        m |= (brass & (zone > 0) & (cv2.dilate(trace, np.ones((61, 61), np.uint8)) > 0)).astype(np.uint8)
    m = largest(blur(m.astype(np.float32), 3.2) > 0.5)

    z = inflate(m)
    # Wide parts of a casting are flatter than they are tall.
    top = (limit or 34) * S
    z = top * np.tanh(z / top) * thick
    tone = carving(rgb, m, 13 * S)
    deep = blur(tone, 4)
    z = np.maximum(z * (1 + 0.10 * deep * np.clip(z / (8 * S), 0, 1)), 0)

    edge = rings(m, gap)
    core = scatter(m, gap, 2.6)
    # A little inside the true edge, so no backdrop shows through the texture.
    pts, tri = triangulate(edge, core, lambda q: sample(m.astype(np.float32), q) > 0.35)
    rim = sum(len(e) for e in edge)
    h = np.where(np.arange(len(pts)) < rim, 0, sample(z, pts))
    sign = -1 if c.get("faces") == "left" else 1
    px = lambda p: np.stack([sign * (p[:, 0] + x0 - c["from"] * S), c["level"] * S - (p[:, 1] + y0)], 1) / S * [c.get("stretch", 1), 1]
    xy = px(pts)
    uv = pts / [m.shape[1], m.shape[0]]
    n = len(pts)
    P = np.concatenate([np.column_stack([xy, h / S]), np.column_stack([xy, -h / S])[rim:]])
    back = np.where(tri < rim, tri, tri + n - rim)
    # Image rows run down, so a triangle that is anticlockwise in the picture is clockwise in space.
    front, rear = (tri[:, ::-1], back) if sign > 0 else (tri, back[:, ::-1])
    I = np.concatenate([front, rear, seam(front, lambda k: np.where(k < rim, k, k + n - rim))])
    N = smooth_normals(P, I)
    M = mesh(P, N, np.concatenate([uv, uv[rim:]]), I)

    # Colour is carried outwards past the edge, so it never picks up the wall.
    keep = cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8))
    tone = spread(tone, keep)
    return M, tone


def loose(front):
    """The edges, as pairs of points, where a surface stops."""
    edges = np.concatenate([front[:, [0, 1]], front[:, [1, 2]], front[:, [2, 0]]]).astype(np.int64)
    big = edges.max() + 1
    code, back = edges[:, 0] * big + edges[:, 1], edges[:, 1] * big + edges[:, 0]
    return edges[~np.isin(back, code)].T


def seam(front, behind):
    """Joins front and back wherever the triangles stop short of the shared rim."""
    i, j = loose(front)
    t = np.concatenate([np.stack([j, i, behind(i)], 1), np.stack([j, behind(i), behind(j)], 1)])
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]


def spread(a, known):
    _, near = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(known)
    look = np.zeros((near.max() + 1, *a.shape[2:]), np.float32)
    look[near[ys, xs]] = a[ys, xs]
    return look[near]


def plate(folder, c, depth_of, tall=1300):
    """A wall plate, 1 unit tall, back on the wall at z = 0. Every plate is symmetrical, so its clear half
    is used for both sides. Returns the mesh and the carving."""
    half = c["half"]
    W = round(half * tall) + 14
    v, u = np.mgrid[0:tall, 0:W].astype(np.float32)
    v, u = (v + 0.5) / tall, (u + 0.5) / tall
    rgb = mask = None
    for layer in c["layers"]:
        photo = read(folder, layer["photo"])
        S = photo.shape[0] / 1000
        axis = np.array(layer["axis"])  # share of the way down, x, y
        ax, ay = np.interp(v, axis[:, 0], axis[:, 1]), np.interp(v, axis[:, 0], axis[:, 2])
        unit = (axis[-1, 2] - axis[0, 2]) / (axis[-1, 0] - axis[0, 0])
        side = -1 if layer.get("side", "left") == "left" else 1
        x = ax + side * u * unit * layer.get("squash", 1)
        if "sink" in layer:  # the middle stands nearer the camera, so the photo shows it shifted
            x += layer["sink"][0] * step(layer["sink"][2], layer["sink"][1], np.hypot(u, v - 0.5))
        look = lambda a, f=cv2.INTER_CUBIC: cv2.remap(a, (x * S).astype(np.float32), (ay * S).astype(np.float32), f, borderMode=cv2.BORDER_REPLICATE)
        got = look(photo).clip(0, 1)
        if "outline" in layer:
            trace = fill(photo.shape[:2], layer["outline"], (0, 0, S))
            box = np.array(layer["outline"]) * S
            a, b = np.maximum(box.min(0) - 40, 0).astype(int), (box.max(0) + 40).astype(int)
            cut = np.zeros(trace.shape, np.float32)
            piece = np.s_[a[1]:b[1], a[0]:b[0]]
            cut[piece] = snap(photo[piece], trace[piece], 6, 9)
            m = look(cut, cv2.INTER_LINEAR)
            m[:, :6] = np.maximum(m[:, :6], m[:, 6:7])
        elif layer.get("mask") == "white":
            m = (got.min(2) < 0.80).astype(np.float32)
        else:
            m = ((u / half) ** 2 + ((v - 0.5) / 0.5) ** 2 < 0.985).astype(np.float32)
        if "spin" in layer:  # an arm hides a strip: borrow the same place from a quarter turn round
            lo, hi = layer["spin"]
            y2, x2 = (0.5 - u) * tall, np.abs(v - 0.5) * tall
            other = cv2.remap(got, x2.astype(np.float32), y2.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            k = (step(lo - 0.012, lo + 0.004, u) * step(hi + 0.012, hi - 0.004, u))[..., None]
            got = got * (1 - k) + other * k
        if rgb is None:
            rgb, mask = got, m
        else:
            k = step(layer["starts"] - 0.012, layer["starts"] + 0.012, v)
            # Match the two photos' brightness before joining them.
            zone = (np.abs(v - layer["starts"]) < 0.03) & (mask > 0.5) & (m > 0.5)
            got = got * (rgb[zone].mean(0) / got[zone].mean(0))
            rgb, mask = rgb * (1 - k[..., None]) + got * k[..., None], mask * (1 - k) + m * k
    for x0, y0, x1, y1 in c.get("clear", []):  # the bracket's base, which gets its own solid shape
        hole = ((u >= x0) & (u <= x1) & (v >= y0) & (v <= y1)).astype(np.uint8)
        rgb = cv2.inpaint((rgb * 255).clip(0, 255).astype(np.uint8), hole, 9, cv2.INPAINT_TELEA).astype(np.float32) / 255
    rgb = np.concatenate([rgb[:, ::-1], rgb], 1)
    m = largest(blur(np.concatenate([mask[:, ::-1], mask], 1), 2.2) > 0.5)

    tone = carving(rgb, m, 0.028 * tall)
    lit = np.where(m[..., None], rgb, 0.75).astype(np.float32)
    d = depth_of(lit)
    lo, hi = np.percentile(d[cv2.erode(m.astype(np.uint8), np.ones((9, 9))) > 0], [3, 97])
    d = blur(np.clip((d - lo) / (hi - lo), 0, 1).astype(np.float32), 5)
    d = (d + d[:, ::-1]) / 2
    dist = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5) / tall
    bevel = np.sqrt(1 - (1 - np.clip(dist / c.get("bevel", 0.014), 0, 1)) ** 2)
    high = c["thick"]
    shape = 0.42 + 0.34 * d
    if c.get("dish"):  # round plates rise from a rim to a raised middle
        rho = np.hypot((np.arange(m.shape[1])[None] + 0.5) / tall - m.shape[1] / 2 / tall, ((np.arange(tall)[:, None] + 0.5) / tall - 0.5) * 2 * half) / half
        shape = 0.36 + 0.10 * d + 0.32 * step(1.0, 0.15, rho) + 0.12 * step(0.86, 0.93, rho)
    z = high * (0.30 + bevel * (shape - 0.30 + 0.20 * blur(tone, 4.5)))

    gap = c.get("gap", 10)
    edge = rings(m, gap)
    pts, tri = triangulate(edge, scatter(m, gap, 3.0), lambda q: sample(m.astype(np.float32), q) > 0.35)
    rim = sum(len(e) for e in edge)
    zz = np.where(np.arange(len(pts)) < rim, high * 0.30, sample(z, pts))
    place = lambda p: np.stack([p[:, 0] - m.shape[1] / 2, tall / 2 - p[:, 1]], 1) / tall
    uv = pts / [m.shape[1], tall]
    P = np.column_stack([place(pts), zz])
    front = mesh(P, smooth_normals(P, tri[:, ::-1]), uv, tri[:, ::-1])
    parts = [front]
    for e in edge:  # the sides, down to the wall
        n = len(e)
        q = place(e)
        t = np.roll(q, -1, 0) - np.roll(q, 1, 0)
        out = np.stack([t[:, 1], -t[:, 0]], 1)
        probe = e + np.stack([out[:, 0], -out[:, 1]], 1) / np.linalg.norm(out, axis=1, keepdims=True) * 3
        if np.mean(sample(m.astype(np.float32), probe)) > 0.5:
            out = -out
        P = np.concatenate([np.column_stack([q, np.full(n, high * 0.30)]), np.column_stack([q, np.zeros(n)])])
        a = np.arange(n); b = np.roll(a, -1)
        I = np.concatenate([np.stack([a, b, a + n], 1), np.stack([b, b + n, a + n], 1)])
        side = mesh(P, np.tile(np.column_stack([out, np.full(n, 0.0)]), (2, 1)), np.tile(e / [m.shape[1], tall], (2, 1)), I)
        f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
        wrong = (f * side["n"][I[:, 0]]).sum(1) < 0
        side["i"][wrong] = side["i"][wrong][:, ::-1]
        parts.append(side)
    # Where the front stops a little short of the outline, close it straight down to the wall.
    i, j = loose(tri[:, ::-1])
    short = (i >= rim) | (j >= rim)
    i, j = i[short], j[short]
    if len(i):
        k = len(i)
        P = np.concatenate([front["p"][i], front["p"][j], front["p"][i] * [1, 1, 0], front["p"][j] * [1, 1, 0]])
        a = np.arange(k)
        I = np.concatenate([np.stack([a + k, a, a + 2 * k], 1), np.stack([a + k, a + 2 * k, a + 3 * k], 1)])
        t = front["p"][j] - front["p"][i]
        out = np.stack([t[:, 1], -t[:, 0], 0 * t[:, 0]], 1) / np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
        parts.append(mesh(P, np.tile(out, (4, 1)), np.concatenate([uv[i], uv[j], uv[i], uv[j]]), I))
    bp, bt = triangulate(edge, np.zeros((0, 2)), lambda r: sample(m.astype(np.float32), r) > 0.35)
    back = mesh(np.column_stack([place(bp), np.zeros(len(bp))]), np.tile([0, 0, -1.0], (len(bp), 1)), np.full((len(bp), 2), 0.5), bt)
    keep = cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8))
    return join(*parts), back, spread(tone, keep)
