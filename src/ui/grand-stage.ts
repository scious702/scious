// Full-Screen 16-bit Pixel Art Battlefield for Simple 3-Unit Deployment & Staying Power.
// - Basic Infantry holds the line in an organic Spectral-Force scramble.
// - Deployed Archers run in, fire real arrows at real enemies, and retreat off-screen when arrows run out.
// - Deployed Cavalry spawns at the far edge, camera tracks their charge across the meadow;
//   they blast through if unblocked, or bounce off Shield Walls and rout back off-screen!
import { DEPLOY_META, type DeployCardId, type GrandBattle, type GrandPhase } from '../arena/grand-battle.ts';
import type { UnitKind } from '../arena/roster.ts';
import {
  getBannerSprite,
  getCommanderSprite,
  getFallenSprite,
  getRockSprite,
  getTreeSprite,
  getUnitSprite,
  type SpritePose,
} from './arena-pixel-sprites.ts';
import type { Stage } from './layout.ts';

const PIXEL_W = 540;
const PIXEL_H = 304;

let canvas: HTMLCanvasElement | null = null;
let pixelCanvas: HTMLCanvasElement | null = null;
let pixelCtx: CanvasRenderingContext2D | null = null;
let bgCache: { seed: number; canvas: HTMLCanvasElement } | null = null;

// ---- Preloaded Trickcal-Style Squishy SD Cut-ins ----
const CUTIN_SRCS: Record<DeployCardId, string> = {
  infantry: '/assets/cutins/cutin_phalanx.jpg?v=sd3',
  cavalry: '/assets/cutins/cutin_charge.jpg?v=sd3',
  archer: '/assets/cutins/cutin_volley.jpg?v=sd3',
};
const cutinImgs: Partial<Record<DeployCardId, HTMLImageElement>> = {};
const loadCutinArt = (): void => {
  if (typeof Image === 'undefined') return;
  for (const [k, src] of Object.entries(CUTIN_SRCS) as [DeployCardId, string][]) {
    if (cutinImgs[k]) continue;
    const img = new Image();
    img.src = src;
    cutinImgs[k] = img;
  }
};

// ---- Individual SD Soldier Actors & Real Projectiles ----

interface SoldierActor {
  id: number;
  side: 'player' | 'enemy';
  kind: UnitKind;
  isCommander: boolean;
  isDeployedArcher: boolean;
  isCavalryCharge: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speedMul: number;
  flankBias: number;
  hp: number;
  state: 'charge' | 'fight' | 'retreat' | 'knockback' | 'dead';
  targetId: number | null;
  swingCd: number;
  swingTimer: number;
  flashUntil: number;
  seed: number;
}

interface ArrowProjectile {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  startedAt: number;
  durationMs: number;
  side: 'player' | 'enemy';
}

interface SlashFx {
  x: number;
  y: number;
  dir: number;
  kind: UnitKind | 'hero';
  color: string;
  until: number;
}

interface ImpactBurstFx {
  x: number;
  y: number;
  color: string;
  startedAt: number;
  durationMs: number;
}

let simBattleSeed = -1;
let simPrevPhase: GrandPhase = 'split_standoff';
let simLastNow = 0;
let lastOutcomeHandled: object | null = null;
let nextActorId = 1;
let actors: SoldierActor[] = [];
let arrows: ArrowProjectile[] = [];
let slashes: SlashFx[] = [];
let burstFx: ImpactBurstFx | null = null;
let cavCamState: 'idle' | 'tracking' | 'impact' = 'idle';
let cavImpactAt = 0;
let camX = PIXEL_W / 2;
let camY = 162;
let camZoom = 1.0;

const hash = (x: number, y: number, seed = 77): number => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

const ensureBuffer = (): CanvasRenderingContext2D => {
  if (!pixelCanvas || !pixelCtx) {
    pixelCanvas = document.createElement('canvas');
    pixelCanvas.width = PIXEL_W;
    pixelCanvas.height = PIXEL_H;
    pixelCtx = pixelCanvas.getContext('2d')!;
    pixelCtx.imageSmoothingEnabled = false;
  }
  return pixelCtx;
};

const spawnBasicInfantryArmies = (b: GrandBattle): void => {
  actors = [];
  arrows = [];
  slashes = [];
  burstFx = null;
  lastOutcomeHandled = null;
  cavCamState = 'idle';
  cavImpactAt = 0;
  nextActorId = 1;

  for (const side of ['player', 'enemy'] as const) {
    const isP = side === 'player';
    const dir = isP ? 1 : -1;
    const rearEdge = isP ? 46 : PIXEL_W - 46;

    // 1 Hero Commander
    actors.push({
      id: nextActorId++,
      side,
      kind: 'infantry',
      isCommander: true,
      isDeployedArcher: false,
      isCavalryCharge: false,
      x: rearEdge + dir * 24,
      y: 164,
      z: 0, vx: 0, vy: 0, vz: 0,
      speedMul: 1.0,
      flankBias: 0,
      hp: 18,
      state: 'charge',
      targetId: null,
      swingCd: 0.25,
      swingTimer: 0,
      flashUntil: 0,
      seed: nextActorId * 19,
    });

    // 36 Basic Infantry in a deep staggered vanguard
    for (let i = 0; i < 36; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const ny = (row - 4) / 4;
      const y = 84 + row * 19 + (hash(i, 2, b.seed) - 0.5) * 12;
      const formOffset = (1 - ny * ny) * 32;
      const x = rearEdge + dir * (62 + formOffset - col * 24) + (hash(i, 1, b.seed) - 0.5) * 18;
      actors.push({
        id: nextActorId++,
        side,
        kind: 'infantry',
        isCommander: false,
        isDeployedArcher: false,
        isCavalryCharge: false,
        x: Math.max(16, Math.min(PIXEL_W - 16, x)),
        y: Math.max(76, Math.min(256, y)),
        z: 0, vx: 0, vy: 0, vz: 0,
        speedMul: 0.84 + hash(i, 17, b.seed) * 0.38,
        flankBias: ny,
        hp: 3 + (i % 2),
        state: 'charge',
        targetId: null,
        swingCd: 0.2 + (i % 5) * 0.12,
        swingTimer: 0,
        flashUntil: 0,
        seed: i * 31 + (isP ? 1 : 99),
      });
    }
  }
};

const spawnDeployedUnit = (b: GrandBattle, side: 'player' | 'enemy', unit: DeployCardId): void => {
  const isP = side === 'player';
  const dir = isP ? 1 : -1;
  const edge = isP ? 14 : PIXEL_W - 14;

  if (unit === 'infantry') {
    for (let i = 0; i < 12; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      actors.push({
        id: nextActorId++,
        side,
        kind: 'infantry',
        isCommander: false,
        isDeployedArcher: false,
        isCavalryCharge: false,
        x: edge + dir * (col * 16 + 10),
        y: 92 + row * 26 + (hash(i, 3, b.seed) - 0.5) * 10,
        z: 0, vx: 0, vy: 0, vz: 0,
        speedMul: 1.05,
        flankBias: (row - 2.5) * 0.3,
        hp: 4,
        state: 'fight',
        targetId: null,
        swingCd: 0.2,
        swingTimer: 0,
        flashUntil: 0,
        seed: nextActorId * 13,
      });
    }
  } else if (unit === 'archer') {
    // Spawn 9 archers who march in, fire arrows, and retreat when ammo runs out!
    for (let i = 0; i < 9; i++) {
      actors.push({
        id: nextActorId++,
        side,
        kind: 'archer',
        isCommander: false,
        isDeployedArcher: true,
        isCavalryCharge: false,
        x: edge,
        y: 86 + i * 20 + (hash(i, 7, b.seed) - 0.5) * 6,
        z: 0, vx: 0, vy: 0, vz: 0,
        speedMul: 1.0,
        flankBias: 0,
        hp: 2,
        state: 'fight',
        targetId: null,
        swingCd: 0.35 + (i % 4) * 0.22,
        swingTimer: 0,
        flashUntil: 0,
        seed: nextActorId * 19,
      });
    }
  } else if (unit === 'cavalry') {
    // Spawn 14 Cavalry at the far edge & track with the camera!
    for (let i = 0; i < 14; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      actors.push({
        id: nextActorId++,
        side,
        kind: 'cavalry',
        isCommander: false,
        isDeployedArcher: false,
        isCavalryCharge: true,
        x: edge - dir * (col * 20) + (isP ? 22 : -22),
        y: 102 + row * 28 + (col % 2) * 8,
        z: 0, vx: 0, vy: 0, vz: 0,
        speedMul: 1.35,
        flankBias: (row - 2) * 0.3,
        hp: 4,
        state: 'charge',
        targetId: null,
        swingCd: 0.15,
        swingTimer: 0,
        flashUntil: 0,
        seed: nextActorId * 23,
      });
    }
    if (isP) {
      cavCamState = 'tracking';
      camX = 56;
      camY = 162;
      camZoom = 1.44;
    }
  }
};

const stepSoldierPhysics = (b: GrandBattle, phase: GrandPhase, dt: number, now: number): void => {
  // Spawn newly deployed units once per decision outcome when clash resumes!
  if (phase === 'clash' && b.lastOutcome && b.lastOutcome !== lastOutcomeHandled) {
    lastOutcomeHandled = b.lastOutcome;
    if (b.lastOutcome.playerDeploy !== 'none') spawnDeployedUnit(b, 'player', b.lastOutcome.playerDeploy);
    if (b.lastOutcome.enemyDeploy !== 'none') spawnDeployedUnit(b, 'enemy', b.lastOutcome.enemyDeploy);
  }

  // Keep basic infantry replenished while army has men
  if (phase === 'clash') {
    for (const side of ['player', 'enemy'] as const) {
      const men = side === 'player' ? b.playerMen : b.enemyMen;
      const maxMen = side === 'player' ? b.playerMax : b.enemyMax;
      const desired = Math.max(8, Math.round(30 * (men / Math.max(1, maxMen))));
      const live = actors.filter(a => a.side === side && a.kind === 'infantry' && !a.isCommander && a.state !== 'dead' && a.state !== 'knockback').length;
      if (live < desired && men > 120) {
        const isP = side === 'player';
        actors.push({
          id: nextActorId++,
          side,
          kind: 'infantry',
          isCommander: false,
          isDeployedArcher: false,
          isCavalryCharge: false,
          x: isP ? 14 : PIXEL_W - 14,
          y: 80 + hash(nextActorId, Math.floor(now), b.seed) * 168,
          z: 0, vx: 0, vy: 0, vz: 0,
          speedMul: 0.9 + hash(nextActorId, 7, b.seed) * 0.28,
          flankBias: (hash(nextActorId, 11, b.seed) - 0.5) * 1.4,
          hp: 3,
          state: 'fight',
          targetId: null,
          swingCd: 0.25,
          swingTimer: 0,
          flashUntil: 0,
          seed: nextActorId * 17,
        });
      }
    }
    const dead = actors.filter(a => a.state === 'dead');
    if (dead.length > 40) {
      const dropIds = new Set(dead.slice(0, dead.length - 40).map(d => d.id));
      actors = actors.filter(a => !dropIds.has(a.id));
    }
  }

  const removeIds = new Set<number>();

  for (const a of actors) {
    if (a.state === 'dead') continue;
    const dir = a.side === 'player' ? 1 : -1;

    // Retreating archers (out of arrows) or routed cavalry (blocked by shield wall) sprint off-screen!
    if (a.state === 'retreat') {
      const retreatSpd = a.kind === 'cavalry' ? 175 : 105;
      a.x -= dir * retreatSpd * dt;
      if (a.x < -25 || a.x > PIXEL_W + 25) removeIds.add(a.id);
      continue;
    }

    // Parabolic knockback launch & landing
    if (a.state === 'knockback') {
      a.x = Math.max(10, Math.min(PIXEL_W - 10, a.x + a.vx * dt));
      a.y = Math.max(76, Math.min(258, a.y + a.vy * dt));
      a.z += a.vz * dt;
      a.vz -= 240 * dt;
      if (a.z <= 0) {
        a.z = 0; a.vx = 0; a.vy = 0; a.vz = 0;
        a.state = a.hp <= 0 ? 'dead' : 'fight';
      }
      continue;
    }

    // Deployed Archers: move into firing range, shoot real arrows, and RETREAT when ammo runs out!
    if (a.isDeployedArcher) {
      const activeUntil = a.side === 'player' ? b.playerArchersUntil : b.enemyArchersUntil;
      if (b.clashSec >= activeUntil) {
        a.state = 'retreat';
        continue;
      }
      const spotX = a.side === 'player' ? Math.max(38, 86 + b.front * 0.65) : Math.min(PIXEL_W - 38, PIXEL_W - 86 + b.front * 0.65);
      a.x += Math.max(-75, Math.min(75, (spotX - a.x) * 2.6)) * dt;

      if (phase === 'clash') {
        if (a.swingTimer > 0) a.swingTimer = Math.max(0, a.swingTimer - dt);
        a.swingCd -= dt;
        if (a.swingCd <= 0) {
          const foes = actors.filter(o => o.side !== a.side && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat');
          if (foes.length > 0) {
            const pick = foes[Math.floor(hash(a.id, Math.floor(now * 0.05), b.seed) * foes.length) % foes.length];
            arrows.push({
              sx: a.x + dir * 6,
              sy: a.y - 14,
              tx: pick.x,
              ty: pick.y - 10,
              startedAt: now,
              durationMs: 600 + Math.round(Math.hypot(pick.x - a.x, pick.y - a.y) * 1.05),
              side: a.side,
            });
            a.swingTimer = 0.22;
            a.swingCd = 0.72 + hash(a.id, Math.floor(now), b.seed) * 0.35;
          }
        }
      }
      continue;
    }

    // Deployed Cavalry Charge: gallops across the meadow -> either SMASHES through OR BOUNCES & ROUTS off Shield Wall!
    if (a.isCavalryCharge && a.state === 'charge') {
      const nearFoe = actors.find(o => o.side !== a.side && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat' && Math.hypot(o.x - a.x, o.y - a.y) < 30);
      if (nearFoe) {
        const cavState = a.side === 'player' ? b.playerCavalryState : b.enemyCavalryState;
        const blocked = cavState === 'routed';

        if (a.side === 'player' && cavCamState === 'tracking') {
          cavCamState = 'impact';
          cavImpactAt = now;
        }

        if (blocked) {
          // Stopped by Infantry Shield Wall! Bounce back & rout all charging cavalry of this side!
          burstFx = { x: nearFoe.x, y: nearFoe.y - 10, color: '#7fd4ff', startedAt: now, durationMs: 700 };
          for (const c of actors) {
            if (c.side === a.side && c.isCavalryCharge) {
              c.state = 'retreat';
              c.isCavalryCharge = false;
              c.flashUntil = now + 200;
            }
          }
        } else {
          // Breakthrough! Blast 10 nearby enemies flying into the air & keep slicing!
          burstFx = { x: nearFoe.x, y: nearFoe.y - 10, color: '#ff7043', startedAt: now, durationMs: 750 };
          const victims = actors
            .filter(o => o.side !== a.side && o.state !== 'dead' && !o.isCommander && Math.hypot(o.x - nearFoe.x, o.y - nearFoe.y) < 82)
            .slice(0, 10);
          for (const v of victims) {
            v.state = 'knockback';
            v.hp = 0;
            v.vx = dir * (48 + hash(v.id, 3, b.seed) * 32);
            v.vy = (hash(v.id, 5, b.seed) - 0.5) * 28;
            v.vz = 42 + hash(v.id, 9, b.seed) * 26;
            v.flashUntil = now + 240;
          }
          for (const c of actors) {
            if (c.side === a.side && c.isCavalryCharge) {
              c.state = 'fight';
              c.isCavalryCharge = false;
            }
          }
        }
        continue;
      }
      a.x = Math.max(8, Math.min(PIXEL_W - 8, a.x + dir * 188 * dt));
      continue;
    }

    // Opening Basic Infantry Formation Charge
    if (a.state === 'charge') {
      const nearFoe = actors.find(o => o.side !== a.side && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat' && Math.hypot(o.x - a.x, o.y - a.y) < 24);
      if (nearFoe) {
        a.state = 'fight';
      } else {
        const speed = (a.isCommander ? 68 : 96) * a.speedMul;
        a.x = Math.max(14, Math.min(PIXEL_W - 14, a.x + dir * speed * dt));
        if (Math.abs(a.flankBias) > 0.45 && Math.abs(a.x - PIXEL_W / 2) < 95) {
          a.y = Math.max(76, Math.min(256, a.y - Math.sign(a.flankBias) * 18 * dt));
        }
        continue;
      }
    }

    // Organic Full-Field Scramble Melee
    if (a.swingTimer > 0) a.swingTimer = Math.max(0, a.swingTimer - dt);
    if (a.swingCd > 0) a.swingCd = Math.max(0, a.swingCd - dt);

    let target = a.targetId !== null
      ? actors.find(o => o.id === a.targetId && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat')
      : undefined;
    if (!target || Math.hypot(target.x - a.x, target.y - a.y) > 95) {
      let bestDist = Infinity;
      for (const o of actors) {
        if (o.side === a.side || o.state === 'dead' || o.state === 'knockback' || o.state === 'retreat') continue;
        const d = Math.hypot(o.x - a.x, (o.y - a.y) * 1.1) + (o.isDeployedArcher ? 35 : 0);
        if (d < bestDist) { bestDist = d; target = o; }
      }
      a.targetId = target?.id ?? null;
    }

    if (target) {
      const engageDist = a.kind === 'cavalry' ? 22 : 17;
      const dx = target.x - a.x;
      const dy = target.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > engageDist) {
        const spd = (a.kind === 'cavalry' ? 96 : a.isCommander ? 68 : 64) * a.speedMul;
        a.x += (dx / dist) * spd * dt;
        a.y += (dy / dist) * spd * 0.95 * dt;
      } else if (a.swingCd <= 0) {
        a.swingTimer = 0.2;
        a.swingCd = a.isCommander ? 0.48 : 0.62 + hash(a.id, Math.floor(now * 0.01), b.seed) * 0.4;
        target.flashUntil = now + 130;

        const strikeDir = dx >= 0 ? 1 : -1;
        const shieldOn = a.side === 'player' ? b.clashSec < b.playerShieldUntil : b.clashSec < b.enemyShieldUntil;
        slashes.push({
          x: (a.x + target.x) / 2,
          y: (a.y + target.y) / 2 - 12,
          dir: strikeDir,
          kind: a.isCommander ? 'hero' : a.kind,
          color: a.isCommander ? '#ffe066' : shieldOn ? '#7fd4ff' : (a.side === 'player' ? '#d8ecff' : '#ffd2c8'),
          until: now + 170,
        });

        const adv = a.side === 'player' ? (b.front > 4 ? 1.3 : 0.95) : (b.front < -4 ? 1.3 : 0.95);
        target.hp -= (a.isCommander ? 2.2 : 1) * adv;
        if (target.hp <= 0 && !target.isCommander) {
          target.state = 'knockback';
          target.vx = strikeDir * (34 + hash(target.id, Math.floor(now), b.seed) * 24);
          target.vy = (hash(target.id, 13, b.seed) - 0.5) * 20;
          target.vz = 32 + hash(target.id, 21, b.seed) * 20;
        } else {
          target.x = Math.max(16, Math.min(PIXEL_W - 16, target.x + strikeDir * 1.2));
        }
      }
    }

    // Radial friendly separation so troops stay scattered organically
    for (const f of actors) {
      if (f === a || f.side !== a.side || f.state === 'dead' || f.state === 'knockback' || f.state === 'retreat' || f.isDeployedArcher) continue;
      const dx = a.x - f.x;
      const dy = a.y - f.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.1 && d < 18) {
        const push = (18 - d) * 3.1 * dt;
        a.x += (dx / d) * push * 1.15;
        a.y += (dy / d) * push * 1.35;
      }
    }

    a.x = Math.max(14, Math.min(PIXEL_W - 14, a.x));
    a.y = Math.max(76, Math.min(256, a.y));
  }

  if (removeIds.size > 0) actors = actors.filter(a => !removeIds.has(a.id));
  arrows = arrows.filter(ar => now - ar.startedAt < ar.durationMs + 140);
  slashes = slashes.filter(s => s.until > now);
};

// ---- Cached 16-bit Meadow Background ----

const buildMeadowBg = (seed: number): HTMLCanvasElement => {
  if (bgCache && bgCache.seed === seed) return bgCache.canvas;
  const c = document.createElement('canvas');
  c.width = PIXEL_W;
  c.height = PIXEL_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const skyGrad = ['#233447', '#2d4357', '#3d5869', '#536e78'];
  for (let i = 0; i < 4; i++) { ctx.fillStyle = skyGrad[i]; ctx.fillRect(0, i * 10, PIXEL_W, 10); }
  ctx.fillStyle = '#2c3d3f';
  for (let x = 0; x < PIXEL_W; x += 2) {
    const mh = 12 + Math.round(Math.sin(x * 0.018 + seed) * 7 + Math.cos(x * 0.045) * 4);
    ctx.fillRect(x, 42 - mh, 2, mh);
  }
  ctx.fillStyle = '#384f44';
  for (let x = 0; x < PIXEL_W; x += 2) {
    const mh = 7 + Math.round(Math.sin(x * 0.03 + seed + 2) * 4);
    ctx.fillRect(x, 46 - mh, 2, mh + 4);
  }

  const grass = ['#446635', '#3e5f30', '#4c6f3a', '#39572b'];
  for (let py = 46; py < PIXEL_H; py += 2) {
    for (let px = 0; px < PIXEL_W; px += 2) {
      const n = hash(px >> 2, py >> 2, seed);
      const fine = hash(px >> 1, py >> 1, seed + 13);
      let idx = n < 0.3 ? 0 : n < 0.62 ? 1 : n < 0.88 ? 2 : 3;
      if (fine > 0.83) idx = (idx + 2) & 3;
      ctx.fillStyle = grass[idx];
      ctx.fillRect(px, py, 2, 2);
    }
  }

  for (let px = 0; px < PIXEL_W; px += 2) {
    const wave = Math.round(Math.sin(px * 0.02 + seed) * 4);
    for (let dy = -28; dy <= 28; dy += 2) {
      const d = Math.abs(dy);
      const h = hash(px, 162 + dy, seed + 37);
      if (d > 22 && h > 0.4) continue;
      ctx.fillStyle = d <= 15 ? (h > 0.5 ? '#877250' : '#7b6647') : (h > 0.5 ? '#6c5a3e' : '#585136');
      ctx.fillRect(px, 162 + wave + dy, 2, 2);
    }
  }

  const rock = getRockSprite();
  for (let i = 0; i < 110; i++) {
    const px = Math.floor(hash(i, 11, seed) * (PIXEL_W - 14)) + 7;
    const py = 54 + Math.floor(hash(i, 23, seed) * (PIXEL_H - 66));
    if (i < 12 && Math.abs(py - 162) > 32) ctx.drawImage(rock, px, py);
    else if (i % 5 === 0) { ctx.fillStyle = i % 15 === 0 ? '#ebd96d' : '#e6e8ec'; ctx.fillRect(px, py, 1, 1); }
    else { ctx.fillStyle = '#2e4923'; ctx.fillRect(px, py + 1, 3, 1); ctx.fillStyle = '#5e8444'; ctx.fillRect(px, py, 1, 1); }
  }

  const pine = getTreeSprite('pine');
  const oak = getTreeSprite('oak');
  for (let i = 0; i < 24; i++) {
    const tx = 8 + i * 23 + Math.round((hash(i, 4, seed) - 0.5) * 10);
    ctx.drawImage(i % 2 === 0 ? pine : oak, tx, 38 + (i % 4));
  }

  bgCache = { seed, canvas: c };
  return c;
};

// ---- Split-Screen Vanguard Standoff ----

const drawSplitStandoff = (ctx: CanvasRenderingContext2D, b: GrandBattle, now: number): void => {
  const frame = Math.floor(now / 180);
  const halfW = PIXEL_W / 2;

  const drawBig = (img: HTMLCanvasElement, cx: number, cy: number) => {
    const dw = img.width * 2;
    const dh = img.height * 2;
    ctx.fillStyle = 'rgba(10, 16, 10, 0.45)';
    ctx.fillRect(Math.round(cx - dw * 0.32), Math.round(cy + 1), Math.round(dw * 0.64), 4);
    ctx.drawImage(img, Math.round(cx - dw / 2), Math.round(cy - dh + 4), dw, dh);
  };

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, halfW - 2, PIXEL_H); ctx.clip();
  ctx.drawImage(buildMeadowBg(b.seed), 0, 0);
  ctx.fillStyle = 'rgba(20, 46, 90, 0.16)'; ctx.fillRect(0, 0, halfW, PIXEL_H);
  drawBig(getBannerSprite('player', frame, false, true), 48, 168);
  for (let r = 0; r < 5; r++) {
    drawBig(getUnitSprite('infantry', 'player', (frame + r) % 2 === 0 ? 'march0' : 'march1', false, true), 120 + (r % 2) * 14, 88 + r * 36);
    drawBig(getUnitSprite('infantry', 'player', 'march0', false, false), 168 + (r % 2) * 10, 96 + r * 34);
  }
  drawBig(getCommanderSprite('player', (frame % 4 === 0) ? 'attack1' : 'idle', false), 216, 166);
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.rect(halfW + 2, 0, halfW - 2, PIXEL_H); ctx.clip();
  ctx.drawImage(buildMeadowBg(b.seed + 3), 0, 0);
  ctx.fillStyle = 'rgba(95, 22, 26, 0.18)'; ctx.fillRect(halfW, 0, halfW, PIXEL_H);
  drawBig(getBannerSprite('enemy', frame + 1, true, true), PIXEL_W - 48, 168);
  for (let r = 0; r < 5; r++) {
    drawBig(getUnitSprite('infantry', 'enemy', (frame + r) % 2 === 0 ? 'march0' : 'march1', true, true), PIXEL_W - 120 - (r % 2) * 14, 88 + r * 36);
    drawBig(getUnitSprite('infantry', 'enemy', 'march0', true, false), PIXEL_W - 168 - (r % 2) * 10, 96 + r * 34);
  }
  drawBig(getCommanderSprite('enemy', (frame % 4 === 2) ? 'attack1' : 'idle', true), PIXEL_W - 216, 166);
  ctx.restore();

  ctx.fillStyle = '#0d1015'; ctx.fillRect(halfW - 4, 0, 8, PIXEL_H);
  ctx.fillStyle = '#e6c15a'; ctx.fillRect(halfW - 1, 0, 2, PIXEL_H);
};

// ---- Live Battlefield Renderer ----

const drawLiveBattlefield = (
  ctx: CanvasRenderingContext2D,
  b: GrandBattle,
  phase: GrandPhase,
  phaseElapsedMs: number,
  frozenTime: number,
  liveNow: number,
): void => {
  ctx.drawImage(buildMeadowBg(b.seed), 0, 0);

  const simTime = phase === 'decision' ? frozenTime : liveNow;
  const frame = Math.floor(simTime / 95);
  const bannerFrame = Math.floor(liveNow / 140);
  const frontX = Math.round(PIXEL_W / 2 + b.front * 1.45);

  // Subtle Shield Wall cyan barrier line if active!
  if (b.clashSec < b.playerShieldUntil) {
    ctx.fillStyle = 'rgba(95, 195, 255, 0.24)';
    ctx.fillRect(Math.max(0, frontX - 50), 70, 50, 190);
  }
  if (b.clashSec < b.enemyShieldUntil) {
    ctx.fillStyle = 'rgba(255, 110, 100, 0.2)';
    ctx.fillRect(frontX, 70, 50, 190);
  }

  const drawList: { y: number; draw: () => void }[] = [];

  for (const side of ['player', 'enemy'] as const) {
    const dir = side === 'player' ? 1 : -1;
    const facingLeft = side === 'enemy';
    for (let bi = 0; bi < 2; bi++) {
      const bx = Math.max(24, Math.min(PIXEL_W - 24, frontX - dir * (102 + bi * 14)));
      const by = 112 + bi * 78;
      const bSpr = getBannerSprite(side, bannerFrame + bi, facingLeft, true);
      drawList.push({
        y: by,
        draw: () => {
          ctx.fillStyle = 'rgba(10, 16, 10, 0.42)';
          ctx.fillRect(Math.round(bx - 10), by + 2, 20, 4);
          ctx.drawImage(bSpr, Math.round(bx - bSpr.width), Math.round(by - bSpr.height * 2 + 5), bSpr.width * 2, bSpr.height * 2);
        },
      });
    }
  }

  for (const a of actors) {
    // Retreating units face away from the enemy!
    const facingLeft = a.state === 'retreat' ? a.side === 'player' : a.side === 'enemy';
    const px = Math.round(a.x);
    const py = Math.round(a.y);

    if (a.state === 'dead') {
      const spr = getFallenSprite(a.side, (a.id & 1) === 1);
      drawList.push({
        y: py - 20,
        draw: () => {
          ctx.save();
          ctx.globalAlpha = 0.72;
          ctx.drawImage(spr, px - spr.width, py - spr.height, spr.width * 2, spr.height * 2);
          ctx.restore();
        },
      });
      continue;
    }

    const lunge = a.swingTimer > 0.08 ? (facingLeft ? -5 : 5) : 0;
    const knockY = -Math.round(a.z);
    const flashing = simTime < a.flashUntil;

    drawList.push({
      y: py,
      draw: () => {
        const sw = a.isCommander ? 22 : a.kind === 'cavalry' ? 24 : 15;
        ctx.fillStyle = 'rgba(10, 16, 10, 0.45)';
        ctx.fillRect(Math.round(px - sw / 2), py + 1, sw, 4);

        if (a.isCommander) {
          ctx.strokeStyle = a.side === 'player' ? 'rgba(255, 224, 102, 0.85)' : 'rgba(255, 110, 95, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(px, py + 1, 14, 5, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Dust clouds behind charging cavalry!
        if (a.isCavalryCharge && a.state === 'charge') {
          ctx.fillStyle = 'rgba(225, 208, 166, 0.65)';
          const d = a.side === 'player' ? -1 : 1;
          ctx.fillRect(px + d * 14, py - 2, 8, 5);
        }

        let spr: HTMLCanvasElement;
        if (a.isCommander) {
          const cPose = a.swingTimer > 0.1 ? 'attack0' : a.swingTimer > 0 ? 'attack1' : 'idle';
          spr = getCommanderSprite(a.side, cPose, facingLeft);
        } else {
          const ph = ((frame + a.id) & 1);
          let pose: SpritePose;
          if (a.state === 'knockback' || a.state === 'retreat') pose = ph === 0 ? 'rout0' : 'rout1';
          else if (a.swingTimer > 0) pose = a.swingTimer > 0.1 ? 'attack0' : 'attack1';
          else pose = ph === 0 ? 'march0' : 'march1';
          spr = getUnitSprite(a.kind, a.side, pose, facingLeft, (a.id % 4) === 0);
        }

        const scale = a.isCommander ? 2.0 : 1.55;
        const dw = Math.round(spr.width * scale);
        const dh = Math.round(spr.height * scale);
        ctx.drawImage(spr, Math.round(px + lunge - dw / 2), Math.round(py - dh + 4 + knockY), dw, dh);

        if (flashing) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.fillRect(Math.round(px - 9), Math.round(py - 22 + knockY), 18, 18);
        }
      },
    });
  }

  // REAL Arrows fired from live deployed archers to live enemy soldiers!
  for (const ar of arrows) {
    const f = (simTime - ar.startedAt) / ar.durationMs;
    if (f < 0) continue;
    if (f <= 1) {
      const ax = ar.sx + (ar.tx - ar.sx) * f;
      const ay = ar.sy + (ar.ty - ar.sy) * f - Math.sin(f * Math.PI) * 34;
      const dir = ar.tx >= ar.sx ? 1 : -1;
      drawList.push({
        y: 999,
        draw: () => {
          ctx.fillStyle = ar.side === 'player' ? '#e8f4ff' : '#ffd8cc';
          ctx.fillRect(Math.round(ax - dir * 2), Math.round(ay), 6, 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(ax + (dir > 0 ? 4 : -2)), Math.round(ay), 2, 1);
        },
      });
    } else if (f <= 1.2) {
      drawList.push({
        y: 999,
        draw: () => {
          ctx.fillStyle = '#fff59d';
          ctx.fillRect(Math.round(ar.tx - 2), Math.round(ar.ty - 2), 4, 4);
        },
      });
    }
  }

  drawList.sort((a, z) => a.y - z.y);
  for (const item of drawList) item.draw();

  // Individual weapon slash arcs & sparks
  for (const s of slashes) {
    const sx = Math.round(s.x);
    const sy = Math.round(s.y);
    if (s.kind === 'infantry' || s.kind === 'hero') {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.kind === 'hero' ? 3 : 2;
      ctx.beginPath();
      ctx.arc(sx, sy, s.kind === 'hero' ? 18 : 12, s.dir > 0 ? -0.95 : Math.PI - 0.95, s.dir > 0 ? 0.95 : Math.PI + 0.95);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx - 6, sy, 14, 2);
    }
    ctx.fillStyle = '#ff9800';
    ctx.fillRect(sx - 5, sy, 11, 2);
    ctx.fillRect(sx, sy - 5, 2, 11);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 1, sy - 1, 3, 3);
  }

  // Cavalry impact or Shield Wall deflection burst!
  if (burstFx) {
    const bp = (liveNow - burstFx.startedAt) / burstFx.durationMs;
    if (bp >= 1) {
      burstFx = null;
    } else {
      ctx.save();
      ctx.strokeStyle = burstFx.color;
      ctx.lineWidth = Math.max(2, Math.round(7 * (1 - bp)));
      ctx.globalAlpha = 1 - bp;
      ctx.beginPath();
      ctx.arc(burstFx.x, burstFx.y, 12 + bp * 110, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (phase === 'charge' && phaseElapsedMs > 1300) {
    ctx.fillStyle = `rgba(255, 248, 220, ${Math.min(0.7, (phaseElapsedMs - 1300) / 250)})`;
    ctx.fillRect(0, 0, PIXEL_W, PIXEL_H);
  }
  if (phase === 'decision') {
    ctx.fillStyle = 'rgba(8, 12, 18, 0.4)';
    ctx.fillRect(0, 0, PIXEL_W, PIXEL_H);
  }
};

// ---- Trickcal-Style Squishy SD Illustrated Cut-in Overlay ----

const drawIllustratedCutin = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  b: GrandBattle,
  elapsed: number,
): void => {
  const out = b.lastOutcome;
  if (!out?.cutinType) return;

  const p = Math.min(1, elapsed / 1300);
  const open = p < 0.1 ? p / 0.1 : p > 0.88 ? (1 - p) / 0.12 : 1;
  const stripH = Math.round(h * 0.48 * open);
  const stripY = Math.round((h - stripH) / 2);
  const meta = DEPLOY_META[out.cutinType];

  ctx.save();
  ctx.fillStyle = `rgba(5, 8, 12, ${0.72 * open})`;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.rect(0, stripY, w, stripH);
  ctx.clip();

  const img = cutinImgs[out.cutinType];
  if (img && img.complete && img.naturalWidth > 0) {
    const zoom = 1.05 + p * 0.12;
    const baseScale = Math.max(w / img.naturalWidth, stripH / img.naturalHeight) * zoom;
    const iw = img.naturalWidth * baseScale;
    const ih = img.naturalHeight * baseScale;
    const panDir = out.cutinSide === 'enemy' ? -1 : 1;
    const ix = (w - iw) / 2 + (p - 0.5) * 36 * dpr * panDir;
    const iy = stripY + (stripH - ih) / 2;

    if (out.cutinSide === 'enemy') {
      ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1);
      ctx.drawImage(img, w - ix - iw, iy, iw, ih);
      ctx.restore();
    } else {
      ctx.drawImage(img, ix, iy, iw, ih);
    }
    const grad = ctx.createLinearGradient(0, stripY, 0, stripY + stripH);
    grad.addColorStop(0, 'rgba(6, 10, 16, 0.52)');
    grad.addColorStop(0.5, 'rgba(6, 10, 16, 0.05)');
    grad.addColorStop(1, 'rgba(6, 10, 16, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, stripY, w, stripH);
  } else {
    ctx.fillStyle = '#141d29';
    ctx.fillRect(0, stripY, w, stripH);
  }

  if (p < 0.16) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.16 - p) * 3.8})`;
    ctx.fillRect(0, stripY, w, stripH);
  }
  ctx.restore();

  ctx.fillStyle = meta.color;
  ctx.fillRect(0, stripY, w, Math.round(3 * dpr));
  ctx.fillRect(0, stripY + stripH - Math.round(3 * dpr), w, Math.round(3 * dpr));

  ctx.save();
  ctx.globalAlpha = open;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(30 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.lineWidth = 6 * dpr;
  ctx.strokeStyle = '#090c10';
  ctx.strokeText(`${meta.name}!`, w / 2, stripY + 34 * dpr);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${meta.name}!`, w / 2, stripY + 34 * dpr);

  const quote = `${out.cutinSpeaker}: "${out.cutinLine}"`;
  const qFont = Math.round(15 * dpr);
  ctx.font = `700 ${qFont}px "Pretendard", "Malgun Gothic", sans-serif`;
  const qw = ctx.measureText(quote).width + 32 * dpr;
  const qh = 34 * dpr;
  const qy = stripY + stripH - qh - 14 * dpr;
  ctx.fillStyle = 'rgba(10, 14, 20, 0.9)';
  ctx.fillRect(Math.round(w / 2 - qw / 2), Math.round(qy), Math.round(qw), Math.round(qh));
  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 2 * dpr;
  ctx.strokeRect(Math.round(w / 2 - qw / 2), Math.round(qy), Math.round(qw), Math.round(qh));
  ctx.fillStyle = '#f2ecd8';
  ctx.fillText(quote, w / 2, qy + qh / 2);
  ctx.restore();
};

/** Finds the densest cluster of live fighting soldiers so the camera naturally follows the thickest action! */
const densestClusterPoint = (): { x: number; y: number } | null => {
  const live = actors.filter(a => !a.isDeployedArcher && a.state !== 'dead' && a.state !== 'retreat');
  if (live.length === 0) return null;
  let bestX = PIXEL_W / 2;
  let bestY = 162;
  let bestScore = -1;
  for (let i = 0; i < live.length; i += 2) {
    const a = live[i];
    let score = 0;
    for (const o of live) {
      const d = Math.hypot(o.x - a.x, o.y - a.y);
      if (d < 58) score += (o.side !== a.side ? 1.6 : 1.0);
    }
    if (score > bestScore) {
      bestScore = score;
      bestX = a.x;
      bestY = a.y;
    }
  }
  return { x: bestX, y: bestY };
};

// ---- Main Public Draw ----

export const drawGrandStage = (
  b: GrandBattle,
  phase: GrandPhase,
  phaseStartedAt: number,
  frozenTime: number,
): void => {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  loadCutinArt();

  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

  const pctx = ensureBuffer();
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - (simLastNow || now)) / 1000));
  simLastNow = now;
  const elapsed = now - phaseStartedAt;

  if (b.seed !== simBattleSeed || (phase === 'charge' && simPrevPhase === 'split_standoff')) {
    simBattleSeed = b.seed;
    spawnBasicInfantryArmies(b);
    camX = PIXEL_W / 2;
    camY = 162;
    camZoom = 1.0;
  }
  simPrevPhase = phase;

  if (phase === 'charge' || phase === 'clash') {
    stepSoldierPhysics(b, phase, dt, now);
  }

  // Dynamic Camera: tracks charging Cavalry from left edge -> impact, otherwise sweeps the scramble!
  const frontX = PIXEL_W / 2 + b.front * 1.45;
  let targetCamX = PIXEL_W / 2;
  let targetCamY = 162;
  let targetZoom = 1.0;

  if (phase === 'charge') {
    targetCamX = PIXEL_W / 2;
    targetCamY = 162;
    targetZoom = 1.0 + Math.min(1, elapsed / 1500) * 0.14;
  } else if (phase === 'clash') {
    const chargingCav = actors.filter(a => a.side === 'player' && a.isCavalryCharge && a.state === 'charge');
    if (cavCamState === 'tracking' && chargingCav.length > 0) {
      targetCamX = Math.max(...chargingCav.map(r => r.x)) + 26;
      targetCamY = chargingCav.reduce((s, r) => s + r.y, 0) / chargingCav.length;
      targetZoom = 1.44;
    } else if (cavCamState === 'impact' && now - cavImpactAt < 800) {
      targetCamX = burstFx?.x ?? frontX;
      targetCamY = 162;
      targetZoom = 1.48;
    } else {
      if (cavCamState !== 'idle') cavCamState = 'idle';
      // Follow the densest active cluster of fighting soldiers!
      const cluster = densestClusterPoint();
      targetCamX = cluster ? cluster.x : frontX;
      targetCamY = cluster ? Math.max(118, Math.min(206, cluster.y)) : 162;
      targetZoom = 1.24;
    }
  } else if (phase === 'decision') {
    const cluster = densestClusterPoint();
    targetCamX = cluster ? cluster.x : frontX;
    targetCamY = cluster ? Math.max(124, Math.min(198, cluster.y)) : 166;
    targetZoom = 1.08;
  }

  const lerp = Math.min(1, dt * (cavCamState === 'tracking' ? 8.5 : 2.6));
  camX += (targetCamX - camX) * lerp;
  camY += (targetCamY - camY) * lerp;
  camZoom += (targetZoom - camZoom) * lerp;

  if (phase === 'split_standoff') {
    drawSplitStandoff(pctx, b, now);
    camX = PIXEL_W / 2; camY = PIXEL_H / 2; camZoom = 1.0;
  } else {
    drawLiveBattlefield(pctx, b, phase, elapsed, frozenTime, now);
  }

  let dx = 0;
  let dy = 0;
  if ((phase === 'charge' && elapsed > 1250) || (burstFx && now - burstFx.startedAt < 420)) {
    dx = Math.round(Math.sin(now * 0.14) * 7 * dpr);
    dy = Math.round(Math.cos(now * 0.19) * 5 * dpr);
  }

  const srcW = PIXEL_W / camZoom;
  const srcH = PIXEL_H / camZoom;
  const sx = Math.max(0, Math.min(PIXEL_W - srcW, camX - srcW / 2));
  const sy = Math.max(0, Math.min(PIXEL_H - srcH, camY - srcH / 2));

  const cover = Math.max(w / srcW, h / srcH);
  const dw = Math.round(srcW * cover);
  const dh = Math.round(srcH * cover);
  const ox = Math.floor((w - dw) / 2);
  const oy = Math.floor((h - dh) / 2);

  ctx.fillStyle = '#0d1115';
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (pixelCanvas) ctx.drawImage(pixelCanvas, sx, sy, srcW, srcH, ox + dx, oy + dy, dw, dh);
  ctx.restore();

  // Simultaneous Deployment Reveal (Left VS Right)
  const out = b.lastOutcome;
  if (phase === 'reveal' && out) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 11, 16, 0.72)';
    ctx.fillRect(0, 0, w, h);
    const cy = h * 0.45;
    const cardW = Math.min(240 * dpr, Math.round(w * 0.28));
    const cardH = Math.min(126 * dpr, Math.round(h * 0.25));
    const pM = out.playerDeploy !== 'none' ? DEPLOY_META[out.playerDeploy] : null;
    const eM = out.enemyDeploy !== 'none' ? DEPLOY_META[out.enemyDeploy] : null;

    const drawBox = (x: number, label: string, name: string, sub: string, col: string, blocked: boolean) => {
      ctx.fillStyle = blocked ? 'rgba(30, 18, 20, 0.92)' : 'rgba(18, 24, 32, 0.96)';
      ctx.fillRect(x, cy - cardH / 2, cardW, cardH);
      ctx.strokeStyle = blocked ? '#666' : col;
      ctx.lineWidth = (blocked ? 2 : 3) * dpr;
      ctx.strokeRect(x, cy - cardH / 2, cardW, cardH);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `600 ${Math.round(12 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
      ctx.fillStyle = '#a9a492'; ctx.fillText(label, x + cardW / 2, cy - cardH * 0.28);
      ctx.font = `800 ${Math.round(20 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
      ctx.fillStyle = blocked ? '#888' : '#ffffff'; ctx.fillText(name, x + cardW / 2, cy);
      ctx.font = `700 ${Math.round(12 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
      ctx.fillStyle = blocked ? '#ff8a80' : col;
      ctx.fillText(blocked ? '💥 수비에 막혀 패퇴!' : sub, x + cardW / 2, cy + cardH * 0.28);
    };

    drawBox(w * 0.14, '아군 투입', pM ? `${pM.glyph} ${pM.name}` : '⚔ 전선 유지', pM ? pM.stamina : '대기', pM?.color ?? '#8fa2b8', out.cavalryBlocked === 'player');
    drawBox(w * 0.86 - cardW, `${b.enemyName} 투입`, eM ? `${eM.glyph} ${eM.name}` : '⚔ 전선 유지', eM ? eM.stamina : '대기', eM?.color ?? '#8fa2b8', out.cavalryBlocked === 'enemy');

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(26 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.lineWidth = 5 * dpr; ctx.strokeStyle = '#0c0f14';
    const mid = out.cavalryBlocked === 'enemy' ? '🛡 기병 저지!' : out.cavalryBlocked === 'player' ? '💥 돌격 실패!' : 'VS';
    ctx.strokeText(mid, w / 2, cy);
    ctx.fillStyle = out.cavalryBlocked === 'enemy' ? '#ffe066' : out.cavalryBlocked === 'player' ? '#ff6b5a' : '#e9e3d4';
    ctx.fillText(mid, w / 2, cy);
    ctx.restore();
  }

  if (phase === 'cutin') {
    drawIllustratedCutin(ctx, w, h, dpr, b, elapsed);
  }
};

export const grandStage = (draw: () => void): Stage => ({
  key: 'grand',
  html: '<canvas class="arena-canvas" aria-label="대군단 전장"></canvas>',
  mount(el) {
    canvas = el.querySelector('canvas');
    draw();
  },
  update() { draw(); },
  unmount() { canvas = null; },
});
