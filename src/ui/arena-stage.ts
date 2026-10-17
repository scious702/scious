// Battle arena stage: a top-down field drawn on a canvas. Armies are blocks.
// The enemy is drawn only as the player perceives it (seen now, or a faded
// "last seen" ghost).
import { KIND_NAME, SLOT_NAME, type ArmyPlan, type Commander, type Slot, type UnitKind } from '../arena/roster.ts';
import { FIELD, armyById, playerView, type Army, type Battle, type Terrain } from '../arena/sim.ts';
import type { Stage } from './layout.ts';

const COLORS = {
  ground: '#3c4a30',
  groundLine: '#4a5a3a',
  forest: '#1f3220',
  forestEdge: '#2c4a2c',
  player: '#5b8fd6',
  playerDark: '#2c4f80',
  enemy: '#c9574c',
  enemyDark: '#7c2c26',
  text: '#f2ecd8',
  warn: '#e8b34f',
};

let canvas: HTMLCanvasElement | null = null;

interface View { scale: number; ox: number; oy: number }

const fitView = (c: HTMLCanvasElement): View => {
  const rect = c.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const scale = Math.min(w / (FIELD.width + 6), h / (FIELD.height + 6));
  return { scale, ox: (w - FIELD.width * scale) / 2, oy: (h - FIELD.height * scale) / 2 };
};

const drawField = (ctx: CanvasRenderingContext2D, v: View, terrain: Terrain): void => {
  ctx.fillStyle = '#20281c';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = COLORS.ground;
  ctx.fillRect(v.ox, v.oy, FIELD.width * v.scale, FIELD.height * v.scale);
  ctx.strokeStyle = COLORS.groundLine;
  ctx.lineWidth = 1;
  for (let x = 20; x < FIELD.width; x += 20) {
    ctx.beginPath();
    ctx.moveTo(v.ox + x * v.scale, v.oy);
    ctx.lineTo(v.ox + x * v.scale, v.oy + FIELD.height * v.scale);
    ctx.stroke();
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(v.ox, v.oy, FIELD.width * v.scale, FIELD.height * v.scale);
  ctx.clip();
  for (const h of terrain.hills) {
    // Contour rings: higher ground is lighter.
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = ['#56603b', '#646d44', '#737b4d'][k];
      ctx.beginPath();
      ctx.arc(v.ox + h.x * v.scale, v.oy + h.y * v.scale, h.r * v.scale * (1 - k * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const r = terrain.river;
  if (r) {
    ctx.fillStyle = '#2f5d7a';
    ctx.fillRect(v.ox + (r.x - r.halfWidth) * v.scale, v.oy, r.halfWidth * 2 * v.scale, FIELD.height * v.scale);
    ctx.fillStyle = '#7b8a5a';
    for (const f of r.fords) ctx.fillRect(v.ox + (r.x - r.halfWidth) * v.scale, v.oy + (f - r.fordHalf) * v.scale, r.halfWidth * 2 * v.scale, r.fordHalf * 2 * v.scale);
    ctx.fillStyle = '#f2ecd8aa';
    ctx.font = `${Math.max(10, 2.2 * v.scale)}px "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    for (const f of r.fords) ctx.fillText('여울', v.ox + r.x * v.scale, v.oy + (f + 0.8) * v.scale);
  }
  ctx.restore();
  for (const f of terrain.forests) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(v.ox, v.oy, FIELD.width * v.scale, FIELD.height * v.scale);
    ctx.clip();
    ctx.fillStyle = COLORS.forest;
    ctx.strokeStyle = COLORS.forestEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(v.ox + f.x * v.scale, v.oy + f.y * v.scale, f.r * v.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // A few tree dots so it reads as woods.
    ctx.fillStyle = COLORS.forestEdge;
    for (let i = 0; i < 18; i++) {
      const a = i * 2.39;
      const r = (f.r - 2) * Math.sqrt((i + 0.5) / 18);
      ctx.beginPath();
      ctx.arc(v.ox + (f.x + Math.cos(a) * r) * v.scale, v.oy + (f.y + Math.sin(a) * r) * v.scale, 1.1 * v.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
};

const blockSize = (men: number): { w: number; d: number } => ({ w: 4 + Math.sqrt(Math.max(0, men)) / 3.5, d: 3.4 });

interface Block {
  x: number; y: number; facing: number; men: number; kind: UnitKind;
  side: 'player' | 'enemy'; label: string; sub?: string; morale?: number;
  ghost?: boolean; routing?: boolean; highlight?: boolean;
}

const drawBlock = (ctx: CanvasRenderingContext2D, v: View, b: Block, t: number): void => {
  const { w, d } = blockSize(b.men);
  const s = v.scale;
  const fill = b.side === 'player' ? COLORS.player : COLORS.enemy;
  const dark = b.side === 'player' ? COLORS.playerDark : COLORS.enemyDark;
  ctx.save();
  ctx.translate(v.ox + b.x * s, v.oy + b.y * s);
  if (b.routing) ctx.translate(Math.sin(t / 60 + b.x) * s * 0.4, 0);
  ctx.save();
  ctx.rotate(b.facing);
  ctx.globalAlpha = b.ghost ? 0.35 : b.routing ? 0.55 : 1;
  // Body: depth along facing (x), width across it (y).
  ctx.fillStyle = dark;
  ctx.fillRect(-d / 2 * s, -w / 2 * s, d * s, w * s);
  ctx.fillStyle = fill;
  ctx.fillRect((-d / 2 + 0.4) * s, (-w / 2 + 0.4) * s, (d - 0.8) * s, (w - 0.8) * s);
  // Ranks: dots for infantry, a wedge for cavalry.
  ctx.fillStyle = dark;
  if (b.kind === 'cavalry') {
    ctx.beginPath();
    ctx.moveTo((d / 2 + 1.6) * s, 0);
    ctx.lineTo((d / 2) * s, (-w / 2) * s);
    ctx.lineTo((d / 2) * s, (w / 2) * s);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  } else if (b.kind === 'spear') {
    // Two ranks plus spear points sticking out the front.
    for (let row = -1; row <= 1; row += 2) {
      for (let k = -w / 2 + 1; k < w / 2 - 0.5; k += 1.2) ctx.fillRect(row * 0.8 * s - 0.25 * s, k * s, 0.5 * s, 0.5 * s);
    }
    ctx.strokeStyle = '#e8e2cc';
    ctx.lineWidth = Math.max(1, 0.25 * s);
    for (let k = -w / 2 + 0.8; k < w / 2; k += 1.4) {
      ctx.beginPath();
      ctx.moveTo((d / 2) * s, k * s);
      ctx.lineTo((d / 2 + 1.5) * s, k * s);
      ctx.stroke();
    }
  } else if (b.kind === 'archer') {
    // A thin loose line with a bow-curve in front.
    for (let k = -w / 2 + 1; k < w / 2 - 0.5; k += 1.6) ctx.fillRect(-0.25 * s, k * s, 0.5 * s, 0.5 * s);
    ctx.strokeStyle = fill;
    ctx.lineWidth = Math.max(1, 0.5 * s);
    ctx.beginPath();
    ctx.ellipse((d / 2) * s, 0, 1.4 * s, (w / 2) * s, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  } else {
    for (let row = -1; row <= 1; row += 2) {
      for (let k = -w / 2 + 1; k < w / 2 - 0.5; k += 1.2) {
        ctx.fillRect(row * 0.8 * s - 0.25 * s, k * s, 0.5 * s, 0.5 * s);
      }
    }
  }
  if (b.ghost) {
    ctx.globalAlpha = 0.8;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-d / 2 * s, -w / 2 * s, d * s, w * s);
  }
  ctx.restore();
  if (b.highlight) {
    ctx.strokeStyle = COLORS.warn;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(0, 0, (w / 2 + 3) * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Label and morale bar, upright.
  ctx.globalAlpha = b.ghost ? 0.6 : 1;
  ctx.font = `${Math.max(10, 2.6 * s)}px "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text;
  ctx.strokeStyle = '#000a';
  ctx.lineWidth = 3;
  const ly = -(w / 2 + 2.2) * s;
  ctx.strokeText(b.label, 0, ly);
  ctx.fillText(b.label, 0, ly);
  if (b.sub) {
    ctx.font = `${Math.max(9, 2.1 * s)}px "Malgun Gothic", sans-serif`;
    ctx.strokeText(b.sub, 0, (w / 2 + 3.6) * s);
    ctx.fillText(b.sub, 0, (w / 2 + 3.6) * s);
  }
  if (b.morale !== undefined) {
    const bw = 8 * s;
    ctx.fillStyle = '#000a';
    ctx.fillRect(-bw / 2, ly + 0.8 * s, bw, 0.9 * s);
    ctx.fillStyle = b.morale > 50 ? '#7cc48a' : b.morale > 25 ? '#e8b34f' : '#e07a6a';
    ctx.fillRect(-bw / 2, ly + 0.8 * s, bw * Math.max(0, Math.min(1, b.morale / 100)), 0.9 * s);
  }
  ctx.restore();
};

const shortName = (a: Army): string => {
  const slot = SLOT_NAME[a.slot].replace('군', '');
  return a.leadName ? `${slot}·${a.leadName}` : SLOT_NAME[a.slot];
};

const drawOrders = (ctx: CanvasRenderingContext2D, v: View, b: Battle): void => {
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#cfe0ff99';
  for (const a of b.armies.filter(x => x.side === 'player' && x.status === 'ready' && x.order)) {
    const o = a.order!;
    const points: { x: number; y: number }[] = [];
    if (o.kind === 'move') points.push({ x: o.x, y: o.y });
    if (o.kind === 'attack') {
      points.push(...o.via);
      const seen = b.perception.player[o.targetId];
      if (seen) points.push(seen);
    }
    if (points.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(v.ox + a.x * v.scale, v.oy + a.y * v.scale);
    for (const p of points) ctx.lineTo(v.ox + p.x * v.scale, v.oy + p.y * v.scale);
    ctx.stroke();
  }
  ctx.restore();
};

/** Arrow streaks from shooting archers (enemy archers only if the player sees them). */
const drawArrows = (ctx: CanvasRenderingContext2D, v: View, b: Battle, t: number): void => {
  ctx.save();
  ctx.lineWidth = 1;
  for (const a of b.armies) {
    if (!a.shootingId || a.status !== 'ready') continue;
    if (a.side === 'enemy' && !b.perception.player[a.id]?.visible) continue;
    const target = armyById(b, a.shootingId);
    if (!target) continue;
    ctx.strokeStyle = a.side === 'player' ? '#dfe9ff' : '#ffd9d2';
    for (let i = 0; i < 4; i++) {
      const f = ((t / 700) + i / 4 + (a.x % 1)) % 1;
      const x = a.x + (target.x - a.x) * f + Math.sin(i * 7) * 1.2;
      const y = a.y + (target.y - a.y) * f + Math.cos(i * 5) * 1.2 - Math.sin(f * Math.PI) * 3;
      const dx = (target.x - a.x) * 0.04;
      const dy = (target.y - a.y) * 0.04;
      ctx.beginPath();
      ctx.moveTo(v.ox + x * v.scale, v.oy + y * v.scale);
      ctx.lineTo(v.ox + (x + dx) * v.scale, v.oy + (y + dy) * v.scale);
      ctx.stroke();
    }
  }
  ctx.restore();
};

/** Draws a live battle. */
export const drawArena = (b: Battle): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const v = fitView(canvas);
  const t = performance.now();
  drawField(ctx, v, b.terrain);
  drawOrders(ctx, v, b);
  drawArrows(ctx, v, b, t);
  const crisis = b.crisis;
  for (const e of playerView(b)) {
    const enemy = armyById(b, e.id)!;
    drawBlock(ctx, v, {
      x: e.x, y: e.y, facing: e.visible ? enemy.facing : Math.PI, men: e.men, kind: e.kind, side: 'enemy',
      label: e.visible ? `적 ${KIND_NAME[e.kind]}` : '?', sub: e.visible ? `~${Math.round(e.men / 50) * 50}` : '마지막 목격',
      ghost: !e.visible, routing: e.status === 'routing', highlight: crisis?.enemyId === e.id,
    }, t);
  }
  for (const a of b.armies.filter(x => x.side === 'player' && x.status !== 'gone')) {
    drawBlock(ctx, v, {
      x: a.x, y: a.y, facing: a.facing, men: a.men, kind: a.kind, side: 'player',
      label: shortName(a), sub: a.kind === 'archer' ? `${Math.round(a.men)} · 화살 ${Math.round(a.arrows / 9)}%` : `${Math.round(a.men)}`, morale: a.morale,
      routing: a.status === 'routing', highlight: crisis?.armyId === a.id,
    }, t);
  }
};

/** Draws the deployment preview before battle: only our own lines are known. */
export const drawPlan = (plan: ArmyPlan[], terrain: Terrain, roster: Record<string, Commander>): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const v = fitView(canvas);
  drawField(ctx, v, terrain);
  const homes: Record<Slot, [number, number]> = { center: [34, 45], left: [34, 22], right: [34, 68], free1: [22, 33], free2: [22, 57] };
  // Reserves keep pace behind the center: show that link.
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = '#cfe0ff66';
  for (const slot of ['free1', 'free2'] as const) {
    ctx.beginPath();
    ctx.moveTo(v.ox + homes.center[0] * v.scale, v.oy + homes.center[1] * v.scale);
    ctx.lineTo(v.ox + homes[slot][0] * v.scale, v.oy + homes[slot][1] * v.scale);
    ctx.stroke();
  }
  ctx.restore();
  for (const p of plan) {
    const [x, y] = homes[p.slot];
    const lead = roster[p.commanders[0] ?? ''];
    drawBlock(ctx, v, {
      x, y, facing: 0, men: p.men, kind: p.kind, side: 'player',
      label: `${SLOT_NAME[p.slot]}${lead ? `·${lead.name}` : ''}`, sub: `${KIND_NAME[p.kind]} ${p.men}`,
    }, 0);
  }
  ctx.save();
  ctx.font = `${Math.max(12, 3 * v.scale)}px "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2ecd8aa';
  ctx.fillText('적 배치는 전투가 시작되어야 보입니다', v.ox + 120 * v.scale, v.oy + 45 * v.scale);
  ctx.restore();
};

export const arenaStage = (draw: () => void): Stage => ({
  key: 'arena',
  html: '<canvas class="arena-canvas" aria-label="전장"></canvas>',
  mount(el) {
    canvas = el.querySelector('canvas');
    draw();
  },
  update() { draw(); },
  unmount() { canvas = null; },
});
