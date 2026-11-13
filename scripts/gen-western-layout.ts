// Generates the second western layout: the land split among the 49
// territories with no gaps. Each territory keeps its marker point; every bit
// of land goes to the nearest marker (with a little noise so borders wander
// like real ones), up to a reach beyond which the land stays the great
// mountain ranges. The maze city is the ring around the pit. Writes
// src/graphics/western-layout-v2.ts (shapes and who borders whom).
//   npx tsx scripts/gen-western-layout.ts
import { writeFileSync } from 'node:fs';
import { WESTERN_SPACE } from '../src/regional/western-space.ts';
import { landRects } from '../src/graphics/western-land-mask.ts';
import { MAZE_CITY_TERRITORY } from '../src/regional/maze-city.ts';

const W = 915;
const H = 975;
const CELL = 3;
const GW = Math.ceil(W / CELL);
const GH = Math.ceil(H / CELL);
const PIT = { x: 452, y: 467 };
const PIT_HOLE = 9.5;
const CITY_R = 18;
/** Beyond this from every marker, land is mountains. */
const REACH = 105;

type P = [number, number];

// ---- land ----
const land = new Uint8Array(GW * GH);
for (const [x0, y0, x1, y1] of landRects()) {
  for (let y = Math.floor(y0 / CELL); y < Math.ceil(y1 / CELL); y++) for (let x = Math.floor(x0 / CELL); x < Math.ceil(x1 / CELL); x++) {
    if (x >= 0 && y >= 0 && x < GW && y < GH) land[y * GW + x] = 1;
  }
}
// The old territory shapes are land too (some reach past the painted coast).
const oldPolys = WESTERN_SPACE.territories.map(t => t.polygon as P[]);
const inside = (x: number, y: number, p: P[]): boolean => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  if (land[y * GW + x]) continue;
  const cx = x * CELL + CELL / 2;
  const cy = y * CELL + CELL / 2;
  if (oldPolys.some(p => inside(cx, cy, p))) land[y * GW + x] = 1;
}

// ---- smooth noise, so borders wander ----
const hash = (x: number, y: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const noise = (x: number, y: number, scale: number, salt: number): number => {
  const gx = x / scale;
  const gy = y / scale;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = smooth(gx - x0);
  const fy = smooth(gy - y0);
  const v = (a: number, b: number) => hash(a + salt * 1013, b - salt * 7919);
  const top = v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx;
  const bot = v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + bot * fy;
};

// ---- markers ----
const seeds = WESTERN_SPACE.territories
  .filter(t => t.id !== MAZE_CITY_TERRITORY)
  .map(t => ({ id: t.id, x: (t.labelPoint as P)[0], y: (t.labelPoint as P)[1] }));
const ids = [...seeds.map(s => s.id), MAZE_CITY_TERRITORY];
const index = new Map(ids.map((id, i) => [id, i + 1]));
const CITY = index.get(MAZE_CITY_TERRITORY)!;

// ---- owners ----
const owner = new Int32Array(GW * GH);
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  const k = y * GW + x;
  if (!land[k]) continue;
  const cx = x * CELL + CELL / 2;
  const cy = y * CELL + CELL / 2;
  const toPit = Math.hypot(cx - PIT.x, cy - PIT.y);
  if (toPit < PIT_HOLE) continue;
  if (toPit < CITY_R) { owner[k] = CITY; continue; }
  // Distorted distance: the noise bends the borders without moving the markers.
  const wx = cx + (noise(cx, cy, 55, 1) - 0.5) * 34 + (noise(cx, cy, 18, 3) - 0.5) * 8;
  const wy = cy + (noise(cx, cy, 55, 2) - 0.5) * 34 + (noise(cx, cy, 18, 4) - 0.5) * 8;
  let best = 0;
  let bd = Infinity;
  for (const s of seeds) {
    const d = Math.hypot(wx - s.x, wy - s.y);
    if (d < bd) { bd = d; best = index.get(s.id)!; }
  }
  // Near the pit everyone reaches in; elsewhere far land stays mountains.
  if (bd > REACH && toPit > 140) continue;
  owner[k] = best;
}

// ---- pizza slices: near the pit, ground goes by direction ----
// Every territory whose land comes near the pit gets a wedge running up to the city's ring,
// in the direction where its land comes closest, so all of them meet at the pit.
const SLICE_R = 115;
const nearest = new Map<number, { d: number; ang: number }>();
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  const o = owner[y * GW + x];
  if (!o || o === CITY) continue;
  const cx = x * CELL + CELL / 2;
  const cy = y * CELL + CELL / 2;
  const d = Math.hypot(cx - PIT.x, cy - PIT.y);
  const cur = nearest.get(o);
  if (!cur || d < cur.d) nearest.set(o, { d, ang: Math.atan2(cy - PIT.y, cx - PIT.x) });
}
const rimSeeds = [...nearest].filter(([, v]) => v.d < SLICE_R + 15).map(([o, v]) => ({ o, ang: v.ang }));
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  const k = y * GW + x;
  if (!owner[k] || owner[k] === CITY) continue;
  const cx = x * CELL + CELL / 2;
  const cy = y * CELL + CELL / 2;
  const toPit = Math.hypot(cx - PIT.x, cy - PIT.y);
  if (toPit > SLICE_R) continue;
  // Bend the slice edges a little, more so further out.
  const ang = Math.atan2(cy - PIT.y, cx - PIT.x) + (noise(cx, cy, 40, 7) - 0.5) * 0.35 * (toPit / SLICE_R);
  let best = owner[k];
  let bd = Infinity;
  for (const r of rimSeeds) {
    let diff = Math.abs(ang - r.ang);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff < bd) { bd = diff; best = r.o; }
  }
  // Blend into the open-country split: only the inner part is purely by direction.
  if (toPit > SLICE_R * 0.75 && owner[k] !== best && noise(cx, cy, 25, 9) < (toPit - SLICE_R * 0.75) / (SLICE_R * 0.25)) continue;
  owner[k] = best;
}

// ---- keep each territory in one piece ----
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
for (let pass = 0; pass < 4; pass++) {
  const comp = new Int32Array(GW * GH).fill(-1);
  const sizes: number[] = [];
  const compOwner: number[] = [];
  for (let k = 0; k < GW * GH; k++) {
    if (!owner[k] || comp[k] >= 0) continue;
    const c = sizes.length;
    const stack = [k];
    comp[k] = c;
    let n = 0;
    while (stack.length) {
      const q = stack.pop()!;
      n++;
      const qx = q % GW;
      const qy = (q / GW) | 0;
      for (const [dx, dy] of N4) {
        const nx = qx + dx;
        const ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const nk = ny * GW + nx;
        if (comp[nk] < 0 && owner[nk] === owner[k]) { comp[nk] = c; stack.push(nk); }
      }
    }
    sizes.push(n);
    compOwner.push(owner[k]);
  }
  const biggest = new Map<number, number>();
  sizes.forEach((n, c) => { const o = compOwner[c]; if (!biggest.has(o) || n > sizes[biggest.get(o)!]) biggest.set(o, c); });
  let moved = 0;
  for (let k = 0; k < GW * GH; k++) {
    if (!owner[k] || biggest.get(owner[k]) === comp[k]) continue;
    // A stray piece joins whoever surrounds it most.
    const votes = new Map<number, number>();
    const qx = k % GW;
    const qy = (k / GW) | 0;
    for (const [dx, dy] of N4) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const o = owner[ny * GW + nx];
      if (o && o !== owner[k]) votes.set(o, (votes.get(o) ?? 0) + 1);
    }
    const top = [...votes].sort((a, b) => b[1] - a[1])[0];
    owner[k] = top ? top[0] : 0;
    moved++;
  }
  if (!moved) break;
}

// ---- who borders whom ----
const shared = new Map<string, number>();
for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
  const a = owner[y * GW + x];
  if (!a) continue;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= GW || ny >= GH) continue;
    const b = owner[ny * GW + nx];
    if (!b || b === a) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    shared.set(key, (shared.get(key) ?? 0) + 1);
  }
}
const adjacency: Record<string, string[]> = Object.fromEntries(ids.map(id => [id, []]));
for (const [key, n] of shared) {
  const [a, b] = key.split('|').map(Number);
  // The city touches whoever reaches its ring; elsewhere a border must be a real stretch.
  if (n < (a === CITY || b === CITY ? 2 : 6)) continue;
  adjacency[ids[a - 1]].push(ids[b - 1]);
  adjacency[ids[b - 1]].push(ids[a - 1]);
}
for (const id of ids) adjacency[id].sort();

// ---- outlines ----
/** The outer boundary of one territory: walk the cell edges with the territory on the left. */
const outline = (o: number): P[] => {
  const edges = new Map<string, P>();
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < GW && y < GH ? owner[y * GW + x] : 0);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (at(x, y) !== o) continue;
    if (at(x, y - 1) !== o) edges.set(`${x},${y}`, [x + 1, y]);
    if (at(x + 1, y) !== o) edges.set(`${x + 1},${y}`, [x + 1, y + 1]);
    if (at(x, y + 1) !== o) edges.set(`${x + 1},${y + 1}`, [x, y + 1]);
    if (at(x - 1, y) !== o) edges.set(`${x},${y + 1}`, [x, y]);
  }
  // Several edges can leave one corner where two cells touch diagonally; keep a list per corner.
  const out = new Map<string, P[]>();
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (at(x, y) !== o) continue;
    const add = (from: P, to: P) => { const k = from.join(','); out.set(k, [...(out.get(k) ?? []), to]); };
    if (at(x, y - 1) !== o) add([x, y], [x + 1, y]);
    if (at(x + 1, y) !== o) add([x + 1, y], [x + 1, y + 1]);
    if (at(x, y + 1) !== o) add([x + 1, y + 1], [x, y + 1]);
    if (at(x - 1, y) !== o) add([x, y + 1], [x, y]);
  }
  void edges;
  const loops: P[][] = [];
  while (out.size) {
    const [startKey, list] = out.entries().next().value as [string, P[]];
    const start = startKey.split(',').map(Number) as P;
    const loop: P[] = [start];
    let cur = list.shift()!;
    if (!list.length) out.delete(startKey);
    for (let guard = 0; guard < 200000; guard++) {
      if (cur[0] === start[0] && cur[1] === start[1]) break;
      loop.push(cur);
      const k = cur.join(',');
      const nexts = out.get(k);
      if (!nexts?.length) break;
      cur = nexts.shift()!;
      if (!nexts.length) out.delete(k);
    }
    loops.push(loop);
  }
  return loops.sort((a, b) => b.length - a.length)[0] ?? [];
};

/** Douglas-Peucker: drop points that do not bend the line. */
const simplify = (pts: P[], tol: number): P[] => {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1;
    let fd = tol;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > fd) { fd = d; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
};

/** One round of corner cutting, so the cell staircase reads as a drawn line. */
const chaikin = (pts: P[]): P[] => pts.flatMap((p, i) => {
  const q = pts[(i + 1) % pts.length];
  return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]] as P[];
});

const polygons: Record<string, string> = {};
for (const id of ids) {
  if (id === MAZE_CITY_TERRITORY) {
    // The city is the ring; its shape for borders and clicks is the outer circle.
    const r = CITY_R;
    polygons[id] = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      return `${(PIT.x + Math.cos(a) * r).toFixed(1)},${(PIT.y + Math.sin(a) * r).toFixed(1)}`;
    }).join(' ');
    continue;
  }
  const raw = outline(index.get(id)!).map(([x, y]) => [x * CELL, y * CELL] as P);
  const pts = chaikin(simplify(raw, 1.6));
  polygons[id] = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

const counts = ids.map(id => adjacency[id].length);
console.log(`territories ${ids.length} · neighbours min ${Math.min(...counts)} max ${Math.max(...counts)} · city borders ${adjacency[MAZE_CITY_TERRITORY].length}`);
const lonely = ids.filter(id => adjacency[id].length === 0);
if (lonely.length) console.log('NO NEIGHBOURS:', lonely.join(', '));

writeFileSync('src/graphics/western-layout-v2.ts', `// Generated by scripts/gen-western-layout.ts — do not edit by hand.
// The western land split among the territories with no gaps (shapes as SVG
// point lists in board units), and who borders whom on that map.
export const WESTERN_V2_POLYGONS: Record<string, string> = ${JSON.stringify(polygons, null, 0)};
export const WESTERN_V2_ADJACENCY: Record<string, string[]> = ${JSON.stringify(adjacency, null, 0)};
/** The maze city's ring on this layout. */
export const WESTERN_V2_CITY_RADIUS = ${CITY_R};
`);
console.log('wrote src/graphics/western-layout-v2.ts');
