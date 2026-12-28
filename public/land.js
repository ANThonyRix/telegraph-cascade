// SPDX-License-Identifier: Apache-2.0
// Is a point of the map on land? Australia by its own coastline, the rest of the world on a coarser grid.
import { coast } from "./data/coast.js";
import { CELL, runs } from "./data/land.js";

/** The drawn world, from Iceland east to Greenland, as cut by tools/world.py: the Americas are right of Australia. */
export const WORLD = { x: -2272, y: -1640, width: 6144, height: 3072 };
const cols = WORLD.width / CELL;
let grid = null;
function abroad([x, y]) {
  if (!grid) {
    grid = new Uint8Array(cols * (WORLD.height / CELL));
    let [at, land] = [0, 0];
    for (const n of runs.split(" ").map((s) => parseInt(s, 36))) {
      if (land) grid.fill(1, at, at + n);
      at += n;
      land ^= 1;
    }
  }
  const [c, r] = [Math.floor((x - WORLD.x) / CELL), Math.floor((y - WORLD.y) / CELL)];
  return c >= 0 && c < cols && !!grid[r * cols + c];
}

// Australia on a fine grid, filled once from its coastline: this is asked thousands of times for one map.
const FINE = 1.5;
const [WIDE, HIGH] = [540, 480];
let home = null;
function fill() {
  home = new Uint8Array(WIDE * HIGH);
  for (const ring of coast.split("M").filter(Boolean)) {
    const points = ring.replace("Z", "").trim().split(" ").map((p) => p.split(",").map(Number));
    const rows = new Map();
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [[ax, ay], [bx, by]] = [points[i], points[j]];
      for (let r = Math.ceil(Math.min(ay, by) / FINE - 0.5); r < Math.ceil(Math.max(ay, by) / FINE - 0.5); r++) {
        if (!rows.has(r)) rows.set(r, []);
        rows.get(r).push(ax + (((r + 0.5) * FINE - ay) / (by - ay)) * (bx - ax));
      }
    }
    for (const [r, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) home.fill(1, r * WIDE + Math.ceil(xs[i] / FINE - 0.5), r * WIDE + Math.ceil(xs[i + 1] / FINE - 0.5));
    }
  }
}
function australia([x, y]) {
  if (!home) fill();
  const [c, r] = [Math.floor(x / FINE), Math.floor(y / FINE)];
  return c >= 0 && c < WIDE && r >= 0 && r < HIGH && !!home[r * WIDE + c];
}
export const onLand = (p) => australia(p) || abroad(p);

/** The point itself when it is on land, else the nearest land found around it. */
export function ashore(p, reach = 240) {
  if (onLand(p)) return p;
  for (let r = 3; r <= reach; r += 3)
    for (let k = 0, n = Math.max(12, Math.round(r / 2)); k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const q = [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)];
      if (onLand(q)) return q;
    }
  return p;
}
