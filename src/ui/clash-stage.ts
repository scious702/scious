// 3-Lane Spectral-Force Style 16-bit Pixel Mass-Battle Renderer.
// Renders 2x chunky pixel regiments (100+ soldiers across Top/Mid/Bot lanes),
// simultaneous RPS card reveal, 16-bit pixel cut-ins, and 3.4s mass army-vs-army
// charge, clash, knockback, arrow volley, and frontline-push animations.
import { AXIS_ICON, TACTIC_CARDS, type CardId } from '../arena/cards.ts';
import {
  LANE_KEYS,
  LANE_SHORT,
  matchupLabel,
  type ClashBattle,
  type LaneKey,
  type RoundOutcome,
} from '../arena/clash-sim.ts';
import { KIND_NAME } from '../arena/roster.ts';
import {
  getBannerSprite,
  getFallenSprite,
  getRockSprite,
  getTreeSprite,
  getUnitSprite,
  type SpritePose,
} from './arena-pixel-sprites.ts';
import type { Stage } from './layout.ts';

const PIXEL_W = 480;
const PIXEL_H = 270;
const LANE_Y: Record<LaneKey, number> = { top: 52, mid: 135, bot: 219 };
const LANE_BAND: Record<LaneKey, [number, number]> = { top: [10, 92], mid: [94, 176], bot: [178, 260] };

export type ClashAnimPhase = 'standoff' | 'reveal' | 'cutin' | 'clash';

export interface ClashAnimState {
  phase: ClashAnimPhase;
  startedAt: number;
  outcome: RoundOutcome | null;
  prevFront: Record<LaneKey, number>;
}

let canvas: HTMLCanvasElement | null = null;
let pixelCanvas: HTMLCanvasElement | null = null;
let pixelCtx: CanvasRenderingContext2D | null = null;
let bgCache: { key: string; canvas: HTMLCanvasElement } | null = null;
let clickHandler: ((e: PointerEvent) => void) | null = null;

const hash = (x: number, y: number, seed = 42): number => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

const ensurePixelBuffer = (): CanvasRenderingContext2D => {
  if (!pixelCanvas || !pixelCtx) {
    pixelCanvas = document.createElement('canvas');
    pixelCanvas.width = PIXEL_W;
    pixelCanvas.height = PIXEL_H;
    pixelCtx = pixelCanvas.getContext('2d')!;
    pixelCtx.imageSmoothingEnabled = false;
  }
  return pixelCtx;
};

interface View { scale: number; ox: number; oy: number; dw: number; dh: number }

const fitView = (c: HTMLCanvasElement): View => {
  const rect = c.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const pad = 6;
  const scale = Math.min((w - pad * 2) / PIXEL_W, (h - pad * 2) / PIXEL_H);
  const dw = Math.round(PIXEL_W * scale);
  const dh = Math.round(PIXEL_H * scale);
  return { scale, ox: Math.floor((w - dw) / 2), oy: Math.floor((h - dh) / 2), dw, dh };
};

// ---- Cached 3-lane 16-bit battlefield background ----

const buildBackground = (terrainId: string, seed: number): HTMLCanvasElement => {
  const key = `${terrainId}:${seed}`;
  if (bgCache && bgCache.key === key) return bgCache.canvas;
  const c = document.createElement('canvas');
  c.width = PIXEL_W;
  c.height = PIXEL_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Textured 16-bit meadow
  const grass = ['#446434', '#3f5e30', '#4b6c39', '#39552b'];
  for (let py = 0; py < PIXEL_H; py += 2) {
    for (let px = 0; px < PIXEL_W; px += 2) {
      const n = hash(px >> 2, py >> 2, seed);
      const fine = hash(px >> 1, py >> 1, seed + 19);
      let idx = n < 0.3 ? 0 : n < 0.62 ? 1 : n < 0.88 ? 2 : 3;
      if (fine > 0.83) idx = (idx + 2) & 3;
      ctx.fillStyle = grass[idx];
      ctx.fillRect(px, py, 2, 2);
    }
  }

  // Subtle lane divider grass ridges
  for (const sepY of [93, 177]) {
    ctx.fillStyle = 'rgba(20, 32, 16, 0.35)';
    ctx.fillRect(0, sepY, PIXEL_W, 2);
    ctx.fillStyle = 'rgba(130, 165, 95, 0.14)';
    ctx.fillRect(0, sepY + 2, PIXEL_W, 1);
  }

  // Center lane wide dirt road (Spectral Force classic battlefield road!)
  for (let px = 0; px < PIXEL_W; px += 2) {
    const wave = Math.round(Math.sin(px * 0.025 + seed) * 2);
    for (let dy = -16; dy <= 16; dy += 2) {
      const d = Math.abs(dy);
      const h = hash(px, 135 + dy, seed + 51);
      if (d > 13 && h > 0.45) continue;
      ctx.fillStyle = d <= 9 ? (h > 0.5 ? '#85704e' : '#7a6546') : (h > 0.5 ? '#6b5a3d' : '#565035');
      ctx.fillRect(px, 135 + wave + dy, 2, 2);
    }
  }

  // Optional river ford crossing through the middle if terrain is 'river'
  if (terrainId === 'river') {
    for (let py = 0; py < PIXEL_H; py++) {
      const wobble = Math.round(Math.sin(py * 0.05) * 2);
      const x0 = 230 + wobble;
      ctx.fillStyle = '#6c5f43';
      ctx.fillRect(x0 - 3, py, 26, 1);
      ctx.fillStyle = '#4c8699';
      ctx.fillRect(x0, py, 20, 1);
      ctx.fillStyle = '#70a2b0';
      ctx.fillRect(x0 + 4, py, 12, 1);
    }
  }

  // Grass tufts, wildflowers & boulders
  const rock = getRockSprite();
  for (let i = 0; i < 85; i++) {
    const px = Math.floor(hash(i, 13, seed) * (PIXEL_W - 12)) + 6;
    const py = Math.floor(hash(i, 29, seed) * (PIXEL_H - 12)) + 6;
    if (i < 10 && Math.abs(py - 135) > 22) {
      ctx.drawImage(rock, px, py);
    } else if (i % 5 === 0) {
      ctx.fillStyle = i % 15 === 0 ? '#e8d76b' : '#e6e8ec';
      ctx.fillRect(px, py, 1, 1);
    } else {
      ctx.fillStyle = '#314c25';
      ctx.fillRect(px, py + 1, 3, 1);
      ctx.fillStyle = '#5e8444';
      ctx.fillRect(px, py, 1, 1);
    }
  }

  // Decorative forest trees framing top & bottom borders
  const pine = getTreeSprite('pine');
  const oak = getTreeSprite('oak');
  for (let i = 0; i < 16; i++) {
    const tx = 14 + i * 31 + Math.round((hash(i, 5, seed) - 0.5) * 14);
    ctx.drawImage(i % 2 === 0 ? pine : oak, tx, -3 + (i % 3));
  }
  for (let i = 0; i < 12; i++) {
    const tx = 20 + i * 40 + Math.round((hash(i, 8, seed) - 0.5) * 16);
    ctx.drawImage(i % 2 === 0 ? oak : pine, tx, PIXEL_H - 12);
  }

  bgCache = { key, canvas: c };
  return c;
};

// ---- Drawing 2x chunky Spectral-Force pixel armies ----

const drawLaneArmies = (
  ctx: CanvasRenderingContext2D,
  b: ClashBattle,
  anim: ClashAnimState,
  now: number,
): void => {
  const frame = Math.floor(now / 100);
  const clashElapsed = anim.phase === 'clash' ? (now - anim.startedAt) / 3400 : 0; // 0..1
  const clashing = anim.phase === 'clash';

  for (const lane of LANE_KEYS) {
    const cy = LANE_Y[lane];
    const pUnit = b.player[lane];
    const eUnit = b.enemy[lane];
    const laneOut = anim.outcome?.lanes[lane];

    // Interpolate frontline smoothly during clash!
    const oldF = anim.prevFront[lane];
    const newF = b.front[lane];
    const pushProgress = clashing ? Math.min(1, Math.max(0, (clashElapsed - 0.22) / 0.58)) : 1;
    const curFront = clashing ? oldF + (newF - oldF) * pushProgress : newF;
    const centerX = Math.round(240 + curFront * 1.15);

    // Gap between opposing front lines: wide at standoff, zero during melee clash!
    let gap = 58;
    if (clashing) {
      if (clashElapsed < 0.18) {
        // Charge in!
        const t = clashElapsed / 0.18;
        gap = Math.round(58 * (1 - t) + 10 * t);
      } else if (clashElapsed < 0.8) {
        // Locked in fierce melee clash!
        gap = 8 + Math.round(Math.sin(clashElapsed * 42) * 3);
      } else {
        // Recoil/settle at the new frontline
        const t = (clashElapsed - 0.8) / 0.2;
        gap = Math.round(10 + 42 * t);
      }
    }

    // Subtle frontline tug-of-war marker on ground
    ctx.fillStyle = 'rgba(255, 232, 140, 0.22)';
    ctx.fillRect(centerX, cy - 28, 1, 56);

    // Draw fallen soldiers from losses!
    const drawFallen = (side: 'player' | 'enemy', count: number, baseX: number) => {
      const fCount = Math.min(10, Math.floor(count / 75));
      for (let i = 0; i < fCount; i++) {
        const fx = Math.round(baseX + (hash(i, 7, lane.charCodeAt(0)) - 0.5) * 44);
        const fy = Math.round(cy + (hash(i, 19, lane.charCodeAt(0)) - 0.5) * 38);
        const spr = getFallenSprite(side, (i & 1) === 1);
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(spr, fx, fy, spr.width * 2, spr.height * 2);
        ctx.restore();
      }
    };
    drawFallen('player', pUnit.maxMen - pUnit.men, centerX - 24);
    drawFallen('enemy', eUnit.maxMen - eUnit.men, centerX + 14);

    // Build Y-sorted draw queue for both armies in this lane (2x scale sprites!)
    const sprites: { y: number; draw: () => void }[] = [];

    const queueSide = (side: 'player' | 'enemy') => {
      const u = side === 'player' ? pUnit : eUnit;
      if (u.men <= 0) return;
      const facingLeft = side === 'enemy';
      const dir = facingLeft ? -1 : 1;
      const frontX = side === 'player' ? centerX - gap : centerX + gap;
      const count = Math.max(4, Math.min(u.kind === 'cavalry' ? 12 : 18, Math.ceil(u.men / (u.kind === 'cavalry' ? 55 : 42))));
      const cols = 3;
      const rows = Math.ceil(count / cols);
      const spacingX = u.kind === 'cavalry' ? 18 : 14;
      const spacingY = u.kind === 'cavalry' ? 12 : 9;

      const isLosing = clashing && laneOut && ((side === 'player' && laneOut.winner === 'enemy') || (side === 'enemy' && laneOut.winner === 'player'));
      const inMelee = clashing && clashElapsed >= 0.16 && clashElapsed <= 0.8;
      const charging = clashing && clashElapsed < 0.2;

      // Waving faction banner behind army
      const bx = frontX - dir * (cols * spacingX + 10);
      const banner = getBannerSprite(side, (frame >> 1) + lane.charCodeAt(0), facingLeft, u.veteran);
      sprites.push({
        y: cy + 2,
        draw: () => {
          ctx.fillStyle = 'rgba(10, 16, 10, 0.45)';
          ctx.fillRect(Math.round(bx - 7), cy + 3, 14, 3);
          ctx.drawImage(banner, Math.round(bx - banner.width), Math.round(cy - banner.height * 2 + 5), banner.width * 2, banner.height * 2);
        },
      });

      for (let i = 0; i < count; i++) {
        const col = Math.floor(i / rows);
        const row = i % rows;
        const rowCount = Math.min(rows, count - col * rows);
        const jx = (hash(i, 3, lane.charCodeAt(0) + (side === 'enemy' ? 9 : 0)) - 0.5) * 5;
        const jy = (hash(i, 11, lane.charCodeAt(0) + (side === 'enemy' ? 9 : 0)) - 0.5) * 4;

        let sx = frontX - dir * (col * spacingX) + jx;
        let sy = cy + (row - (rowCount - 1) / 2) * spacingY + jy;

        // Knockback animation for losing front-rank soldiers during melee clash!
        let knockY = 0;
        let flashWhite = false;
        if (inMelee && isLosing && col === 0) {
          const hitCycle = (clashElapsed * 5 + i * 0.37) % 1;
          if (hitCycle < 0.35) {
            const kp = hitCycle / 0.35;
            sx -= dir * Math.round(kp * 14);
            knockY = -Math.round(Math.sin(kp * Math.PI) * 8);
            flashWhite = kp < 0.25;
          }
        }

        const phase = ((frame >> (charging ? 0 : 1)) + i) & 1;
        let pose: SpritePose;
        let lunge = 0;
        if (inMelee) {
          pose = phase === 0 ? 'attack0' : 'attack1';
          if (col === 0 && phase === 0) lunge = dir * 3;
        } else if (charging) {
          pose = phase === 0 ? 'march0' : 'march1';
        } else {
          pose = ((frame >> 2) + i) % 2 === 0 ? 'march0' : 'march1';
        }

        const spr = getUnitSprite(u.kind, side, pose, facingLeft, u.veteran);
        sprites.push({
          y: sy,
          draw: () => {
            const px = Math.round(sx + lunge);
            const py = Math.round(sy);
            // Ground shadow
            const sw = u.kind === 'cavalry' ? 16 : 10;
            ctx.fillStyle = 'rgba(10, 16, 10, 0.45)';
            ctx.fillRect(Math.round(px - sw / 2), py + 1, sw, 3);

            // Charge dust puffs
            if (charging && (i % 2 === 0)) {
              ctx.fillStyle = 'rgba(215, 200, 165, 0.55)';
              ctx.fillRect(px - dir * 10, py - 2, 4, 3);
            }

            ctx.drawImage(spr, Math.round(px - spr.width), Math.round(py - spr.height * 2 + 4 + knockY), spr.width * 2, spr.height * 2);

            if (flashWhite) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
              ctx.fillRect(Math.round(px - 6), Math.round(py - 14 + knockY), 12, 12);
            }

            // Melee steel clash sparks on front rank!
            if (inMelee && col === 0 && ((frame + i * 5) % 5) < 2) {
              const spx = Math.round(centerX + (hash(frame, i, 77) - 0.5) * 14);
              const spy = Math.round(py - 8);
              ctx.fillStyle = '#fff9c4';
              ctx.fillRect(spx, spy, 3, 3);
              ctx.fillStyle = '#ffab40';
              ctx.fillRect(spx - 2, spy - 2, 2, 2);
              ctx.fillRect(spx + 3, spy + 3, 2, 2);
              ctx.fillRect(spx + 3, spy - 2, 2, 2);
            }
          },
        });
      }

      // Parabolic arrow volleys for archers during clash!
      if (inMelee && u.kind === 'archer') {
        for (let k = 0; k < 7; k++) {
          const f = (clashElapsed * 3.5 + k / 7) % 1;
          const ax = frontX + dir * (f * 95);
          const ay = cy + Math.sin(k * 4.1) * 16 - Math.sin(f * Math.PI) * 22;
          sprites.push({
            y: 999,
            draw: () => {
              ctx.fillStyle = side === 'player' ? '#e8f4ff' : '#ffd6cc';
              ctx.fillRect(Math.round(ax), Math.round(ay), 6, 1);
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(Math.round(ax + (dir > 0 ? 5 : 0)), Math.round(ay), 2, 1);
            },
          });
        }
      }
    };

    queueSide('player');
    queueSide('enemy');
    sprites.sort((a, z) => a.y - z.y);
    for (const s of sprites) s.draw();
  }
};

// ---- Simultaneous Card Reveal Banner & 16-bit Pixel Cut-in ----

const drawCutinStrip = (
  ctx: CanvasRenderingContext2D,
  cardId: CardId,
  side: 'player' | 'enemy',
  isBreak: boolean,
  p: number,
  now: number,
): void => {
  const card = TACTIC_CARDS[cardId];
  const fromRight = side === 'enemy';
  const dir = fromRight ? -1 : 1;
  const open = p < 0.1 ? p / 0.1 : p > 0.88 ? (1 - p) / 0.12 : 1;
  const stripH = Math.round(98 * open);
  const stripY = Math.round((PIXEL_H - stripH) / 2);

  ctx.save();
  ctx.fillStyle = `rgba(8, 10, 14, ${0.58 * open})`;
  ctx.fillRect(0, 0, PIXEL_W, PIXEL_H);

  ctx.beginPath();
  ctx.rect(0, stripY, PIXEL_W, stripH);
  ctx.clip();

  const bg = side === 'player'
    ? (card.axis === 'phalanx' ? '#102440' : card.axis === 'assault' ? '#36151a' : card.axis === 'skirmish' ? '#112e20' : '#302610')
    : '#381216';
  ctx.fillStyle = bg;
  ctx.fillRect(0, stripY, PIXEL_W, stripH);

  ctx.fillStyle = isBreak ? 'rgba(255, 224, 102, 0.26)' : 'rgba(255, 255, 255, 0.14)';
  for (let i = 0; i < 18; i++) {
    const ly = stripY + 6 + ((i * 17) % Math.max(10, stripH - 12));
    const lx = ((now * 0.28 * dir + i * 47) % (PIXEL_W + 80) + (PIXEL_W + 80)) % (PIXEL_W + 80) - 40;
    ctx.fillRect(Math.round(lx), ly, 40 + (i % 3) * 16, i % 3 === 0 ? 2 : 1);
  }

  const floorY = stripY + stripH - 18;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fillRect(0, floorY, PIXEL_W, 18);

  const scale = 3;
  const drawBig = (img: HTMLCanvasElement, cx: number, footY: number) => {
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(Math.round(cx - dw * 0.35), Math.round(footY - 2), Math.round(dw * 0.7), 4);
    ctx.drawImage(img, Math.round(cx - dw / 2), Math.round(footY - dh + 3), dw, dh);
  };

  const frame = Math.floor(now / 100);
  drawBig(getBannerSprite(side, frame, fromRight, true), fromRight ? PIXEL_W - 65 : 65, floorY + 2);

  if (cardId === 'iron_phalanx') {
    const marchP = Math.min(1, Math.max(0, (p - 0.1) / 0.52));
    const slammed = p >= 0.62;
    const thump = !slammed && (Math.abs(marchP - 0.38) < 0.08 || Math.abs(marchP - 0.78) < 0.08) ? -3 : 0;
    const pose: SpritePose = slammed ? 'attack0' : (frame & 1) === 0 ? 'march0' : 'march1';
    for (let i = 0; i < 5; i++) {
      const targetX = fromRight ? PIXEL_W - 155 - i * 26 : 155 + i * 26;
      const startX = fromRight ? PIXEL_W + 25 + i * 22 : -25 - i * 22;
      drawBig(getUnitSprite(i % 2 === 0 ? 'infantry' : 'spear', side, pose, fromRight, true), startX + (targetX - startX) * marchP, floorY + (i % 2 === 0 ? 4 : -4) + thump);
    }
    if (slammed) {
      const wp = Math.min(1, (p - 0.62) / 0.25);
      const wx = fromRight ? PIXEL_W - 285 : 285;
      ctx.fillStyle = `rgba(120, 215, 255, ${0.9 * (1 - wp * 0.5)})`;
      ctx.fillRect(wx - 3, stripY + 8, 6, stripH - 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(wx - 1, stripY + 12, 2, stripH - 24);
    }
  } else if (cardId === 'wedge_charge') {
    const gp = Math.min(1, Math.max(0, (p - 0.1) / 0.7));
    for (let i = 0; i < 4; i++) {
      const x = (fromRight ? PIXEL_W + 30 : -30) + ((fromRight ? 100 : PIXEL_W - 100) - (fromRight ? PIXEL_W + 30 : -30)) * gp + dir * (i === 0 ? 28 : i < 3 ? 0 : -24);
      const y = floorY + (i === 1 ? -10 : i === 2 ? 8 : 0);
      ctx.fillStyle = 'rgba(225, 200, 155, 0.55)';
      ctx.fillRect(Math.round(x - dir * 18), Math.round(y - 3), 8, 4);
      drawBig(getUnitSprite('cavalry', side, (frame + i) % 2 === 0 ? 'attack0' : 'attack1', fromRight, true), x, y);
    }
  } else if (cardId === 'feint_volley') {
    const firing = p >= 0.4;
    for (let i = 0; i < 5; i++) {
      drawBig(getUnitSprite('archer', side, firing ? 'attack1' : 'attack0', fromRight, true), fromRight ? PIXEL_W - 125 - i * 24 : 125 + i * 24, floorY + (i % 2 === 0 ? 4 : -6));
    }
    if (firing) {
      const vp = (p - 0.4) / 0.6;
      for (let i = 0; i < 18; i++) {
        const ax = (fromRight ? PIXEL_W - 160 : 160) + dir * (vp * 280 + (i * 23) % 70);
        const ay = stripY + 14 + ((i * 17) % (stripH - 28)) - Math.sin(vp * Math.PI) * 14;
        ctx.fillStyle = i % 3 === 0 ? '#7ef0a6' : '#ffffff';
        ctx.fillRect(Math.round(ax), Math.round(ay), 10, 2);
      }
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const x = fromRight ? PIXEL_W - 140 - i * 32 : 140 + i * 32;
      drawBig(getUnitSprite(i % 2 === 0 ? 'infantry' : 'spear', side, (frame + i) % 2 === 0 ? 'attack1' : 'march0', fromRight, true), x, floorY + (i % 2 === 0 ? 4 : -4));
      ctx.fillStyle = 'rgba(255, 224, 110, 0.3)';
      ctx.fillRect(Math.round(x - 5), stripY + 4, 10, stripH - 8);
    }
  }

  ctx.restore();
  ctx.fillStyle = isBreak ? '#ffe066' : card.color;
  ctx.fillRect(0, stripY, PIXEL_W, 2);
  ctx.fillRect(0, stripY + stripH - 2, PIXEL_W, 2);
};

// ---- Main public draw ----

export const drawClashStage = (
  b: ClashBattle,
  selectedLane: LaneKey,
  anim: ClashAnimState,
): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const v = fitView(canvas);
  const pctx = ensurePixelBuffer();
  const now = performance.now();

  // 1. Background
  pctx.drawImage(buildBackground(b.terrain.id, b.seed), 0, 0);

  // 2. Selected focus lane highlight during standoff
  if (anim.phase === 'standoff') {
    const [y0, y1] = LANE_BAND[selectedLane];
    pctx.fillStyle = 'rgba(255, 224, 102, 0.1)';
    pctx.fillRect(2, y0, PIXEL_W - 4, y1 - y0);
    pctx.strokeStyle = 'rgba(255, 224, 102, 0.72)';
    pctx.lineWidth = 1;
    pctx.strokeRect(2.5, y0 + 0.5, PIXEL_W - 5, y1 - y0 - 1);
  }

  // 3. 2x pixel mass armies across all 3 lanes!
  drawLaneArmies(pctx, b, anim, now);

  // 4. Cut-in overlay on pixel buffer if in 'cutin' phase
  const out = anim.outcome;
  if (anim.phase === 'cutin' && out?.cutinCard && out.cutinSide) {
    const p = Math.min(1, (now - anim.startedAt) / 1350);
    drawCutinStrip(pctx, out.cutinCard, out.cutinSide, out.rpsResult === 'player_break' || out.rpsResult === 'enemy_break', p, now);
  }

  // 5. Screen shake during fierce melee or Counter-Break!
  let dx = 0;
  let dy = 0;
  if (anim.phase === 'clash') {
    const cp = (now - anim.startedAt) / 3400;
    if (cp >= 0.16 && cp <= 0.65) {
      const amp = out?.rpsResult === 'player_break' || out?.rpsResult === 'enemy_break' ? 4 : 2;
      dx = Math.round(Math.sin(now * 0.08) * amp);
      dy = Math.round(Math.cos(now * 0.11) * amp * 0.6);
    }
  } else if (anim.phase === 'reveal' && (out?.rpsResult === 'player_break' || out?.rpsResult === 'enemy_break')) {
    dx = Math.round(Math.sin(now * 0.12) * 3.5);
  }

  // 6. Blit crisp pixel buffer to display canvas
  ctx.fillStyle = '#0e1310';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#283326';
  ctx.fillRect(v.ox + dx - 2, v.oy + dy - 2, v.dw + 4, v.dh + 4);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (pixelCanvas) ctx.drawImage(pixelCanvas, 0, 0, PIXEL_W, PIXEL_H, v.ox + dx, v.oy + dy, v.dw, v.dh);
  ctx.restore();

  // 7. Hi-res crisp lane HUD plaques (hidden during cut-in/reveal for clean drama)
  if (anim.phase === 'standoff' || anim.phase === 'clash') {
    for (const lane of LANE_KEYS) {
      const p = b.player[lane];
      const e = b.enemy[lane];
      const [y0] = LANE_BAND[lane];
      const py = v.oy + (y0 + 10) * v.scale;
      const mu = matchupLabel(p.kind, e.kind);

      ctx.save();
      const fs = Math.max(10, Math.round(11 * (v.scale / 2)));
      ctx.font = `700 ${fs}px "Pretendard", "Malgun Gothic", sans-serif`;
      ctx.textBaseline = 'middle';

      // Left allied tag
      const pText = `${LANE_SHORT[lane]}·${p.commanderName ?? KIND_NAME[p.kind]}  ${KIND_NAME[p.kind]} ${p.men}`;
      const pw = ctx.measureText(pText).width + 14;
      const px = v.ox + 10;
      ctx.fillStyle = lane === selectedLane && anim.phase === 'standoff' ? 'rgba(56, 48, 22, 0.92)' : 'rgba(14, 19, 25, 0.84)';
      ctx.fillRect(px, py - 10, pw, 20);
      ctx.fillStyle = '#4d8ce6';
      ctx.fillRect(px, py - 10, 3, 20);
      ctx.fillStyle = '#f2ecd8';
      ctx.textAlign = 'left';
      ctx.fillText(pText, px + 7, py);

      // Center matchup badge (only during standoff so live clash stays unobstructed)
      if (anim.phase === 'standoff') {
        const mText = mu.text;
        const mw = ctx.measureText(mText).width + 12;
        const mx = v.ox + v.dw / 2 - mw / 2;
        ctx.fillStyle = 'rgba(12, 16, 20, 0.82)';
        ctx.fillRect(mx, py - 9, mw, 18);
        ctx.fillStyle = mu.tone === 'good' ? '#7ee0a2' : mu.tone === 'bad' ? '#f0867d' : '#c9c4b5';
        ctx.textAlign = 'center';
        ctx.fillText(mText, v.ox + v.dw / 2, py);
      }

      // Right enemy tag
      const eText = `적 ${KIND_NAME[e.kind]} ${e.men}`;
      const ew = ctx.measureText(eText).width + 14;
      const ex = v.ox + v.dw - ew - 10;
      ctx.fillStyle = 'rgba(14, 19, 25, 0.84)';
      ctx.fillRect(ex, py - 10, ew, 20);
      ctx.fillStyle = '#d6514b';
      ctx.fillRect(ex + ew - 3, py - 10, 3, 20);
      ctx.fillStyle = '#f2ecd8';
      ctx.textAlign = 'right';
      ctx.fillText(eText, ex + ew - 7, py);

      // Clash floating loss/result callout!
      if (anim.phase === 'clash' && out) {
        const cp = (now - anim.startedAt) / 3400;
        const lo = out.lanes[lane];
        if (cp > 0.45 && (lo.enemyLoss > 0 || lo.playerLoss > 0)) {
          const rise = (cp - 0.45) * 28;
          const cy = v.oy + LANE_Y[lane] * v.scale - rise;
          ctx.font = `800 ${fs + 2}px "Pretendard", "Malgun Gothic", sans-serif`;
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#0d1015';
          ctx.textAlign = 'center';
          const summary = lo.winner === 'player'
            ? `적 -${lo.enemyLoss} · 전선 돌파!`
            : lo.winner === 'enemy'
              ? `아군 -${lo.playerLoss} · 밀림!`
              : `교전 (-${lo.playerLoss} / 적 -${lo.enemyLoss})`;
          ctx.strokeText(summary, v.ox + v.dw / 2, cy);
          ctx.fillStyle = lo.winner === 'player' ? '#ffe066' : lo.winner === 'enemy' ? '#ff8a80' : '#f2ecd8';
          ctx.fillText(summary, v.ox + v.dw / 2, cy);
        }
      }

      ctx.restore();
    }
  }

  // 8. Simultaneous Card Reveal overlay (dramatic Left VS Right card flip!)
  if (anim.phase === 'reveal' && out) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 11, 16, 0.72)';
    ctx.fillRect(v.ox, v.oy, v.dw, v.dh);

    const cy = v.oy + v.dh / 2;
    const pCard = out.playerCard !== 'none' ? TACTIC_CARDS[out.playerCard] : null;
    const eCard = out.enemyCard !== 'none' ? TACTIC_CARDS[out.enemyCard] : null;
    const cardW = Math.min(220, Math.round(v.dw * 0.28));
    const cardH = Math.min(130, Math.round(v.dh * 0.36));

    const drawRevealCard = (x: number, title: string, name: string, sub: string, color: string, broken: boolean) => {
      ctx.fillStyle = broken ? 'rgba(30, 20, 22, 0.92)' : 'rgba(20, 26, 34, 0.96)';
      ctx.fillRect(x, cy - cardH / 2, cardW, cardH);
      ctx.strokeStyle = broken ? '#555' : color;
      ctx.lineWidth = broken ? 2 : 3;
      ctx.strokeRect(x, cy - cardH / 2, cardW, cardH);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 12px "Pretendard", "Malgun Gothic", sans-serif';
      ctx.fillStyle = '#a9a492';
      ctx.fillText(title, x + cardW / 2, cy - cardH * 0.3);

      ctx.font = '800 20px "Pretendard", "Malgun Gothic", sans-serif';
      ctx.fillStyle = broken ? '#777' : '#ffffff';
      ctx.fillText(name, x + cardW / 2, cy);

      ctx.font = '600 12px "Pretendard", "Malgun Gothic", sans-serif';
      ctx.fillStyle = broken ? '#e07a6a' : color;
      ctx.fillText(broken ? '💥 파괴됨 (BREAK)' : sub, x + cardW / 2, cy + cardH * 0.28);
    };

    drawRevealCard(
      v.ox + v.dw * 0.14,
      `아군 · ${LANE_SHORT[out.playerLane]}`,
      pCard ? `${pCard.axis === 'rally' ? '★' : AXIS_ICON[pCard.axis]} ${pCard.name}` : '⚔ 일반 교전',
      pCard ? pCard.badge : '패 아낌',
      pCard?.color ?? '#8fa2b8',
      out.rpsResult === 'enemy_break',
    );

    drawRevealCard(
      v.ox + v.dw * 0.86 - cardW,
      `적 · ${LANE_SHORT[out.enemyLane]}`,
      eCard ? `${eCard.axis === 'rally' ? '★' : AXIS_ICON[eCard.axis]} ${eCard.name}` : '⚔ 일반 교전',
      eCard ? eCard.badge : '패 아낌',
      eCard?.color ?? '#8fa2b8',
      out.rpsResult === 'player_break',
    );

    // Center VS / Counter-Break verdict!
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 26px "Pretendard", "Malgun Gothic", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0d1015';
    const verdict = out.rpsResult === 'player_break'
      ? '⚡ 상성 역전!'
      : out.rpsResult === 'enemy_break'
        ? '💥 역카운터!'
        : 'VS';
    ctx.strokeText(verdict, v.ox + v.dw / 2, cy);
    ctx.fillStyle = out.rpsResult === 'player_break' ? '#ffe066' : out.rpsResult === 'enemy_break' ? '#ff6b5a' : '#e9e3d4';
    ctx.fillText(verdict, v.ox + v.dw / 2, cy);

    ctx.restore();
  }

  // 9. Cut-in crisp Korean banner text
  if (anim.phase === 'cutin' && out?.cutinCard) {
    const card = TACTIC_CARDS[out.cutinCard];
    const isBreak = out.rpsResult === 'player_break' || out.rpsResult === 'enemy_break';
    ctx.save();
    const cy = v.oy + v.dh / 2;
    const titleSz = Math.max(16, Math.round(v.dh * 0.055));
    ctx.font = `800 ${titleSz}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0d0f14';
    const headline = isBreak ? `⚡ 상성 역전! — ${card.name}` : `${card.name}!`;
    ctx.strokeText(headline, v.ox + v.dw / 2, cy - v.dh * 0.14);
    ctx.fillStyle = isBreak ? '#ffe066' : '#ffffff';
    ctx.fillText(headline, v.ox + v.dw / 2, cy - v.dh * 0.14);

    const lineSz = Math.max(12, Math.round(v.dh * 0.038));
    ctx.font = `600 ${lineSz}px "Pretendard", "Malgun Gothic", sans-serif`;
    const quote = `${out.cutinSpeaker}: "${out.cutinLine}"`;
    const qw = ctx.measureText(quote).width + 24;
    const qy = cy + v.dh * 0.14 - lineSz / 2 - 4;
    ctx.fillStyle = 'rgba(12, 15, 20, 0.9)';
    ctx.fillRect(Math.round(v.ox + v.dw / 2 - qw / 2), Math.round(qy), Math.round(qw), lineSz + 10);
    ctx.strokeStyle = isBreak ? '#ffe066' : card.color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(Math.round(v.ox + v.dw / 2 - qw / 2) + 0.5, Math.round(qy) + 0.5, Math.round(qw) - 1, lineSz + 9);
    ctx.fillStyle = '#f2ecd8';
    ctx.fillText(quote, v.ox + v.dw / 2, qy + (lineSz + 10) / 2);
    ctx.restore();
  }
};

export const clashStage = (draw: () => void, onPickLane?: (lane: LaneKey) => void): Stage => ({
  key: 'clash',
  html: '<canvas class="arena-canvas" aria-label="3전선 전장"></canvas>',
  mount(el) {
    canvas = el.querySelector('canvas');
    if (canvas && onPickLane) {
      clickHandler = (e: PointerEvent) => {
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const v = fitView(canvas);
        const cy = (e.clientY - rect.top) * dpr;
        const py = (cy - v.oy) / v.scale;
        if (py < 93) onPickLane('top');
        else if (py < 177) onPickLane('mid');
        else onPickLane('bot');
      };
      canvas.addEventListener('pointerdown', clickHandler);
    }
    draw();
  },
  update() { draw(); },
  unmount() {
    if (canvas && clickHandler) canvas.removeEventListener('pointerdown', clickHandler);
    clickHandler = null;
    canvas = null;
  },
});
