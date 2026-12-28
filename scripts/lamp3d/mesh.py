"""Small geometry kit for scripts/models.py. A mesh is a dict of arrays: p (points), n (normals),
uv, i (triangles) and optionally c (shading, 0 to 1 per point). Lengths are in the design's own units."""
import numpy as np
from scipy.spatial import Delaunay


def mesh(p, n, uv, i, c=None):
    p = np.asarray(p, np.float32)
    n = np.asarray(n, np.float32)
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return {"p": p, "n": n, "uv": np.asarray(uv, np.float32), "i": np.asarray(i, np.int64).reshape(-1, 3),
            "c": np.ones(len(p), np.float32) if c is None else np.asarray(c, np.float32)}


def join(*parts):
    parts = [m for m in parts if m is not None]
    at = np.cumsum([0] + [len(m["p"]) for m in parts])
    out = {k: np.concatenate([m[k] for m in parts]) for k in ("p", "n", "uv", "c")}
    out["i"] = np.concatenate([m["i"] + o for m, o in zip(parts, at)])
    return out


def move(m, by=(0, 0, 0), scale=(1, 1, 1), turn=None):
    """Scales, then turns (a 3x3 matrix), then moves."""
    s = np.asarray(scale, float)
    p, n = m["p"] * s, m["n"] / s
    if turn is not None:
        p, n = p @ np.asarray(turn).T, n @ np.asarray(turn).T
    i = m["i"][:, ::-1] if np.prod(np.sign(s)) < 0 else m["i"]
    return mesh(p + np.asarray(by), n, m["uv"], i, m["c"])


def turn_y(angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def towards(d):
    """The turn that points the y axis along d."""
    y = np.asarray(d, float) / np.linalg.norm(d)
    x = np.cross([0, 0, 1] if abs(y[2]) < 0.9 else [1, 0, 0], y)
    x /= np.linalg.norm(x)
    return np.stack([x, y, np.cross(x, y)], 1)


def smooth_normals(p, i):
    n = np.zeros_like(p, dtype=np.float64)
    f = np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]])
    for k in range(3):
        np.add.at(n, i[:, k], f)
    n[~n.any(1)] = 0, 0, 1  # points no triangle uses
    return n


def grid(p, wrap, flip=False):
    """Triangles for a rows x columns sheet of points."""
    rows, cols = p
    a = np.arange(rows * cols).reshape(rows, cols)
    b = np.roll(a, -1, 1) if wrap else a[:, 1:]
    a = a if wrap else a[:, :-1]
    q = [a[:-1].ravel(), a[1:].ravel(), b[:-1].ravel(), b[1:].ravel()]
    t = np.concatenate([np.stack([q[0], q[1], q[2]], 1), np.stack([q[2], q[1], q[3]], 1)])
    return t[:, ::-1] if flip else t


def lathe(profile, around=48, wave=None, tile=(1, 1), shade=None, inside=False, sharp=0.5):
    """Turns an outline (radius, height; listed top to bottom) round the y axis. Corners sharper than
    `sharp` (radians) stay crisp. `wave(angle, share of the way down, radius) -> (radius factor, lift)`."""
    pr = np.asarray(profile, float)
    d = np.diff(pr, axis=0)
    ang = np.arctan2(d[:, 1], d[:, 0])
    rows, tangent, along = [], [], []
    run = np.concatenate([[0], np.cumsum(np.hypot(*d.T))])
    for k in range(len(pr)):
        near = [d[j] / max(np.hypot(*d[j]), 1e-9) for j in (k - 1, k) if 0 <= j < len(d)]
        crisp = len(near) == 2 and abs((ang[k] - ang[k - 1] + np.pi) % (2 * np.pi) - np.pi) > sharp
        for t in near if crisp else [np.sum(near, 0)]:
            rows.append(pr[k]); tangent.append(t); along.append(run[k])
    rows, tangent, along = np.array(rows), np.array(tangent), np.array(along) / run[-1]
    a = np.linspace(0, 2 * np.pi, around + 1)
    R, A = np.meshgrid(rows[:, 0], a, indexing="ij")
    Y = np.repeat(rows[:, 1:], around + 1, 1)
    V = np.repeat(along[:, None], around + 1, 1)
    if wave:
        f, lift = wave(A, V, R)
        R, Y = R * f, Y + lift
    P = np.stack([R * np.sin(A), Y, R * np.cos(A)], -1)
    shape = P.shape[:2]
    i = grid(shape, False)
    # Points down the list go down the outline and round it, which faces outwards.
    if wave:
        # Weld the seam and the crisp corners stay split, so the waves shade properly.
        n = smooth_normals(P.reshape(-1, 3), i).reshape(P.shape)
        edge = n[:, 0] + n[:, -1]
        n[:, 0] = n[:, -1] = edge
    else:
        nr, ny = -tangent[:, 1], tangent[:, 0]
        n = np.stack([nr[:, None] * np.sin(A), np.repeat(ny[:, None], around + 1, 1), nr[:, None] * np.cos(A)], -1)
    uv = np.stack([A / (2 * np.pi) * tile[0], V * tile[1]], -1)
    c = np.ones(shape) if shade is None else np.broadcast_to(shade(A, V), shape)
    m = mesh(P.reshape(-1, 3), n.reshape(-1, 3), uv.reshape(-1, 2), i, c.reshape(-1))
    # Drop the collapsed triangles at the axis.
    q = m["p"][m["i"]]
    m["i"] = m["i"][np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) > 1e-7]
    if inside:
        m["n"], m["i"] = -m["n"], m["i"][:, ::-1]
    return m


def tube(path, radius, around=10, closed=False):
    """A rod along a path of points."""
    p = np.asarray(path, float)
    r = np.broadcast_to(radius, len(p))
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    u = np.cross(t[0], [0, 0, 1] if abs(t[0][2]) < 0.9 else [1, 0, 0])
    side = []
    for k in t:
        u = u - k * (u @ k)
        u /= np.linalg.norm(u)
        side.append(u)
    side = np.array(side)
    up = np.cross(t, side)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    n = side[:, None] * np.cos(a)[None, :, None] + up[:, None] * np.sin(a)[None, :, None]
    P = p[:, None] + n * r[:, None, None]
    if closed:
        P, n = np.concatenate([P, P[:1]]), np.concatenate([n, n[:1]])
    uv = np.stack(np.meshgrid(np.linspace(0, 1, len(P)), a / 6.283, indexing="ij"), -1)
    m = mesh(P.reshape(-1, 3), n.reshape(-1, 3), uv.reshape(-1, 2), grid(P.shape[:2], True, True))
    return face_out(m, p)


def face_out(m, core):
    """Makes the triangles agree with the normals."""
    q = m["p"][m["i"]]
    f = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    wrong = (f * m["n"][m["i"]].sum(1)).sum(1) < 0
    m["i"][wrong] = m["i"][wrong][:, ::-1]
    return m


def block(back, front, depth, bevel=4):
    """A tapered bar standing off the wall: half sizes (x, y) at the wall and at the front, edges softened."""
    b = min(bevel, min(front) * 0.4)
    ring = lambda w, h, c: [(w - c, h), (w, h - c), (w, -h + c), (w - c, -h), (-w + c, -h), (-w, -h + c), (-w, h - c), (-w + c, h)]
    layers = [(ring(*back, b), 0), (ring(*front, b), depth - b), (ring(front[0] - b, front[1] - b, b * 0.6), depth)]
    p, i, n, uv = [], [], [], []

    def flat(pts, tex):
        o = len(p)
        normal = np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[2], pts[0]))
        p.extend(pts); n.extend([normal] * len(pts)); uv.extend(tex)
        i.extend([(o, o + k, o + k + 1) for k in range(1, len(pts) - 1)])

    for (a, za), (c, zc) in zip(layers, layers[1:]):
        for k in range(8):
            j = (k + 1) % 8
            flat([(*a[k], za), (*c[k], zc), (*c[j], zc), (*a[j], za)], [(0.1, 0), (0.1, 0.3), (0.3, 0.3), (0.3, 0)])
    top, z = layers[-1]
    flat([(*q, z) for q in top[::-1]], [(0.2 + 0.1 * np.cos(k), 0.2 + 0.1 * np.sin(k)) for k in range(8)])
    m = mesh(p, n, uv, i)
    # Every face should look away from the middle of the block.
    q = m["p"][m["i"]]
    away = (np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) * (q.mean(1) - [0, 0, depth * 0.4])).sum(1) < 0
    m["i"][away] = m["i"][away][:, ::-1]
    centre = np.array([0, 0, depth * 0.4])
    m["n"] *= np.sign((m["n"] * (m["p"] - centre)).sum(1, keepdims=True))
    return m


def drum(half, depth, tall, around=28):
    """The half-round box behind the jali arms."""
    a = np.linspace(-np.pi / 2, np.pi / 2, around)
    e = 0.7
    x = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e * half
    z = np.abs(np.cos(a)) ** e * depth
    out = np.stack([x, z], 1)
    d = np.gradient(out, axis=0)
    side = np.stack([-d[:, 1], d[:, 0]], 1)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    side *= np.sign((side * out).sum(1, keepdims=True) + 1e-9)
    b = tall * 0.06
    rows = [(tall / 2 - b, 0, 0), (-tall / 2 + b, 0, 0)]
    p, n, uv, i = [], [], [], []
    for y, _, _ in rows:
        p += [(q[0], y, q[1]) for q in out]; n += [(s[0], 0, s[1]) for s in side]; uv += [(k / around, 0.3 * (y > 0)) for k in range(around)]
    i += [(k, k + around, k + 1) for k in range(around - 1)] + [(k + 1, k + around, k + around + 1) for k in range(around - 1)]
    for s in (1, -1):
        o = len(p)
        for y, inset in ((tall / 2 - b, 0), (tall / 2, b)):
            p += [(q[0] - t[0] * inset, s * y, max(q[1] - t[1] * inset, 0)) for q, t in zip(out, side)]
            n += [(t[0], s, t[1]) for t in side]; uv += [(k / around, 0.35) for k in range(around)]
        i += [(o + k, o + k + 1, o + k + around) for k in range(around - 1)] + [(o + k + 1, o + k + around + 1, o + k + around) for k in range(around - 1)]
        o = len(p)
        p += [(0, s * tall / 2, 0)] + [(q[0] - t[0] * b, s * tall / 2, max(q[1] - t[1] * b, 0)) for q, t in zip(out, side)]
        n += [(0, s, 0)] * (around + 1); uv += [(0.5, 0.5)] + [(k / around, 0.9) for k in range(around)]
        i += [(o, o + k + 1, o + k + 2) for k in range(around - 1)]
    return face_out(mesh(p, n, uv, i), None)


def ball(r, around=28):
    a = np.linspace(0, np.pi, 15)
    return lathe(np.stack([r * np.sin(a), r * np.cos(a)], 1), around, sharp=2)


def triangulate(edges, inner, inside):
    """Fills an outline: `edges` are rings of points, `inner` loose points, `inside(points) -> bool`."""
    pts = np.concatenate([*edges, inner]) if len(inner) else np.concatenate(edges)
    t = Delaunay(pts).simplices
    q = pts[t]
    keep = np.ones(len(t), bool)
    for w in ((1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (1, 1, 0.1), (0.1, 1, 1), (1, 0.1, 1)):
        w = np.array(w) / sum(w)
        keep &= inside(np.einsum("tkc,k->tc", q, w))
    t = t[keep]
    q = pts[t]
    area = (q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 1, 1] - q[:, 0, 1]) * (q[:, 2, 0] - q[:, 0, 0])
    t = t[np.abs(area) > 1e-6]
    area = area[np.abs(area) > 1e-6]
    t[area < 0] = t[area < 0][:, ::-1]
    return pts, t
