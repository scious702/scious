// The drawn base map under the strategic board, in place of the painted
// image: sea, coast and land from the territory shapes, terrain read from each
// territory's name (mountains, forest, hills, farmland, rivers), and the Great
// Maze as LORE.md has it (15-1, 15-2): a vertical pit only a few km across —
// about the size of a walled city — with cracks running out tens of km into
// the land around it. Everything is SVG drawn here; no image assets.

import { landRects } from '../graphics/western-land-mask.ts';
import { MAZE_CITY_TERRITORY } from '../regional/maze-city.ts';

type P = [number, number];

/** Where the pit sits on the western board (the gap the territories leave around it). */
export const PIT = { x: 452, y: 467 };
/** The maze city's ground: a ring only a little wider than the pit. */
export const CITY_R = 14;

const parse = (points: string): P[] => points.trim().split(/\s+/).map(s => s.split(',').map(Number) as P);

const inside = (x: number, y: number, p: P[]): boolean => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** A small seeded generator, so the same board always draws the same. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

type Land = 'mountain' | 'forest' | 'hill' | 'farm' | 'plain';
const landOf = (name: string): Land[] => {
  const out: Land[] = [];
  if (/산록|고원|협곡|광산|산악|고개/.test(name)) out.push('mountain');
  if (/숲|산림|삼림|수림/.test(name)) out.push('forest');
  if (/구릉|변경|경계/.test(name)) out.push('hill');
  if (/곡창|평야|분지|하곡|하류|도시|공화국/.test(name)) out.push('farm');
  if (out.length === 0) out.push('plain');
  return out;
};

/** Points scattered inside a territory, kept off its edges, for terrain marks. */
const scatter = (poly: P[], n: number, r: () => number): P[] => {
  const xs = poly.map(p => p[0]);
  const ys = poly.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const out: P[] = [];
  for (let tries = 0; tries < n * 30 && out.length < n; tries++) {
    const x = x0 + r() * (x1 - x0);
    const y = y0 + r() * (y1 - y0);
    if (!inside(x, y, poly)) continue;
    if (![[-7, 0], [7, 0], [0, -7], [0, 7]].every(([dx, dy]) => inside(x + dx, y + dy, poly))) continue;
    if (out.some(([px, py]) => Math.hypot(px - x, py - y) < 13)) continue;
    out.push([x, y]);
  }
  return out;
};

const mountain = ([x, y]: P, s: number): string =>
  `<path class="t-mtn" d="M${x - 7 * s},${y + 4 * s} L${x},${y - 6 * s} L${x + 7 * s},${y + 4 * s}"/><path class="t-mtn-shade" d="M${x},${y - 6 * s} L${x + 7 * s},${y + 4 * s} L${x + 1 * s},${y + 4 * s} Z"/>`;
const tree = ([x, y]: P): string => `<circle class="t-tree" cx="${x}" cy="${y}" r="3.4"/><path class="t-trunk" d="M${x},${y + 3} v3"/>`;
const hill = ([x, y]: P): string => `<path class="t-hill" d="M${x - 7},${y + 2} Q${x},${y - 6} ${x + 7},${y + 2}"/>`;
const field = ([x, y]: P): string => `<path class="t-field" d="M${x - 6},${y} h12 M${x - 5},${y + 3} h10"/>`;

/** A winding river across the territory, along its longest side. */
const river = (poly: P[], r: () => number): string => {
  let best: [P, P] = [poly[0], poly[1]];
  let far = 0;
  for (const a of poly) for (const b of poly) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > far) { far = d; best = [a, b]; } }
  const [a, b] = best;
  const steps = 6;
  const pts: P[] = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const nx = -(b[1] - a[1]) / far;
    const ny = (b[0] - a[0]) / far;
    const wob = (r() - 0.5) * 18;
    pts.push([a[0] + (b[0] - a[0]) * t + nx * wob, a[1] + (b[1] - a[1]) * t + ny * wob]);
  }
  const keep = pts.filter(p => inside(p[0], p[1], poly));
  if (keep.length < 2) return '';
  return `<polyline class="t-river" points="${keep.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>`;
};

/**
 * Cracks: jagged lines running out from the pit, splitting as they go. One
 * main crack runs into every territory around the pit: that is how each realm
 * reaches the maze (LORE 15-2, 15-4: hoists on the cracks, cave mouths).
 */
const cracks = (angles: number[]): string => {
  const r = rng(0xabcdef);
  const out: string[] = [];
  const branch = (x: number, y: number, angle: number, length: number, width: number, depth: number): void => {
    const pts: P[] = [[x, y]];
    let cx = x;
    let cy = y;
    let a = angle;
    const seg = 9;
    for (let d = 0; d < length; d += seg) {
      a += (r() - 0.5) * 0.7;
      cx += Math.cos(a) * seg;
      cy += Math.sin(a) * seg;
      pts.push([cx, cy]);
      if (depth < 2 && r() < 0.16) branch(cx, cy, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), length * (0.3 + r() * 0.3), width * 0.6, depth + 1);
    }
    out.push(`<polyline class="crack" style="stroke-width:${width.toFixed(2)}" points="${pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>`);
  };
  for (const angle of angles) {
    branch(PIT.x + Math.cos(angle) * CITY_R, PIT.y + Math.sin(angle) * CITY_R, angle, 80 + r() * 60, 2.4, 0);
  }
  // Hairline cracks in between.
  for (let i = 0; i < 6; i++) {
    const angle = r() * Math.PI * 2;
    branch(PIT.x + Math.cos(angle) * CITY_R, PIT.y + Math.sin(angle) * CITY_R, angle, 25 + r() * 35, 1.2, 1);
  }
  return out.join('');
};

/** The pit itself: small, dark, with a ragged rim and a town clinging to its edge. */
const pit = (): string => `
  <ellipse class="pit-glow" cx="${PIT.x}" cy="${PIT.y}" rx="22" ry="18"/>
  <ellipse class="pit-rim" cx="${PIT.x}" cy="${PIT.y}" rx="9.5" ry="8"/>
  <ellipse class="pit-hole" cx="${PIT.x}" cy="${PIT.y + 0.6}" rx="7.2" ry="5.8"/>
  <text class="pit-label" x="${PIT.x}" y="${PIT.y + 24}">대마궁</text>`;

/** Convex hull (monotone chain) of a point set. */
const hull = (pts: P[]): P[] => {
  const ps = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [];
  for (const p of ps) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper: P[] = [];
  for (const p of [...ps].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
};

let cache: { key: string; svg: string } | null = null;

/** The whole base map, drawn once per board. */
export const baseMapSvg = (width: number, height: number, polygons: Record<string, string>, view: { territories: { id: string; name: string }[] }, withPit: boolean): string => {
  const key = `${width}x${height}:${Object.keys(polygons).length}:${withPit}`;
  if (cache?.key === key) return cache.svg;
  const lands = view.territories.filter(t => polygons[t.id]).map(t => ({ t, poly: parse(polygons[t.id]) }));
  const shapes = lands.map(({ poly }) => poly.map(p => p.join(',')).join(' '));
  // The land the territories leave open around the pit: the hull of their nearby corners.
  const near = lands.flatMap(({ poly }) => poly).filter(([x, y]) => Math.hypot(x - PIT.x, y - PIT.y) < 230);
  const basin = withPit && near.length > 2 ? hull(near).map(p => p.join(',')).join(' ') : '';
  const terrain = lands.map(({ t, poly }) => {
    const r = rng(hash(t.id));
    const short = t.name.split(" · ").at(-1) ?? t.name;
    const kinds = landOf(short);
    const marks: string[] = [];
    if (kinds.includes('mountain')) for (const p of scatter(poly, 7, r)) marks.push(mountain(p, 0.9 + r() * 0.5));
    if (kinds.includes('forest')) for (const p of scatter(poly, 9, r)) marks.push(tree(p));
    if (kinds.includes('hill')) for (const p of scatter(poly, 4, r)) marks.push(hill(p));
    if (kinds.includes('farm')) for (const p of scatter(poly, 4, r)) marks.push(field(p));
    if (kinds.includes('plain')) for (const p of scatter(poly, 2, r)) marks.push(r() < 0.5 ? tree(p) : hill(p));
    if (/하곡|하류|강|연안/.test(short)) marks.push(river(poly, r));
    return marks.join('');
  }).join('');
  // Outside the territories on the western board: the mountain ranges that wall the west in.
  const mask = withPit ? landRects() : [];
  const maskPath = mask.map(([x0, y0, x1, y1]) => `M${x0},${y0}H${x1}V${y1}H${x0}Z`).join('');
  const r0 = rng(0x5eed);
  const peaks: string[] = [];
  if (withPit) {
    const polys = lands.map(l => l.poly);
    for (let y = 10; y < height; y += 19) for (let x = 8; x < width; x += 21) {
      const px = x + (r0() - 0.5) * 12;
      const py = y + (r0() - 0.5) * 10;
      if (!mask.some(([x0, y0, x1, y1]) => px > x0 + 6 && px < x1 - 6 && py > y0 - 1 && py < y1 + 1)) continue;
      if (polys.some(p => inside(px, py, p) || inside(px, py + 9, p) || inside(px - 9, py, p) || inside(px + 9, py, p))) continue;
      if (Math.hypot(px - PIT.x, py - PIT.y) < 120) continue;
      peaks.push(mountain([px, py], 1.1 + r0() * 0.7));
    }
  }
  const svg = `
    <rect class="base-sea" width="${width}" height="${height}"/>
    <rect class="base-sea-lines" width="${width}" height="${height}" fill="url(#sea-lines)"/>
    ${withPit ? `<path class="base-mask-shallows" d="${maskPath}" filter="url(#coast-soft)"/><path class="base-mask" d="${maskPath}" filter="url(#coast-soft)"/><g class="base-ranges">${peaks.join('')}</g>` : ''}
    <g class="base-shallows ${withPit ? 'masked' : ''}">${shapes.map(s => `<polygon points="${s}"/>`).join('')}${basin ? `<polygon points="${basin}"/>` : ''}</g>
    <g class="base-land">${shapes.map(s => `<polygon points="${s}"/>`).join('')}${basin ? `<polygon class="basin" points="${basin}"/><circle class="maze-zone" cx="${PIT.x}" cy="${PIT.y}" r="95"/>` : ''}</g>
    <g class="base-terrain">${terrain}</g>
    ${withPit ? `<image class="base-painting" href="/assets/western/world-geography-v08.png" width="1536" height="1024" filter="url(#map-tone)" mask="url(#painting-mask)"/>` : ''}
    ${withPit ? `<g class="base-maze">${cracks(rimOf(polygons, MAZE_CITY_TERRITORY).map(x => x.angle))}${pit()}</g>` : ''}`;
  cache = { key, svg };
  return svg;
};

export const BASE_DEFS = `
  <radialGradient id="pit-fade" cx="${PIT.x}" cy="${PIT.y}" r="125" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#000"/><stop offset=".55" stop-color="#000"/><stop offset="1" stop-color="#fff"/>
  </radialGradient>
  <mask id="painting-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1536" height="1024">
    <rect width="1536" height="1024" fill="#fff"/>
    <circle cx="${PIT.x}" cy="${PIT.y}" r="125" fill="url(#pit-fade)"/>
  </mask>
  <filter id="coast-soft" x="-5%" y="-5%" width="110%" height="110%">
    <feGaussianBlur stdDeviation="5"/>
    <feComponentTransfer><feFuncA type="table" tableValues="0 0 0 1 1 1"/></feComponentTransfer>
  </filter>
  <pattern id="sea-lines" width="22" height="10" patternUnits="userSpaceOnUse">
    <path d="M0,6 q5.5,-4 11,0 t11,0" fill="none" stroke="#9fc0cf" stroke-width=".8" opacity=".35"/>
  </pattern>`;

// ---- the pit's surroundings shared out among the realms around it ----

export interface BasinShare {
  /** Extra land drawn as part of this territory (cells of the open ground around the pit). */
  path: string;
  /** Where this territory comes closest to the pit: its small town on the rim country. */
  town: P;
  /** How close its land comes to the pit. */
  reach: number;
}

const segDist = (x: number, y: number, a: P, b: P): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
};
const edgeDist = (x: number, y: number, poly: P[]): number => {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(x, y, poly[j], poly[i]));
  return d;
};

/** The territories around the pit, each at the angle where its land comes nearest. */
export const rimOf = (polygons: Record<string, string>, exclude?: string): { id: string; d: number; angle: number }[] => {
  const lands = Object.entries(polygons).map(([id, s]) => ({ id, poly: parse(s) }));
  const close = lands.filter(l => l.poly.some(([x, y]) => Math.hypot(x - PIT.x, y - PIT.y) < 260));
  return close.map(l => {
    let bestD = Infinity;
    let at: P = l.poly[0];
    for (let i = 0, j = l.poly.length - 1; i < l.poly.length; j = i++) {
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const q: P = [l.poly[j][0] + (l.poly[i][0] - l.poly[j][0]) * t, l.poly[j][1] + (l.poly[i][1] - l.poly[j][1]) * t];
        const dd = Math.hypot(q[0] - PIT.x, q[1] - PIT.y);
        if (dd < bestD) { bestD = dd; at = q; }
      }
    }
    return { id: l.id, d: bestD, angle: Math.atan2(at[1] - PIT.y, at[0] - PIT.x) };
  }).filter(r => r.d < 150 && r.id !== exclude);
};

let shareCache: Record<string, BasinShare> | null = null;
let shareCacheCity: string | undefined;

/**
 * The open ground the territories leave around the pit, handed to whichever
 * territory is nearest, so the realms meet at the pit itself. Each gets a
 * small town where its land comes closest to the rim.
 */
export const basinShares = (polygons: Record<string, string>, city?: string): Record<string, BasinShare> => {
  if (shareCache && shareCacheCity === city) return shareCache;
  shareCacheCity = city;
  const lands = Object.entries(polygons).map(([id, s]) => ({ id, poly: parse(s) }));
  const near = lands.flatMap(l => l.poly).filter(([x, y]) => Math.hypot(x - PIT.x, y - PIT.y) < 230);
  const basin = hull(near);
  const cell = 6;
  const xs = basin.map(p => p[0]);
  const ys = basin.map(p => p[1]);
  const cells: Record<string, string[]> = {};
  const best: Record<string, { d: number; p: P }> = {};
  const close = lands.filter(l => l.poly.some(([x, y]) => Math.hypot(x - PIT.x, y - PIT.y) < 260));
  const rim = rimOf(polygons, city);
  for (let y = Math.min(...ys); y < Math.max(...ys); y += cell) {
    for (let x = Math.min(...xs); x < Math.max(...xs); x += cell) {
      const cx = x + cell / 2;
      const cy = y + cell / 2;
      if (!inside(cx, cy, basin)) continue;
      if (close.some(l => inside(cx, cy, l.poly))) continue;
      // Pizza slices: each cell goes to the rim territory lying in its direction from the pit,
      // so every realm around the pit holds a wedge that runs right up to its edge.
      const ang = Math.atan2(cy - PIT.y, cx - PIT.x);
      let owner = '';
      let d = Infinity;
      for (const r of rim) {
        let diff = Math.abs(ang - r.angle);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if (diff < d) { d = diff; owner = r.id; }
      }
      // The city's ground is a ring just bigger than the pit, drawn on its own below.
      if (city && Math.hypot(cx - PIT.x, cy - PIT.y) < CITY_R + 4) continue;
      if (!owner) continue;
      (cells[owner] ??= []).push(`M${x - 0.5},${y - 0.5}h${cell + 1}v${cell + 1}h${-cell - 1}Z`);
      const toPit = Math.hypot(cx - PIT.x, cy - PIT.y);
      if (toPit > 26 && (!best[owner] || toPit < best[owner].d)) best[owner] = { d: toPit, p: [cx, cy] };
    }
  }
  shareCache = Object.fromEntries(Object.entries(cells).map(([id, c]) => {
    // A town a little way out from the rim, toward the territory's own land.
    const b = best[id]?.p ?? [PIT.x, PIT.y];
    const ang = Math.atan2(b[1] - PIT.y, b[0] - PIT.x);
    const town: P = [PIT.x + Math.cos(ang) * 44, PIT.y + Math.sin(ang) * 40];
    return [id, { path: c.join(''), town, reach: best[id]?.d ?? Infinity }];
  }));
  if (city) {
    const r = CITY_R + 4;
    // A ring: the pit stays open in the middle.
    const h = 9.5;
    shareCache[city] = {
      path: `M${PIT.x - r},${PIT.y} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z M${PIT.x - h},${PIT.y} a${h},${h} 0 1,1 ${2 * h},0 a${h},${h} 0 1,1 ${-2 * h},0 Z`,
      town: [PIT.x, PIT.y - r], reach: 0,
    };
  }
  return shareCache;
};

// ---- who holds a point of the open ground, and where the borders run ----

/** The territory whose slice (or the city's ring) covers this point of the open ground, or '' if it is not open ground. */
export const basinOwnerAt = (polygons: Record<string, string>, city?: string) => {
  const lands = Object.entries(polygons).map(([id, s]) => ({ id, poly: parse(s) }));
  const near = lands.flatMap(l => l.poly).filter(([x, y]) => Math.hypot(x - PIT.x, y - PIT.y) < 230);
  const basin = hull(near);
  const rim = rimOf(polygons, city);
  return (x: number, y: number): string => {
    if (!inside(x, y, basin) || lands.some(l => inside(x, y, l.poly))) return '';
    if (city && Math.hypot(x - PIT.x, y - PIT.y) < CITY_R + 4) return city;
    const ang = Math.atan2(y - PIT.y, x - PIT.x);
    let owner = '';
    let d = Infinity;
    for (const r of rim) {
      let diff = Math.abs(ang - r.angle);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff < d) { d = diff; owner = r.id; }
    }
    return owner;
  };
};

/** A border segment and the two territories on either side ('' = sea or the land beyond). */
export interface BorderSeg { x1: number; y1: number; x2: number; y2: number; a: string; b: string }

let borderCache: { city?: string; segs: BorderSeg[] } | null = null;

/**
 * Every border on the board, once: the edges of the territory shapes, except
 * where a territory runs on into its own slice of the open ground (so no ring
 * shows around the pit), plus the lines between the slices themselves.
 * `heir` takes over the city's old shape.
 */
export const borderSegments = (polygons: Record<string, string>, city?: string, heir?: string): BorderSeg[] => {
  if (borderCache && borderCache.city === city) return borderCache.segs;
  const lands = Object.entries(polygons).map(([id, s]) => ({ id, poly: parse(s) }));
  const ownerOfShape = (id: string) => (id === city && heir ? heir : id);
  const openOwner = basinOwnerAt(polygons, city);
  const whoAt = (x: number, y: number): string => {
    const l = lands.find(q => inside(x, y, q.poly));
    if (l) return ownerOfShape(l.id);
    return openOwner(x, y);
  };
  const segs: BorderSeg[] = [];
  const seen = new Set<string>();
  for (const l of lands) {
    const me = ownerOfShape(l.id);
    const p = l.poly;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [x1, y1] = p[j];
      const [x2, y2] = p[i];
      const key = [x1, y1, x2, y2].map(v => v.toFixed(1)).sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      // Which side is this shape? The other side is whoever holds the point across the edge.
      const sideA = inside(mx + nx * 3, my + ny * 3, p);
      const other = sideA ? whoAt(mx - nx * 3, my - ny * 3) : whoAt(mx + nx * 3, my + ny * 3);
      if (other === me) continue; // runs on into its own slice (or its inherited shape): no line
      segs.push({ x1, y1, x2, y2, a: me, b: other });
    }
  }
  // Lines between neighbouring slices: walk outward from the city's ring along the bisectors.
  const rim = rimOf(polygons, city).sort((a, b) => a.angle - b.angle);
  for (let k = 0; k < rim.length; k++) {
    const r1 = rim[k];
    const r2 = rim[(k + 1) % rim.length];
    let mid = (r1.angle + r2.angle) / 2;
    if (k === rim.length - 1) mid += Math.PI;
    const start = CITY_R + 4;
    let end = start;
    for (let d = start; d < 260; d += 2) {
      if (openOwner(PIT.x + Math.cos(mid) * d, PIT.y + Math.sin(mid) * d) === '') break;
      end = d;
    }
    if (end > start) {
      segs.push({
        x1: PIT.x + Math.cos(mid) * start, y1: PIT.y + Math.sin(mid) * start,
        x2: PIT.x + Math.cos(mid) * end, y2: PIT.y + Math.sin(mid) * end, a: r1.id, b: r2.id,
      });
    }
  }
  borderCache = { city, segs };
  return segs;
};
