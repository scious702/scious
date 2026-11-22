// Battle arena stage: retro 16-bit pixel-art tactical RPG battlefield.
// Renders terrain, Y-sorted pixel regiments, banners, arrows, melee sparks,
// cavalry charge trails, and fallen troops onto a crisp 480x270 pixel buffer
// (exact 3x of FIELD 160x90), then blits nearest-neighbor with crisp hi-res
// RPG unit plaques on top. Enemy visibility strictly obeys playerView(b).
import { KIND_NAME, SLOT_NAME, type ArmyPlan, type Commander, type Slot, type UnitKind } from '../arena/roster.ts';
import { TACTIC_CARDS } from '../arena/cards.ts';
import { FIELD, armyById, playerView, type Army, type Battle, type Side, type Terrain } from '../arena/sim.ts';
import {
  drawCutinOverlayAndCallouts,
  drawPixelCutin,
  getShakeOffset,
  syncTacticVfx,
} from './arena-cutin.ts';
import {
  getBannerSprite,
  getFallenSprite,
  getRockSprite,
  getTreeSprite,
  getUnitSprite,
  type SpritePose,
} from './arena-pixel-sprites.ts';
import type { Stage } from './layout.ts';

const PX_SCALE = 3;
const PIXEL_W = FIELD.width * PX_SCALE; // 480
const PIXEL_H = FIELD.height * PX_SCALE; // 270

let canvas: HTMLCanvasElement | null = null;
let pixelCanvas: HTMLCanvasElement | null = null;
let pixelCtx: CanvasRenderingContext2D | null = null;

interface TerrainCache {
  id: string;
  canvas: HTMLCanvasElement;
  trees: { x: number; y: number; variant: 'pine' | 'oak' }[];
}
let terrainCache: TerrainCache | null = null;

interface View {
  scale: number; // screen pixels per FIELD unit
  ox: number;
  oy: number;
  dw: number;
  dh: number;
}

const hash = (x: number, y: number, seed = 1337): number => {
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

const fitView = (c: HTMLCanvasElement): View => {
  const rect = c.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const margin = Math.max(6, Math.round(Math.min(w, h) * 0.02));
  const scale = Math.min((w - margin * 2) / FIELD.width, (h - margin * 2) / FIELD.height);
  const dw = Math.round(FIELD.width * scale);
  const dh = Math.round(FIELD.height * scale);
  return {
    scale,
    ox: Math.floor((w - dw) / 2),
    oy: Math.floor((h - dh) / 2),
    dw,
    dh,
  };
};

// ---- Cached 16-bit pixel terrain ----

const buildTerrain = (terrain: Terrain): TerrainCache => {
  if (terrainCache && terrainCache.id === terrain.id) return terrainCache;
  const c = document.createElement('canvas');
  c.width = PIXEL_W;
  c.height = PIXEL_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const seed = terrain.id.split('').reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7);

  // 1. Base textured 16-bit meadow (2x2 texels for classic SNES tile grain).
  const grassPalette = ['#476736', '#426132', '#4d6f3b', '#3d5a2e'];
  for (let py = 0; py < PIXEL_H; py += 2) {
    for (let px = 0; px < PIXEL_W; px += 2) {
      const n = hash(px >> 2, py >> 2, seed);
      const fine = hash(px >> 1, py >> 1, seed + 17);
      let idx = n < 0.3 ? 0 : n < 0.62 ? 1 : n < 0.88 ? 2 : 3;
      if (fine > 0.82) idx = (idx + 2) & 3;
      ctx.fillStyle = grassPalette[idx];
      ctx.fillRect(px, py, 2, 2);
    }
  }

  // Subtle tactical deployment line tint at center & flanks (very faint woven field feel).
  ctx.fillStyle = 'rgba(255, 245, 200, 0.04)';
  for (let gx = 60; gx < PIXEL_W; gx += 60) {
    for (let gy = 0; gy < PIXEL_H; gy += 6) ctx.fillRect(gx, gy, 1, 2);
  }

  // 2. Worn dirt campaign road crossing east-west (curves gently toward fords if river exists).
  const roadY = (px: number): number => {
    const fx = px / PX_SCALE;
    const base = 45 + Math.sin(fx * 0.055 + seed) * 5;
    if (terrain.river && terrain.river.fords.length > 0) {
      const f0 = terrain.river.fords[0];
      const dx = Math.abs(fx - terrain.river.x);
      if (dx < 26) {
        const pull = 1 - dx / 26;
        return base * (1 - pull * pull) + f0 * (pull * pull);
      }
    }
    return base;
  };
  for (let px = 0; px < PIXEL_W; px += 2) {
    const cy = Math.round(roadY(px) * PX_SCALE);
    for (let dy = -6; dy <= 6; dy += 2) {
      const d = Math.abs(dy);
      const h = hash(px, cy + dy, seed + 91);
      if (d > 4 && h > 0.45) continue;
      ctx.fillStyle = d <= 2 ? (h > 0.5 ? '#877250' : '#7c6747') : (h > 0.5 ? '#6d5b3f' : '#5c5238');
      ctx.fillRect(px, cy + dy, 2, 2);
    }
  }

  // 3. Hills: terraced 2.5D RPG plateaus with rocky southern cliff rims.
  for (const h of terrain.hills) {
    const cx = Math.round(h.x * PX_SCALE);
    const cy = Math.round(h.y * PX_SCALE);
    const r = Math.round(h.r * PX_SCALE);

    // Ground shadow south of the hill.
    ctx.fillStyle = '#2d4423';
    drawPixelEllipse(ctx, cx, cy + 4, r + 2, Math.round(r * 0.86));

    // Outer rocky cliff skirt (visible on lower half).
    ctx.fillStyle = '#4e4738';
    drawPixelEllipse(ctx, cx, cy + 2, r + 1, Math.round(r * 0.84));
    ctx.fillStyle = '#6a5f4a';
    drawPixelEllipse(ctx, cx, cy + 1, r, Math.round(r * 0.82));

    // Tier 1 plateau.
    ctx.fillStyle = '#5c7a3e';
    drawPixelEllipse(ctx, cx, cy - 1, r - 1, Math.round(r * 0.78));

    // Tier 2 cliff & upper terrace.
    const r2 = Math.round(r * 0.68);
    ctx.fillStyle = '#524b3b';
    drawPixelEllipse(ctx, cx, cy + 1, r2, Math.round(r2 * 0.8));
    ctx.fillStyle = '#6e8a45';
    drawPixelEllipse(ctx, cx, cy - 2, r2 - 1, Math.round(r2 * 0.76));

    // Tier 3 sunlit crest.
    const r3 = Math.round(r * 0.36);
    ctx.fillStyle = '#809b4e';
    drawPixelEllipse(ctx, cx - 1, cy - 3, r3, Math.round(r3 * 0.74));

    // Little grass/stone speckles on the hill.
    for (let i = 0; i < 16; i++) {
      const ang = hash(i, 1, seed + cx) * Math.PI * 2;
      const rad = Math.sqrt(hash(i, 2, seed + cy)) * (r - 5);
      const sx = Math.round(cx + Math.cos(ang) * rad);
      const sy = Math.round(cy + Math.sin(ang) * rad * 0.7);
      ctx.fillStyle = i % 3 === 0 ? '#9ab062' : '#4a6131';
      ctx.fillRect(sx, sy, 2, 1);
    }
  }

  // 4. River & stone/sand fords.
  if (terrain.river) {
    const r = terrain.river;
    const rx = Math.round(r.x * PX_SCALE);
    const rw = Math.round(r.halfWidth * PX_SCALE);
    for (let py = 0; py < PIXEL_H; py++) {
      const wobble = Math.round(Math.sin(py * 0.06) * 2 + Math.cos(py * 0.025) * 2);
      const left = rx - rw + wobble;
      const right = rx + rw + wobble;
      const fy = py / PX_SCALE;
      const isFord = r.fords.some(f => Math.abs(fy - f) < r.fordHalf);

      // Mud/sand banks
      ctx.fillStyle = '#6a5d42';
      ctx.fillRect(left - 4, py, 4, 1);
      ctx.fillRect(right, py, 4, 1);
      ctx.fillStyle = '#8b7a57';
      ctx.fillRect(left - 2, py, 2, 1);
      ctx.fillRect(right, py, 2, 1);

      if (isFord) {
        // Shallow ford crossing with sandy shoal + stepping stones
        ctx.fillStyle = '#4f8699';
        ctx.fillRect(left, py, right - left, 1);
        ctx.fillStyle = '#73a3ad';
        ctx.fillRect(left + 2, py, Math.max(2, right - left - 4), 1);
        if ((py % 5 === 0) && hash(left, py, seed) > 0.35) {
          const sx = left + 2 + Math.floor(hash(py, 3, seed) * Math.max(1, right - left - 6));
          ctx.fillStyle = '#9c9684';
          ctx.fillRect(sx, py, 3, 2);
          ctx.fillStyle = '#c5bfb0';
          ctx.fillRect(sx, py, 2, 1);
        }
      } else {
        // Deep river water
        ctx.fillStyle = '#265475';
        ctx.fillRect(left, py, right - left, 1);
        ctx.fillStyle = '#1f4562';
        ctx.fillRect(left + 3, py, Math.max(2, right - left - 6), 1);
        // Bank foam edge
        ctx.fillStyle = '#5f96b0';
        ctx.fillRect(left, py, 1, 1);
        ctx.fillRect(right - 1, py, 1, 1);
      }
    }
  }

  // 5. Grass tufts, wildflowers, and occasional field boulders (outside river).
  const rock = getRockSprite();
  for (let i = 0; i < 110; i++) {
    const px = Math.floor(hash(i, 11, seed) * (PIXEL_W - 8)) + 4;
    const py = Math.floor(hash(i, 23, seed) * (PIXEL_H - 8)) + 4;
    const fx = px / PX_SCALE;
    const fy = py / PX_SCALE;
    if (terrain.river && Math.abs(fx - terrain.river.x) < terrain.river.halfWidth + 3) continue;
    if (i < 12 && !terrain.forests.some(f => Math.hypot(fx - f.x, fy - f.y) < f.r)) {
      ctx.drawImage(rock, px, py);
    } else if (i % 5 === 0) {
      // Wildflower
      ctx.fillStyle = '#2d4724';
      ctx.fillRect(px, py + 1, 2, 1);
      ctx.fillStyle = i % 15 === 0 ? '#e8d76b' : i % 10 === 0 ? '#e6e8ec' : '#d68276';
      ctx.fillRect(px, py, 1, 1);
    } else {
      // Grass tuft
      ctx.fillStyle = '#324d26';
      ctx.fillRect(px, py + 1, 3, 1);
      ctx.fillStyle = '#5c8243';
      ctx.fillRect(px, py, 1, 1);
      ctx.fillRect(px + 2, py, 1, 1);
    }
  }

  // 6. Forest floor shadows + deterministic tree list (trees are Y-sorted live with soldiers).
  const trees: TerrainCache['trees'] = [];
  for (const f of terrain.forests) {
    const cx = Math.round(f.x * PX_SCALE);
    const cy = Math.round(f.y * PX_SCALE);
    const r = Math.round(f.r * PX_SCALE);
    ctx.fillStyle = '#253d22';
    drawPixelEllipse(ctx, cx, cy, r + 1, r);
    ctx.fillStyle = '#1c301b';
    drawPixelEllipse(ctx, cx, cy, r - 3, r - 3);

    const count = Math.max(10, Math.round(f.r * 1.65));
    for (let i = 0; i < count; i++) {
      const ang = i * 2.39996 + hash(i, cx, seed) * 0.4;
      const rad = Math.sqrt((i + 0.4) / count) * (r - 5);
      const tx = Math.round(cx + Math.cos(ang) * rad);
      const ty = Math.round(cy + Math.sin(ang) * rad);
      if (tx < 2 || tx > PIXEL_W - 2 || ty < 2 || ty > PIXEL_H - 2) continue;
      trees.push({ x: tx, y: ty, variant: hash(i, ty, seed) > 0.45 ? 'pine' : 'oak' });
    }
  }

  terrainCache = { id: terrain.id, canvas: c, trees };
  return terrainCache;
};

const drawPixelEllipse = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void => {
  if (rx <= 0 || ry <= 0) return;
  for (let dy = -ry; dy <= ry; dy++) {
    const ratio = dy / ry;
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - ratio * ratio)));
    ctx.fillRect(cx - span, cy + dy, span * 2, 1);
  }
};

// ---- Animated river ripples ----

const drawRiverAnimation = (ctx: CanvasRenderingContext2D, terrain: Terrain, frame: number): void => {
  const r = terrain.river;
  if (!r) return;
  const rx = Math.round(r.x * PX_SCALE);
  const rw = Math.round(r.halfWidth * PX_SCALE);
  const shift = (frame >> 2) % 12;
  ctx.fillStyle = '#7bb8cf';
  for (let py = shift; py < PIXEL_H; py += 12) {
    const fy = py / PX_SCALE;
    const wobble = Math.round(Math.sin(py * 0.06) * 2 + Math.cos(py * 0.025) * 2);
    const isFord = r.fords.some(f => Math.abs(fy - f) < r.fordHalf);
    const x1 = rx - rw + wobble + 2 + ((py * 7) % Math.max(2, rw * 2 - 6));
    ctx.fillStyle = isFord ? '#cbe6ed' : '#6aa6c2';
    ctx.fillRect(x1, py, 1, 3);
  }
};

// ---- Regiment & VFX drawing on pixel buffer ----

interface RegimentSpec {
  id: string;
  x: number;
  y: number;
  facing: number;
  men: number;
  maxMen: number;
  kind: UnitKind;
  side: Side;
  veteran: boolean;
  cohesion: number;
  morale?: number;
  hasBanner: boolean;
  engaged: boolean;
  charging: boolean;
  shooting: boolean;
  routing: boolean;
  buffed: boolean;
  activeCardColor?: string;
  activeCardBadge?: string;
  telegraphing?: boolean;
  selected?: boolean;
  ghost: boolean;
  highlight: boolean;
  label: string;
  sub?: string;
}

interface RenderSprite {
  y: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

const soldierCount = (men: number, kind: UnitKind): number => {
  if (men <= 0) return 0;
  const base = kind === 'cavalry' ? Math.ceil(men / 75) : Math.ceil(men / 45);
  return Math.max(3, Math.min(kind === 'cavalry' ? 10 : 16, base));
};

const queueRegiment = (
  list: RenderSprite[],
  spec: RegimentSpec,
  frame: number,
  seed: number,
): void => {
  const cx = spec.x * PX_SCALE;
  const cy = spec.y * PX_SCALE;
  const facingLeft = Math.cos(spec.facing) < 0;
  const dir = facingLeft ? -1 : 1;

  const count = soldierCount(spec.men, spec.kind);
  const cols = spec.kind === 'archer' ? 2 : spec.kind === 'cavalry' ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const spacingX = spec.kind === 'cavalry' ? 11 : 8;
  const spacingY = spec.kind === 'cavalry' ? 8 : 6;
  const disorder = spec.routing ? 5.5 : Math.max(0, (100 - spec.cohesion) / 28);

  // Banner bearer behind center of the formation.
  if (spec.hasBanner && !spec.routing) {
    const bx = Math.round(cx - dir * ((cols * spacingX) / 2 + 5));
    const by = Math.round(cy);
    const bFrame = (frame >> 2) + (seed & 3);
    const banner = getBannerSprite(spec.side, bFrame, facingLeft, spec.veteran);
    list.push({
      y: by + 2,
      draw(ctx) {
        ctx.save();
        if (spec.ghost) ctx.globalAlpha = 0.45;
        ctx.fillStyle = 'rgba(14, 20, 12, 0.45)';
        ctx.fillRect(bx - 4, by + 1, 8, 2);
        ctx.drawImage(banner, Math.round(bx - banner.width / 2), Math.round(by - banner.height + 3));
        ctx.restore();
      },
    });
  }

  for (let i = 0; i < count; i++) {
    const col = Math.floor(i / rows);
    const row = i % rows;
    const rowCount = Math.min(rows, count - col * rows);

    // Front column is closest to facing direction.
    const localX = ((cols - 1) / 2 - col) * spacingX * dir;
    const localY = (row - (rowCount - 1) / 2) * spacingY;

    const jitterX = (hash(i, 5, seed) - 0.5) * 2.2 * (1 + disorder);
    const jitterY = (hash(i, 9, seed) - 0.5) * 2.0 * (1 + disorder);

    const sx = Math.round(cx + localX + jitterX);
    const sy = Math.round(cy + localY + jitterY);

    // Choose animation pose per soldier with subtle phase offset.
    const phase = ((frame >> (spec.charging ? 1 : 2)) + i) & 1;
    let pose: SpritePose;
    let lunge = 0;
    if (spec.routing) {
      pose = phase === 0 ? 'rout0' : 'rout1';
    } else if (spec.engaged || spec.charging || spec.shooting) {
      pose = phase === 0 ? 'attack0' : 'attack1';
      if (spec.engaged && phase === 0 && col === 0) lunge = dir * 2;
    } else {
      pose = phase === 0 ? 'march0' : 'march1';
    }

    const sprite = getUnitSprite(spec.kind, spec.side, pose, facingLeft, spec.veteran);
    const bob = spec.routing ? (phase === 0 ? -1 : 0) : (spec.charging ? (phase === 0 ? -1 : 0) : 0);

    list.push({
      y: sy,
      draw(ctx) {
        ctx.save();
        if (spec.ghost) ctx.globalAlpha = 0.42;
        else if (spec.routing) ctx.globalAlpha = 0.85;

        // Ground shadow
        const sw = spec.kind === 'cavalry' ? 10 : 6;
        ctx.fillStyle = 'rgba(14, 20, 12, 0.45)';
        ctx.fillRect(Math.round(sx - sw / 2), sy, sw, 2);

        // Cavalry charge speed lines
        if (spec.charging && !spec.ghost) {
          ctx.fillStyle = spec.side === 'player' ? 'rgba(235, 215, 130, 0.7)' : 'rgba(245, 145, 120, 0.7)';
          ctx.fillRect(sx - dir * (7 + ((frame + i * 3) % 5)), sy - 4, 4, 1);
          ctx.fillRect(sx - dir * (9 + ((frame + i * 5) % 6)), sy - 2, 3, 1);
        }

        // Soldier sprite
        ctx.drawImage(
          sprite,
          Math.round(sx + lunge - sprite.width / 2),
          Math.round(sy - sprite.height + 2 + bob),
        );

        // Melee steel clash sparks on front rank!
        if (spec.engaged && col === 0 && !spec.ghost && ((frame + i * 7) % 9) < 3) {
          const sparkX = sx + dir * 5;
          const sparkY = sy - 5 + ((i * 3) % 3) - 1;
          ctx.fillStyle = '#fff9c4';
          ctx.fillRect(sparkX, sparkY, 2, 2);
          ctx.fillStyle = '#ffab40';
          ctx.fillRect(sparkX - 1, sparkY - 1, 1, 1);
          ctx.fillRect(sparkX + 2, sparkY + 2, 1, 1);
          ctx.fillRect(sparkX + 2, sparkY - 1, 1, 1);
        }

        ctx.restore();
      },
    });
  }
};

const drawRegimentGroundEffects = (
  ctx: CanvasRenderingContext2D,
  spec: RegimentSpec,
  frame: number,
  seed: number,
): void => {
  const cx = Math.round(spec.x * PX_SCALE);
  const cy = Math.round(spec.y * PX_SCALE);
  const rx = spec.kind === 'cavalry' ? 16 : 14;
  const ry = Math.max(10, Math.min(20, Math.round(soldierCount(spec.men, spec.kind) * 1.1 + 5)));

  // Fallen soldiers scattered behind damaged regiments.
  const losses = Math.max(0, spec.maxMen - spec.men);
  const fallenCount = Math.min(8, Math.floor(losses / 75));
  if (fallenCount > 0 && !spec.ghost) {
    for (let i = 0; i < fallenCount; i++) {
      const ang = hash(i, 31, seed) * Math.PI * 2;
      const rad = 8 + hash(i, 47, seed) * 16;
      const fx = Math.round(cx + Math.cos(ang) * rad);
      const fy = Math.round(cy + Math.sin(ang) * rad * 0.7);
      const fallen = getFallenSprite(spec.side, (i & 1) === 1);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(fallen, fx - 4, fy - 2);
      ctx.restore();
    }
  }

  // Currently targeted allied army ring (subtle crisp gold ellipse).
  if (spec.selected && !spec.ghost) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, rx + 2, ry + 1, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Active tactical card colored pixel aura ring (🔴/🔵/🟢/★).
  if (spec.activeCardColor && !spec.ghost) {
    const pulse = (frame >> 1) % 3;
    ctx.save();
    ctx.strokeStyle = spec.activeCardColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 3 + pulse, ry + 2 + pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Rotating pixel sparkles around the aura
    ctx.fillStyle = '#ffffff';
    for (let k = 0; k < 4; k++) {
      const a = frame * 0.22 + k * (Math.PI / 2);
      ctx.fillRect(Math.round(cx + Math.cos(a) * (rx + 4)), Math.round(cy + Math.sin(a) * (ry + 3)), 2, 2);
    }
    ctx.restore();
  } else if (spec.buffed && !spec.ghost) {
    const pulse = (frame >> 2) % 2;
    ctx.strokeStyle = pulse === 0 ? 'rgba(255, 224, 120, 0.75)' : 'rgba(255, 244, 180, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 3 + pulse, ry + 2 + pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Enemy tactical card telegraph pulsing warning ring!
  if (spec.telegraphing && !spec.ghost) {
    const pulse = (frame >> 1) % 4;
    ctx.save();
    ctx.strokeStyle = pulse % 2 === 0 ? '#ffca28' : '#ff5252';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 5 + pulse, ry + 4 + pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ghost dashed tactical bracket.
  if (spec.ghost) {
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 120, 110, 0.65)';
    ctx.setLineDash([2, 2]);
    ctx.strokeRect(cx - rx, cy - ry, rx * 2, ry * 2);
    ctx.restore();
  }

  // Dust puffs when marching/charging/engaged.
  if (!spec.ghost && (spec.charging || spec.engaged || spec.routing)) {
    const puffs = spec.charging ? 5 : 3;
    const dir = Math.cos(spec.facing) < 0 ? -1 : 1;
    for (let i = 0; i < puffs; i++) {
      const age = (frame + i * 5) % 14;
      const px = Math.round(cx - dir * (6 + age * 0.8) + (hash(i, frame >> 3, seed) - 0.5) * 12);
      const py = Math.round(cy + (hash(i, 71, seed) - 0.5) * 16 - age * 0.15);
      ctx.fillStyle = age < 7 ? 'rgba(205, 192, 158, 0.45)' : 'rgba(180, 168, 138, 0.22)';
      const sz = age < 6 ? 3 : 2;
      ctx.fillRect(px, py, sz, sz);
    }
  }

  // Crisis retro RPG corner-bracket cursor [  ].
  if (spec.highlight) {
    const pulse = Math.round(Math.sin(frame * 0.25) * 2);
    const bx = rx + 5 + pulse;
    const by = ry + 4 + pulse;
    const arm = 6;
    ctx.fillStyle = '#ffd54f';
    // Top-left
    ctx.fillRect(cx - bx, cy - by, arm, 2);
    ctx.fillRect(cx - bx, cy - by, 2, arm);
    // Top-right
    ctx.fillRect(cx + bx - arm, cy - by, arm, 2);
    ctx.fillRect(cx + bx - 2, cy - by, 2, arm);
    // Bottom-left
    ctx.fillRect(cx - bx, cy + by - 2, arm, 2);
    ctx.fillRect(cx - bx, cy + by - arm, 2, arm);
    // Bottom-right
    ctx.fillRect(cx + bx - arm, cy + by - 2, arm, 2);
    ctx.fillRect(cx + bx - 2, cy + by - arm, 2, arm);
  }
};

const drawPixelOrders = (ctx: CanvasRenderingContext2D, b: Battle, frame: number): void => {
  ctx.save();
  ctx.strokeStyle = 'rgba(207, 224, 255, 0.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.lineDashOffset = -(frame >> 1);
  for (const a of b.armies) {
    if (a.side !== 'player' || a.status !== 'ready' || !a.order) continue;
    const pts: { x: number; y: number }[] = [];
    if (a.order.kind === 'move') pts.push({ x: a.order.x, y: a.order.y });
    if (a.order.kind === 'attack') {
      pts.push(...a.order.via);
      const seen = b.perception.player[a.order.targetId];
      if (seen) pts.push(seen);
    }
    if (pts.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(Math.round(a.x * PX_SCALE), Math.round(a.y * PX_SCALE));
    for (const p of pts) ctx.lineTo(Math.round(p.x * PX_SCALE), Math.round(p.y * PX_SCALE));
    ctx.stroke();

    // Target X marker
    const last = pts[pts.length - 1];
    const lx = Math.round(last.x * PX_SCALE);
    const ly = Math.round(last.y * PX_SCALE);
    ctx.fillStyle = a.order.kind === 'attack' ? '#ff8a65' : '#90caf9';
    ctx.fillRect(lx - 2, ly - 2, 1, 1);
    ctx.fillRect(lx + 2, ly - 2, 1, 1);
    ctx.fillRect(lx, ly, 1, 1);
    ctx.fillRect(lx - 2, ly + 2, 1, 1);
    ctx.fillRect(lx + 2, ly + 2, 1, 1);
  }
  ctx.restore();
};

/** Parabolic pixel arrow volleys with ground shadows and impact glints. */
const drawPixelArrows = (ctx: CanvasRenderingContext2D, b: Battle, t: number): void => {
  for (const a of b.armies) {
    if (!a.shootingId || a.status !== 'ready') continue;
    if (a.side === 'enemy' && !b.perception.player[a.id]?.visible) continue;
    const target = armyById(b, a.shootingId);
    if (!target) continue;

    const sx = a.x * PX_SCALE;
    const sy = a.y * PX_SCALE;
    const tx = target.x * PX_SCALE;
    const ty = target.y * PX_SCALE;
    const dx = tx - sx;
    const dy = ty - sy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = (dx / len) * 4;
    const uy = (dy / len) * 4;

    for (let i = 0; i < 6; i++) {
      const f = ((t / 650) + i / 6 + (a.x * 0.13)) % 1;
      const spreadX = Math.sin(i * 7.3) * 6;
      const spreadY = Math.cos(i * 5.1) * 5;
      const gx = sx + dx * f + spreadX;
      const gy = sy + dy * f + spreadY;
      const arc = Math.sin(f * Math.PI) * 16;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 22, 12, 0.35)';
      ctx.fillRect(Math.round(gx), Math.round(gy), 2, 1);

      // Arrow shaft + bright tip
      const ax = Math.round(gx);
      const ay = Math.round(gy - arc);
      ctx.strokeStyle = a.side === 'player' ? '#e8f1ff' : '#ffd8cf';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax - ux, ay - uy);
      ctx.lineTo(ax, ay);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ax, ay, 1, 1);

      // Tiny impact puff near landing
      if (f > 0.92) {
        ctx.fillStyle = '#fff3c4';
        ctx.fillRect(Math.round(gx) - 1, Math.round(gy) - 1, 2, 2);
      }
    }
  }
};

// ---- Hi-res crisp RPG HUD overlay (nameplates, morale/cohesion bars) ----

interface PlaqueBox {
  spec: RegimentSpec;
  anchorX: number;
  anchorY: number;
  bx: number;
  by: number;
  w: number;
  h: number;
  fontSize: number;
  label: string;
  sub: string;
  hasBar: boolean;
}

const layoutPlaques = (ctx: CanvasRenderingContext2D, v: View, specs: RegimentSpec[]): PlaqueBox[] => {
  const s = v.scale;
  const fontSize = Math.max(9, Math.min(12, Math.round(2.0 * s)));
  ctx.font = `600 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;

  const boxes: PlaqueBox[] = specs.map(spec => {
    const x = v.ox + spec.x * s;
    const y = v.oy + spec.y * s;
    const offsetTop = (spec.kind === 'cavalry' ? 6.2 : 5.4) * s;
    const label = spec.veteran ? `★ ${spec.label}` : spec.label;
    const sub = spec.routing ? '패주 중!' : (spec.sub ?? '');
    const textW = Math.max(ctx.measureText(label).width, sub ? ctx.measureText(sub).width * 0.86 : 0);
    const w = Math.max(46, Math.ceil(textW + 12));
    const hasBar = spec.morale !== undefined;
    const h = fontSize + (sub ? Math.round(fontSize * 0.85) : 0) + (hasBar ? 6 : 2) + 5;
    // Gently bias engaged armies outward so opposing melee plaques don't collide.
    const engageBias = spec.engaged ? (spec.side === 'player' ? -w * 0.32 : w * 0.32) : 0;
    return {
      spec,
      anchorX: x,
      anchorY: y - offsetTop,
      bx: Math.round(x + engageBias - w / 2),
      by: Math.round(y - offsetTop - h),
      w,
      h,
      fontSize,
      label,
      sub,
      hasBar,
    };
  });

  // Lightweight iterative repulsion to prevent overlapping plaques.
  const pad = 3;
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = Math.min(a.bx + a.w + pad, b.bx + b.w + pad) - Math.max(a.bx, b.bx);
        const oy = Math.min(a.by + a.h + pad, b.by + b.h + pad) - Math.max(a.by, b.by);
        if (ox > 0 && oy > 0) {
          if (ox < oy * 1.4) {
            const push = Math.ceil(ox / 2);
            if (a.bx + a.w / 2 <= b.bx + b.w / 2) { a.bx -= push; b.bx += push; }
            else { a.bx += push; b.bx -= push; }
          } else {
            const push = Math.ceil(oy / 2);
            if (a.by + a.h / 2 <= b.by + b.h / 2) { a.by -= push; b.by += push; }
            else { a.by += push; b.by -= push; }
          }
        }
      }
    }
    // Clamp inside the battlefield frame.
    for (const b of boxes) {
      const minX = v.ox + 3;
      const maxX = v.ox + v.dw - b.w - 3;
      const minY = v.oy + (b.spec.highlight ? 18 : 3);
      const maxY = v.oy + v.dh - b.h - 3;
      b.bx = Math.max(minX, Math.min(maxX, b.bx));
      b.by = Math.max(minY, Math.min(maxY, b.by));
    }
  }
  return boxes;
};

const drawPlaque = (ctx: CanvasRenderingContext2D, p: PlaqueBox): void => {
  const { spec, bx, by, w: boxW, h: boxH, fontSize, label, sub, hasBar } = p;
  const cx = bx + boxW / 2;

  ctx.save();
  ctx.globalAlpha = spec.ghost ? 0.65 : 1;

  // Subtle leader line if plaque was shifted away from its anchor.
  const dx = cx - p.anchorX;
  const dy = (by + boxH) - p.anchorY;
  if (Math.hypot(dx, dy) > 6) {
    ctx.strokeStyle = spec.side === 'player' ? 'rgba(77, 140, 230, 0.55)' : 'rgba(214, 81, 75, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(p.anchorX), Math.round(p.anchorY + 2));
    ctx.lineTo(Math.round(cx), Math.round(by + boxH));
    ctx.stroke();
  }

  // Retro RPG dark plaque with crisp 1px border & faction stripe.
  ctx.fillStyle = 'rgba(15, 19, 23, 0.84)';
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.strokeStyle = spec.highlight ? '#ffd54f' : spec.veteran ? '#d6b25e' : '#4a5662';
  ctx.lineWidth = spec.highlight ? 2 : 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

  // Left faction color stripe
  ctx.fillStyle = spec.side === 'player' ? '#4d8ce6' : '#d6514b';
  ctx.fillRect(bx + 1, by + 1, 3, boxH - 2);

  // Label text
  ctx.font = `600 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = spec.routing ? '#ffab91' : '#f2ecd8';
  ctx.fillText(label, cx + 1, by + fontSize * 0.68 + 1);

  // Morale & cohesion micro-bars
  let curY = by + fontSize + 3;
  if (hasBar && spec.morale !== undefined) {
    const bw = boxW - 10;
    const barX = bx + 6;
    ctx.fillStyle = '#0c0f12';
    ctx.fillRect(barX, curY, bw, 4);
    ctx.fillStyle = spec.morale > 50 ? '#6ec982' : spec.morale > 25 ? '#e8b34f' : '#e06458';
    ctx.fillRect(barX, curY, Math.round(bw * Math.max(0, Math.min(1, spec.morale / 100))), 2);
    ctx.fillStyle = '#7bb0d6';
    ctx.fillRect(barX, curY + 2, Math.round(bw * Math.max(0, Math.min(1, spec.cohesion / 100))), 1);
    curY += 5;
  }

  // Sub text (troop count / arrows / status)
  if (sub) {
    ctx.font = `500 ${Math.max(8, fontSize - 2)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.fillStyle = spec.routing ? '#ff8a80' : '#c4bfb0';
    ctx.fillText(sub, cx + 1, curY + fontSize * 0.42);
  }

  // Crisis or active tactical card floating badge
  if (spec.highlight) {
    const tag = '위기!';
    ctx.font = `700 ${Math.max(9, fontSize - 1)}px "Pretendard", "Malgun Gothic", sans-serif`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = '#e8b34f';
    ctx.fillRect(Math.round(cx - tw / 2), by - 14, Math.round(tw), 13);
    ctx.fillStyle = '#1b1407';
    ctx.fillText(tag, cx, by - 7.5);
  } else if (spec.telegraphing) {
    const tag = '⚠ 전조!';
    ctx.font = `700 ${Math.max(9, fontSize - 1)}px "Pretendard", "Malgun Gothic", sans-serif`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = '#ff6b4a';
    ctx.fillRect(Math.round(cx - tw / 2), by - 14, Math.round(tw), 13);
    ctx.fillStyle = '#fff8e1';
    ctx.fillText(tag, cx, by - 7.5);
  } else if (spec.activeCardBadge && spec.activeCardColor) {
    const tag = spec.activeCardBadge;
    ctx.font = `700 ${Math.max(9, fontSize - 1)}px "Pretendard", "Malgun Gothic", sans-serif`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = spec.activeCardColor;
    ctx.fillRect(Math.round(cx - tw / 2), by - 14, Math.round(tw), 13);
    ctx.fillStyle = '#101418';
    ctx.fillText(tag, cx, by - 7.5);
  }

  ctx.restore();
};

const shortName = (a: Army): string => {
  const slot = SLOT_NAME[a.slot].replace('군', '');
  return a.leadName ? `${slot}·${a.leadName}` : SLOT_NAME[a.slot];
};

const blitToScreen = (ctx: CanvasRenderingContext2D, v: View, dx = 0, dy = 0): void => {
  ctx.fillStyle = '#101512';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  // Subtle dark RPG bezel around the battlefield
  ctx.fillStyle = '#263024';
  ctx.fillRect(v.ox + dx - 2, v.oy + dy - 2, v.dw + 4, v.dh + 4);
  ctx.fillStyle = '#121811';
  ctx.fillRect(v.ox + dx - 1, v.oy + dy - 1, v.dw + 2, v.dh + 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (pixelCanvas) ctx.drawImage(pixelCanvas, 0, 0, PIXEL_W, PIXEL_H, v.ox + dx, v.oy + dy, v.dw, v.dh);
  ctx.restore();
};

// ---- Public draw entry points ----

/** Draws a live battle in retro 16-bit pixel art. */
export const drawArena = (b: Battle, selectedTargetId?: string): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const v = fitView(canvas);
  const pctx = ensurePixelBuffer();
  const t = performance.now();
  const frame = Math.floor(t / 110);
  syncTacticVfx(b, t);

  // 1. Static cached pixel terrain + animated river ripples.
  const tc = buildTerrain(b.terrain);
  pctx.drawImage(tc.canvas, 0, 0);
  drawRiverAnimation(pctx, b.terrain, frame);

  // 2. Tactical order lines.
  drawPixelOrders(pctx, b, frame);

  // 3. Build regiment specs (enemy strictly via playerView).
  const crisis = b.crisis;
  const specs: RegimentSpec[] = [];
  const tg = b.tactics.telegraph;

  for (const e of playerView(b)) {
    const enemy = armyById(b, e.id)!;
    const isVisible = e.visible;
    const eCard = isVisible ? b.tactics.activeCards[e.id] : undefined;
    const activeCard = eCard && eCard.until > b.tick ? TACTIC_CARDS[eCard.cardId] : undefined;
    specs.push({
      id: e.id,
      x: e.x,
      y: e.y,
      facing: isVisible ? enemy.facing : Math.PI,
      men: e.men,
      maxMen: enemy.maxMen,
      kind: e.kind,
      side: 'enemy',
      veteran: isVisible && enemy.veteran,
      cohesion: isVisible ? enemy.cohesion : 80,
      hasBanner: isVisible && enemy.slot !== 'free1' && enemy.slot !== 'free2',
      engaged: isVisible && Boolean(enemy.targetId) && enemy.status === 'ready',
      charging: isVisible && enemy.kind === 'cavalry' && (enemy.chargeUntil > b.tick || enemy.runUp > 10),
      shooting: isVisible && Boolean(enemy.shootingId),
      routing: e.status === 'routing',
      buffed: isVisible && enemy.effects.some(ef => ef.until > b.tick),
      activeCardColor: activeCard?.color,
      activeCardBadge: activeCard?.name,
      telegraphing: isVisible && tg?.enemyArmyId === e.id,
      ghost: !isVisible,
      highlight: crisis?.enemyId === e.id,
      label: isVisible ? `적 ${KIND_NAME[e.kind]}` : '?',
      sub: isVisible ? `~${Math.round(e.men / 50) * 50}` : '마지막 목격',
    });
  }

  for (const a of b.armies) {
    if (a.side !== 'player' || a.status === 'gone') continue;
    const pCard = b.tactics.activeCards[a.id];
    const activeCard = pCard && pCard.until > b.tick ? TACTIC_CARDS[pCard.cardId] : undefined;
    specs.push({
      id: a.id,
      x: a.x,
      y: a.y,
      facing: a.facing,
      men: a.men,
      maxMen: a.maxMen,
      kind: a.kind,
      side: 'player',
      veteran: a.veteran,
      cohesion: a.cohesion,
      morale: a.morale,
      hasBanner: a.commanders.length > 0,
      engaged: Boolean(a.targetId) && a.status === 'ready',
      charging: a.kind === 'cavalry' && (a.chargeUntil > b.tick || a.runUp > 10),
      shooting: Boolean(a.shootingId),
      routing: a.status === 'routing',
      buffed: a.effects.some(ef => ef.until > b.tick),
      activeCardColor: activeCard?.color,
      activeCardBadge: activeCard?.name,
      selected: a.id === selectedTargetId,
      ghost: false,
      highlight: crisis?.armyId === a.id,
      label: shortName(a),
      sub: a.kind === 'archer' ? `${Math.round(a.men)} · 화살 ${Math.round(a.arrows / 9)}%` : `${Math.round(a.men)}`,
    });
  }

  // 4. Ground layer: fallen soldiers, buff auras, dust, crisis cursors.
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    drawRegimentGroundEffects(pctx, sp, frame, b.seed + i * 37);
  }

  // 5. Y-sorted 2.5D entities: trees + all individual pixel soldiers + banners.
  const drawList: RenderSprite[] = [];
  for (const tree of tc.trees) {
    const img = getTreeSprite(tree.variant);
    drawList.push({
      y: tree.y,
      draw(c) {
        c.fillStyle = 'rgba(12, 22, 12, 0.35)';
        c.fillRect(tree.x - 4, tree.y - 1, 9, 2);
        c.drawImage(img, Math.round(tree.x - img.width / 2), Math.round(tree.y - img.height + 2));
      },
    });
  }
  for (let i = 0; i < specs.length; i++) {
    queueRegiment(drawList, specs[i], frame, b.seed + i * 37);
  }
  drawList.sort((a, z) => a.y - z.y);
  for (const item of drawList) item.draw(pctx);

  // 6. Airborne arrow volleys.
  drawPixelArrows(pctx, b, t);

  // 7. Pixel cinematic cut-in (drawn onto the 480x270 pixel buffer!).
  const cutinText = drawPixelCutin(pctx, PIXEL_W, PIXEL_H, t);

  // 8. Blit crisp pixel buffer to screen (with optional screen shake).
  const shake = getShakeOffset(t);
  blitToScreen(ctx, v, shake.dx, shake.dy);

  // 9. Hi-res RPG unit plaques & ford labels (hidden under active cut-in for cleanliness).
  if (b.terrain.river) {
    ctx.save();
    ctx.font = `600 ${Math.max(10, Math.round(2.1 * v.scale))}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f2ecd8cc';
    ctx.strokeStyle = '#102028cc';
    ctx.lineWidth = 3;
    for (const f of b.terrain.river.fords) {
      const fx = v.ox + b.terrain.river.x * v.scale;
      const fy = v.oy + f * v.scale;
      ctx.strokeText('여울', fx, fy);
      ctx.fillText('여울', fx, fy);
    }
    ctx.restore();
  }
  if (!cutinText) {
    for (const p of layoutPlaques(ctx, v, specs)) drawPlaque(ctx, p);
  }
  drawCutinOverlayAndCallouts(ctx, v.ox + shake.dx, v.oy + shake.dy, v.dw, v.dh, v.scale, cutinText, t);
};

/** Draws the deployment preview before battle: only our own lines are known. */
export const drawPlan = (plan: ArmyPlan[], terrain: Terrain, roster: Record<string, Commander>): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const v = fitView(canvas);
  const pctx = ensurePixelBuffer();

  const tc = buildTerrain(terrain);
  pctx.drawImage(tc.canvas, 0, 0);
  drawRiverAnimation(pctx, terrain, 0);

  const homes: Record<Slot, [number, number]> = {
    center: [34, 45],
    left: [34, 22],
    right: [34, 68],
    free1: [22, 33],
    free2: [22, 57],
  };

  // Gambit tactical arrow previews on the battlefield!
  pctx.save();
  for (const p of plan) {
    const [hx, hy] = homes[p.slot];
    const x = hx * PX_SCALE;
    const y = hy * PX_SCALE;
    const g = p.gambit ?? (p.slot.startsWith('free') ? 'support' : p.stance === 'hold' ? 'hold' : 'push');
    pctx.lineWidth = 2;
    if (g === 'push') {
      pctx.setLineDash([4, 3]);
      pctx.strokeStyle = 'rgba(235, 110, 95, 0.85)';
      pctx.beginPath();
      pctx.moveTo(x + 12, y);
      pctx.lineTo(x + 56, y);
      pctx.stroke();
      pctx.fillStyle = '#eb6e5f';
      pctx.fillRect(x + 54, y - 3, 4, 6);
    } else if (g === 'hold') {
      pctx.setLineDash([]);
      pctx.strokeStyle = 'rgba(105, 175, 245, 0.85)';
      pctx.beginPath();
      pctx.arc(x + 14, y, 11, -Math.PI * 0.42, Math.PI * 0.42);
      pctx.stroke();
    } else if (g === 'flank') {
      const edgeY = (hy < FIELD.height / 2 ? 12 : FIELD.height - 12) * PX_SCALE;
      pctx.setLineDash([4, 3]);
      pctx.strokeStyle = 'rgba(105, 220, 145, 0.9)';
      pctx.beginPath();
      pctx.moveTo(x + 10, y);
      pctx.quadraticCurveTo(x + 45, edgeY, 240, edgeY);
      pctx.stroke();
      pctx.fillStyle = '#69dc91';
      pctx.fillRect(238, edgeY - 3, 4, 6);
    } else if (g === 'support') {
      pctx.setLineDash([3, 3]);
      pctx.strokeStyle = 'rgba(140, 210, 255, 0.75)';
      pctx.beginPath();
      pctx.moveTo(x, y);
      pctx.lineTo(homes.center[0] * PX_SCALE, homes.center[1] * PX_SCALE);
      pctx.stroke();
    } else if (g === 'hunt_archers') {
      pctx.setLineDash([2, 2]);
      pctx.strokeStyle = 'rgba(245, 195, 85, 0.9)';
      pctx.beginPath();
      pctx.moveTo(x + 12, y);
      pctx.lineTo(x + 68, Math.round(PIXEL_H * 0.5));
      pctx.stroke();
    }
  }
  pctx.restore();

  const specs: RegimentSpec[] = plan.map(p => {
    const [x, y] = homes[p.slot];
    const lead = roster[p.commanders[0] ?? ''];
    return {
      id: p.slot,
      x,
      y,
      facing: 0,
      men: p.men,
      maxMen: p.men,
      kind: p.kind,
      side: 'player',
      veteran: Boolean(p.veteran),
      cohesion: 100,
      hasBanner: p.commanders.some(Boolean),
      engaged: false,
      charging: false,
      shooting: false,
      routing: false,
      buffed: false,
      ghost: false,
      highlight: false,
      label: `${SLOT_NAME[p.slot]}${lead ? `·${lead.name}` : ''}`,
      sub: `${KIND_NAME[p.kind]} ${p.men}`,
    };
  });

  const drawList: RenderSprite[] = [];
  for (const tree of tc.trees) {
    const img = getTreeSprite(tree.variant);
    drawList.push({
      y: tree.y,
      draw(c) {
        c.fillStyle = 'rgba(12, 22, 12, 0.35)';
        c.fillRect(tree.x - 4, tree.y - 1, 9, 2);
        c.drawImage(img, Math.round(tree.x - img.width / 2), Math.round(tree.y - img.height + 2));
      },
    });
  }
  for (let i = 0; i < specs.length; i++) {
    queueRegiment(drawList, specs[i], 0, 101 + i * 37);
  }
  drawList.sort((a, z) => a.y - z.y);
  for (const item of drawList) item.draw(pctx);

  // Fog-of-war veil over the enemy half of the field.
  pctx.fillStyle = 'rgba(16, 22, 26, 0.42)';
  pctx.fillRect(Math.round(PIXEL_W * 0.54), 0, Math.round(PIXEL_W * 0.46), PIXEL_H);

  blitToScreen(ctx, v);

  for (const p of layoutPlaques(ctx, v, specs)) drawPlaque(ctx, p);

  // Enemy side banner message.
  ctx.save();
  const fontSize = Math.max(12, Math.round(2.6 * v.scale));
  ctx.font = `600 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const msg = '적 배치는 전투가 시작되어야 보입니다';
  const mx = v.ox + 122 * v.scale;
  const my = v.oy + 45 * v.scale;
  const mw = ctx.measureText(msg).width + 24;
  ctx.fillStyle = 'rgba(16, 20, 24, 0.8)';
  ctx.fillRect(Math.round(mx - mw / 2), Math.round(my - 16), Math.round(mw), 32);
  ctx.strokeStyle = '#6c7a86';
  ctx.strokeRect(Math.round(mx - mw / 2) + 0.5, Math.round(my - 16) + 0.5, Math.round(mw) - 1, 31);
  ctx.fillStyle = '#e9e3d4';
  ctx.fillText(msg, mx, my);
  ctx.restore();
};

let clickHandler: ((e: PointerEvent) => void) | null = null;

export const arenaStage = (draw: () => void, onPickField?: (x: number, y: number) => void): Stage => ({
  key: 'arena',
  html: '<canvas class="arena-canvas" aria-label="전장"></canvas>',
  mount(el) {
    canvas = el.querySelector('canvas');
    if (canvas && onPickField) {
      clickHandler = (e: PointerEvent) => {
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const v = fitView(canvas);
        const cx = (e.clientX - rect.left) * dpr;
        const cy = (e.clientY - rect.top) * dpr;
        const fx = (cx - v.ox) / v.scale;
        const fy = (cy - v.oy) / v.scale;
        if (fx >= 0 && fx <= FIELD.width && fy >= 0 && fy <= FIELD.height) onPickField(fx, fy);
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
