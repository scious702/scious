// Strategic map stage: the whole board fills the stage; wheel zooms, drag pans.
// The camera lives here so it survives re-renders and screen changes that keep
// the map (strategy, pre-battle, world reactions).
import { GRAPHICS_TERRITORY_POLYGONS, GRAPHICS_TERRITORY_POSITIONS } from '../graphics/map-layout.ts';
import { WESTERN_MAP_PASSAGES, WESTERN_MAP_POSITIONS } from '../graphics/western-map-layout.ts';
import { WESTERN_V2_POLYGONS } from '../graphics/western-layout-v2.ts';
import { buildHumanPublicDevelopments, type HumanPlayView, type TerritoryId } from '../regional/index.ts';
import type { Game } from './game.ts';
import { SITE_SYMBOLS, roadsSvg, sitesSvg } from './map-features.ts';
import { BASE_DEFS, CITY_R, PIT, baseMapSvg, basinShares, borderSegments } from './map-base.ts';
import type { Stage } from './layout.ts';
import { factionColor } from './art.ts';
import { esc, factionName, josa as josaFix, knownTerritories, num } from './text.ts';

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
  image: { href: '/assets/western/world-geography-v08.png', width: 1536, height: 1024 },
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

const spaceFor = (game: Game): MapSpace => game.scenarioId === 'western_campaign' ? WESTERN_SPACE : SMALL_SPACE;

// ---- camera ----

const camera = { scale: 1, x: 0, y: 0, fitted: false, touched: false };
const MAX_ZOOM = 4;
const LABEL_ZOOM = 1.9;

let stageEl: HTMLElement | null = null;
let worldEl: HTMLElement | null = null;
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

const applyCamera = (): void => {
  if (!worldEl) return;
  clampCamera();
  worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
  worldEl.style.setProperty('--inv', String(1 / camera.scale));
  worldEl.classList.toggle('show-labels', camera.scale >= fitScale() * LABEL_ZOOM);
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

const focusOn = (territoryId: TerritoryId): void => {
  const pos = space.positions[territoryId];
  if (!pos || !stageEl) return;
  camera.scale = Math.max(camera.scale, fitScale() * 1.9);
  camera.x = stageEl.clientWidth / 2 - (pos.x / 100) * space.width * camera.scale;
  camera.y = stageEl.clientHeight / 2 - (pos.y / 100) * space.height * camera.scale;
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

// ---- drawing ----

/** How the map colours territories. Realm view shows each nation clearly; stance highlights diplomacy. */
export type MapMode = 'stance' | 'realm' | 'front';
let mapMode: MapMode = 'realm';
export const setMapMode = (mode: MapMode): void => { mapMode = mode; };

export type Stance = 'self' | 'ally' | 'war' | 'peace' | 'neutral';
export const STANCE_COLOR: Record<Stance, string> = { self: '#f2c14e', ally: '#46c483', war: '#e5483b', peace: '#7fb6e6', neutral: '#8c8270' };
export const STANCE_NAME: Record<Stance, string> = { self: '우리', ally: '동맹', war: '교전 중', peace: '휴전·조공', neutral: '중립' };

/**
 * The player's standing with every realm, from what the player knows: their
 * own treaties, and the fronts on the map (a front between us is a war).
 */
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
  // A realm that fought us in the last three rounds is still at war with us.
  for (const d of recentWar(game, view)) if (out[d.enemy] === 'neutral') out[d.enemy] = 'war';
  for (const f of view.allyFactionIds ?? []) out[f] = 'ally';
  for (const t of game.session?.world.economy?.truces ?? []) {
    if (t.untilRound < view.round) continue;
    const other = t.a === me ? t.b : t.b === me ? t.a : null;
    if (other && out[other] !== 'ally') out[other] = 'peace';
  }
  return out;
};

/** Friend-or-foe paints diplomatic stances cleanly; realm mode paints each nation's own colour. */
const fillFor = (stances: Record<string, Stance>, owner: string): string => {
  if (mapMode !== 'stance') return factionColor(owner);
  return STANCE_COLOR[stances[owner] ?? 'neutral'];
};

/** The maze city's marker sits beside the pit, not at its territory's old label point. */
let currentCity: TerritoryId | undefined;
const pt = (id: TerritoryId): { x: number; y: number } | undefined => {
  if (id === currentCity && space === WESTERN_SPACE) return { x: PIT.x, y: PIT.y - CITY_R };
  const p = space.positions[id];
  return p ? { x: (p.x / 100) * space.width, y: (p.y / 100) * space.height } : undefined;
};

const regionsSvg = (game: Game, view: HumanPlayView, targets: Set<TerritoryId>, stances: Record<string, Stance>): string => {
  const known = knownTerritories(view);
  const city = space === WESTERN_SPACE ? game.session?.world.mazeCity : undefined;
  // On the gap-free layout the city's shape is its own ring: nobody inherits old land.
  const heir = undefined as TerritoryId | undefined;
  const shares = space === WESTERN_SPACE ? basinShares(space.polygons, city) : {};
  return view.territories.map(t => {
    const points = space.polygons[t.id];
    if (!points) return '';
    const cls = [
      'terr',
      `st-${stances[t.ownerFactionId] ?? 'neutral'}`,
      t.id === game.selectedTerritoryId ? 'selected' : '',
      targets.has(t.id) ? 'target' : '',
      t.activeFront ? 'front' : '',
      t.ownerFactionId === view.playerFactionId ? 'own' : '',
      t.id === city ? 'city' : '',
      known.has(t.id) ? '' : 'fogged',
    ].join(' ');
    // One group per territory: its own shape, its slice of the open ground, and (for the heir)
    // the city's old shape all read as one piece of land, in one colour.
    const parts: string[] = [];
    const share = shares[t.id];
    if (share) parts.push(`<path class="fill basin-share" d="${share.path}"/>`);
    if (t.id !== city) parts.push(`<polygon class="fill" points="${points}"/>`);
    if (t.id === heir && city && space.polygons[city]) parts.push(`<polygon class="fill" points="${space.polygons[city]}"/>`);
    if (!known.has(t.id) && t.id !== city) parts.push(`<polygon class="fog-veil" points="${points}"/>`);
    return `<g class="${cls}" data-act="territory" data-id="${t.id}" style="--owner:${fillFor(stances, t.ownerFactionId)};--realm:${factionColor(t.ownerFactionId)}">${parts.join('')}</g>`;
  }).join('');
};

/**
 * Borders: thin between territories of one realm, strong between realms,
 * none where a territory runs on into its own slice of the open ground.
 * The selected territory is outlined on top.
 */
const bordersSvg = (game: Game, view: HumanPlayView): string => {
  const city = space === WESTERN_SPACE ? game.session?.world.mazeCity : undefined;
  const segs = borderSegments(space.polygons, city);
  const owner = new Map(view.territories.map(t => [t.id, t.ownerFactionId]));
  const me = view.playerFactionId;
  const inner: string[] = [];
  const realm: string[] = [];
  const ours: string[] = [];
  const sel: string[] = [];
  const selected = game.selectedTerritoryId;
  for (const g of segs) {
    const d = `M${g.x1.toFixed(1)},${g.y1.toFixed(1)}L${g.x2.toFixed(1)},${g.y2.toFixed(1)}`;
    const oa = owner.get(g.a);
    const ob = g.b ? owner.get(g.b) : undefined;
    if (oa !== ob) realm.push(d); else inner.push(d);
    if ((oa === me) !== (ob === me)) ours.push(d);
    if (selected && (g.a === selected || g.b === selected)) sel.push(d);
  }
  return `<path class="border-inner" d="${inner.join('')}"/><path class="border-realm" d="${realm.join('')}"/>`
    + `<path class="border-ours" d="${ours.join('')}"/><path class="border-selected" d="${sel.join('')}"/>`;
};

/** Arrows for every front the player can see: from the attacker's nearest land to the contested territory. */
const frontsSvg = (view: HumanPlayView): string => {
  const known = knownTerritories(view);
  const byId = new Map(view.territories.map(t => [t.id, t]));
  return view.territories.filter(t => t.activeFront && known.has(t.id)).map(t => {
    const attacker = t.activeFront!.attackerFactionId;
    const to = pt(t.id);
    if (!to) return '';
    const origin = t.adjacentTerritoryIds.map(id => byId.get(id)).find(n => n?.ownerFactionId === attacker);
    const from = origin ? pt(origin.id) : undefined;
    const kind = attacker === view.playerFactionId ? 'self' : t.ownerFactionId === view.playerFactionId ? 'war' : 'other';
    const color = kind === 'self' ? STANCE_COLOR.self : kind === 'war' ? STANCE_COLOR.war : '#d8cfb8';
    let arrow = '';
    if (from) {
      // Stop short of the node so the head shows.
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      arrow = `<line class="front-arrow k-${kind}" x1="${from.x}" y1="${from.y}" x2="${to.x - (dx / len) * 18}" y2="${to.y - (dy / len) * 18}" stroke="${color}" marker-end="url(#arrow-${kind})"/>`;
    }
    return `${arrow}<circle class="front-ring k-${kind}" cx="${to.x}" cy="${to.y}" r="19" stroke="${color}"/>`;
  }).join('');
};

/** Each realm's name over the middle of the land the player can see of it. */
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
    const size = Math.min(22, 11 + g.n * 1.6);
    const tag = stance === 'self' || stance === 'neutral' ? '' : ` · ${STANCE_NAME[stance]}`;
    return `<text class="realm-label st-${stance}" x="${g.x / g.n}" y="${g.y / g.n + 6}" font-size="${size}">${esc(factionName(f))}${tag}</text>`;
  }).join('');
};

/** Short strength for a counter: 4,500 → 4.5k. */
const kilo = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${n}`);

/**
 * Territory markers, after how campaign maps do it (Total War, Crusader
 * Kings, Nobunaga's Ambition, Civilization): no ID numbers; a settlement
 * plate in the owner's colour is the thing you click; castles and courts are
 * bigger than plain land; armies are separate counters beside the plate;
 * minor places show only their icon until you zoom in.
 */
const nodesHtml = (game: Game, view: HumanPlayView, stances: Record<string, Stance>): string => {
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  const known = knownTerritories(view);
  const courts = game.session?.world.courts ?? {};
  const city = game.session?.world.mazeCity;
  return view.territories.map(t => {
    const pos = t.id === city && space === WESTERN_SPACE
      ? { x: (PIT.x / space.width) * 100, y: ((PIT.y - CITY_R - 22) / space.height) * 100 }
      : space.positions[t.id];
    if (!pos) return '';
    const here = commands.filter(c => c.targetTerritoryId === t.id && c.targetTerritoryId !== view.ownForces.find(f => f.id === c.forceId)?.territoryId);
    const attack = here.some(c => c.kind === 'ATTACK');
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
    // What needs its name even from afar; castles and courts get theirs once zoomed in.
    // The maze city is one more town on the map, named once you zoom in like any other.
    const major = stance === 'self' || Boolean(front) || here.length > 0 || selected || own.length > 0 || reports.length > 0;
    const cls = [
      'node',
      `st-${stance}`,
      castle ? 'tier-castle' : 'tier-land',
      seat ? 'seat' : '',
      major ? 'major' : 'minor',
      selected ? 'selected' : '',
      attack ? 'target-attack' : here.length > 0 ? 'target-move' : '',
      front ? 'front' : '',
      ourFront ? 'our-front' : '',
      own.some(f => f.id === game.selectedForceId) ? 'has-selected-force' : '',
      fog ? 'fogged' : '',
      mapMode === 'front' && !front && own.length === 0 ? 'quiet' : '',
    ].join(' ');
    const icon = seat ? 'site-crown' : castle ? 'site-castle' : 'site-tower';
    const ownCounter = own.length
      ? `<span class="counter own ${own.some(f => f.id === game.selectedForceId) ? 'sel' : ''}" title="아군 ${own.length}부대">⚑ ${kilo(own.reduce((a, f) => a + f.strength, 0))}</span>`
      : '';
    const foeCounter = reports.length
      ? `<span class="counter foe" title="마지막 보고 · 추정">적 ~${kilo(reports.reduce((a, r) => a + r.estimatedStrength, 0))}</span>`
      : '';
    const frontTag = front && !fog
      ? `<span class="plate-front" title="${esc(factionName(front.attackerFactionId))}의 공세">⚔ ${front.depth}/${front.totalControlPoints}</span>`
      : '';
    const title = `${t.name} · ${factionName(t.ownerFactionId)}${fog ? ' · 시야 밖' : ''}${front ? ` · ${factionName(front.attackerFactionId)}의 공세 ${front.depth}/${front.totalControlPoints}` : ''}`;
    return `<button class="${cls}" data-act="territory" data-id="${t.id}"
        style="left:${pos.x}%;top:${pos.y}%;--owner:${fillFor(stances, t.ownerFactionId)};--realm:${factionColor(t.ownerFactionId)}" title="${esc(title)}">
      <span class="plate">
        <svg class="plate-icon" viewBox="-10 -12 20 22" aria-hidden="true"><use href="#${icon}" x="-10" y="-11" width="20" height="20"/></svg>
        <span class="plate-name">${esc(t.name.split(' · ').at(-1) ?? t.name)}</span>
        ${frontTag}
      </span>
      ${ownCounter || foeCounter ? `<span class="counters">${ownCounter}${foeCounter}</span>` : ''}
      ${flash ? `<span class="node-flash flash-${flash.kind}">${esc(flash.label)}</span>` : ''}
    </button>`;
  }).join('');
};

const legendFor = (): string => mapMode === 'realm'
  ? '<span>세력마다 고유 색</span><span>⚔ 공세 중 (점령 진행)</span><span>→ 공세 방향</span><span>빗금: 적 병력 안 보임</span>'
  : mapMode === 'front'
    ? `<span><i class="sw" style="background:${STANCE_COLOR.self}"></i>우리 공세</span><span><i class="sw" style="background:${STANCE_COLOR.war}"></i>우리를 향한 공세</span><span><i class="sw" style="background:#d8cfb8"></i>다른 나라끼리</span>`
    : (Object.keys(STANCE_COLOR) as Stance[]).map(k => `<span><i class="sw" style="background:${STANCE_COLOR[k]}"></i>${STANCE_NAME[k]}</span>`).join('') + '<span>⚔ 전선</span><span>빗금: 적 병력 안 보임</span>';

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
  const stances = stancesOf(game, view);
  currentCity = game.session.world.mazeCity;
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  const targets = new Set(commands.map(c => c.targetTerritoryId));
  worldEl.dataset.mode = mapMode;
  worldEl.querySelector('.map-regions')!.innerHTML = regionsSvg(game, view, targets, stances);
  worldEl.querySelector('.map-borders')!.innerHTML = bordersSvg(game, view);
  const base = worldEl.querySelector('.map-base')!;
  if (!base.firstChild) base.innerHTML = baseMapSvg(space.width, space.height, space.polygons, view, space === WESTERN_SPACE);
  worldEl.querySelector('.map-roads')!.innerHTML = roadsSvg(view, pt);
  const courts = game.session.world.courts ?? {};
  const city = game.session.world.mazeCity;
  const cityMark = city && space === WESTERN_SPACE
    ? `<g class="maze-city"><use href="#site-town" x="${PIT.x - 6}" y="${PIT.y - CITY_R - 7}" width="12" height="12"/></g>`
    : '';
  worldEl.querySelector('.map-sites')!.innerHTML = sitesSvg(view, pt, courts, f => factionColor(f)) + cityMark;
  worldEl.querySelector('.map-fronts')!.innerHTML = frontsSvg(view);
  worldEl.querySelector('.map-realms')!.innerHTML = mapMode === 'front' ? '' : realmLabelsSvg(view, stances);
  worldEl.querySelector('.map-nodes')!.innerHTML = nodesHtml(game, view, stances);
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
      <div class="map-viewport">
        <div class="map-world" style="width:${space.width}px;height:${space.height}px">
          <svg class="map-svg" viewBox="0 0 ${space.width} ${space.height}" width="${space.width}" height="${space.height}">
            <defs>${SITE_SYMBOLS}${BASE_DEFS}
              <marker id="arrow-self" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#f2c14e"/></marker>
              <marker id="arrow-war" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#e5483b"/></marker>
              <marker id="arrow-other" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#d8cfb8"/></marker>
              <pattern id="fog-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#2b2b31"/><line x1="0" y1="0" x2="0" y2="8" stroke="#4a4a52" stroke-width="3"/></pattern>
            </defs>
            <g class="map-base"></g>
            <g class="map-regions"></g>
            <g class="map-borders"></g>
            <g class="map-roads"></g>
            <g class="map-passages">${space.passages.map(p => `<polyline points="${p}"/>`).join('')}</g>
            <g class="map-sites"></g>
            <g class="map-fronts"></g>
            <g class="map-realms"></g>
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
      <div class="war-board"></div>
      ${legendHtml}`;
    worldEl = el.querySelector<HTMLElement>('.map-world');
    wirePanZoom(el.querySelector<HTMLElement>('.map-viewport')!);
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
