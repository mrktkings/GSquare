"""Reads each light's product photo: its small picture, and the colours of its glass and brass.

    python scripts/lamps.py "<folder of product photos>" [design/glass ...]

Only needed when a light is added or its main photo changes. For every light in src/data/lights.json it
writes public/media/lights/<light>/thumb.webp and its line in scripts/lamp3d/colours.json. Run
scripts/models.py next. The results are committed, so Amplify never runs this.

Needs: pip install pillow numpy opencv-python onnxruntime
The two models (230 MB) are downloaded once into media-source/models.
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LIGHTS = ROOT / "src/data/lights.json"
COLOURS = ROOT / "scripts/lamp3d/colours.json"
OUT = ROOT / "public/media/lights"
MODELS = ROOT / "media-source/models"
URLS = {
    "isnet.onnx": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
    "depth.onnx": "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_fp16.onnx",
}
THUMB = 200
# Glass you can see through, and how much of the room shows behind it.
SEE_THROUGH = {"champagne-ruffle": 0.62, "clear-diamond-cut": 0.6, "smoke-diamond-cut": 0.3}
WARM = np.array([1.0, 0.78, 0.5])


def name(light):
    return f"{light['design']}/{light['glass']}"


def model(file):
    path = MODELS / file
    if not path.exists():
        MODELS.mkdir(parents=True, exist_ok=True)
        print("Downloading", file)
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(URLS[file], part)
        part.rename(path)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 6
    options.enable_cpu_mem_arena = False  # gives memory back between photos
    providers = ["CPUExecutionProvider"]
    if "DmlExecutionProvider" in ort.get_available_providers():  # onnxruntime-directml: ten times faster
        options.enable_mem_pattern = False
        providers.insert(0, ("DmlExecutionProvider", {"device_id": int(os.environ.get("GPU", 0))}))
    return ort.InferenceSession(str(path), options, providers=providers)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def load(folder, light):
    with Image.open(folder / light["cutout"]["photo"]) as im:
        im = im.convert("RGB")
        x0, y0, x1, y1 = light["cutout"].get("crop", (0, 0, 100, 100))
        box = [round(v * s / 100) for v, s in zip((x0, y0, x1, y1), im.size * 2)]
        rgb = np.asarray(im.crop(box), np.float32) / 255
    if "canopy" in light["cutout"]:
        rgb, extra = hang(folder, rgb, light["cutout"]["canopy"])
        y0, y1 = -100 * extra, 100
    sx, sy = 100 / (x1 - x0), 100 / (y1 - y0)
    point = lambda x, y: ((x - x0) * sx / 100, (y - y0) * sy / 100)
    shades = [(*point(a, b), *point(c, d)) for a, b, c, d in light["cutout"]["shades"]]
    return rgb, point(*light["cutout"]["mount"]), shades


def hang(folder, rgb, canopy):
    """Finishes a chain that the photo cuts off: repeats its own links, then adds the ceiling cup from
    another photo of the same chandelier frame. Returns the taller photo and how much was added."""
    h, w = rgb.shape[:2]
    a, b = round(0.46 * w), round(0.54 * w)
    chain = 1 - rgb[:, a:b].min(2)
    span = round(canopy["chain"] * h / 100)  # how far down the chain runs in this photo
    least = round(0.03 * h)
    miss = [np.abs(chain[: span - k] - chain[k:span]).mean() for k in range(least, span // 2 + 1)]
    period = least + int(np.argmin(miss))
    link = rgb[:period, a:b]
    x0, y0, x1, y1 = canopy["box"]
    with Image.open(folder / canopy["photo"]) as im:
        W, H = im.size
        cup = im.convert("RGB").crop([round(v) for v in (x0 * W / 100, y0 * H / 100, x1 * W / 100, y1 * H / 100)])
        cup = cup.resize((round(cup.width * canopy["scale"] * w / W), round(cup.height * canopy["scale"] * w / W)), Image.LANCZOS)
    cup = np.asarray(cup, np.float32) / 255
    times = canopy["links"]
    top = np.ones((cup.shape[0] + times * period, w, 3), np.float32)
    left = (a + b) // 2 - cup.shape[1] // 2
    top[: cup.shape[0], left:left + cup.shape[1]] = cup
    top[cup.shape[0]:, a:b] = np.tile(link, (times, 1, 1))
    return np.concatenate([top, rgb]), top.shape[0] / h


def square(rgb, size):
    """Fits a photo in a square, repeating its edge pixels in the space left over."""
    h, w = rgb.shape[:2]
    k = size / max(h, w)
    nh, nw = round(h * k), round(w * k)
    small = cv2.resize(rgb, (nw, nh), interpolation=cv2.INTER_AREA)
    return cv2.copyMakeBorder(small, 0, size - nh, 0, size - nw, cv2.BORDER_REPLICATE), nh, nw


def find_alpha(session, rgb):
    img, nh, nw = square(rgb, 1024)
    out = session.run(None, {session.get_inputs()[0].name: (img - 0.5).transpose(2, 0, 1)[None]})[0][0, 0]
    out = out[:nh, :nw]
    out = (out - out.min()) / (out.max() - out.min() + 1e-6)
    return cv2.resize(out, rgb.shape[1::-1], interpolation=cv2.INTER_CUBIC).clip(0, 1)


def find_depth(session, rgb):
    img, nh, nw = square(rgb, 518)
    img = (img - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    kind = np.float16 if "float16" in session.get_inputs()[0].type else np.float32
    out = session.run(None, {"pixel_values": img.transpose(2, 0, 1)[None].astype(kind)})[0][0]
    return cv2.resize(out.astype(np.float32)[: round(nh), : round(nw)], rgb.shape[1::-1], interpolation=cv2.INTER_CUBIC)


def half_width(glass, t):
    """Half a shade's width at a height (0 top, 1 bottom), as a share of its box. All but the cones narrow
    to their holder, so the box's lower corners are wall or brass."""
    if glass == "opal-cone":
        return 0.36 + 0.16 * t
    if glass == "opal-bell":
        return 0.52 - 0.17 * smooth(0, 0.7, t)
    return 0.52 - 0.24 * np.clip((t - 0.66) / 0.34, 0, 1) ** 1.8


def shade_mask(shape, shades, alpha, chandelier, glass):
    h, w = shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x + 0.5) / w, (y + 0.5) / h
    mask = np.zeros(shape, np.float32)
    f = 0.008
    for x0, y0, x1, y1 in shades:
        half = half_width(glass, np.clip((y - y0) / (y1 - y0), 0, 1))
        side = np.abs(x - (x0 + x1) / 2) / (x1 - x0)
        mask = np.maximum(mask, smooth(half + 0.02, half - 0.02, side) * smooth(y0 - f, y0 + f, y) * smooth(y1 + f, y1 - f, y))
    if chandelier:  # the brass stem passes in front of the middle glass
        cx = (shades[2][0] + shades[2][2]) / 2
        mask *= smooth(0.018, 0.026, np.abs(x - cx))
    return mask * alpha


def cut_out(rgb, alpha, shades, light):
    """Cleans the model's outline up. Most photos have a white background, which makes this exact."""
    h, w = alpha.shape
    corners = np.concatenate([rgb[:12, :12].reshape(-1, 3), rgb[:12, -12:].reshape(-1, 3)])
    white = corners.min() > 0.93
    alpha = smooth(0.08, 0.9, alpha)
    glass = shade_mask((h, w), shades, np.ones_like(alpha), False, light["glass"])
    if white:
        low, high = rgb.min(2), rgb.max(2)
        # Brass is never pale and grey, so that can only be background, or its shadow on the background.
        brass = np.maximum(smooth(0.10, 0.26, 1 - high), smooth(0.13, 0.30, high - low))
        solid = np.maximum(alpha, smooth(0.25, 0.45, 1 - high) * (cv2.dilate(alpha, np.ones((25, 25))) > 0.5))
        if light["design"].endswith("chandelier"):  # pale glass at the back is easily missed; its warm tint gives it away
            alpha = np.maximum(alpha, glass * np.maximum(smooth(0.02, 0.05, high - low), smooth(0.03, 0.07, 1 - high)))
        alpha = glass * alpha + (1 - glass) * np.minimum(solid, brass)
    # Glass has no holes in it.
    body = (alpha > 0.5).astype(np.uint8)
    contours, _ = cv2.findContours(body, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    filled = np.zeros_like(body)
    cv2.drawContours(filled, contours, -1, 1, -1)
    inside = cv2.GaussianBlur(cv2.erode(filled, np.ones((3, 3))).astype(np.float32), (0, 0), 1)
    alpha = np.maximum(alpha, inside * glass)
    if white and not light["glass"].startswith(("opal", "quilted", "etched", "champagne", "clear", "smoke")):
        # Backdrop caught between a coloured glass and its bracket: solid white, wider than any grout line.
        gap = cv2.morphologyEx((low > 0.93).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7)))
        y = (np.arange(h, dtype=np.float32)[:, None] + 0.5) / h
        lower = np.zeros_like(alpha)
        for _, y0, _, y1 in shades:
            lower = np.maximum(lower, (y > y0 + 0.6 * (y1 - y0)) * 1.0)
        gap = cv2.GaussianBlur(cv2.dilate(gap, np.ones((5, 5))).astype(np.float32), (0, 0), 1)
        alpha = alpha * (1 - gap * lower)
    # Drop specks that aren't joined to the lamp.
    count, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.15).astype(np.uint8), connectivity=8)
    if count > 2:
        keep = np.where(stats[1:, cv2.CC_STAT_AREA] > 0.004 * h * w)[0] + 1
        alpha = alpha * np.isin(labels, keep)
    colour = rgb
    solid_alpha = alpha.copy()
    if white:
        clear = SEE_THROUGH.get(light["glass"], 0)
        if clear:
            alpha = alpha * (1 - glass * clear * rgb.min(2) ** 1.5)
        # Take the white backdrop out of the see-through pixels, or they'd carry a pale fringe.
        a = np.maximum(alpha, 0.05)[..., None]
        colour = np.clip((rgb - (1 - a)) / a, 0, 1)
    # Spread the lamp's own colour outwards so scaling never pulls the background back in.
    known = (solid_alpha > 0.85).astype(np.uint8)
    _, near = cv2.distanceTransformWithLabels(1 - known, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(known)
    lookup = np.zeros((near.max() + 1, 3), np.float32)
    lookup[near[ys, xs]] = colour[ys, xs]
    edge = (smooth(0.15, 0.85, solid_alpha) if not white else smooth(0.05, 0.6, solid_alpha))[..., None]
    return colour * edge + lookup[near] * (1 - edge), alpha, solid_alpha


def light_colour(rgb, glass):
    """The colour the glass throws on the wall: mostly warm white, tinted by the glass."""
    linear = rgb ** 2.2
    weight = glass * (0.2 + linear.max(2))
    tint = (linear * weight[..., None]).sum((0, 1)) / weight.sum()
    tint = tint / tint.max()
    mix = 0.6 * WARM + 0.4 * tint * np.array([1, 0.92, 0.8])
    return [round(float(v), 3) for v in mix / mix.max()]


def brass_colour(rgb, alpha, glass, reference=(0.20, 0.135, 0.062)):
    """Some lights are a darker antique, some more golden: this light's own shade of the usual brass."""
    mean = (rgb[(alpha > 0.98) & (glass < 0.03)] ** 2.2).mean(0)
    k = np.clip(mean / reference, 0.62, 1.7) ** 0.7
    return [round(float(v), 3) for v in np.clip(k / 1.35, 0.45, 1)]


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    folder = Path(sys.argv[1])
    lights = json.loads(LIGHTS.read_text("utf8"))
    wanted = set(sys.argv[2:])
    colours = json.loads(COLOURS.read_text("utf8")) if COLOURS.exists() else {}
    session = model("isnet.onnx")
    for light in lights:
        slug = name(light)
        if wanted and slug not in wanted:
            continue
        rgb, _, shades = load(folder, light)
        colour, alpha, solid = cut_out(rgb, find_alpha(session, rgb), shades, light)
        glass = shade_mask(alpha.shape, shades, solid, light["design"].endswith("chandelier"), light["glass"])
        colours[slug] = {"light": light_colour(colour, glass), "brass": brass_colour(colour, alpha, glass)}

        ys, xs = np.nonzero(solid > 0.3)
        box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        a = alpha[box][..., None]
        k = THUMB / max(a.shape)
        # Shrink with the outline applied, so background colour never bleeds in.
        small = cv2.resize(np.dstack([colour[box] * a, a]), None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        small[..., :3] /= np.maximum(small[..., 3:], 1e-3)
        target = OUT / slug / "thumb.webp"
        target.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray((small.clip(0, 1) * 255).round().astype(np.uint8)).save(target, quality=80, method=6)
        print(slug, flush=True)
    order = [name(l) for l in lights if name(l) in colours]
    COLOURS.write_text("{\n" + ",\n".join(f'  "{s}": {json.dumps(colours[s])}' for s in order) + "\n}\n", "utf8", newline="\n")


if __name__ == "__main__":
    main()
