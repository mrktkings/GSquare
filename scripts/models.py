"""Builds a solid 3D model of every light, right all the way round, from the product photos.

    python scripts/models.py "<folder of product photos>" [design/glass or design ...]

Only needed when a light is added or its size changes; the results are committed in public/media/lights,
so Amplify never runs this. Run scripts/lamps.py first for a new light: it finds its colours.
For every light it writes model.glb (metres, standing on the wall at z = 0) and its line in
src/data/lamps.json. Heights come from src/data/lamp-sizes.json. Brass comes from the traces in lamp3d/castings.json, glass from each light's own photo.

Needs: pip install pillow numpy opencv-python onnxruntime scipy
"""
import json
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "scripts/lamp3d")]
import castings
import glass as shades
from lamps import find_depth, model
from mesh import ball, block, drum, join, lathe, move, tube, turn_y, towards

OUT = ROOT / "public/media/lights"
LAMPS = ROOT / "src/data/lamps.json"
LIST = ROOT / "src/data/lamp-list.json"  # names only, small enough for any page to load
COLOURS = json.loads((ROOT / "scripts/lamp3d/colours.json").read_text("utf8"))
TRACES = json.loads((ROOT / "scripts/lamp3d/castings.json").read_text("utf8"))

# One entry per design, in the units of the photo its arm was traced from.
#   plate: height; at: how far down it the bracket sits; cup: radius of the brass cup
#   pivot, start: where the arm swings from, and how far out it begins; swing: degrees either side of straight out
DESIGNS = {
    "jali-sconce": dict(arm="jali", plate=("jali", 1080), at=.69, cup=116, pivot=0, start=106, swing=[0], crown="disc"),
    "jali-double-sconce": dict(arm="jali", plate=("jali", 1080), at=.69, cup=114, pivot=72, start=84, swing=[-62, 62], crown="disc"),
    "jali-candle-sconce": dict(arm="candle", plate=("jali", 1210), at=.69, cup=126, pivot=0, start=62, swing=[0], crown="candle"),
    "patra-sconce": dict(arm="patra", plate=("patra", 870), at=.53, cup=146, pivot=0, start=142, swing=[0], crown="leaves"),
    "patra-double-sconce": dict(arm="patra", plate=("patra", 870), at=.53, cup=130, pivot=100, start=76, swing=[-58, 58], crown="leaves", stretch=1.1),
    "padma-sconce": dict(arm="padma", plate=("padma", 580), at=.5, cup=136, pivot=0, start=78, swing=[0], crown="petals"),
    "padma-double-sconce": dict(arm="padma", plate=("padma", 580), at=.5, cup=130, pivot=62, start=96, swing=[-62, 62], crown="petals"),
    "mandala-double-sconce": dict(arm="mandala", plate=("mandala", 590), at=.5, cup=150, pivot=78, start=150, swing=[-62, 62], crown="fluted"),
    "hansa-sconce": dict(arm="hansa", plate=("hansa", 710), at=.5, cup=146, pivot=0, start=122, swing=[0], crown="bell"),
    "hansa-double-sconce": dict(arm="hansa", plate=("hansa", 710), at=.5, cup=140, pivot=88, start=64, swing=[-63, 63], crown="bell"),
    "lata-sconce": dict(arm="lata", plate=("lata", 735), at=.65, cup=68, pivot=0, start=100, swing=[0], crown="scallop"),
    "lata-chandelier": dict(arm="lata", cup=64, pivot=0, start=160, swing=[36, 108, 180, 252, 324], crown="scallop"),
}


# ---- turned and cast brass parts, sized by the cup's radius r, with y = 0 at the cup's rim ----

def cup(r):
    line = [(0, -.34), (.90, -.34), (.92, -.02), (.945, 0), (1, 0), (1, -.03), (.985, -.055), (.985, -.50), (.965, -.545), (.90, -.565), (.90, -.62), (.845, -.64),
            (.845, -.695), (.78, -.715), (.78, -.765), (.70, -.785), (.64, -.87), (.52, -.94), (.40, -.97), (0, -.97)]
    groove = lambda a, v: np.where(v < .33, .30, np.where(np.abs((v * 60) % 4 - 2) < .8, .72, 1))
    return lathe(np.array(line) * r, 56, tile=(3, 2), shade=groove)


def notch(a, n, power):
    return (1 - np.abs(np.sin(n * a / 2))) ** power


# name: (outline, petals, how pointed the gaps are, how deep, where they start, lift of the tips, veins)
CROWNS = {
    "disc": ([(.30, -.95), (1, -.925), (1.30, -.905), (1.33, -.92), (1.33, -.95), (1.29, -.975), (1, -.985), (.55, -1.03), (.38, -1.12), (.34, -1.16)], 8, 1.6, .15, .75, 0, .010),
    "leaves": ([(.35, -1), (.72, -.97), (1.05, -.80), (1.28, -.60), (1.46, -.47), (1.49, -.49), (1.33, -.68), (1.08, -.89), (.76, -1.07), (.46, -1.12), (.30, -1.16)], 8, 1.1, .46, .62, .05, .020),
    "petals": ([(.3, -.98), (.9, -.945), (1.36, -.90), (1.41, -.915), (1.41, -.965), (1.36, -1.0), (.95, -1.035), (.62, -1.13), (.42, -1.21), (.34, -1.25)], 8, 3.2, .34, .55, .04, .016),
    "fluted": ([(.5, -.80), (.84, -.785), (.88, -.80), (.88, -.89), (.82, -.95), (.64, -1.08), (.47, -1.17), (.40, -1.22)], 26, 1.4, .07, .45, 0, 0),
    "bell": ([(.6, -.75), (1, -.735), (1.05, -.76), (1.045, -.90), (.92, -.95), (.74, -1.15), (.54, -1.41), (.43, -1.48), (.33, -1.52)], 8, 1.7, .10, .35, 0, .012),
    "scallop": ([(.4, -.80), (1, -.79), (1.30, -.755), (1.34, -.775), (1.33, -.84), (1.02, -.92), (.64, -1.08), (.37, -1.16), (.27, -1.23)], 8, 1.5, .17, .55, .045, .014),
}
CROWNS["candle"] = ([(.42, -.95), (.65, -.955), (.655, -.99), (.40, -1.17), (.30, -1.30), (.30, -1.40), (.50, -1.53), (.665, -1.72), (.65, -1.78), (.44, -1.94), (.33, -2.08), (.33, -2.20),
                     (.40, -2.33), (.61, -2.42), (.63, -2.50), (.60, -2.62), (.42, -2.82), (.32, -2.93), (.30, -3.14), (1.24, -3.16), (1.36, -3.05), (1.41, -3.03), (1.42, -3.10), (1.39, -3.20), (1.20, -3.27),
                     (.55, -3.32), (.46, -3.42), (.30, -3.50)], 0, 1, 0, 1, 0, 0)


def crown(kind, r):
    line, n, power, depth, start, lift, vein = CROWNS[kind]
    line = np.array(line + [(0, line[-1][1])])  # closed underneath
    if kind == "candle":  # turned, so plain; the dish is textured inside
        from scipy.interpolate import PchipInterpolator
        return lathe(line * r, 48, tile=(3, 3), sharp=.75), -line[-1, 1] * r

    def wave(a, v, rad):
        far = castings.step(start, line[:, 0].max(), rad / r)
        gap = notch(a, n, power)
        # Past the rim and back under it, the gaps match the ones on top.
        return 1 - depth * gap * far, r * (lift * np.cos(n * a / 2) ** 2 * far + vein * np.cos(n * 3 * a) * castings.step(.35, .8, rad / r))
    dark = lambda a, v: 1 - .45 * notch(a, n, power) - .22 * (v > .55)
    return lathe(line * r, 144 if n < 20 else n * 6, wave=wave, tile=(3, 1), shade=dark), -line[-1, 1] * r


def rod(a, b, r0, r1=None, around=28):
    """A round bar between two points, with softened ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    r1 = r0 if r1 is None else r1
    m = lathe([(0, L), (r1 * .85, L), (r1, L * .96), (r0, L * .04), (r0 * .85, 0), (0, 0)], around)
    return move(m, by=a, turn=towards(b - a))


def bead(at, axis, r, thick):
    a = np.linspace(-np.pi / 2, np.pi / 2, 9)[::-1]
    m = lathe(np.stack([r - thick + thick * np.cos(a), thick * np.sin(a)], 1), 32, sharp=2)
    return move(m, by=at, turn=towards(axis))


def bracket(design, d):
    """What joins the plate to the arm, standing on the plate's middle."""
    out = lambda s, x: np.array([np.sin(np.radians(s)) * x, 0, d["pivot"] + np.cos(np.radians(s)) * x])
    aim = lambda s: np.array([np.sin(np.radians(s)), 0, np.cos(np.radians(s))])
    parts = []
    if design == "jali-candle-sconce":
        return drum(128, 124, 100)
    if design.startswith("jali"):
        double = len(d["swing"]) > 1
        parts.append(drum(112, 128 if double else 100, 86))
        for s in d["swing"]:
            parts.append(rod(out(s, 20), out(s, d["start"] + 14), 34))
    elif design.startswith("patra"):
        deep = 128 if len(d["swing"]) > 1 else 92
        parts.append(block((82, 64), (44, 47), deep, 7))
        for s in d["swing"]:
            parts += [rod(out(s, deep - 20 if d["pivot"] == 0 else 0), out(s, d["start"] + 26), 25), bead(out(s, d["start"] - 14), aim(s), 38, 12)]
    elif design.startswith("padma"):
        a = np.linspace(0, 1, 9)
        parts.append(move(lathe([(0, 40), (52, 40), (58, 37), (62, 30), (88, 22), (98, 14), (104, 0), (104, -14)], 48, tile=(3, 1)), turn=towards([0, 0, 1]), by=(0, 0, 30)))
        if d["pivot"]:
            petals = lathe(np.array([(0, .16), (.55, .16), (.95, .10), (1, .03), (.95, 0), (.5, 0)]) * 92, 96, wave=lambda t, v, r: (1 - .10 * notch(t, 10, 2.2) * castings.step(30, 90, r), 0 * t), shade=lambda t, v: 1 - .5 * notch(t, 10, 2.2))
            parts += [move(petals, turn=towards([0, 0, 1]), by=(0, 0, 66)), move(ball(43), by=(0, 0, 84)), bead((0, 0, 84), (0, 0, 1), 58, 9)]
            for s in d["swing"]:
                parts.append(rod(out(s, 30), out(s, d["start"] + 22), 30, 26))
        else:
            parts += [rod((0, 0, 50), (0, 0, d["start"] + 26), 42, 34), bead((0, 0, 72), (0, 0, 1), 46, 9)]
    elif design.startswith("mandala"):
        parts += [move(lathe([(0, 12), (66, 12), (70, 9), (71, 0), (71, -20)], 48), turn=towards([0, 0, 1]), by=(0, 0, 44)),
                  rod((0, 0, 50), (0, 0, 78), 50), move(ball(44), by=(0, 0, 92))]
        for s in d["swing"]:
            e = d["start"]
            parts += [rod(out(s, 25), out(s, e + 14), 27), bead(out(s, 58), aim(s), 33, 9), bead(out(s, 76), aim(s), 33, 9), bead(out(s, e - 12), aim(s), 34, 12)]
    elif design.startswith("hansa"):
        deep = 122 if d["pivot"] else 78
        parts.append(block((50, 66), (42, 58), deep, 6))
        for s in d["swing"]:
            e = d["start"]
            parts += [rod(out(s, 0 if d["pivot"] else deep - 10), out(s, e + 18), 37, 28)]
    elif design == "lata-sconce":
        parts += [block((37, 35), (33, 33), 64, 8), rod((0, 0, 56), (0, 0, d["start"] + 16), 17), bead((0, 0, 68), (0, 0, 1), 22, 6)]
    return join(*parts)


def column(d):
    """The chandelier's ceiling cup, chain, stem and hub. y = 0 is the ceiling. Each part ends inside the
    next one, because it is looked at from below and any gap shows the room behind."""
    line = lambda pts: np.array([(r, 45 - y) for y, r in pts], float)
    flute = lambda n, k: (lambda a, v, r: (1 + k * (np.abs(np.cos(n * a / 2)) - .5), 0 * a))
    groove = lambda n: (lambda a, v: .62 + .38 * np.abs(np.cos(n * a / 2)) ** .7)
    carved = lambda a, v: .55 + .45 * np.abs(np.cos(9 * a + 3 * np.sin(v * 9)))
    parts = [
        lathe(line([(45, 0), (45, 86), (60, 87), (66, 83), (78, 79), (88, 63), (104, 59), (122, 49), (138, 34), (146, 30), (150, 14), (160, 13), (163, 0)]), 48),
        lathe(line([(603, 0), (606, 14), (612, 30), (608, 64), (606, 84), (610, 90), (617, 86), (624, 58), (636, 36), (640, 28)]), 96,
              wave=lambda a, v, r: (1 - .08 * notch(a, 12, 1.5) * castings.step(40, 90, r), 3.5 * np.cos(12 * a) * castings.step(45, 90, r)), shade=lambda a, v: 1 - .4 * notch(a, 12, 1.5)),
        lathe(line([(640, 27), (640, 32), (652, 32), (666, 20), (678, 27), (686, 32), (694, 31), (694, 23)]), 40),
        lathe(line([(694, 26), (712, 29), (730, 28), (745, 25), (754, 22)]), 96, wave=flute(16, .10), shade=groove(16)),
        lathe(line([(752, 19), (752, 27), (757, 34), (766, 34), (772, 27), (786, 25), (790, 32), (796, 31), (796, 23)]), 48),
        lathe(line([(796, 26), (815, 33), (840, 44), (865, 54), (885, 59), (902, 57), (922, 46), (940, 34), (940, 28)]), 128, wave=flute(20, .10), shade=groove(20)),
        lathe(line([(938, 30), (938, 33), (947, 34), (951, 28), (964, 24), (974, 35), (981, 37), (984, 44)]), 48),
        lathe(line([(982, 40), (986, 90), (996, 124), (1012, 148), (1027, 160)]), 72, tile=(4, 1), shade=carved),
        lathe(line([(1027, 160), (1031, 165), (1052, 165), (1057, 160), (1059, 143), (1124, 143), (1127, 160), (1132, 164), (1149, 164), (1154, 158), (1154, 150)]), 72, tile=(4, 2)),
        lathe(line([(1154, 154), (1166, 138), (1180, 104), (1193, 66), (1200, 57), (1206, 40), (1206, 27)]), 72, tile=(4, 1), shade=carved),
        lathe(line([(1204, 30), (1222, 25), (1236, 25), (1243, 37), (1251, 37), (1255, 31), (1255, 26)]), 48),
        lathe(line([(1253, 30), (1272, 34), (1288, 32), (1300, 24), (1300, 19)]), 96, wave=flute(12, .14), shade=groove(12)),
        lathe(line([(1300, 22), (1306, 25), (1312, 34), (1326, 49), (1342, 57), (1350, 58), (1351, 62), (1360, 62), (1361, 57), (1376, 52), (1392, 38), (1403, 24), (1408, 13), (1416, 16), (1425, 12), (1432, 17), (1440, 12), (1446, 7), (1453, 0)]), 48),
    ]
    a = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    loop = lambda y, w, h, thick, flat: tube(np.stack([w * np.cos(a) if flat else 0 * a, 45 - y + h * np.sin(a), 0 * a if flat else w * np.cos(a)], 1), thick, 8, True)
    parts += [loop(577, 25, 27, 4.5, True), loop(172, 10, 15, 3.4, True)]
    y, flat = 180, False
    for k in range(6):  # plain and fancy links by turns, each a quarter turn from the last
        h = 36 if k % 2 == 0 else 39
        y += h
        parts.append(loop(y, 9 if k % 2 == 0 else 20, h, 3 if k % 2 == 0 else 3.6, flat))
        if k % 2:
            for s in (-1, 1):
                parts.append(move(ball(9, 12), by=(s * 22 if flat else 0, 45 - y, 0 if flat else s * 22)))
        y += h - 7
        flat = not flat
    return join(*parts)


# ---- glTF ----

FLOAT, SHORT, BYTE = 5126, 5123, 5121


class Glb:
    def __init__(self):
        self.json = {"asset": {"version": "2.0", "generator": "G Square scripts/models.py"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
                     "materials": [], "textures": [], "images": [], "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 33071}, {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
                     "accessors": [], "bufferViews": [], "buffers": []}
        self.data = bytearray()

    def view(self, raw, **more):
        while len(self.data) % 4:
            self.data.append(0)
        self.json["bufferViews"].append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(raw), **more})
        self.data += raw
        return len(self.json["bufferViews"]) - 1

    def accessor(self, a, kind, typ, target, **more):
        self.json["accessors"].append({"bufferView": self.view(a.tobytes(), target=target), "componentType": kind, "count": len(a), "type": typ, **more})
        return len(self.json["accessors"]) - 1

    def picture(self, rgb, quality, tiled=False):
        ok, raw = cv2.imencode(".jpg", (np.clip(rgb, 0, 1)[..., ::-1] * 255).round().astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, quality, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
        self.json["images"].append({"bufferView": self.view(raw.tobytes()), "mimeType": "image/jpeg"})
        self.json["textures"].append({"source": len(self.json["images"]) - 1, "sampler": int(tiled)})
        return {"index": len(self.json["textures"]) - 1}

    def material(self, **m):
        self.json["materials"].append(m)
        return len(self.json["materials"]) - 1

    def shape(self, name, parts):
        """parts: (mesh, material) pairs that share one node."""
        prims = []
        for m, mat in parts:
            p = m["p"].astype("<f4")
            assert len(p) < 65536, name
            at = {"POSITION": self.accessor(p, FLOAT, "VEC3", 34962, min=p.min(0).tolist(), max=p.max(0).tolist()),
                  "NORMAL": self.accessor(m["n"].astype("<f4"), FLOAT, "VEC3", 34962), "TEXCOORD_0": self.accessor(m["uv"].astype("<f4"), FLOAT, "VEC2", 34962)}
            if m["c"].min() < .995:
                c = np.clip(m["c"], 0, 1) ** 2.2
                at["COLOR_0"] = self.accessor((np.column_stack([c, c, c, np.ones_like(c)]) * 255).round().astype("u1"), BYTE, "VEC4", 34962, normalized=True)
            prims.append({"attributes": at, "indices": self.accessor(m["i"].astype("<u2").reshape(-1), SHORT, "SCALAR", 34963), "material": mat})
        self.json["meshes"].append({"name": name, "primitives": prims})
        return len(self.json["meshes"]) - 1

    def node(self, **n):
        self.json["nodes"].append(n)
        self.json["scenes"][0]["nodes"].append(len(self.json["nodes"]) - 1)

    def save(self, path):
        while len(self.data) % 4:
            self.data.append(0)
        self.json["buffers"] = [{"byteLength": len(self.data)}]
        text = json.dumps(self.json, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(self.data)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(self.data), b"BIN\0") + self.data)
        return path.stat().st_size


def brushed():
    """Fine turning marks for the plain brass parts, made to tile."""
    rng = np.random.default_rng(4)
    n = rng.normal(size=(256, 256)).astype(np.float32)
    n = cv2.blur(np.tile(n, (3, 3)), (61, 1))
    n = cv2.GaussianBlur(n, (0, 0), .7)[256:512, 256:512]
    return np.clip(n / n.std() * .09, -.4, .4)


class Shop:
    """Castings are slow to shape and shared by every glass of a design, so each is made once."""

    def __init__(self, folder):
        self.folder, self.made, self.gate, self.net = folder, {}, Lock(), None

    def depth(self, im):
        if self.net is None:
            self.net = model("depth.onnx")
        return find_depth(self.net, im)

    def plate(self, name):
        with self.gate:
            if name not in self.made:
                self.made[name] = castings.plate(self.folder, TRACES["plates"][name], self.depth)
        return self.made[name]

    def arm(self, name, stretch):
        with self.gate:
            if (name, stretch) not in self.made:
                c = dict(TRACES["arms"][name])
                c["stretch"] = c.get("stretch", 1) * stretch
                self.made[name, stretch] = castings.arm(self.folder, c)
        return self.made[name, stretch]


def shrink(a, longest):
    k = min(1, longest / max(a.shape[:2]))
    return cv2.resize(a.astype(np.float32), None, fx=k, fy=k, interpolation=cv2.INTER_AREA)


def cast_metal(g, name, tone, longest, tint):
    """Colour, roughness and carving for a casting."""
    tone = shrink(tone, longest)
    colour, rough = castings.metal(tone)
    # Recesses also see less of the room.
    hidden = np.clip(1 + .95 * np.minimum(castings.blur(tone, 2.5), 0), .2, 1)
    small = shrink(np.dstack([hidden, rough, np.ones_like(rough)]), longest // 2)
    orm = g.picture(small, 78)
    return g.material(name=name, pbrMetallicRoughness={"baseColorTexture": g.picture(colour, 82), "baseColorFactor": [*tint, 1], "metallicRoughnessTexture": orm, "metallicFactor": 1, "roughnessFactor": 1},
                      normalTexture={**g.picture(castings.normal_map(castings.blur(tone, 1.3), 2.0), 86)}, occlusionTexture=orm)


def build(shop, light, sizes):
    design, glass = light["design"], light["glass"]
    slug = f"{design}/{glass}"
    d = DESIGNS[design]
    r = d["cup"]
    trace = TRACES["arms"][d["arm"]]
    arm, arm_tone = shop.arm(d["arm"], d.get("stretch", 1))
    g = Glb()
    tint = COLOURS[slug]["brass"]

    streak = brushed()
    colour, rough = castings.metal(streak + .16)
    plain = g.material(name="brass", pbrMetallicRoughness={"baseColorTexture": g.picture(colour, 80, True), "baseColorFactor": [*tint, 1], "metallicFactor": 1, "roughnessFactor": .36})
    arm_mat = cast_metal(g, "arm", arm_tone, 640, tint)

    # One arm with its cup and glass, pointing along x.
    side = -1 if trace.get("faces") == "left" else 1
    stretch = trace.get("stretch", 1) * d.get("stretch", 1)
    neck = np.array([side * (trace["neck"][0] - trace["from"]) * stretch + d["start"], trace["level"] - trace["neck"][1], 0])
    holder, drop = crown(d["crown"], r)
    rim = neck + [0, drop - .03 * r, 0]
    tall = shades.height(glass, r)
    foot = rim - [0, .07 * r, 0]
    outer, inner = shades.shells(glass, tall)
    skin, bumps, look = shades.surface(shop.folder, light, glass)
    clear = look["kind"] in ("clear", "pressed")
    envelope, wires, socket = shades.bulb(r, clear)
    brass = [move(cup(r), by=rim), move(holder, by=rim)]
    if glass == "rose-lantern":  # its fluted brass top
        s = tall
        top = [(0, 1.02), (.010, 1.015), (.024, .975), (.018, .94), (.045, .90), (.034, .865), (.060, .80), (.072, .755), (.050, .72), (.072, .66), (.105, .60), (.140, .545), (.155, .49), (.138, .455), (.170, .40)]
        bell = [(.170, .40), (.205, .375), (.250, .30), (.288, .20), (.318, .09), (.330, .03), (.336, -.005), (.30, -.01)]
        brass += [move(lathe(np.array(top) * s, 40, sharp=.8), by=foot + [0, s, 0]),
                  move(lathe(np.array(bell) * s, 96, wave=lambda a, v, q: (1 + .035 * (np.abs(np.cos(9 * a)) - .5) * castings.step(1, .8, v), 0 * a), shade=lambda a, v: .6 + .4 * np.abs(np.cos(9 * a)) ** .6), by=foot + [0, s, 0])]
    skin_tex = g.picture(skin, 80)
    see = look["see"]
    body = {"pbrMetallicRoughness": {"baseColorTexture": skin_tex, "metallicFactor": 0, "roughnessFactor": {"opal": .42, "etched": .5, "mosaic": .2}.get(look["kind"], .08)}, "extras": look}
    if bumps is not None:
        body["normalTexture"] = {**g.picture(bumps, 82)}
    if see:
        body["pbrMetallicRoughness"]["baseColorFactor"] = [1, 1, 1, round(1 - see, 2)]
        body["alphaMode"] = "BLEND"
        glow = .16
    else:
        glow = {"opal": .55, "etched": .55}.get(look["kind"], .62)
    # So it still looks lit in viewers that know nothing about our bulbs, such as a phone's own AR.
    body.update(emissiveTexture=skin_tex, emissiveFactor=[glow, round(glow * .88, 3), round(glow * .70, 3)])
    outside = g.material(name="glass", **body)
    within = g.material(name="glass-inside", **body)
    parts = [(move(arm, by=(d["start"], 0, 0)), arm_mat), (join(*brass), plain)]
    warm = g.material(name="bulb", pbrMetallicRoughness={"baseColorFactor": [1, .86, .62, .32 if clear else 1], "metallicFactor": 0, "roughnessFactor": .1}, emissiveFactor=[.55, .36, .16] if clear else [1, .84, .58], **({"alphaMode": "BLEND"} if clear else {}))
    parts.append((move(socket, by=foot), g.material(name="socket", pbrMetallicRoughness={"baseColorFactor": [.62, .56, .46, 1], "metallicFactor": .6, "roughnessFactor": .45})))
    if wires:
        parts.append((move(wires, by=foot), g.material(name="filament", pbrMetallicRoughness={"baseColorFactor": [1, .8, .45, 1], "metallicFactor": 0, "roughnessFactor": 1}, emissiveFactor=[1, .78, .42])))
    # Drawn in this order, so see-through layers show what's behind them.
    if inner is not None:
        parts.append((move(inner, by=foot), within))
    parts += [(move(envelope, by=foot), warm), (move(outer, by=foot), outside)]

    # Where everything goes.
    fixed, base_y = [], 0
    if design == "lata-chandelier":
        fixed.append((column(d), plain))
        base_y = 45 - 1090
    else:
        name, high = d["plate"]
        front, back, tone = shop.plate(name)
        base_y = high * (.5 - d["at"])
        fixed.append((move(front, scale=(high,) * 3), cast_metal(g, "plate", tone, 1024 if front["p"][:, 0].max() < .3 else 640, tint)))
        fixed.append((join(move(back, scale=(high,) * 3), move(bracket(design, d), by=(0, base_y, 0))), plain))
        if design == "jali-candle-sconce":
            base_y += 50  # the arm rises from the top of the drum
        wide = shades.widest(glass, r)
        for s in d["swing"]:
            x, z = np.sin(np.radians(s)) * neck[0], np.cos(np.radians(s)) * neck[0] + d["pivot"]
            assert z > wide + 4, f"{slug}: the glass would touch the wall ({z:.0f} away, {wide:.0f} wide)"
            assert len(d["swing"]) == 1 or abs(x) > wide + 4, f"{slug}: the glasses would touch"

    low, high = np.full(3, np.inf), np.full(3, -np.inf)
    place = [(turn_y(np.radians(s - 90)), np.array([0, base_y, d["pivot"]])) for s in d["swing"]]
    for m, _ in fixed:
        low, high = np.minimum(low, m["p"].min(0)), np.maximum(high, m["p"].max(0))
    for turn, by in place:
        for m, _ in parts:
            q = m["p"] @ turn.T + by
            low, high = np.minimum(low, q.min(0)), np.maximum(high, q.max(0))
    k = sizes[design]["tall"] / 100 / (high[1] - low[1])
    scaled = lambda ps: [(move(m, scale=(k,) * 3), mat) for m, mat in ps]
    g.node(name="fixture", mesh=g.shape("fixture", scaled(fixed)))
    one = g.shape("arm", scaled(parts))
    bulbs = []
    for s, (turn, by) in zip(d["swing"], place):
        a = np.radians(s - 90) / 2
        g.node(name="arm", mesh=one, translation=[float(v * k) for v in by], rotation=[0, float(np.sin(a)), 0, float(np.cos(a))])
        bulbs.append([round(float(v), 4) for v in (turn @ (foot + [0, 1.72 * r if clear else .46 * tall, 0]) + by) * k])
    size = g.save(OUT / slug / "model.glb")
    return slug, {"low": [round(float(v * k), 4) for v in low], "high": [round(float(v * k), 4) for v in high],
                  "bulbs": bulbs, "shade": [round(shades.widest(glass, r) * k, 4), round(tall * k, 4)]}, size, sum(len(m["i"]) for m, _ in fixed) + len(place) * sum(len(m["i"]) for m, _ in parts)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    lights = json.loads((ROOT / "src/data/lights.json").read_text("utf8"))
    wanted = set(sys.argv[2:])
    name = lambda l: f"{l['design']}/{l['glass']}"
    todo = [l for l in lights if not wanted or name(l) in wanted or l["design"] in wanted]
    sizes = json.loads((ROOT / "src/data/lamp-sizes.json").read_text("utf8"))
    lamps = json.loads(LAMPS.read_text("utf8")) if LAMPS.exists() else {}
    shop = Shop(Path(sys.argv[1]))
    # The castings first, one at a time: judging depth takes a lot of memory.
    for d in {l["design"]: DESIGNS[l["design"]] for l in todo}.values():
        shop.arm(d["arm"], d.get("stretch", 1))
        if "plate" in d:
            shop.plate(d["plate"][0])
    shop.net = None
    total = 0
    with ThreadPoolExecutor(3) as pool:
        for slug, entry, size, faces in pool.map(lambda l: build(shop, l, sizes), todo):
            lamps[slug] = {**entry, "light": COLOURS[slug]["light"]}
            total += size
            print(f"{slug}: {size // 1024} KB, {faces} faces", flush=True)
    order = [name(l) for l in lights if name(l) in lamps]
    LAMPS.write_text("{\n" + ",\n".join(f'  "{s}": {json.dumps(lamps[s])}' for s in order) + "\n}\n", "utf8", newline="\n")
    LIST.write_text(json.dumps(order) + "\n", "utf8", newline="\n")
    print(f"{len(todo)} models, {total / 1048576:.1f} MB")


if __name__ == "__main__":
    main()
