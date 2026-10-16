// Strategic map stage: the whole board fills the stage; wheel zooms, drag pans.
// The camera lives here so it survives re-renders and screen changes that keep
// the map (strategy, pre-battle, world reactions).
import { GRAPHICS_TERRITORY_POLYGONS, GRAPHICS_TERRITORY_POSITIONS } from '../graphics/map-layout.ts';
import { WESTERN_MAP_PASSAGES, WESTERN_MAP_POLYGONS, WESTERN_MAP_POSITIONS } from '../graphics/western-map-layout.ts';
import type { HumanPlayView, TerritoryId } from '../regional/index.ts';
import type { Game } from './game.ts';
import type { Stage } from './layout.ts';
import { factionColor } from './art.ts';
import { esc, factionName, num } from './text.ts';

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
  polygons: WESTERN_MAP_POLYGONS,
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
const LABEL_ZOOM = 1.35;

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
  camera.x = w <= sw ? (sw - w) / 2 : Math.min(0, Math.max(sw - w, camera.x));
  camera.y = h <= sh ? (sh - h) / 2 : Math.min(0, Math.max(sh - h, camera.y));
};

const applyCamera = (): void => {
  if (!worldEl) return;
  clampCamera();
  worldEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
  worldEl.style.setProperty('--inv', String(1 / camera.scale));
  worldEl.classList.toggle('show-labels', camera.scale >= fitScale() * LABEL_ZOOM);
};

const fit = (): void => {
  camera.scale = fitScale();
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
  camera.scale = Math.max(camera.scale, fitScale() * 1.6);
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

const regionsSvg = (game: Game, view: HumanPlayView, targets: Set<TerritoryId>): string =>
  view.territories.map(t => {
    const points = space.polygons[t.id];
    if (!points) return '';
    const cls = [
      'region',
      t.id === game.selectedTerritoryId ? 'selected' : '',
      targets.has(t.id) ? 'target' : '',
      t.activeFront ? 'front' : '',
      t.ownerFactionId === view.playerFactionId ? 'own' : '',
    ].join(' ');
    return `<polygon class="${cls}" data-act="territory" data-id="${t.id}" points="${points}" style="--owner:${factionColor(t.ownerFactionId)}"/>`;
  }).join('');

const nodesHtml = (game: Game, view: HumanPlayView): string => {
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  return view.territories.map((t, index) => {
    const pos = space.positions[t.id];
    if (!pos) return '';
    const here = commands.filter(c => c.targetTerritoryId === t.id && c.targetTerritoryId !== view.ownForces.find(f => f.id === c.forceId)?.territoryId);
    const attack = here.some(c => c.kind === 'ATTACK');
    const own = view.ownForces.filter(f => f.territoryId === t.id);
    const reports = view.enemyReports.filter(r => r.believedTerritoryId === t.id);
    const flash = game.mapFlash?.territoryId === t.id ? game.mapFlash : null;
    const cls = [
      'node',
      t.id === game.selectedTerritoryId ? 'selected' : '',
      attack ? 'target-attack' : here.length > 0 ? 'target-move' : '',
      t.activeFront ? 'front' : '',
      own.length > 0 ? 'has-own' : '',
      own.some(f => f.id === game.selectedForceId) ? 'has-selected-force' : '',
    ].join(' ');
    const intel = reports.length > 0
      ? `<span class="node-intel" title="마지막 보고">적 ~${num(reports.reduce((sum, r) => sum + r.estimatedStrength, 0))}</span>`
      : '';
    return `<button class="${cls}" data-act="territory" data-id="${t.id}"
        style="left:${pos.x}%;top:${pos.y}%;--owner:${factionColor(t.ownerFactionId)}"
        title="${esc(t.name)} · ${esc(factionName(t.ownerFactionId))}${t.activeFront ? ` · 전선 ${t.activeFront.depth}/${t.activeFront.totalControlPoints}` : ''}">
      <span class="node-dot">${index + 1}</span>
      ${own.length > 0 ? `<span class="node-flag" aria-label="아군 ${own.length}">⚑${own.length > 1 ? own.length : ''}</span>` : ''}
      ${t.activeFront ? '<span class="node-front" aria-label="전선">!</span>' : ''}
      <span class="node-label">${esc(t.name.split(' · ').at(-1) ?? t.name)}</span>
      ${intel}
      ${flash ? `<span class="node-flash flash-${flash.kind}">${esc(flash.label)}</span>` : ''}
    </button>`;
  }).join('');
};

const draw = (game: Game): void => {
  if (!worldEl || !game.session) return;
  const view = game.view;
  const commands = game.selectedForceId ? game.legal.filter(c => c.forceId === game.selectedForceId) : [];
  const targets = new Set(commands.map(c => c.targetTerritoryId));
  worldEl.querySelector('.map-regions')!.innerHTML = regionsSvg(game, view, targets);
  worldEl.querySelector('.map-nodes')!.innerHTML = nodesHtml(game, view);
  if (game.focusTerritoryId) {
    focusOn(game.focusTerritoryId);
    game.focusTerritoryId = null;
  }
};

export const legendHtml = `<div class="map-legend" aria-hidden="true"><span>⚑ 아군</span><span>! 전선</span><span class="lg-attack">공격 가능</span><span class="lg-move">이동 가능</span></div>`;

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
            ${space.image ? `<image href="${space.image.href}" width="${space.image.width}" height="${space.image.height}"/>` : `<rect class="map-sea" width="${space.width}" height="${space.height}"/>`}
            <g class="map-regions"></g>
            <g class="map-passages">${space.passages.map(p => `<polyline points="${p}"/>`).join('')}</g>
          </svg>
          <div class="map-nodes"></div>
        </div>
      </div>
      <div class="map-tools">
        <button data-act="map-zoom" data-dir="in" aria-label="확대">＋</button>
        <button data-act="map-zoom" data-dir="out" aria-label="축소">－</button>
        <button data-act="map-fit" aria-label="전체 보기">전체</button>
      </div>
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

