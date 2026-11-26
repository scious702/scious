// Geometric partial-occupation & dynamic frontline calculation for contested territories.
// Splits any territory polygon (convex or concave) along the invasion axis so that
// an attacker's occupied portion covers `depth / totalControlPoints` of the territory's
// area, producing both the occupied sub-polygon and the exact interior frontline seam.

export type Pt = [number, number];

export interface FrontlineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TerritoryOccupation {
  territoryId: string;
  attackerFactionId: string;
  defenderFactionId: string;
  /** Fraction of territory area occupied (0..1). */
  ratio: number;
  /** Unit vector pointing from the invasion entry border into the defender's remaining land. */
  ux: number;
  uy: number;
  /** Half-plane threshold: points with `x*ux + y*uy <= cut` belong to the occupied side. */
  cut: number;
  /** SVG polygon points string for the attacker-occupied portion. */
  occupiedPoints: string;
  /** Interior chord segments where the frontline seam cuts across the territory. */
  seamSegments: FrontlineSegment[];
  /** Midpoint of the longest seam segment (for clash pip / arrow targeting). */
  seamMid: { x: number; y: number };
  /** Entry point on the shared border (or entry territory center) where the advance started. */
  entryPoint: { x: number; y: number };
}

export const parsePolygonPoints = (points: string): Pt[] =>
  points
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(pair => {
      const [x, y] = pair.split(',').map(Number);
      return [x, y] as Pt;
    });

export const polygonSignedArea = (poly: Pt[]): number => {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return sum / 2;
};

export const polygonCentroid = (poly: Pt[]): Pt => {
  if (poly.length === 0) return [0, 0];
  const area = polygonSignedArea(poly);
  if (Math.abs(area) < 1e-4) {
    let sx = 0;
    let sy = 0;
    for (const [x, y] of poly) {
      sx += x;
      sy += y;
    }
    return [sx / poly.length, sy / poly.length];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    cx += (poly[j][0] + poly[i][0]) * f;
    cy += (poly[j][1] + poly[i][1]) * f;
  }
  const k = 1 / (6 * area);
  return [cx * k, cy * k];
};

const pointSegDist = (px: number, py: number, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
};

/**
 * Finds the midpoint of the shared border between the target territory and the entry territory,
 * falling back to the entry territory's center if their polygons do not directly share edges.
 */
const findEntryAnchor = (
  targetPoly: Pt[],
  entryPoly: Pt[] | undefined,
  entryCenter: { x: number; y: number } | undefined,
): Pt => {
  if (entryPoly && entryPoly.length >= 3) {
    let sx = 0;
    let sy = 0;
    let weight = 0;
    for (let i = 0, j = targetPoly.length - 1; i < targetPoly.length; j = i++) {
      const a = targetPoly[j];
      const b = targetPoly[i];
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      let minD = Infinity;
      for (let m = 0, n = entryPoly.length - 1; m < entryPoly.length; n = m++) {
        const d = pointSegDist(mx, my, entryPoly[n], entryPoly[m]);
        if (d < minD) minD = d;
      }
      if (minD < 5.5) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        sx += mx * len;
        sy += my * len;
        weight += len;
      }
    }
    if (weight > 1) return [sx / weight, sy / weight];
    return polygonCentroid(entryPoly);
  }
  if (entryCenter) return [entryCenter.x, entryCenter.y];
  const [cx, cy] = polygonCentroid(targetPoly);
  return [cx - 40, cy];
};

/**
 * Sutherland-Hodgman half-plane clip: keeps the side where `x*ux + y*uy <= cut`.
 * Works accurately for area calculation on both convex and concave polygons.
 */
export const clipPolygonHalfPlane = (poly: Pt[], ux: number, uy: number, cut: number): Pt[] => {
  if (poly.length < 3) return [];
  const out: Pt[] = [];
  const evalPt = (p: Pt): number => p[0] * ux + p[1] * uy - cut;

  let prev = poly[poly.length - 1];
  let prevVal = evalPt(prev);

  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const currVal = evalPt(curr);
    const prevIn = prevVal <= 0;
    const currIn = currVal <= 0;

    if (prevIn !== currIn) {
      const denom = prevVal - currVal;
      const t = Math.abs(denom) > 1e-9 ? prevVal / denom : 0.5;
      out.push([
        prev[0] + (curr[0] - prev[0]) * t,
        prev[1] + (curr[1] - prev[1]) * t,
      ]);
    }
    if (currIn) out.push(curr);

    prev = curr;
    prevVal = currVal;
  }
  return out;
};

/**
 * Computes the exact interior frontline chord segments where `x*ux + y*uy = cut` crosses `poly`.
 * Sorting intersections along the perpendicular axis guarantees alternating enter/exit pairs
 * even on concave polygons.
 */
const frontlineChords = (poly: Pt[], ux: number, uy: number, cut: number): FrontlineSegment[] => {
  const vx = -uy;
  const vy = ux;
  const hits: { x: number; y: number; s: number }[] = [];

  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const va = a[0] * ux + a[1] * uy - cut;
    const vb = b[0] * ux + b[1] * uy - cut;
    // Half-open sign test avoids double-counting vertices lying exactly on the cut line.
    if ((va <= 0 && vb > 0) || (vb <= 0 && va > 0)) {
      const t = va / (va - vb);
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      hits.push({ x, y, s: x * vx + y * vy });
    }
  }

  hits.sort((p, q) => p.s - q.s);
  const segs: FrontlineSegment[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) {
    const p = hits[i];
    const q = hits[i + 1];
    if (Math.hypot(q.x - p.x, q.y - p.y) >= 1.5) {
      segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
    }
  }
  return segs;
};

/**
 * Computes the occupied polygon and frontline seam for a contested territory.
 */
export const computeTerritoryOccupation = (params: {
  territoryId: string;
  polygonStr: string;
  attackerFactionId: string;
  defenderFactionId: string;
  depth: number;
  totalControlPoints: number;
  entryPolygonStr?: string;
  entryCenter?: { x: number; y: number };
}): TerritoryOccupation | null => {
  const poly = parsePolygonPoints(params.polygonStr);
  if (poly.length < 3) return null;
  const totalArea = Math.abs(polygonSignedArea(poly));
  if (totalArea < 1) return null;

  const entryPoly = params.entryPolygonStr ? parsePolygonPoints(params.entryPolygonStr) : undefined;
  const anchor = findEntryAnchor(poly, entryPoly, params.entryCenter);
  const center = polygonCentroid(poly);

  let dx = center[0] - anchor[0];
  let dy = center[1] - anchor[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) {
    dx = 1;
    dy = 0;
  } else {
    dx /= len;
    dy /= len;
  }

  // Compute target occupied area ratio: e.g., 1/2 -> 0.50, 1/3 -> 0.333, 2/3 -> 0.667.
  const denom = Math.max(2, params.totalControlPoints);
  const rawRatio = params.depth > 0 ? params.depth / denom : 0.22;
  const ratio = Math.max(0.18, Math.min(0.84, rawRatio));

  let minP = Infinity;
  let maxP = -Infinity;
  for (const [x, y] of poly) {
    const p = x * dx + y * dy;
    if (p < minP) minP = p;
    if (p > maxP) maxP = p;
  }

  // Binary search cut plane so occupied polygon area matches `ratio * totalArea`.
  let lo = minP;
  let hi = maxP;
  let cut = lo + (hi - lo) * ratio;
  let occPoly: Pt[] = [];
  const targetArea = totalArea * ratio;

  for (let iter = 0; iter < 12; iter++) {
    cut = (lo + hi) / 2;
    occPoly = clipPolygonHalfPlane(poly, dx, dy, cut);
    const area = Math.abs(polygonSignedArea(occPoly));
    if (area < targetArea) lo = cut;
    else hi = cut;
  }

  if (occPoly.length < 3) return null;
  const seamSegments = frontlineChords(poly, dx, dy, cut);

  let bestSeg = seamSegments[0];
  let bestLen = -1;
  for (const s of seamSegments) {
    const l = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (l > bestLen) {
      bestLen = l;
      bestSeg = s;
    }
  }
  const seamMid = bestSeg
    ? { x: (bestSeg.x1 + bestSeg.x2) / 2, y: (bestSeg.y1 + bestSeg.y2) / 2 }
    : { x: center[0], y: center[1] };

  return {
    territoryId: params.territoryId,
    attackerFactionId: params.attackerFactionId,
    defenderFactionId: params.defenderFactionId,
    ratio,
    ux: dx,
    uy: dy,
    cut,
    occupiedPoints: occPoly.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
    seamSegments,
    seamMid,
    entryPoint: { x: anchor[0], y: anchor[1] },
  };
};

/** Tests whether a point lies on the attacker-occupied side of a contested territory. */
export const isPointOccupied = (occ: TerritoryOccupation, x: number, y: number): boolean =>
  x * occ.ux + y * occ.uy < occ.cut;

/**
 * Splits a border segment against a territory's frontline cut plane if it crosses the cut.
 * Used to route realm borders & our glowing border cleanly around partially occupied territory halves.
 */
export const splitSegmentByPlane = (
  seg: FrontlineSegment,
  ux: number,
  uy: number,
  cut: number,
): FrontlineSegment[] => {
  const va = seg.x1 * ux + seg.y1 * uy - cut;
  const vb = seg.x2 * ux + seg.y2 * uy - cut;
  if ((va < -1e-4 && vb > 1e-4) || (vb < -1e-4 && va > 1e-4)) {
    const t = va / (va - vb);
    const ix = seg.x1 + (seg.x2 - seg.x1) * t;
    const iy = seg.y1 + (seg.y2 - seg.y1) * t;
    return [
      { x1: seg.x1, y1: seg.y1, x2: ix, y2: iy },
      { x1: ix, y1: iy, x2: seg.x2, y2: seg.y2 },
    ];
  }
  return [seg];
};

/**
 * Generates small directional tactical frontline teeth/chevrons along a seam segment,
 * pointing into the defender's remaining land `(ux, uy)` like a military campaign map.
 */
export const frontlineTeethPath = (seg: FrontlineSegment, ux: number, uy: number, spacing = 14): string => {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len = Math.hypot(dx, dy);
  if (len < 10) return '';
  const tx = dx / len;
  const ty = dy / len;
  const count = Math.max(1, Math.min(5, Math.floor(len / spacing)));
  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    const frac = i / (count + 1);
    const bx = seg.x1 + dx * frac;
    const by = seg.y1 + dy * frac;
    const tipX = bx + ux * 4.5;
    const tipY = by + uy * 4.5;
    const lX = bx - tx * 3.2;
    const lY = by - ty * 3.2;
    const rX = bx + tx * 3.2;
    const rY = by + ty * 3.2;
    out.push(`M${lX.toFixed(1)},${lY.toFixed(1)}L${tipX.toFixed(1)},${tipY.toFixed(1)}L${rX.toFixed(1)},${rY.toFixed(1)}`);
  }
  return out.join('');
};
