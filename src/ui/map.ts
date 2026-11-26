// Strategic map stage (KOEI Three Kingdoms & Civilization inspired):
// - Civ 6 / ROTK 14 inner-border faction glow bands over clear painted geography
// - ROTK growing multi-tier castle/city architecture + city nameplates
// - Commander portrait army tokens + road-following curved march preview arrows
// - Antique parchment cartographic Fog of War
// - 4-season map atmosphere + clickable interactive strategic minimap
import { GRAPHICS_TERRITORY_POLYGONS, GRAPHICS_TERRITORY_POSITIONS } from '../graphics/map-layout.ts';
import { WESTERN_MAP_PASSAGES, WESTERN_MAP_POSITIONS } from '../graphics/western-map-layout.ts';
import { WESTERN_V2_POLYGONS } from '../graphics/western-layout-v2.ts';
import { WESTERN_PORTRAITS } from '../graphics/campaign-presentation.ts';
import {
  buildHumanPublicDevelopments,
  fortificationOf,
  seasonOf,
  type HumanPlayView,
  type TerritoryId,
} from '../regional/index.ts';
import type { Game } from './game.ts';
import {
  SITE_SYMBOLS,
  marchPreviewSvg,
  roadsSvg,
  sitesSvg,
  type SiteMeta,
} from './map-features.ts';
import { BASE_DEFS, PIT, baseMapSvg, basinShares, borderSegments } from './map-base.ts';
import {
  computeTerritoryOccupation,
  frontlineTeethPath,
  isPointOccupied,
  splitSegmentByPlane,
  type TerritoryOccupation,
} from './map-occupation.ts';
import type { Stage } from './layout.ts';
import { factionColor } from './art.ts';
import { commanderName, esc, factionName, josa as josaFix, knownTerritories } from './text.ts';

interface MapSpace {
  width: number;
  height: number;
  image?: { href: string; width: number; height: number };
  polygons: Record<string, string>;
  positions: Record<string, { x: number; y: number }>;
  passages: string[];
}

const WESTERN_SPACE: MapSpace = {
  width: 915,
  height: 975,
  image: { href: '/assets/western/world-geography-v09.jpg', width: 1536, height: 1024 },
  // The gap-free layout: every bit of land belongs to a territory.
  polygons: WESTERN_V2_POLYGONS,
  positions: WESTERN_MAP_POSITIONS,
  passages: WESTERN_MAP_PASSAGES.map(p => p.polyline.map(point => point.join(',')).join(' ')),
};

const SMALL_SPACE: MapSpace = {
  width: 1000,
  height: 700,
  polygons: GRAPHICS_TERRITORY_POLYGONS,
  positions: GRAPHICS_TERRITORY_POSITIONS,
  passages: [],
};

const spaceFor = (game: Game): MapSpace => (game.scenarioId === 'western_campaign' ? WESTERN_SPACE : SMALL_SPACE);

// ---- camera ----

const camera = { scale: 1, x: 0, y: 0, fitted: false, touched: false };
const MAX_ZOOM = 4;
const LABEL_ZOOM = 1.75;

let stageEl: HTMLElement | null = null;
let worldEl: HTMLElement | null = null;
let minimapViewportEl: SVGRectElement | null = null;
let space: MapSpace = WESTERN_SPACE;
let resizeObserver: ResizeObserver | null = null;

const fitScale = (): number => {
  if (!stageEl) return 1;
  return Math.min(stageEl.clientWidth / space.width, stageEl.clientHeight / space.height);
};

const clampCamera = (): void => {
  if (!stageEl) return;
  const fit = fitScale();
  camera.scale = Math.min(Math.max(camera.scale, fit), fit * MAX_ZOOM);
  const w = space.width * camera.scale;
  const h = space.height * camera.scale;
  const sw = stageEl.clientWidth;
  const sh = stageEl.clientHeight;
  // Allow overscroll up to ~45% of the viewport so corner realms (like Kardora)
  // can be centered cleanly in the middle of the screen away from HUD edges.
  const padX = Math.round(sw * 0.45);
  const padY = Math.round(sh * 0.45);
  const minX = Math.min((sw - w) / 2, sw - w - padX);
  const maxX = Math.max((sw - w) / 2, padX);
  const minY = Math.min((sh - h) / 2, sh - h - padY);
  const maxY = Math.max((sh - h) / 2, padY);
  camera.x = Math.min(maxX, Math.max(minX, camera.x));
  camera.y = Math.min(maxY, Math.max(minY, camera.y));
};

const syncMinimapViewport = (): void => {
  if (!minimapViewportEl || !stageEl) return;
  const sw = stageEl.clientWidth;
  const sh = stageEl.clientHeight;
  const vx = -camera.x / camera.scale;
  const vy = -camera.y / camera.scale;
  const vw = sw / camera.scale;
  const vh = sh / camera.scale;
  // Clamp indicator gracefully to map bounds so the frame stays readable.
  const cx = Math.max(0, Math.min(space.width - 24, vx));
  const cy = Math.max(0, Math.min(space.height - 24, vy));
  const cw = Math.max(24, Math.min(space.width - cx, vw - Math.max(0, -vx)));
  const ch = Math.max(24, Math.min(space.height - cy, vh - Math.max(0, -vy)));
  minimapViewportEl.setAttribute('x', cx.toFixed(1));
  minimapViewportEl.setAttribute('y', cy.toFixed(1));
  minimapViewportEl.setAttribute('width', cw.toFixed(1));
  minimapViewportEl.setAttribute('height', ch.toFixed(1));
};

const applyCamera = (): void => {
  if (!worldEl) return;
  clampCamera();
  worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
  worldEl.style.setProperty('--inv', String(1 / camera.scale));
  worldEl.classList.toggle('show-labels', camera.scale >= fitScale() * LABEL_ZOOM);
  syncMinimapViewport();
};

const fit = (): void => {
  if (!stageEl) return;
  camera.scale = fitScale();
  camera.x = (stageEl.clientWidth - space.width * camera.scale) / 2;
  camera.y = (stageEl.clientHeight - space.height * camera.scale) / 2;
  camera.fitted = true;
  applyCamera();
};

const zoomAt = (factor: number, cx: number, cy: number): void => {
  const before = camera.scale;
  camera.scale = before * factor;
  clampCamera();
  const k = camera.scale / before;
  camera.x = cx - (cx - camera.x) * k;
  camera.y = cy - (cy - camera.y) * k;
  camera.touched = true;
  applyCamera();
};

const panToWorldPoint = (wx: number, wy: number): void => {
  if (!stageEl) return;
  // Ensure slight zoom if currently fully zoomed out so clicking minimap feels purposeful.
  const minZoom = fitScale() * 1.45;
  if (camera.scale < minZoom) camera.scale = minZoom;
  camera.x = stageEl.clientWidth / 2 - wx * camera.scale;
  camera.y = stageEl.clientHeight / 2 - wy * camera.scale;
  camera.touched = true;
  applyCamera();
};

const focusOn = (territoryId: TerritoryId): void => {
  const p = pt(territoryId);
  if (!p || !stageEl) return;
  camera.scale = Math.max(camera.scale, fitScale() * 1.9);
  camera.x = stageEl.clientWidth / 2 - p.x * camera.scale;
  camera.y = stageEl.clientHeight / 2 - p.y * camera.scale;
  camera.touched = true;
  applyCamera();
};

/** Drag to pan. A drag longer than a few pixels swallows the following click. */
const wirePanZoom = (el: HTMLElement): void => {
  let drag: { id: number; sx: number; sy: number; cx: number; cy: number; moved: boolean } | null = null;
  el.addEventListener('wheel', event => {
    event.preventDefault();
    const rect = el.getBoundingClientRect();
    zoomAt(event.deltaY < 0 ? 1.18 : 1 / 1.18, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  el.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, sx: event.clientX, sy: event.clientY, cx: camera.x, cy: camera.y, moved: false };
  });
  el.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.sx;
    const dy = event.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) el.setPointerCapture(event.pointerId);
    drag.moved = true;
    camera.x = drag.cx + dx;
    camera.y = drag.cy + dy;
    camera.touched = true;
    el.classList.add('dragging');
    applyCamera();
  });
  const end = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved) {
      el.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
    }
    drag = null;
    el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
};

/** Click or drag anywhere inside the minimap SVG to pan the main camera smoothly. */
const wireMinimap = (svg: SVGSVGElement): void => {
  let activeId: number | null = null;
  const moveFromEvent = (e: PointerEvent): void => {
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    panToWorldPoint(nx * space.width, ny * space.height);
  };
  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.stopPropagation();
    activeId = e.pointerId;
    svg.setPointerCapture(e.pointerId);
    moveFromEvent(e);
  });
  svg.addEventListener('pointermove', e => {
    if (activeId !== e.pointerId) return;
    e.stopPropagation();
    moveFromEvent(e);
  });
  const end = (e: PointerEvent) => {
    if (activeId !== e.pointerId) return;
    activeId = null;
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
};

// ---- drawing ----

/** How the map colours territories. Realm view shows each nation clearly; stance highlights diplomacy. */
export type MapMode = 'stance' | 'realm' | 'front';
let mapMode: MapMode = 'realm';
export const setMapMode = (mode: MapMode): void => { mapMode = mode; };

export type Stance = 'self' | 'ally' | 'war' | 'peace' | 'neutral';
export const STANCE_COLOR: Record<Stance, string> = { self: '#f2c14e', ally: '#46c483', war: '#e5483b', peace: '#7fb6e6', neutral: '#8c8270' };
export const STANCE_NAME: Record<Stance, string> = { self: '우리', ally: '동맹', war: '교전 중', peace: '휴전·조공', neutral: '중립' };

export interface WarEvent { round: number; territoryId: TerritoryId; enemy: string; text: string; cls: 'atk' | 'def' }
const WAR_MEMORY = 3;

/** Our battles and lost or won land in the last few rounds, from the public record. */
export const recentWar = (game: Game, view: HumanPlayView): WarEvent[] => {
  if (!game.session) return [];
  const me = view.playerFactionId;
  const name = (id: TerritoryId) => view.territories.find(t => t.id === id)?.name.split(' · ').at(-1) ?? id;
  const out: WarEvent[] = [];
  for (const d of buildHumanPublicDevelopments(game.session, 0)) {
    if (d.round < view.round - WAR_MEMORY) continue;
    if (d.kind === 'territory_captured' && d.previousOwnerFactionId === me && d.newOwnerFactionId !== me) {
      out.push({ round: d.round, territoryId: d.territoryId, enemy: d.newOwnerFactionId, text: `${name(d.territoryId)}을(를) ${factionName(d.newOwnerFactionId)}에게 잃음`, cls: 'def' });
    } else if (d.kind === 'territory_captured' && d.newOwnerFactionId === me && d.previousOwnerFactionId !== me) {
      out.push({ round: d.round, territoryId: d.territoryId, enemy: d.previousOwnerFactionId, text: `${name(d.territoryId)}을(를) ${factionName(d.previousOwnerFactionId)}에게서 빼앗음`, cls: 'atk' });
    } else if (d.kind === 'own_battle') {
      const res = d.result === 'won' ? '승리' : d.result === 'held' ? '막아냄' : '패배';
      out.push({ round: d.round, territoryId: d.territoryId, enemy: d.opponentFactionId, text: `${name(d.territoryId)}에서 ${factionName(d.opponentFactionId)}과(와) 교전 · ${res}`, cls: d.ownRole === 'attacker' ? 'atk' : 'def' });
    }
  }
  return out.reverse();
};

export const stancesOf = (game: Game, view: HumanPlayView): Record<string, Stance> => {
  const me = view.playerFactionId;
  const out: Record<string, Stance> = {};
  for (const f of view.factionOrder) out[f] = f === me ? 'self' : 'neutral';
  for (const t of view.territories) {
    const a = t.activeFront?.attackerFactionId;
    if (!a) continue;
    if (t.ownerFactionId === me && a !== me) out[a] = 'war';
    if (a === me && t.ownerFactionId !== me) out[t.ownerFactionId] = 'war';
  }
  for (const d of recentWar(game, view)) if (out[d.enemy] === 'neutral') out[d.enemy] = 'war';
  for (const f of view.allyFactionIds ?? []) out[f] = 'ally';
  for (const t of game.session?.world.economy?.truces ?? []) {
    if (t.untilRound < view.round) continue;
    const other = t.a === me ? t.b : t.b === me ? t.a : null;
    if (other && out[other] !== 'ally') out[other] = 'peace';
  }
  return out;
};

const fillFor = (stances: Record<string, Stance>, owner: string): string => {
  if (mapMode !== 'stance') return factionColor(owner);
  return STANCE_COLOR[stances[owner] ?? 'neutral'];
};

let currentCity: TerritoryId | undefined;
const pt = (id: TerritoryId): { x: number; y: number } | undefined => {
  if (id === currentCity && space === WESTERN_SPACE) return { x: PIT.x, y: PIT.y };
  const p = space.positions[id];
  return p ? { x: (p.x / 100) * space.width, y: (p.y / 100) * space.height } : undefined;
};

/** Computes geometric partial-occupation polygons & frontline seams for every visible active front. */
const occupationsOf = (view: HumanPlayView, known: Set<TerritoryId>): Map<TerritoryId, TerritoryOccupation> => {
  const byId = new Map(view.territories.map(t => [t.id, t]));
  const out = new Map<TerritoryId, TerritoryOccupation>();
  for (const t of view.territories) {
    if (!t.activeFront || !known.has(t.id)) continue;
    const polyStr = space.polygons[t.id];
    if (!polyStr) continue;
    const attacker = t.activeFront.attackerFactionId;
    const entryId =
      (t.activeFront.entryTerritoryId && space.polygons[t.activeFront.entryTerritoryId] ? t.activeFront.entryTerritoryId : undefined)
      ?? t.adjacentTerritoryIds.find(id => byId.get(id)?.ownerFactionId === attacker);
    const occ = computeTerritoryOccupation({
      territoryId: t.id,
      polygonStr: polyStr,
      attackerFactionId: attacker,
      defenderFactionId: t.ownerFactionId,
      depth: t.activeFront.depth,
      totalControlPoints: t.activeFront.totalControlPoints,
      entryPolygonStr: entryId ? space.polygons[entryId] : undefined,
      entryCenter: entryId ? pt(entryId) : undefined,
    });
    if (occ) out.set(t.id, occ);
  }
  return out;
};

/** Clip paths for every territory polygon so Civ 6 inner-border glow bands bleed strictly inward. */
const territoryClipsSvg = (): string =>
  Object.entries(space.polygons)
    .map(([id, pts]) => `<clipPath id="clip-t-${id}"><polygon points="${pts}"/></clipPath>`)
    .join('');

const regionsSvg = (
  game: Game,
  view: HumanPlayView,
  targets: Set<TerritoryId>,
  stances: Record<string, Stance>,
  occupations: Map<TerritoryId, TerritoryOccupation>,
): string => {
  const known = knownTerritories(view);
  const city = space === WESTERN_SPACE ? game.session?.world.mazeCity : undefined;
  const shares = space === WESTERN_SPACE ? basinShares(space.polygons, city) : {};
  return view.territories.map(t => {
    const points = space.polygons[t.id];
    if (!points) return '';
    const occ = occupations.get(t.id);
    const cls = [
      'terr',
      `st-${stances[t.ownerFactionId] ?? 'neutral'}`,
      t.id === game.selectedTerritoryId ? 'selected' : '',
      targets.has(t.id) ? 'target' : '',
      t.activeFront ? 'front' : '',
      occ ? 'occupied-partial' : '',
      t.ownerFactionId === view.playerFactionId ? 'own' : '',
      t.id === city ? 'city' : '',
      known.has(t.id) ? '' : 'fogged',
    ].join(' ');
    const parts: string[] = [];
    const share = shares[t.id];
    if (share) parts.push(`<path class="fill basin-share" d="${share.path}"/>`);
    parts.push(`<polygon class="fill" points="${points}"/>`);
    if (occ) {
      const occColor = fillFor(stances, occ.attackerFactionId);
      parts.push(`<polygon class="occ-fill" points="${occ.occupiedPoints}" style="--occ:${occColor}"/>`);
      parts.push(`<polygon class="occ-stripe" points="${occ.occupiedPoints}"/>`);
    }
    if (!known.has(t.id)) parts.push(`<polygon class="fog-veil" points="${points}"/>`);
    return `<g class="${cls}" data-act="territory" data-id="${t.id}" style="--owner:${fillFor(stances, t.ownerFactionId)};--realm:${factionColor(t.ownerFactionId)}">${parts.join('')}</g>`;
  }).join('');
};

/**
 * Borders + Civ 6 / ROTK 14 Clipped Inner-Border Faction Glow Bands:
 * Each nation's outer perimeter glows inward along its frontier and coastline,
 * leaving interior mountains, rivers, and plains crisp and legible.
 */
const bordersAndBandsSvg = (
  game: Game,
  view: HumanPlayView,
  stances: Record<string, Stance>,
  occupations: Map<TerritoryId, TerritoryOccupation>,
  known: Set<TerritoryId>,
): { bands: string; borders: string } => {
  const city = space === WESTERN_SPACE ? game.session?.world.mazeCity : undefined;
  const segs = borderSegments(space.polygons, city);
  const owner = new Map(view.territories.map(t => [t.id, t.ownerFactionId]));
  const me = view.playerFactionId;
  const inner: string[] = [];
  const breached: string[] = [];
  const realm: string[] = [];
  const ours: string[] = [];
  const sel: string[] = [];
  const selected = game.selectedTerritoryId;

  // Group outer-frontier border segments per (territoryId, holderFactionId) for clipped inner glow.
  const bandMap = new Map<string, { tid: string; holder: string; segs: string[] }>();
  const pushBand = (tid: string, holder: string | undefined, d: string): void => {
    if (!tid || !holder || !space.polygons[tid]) return;
    const key = `${tid}|${holder}`;
    let entry = bandMap.get(key);
    if (!entry) {
      entry = { tid, holder, segs: [] };
      bandMap.set(key, entry);
    }
    entry.segs.push(d);
  };

  const effectiveHolder = (tid: string, x: number, y: number): string | undefined => {
    if (!tid) return undefined;
    const occ = occupations.get(tid);
    if (occ && isPointOccupied(occ, x, y)) return occ.attackerFactionId;
    return owner.get(tid);
  };

  for (const g of segs) {
    const occA = occupations.get(g.a);
    const occB = g.b ? occupations.get(g.b) : undefined;
    let pieces = [{ x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 }];
    if (occA) pieces = pieces.flatMap(p => splitSegmentByPlane(p, occA.ux, occA.uy, occA.cut));
    if (occB) pieces = pieces.flatMap(p => splitSegmentByPlane(p, occB.ux, occB.uy, occB.cut));

    const origA = owner.get(g.a);
    const origB = g.b ? owner.get(g.b) : undefined;
    const isSel = Boolean(selected && (g.a === selected || g.b === selected));

    for (const p of pieces) {
      const d = `M${p.x1.toFixed(1)},${p.y1.toFixed(1)}L${p.x2.toFixed(1)},${p.y2.toFixed(1)}`;
      const mx = (p.x1 + p.x2) / 2;
      const my = (p.y1 + p.y2) / 2;
      const effA = effectiveHolder(g.a, mx, my);
      const effB = effectiveHolder(g.b, mx, my);

      if (effA !== effB) {
        realm.push(d);
        pushBand(g.a, effA, d);
        if (g.b) pushBand(g.b, effB, d);
      } else if (origA !== origB) {
        breached.push(d);
      } else {
        inner.push(d);
      }

      if ((effA === me) !== (effB === me)) ours.push(d);
      if (isSel) sel.push(d);
    }
  }

  for (const occ of occupations.values()) {
    if (occ.attackerFactionId !== me && occ.defenderFactionId !== me) continue;
    for (const s of occ.seamSegments) {
      ours.push(`M${s.x1.toFixed(1)},${s.y1.toFixed(1)}L${s.x2.toFixed(1)},${s.y2.toFixed(1)}`);
    }
  }

  const bands = [...bandMap.values()].map(({ tid, holder, segs: s }) => {
    const color = fillFor(stances, holder);
    const stance = stances[holder] ?? 'neutral';
    const fog = !known.has(tid);
    const cls = [
      'band-group',
      `st-${stance}`,
      holder === me ? 'own' : '',
      tid === selected ? 'selected' : '',
      fog ? 'fogged' : '',
    ].filter(Boolean).join(' ');
    const d = s.join('');
    return `<g class="${cls}" clip-path="url(#clip-t-${tid})" style="--band:${color}">`
      + `<path class="band-glow" d="${d}"/>`
      + `<path class="band-rim" d="${d}"/>`
      + `</g>`;
  }).join('');

  const borders = `<path class="border-inner" d="${inner.join('')}"/><path class="border-breached" d="${breached.join('')}"/>`
    + `<path class="border-realm" d="${realm.join('')}"/><path class="border-ours" d="${ours.join('')}"/>`
    + `<path class="border-selected" d="${sel.join('')}"/>`;

  return { bands, borders };
};

/** Frontline seams, directional teeth, and offensive arrows for every visible active front. */
const frontsSvg = (view: HumanPlayView, occupations: Map<TerritoryId, TerritoryOccupation>): string => {
  const known = knownTerritories(view);
  const byId = new Map(view.territories.map(t => [t.id, t]));
  return view.territories.filter(t => t.activeFront && known.has(t.id)).map(t => {
    const attacker = t.activeFront!.attackerFactionId;
    const to = pt(t.id);
    if (!to) return '';
    const occ = occupations.get(t.id);
    const entryId = t.activeFront!.entryTerritoryId;
    const origin = (entryId ? byId.get(entryId) : undefined)
      ?? t.adjacentTerritoryIds.map(id => byId.get(id)).find(n => n?.ownerFactionId === attacker);
    const from = origin ? pt(origin.id) : undefined;
    const kind = attacker === view.playerFactionId ? 'self' : t.ownerFactionId === view.playerFactionId ? 'war' : 'other';
    const color = kind === 'self' ? STANCE_COLOR.self : kind === 'war' ? STANCE_COLOR.war : '#e6dcc2';

    const seamD = occ
      ? occ.seamSegments.map(s => `M${s.x1.toFixed(1)},${s.y1.toFixed(1)}L${s.x2.toFixed(1)},${s.y2.toFixed(1)}`).join('')
      : '';
    const teethD = occ
      ? occ.seamSegments.map(s => frontlineTeethPath(s, occ.ux, occ.uy)).join('')
      : '';

    let arrow = '';
    const arrowTarget = occ ? occ.seamMid : to;
    if (from) {
      const dx = arrowTarget.x - from.x;
      const dy = arrowTarget.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const pullBack = occ ? 9 : 18;
      if (len > pullBack + 8) {
        arrow = `<line class="front-arrow k-${kind}" x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${(arrowTarget.x - (dx / len) * pullBack).toFixed(1)}" y2="${(arrowTarget.y - (dy / len) * pullBack).toFixed(1)}" stroke="${color}" marker-end="url(#arrow-${kind})"/>`;
      }
    }

    const seamSvg = seamD
      ? `<path class="front-seam-bg" d="${seamD}"/><path class="front-seam k-${kind}" d="${seamD}" stroke="${color}"/>`
        + (teethD ? `<path class="front-teeth k-${kind}" d="${teethD}" stroke="${color}"/>` : '')
      : '';
    const pip = occ
      ? `<circle class="front-pip k-${kind}" cx="${occ.seamMid.x.toFixed(1)}" cy="${occ.seamMid.y.toFixed(1)}" r="5" fill="${color}"/>`
      : `<circle class="front-ring k-${kind}" cx="${to.x}" cy="${to.y}" r="16" stroke="${color}"/>`;
    return `${seamSvg}${arrow}${pip}`;
  }).join('');
};

/** Each realm's name over the middle of its visible land. */
const realmLabelsSvg = (view: HumanPlayView, stances: Record<string, Stance>): string => {
  const groups = new Map<string, { x: number; y: number; n: number }>();
  for (const t of view.territories) {
    const p = pt(t.id);
    if (!p) continue;
    const g = groups.get(t.ownerFactionId) ?? { x: 0, y: 0, n: 0 };
    g.x += p.x;
    g.y += p.y;
    g.n += 1;
    groups.set(t.ownerFactionId, g);
  }
  return [...groups].map(([f, g]) => {
    const stance = stances[f] ?? 'neutral';
    const size = Math.min(23, 12 + g.n * 1.6);
    const tag = stance === 'self' || stance === 'neutral' ? '' : ` · ${STANCE_NAME[stance]}`;
    return `<text class="realm-label st-${stance}" x="${g.x / g.n}" y="${g.y / g.n + 6}" font-size="${size}">${esc(factionName(f))}${tag}</text>`;
  }).join('');
};

/** Short strength for a counter: 4,500 → 4.5k. */
const kilo = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`);

/**
 * ROTK 14 / Civ 6 Settlement Nameplates & Commander Portrait Army Tokens.
 * The growing architectural castle sits directly on the SVG terrain above each plate,
 * while commander tokens perch cleanly beside the nameplate for one-click army selection.
 */
const nodesHtml = (
  game: Game,
  view: HumanPlayView,
  stances: Record<string, Stance>,
  siteMeta: Record<string, SiteMeta>,
): string => {
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  const known = knownTerritories(view);
  const courts = game.session?.world.courts ?? {};
  const city = game.session?.world.mazeCity;
  const world = game.session?.world;
  const activeRebTerrs = new Set(
    (world?.economy?.pendingRebellions ?? [])
      .filter(r => r.factionId === view.playerFactionId)
      .map(r => r.territoryId),
  );

  return view.territories.map(t => {
    const pos = t.id === city && space === WESTERN_SPACE
      ? { x: (PIT.x / space.width) * 100, y: (PIT.y / space.height) * 100 }
      : space.positions[t.id];
    if (!pos) return '';
    const here = commands.filter(c => c.targetTerritoryId === t.id && c.targetTerritoryId !== view.ownForces.find(f => f.id === c.forceId)?.territoryId);
    const attack = here.some(c => c.kind === 'ATTACK');
    const scout = !attack && here.some(c => c.kind === 'SCOUT') && !here.some(c => c.kind === 'REDEPLOY' || c.kind === 'WITHDRAW');
    const own = view.ownForces.filter(f => f.territoryId === t.id);
    const reports = view.enemyReports.filter(r => r.believedTerritoryId === t.id);
    const flash = game.mapFlash?.territoryId === t.id ? game.mapFlash : null;
    const fog = !known.has(t.id);
    const front = t.activeFront;
    const ourFront = front && (front.attackerFactionId === view.playerFactionId || t.ownerFactionId === view.playerFactionId);
    const stance = stances[t.ownerFactionId] ?? 'neutral';
    const castle = t.controlPoints.some(c => c.kind === 'castle');
    const seat = courts[t.ownerFactionId] === t.id;
    const selected = t.id === game.selectedTerritoryId;
    const meta = siteMeta[t.id];
    const developed = meta?.developed ?? 0;
    const fortified = meta?.fortified ?? 0;
    const hasReb = activeRebTerrs.has(t.id);
    const highUnrest = t.ownerFactionId === view.playerFactionId && ((meta?.unrest ?? 0) >= 55 || Boolean(meta?.occupied) || hasReb);

    // Show full city nameplate for player territories, capitals, fronts, active targets, armies, and intel;
    // far-away minor places (and the quiet Maze City) keep the map crisp until zoomed in.
    const isMaze = t.id === city;
    const major = stance === 'self' || (seat && !isMaze) || Boolean(front) || here.length > 0 || selected || own.length > 0 || reports.length > 0;
    const cls = [
      'node',
      `st-${stance}`,
      castle ? 'tier-castle' : 'tier-land',
      seat ? 'seat' : '',
      isMaze ? 'is-maze' : '',
      major ? 'major' : 'minor',
      selected ? 'selected' : '',
      attack ? 'target-attack' : scout ? 'target-scout' : here.length > 0 ? 'target-move' : '',
      front ? 'front' : '',
      ourFront ? 'our-front' : '',
      own.some(f => f.id === game.selectedForceId) ? 'has-selected-force' : '',
      fog ? 'fogged' : '',
      highUnrest ? 'unrest-alert' : '',
      mapMode === 'front' && !front && own.length === 0 ? 'quiet' : '',
    ].filter(Boolean).join(' ');

    // Commander portrait army token (one-click selects the commander directly)
    let ownToken = '';
    if (own.length > 0) {
      const lead = own.find(f => f.id === game.selectedForceId)
        ?? own.find(f => game.legal.some(c => c.forceId === f.id))
        ?? [...own].sort((a, b) => b.strength - a.strength)[0];
      const leadName = commanderName(view.playerFactionId, lead.commanderId);
      const totalStr = own.reduce((a, f) => a + f.strength, 0);
      const isSel = own.some(f => f.id === game.selectedForceId);
      const anyReady = own.some(f => game.legal.some(c => c.forceId === f.id));
      const picSrc = WESTERN_PORTRAITS[lead.commanderId];
      const picInner = picSrc
        ? `<img src="${picSrc}" alt="${esc(leadName)}" referrerPolicy="no-referrer"/>`
        : `<span class="at-monogram">${esc(leadName.slice(0, 1))}</span>`;
      const extra = own.length > 1 ? `<em class="at-stack">+${own.length - 1}</em>` : '';
      ownToken = `<button type="button" class="army-token own ${isSel ? 'sel' : ''} ${anyReady ? 'ready' : 'done'}" data-act="force" data-id="${lead.id}" title="${esc(`${leadName} (${own.length}부대 · 병력 ${totalStr.toLocaleString()})${anyReady ? ' · 명령 대기' : ' · 행동 완료'}`)}">`
        + `<span class="at-pic">${picInner}</span>`
        + `<span class="at-men">${kilo(totalStr)}${extra}</span>`
        + `</button>`;
    }

    const foeToken = reports.length > 0
      ? `<span class="army-token foe" title="적군 추정 병력 (마지막 정찰 보고)"><span class="at-foe-mark">⚔</span><span class="at-men">~${kilo(reports.reduce((a, r) => a + r.estimatedStrength, 0))}</span></span>`
      : '';

    const pct = front ? Math.round((front.depth / Math.max(1, front.totalControlPoints)) * 100) : 0;
    const frontTag = front && !fog
      ? `<span class="plate-front" title="${esc(factionName(front.attackerFactionId))}의 공세 (${pct}% 점령)">⚔ ${front.depth}/${front.totalControlPoints}</span>`
      : '';

    // Compact growth / fortification / unrest indicators on city nameplate
    const tierBits: string[] = [];
    if (!fog && developed > 0) tierBits.push(`<span class="plate-dev" title="영지 발전 ${developed}단계">${'★'.repeat(developed)}</span>`);
    if (!fog && fortified > 0) tierBits.push(`<span class="plate-fort" title="성벽 축성 ${fortified}단계">🛡${fortified}</span>`);
    const alertTag = hasReb
      ? `<span class="plate-alert reb" title="반란 봉기 발생!">🔥</span>`
      : highUnrest
        ? `<span class="plate-alert" title="${meta?.occupied ? '점령지 미안정' : '민심 불안'} (${meta?.unrest ?? 0})">${meta?.occupied ? '⚠' : '🔥'}</span>`
        : '';

    const shortName = t.name.split(' · ').at(-1) ?? t.name;
    const title = `${t.name} · ${factionName(t.ownerFactionId)}${fog ? ' · 시야 밖' : ''}${!fog && developed ? ` · 발전 ${developed}` : ''}${!fog && fortified ? ` · 축성 ${fortified}` : ''}${front ? ` · ${factionName(front.attackerFactionId)} ${front.depth}/${front.totalControlPoints} 점령 중 (${pct}%)` : ''}`;

    return `<div class="${cls}" data-id="${t.id}" style="left:${pos.x}%;top:${pos.y}%;--owner:${fillFor(stances, t.ownerFactionId)};--realm:${factionColor(t.ownerFactionId)}">
      ${ownToken || foeToken ? `<div class="army-tokens">${ownToken}${foeToken}</div>` : ''}
      <button type="button" class="plate" data-act="territory" data-id="${t.id}" title="${esc(title)}">
        <i class="plate-crest" aria-hidden="true"></i>
        ${seat ? '<span class="plate-crown" aria-hidden="true">♔</span>' : ''}
        <span class="plate-name">${esc(shortName)}</span>
        ${tierBits.length ? `<span class="plate-meta">${tierBits.join('')}</span>` : ''}
        ${alertTag}
        ${frontTag}
      </button>
      ${flash ? `<span class="node-flash flash-${flash.kind}">${esc(flash.label)}</span>` : ''}
    </div>`;
  }).join('');
};

/** Simplified live tactical overview rendered inside the bottom-left clickable minimap. */
const minimapSvgContent = (
  view: HumanPlayView,
  stances: Record<string, Stance>,
  known: Set<TerritoryId>,
  selectedTerritoryId: TerritoryId | null,
): { regions: string; markers: string } => {
  const regions = view.territories.map(t => {
    const pts = space.polygons[t.id];
    if (!pts) return '';
    const color = fillFor(stances, t.ownerFactionId);
    const fog = !known.has(t.id);
    const sel = t.id === selectedTerritoryId;
    return `<polygon class="mm-terr ${fog ? 'fogged' : ''} ${sel ? 'sel' : ''}" points="${pts}" fill="${color}"/>`;
  }).join('');

  const markers: string[] = [];
  for (const t of view.territories) {
    if (!t.activeFront || !known.has(t.id)) continue;
    const p = pt(t.id);
    if (!p) continue;
    markers.push(`<circle class="mm-front" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16"/>`);
  }
  for (const f of view.ownForces) {
    const p = pt(f.territoryId);
    if (!p) continue;
    markers.push(`<circle class="mm-own" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="11"/>`);
  }
  return { regions, markers: markers.join('') };
};

const legendFor = (): string => mapMode === 'realm'
  ? '<span>국경 띠: 세력 경계</span><span>양피지 음영: 시야 밖</span><span>⚔ 전선 돌파</span>'
  : mapMode === 'front'
    ? `<span><i class="sw" style="background:${STANCE_COLOR.self}"></i>우리 공세</span><span><i class="sw" style="background:${STANCE_COLOR.war}"></i>적 침공</span><span><i class="sw" style="background:#e6dcc2"></i>타국 교전</span>`
    : (Object.keys(STANCE_COLOR) as Stance[]).map(k => `<span><i class="sw" style="background:${STANCE_COLOR[k]}"></i>${STANCE_NAME[k]}</span>`).join('');

/** Who we are fighting, where, and who stands with us. Each line focuses the map. */
const warBoard = (game: Game, view: HumanPlayView, stances: Record<string, Stance>): string => {
  const me = view.playerFactionId;
  const mine = view.territories.filter(t => t.ownerFactionId === me);
  const attacking = view.territories.filter(t => t.activeFront?.attackerFactionId === me);
  const defending = mine.filter(t => t.activeFront && t.activeFront.attackerFactionId !== me);
  const short = (t: (typeof view.territories)[number]) => esc(t.name.split(' · ').at(-1) ?? t.name);
  const list = (s: Stance) => view.factionOrder.filter(f => stances[f] === s).map(f => esc(factionName(f))).join(', ');
  const line = (t: (typeof view.territories)[number], icon: string, text: string, cls: string) =>
    `<button class="wb-line ${cls}" data-act="focus-territory" data-id="${t.id}"><span>${icon}</span>${text}</button>`;
  return `
    <div class="wb-head"><i class="sw" style="background:${STANCE_COLOR.self}"></i><b>${esc(factionName(me))}</b><small>영지 ${mine.length}곳${list('war') ? ` · <em class="wb-war">교전 ${view.factionOrder.filter(f => stances[f] === 'war').length}</em>` : ''}</small></div>
    <div class="wb-row war"><small>교전 중</small><span>${list('war') || '없음'}</span></div>
    ${defending.map(t => line(t, '🛡', `${short(t)} — ${esc(factionName(t.activeFront!.attackerFactionId))}의 공격 ${t.activeFront!.depth}/${t.activeFront!.totalControlPoints}`, 'def')).join('')}
    ${attacking.map(t => line(t, '⚔', `${short(t)} — ${esc(factionName(t.ownerFactionId))} 땅 공략 ${t.activeFront!.depth}/${t.activeFront!.totalControlPoints}`, 'atk')).join('')}
    ${recentWar(game, view).slice(0, 4).map(e => `<button class="wb-line ${e.cls} past" data-act="focus-territory" data-id="${e.territoryId}"><span>R${e.round}</span>${esc(josaFix(e.text))}</button>`).join('')}
    ${list('ally') ? `<div class="wb-row ally"><small>동맹</small><span>${list('ally')}</span></div>` : ''}
    ${list('peace') ? `<div class="wb-row peace"><small>휴전</small><span>${list('peace')}</span></div>` : ''}
    <button class="wb-toggle ghost" data-act="war-board-toggle" aria-label="전황판 접고 펴기">⇅</button>`;
};

const draw = (game: Game): void => {
  if (!worldEl || !game.session) return;
  const view = game.view;
  const world = game.session.world;
  const stances = stancesOf(game, view);
  currentCity = world.mazeCity;
  const known = knownTerritories(view);
  const occupations = occupationsOf(view, known);
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  const selectedForce = view.ownForces.find(f => f.id === game.selectedForceId);
  const targets = new Set(commands.map(c => c.targetTerritoryId));
  const season = seasonOf(view.round);

  // Build per-territory architectural & status metadata (development, fortification, unrest)
  const siteMeta: Record<string, SiteMeta> = {};
  for (const t of view.territories) {
    const h = world.economy?.territories[t.id];
    siteMeta[t.id] = {
      developed: h?.developed ?? 0,
      fortified: fortificationOf(world, t.id),
      unrest: h?.unrest ?? 0,
      occupied: Boolean(h?.occupied),
      fogged: !known.has(t.id),
    };
  }

  worldEl.dataset.mode = mapMode;
  const viewport = stageEl?.querySelector<HTMLElement>('.map-viewport');
  if (viewport) viewport.dataset.season = season.id;

  const clips = worldEl.querySelector('.map-clips');
  if (clips && !clips.firstChild) clips.innerHTML = territoryClipsSvg();

  worldEl.querySelector('.map-regions')!.innerHTML = regionsSvg(game, view, targets, stances, occupations);
  const { bands, borders } = bordersAndBandsSvg(game, view, stances, occupations, known);
  worldEl.querySelector('.map-bands')!.innerHTML = bands;
  worldEl.querySelector('.map-borders')!.innerHTML = borders;

  const base = worldEl.querySelector('.map-base')!;
  if (!base.firstChild) base.innerHTML = baseMapSvg(space.width, space.height, space.polygons, view, space === WESTERN_SPACE);

  worldEl.querySelector('.map-roads')!.innerHTML = roadsSvg(view, pt);
  worldEl.querySelector('.map-march')!.innerHTML = marchPreviewSvg(selectedForce?.territoryId, commands, pt);

  const courts = world.courts ?? {};
  const city = world.mazeCity;
  worldEl.querySelector('.map-sites')!.innerHTML = sitesSvg(view, pt, courts, f => factionColor(f), siteMeta, city);
  worldEl.querySelector('.map-fronts')!.innerHTML = frontsSvg(view, occupations);
  worldEl.querySelector('.map-realms')!.innerHTML = mapMode === 'front' ? '' : realmLabelsSvg(view, stances);
  worldEl.querySelector('.map-nodes')!.innerHTML = nodesHtml(game, view, stances, siteMeta);

  // Update interactive strategic minimap
  const mm = minimapSvgContent(view, stances, known, game.selectedTerritoryId);
  const mmRegions = stageEl?.querySelector('.mm-regions');
  if (mmRegions) mmRegions.innerHTML = mm.regions;
  const mmMarkers = stageEl?.querySelector('.mm-markers');
  if (mmMarkers) mmMarkers.innerHTML = mm.markers;
  const mmTitle = stageEl?.querySelector('.mm-title');
  if (mmTitle) mmTitle.textContent = `${season.glyph} ${season.title}`;
  syncMinimapViewport();

  stageEl?.querySelectorAll<HTMLElement>('[data-act="map-mode"]').forEach(b => b.classList.toggle('on', b.dataset.mode === mapMode));
  const legend = stageEl?.querySelector('.map-legend');
  if (legend) legend.innerHTML = legendFor();
  const board = stageEl?.querySelector('.war-board');
  if (board) board.innerHTML = warBoard(game, view, stances);
  if (game.focusTerritoryId) {
    focusOn(game.focusTerritoryId);
    game.focusTerritoryId = null;
  }
};

export const legendHtml = `<div class="map-legend" aria-hidden="true"></div>`;

/** One shared stage object, so every screen that shows the map keeps the same element. */
export const mapStage = (game: Game): Stage => ({
  key: `map:${game.scenarioId}`,
  html: '',
  mount(el) {
    stageEl = el;
    space = spaceFor(game);
    el.innerHTML = `
      <div class="map-viewport" data-season="spring">
        <div class="map-world" style="width:${space.width}px;height:${space.height}px">
          <svg class="map-svg" viewBox="0 0 ${space.width} ${space.height}" width="${space.width}" height="${space.height}">
            <defs>${SITE_SYMBOLS}${BASE_DEFS}
              <marker id="arrow-self" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#f2c14e"/></marker>
              <marker id="arrow-war" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#e5483b"/></marker>
              <marker id="arrow-other" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#d8cfb8"/></marker>
              <marker id="march-attack" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="5.2" markerHeight="5.2" orient="auto"><path d="M1,1 L11,6 L1,11 L3.5,6 z" fill="#ff6b57" stroke="#240b08" stroke-width=".8"/></marker>
              <marker id="march-move" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.8" markerHeight="4.8" orient="auto"><path d="M1,1 L11,6 L1,11 L3.5,6 z" fill="#82c4ff" stroke="#0c1c2c" stroke-width=".8"/></marker>
              <marker id="march-scout" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="4.6" markerHeight="4.6" orient="auto"><path d="M1,1 L11,6 L1,11 L3.5,6 z" fill="#70d696" stroke="#0e2618" stroke-width=".8"/></marker>
            </defs>
            <defs class="map-clips"></defs>
            <g class="map-base"></g>
            <g class="map-regions"></g>
            <g class="map-bands"></g>
            <g class="map-borders"></g>
            <g class="map-roads"></g>
            <g class="map-passages">${space.passages.map(p => `<polyline points="${p}"/>`).join('')}</g>
            <g class="map-march"></g>
            <g class="map-sites"></g>
            <g class="map-fronts"></g>
            <g class="map-realms"></g>
            <rect class="map-season-veil" width="${space.width}" height="${space.height}"/>
            <rect class="map-vignette" width="${space.width}" height="${space.height}" fill="url(#map-vignette)"/>
          </svg>
          <div class="map-nodes"></div>
        </div>
      </div>
      <div class="map-tools">
        <button data-act="map-zoom" data-dir="in" aria-label="확대">＋</button>
        <button data-act="map-zoom" data-dir="out" aria-label="축소">－</button>
        <button data-act="map-fit" aria-label="전체 보기">전체</button>
        <span class="map-tools-gap"></span>
        <button data-act="map-mode" data-mode="stance" title="우리·동맹·적·중립으로 칠한다">피아</button>
        <button data-act="map-mode" data-mode="realm" title="세력마다 고유 색">세력</button>
        <button data-act="map-mode" data-mode="front" title="전선만 강조">전선</button>
      </div>
      <div class="map-minimap" aria-label="전략 미니맵">
        <div class="mm-head">
          <span class="mm-title">전략도</span>
          <button type="button" class="mm-toggle" data-act="minimap-toggle" aria-label="미니맵 접기·펴기" title="미니맵 접기·펴기">▾</button>
        </div>
        <div class="mm-body">
          <svg class="mm-svg" viewBox="0 0 ${space.width} ${space.height}" preserveAspectRatio="xMidYMid meet">
            <rect class="mm-sea" width="${space.width}" height="${space.height}"/>
            <g class="mm-regions"></g>
            <g class="mm-markers"></g>
            <rect class="mm-viewport" x="0" y="0" width="${space.width}" height="${space.height}"/>
          </svg>
        </div>
      </div>
      <div class="war-board"></div>
      ${legendHtml}`;
    worldEl = el.querySelector<HTMLElement>('.map-world');
    minimapViewportEl = el.querySelector<SVGRectElement>('.mm-viewport');
    wirePanZoom(el.querySelector<HTMLElement>('.map-viewport')!);
    const mmSvg = el.querySelector<SVGSVGElement>('.mm-svg');
    if (mmSvg) wireMinimap(mmSvg);
    resizeObserver = new ResizeObserver(() => { if (camera.touched) applyCamera(); else fit(); });
    resizeObserver.observe(el);
    if (!camera.fitted || !camera.touched) fit(); else applyCamera();
  },
  update() {
    draw(game);
  },
  unmount() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    minimapViewportEl = null;
    worldEl = null;
    stageEl = null;
  },
});

export const mapZoom = (dir: 'in' | 'out'): void => {
  if (!stageEl) return;
  zoomAt(dir === 'in' ? 1.4 : 1 / 1.4, stageEl.clientWidth / 2, stageEl.clientHeight / 2);
};

export const mapFit = (): void => {
  camera.touched = false;
  fit();
};

/** New campaign: forget the old camera. */
export const resetMapCamera = (): void => {
  camera.fitted = false;
  camera.touched = false;
};

/** Focus the camera on a territory (from the war board). */
export const mapFocus = (territoryId: TerritoryId): void => focusOn(territoryId);
