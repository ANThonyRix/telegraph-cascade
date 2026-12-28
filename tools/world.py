# SPDX-License-Identifier: Apache-2.0
"""Shade the whole world the way tools/atlas.py first shaded Australia, from Natural Earth public-domain 1:50m layers.

Pass a directory containing SR_50M.zip and ne_50m_{land,admin_0_boundary_lines_land,admin_0_countries}.geojson.
Writes public/data/map/: tiles at three sizes, so a page loads only what is on screen, and outlines.json.
"""
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter

Image.MAX_IMAGE_PIXELS = None
root = Path(sys.argv[1]) if len(sys.argv) > 1 else None
out = Path('public/data/map')
# Map units, as in public/layout.js. The world starts just west of Iceland and ends just east of Greenland, so the
# Americas are to the right of Australia and no continent is cut.
X0, Y0, COLS, ROWS, SIDE = -2272, -1640, 12, 6, 512
WEST = X0 / 16.2 + 110
MARGIN = 320  # pixels, two to a map unit


def xy(p, shift=0):
    return (p[0] + shift - 110) * 16.2, (-p[1] - 7) * 18


def shifts(points):
    lons = [p[0] for p in points]
    if max(lons) - min(lons) > 350:
        return (0, 360)
    return (360,) if sum(lons) / len(lons) < WEST else (0,)


def features(name):
    return json.loads((root / f'ne_50m_{name}.geojson').read_text(encoding='utf8'))['features']


def land():
    for f in features('land'):
        g = f['geometry']
        for poly in g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]:
            for shift in shifts(poly[0]):
                yield [([xy(p, shift) for p in ring], ring) for ring in poly]


def lines():
    """Coast and border lines, without the straight edges where the source cuts land at the date line and the pole."""
    cut = lambda p: abs(p[0]) > 179.99 or p[1] < -89.9
    for poly in land():
        # Australia's own coast is in coast.js.
        if all(0 < x < 810 and 0 < y < 720 for x, y in poly[0][0]):
            continue
        for points, ring in poly:
            run = [points[0]]
            for i in range(1, len(points)):
                if cut(ring[i - 1]) and cut(ring[i]):
                    if len(run) > 1:
                        yield 'coast', run
                    run = []
                run.append(points[i])
            if len(run) > 1:
                yield 'coast', run
    for f in features('admin_0_boundary_lines_land'):
        g = f['geometry']
        for line in g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]:
            yield 'border', [xy(p, shifts(line)[0]) for p in line]


def noise(px, py, size):
    """Grain that is the same wherever a tile is cut."""
    B = 512
    field = np.empty((size, size), np.float32)
    for by in range(py // B, (py + size - 1) // B + 1):
        for bx in range(px // B, (px + size - 1) // B + 1):
            block = np.random.default_rng([117, bx + 99, by + 99]).normal(size=(B, B)).astype(np.float32)
            x0, y0 = max(px, bx * B), max(py, by * B)
            x1, y1 = min(px + size, bx * B + B), min(py + size, by * B + B)
            field[y0 - py:y1 - py, x0 - px:x1 - px] = block[y0 - by * B:y1 - by * B, x0 - bx * B:x1 - bx * B]
    return sum(gaussian_filter(field, s) * a * s for s, a in [(1, 1), (8, 2), (36, 2)])


relief = polygons = None


def begin(directory):
    global root, relief, polygons
    root = Path(directory)
    with ZipFile(root / 'SR_50M.zip') as z:
        relief = np.array(Image.open(io.BytesIO(z.read('SR_50M.tif'))))
    polygons = []
    for poly in land():
        xs, ys = zip(*poly[0][0])
        polygons.append(((min(xs), min(ys), max(xs), max(ys)), [points for points, _ in poly]))


def tile(at):
    col, row = at
    size = SIDE * 2 + MARGIN * 2
    px, py = col * SIDE * 2 - MARGIN, row * SIDE * 2 - MARGIN
    ux, uy = X0 + px / 2, Y0 + py / 2
    mask = Image.new('L', (size, size))
    draw = ImageDraw.Draw(mask)
    for (x0, y0, x1, y1), rings in polygons:
        if x1 < ux or y1 < uy or x0 > ux + size / 2 or y0 > uy + size / 2:
            continue
        for i, ring in enumerate(rings):
            draw.polygon([((x - ux) * 2, (y - uy) * 2) for x, y in ring], 0 if i else 255)
    # The same patch of the shaded relief, 30 pixels to a degree, wrapped at the date line.
    left, right = ((ux / 16.2 + 110 + 180) * 30, ((ux + size / 2) / 16.2 + 110 + 180) * 30)
    top, bottom = ((uy / 18 + 7 + 90) * 30, ((uy + size / 2) / 18 + 7 + 90) * 30)
    c0, r0 = int(np.floor(left)) - 4, int(np.floor(top)) - 4
    cols = np.arange(c0, int(np.ceil(right)) + 4) % relief.shape[1]
    rows = np.clip(np.arange(r0, int(np.ceil(bottom)) + 4), 0, relief.shape[0] - 1)
    patch = Image.fromarray(relief[np.ix_(rows, cols)]).resize((size, size), Image.Resampling.BICUBIC, box=(left - c0, top - r0, right - c0, bottom - r0))
    terrain = np.asarray(patch, np.float32) - 206
    ground = np.array(mask) > 0
    far = np.float32(9999)
    depth = distance_transform_edt(~ground).astype(np.float32) if ground.any() else np.full(ground.shape, far)
    shore = distance_transform_edt(ground).astype(np.float32) if not ground.all() else np.full(ground.shape, far)
    grain = noise(px, py, size)
    contours = gaussian_filter(np.minimum(depth, 2000), 7) + grain * 1.3
    shelf = np.exp(-depth / 53)
    rings = np.maximum(0, np.cos(contours / 4)) ** 9 * shelf
    height = np.clip(terrain, -30, 22) * .73 + np.clip(gaussian_filter(terrain, 3), -18, 18) * 1.2 + grain
    shade = np.exp(-shore / 22)
    k = slice(MARGIN, -MARGIN)
    rgb = np.stack([np.where(ground, (base + height * m + shade * g) * .92 + tint * .08, sea + shelf * s + rings * 30 + grain * .7)[k, k]
                    for sea, base, m, g, s, tint in [(6, 26, .98, 7, 4, 25), (18, 57, 1.48, 21, 32, 59), (32, 77, 1.68, 24, 38, 82)]], axis=2)
    rgb = rgb * .9 + np.array([8, 14, 24]) * .1
    # The world fades out at its outer edge.
    gx = (np.arange(SIDE * 2) + col * SIDE * 2) / 2
    gy = (np.arange(SIDE * 2) + row * SIDE * 2) / 2
    ease = lambda v, length, fade: np.clip(np.minimum(v, length - v) / fade, 0, 1)
    alpha = np.minimum.outer(ease(gy, ROWS * SIDE, 130), np.ones(SIDE * 2)) * ease(gx, COLS * SIDE, 90)
    picture = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype('uint8'), 'RGBA')
    if alpha.min() == 1:
        picture = picture.convert('RGB')
    picture.save(out / f'2-{col}-{row}.webp', quality=88, method=6)
    return at, np.asarray(picture.convert('RGBA').resize((SIDE, SIDE), Image.Resampling.LANCZOS))


def save(image, name, quality):
    if image.getextrema()[3][0] == 255:
        image = image.convert('RGB')
    image.save(out / name, quality=quality, method=6)


def main():
    out.mkdir(parents=True, exist_ok=True)
    half = np.empty((ROWS * SIDE, COLS * SIDE, 4), np.uint8)
    with ProcessPoolExecutor(2, initializer=begin, initargs=(str(root),)) as pool:
        for (c, r), small in pool.map(tile, [(c, r) for r in range(ROWS) for c in range(COLS)]):
            half[r * SIDE:(r + 1) * SIDE, c * SIDE:(c + 1) * SIDE] = small
            print(c, r, flush=True)
    outline(half)


def outline(half):
    # Outlines are drawn into the two smaller sizes. Close up, the page draws them itself from outlines.json.
    W, H = COLS * SIDE, ROWS * SIDE
    ink = {'coast': Image.new('L', (W * 2, H * 2)), 'border': Image.new('L', (W * 2, H * 2))}
    chunks = {'coast': [], 'border': []}
    number = lambda v: f'{v:.1f}'.replace('.0', '').replace('-0.', '-.').replace('0.', '.') if abs(v) < 1 else f'{v:.1f}'.replace('.0', '')
    for kind, points in lines():
        ImageDraw.Draw(ink[kind]).line([((x - X0) * 2, (y - Y0) * 2) for x, y in points], 255, 3 if kind == 'coast' else 2)
        for i in range(0, len(points) - 1, 120):
            part = [(round(x, 1), round(y, 1)) for x, y in points[i:i + 121]]
            d = f'M{part[0][0]:g} {part[0][1]:g}l' + ' '.join(f'{number(b[0] - a[0])} {number(b[1] - a[1])}' for a, b in zip(part, part[1:]) if a != b)
            if d.endswith('l'):
                continue
            xs, ys = zip(*part)
            chunks[kind].append([int(min(xs)) - 1, int(min(ys)) - 1, int(max(xs)) + 2, int(max(ys)) + 2, d])
    names = []
    for f in features('admin_0_countries'):
        p = {k.upper(): v for k, v in f['properties'].items()}
        if p['NAME'] in ('Australia', 'Antarctica') or p['LABELRANK'] > 4:
            continue
        x, y = xy((p['LABEL_X'], p['LABEL_Y']), 360 if p['LABEL_X'] < WEST else 0)
        names.append([round(x), round(y), int(p['LABELRANK']), p['NAME']])
    (out / 'outlines.json').write_text(json.dumps({**chunks, 'names': names}, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    base = Image.fromarray(half, 'RGBA')
    alpha = base.getchannel('A')
    for kind, colour, strength in [('border', (111, 157, 176), .4), ('coast', (108, 192, 214), .62)]:
        base.paste(colour, (0, 0), ink[kind].resize((W, H), Image.Resampling.BOX).point(lambda v: int(v * strength)))
    base.putalpha(alpha)
    for r in range(ROWS // 2):
        for c in range(COLS // 2):
            save(base.crop((c * 1024, r * 1024, c * 1024 + 1024, r * 1024 + 1024)), f'1-{c}-{r}.webp', 88)
    save(base.resize((2048, 1024), Image.Resampling.LANCZOS), '0-0-0.webp', 88)


if __name__ == '__main__':
    main()
