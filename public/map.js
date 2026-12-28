// SPDX-License-Identifier: Apache-2.0
// The shaded world under the cascade. Pictures come in three sizes, cut into tiles by tools/world.py, and only the
// ones on screen are loaded. Close up, coasts and borders are drawn as lines so they stay sharp.
import { WORLD } from "./layout.js";
import { svg } from "./ui.js";

const SPAN = [6144, 1024, 512]; // map units covered by one tile at each size
const NAMES = [0, 2, 4]; // how many ranks of country name to show at each size

export function createMap() {
  const layers = SPAN.map(() => svg("g", {}));
  const lines = svg("g", {});
  const names = svg("g", {});
  const root = svg("g", {}, svg("g", { class: "relief" }, ...layers), lines, names);
  const tiles = new Map();
  let outlines = null,
    timer = 0,
    last = 0,
    now = null;
  tile(0, 0, 0);

  function tile(level, col, row) {
    const key = `${level}-${col}-${row}`;
    let e = tiles.get(key);
    if (e) return e;
    const size = SPAN[level];
    // A little over size, so no seam shows between neighbours.
    const over = level ? size / 1024 : 0;
    e = svg("image", { href: `/data/map/${key}.webp`, x: WORLD.x + col * size, y: WORLD.y + row * size, width: size + over, height: (level ? size : WORLD.height) + over, preserveAspectRatio: "none" });
    // One that fails counts as arrived, so it never holds up the rest.
    for (const done of ["load", "error"]) e.addEventListener(done, () => ((e.ready = true), update()));
    tiles.set(key, e);
    layers[level].append(e);
    return e;
  }

  function update() {
    if (!now) return;
    const [box, scale] = now;
    const [x0, y0, x1, y1] = box;
    const sharp = scale * Math.min(2, devicePixelRatio || 1);
    const level = sharp < 0.42 ? 0 : sharp < 1.25 ? 1 : 2;
    const size = SPAN[level];
    const keep = new Set([tiles.get("0-0-0")]);
    if (level) {
      const cols = [Math.max(0, Math.floor((x0 - WORLD.x) / size)), Math.min(WORLD.width / size - 1, Math.floor((x1 - WORLD.x) / size))];
      const rows = [Math.max(0, Math.floor((y0 - WORLD.y) / size)), Math.min(WORLD.height / size - 1, Math.floor((y1 - WORLD.y) / size))];
      for (let r = rows[0]; r <= rows[1]; r++) for (let c = cols[0]; c <= cols[1]; c++) keep.add(tile(level, c, r));
    }
    // The size before stays until this one has arrived.
    if ([...keep].every((e) => e.ready))
      for (const [key, e] of tiles)
        if (!keep.has(e)) {
          e.remove();
          tiles.delete(key);
        }
    if (level && !outlines) {
      outlines = { coast: [], border: [], names: [] };
      fetch("/data/map/outlines.json")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((data) => ((outlines = data), update()))
        .catch(() => {});
    }
    const seen = (l) => l[0] < x1 && l[2] > x0 && l[1] < y1 && l[3] > y0;
    show(lines, level === 2 && outlines ? ["border", "coast"].flatMap((k) => outlines[k].filter(seen).map((l) => [l, k])) : [], ([l, k]) => svg("path", { d: l[4], class: `${k}-far` }));
    show(
      names,
      outlines ? outlines.names.filter(([x, y, rank]) => rank <= NAMES[level] && x > x0 && x < x1 && y > y0 && y < y1).map((n) => [n]) : [],
      ([[x, y, , name]]) => svg("text", { x, y, class: "country-name", "text-anchor": "middle" }, name),
    );
  }

  // Keep what is already drawn, add what came into view, drop the rest.
  const drawn = new Map();
  function show(group, items, make) {
    const want = new Set(items.map(([item]) => item));
    for (const [item, e] of drawn)
      if (e.parentNode === group && !want.has(item)) {
        e.remove();
        drawn.delete(item);
      }
    const fresh = items.filter(([item]) => !drawn.has(item)).map((i) => [i[0], make(i)]);
    for (const [item, e] of fresh) drawn.set(item, e);
    group.append(...fresh.map(([, e]) => e));
  }

  return {
    root,
    /** Show the part of the world in `box` (map units) at `scale` screen pixels to a unit. */
    draw(box, scale) {
      now = [box, scale];
      clearTimeout(timer);
      const wait = 120 - (performance.now() - last);
      const go = () => {
        last = performance.now();
        update();
      };
      wait > 0 ? (timer = setTimeout(go, wait)) : go();
    },
  };
}
