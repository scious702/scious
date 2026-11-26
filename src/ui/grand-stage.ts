// Full-Screen 16-bit Pixel Art Grand Battlefield (Large-Scale Legion Overhaul):
// - 640x360 retro pixel buffer with Y-axis perspective scaling & 3-echelon deep ranks (전위·중위·후위)
//   so battles keep thick multi-layered formations instead of collapsing into a thin single line.
// - Distant horizon reserve silhouettes + regimental banner forest (6 banners/side) for massive army scale.
// - Spatial-grid neighbor physics supporting ~180–220 live animated soldiers at 60fps.
// - Frontline dust haze, synchronized archer arrow-rain volleys, and deep cavalry wedge charges.
import {
  DEPLOY_META,
  getBattleFormationMeta,
  type DeployCardId,
  type FormationShape,
  type GrandBattle,
  type GrandPhase,
  type GrandTerrainId,
} from '../arena/grand-battle.ts';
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

const PIXEL_W = 640;
const PIXEL_H = 360;
const FIELD_TOP = 92;
const FIELD_BOT = 318;
const FIELD_MID_Y = 202;

let canvas: HTMLCanvasElement | null = null;
let pixelCanvas: HTMLCanvasElement | null = null;
let pixelCtx: CanvasRenderingContext2D | null = null;
let bgCache: { seed: number; terrainId: GrandTerrainId; canvas: HTMLCanvasElement } | null = null;

// ---- Preloaded Generic Crayon-Chibi Cut-ins & Commander Portrait Cache ----
const CUTIN_SRCS: Record<DeployCardId, string> = {
  infantry: '/assets/cutins/cutin_phalanx.jpg?v=sd4',
  cavalry: '/assets/cutins/cutin_charge.jpg?v=sd4',
  archer: '/assets/cutins/cutin_volley.jpg?v=sd4',
};
const cutinImgs: Partial<Record<DeployCardId, HTMLImageElement>> = {};
const portraitCache = new Map<string, HTMLImageElement>();

const loadCutinArt = (b: GrandBattle): void => {
  if (typeof Image === 'undefined') return;
  for (const [k, src] of Object.entries(CUTIN_SRCS) as [DeployCardId, string][]) {
    if (cutinImgs[k]) continue;
    const img = new Image();
    img.src = src;
    cutinImgs[k] = img;
  }
  for (const src of [b.playerPortraitSrc, b.enemyPortraitSrc]) {
    if (!src || portraitCache.has(src)) continue;
    const img = new Image();
    img.src = src;
    portraitCache.set(src, img);
  }
};

// ---- Individual SD Soldier Actors, Volleys, Dust & Battlefield Aftermath ----

type EchelonRank = 0 | 1 | 2;

interface SoldierActor {
  id: number;
  side: 'player' | 'enemy';
  kind: UnitKind;
  rank: EchelonRank;
  isCommander: boolean;
  isDeployedArcher: boolean;
  isCavalryCharge: boolean;
  isShieldWall?: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  laneY: number;
  rankDepth: number;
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
  arcH: number;
  startedAt: number;
  durationMs: number;
  side: 'player' | 'enemy';
}

interface StuckArrow {
  x: number;
  y: number;
  dir: number;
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

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  bornAt: number;
  lifeMs: number;
  alpha: number;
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
let stuckArrows: StuckArrow[] = [];
let slashes: SlashFx[] = [];
let dustPuffs: DustPuff[] = [];
let burstFx: ImpactBurstFx | null = null;
let cavCamState: 'idle' | 'tracking' | 'impact' = 'idle';
let cavImpactAt = 0;
let cavBreakthroughBurstAt: Record<'player' | 'enemy', number> = { player: 0, enemy: 0 };
let shieldLockAt: Record<'player' | 'enemy', number> = { player: 0, enemy: 0 };
let clashDustCd = 0;
let volleyWaveTimer: Record<'player' | 'enemy', number> = { player: 0, enemy: 0 };
let camX = PIXEL_W / 2;
let camY = FIELD_MID_Y;
let camZoom = 1.0;

const hash = (x: number, y: number, seed = 77): number => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** Subtle Y-axis perspective scale: distant back-line troops look smaller, foreground larger. */
const depthScale = (y: number): number => {
  const t = Math.max(0, Math.min(1, (y - FIELD_TOP) / (FIELD_BOT - FIELD_TOP)));
  return 0.78 + t * 0.4;
};

/** Formation horizontal contour offset (positive = pushed forward toward center) for ny in [-1..1]. */
const formationContour = (shape: FormationShape, ny: number): number => {
  const a = Math.abs(ny);
  if (shape === 'wedge') return (1 - a) * 58 - 18;
  if (shape === 'wings') return a * 54 - 22;
  if (shape === 'ring') return Math.sqrt(Math.max(0, 1 - a * a)) * 28 - 10;
  return (1 - a * a) * 10;
};

const frontLineX = (b: GrandBattle): number => Math.round(PIXEL_W / 2 + b.front * 1.85);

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

const emitDust = (
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  lifeMs: number,
  alpha: number,
  now: number,
): void => {
  if (dustPuffs.length > 90) dustPuffs.shift();
  dustPuffs.push({ x, y, vx, vy, size, bornAt: now, lifeMs, alpha });
};

/** Desired live infantry/spear troop count scaled smoothly by remaining army men (56..96 per side). */
const desiredSideArmyCount = (men: number, maxMen: number): number => {
  const ratio = Math.max(0, Math.min(1, men / Math.max(1, maxMen)));
  const scaleBonus = Math.min(16, Math.round(Math.sqrt(Math.max(0, men)) * 0.22));
  return Math.max(24, Math.min(104, Math.round(80 * (0.28 + 0.72 * ratio)) + scaleBonus));
};

const spawnBasicInfantryArmies = (b: GrandBattle): void => {
  actors = [];
  arrows = [];
  stuckArrows = [];
  slashes = [];
  dustPuffs = [];
  burstFx = null;
  lastOutcomeHandled = null;
  cavCamState = 'idle';
  cavImpactAt = 0;
  cavBreakthroughBurstAt = { player: 0, enemy: 0 };
  shieldLockAt = { player: 0, enemy: 0 };
  clashDustCd = 0;
  volleyWaveTimer = { player: 0, enemy: 0 };
  nextActorId = 1;

  for (const side of ['player', 'enemy'] as const) {
    const isP = side === 'player';
    const dir = isP ? 1 : -1;
    const men = isP ? b.playerMen : b.enemyMen;
    const maxMen = isP ? b.playerMax : b.enemyMax;
    const totalTroops = desiredSideArmyCount(men, maxMen);
    const shape: FormationShape = getBattleFormationMeta(isP ? b.playerFormationId : b.enemyFormationId).shape;
    const baseRearX = isP ? 56 : PIXEL_W - 56;

    // 1 Hero Commander stationed in the protected 3rd echelon heart of the formation
    const cmdOffset = shape === 'ring' ? 92 : shape === 'wedge' ? 76 : shape === 'wings' ? 62 : 70;
    actors.push({
      id: nextActorId++,
      side,
      kind: 'infantry',
      rank: 2,
      isCommander: true,
      isDeployedArcher: false,
      isCavalryCharge: false,
      x: baseRearX + dir * cmdOffset,
      y: FIELD_MID_Y,
      z: 0, vx: 0, vy: 0, vz: 0,
      laneY: FIELD_MID_Y,
      rankDepth: 42,
      speedMul: 1.0,
      flankBias: 0,
      hp: 26,
      state: 'charge',
      targetId: null,
      swingCd: 0.25,
      swingTimer: 0,
      flashUntil: 0,
      seed: nextActorId * 19,
    });

    // Multi-rank deep legion: 6 columns (deep front-to-back) x ~15 rows across full battlefield depth!
    const cols = 6;
    const rows = Math.max(10, Math.ceil(totalTroops / cols));
    let spawned = 0;

    for (let r = 0; r < rows && spawned < totalTroops; r++) {
      const ny = rows > 1 ? (r / (rows - 1)) * 2 - 1 : 0; // -1 (top) .. +1 (bottom)
      for (let c = 0; c < cols && spawned < totalTroops; c++) {
        spawned++;
        // Rank 0 (cols 0-1): Vanguard sword & shield; Rank 1 (cols 2-3): 2nd-line pikemen/support; Rank 2 (cols 4-5): Deep reserve
        const rank: EchelonRank = c <= 1 ? 0 : c <= 3 ? 1 : 2;
        const kind: UnitKind =
          rank === 1 ? (hash(r, c, b.seed + 5) < 0.72 ? 'spear' : 'infantry')
            : rank === 2 ? (hash(r, c, b.seed + 9) < 0.45 ? 'spear' : 'infantry')
              : (hash(r, c, b.seed + 13) < 0.22 ? 'spear' : 'infantry');

        const jitterX = (hash(spawned, 1, b.seed) - 0.5) * 11;
        const jitterY = (hash(spawned, 2, b.seed) - 0.5) * 11;
        let x: number;
        let y: number;
        let rankDepth: number;

        if (shape === 'ring') {
          const angle = ((spawned - 1) / totalTroops) * Math.PI * 2 + (c % 2) * 0.14;
          const ringRx = rank === 0 ? 58 : rank === 1 ? 40 : 22;
          const ringRy = rank === 0 ? 96 : rank === 1 ? 68 : 38;
          const cx = baseRearX + dir * 104;
          x = cx + Math.cos(angle) * ringRx + jitterX * 0.6;
          y = FIELD_MID_Y + Math.sin(angle) * ringRy + jitterY * 0.6;
          rankDepth = rank === 0 ? 5 : rank === 1 ? 18 + (c - 2) * 9 : 34 + (c - 4) * 12;
        } else {
          const contour = formationContour(shape, ny);
          const colStep = 14.5;
          const startAdvance = 146;
          x = baseRearX + dir * (startAdvance + contour - c * colStep) + jitterX;
          const spreadTop = shape === 'wedge' ? FIELD_TOP + 12 : shape === 'wings' ? FIELD_TOP - 2 : FIELD_TOP + 4;
          const spreadBot = shape === 'wedge' ? FIELD_BOT - 12 : shape === 'wings' ? FIELD_BOT + 2 : FIELD_BOT - 4;
          y = spreadTop + (r / Math.max(1, rows - 1)) * (spreadBot - spreadTop) + jitterY;
          rankDepth = rank === 0 ? 4 + c * 6 : rank === 1 ? 16 + (c - 2) * 10 : 34 + (c - 4) * 12;
        }

        const clampedY = Math.max(FIELD_TOP, Math.min(FIELD_BOT, y));
        actors.push({
          id: nextActorId++,
          side,
          kind,
          rank,
          isCommander: false,
          isDeployedArcher: false,
          isCavalryCharge: false,
          x: Math.max(18, Math.min(PIXEL_W - 18, x)),
          y: clampedY,
          z: 0, vx: 0, vy: 0, vz: 0,
          laneY: clampedY,
          rankDepth,
          speedMul: 0.86 + hash(spawned, 17, b.seed) * 0.3,
          flankBias: ny,
          hp: rank === 0 ? 4 : 3 + (spawned % 2),
          state: 'charge',
          targetId: null,
          swingCd: 0.18 + (spawned % 6) * 0.1,
          swingTimer: 0,
          flashUntil: 0,
          seed: spawned * 31 + (isP ? 1 : 99),
        });
      }
    }
  }
};

const spawnDeployedUnit = (b: GrandBattle, side: 'player' | 'enemy', unit: DeployCardId): void => {
  const isP = side === 'player';
  const dir = isP ? 1 : -1;
  const edge = isP ? 16 : PIXEL_W - 16;
  const fX = frontLineX(b);

  if (unit === 'infantry') {
    // 24-man heavy shield-and-spear vanguard surging out from behind the 3rd echelon
    // to snap into a braced Shield Wall right at the frontline (~0.28s) BEFORE enemy cavalry arrives!
    shieldLockAt[side] = 0;
    const rowsPerCol = [10, 8, 6];
    for (let col = 0; col < 3; col++) {
      const count = rowsPerCol[col];
      for (let row = 0; row < count; row++) {
        const laneY = FIELD_TOP + 8 + (row / Math.max(1, count - 1)) * (FIELD_BOT - FIELD_TOP - 16)
          + (hash(row + col * 11, 3, b.seed) - 0.5) * 5;
        const startX = Math.max(12, Math.min(PIXEL_W - 12, fX - dir * (56 + col * 13)));
        const clampedY = Math.max(FIELD_TOP, Math.min(FIELD_BOT, laneY));
        actors.push({
          id: nextActorId++,
          side,
          kind: col === 0 ? 'infantry' : 'spear',
          rank: col <= 1 ? 0 : 1,
          isCommander: false,
          isDeployedArcher: false,
          isCavalryCharge: false,
          isShieldWall: true,
          x: startX,
          y: clampedY,
          z: 0, vx: 0, vy: 0, vz: 0,
          laneY: clampedY,
          rankDepth: col === 0 ? 4 : col === 1 ? 11 : 20,
          speedMul: 1.15,
          flankBias: (row / Math.max(1, count - 1) - 0.5) * 0.8,
          hp: 6,
          state: 'fight',
          targetId: null,
          swingCd: 0.16,
          swingTimer: 0,
          flashUntil: 0,
          seed: nextActorId * 13,
        });
      }
    }
  } else if (unit === 'archer') {
    // 18 hooded archers in 2 disciplined rows who loose synchronized arrow-rain volleys!
    volleyWaveTimer[side] = 0.22;
    for (let i = 0; i < 18; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const laneY = FIELD_TOP + 12 + (row / 8) * (FIELD_BOT - FIELD_TOP - 24) + (hash(i, 7, b.seed) - 0.5) * 7;
      actors.push({
        id: nextActorId++,
        side,
        kind: 'archer',
        rank: 2,
        isCommander: false,
        isDeployedArcher: true,
        isCavalryCharge: false,
        x: edge - dir * col * 16,
        y: Math.max(FIELD_TOP, Math.min(FIELD_BOT, laneY)),
        z: 0, vx: 0, vy: 0, vz: 0,
        laneY: Math.max(FIELD_TOP, Math.min(FIELD_BOT, laneY)),
        rankDepth: 96 + col * 18,
        speedMul: 1.05,
        flankBias: 0,
        hp: 2,
        state: 'fight',
        targetId: null,
        swingCd: 0.3,
        swingTimer: 0,
        flashUntil: 0,
        seed: nextActorId * 19,
      });
    }
  } else if (unit === 'cavalry') {
    // 22 armored horsemen in a deep arrowhead wedge with guaranteed dramatic runway (~245px)
    // so counter-deployed shield walls visually lock into place well before impact!
    const cavEdge = isP ? Math.min(12, fX - 248) : Math.max(PIXEL_W - 12, fX + 248);
    const wedgeRows = 7;
    for (let i = 0; i < 22; i++) {
      const row = i % wedgeRows;
      const col = Math.floor(i / wedgeRows);
      const ny = (row - (wedgeRows - 1) / 2) / ((wedgeRows - 1) / 2);
      const tipAdv = (1 - Math.abs(ny)) * 34;
      const laneY = FIELD_MID_Y + ny * 92 + (col % 2) * 7;
      actors.push({
        id: nextActorId++,
        side,
        kind: 'cavalry',
        rank: 0,
        isCommander: false,
        isDeployedArcher: false,
        isCavalryCharge: true,
        x: cavEdge + dir * (tipAdv - col * 20 + 20),
        y: Math.max(FIELD_TOP + 6, Math.min(FIELD_BOT - 6, laneY)),
        z: 0, vx: 0, vy: 0, vz: 0,
        laneY: Math.max(FIELD_TOP + 6, Math.min(FIELD_BOT - 6, laneY)),
        rankDepth: 6,
        speedMul: 1.38,
        flankBias: ny * 0.4,
        hp: 5,
        state: 'charge',
        targetId: null,
        swingCd: 0.14,
        swingTimer: 0,
        flashUntil: 0,
        seed: nextActorId * 23,
      });
    }
    cavBreakthroughBurstAt[side] = 0;
    if (isP) {
      cavCamState = 'tracking';
      camX = 110;
      camY = FIELD_MID_Y;
      camZoom = 1.24;
    }
  }
};

// ---- Fast Spatial Grid for 200+ Live Soldiers at 60fps ----
const CELL_SIZE = 24;
const GRID_COLS = Math.ceil(PIXEL_W / CELL_SIZE) + 1;
const GRID_ROWS = Math.ceil(PIXEL_H / CELL_SIZE) + 1;

const buildSpatialGrid = (list: SoldierActor[]): Map<number, SoldierActor[]> => {
  const grid = new Map<number, SoldierActor[]>();
  for (const a of list) {
    if (a.state === 'dead' || a.state === 'knockback' || a.state === 'retreat') continue;
    const gx = Math.max(0, Math.min(GRID_COLS - 1, (a.x / CELL_SIZE) | 0));
    const gy = Math.max(0, Math.min(GRID_ROWS - 1, (a.y / CELL_SIZE) | 0));
    const key = gy * GRID_COLS + gx;
    let bucket = grid.get(key);
    if (!bucket) { bucket = []; grid.set(key, bucket); }
    bucket.push(a);
  }
  return grid;
};

const stepSoldierPhysics = (b: GrandBattle, phase: GrandPhase, dt: number, now: number): void => {
  // Spawn newly deployed units once per decision outcome when clash resumes!
  if (phase === 'clash' && b.lastOutcome && b.lastOutcome !== lastOutcomeHandled) {
    lastOutcomeHandled = b.lastOutcome;
    if (b.lastOutcome.playerDeploy !== 'none') spawnDeployedUnit(b, 'player', b.lastOutcome.playerDeploy);
    if (b.lastOutcome.enemyDeploy !== 'none') spawnDeployedUnit(b, 'enemy', b.lastOutcome.enemyDeploy);
  }

  const fX = frontLineX(b);
  const pShape: FormationShape = getBattleFormationMeta(b.playerFormationId).shape;
  const eShape: FormationShape = getBattleFormationMeta(b.enemyFormationId).shape;

  // Replenish reserve squads marching in from rear edges + promote 2nd/3rd echelon into gaps!
  if (phase === 'clash') {
    for (const side of ['player', 'enemy'] as const) {
      const men = side === 'player' ? b.playerMen : b.enemyMen;
      const maxMen = side === 'player' ? b.playerMax : b.enemyMax;
      const desired = desiredSideArmyCount(men, maxMen);
      const activeLine = actors.filter(
        a => a.side === side && !a.isCommander && !a.isDeployedArcher && a.kind !== 'cavalry'
          && a.state !== 'dead' && a.state !== 'knockback' && a.state !== 'retreat',
      );

      // Promote Rank 1 -> Rank 0 and Rank 2 -> Rank 1 so the front line stays continuously thick!
      const r0 = activeLine.filter(a => a.rank === 0);
      const r1 = activeLine.filter(a => a.rank === 1);
      const r2 = activeLine.filter(a => a.rank === 2);
      const targetR0 = Math.round(activeLine.length * 0.42);
      const targetR1 = Math.round(activeLine.length * 0.36);

      if (r0.length < targetR0 && r1.length > 0) {
        const promo = r1[0];
        promo.rank = 0;
        promo.rankDepth = 4 + (promo.id % 2) * 6;
      }
      if (r1.length < targetR1 && r2.length > 0) {
        const promo = r2[0];
        promo.rank = 1;
        promo.rankDepth = 16 + (promo.id % 2) * 10;
      }

      // March in fresh reserve reinforcements in mini-squads of up to 3 when under desired count
      if (activeLine.length < desired && men > 120) {
        const isP = side === 'player';
        const batch = Math.min(3, desired - activeLine.length);
        for (let bi = 0; bi < batch; bi++) {
          const id = nextActorId++;
          const laneY = FIELD_TOP + 8 + hash(id, Math.floor(now * 0.02) + bi, b.seed) * (FIELD_BOT - FIELD_TOP - 16);
          const rank: EchelonRank = r0.length < targetR0 - 6 ? 1 : 2;
          actors.push({
            id,
            side,
            kind: (id % 3 === 0) ? 'spear' : 'infantry',
            rank,
            isCommander: false,
            isDeployedArcher: false,
            isCavalryCharge: false,
            x: isP ? 10 + bi * 7 : PIXEL_W - 10 - bi * 7,
            y: laneY,
            z: 0, vx: 0, vy: 0, vz: 0,
            laneY,
            rankDepth: rank === 1 ? 18 + (id % 2) * 9 : 34 + (id % 3) * 10,
            speedMul: 0.92 + hash(id, 7, b.seed) * 0.24,
            flankBias: ((laneY - FIELD_MID_Y) / 110),
            hp: 3 + (id % 2),
            state: 'fight',
            targetId: null,
            swingCd: 0.24,
            swingTimer: 0,
            flashUntil: 0,
            seed: id * 17,
          });
        }
      }
    }

    // Keep up to 90 fallen soldiers on the field so prolonged clashes feel monumental
    const dead = actors.filter(a => a.state === 'dead');
    if (dead.length > 90) {
      const dropIds = new Set(dead.slice(0, dead.length - 90).map(d => d.id));
      actors = actors.filter(a => !dropIds.has(a.id));
    }

    // Synchronized Arrow-Rain Volleys from live deployed archers!
    for (const side of ['player', 'enemy'] as const) {
      const activeUntil = side === 'player' ? b.playerArchersUntil : b.enemyArchersUntil;
      if (b.clashSec >= activeUntil) continue;
      const archers = actors.filter(a => a.side === side && a.isDeployedArcher && a.state === 'fight');
      if (archers.length === 0) continue;
      volleyWaveTimer[side] -= dt;
      if (volleyWaveTimer[side] <= 0) {
        const foes = actors.filter(
          o => o.side !== side && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat',
        );
        if (foes.length > 0) {
          const dir = side === 'player' ? 1 : -1;
          for (let i = 0; i < archers.length; i++) {
            const ar = archers[i];
            ar.swingTimer = 0.26;
            // Each archer fires 1–2 arrows staggered by a few ms so the sky fills with a real volley!
            const shots = i % 3 === 0 ? 2 : 1;
            for (let s = 0; s < shots; s++) {
              const pick = foes[Math.floor(hash(ar.id + s * 7, Math.floor(now * 0.03) + i, b.seed) * foes.length) % foes.length];
              const scatterX = (hash(ar.id, s + 31, b.seed) - 0.5) * 34;
              const scatterY = (hash(ar.id, s + 53, b.seed) - 0.5) * 24;
              const tx = Math.max(24, Math.min(PIXEL_W - 24, pick.x + scatterX));
              const ty = Math.max(FIELD_TOP, Math.min(FIELD_BOT, pick.y + scatterY));
              const dist = Math.hypot(tx - ar.x, ty - ar.y);
              arrows.push({
                sx: ar.x + dir * 5,
                sy: ar.y - 12,
                tx,
                ty: ty - 6,
                arcH: 34 + Math.min(36, dist * 0.14) + (s * 8),
                startedAt: now + (i % 5) * 24 + s * 45,
                durationMs: 520 + Math.round(dist * 0.95),
                side,
              });
            }
          }
          volleyWaveTimer[side] = 1.05;
        }
      }
    }

    // Continuous frontline battle dust rising from the contested melee seam
    clashDustCd -= dt;
    if (clashDustCd <= 0) {
      clashDustCd = 0.09;
      for (let k = 0; k < 2; k++) {
        const dy = FIELD_TOP + 14 + hash(Math.floor(now * 0.1) + k, 13, b.seed) * (FIELD_BOT - FIELD_TOP - 28);
        const dx = fX + (hash(Math.floor(now * 0.1) + k, 29, b.seed) - 0.5) * 76;
        emitDust(
          dx,
          dy,
          (hash(k, Math.floor(now), b.seed) - 0.5) * 14,
          -9 - hash(k, Math.floor(now) + 3, b.seed) * 10,
          7 + hash(k, Math.floor(now) + 7, b.seed) * 9,
          750 + Math.round(hash(k, Math.floor(now) + 11, b.seed) * 450),
          0.34,
          now,
        );
      }
    }
  }

  const grid = buildSpatialGrid(actors);
  const removeIds = new Set<number>();

  for (const a of actors) {
    if (a.state === 'dead') continue;
    const isP = a.side === 'player';
    const dir = isP ? 1 : -1;
    const shape = isP ? pShape : eShape;

    // Retreating archers withdraw rearward; deflected cavalry wheel UP/DOWN in wide flanking arcs!
    if (a.state === 'retreat') {
      if (a.kind === 'cavalry') {
        if (a.swingCd > 0) {
          // Brief split-second stagger so rear riders react naturally right after the vanguard crashes
          a.swingCd = Math.max(0, a.swingCd - dt);
          a.x += dir * 178 * dt;
          a.y += a.flankBias * 28 * dt;
        } else {
          // Curved turning-radius steering: shed forward charge inertia while swerving sharply UP or DOWN
          const peelDir = a.flankBias >= 0 ? 1 : -1;
          const targetVx = -dir * (52 + (a.id % 4) * 16);
          const targetVy = peelDir * (148 + (a.id % 5) * 14);
          a.vx += (targetVx - a.vx) * Math.min(1, 3.2 * dt);
          a.vy += (targetVy - a.vy) * Math.min(1, 4.0 * dt);
          a.x += a.vx * dt;
          a.y += a.vy * dt;

          // Heavy turf-skid hoof dust especially through the tight pivot of the turn
          const pivoting = Math.abs(a.vx) < 70;
          if (hash(a.id, Math.floor(now * 0.06), b.seed) < (pivoting ? 0.55 : 0.28)) {
            emitDust(
              a.x - Math.sign(a.vx || dir) * 8,
              a.y + 2,
              -a.vx * 0.14,
              -a.vy * 0.12 - 6,
              pivoting ? 9 : 6,
              pivoting ? 560 : 420,
              pivoting ? 0.52 : 0.4,
              now,
            );
          }
        }
        if (a.x < -36 || a.x > PIXEL_W + 36 || a.y < 52 || a.y > PIXEL_H + 34) {
          removeIds.add(a.id);
        }
        continue;
      }

      a.x -= dir * 112 * dt;
      if (a.x < -30 || a.x > PIXEL_W + 30) removeIds.add(a.id);
      continue;
    }

    // Parabolic knockback launch & landing
    if (a.state === 'knockback') {
      a.x = Math.max(10, Math.min(PIXEL_W - 10, a.x + a.vx * dt));
      a.y = Math.max(FIELD_TOP, Math.min(FIELD_BOT, a.y + a.vy * dt));
      a.z += a.vz * dt;
      a.vz -= 250 * dt;
      if (a.z <= 0) {
        a.z = 0; a.vx = 0; a.vy = 0; a.vz = 0;
        if (a.hp <= 0) {
          a.state = 'dead';
          emitDust(a.x, a.y, 0, -5, 6, 480, 0.35, now);
        } else {
          a.state = 'fight';
        }
      }
      continue;
    }

    // Deployed Archers: hold firing rows behind 3rd echelon, animate draw, retreat when arrows finish!
    if (a.isDeployedArcher) {
      const activeUntil = isP ? b.playerArchersUntil : b.enemyArchersUntil;
      if (b.clashSec >= activeUntil) {
        a.state = 'retreat';
        continue;
      }
      const spotX = isP
        ? Math.max(32, Math.min(fX - 112, 74 + b.front * 0.7))
        : Math.min(PIXEL_W - 32, Math.max(fX + 112, PIXEL_W - 74 + b.front * 0.7));
      const rowOffset = (a.id % 2) * 16;
      const targetX = spotX - dir * rowOffset;
      a.x += Math.max(-88, Math.min(88, (targetX - a.x) * 2.8)) * dt;
      if (a.swingTimer > 0) a.swingTimer = Math.max(0, a.swingTimer - dt);
      continue;
    }

    // Deployed Cavalry Wedge Charge:
    // - Blocked by Shield Wall -> front horsemen unhorse, rest peel UP/DOWN around the flanks!
    // - Breakthrough -> thunder straight THROUGH the entire enemy army, trampling & parting everyone in their path!
    if (a.isCavalryCharge && a.state === 'charge') {
      if (a.swingTimer > 0) a.swingTimer = Math.max(0, a.swingTimer - dt);
      if (hash(a.id, Math.floor(now * 0.06), b.seed) < 0.36) {
        emitDust(a.x - dir * 12, a.y + 2, -dir * 24, -8, 8, 540, 0.5, now);
      }

      const cavState = isP ? b.playerCavalryState : b.enemyCavalryState;
      const blocked = cavState === 'routed';

      // Fast spatial-grid lookup for enemies directly in front of this galloping horseman
      const cgx = Math.max(0, Math.min(GRID_COLS - 1, (a.x / CELL_SIZE) | 0));
      const cgy = Math.max(0, Math.min(GRID_ROWS - 1, (a.y / CELL_SIZE) | 0));
      const hitFoes: SoldierActor[] = [];
      const hitRadius = blocked ? 26 : 22;
      for (let oy = -1; oy <= 1; oy++) {
        const cy = cgy + oy;
        if (cy < 0 || cy >= GRID_ROWS) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const cx = cgx + ox;
          if (cx < 0 || cx >= GRID_COLS) continue;
          const bucket = grid.get(cy * GRID_COLS + cx);
          if (!bucket) continue;
          for (const o of bucket) {
            if (o.side === a.side || o.state === 'dead' || o.state === 'knockback' || o.state === 'retreat') continue;
            if (Math.hypot(o.x - a.x, (o.y - a.y) * 1.15) < hitRadius) {
              hitFoes.push(o);
            }
          }
        }
      }

      // When blocked by enemy Shield Wall, make sure impact happens right at the braced Shield Wall
      // (never mid-field on a stray skirmisher before the shields are visibly locked in front!)
      const defenderSide = isP ? 'enemy' : 'player';
      const wallFoe = hitFoes.find(o => o.isShieldWall);
      const reachedFrontWall = (a.x - fX) * dir >= -18;
      const defenderWallFormed = shieldLockAt[defenderSide] > 0;
      const canTriggerBlock = blocked && hitFoes.length > 0 && (
        Boolean(wallFoe) || (reachedFrontWall && (defenderWallFormed || (a.x - fX) * dir >= -4))
      );

      if (canTriggerBlock) {
        const nearFoe = wallFoe ?? hitFoes[0];
        if (isP && cavCamState === 'tracking') {
          cavCamState = 'impact';
          cavImpactAt = now;
        }
        burstFx = { x: nearFoe.x, y: nearFoe.y - 10, color: '#7fd4ff', startedAt: now, durationMs: 760 };
        // Shield-wall spear clash sparks along the impact front
        for (let s = 0; s < 6; s++) {
          slashes.push({
            x: nearFoe.x + (hash(s, 11, b.seed) - 0.5) * 18,
            y: FIELD_MID_Y + (s - 2.5) * 26 + (hash(s, 17, b.seed) - 0.5) * 10,
            dir: -dir,
            kind: 'spear',
            color: '#8ee0ff',
            until: now + 240,
          });
        }

        const chargingCav = actors
          .filter(c => c.side === a.side && c.isCavalryCharge)
          .sort((u, v) => (v.x - u.x) * dir); // front-most riders first!

        const impactY = nearFoe.y;
        for (let idx = 0; idx < chargingCav.length; idx++) {
          const c = chargingCav[idx];
          c.isCavalryCharge = false;
          c.flashUntil = now + 220;

          if (idx < 4) {
            // Front-most 4 lead horsemen smash directly into the braced spears and are unhorsed!
            const spillDir = c.y < impactY ? -1 : c.y > impactY ? 1 : (idx % 2 === 0 ? -1 : 1);
            c.state = 'knockback';
            c.hp = 0;
            c.vx = -dir * (20 + hash(c.id, 3, b.seed) * 24);
            c.vy = spillDir * (28 + hash(c.id, 5, b.seed) * 26);
            c.vz = 34 + hash(c.id, 9, b.seed) * 22;
            emitDust(c.x, c.y, -dir * 12, spillDir * 14 - 8, 10, 620, 0.54, now);
          } else {
            // Remaining horsemen split cleanly UP or DOWN around the shield wall flanks in wide wheeling arcs!
            const peelDir = c.y < FIELD_MID_Y - 6 ? -1 : c.y > FIELD_MID_Y + 6 ? 1 : (idx % 2 === 0 ? -1 : 1);
            c.state = 'retreat';
            c.flankBias = peelDir;
            const depthOrder = Math.max(0, idx - 4);
            c.swingCd = Math.min(0.18, depthOrder * 0.011);
            c.vx = dir * (68 + hash(c.id, 13, b.seed) * 44);
            c.vy = peelDir * (126 + hash(c.id, 19, b.seed) * 48);
          }
        }
        continue;
      }

      // Breakthrough Stampede: knock aside every enemy encountered while charging right through!
      let trampledAny = false;
      if (!blocked && hitFoes.length > 0) {
        if (now - cavBreakthroughBurstAt[a.side] > 2200) {
          cavBreakthroughBurstAt[a.side] = now;
          burstFx = { x: hitFoes[0].x, y: hitFoes[0].y - 10, color: '#ff7043', startedAt: now, durationMs: 820 };
          if (isP) cavImpactAt = now;
        }
        for (const v of hitFoes) {
          trampledAny = true;
          a.swingTimer = 0.16;
          if (v.isCommander) {
            v.flashUntil = now + 180;
            v.x = Math.max(16, Math.min(PIXEL_W - 16, v.x + dir * 4));
            continue;
          }
          // Launch enemy forward AND outward vertically so the cavalry wedge visibly parts the ranks!
          const dyFromHorse = v.y - a.y;
          const scatterY = dyFromHorse === 0 ? (v.id % 2 === 0 ? 1 : -1) : Math.sign(dyFromHorse);
          v.state = 'knockback';
          v.hp = (v.isDeployedArcher || hash(v.id, a.id, b.seed) < 0.72) ? 0 : 1;
          v.vx = dir * (64 + hash(v.id, 3, b.seed) * 44);
          v.vy = scatterY * (34 + hash(v.id, 5, b.seed) * 38);
          v.vz = 42 + hash(v.id, 9, b.seed) * 32;
          v.flashUntil = now + 220;
          emitDust(v.x, v.y, dir * 16, scatterY * 14 - 12, 9, 600, 0.48, now);
          if (slashes.length < 48) {
            slashes.push({
              x: (a.x + v.x) / 2,
              y: (a.y + v.y) / 2 - 8,
              dir,
              kind: 'cavalry',
              color: '#ffd166',
              until: now + 160,
            });
          }
        }
      }

      // Maintain relentless forward gallop straight through enemy ranks and off the far edge!
      const gallopSpd = (trampledAny ? 196 : 228) * (0.94 + (a.id % 5) * 0.03);
      a.x += dir * gallopSpd * dt;
      a.y = Math.max(FIELD_TOP + 4, Math.min(FIELD_BOT - 4, a.y + Math.sin(now * 0.008 + a.seed) * 8 * dt));
      if ((dir > 0 && a.x > PIXEL_W + 34) || (dir < 0 && a.x < -34)) {
        removeIds.add(a.id);
      }
      continue;
    }

    // Opening Multi-Rank Legion Charge (keeps formation shape crisp as both armies thunder together!)
    if (a.state === 'charge') {
      const gx = Math.max(0, Math.min(GRID_COLS - 1, (a.x / CELL_SIZE) | 0));
      const gy = Math.max(0, Math.min(GRID_ROWS - 1, (a.y / CELL_SIZE) | 0));
      let contacted = false;
      for (let oy = -1; oy <= 1 && !contacted; oy++) {
        for (let ox = -1; ox <= 1 && !contacted; ox++) {
          const bucket = grid.get((gy + oy) * GRID_COLS + (gx + ox));
          if (!bucket) continue;
          for (const o of bucket) {
            if (o.side !== a.side && Math.hypot(o.x - a.x, o.y - a.y) < 22) {
              contacted = true;
              break;
            }
          }
        }
      }
      if (contacted || phase === 'clash') {
        a.state = 'fight';
      } else {
        const speed = (a.isCommander ? 74 : a.rank === 0 ? 102 : a.rank === 1 ? 94 : 84) * a.speedMul;
        a.x = Math.max(16, Math.min(PIXEL_W - 16, a.x + dir * speed * dt));
        if (a.rank === 0 && hash(a.id, Math.floor(now * 0.04), b.seed) < 0.09) {
          emitDust(a.x - dir * 6, a.y + 2, -dir * 8, -5, 5, 420, 0.28, now);
        }
        continue;
      }
    }

    // ---- 3-Echelon Deep Battle Physics (Prevents Single-File Line Collapse!) ----
    if (a.swingTimer > 0) a.swingTimer = Math.max(0, a.swingTimer - dt);
    if (a.swingCd > 0) a.swingCd = Math.max(0, a.swingCd - dt);

    // Rapid Shield-Wall Rush & Frontline Brace!
    // Deployed heavy infantry sprint swiftly out of reserves and lock into a crisp vertical wall BEFORE cavalry hits!
    const myShieldActive = isP ? b.clashSec < b.playerShieldUntil : b.clashSec < b.enemyShieldUntil;
    if (a.isShieldWall && myShieldActive) {
      const wallX = Math.max(18, Math.min(PIXEL_W - 18, fX - dir * a.rankDepth));
      const dxWall = wallX - a.x;
      const dyWall = a.laneY - a.y;
      const enemyCavIncoming = actors.some(o => o.side !== a.side && o.isCavalryCharge && o.state === 'charge');
      if (dxWall * dir > 5) {
        // Double-time rush straight to the front line (~0.25s arrival!)
        const rushSpd = enemyCavIncoming ? 235 : 190;
        const stepX = Math.min(Math.abs(dxWall), rushSpd * dt) * Math.sign(dxWall);
        a.x += stepX;
        a.y += Math.max(-90, Math.min(90, dyWall * 5.0)) * dt;
        if (hash(a.id, Math.floor(now * 0.05), b.seed) < 0.22) {
          emitDust(a.x - dir * 6, a.y + 2, -dir * 10, -5, 5, 360, 0.34, now);
        }
        continue;
      }
      // Lock into position! Trigger the metallic shield-wall lock-in flash once the vanguard arrives
      if (a.rank === 0 && shieldLockAt[a.side] === 0) {
        shieldLockAt[a.side] = now;
        for (let k = 0; k < 6; k++) {
          const sy = FIELD_TOP + 16 + (k / 5) * (FIELD_BOT - FIELD_TOP - 32);
          emitDust(wallX + dir * 4, sy + 2, dir * 8, -7, 7, 460, 0.38, now);
        }
      }
      // While bracing against an incoming cavalry charge, hold the unbroken shield & spear line rock-steady!
      if (enemyCavIncoming) {
        a.x += Math.max(-75, Math.min(75, dxWall * 4.5)) * dt;
        a.y += Math.max(-65, Math.min(65, dyWall * 4.0)) * dt;
        if (a.kind === 'spear' && a.swingCd <= 0) {
          a.swingTimer = 0.24;
          a.swingCd = 0.55 + (a.id % 4) * 0.12;
        }
        continue;
      }
    }

    const ny = Math.max(-1, Math.min(1, (a.laneY - FIELD_MID_Y) / ((FIELD_BOT - FIELD_TOP) / 2)));
    const contourShift = formationContour(shape, ny) * 0.28;
    const desiredLineX = fX - dir * a.rankDepth + dir * contourShift;

    // Spatial-grid scan for nearby enemy within tactical engagement range
    const gx = Math.max(0, Math.min(GRID_COLS - 1, (a.x / CELL_SIZE) | 0));
    const gy = Math.max(0, Math.min(GRID_ROWS - 1, (a.y / CELL_SIZE) | 0));
    const searchCells = a.rank === 0 || a.kind === 'cavalry' ? 2 : 1;

    let target: SoldierActor | undefined = a.targetId !== null
      ? actors.find(o => o.id === a.targetId && o.state !== 'dead' && o.state !== 'knockback' && o.state !== 'retreat')
      : undefined;

    if (!target || Math.hypot(target.x - a.x, (target.y - a.y) * 1.6) > (a.rank === 0 ? 52 : 34)) {
      let bestDist = Infinity;
      target = undefined;
      for (let oy = -searchCells; oy <= searchCells; oy++) {
        const cy = gy + oy;
        if (cy < 0 || cy >= GRID_ROWS) continue;
        for (let ox = -searchCells; ox <= searchCells; ox++) {
          const cx = gx + ox;
          if (cx < 0 || cx >= GRID_COLS) continue;
          const bucket = grid.get(cy * GRID_COLS + cx);
          if (!bucket) continue;
          for (const o of bucket) {
            if (o.side === a.side) continue;
            const d = Math.hypot(o.x - a.x, (o.y - a.y) * 2.2) + (o.isDeployedArcher ? 45 : 0);
            if (d < bestDist) { bestDist = d; target = o; }
          }
        }
      }
      a.targetId = target?.id ?? null;
    }

    const engageDist = a.kind === 'cavalry' ? 18 : a.kind === 'spear' ? 19 : 13;

    if (a.rank === 0 || a.kind === 'cavalry' || (target && Math.hypot(target.x - a.x, target.y - a.y) < engageDist + 14)) {
      // Active Melee Clash (Vanguard, Cavalry, or 2nd-line pikemen thrusting over shoulders!)
      if (target) {
        const dx = target.x - a.x;
        const dy = target.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > engageDist) {
          const spd = (a.kind === 'cavalry' ? 104 : a.isCommander ? 66 : 68) * a.speedMul;
          a.x += (dx / dist) * spd * dt;
          a.y += (dy / dist) * spd * 0.82 * dt;
        } else if (a.swingCd <= 0) {
          a.swingTimer = 0.2;
          a.swingCd = a.isCommander ? 0.44 : 0.56 + hash(a.id, Math.floor(now * 0.01), b.seed) * 0.42;
          target.flashUntil = now + 115;

          const strikeDir = dx >= 0 ? 1 : -1;
          const shieldOn = isP ? b.clashSec < b.playerShieldUntil : b.clashSec < b.enemyShieldUntil;
          if (slashes.length < 44) {
            slashes.push({
              x: (a.x + target.x) / 2,
              y: (a.y + target.y) / 2 - 9,
              dir: strikeDir,
              kind: a.isCommander ? 'hero' : a.kind,
              color: a.isCommander ? '#ffe066' : shieldOn ? '#7fd4ff' : (isP ? '#d8ecff' : '#ffd2c8'),
              until: now + 150,
            });
          }

          const adv = isP ? (b.front > 4 ? 1.28 : 0.94) : (b.front < -4 ? 1.28 : 0.94);
          target.hp -= (a.isCommander ? 2.4 : a.kind === 'cavalry' ? 1.45 : 1.0) * adv;
          if (target.hp <= 0 && !target.isCommander) {
            target.state = 'knockback';
            target.vx = strikeDir * (30 + hash(target.id, Math.floor(now), b.seed) * 24);
            target.vy = (hash(target.id, 13, b.seed) - 0.5) * 18;
            target.vz = 28 + hash(target.id, 21, b.seed) * 22;
          } else {
            target.x = Math.max(16, Math.min(PIXEL_W - 16, target.x + strikeDir * 1.0));
          }
        }
      } else {
        // No immediate target in grid -> press smoothly toward front line in own lane
        const dx = desiredLineX - a.x;
        const dy = a.laneY - a.y;
        a.x += Math.max(-72, Math.min(72, dx * 2.2)) * dt;
        a.y += Math.max(-36, Math.min(36, dy * 1.4)) * dt;
      }
      // Strong lane anchor so Rank 0 forms a continuous broad front wall instead of central knots
      a.y += (a.laneY - a.y) * 1.35 * dt;
    } else {
      // Rank 1 (2nd-line pressing wall) & Rank 2 (Reserve & Commander Guard):
      // Hold thick multi-layered formation depth directly behind Rank 0, surging like a living legion!
      const surge = Math.sin(now * 0.0032 + a.seed) * 4;
      const swayY = Math.cos(now * 0.0024 + a.seed * 0.7) * 3.5;
      const tx = Math.max(20, Math.min(PIXEL_W - 20, desiredLineX + dir * surge));
      const ty = Math.max(FIELD_TOP, Math.min(FIELD_BOT, a.laneY + swayY));
      const spd = (a.isCommander ? 58 : a.rank === 1 ? 72 : 64) * a.speedMul;
      const dx = tx - a.x;
      const dy = ty - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 2) {
        const step = Math.min(d, spd * dt);
        a.x += (dx / d) * step;
        a.y += (dy / d) * step;
      }
      // 2nd-line pikemen periodically thrust forward menacingly to animate massed pressure
      if (a.rank === 1 && a.kind === 'spear' && a.swingCd <= 0 && Math.abs(a.x - fX) < 42) {
        a.swingTimer = 0.22;
        a.swingCd = 0.85 + hash(a.id, Math.floor(now * 0.01), b.seed) * 0.8;
      }
    }

    // Spatial-grid Friendly Separation: pushes MORE along X (front-to-back depth) than Y
    // so crowded regiments form THICK blocks instead of collapsing into a paper-thin vertical line!
    const sepR = (a.kind === 'cavalry' ? 15 : a.rank === 0 ? 13.5 : 12) * depthScale(a.y);
    for (let oy = -1; oy <= 1; oy++) {
      const cy = gy + oy;
      if (cy < 0 || cy >= GRID_ROWS) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const cx = gx + ox;
        if (cx < 0 || cx >= GRID_COLS) continue;
        const bucket = grid.get(cy * GRID_COLS + cx);
        if (!bucket) continue;
        for (const f of bucket) {
          if (f === a || f.side !== a.side || f.isDeployedArcher) continue;
          const dx = a.x - f.x;
          const dy = a.y - f.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.1 && d < sepR) {
            const push = (sepR - d) * 3.4 * dt;
            a.x += (dx / d) * push * 1.28;
            a.y += (dy / d) * push * 0.78;
          }
        }
      }
    }

    a.x = Math.max(14, Math.min(PIXEL_W - 14, a.x));
    a.y = Math.max(FIELD_TOP, Math.min(FIELD_BOT, a.y));
  }

  // Record landed arrows as battlefield aftermath before filtering expired flights
  const nextArrows: ArrowProjectile[] = [];
  for (const ar of arrows) {
    const f = (now - ar.startedAt) / ar.durationMs;
    if (f > 1.05 && f < 1.25) {
      if (stuckArrows.length < 75 && hash(Math.round(ar.tx), Math.round(ar.ty), b.seed) < 0.45) {
        stuckArrows.push({ x: ar.tx, y: ar.ty + 6, dir: ar.tx >= ar.sx ? 1 : -1, side: ar.side });
      }
    }
    if (now - ar.startedAt < ar.durationMs + 120) nextArrows.push(ar);
  }
  arrows = nextArrows;

  // Step dust particles
  const nextDust: DustPuff[] = [];
  for (const d of dustPuffs) {
    if (now - d.bornAt < d.lifeMs) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      nextDust.push(d);
    }
  }
  dustPuffs = nextDust;

  if (removeIds.size > 0) actors = actors.filter(a => !removeIds.has(a.id));
  slashes = slashes.filter(s => s.until > now);
};

// ---- Cached 16-bit Terrain Battlefield Background ----

const TERRAIN_PALETTES: Record<GrandTerrainId, {
  sky: string[];
  ridgeFar: string;
  ridgeNear: string;
  ground: string[];
  roadA: string;
  roadB: string;
  edgeA: string;
  edgeB: string;
  dust: string;
}> = {
  plain: {
    sky: ['#69879e', '#86a3b5', '#a9bfca', '#d1d9cf'],
    ridgeFar: '#5c726d',
    ridgeNear: '#6c8566',
    ground: ['#6d914e', '#638547', '#799e57', '#5a7a40'],
    roadA: '#c4ad86',
    roadB: '#b59d76',
    edgeA: '#9c8a65',
    edgeB: '#857d57',
    dust: '#d8c59e',
  },
  hills: {
    sky: ['#787e8c', '#989ba3', '#b8b6b4', '#d8cfc0'],
    ridgeFar: '#5b5652',
    ridgeNear: '#746c5c',
    ground: ['#8b8358', '#7d774f', '#998f61', '#6e6945'],
    roadA: '#a7957a',
    roadB: '#95846b',
    edgeA: '#7d705c',
    edgeB: '#6a614e',
    dust: '#cfc1a3',
  },
  river: {
    sky: ['#5c7e9c', '#799cb8', '#9ebcd1', '#cde0e8'],
    ridgeFar: '#4c6878',
    ridgeNear: '#58786e',
    ground: ['#5a8758', '#4f7a4e', '#689664', '#466c47'],
    roadA: '#b9aa8c',
    roadB: '#a6987b',
    edgeA: '#8b8269',
    edgeB: '#73745b',
    dust: '#cfd5cc',
  },
  woods: {
    sky: ['#4d6968', '#66827c', '#88a196', '#b5c4b4'],
    ridgeFar: '#395248',
    ridgeNear: '#43624d',
    ground: ['#476e42', '#3f633b', '#527c4a', '#355632'],
    roadA: '#8c7a5c',
    roadB: '#7d6b4f',
    edgeA: '#645943',
    edgeB: '#4f523a',
    dust: '#b8aa8c',
  },
};

const buildMeadowBg = (seed: number, terrainId: GrandTerrainId = 'plain'): HTMLCanvasElement => {
  if (bgCache && bgCache.seed === seed && bgCache.terrainId === terrainId) return bgCache.canvas;
  const pal = TERRAIN_PALETTES[terrainId] ?? TERRAIN_PALETTES.plain;
  const c = document.createElement('canvas');
  c.width = PIXEL_W;
  c.height = PIXEL_H;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Sky bands
  for (let i = 0; i < 4; i++) { ctx.fillStyle = pal.sky[i]; ctx.fillRect(0, i * 12, PIXEL_W, 12); }
  const ridgeScale = terrainId === 'hills' ? 1.55 : 1.0;
  ctx.fillStyle = pal.ridgeFar;
  for (let x = 0; x < PIXEL_W; x += 2) {
    const mh = Math.round((15 + Math.sin(x * 0.015 + seed) * 8 + Math.cos(x * 0.038) * 5) * ridgeScale);
    ctx.fillRect(x, 54 - mh, 2, mh);
  }
  ctx.fillStyle = pal.ridgeNear;
  for (let x = 0; x < PIXEL_W; x += 2) {
    const mh = Math.round((9 + Math.sin(x * 0.025 + seed + 2) * 5) * ridgeScale);
    ctx.fillRect(x, 60 - mh, 2, mh + 6);
  }

  // Expansive pixel meadow
  for (let py = 58; py < PIXEL_H; py += 2) {
    for (let px = 0; px < PIXEL_W; px += 2) {
      const n = hash(px >> 2, py >> 2, seed);
      const fine = hash(px >> 1, py >> 1, seed + 13);
      let idx = n < 0.3 ? 0 : n < 0.62 ? 1 : n < 0.88 ? 2 : 3;
      if (fine > 0.83) idx = (idx + 2) & 3;
      ctx.fillStyle = pal.ground[idx];
      ctx.fillRect(px, py, 2, 2);
    }
  }

  // Wide central military road
  for (let px = 0; px < PIXEL_W; px += 2) {
    const wave = Math.round(Math.sin(px * 0.018 + seed) * 5);
    for (let dy = -34; dy <= 34; dy += 2) {
      const d = Math.abs(dy);
      const h = hash(px, FIELD_MID_Y + dy, seed + 37);
      if (d > 26 && h > 0.4) continue;
      ctx.fillStyle = d <= 18 ? (h > 0.5 ? pal.roadA : pal.roadB) : (h > 0.5 ? pal.edgeA : pal.edgeB);
      ctx.fillRect(px, FIELD_MID_Y + wave + dy, 2, 2);
    }
  }

  // River terrain: shimmering vertical ford crossing right through the middle
  if (terrainId === 'river') {
    for (let py = 58; py < PIXEL_H; py += 2) {
      const bend = Math.round(Math.sin(py * 0.022 + seed) * 12);
      const cx = Math.round(PIXEL_W / 2) + bend;
      for (let dx = -38; dx <= 38; dx += 2) {
        const d = Math.abs(dx);
        const h = hash(cx + dx, py, seed + 71);
        if (d > 31) {
          if (h > 0.45) { ctx.fillStyle = '#9e9278'; ctx.fillRect(cx + dx, py, 2, 2); }
          continue;
        }
        const onFord = Math.abs(py - FIELD_MID_Y) < 28;
        if (onFord && d <= 26) {
          ctx.fillStyle = h > 0.62 ? '#8ab2cc' : h > 0.25 ? '#6d9ab8' : '#b2a68d';
        } else {
          ctx.fillStyle = d < 18 ? (h > 0.72 ? '#78b0d4' : '#4a85b0') : (h > 0.5 ? '#5c94bd' : '#42779e');
        }
        ctx.fillRect(cx + dx, py, 2, 2);
      }
    }
  }

  const rock = getRockSprite();
  const rockCount = terrainId === 'hills' ? 38 : 14;
  for (let i = 0; i < 140; i++) {
    const px = Math.floor(hash(i, 11, seed) * (PIXEL_W - 14)) + 7;
    const py = 68 + Math.floor(hash(i, 23, seed) * (PIXEL_H - 80));
    if (terrainId === 'river' && Math.abs(px - PIXEL_W / 2) < 46) continue;
    if (i < rockCount && Math.abs(py - FIELD_MID_Y) > 36) ctx.drawImage(rock, px, py);
    else if (i % 5 === 0) { ctx.fillStyle = terrainId === 'hills' ? '#cfc4a4' : (i % 15 === 0 ? '#f7e486' : '#f7f4e8'); ctx.fillRect(px, py, 1, 1); }
    else { ctx.fillStyle = terrainId === 'woods' ? '#2c4a2b' : '#4c6b36'; ctx.fillRect(px, py + 1, 3, 1); ctx.fillStyle = pal.ground[2]; ctx.fillRect(px, py, 1, 1); }
  }

  const pine = getTreeSprite('pine');
  const oak = getTreeSprite('oak');
  const topTrees = terrainId === 'woods' ? 46 : terrainId === 'hills' ? 18 : 28;
  for (let i = 0; i < topTrees; i++) {
    const tx = 6 + Math.floor((i * (PIXEL_W - 22)) / Math.max(1, topTrees - 1)) + Math.round((hash(i, 4, seed) - 0.5) * 10);
    if (terrainId === 'river' && Math.abs(tx - PIXEL_W / 2) < 46) continue;
    ctx.drawImage(i % 2 === 0 ? pine : oak, tx, 47 + (i % 5));
  }
  if (terrainId === 'woods') {
    for (let i = 0; i < 24; i++) {
      const tx = 10 + i * 26 + Math.round((hash(i, 19, seed) - 0.5) * 12);
      const ty = i % 2 === 0 ? 74 + (i % 4) * 6 : PIXEL_H - 36 - (i % 3) * 6;
      ctx.drawImage(i % 3 === 0 ? oak : pine, tx, ty);
    }
  }

  bgCache = { seed, terrainId, canvas: c };
  return c;
};

/**
 * Distant Horizon Reserve Army & Flag Wave Silhouettes:
 * Draws dense miniature ranks along the upper hill slope and far rear flanks so the
 * live ~180 soldiers read as the vanguard of an immense tens-of-thousands-strong host.
 */
const drawDistantReserves = (
  ctx: CanvasRenderingContext2D,
  b: GrandBattle,
  frontX: number,
  frame: number,
): void => {
  for (const side of ['player', 'enemy'] as const) {
    const isP = side === 'player';
    const men = isP ? b.playerMen : b.enemyMen;
    const maxMen = isP ? b.playerMax : b.enemyMax;
    const ratio = Math.max(0.12, Math.min(1, men / Math.max(1, maxMen)));

    const bodyCol = isP ? 'rgba(38, 66, 108, 0.72)' : 'rgba(116, 36, 42, 0.72)';
    const helmCol = isP ? 'rgba(155, 178, 206, 0.75)' : 'rgba(182, 152, 156, 0.75)';
    const spearCol = 'rgba(218, 212, 194, 0.55)';
    const flagCol = isP ? '#5fa0e3' : '#e05a5a';
    const flagTrim = '#f0cb68';

    // 1) Upper-horizon marching reserve legion along the ridge slope (y = 66..84)
    const spanW = Math.round((isP ? Math.max(90, frontX - 52) : Math.max(90, PIXEL_W - frontX - 52)) * (0.45 + 0.55 * ratio));
    const startX = isP ? 8 : PIXEL_W - 8 - spanW;
    const count = Math.max(14, Math.floor(spanW / 6));

    for (let row = 0; row < 2; row++) {
      const baseY = 70 + row * 7;
      for (let i = 0; i < count; i++) {
        const sx = startX + i * 6 + (row * 3) + Math.round((hash(i, row + (isP ? 1 : 9), b.seed) - 0.5) * 3);
        if (sx < 4 || sx > PIXEL_W - 6) continue;
        const bob = ((frame + i + row) & 1);
        // Tiny spear forest bristling above the reserve ranks
        if ((i + row) % 2 === 0) {
          ctx.fillStyle = spearCol;
          ctx.fillRect(sx + (isP ? 2 : 0), baseY - 7 - bob, 1, 8);
        }
        // Silhouette helmet + tunic
        ctx.fillStyle = bodyCol;
        ctx.fillRect(sx, baseY + 1 - bob, 4, 4);
        ctx.fillStyle = helmCol;
        ctx.fillRect(sx + 1, baseY - 1 - bob, 2, 2);
      }
    }

    // Miniature distant pennants rippling above the horizon reserve
    const distantFlags = Math.max(2, Math.round(5 * ratio));
    for (let f = 0; f < distantFlags; f++) {
      const fx = startX + Math.round(((f + 0.5) / distantFlags) * spanW);
      const fy = 74;
      const wave = ((frame + f) % 3) - 1;
      ctx.fillStyle = '#5a3d24';
      ctx.fillRect(fx, fy - 14, 1, 16);
      ctx.fillStyle = flagCol;
      ctx.fillRect(isP ? fx + 1 : fx - 7, fy - 14, 7, 4);
      ctx.fillStyle = flagTrim;
      ctx.fillRect(isP ? fx + 2 + Math.max(0, wave) : fx - 6 + Math.min(0, wave), fy - 13, 3, 2);
    }

    // 2) Far rear-edge reserve wall (leftmost/rightmost 24px) suggesting endless columns off-screen
    const rearCount = Math.max(6, Math.round(14 * ratio));
    for (let i = 0; i < rearCount; i++) {
      const rx = isP ? 4 + (i % 2) * 7 : PIXEL_W - 10 - (i % 2) * 7;
      const ry = FIELD_TOP + 10 + Math.round((i / Math.max(1, rearCount - 1)) * (FIELD_BOT - FIELD_TOP - 22));
      const bob = ((frame + i) & 1);
      ctx.fillStyle = spearCol;
      ctx.fillRect(rx + 2, ry - 10 - bob, 1, 10);
      ctx.fillStyle = bodyCol;
      ctx.fillRect(rx, ry - 4 - bob, 5, 6);
      ctx.fillStyle = helmCol;
      ctx.fillRect(rx + 1, ry - 6 - bob, 3, 2);
    }
  }
};

// ---- Split-Screen Vanguard Standoff (Richer Multi-Row Formation Preview) ----

const drawSplitStandoff = (ctx: CanvasRenderingContext2D, b: GrandBattle, now: number): void => {
  const frame = Math.floor(now / 180);
  const halfW = PIXEL_W / 2;

  const drawUnit = (img: HTMLCanvasElement, cx: number, cy: number, mult = 1.55) => {
    const dw = Math.round(img.width * mult);
    const dh = Math.round(img.height * mult);
    ctx.fillStyle = 'rgba(10, 16, 10, 0.42)';
    ctx.fillRect(Math.round(cx - dw * 0.3), Math.round(cy + 1), Math.round(dw * 0.6), 3);
    ctx.drawImage(img, Math.round(cx - dw / 2), Math.round(cy - dh + 4), dw, dh);
  };

  const drawStandoffFormation = (side: 'player' | 'enemy', shape: FormationShape, masked: boolean) => {
    const isP = side === 'player';
    const flip = !isP;
    const mapX = (localX: number) => (isP ? localX : PIXEL_W - localX);

    // 3 proud regimental banners framing each side's vanguard
    for (const [bx, by] of [[42, 134], [34, 204], [46, 272]] as const) {
      drawUnit(getBannerSprite(side, frame + bx + (isP ? 0 : 1), flip, true), mapX(bx), by, 1.55);
    }

    const slots: Array<{ x: number; y: number; kind: UnitKind }> = [];
    if (masked) {
      for (let r = 0; r < 6; r++) {
        slots.push({ x: 112 + (r % 2) * 10, y: 108 + r * 34, kind: 'spear' });
        slots.push({ x: 158 + (r % 2) * 10, y: 112 + r * 33, kind: 'infantry' });
        slots.push({ x: 202 + (r % 2) * 8, y: 116 + r * 32, kind: 'infantry' });
      }
    } else if (shape === 'wedge') {
      // 봉시진: dense multi-layer spearhead wedge with cavalry vanguard tip
      for (let r = 0; r < 7; r++) {
        const ny = (r - 3) / 3;
        const tip = Math.round((1 - Math.abs(ny)) * 96);
        const y = 104 + r * 32;
        slots.push({ x: 96 + tip * 0.6, y, kind: 'spear' });
        slots.push({ x: 134 + tip * 0.85, y, kind: Math.abs(ny) < 0.45 ? 'cavalry' : 'infantry' });
        if (Math.abs(ny) <= 0.7) slots.push({ x: 172 + tip, y, kind: 'cavalry' });
      }
    } else if (shape === 'wings') {
      // 학익진: sweeping outer wings + deep archer battery in the recessed center
      for (let r = 0; r < 7; r++) {
        const ny = (r - 3) / 3;
        const wing = Math.round(Math.abs(ny) * 88);
        const y = 100 + r * 34;
        slots.push({ x: 102 + wing * 0.55, y, kind: 'archer' });
        slots.push({ x: 142 + wing * 0.82, y, kind: Math.abs(ny) > 0.5 ? 'infantry' : 'archer' });
        slots.push({ x: 182 + wing, y, kind: Math.abs(ny) > 0.4 ? 'spear' : 'infantry' });
      }
    } else if (shape === 'ring') {
      // 방원진: double concentric shield-and-spear ring around the commander
      const cx = 188;
      const cy = FIELD_MID_Y;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        slots.push({ x: Math.round(cx + Math.cos(a) * 68), y: Math.round(cy + Math.sin(a) * 88), kind: i % 2 === 0 ? 'infantry' : 'spear' });
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        slots.push({ x: Math.round(cx + Math.cos(a) * 38), y: Math.round(cy + Math.sin(a) * 50), kind: 'spear' });
      }
    } else {
      // 정병진: 3 thick disciplined parallel blocks (archers -> spears -> front shields)
      for (let r = 0; r < 6; r++) {
        const y = 104 + r * 36;
        slots.push({ x: 110, y, kind: r % 2 === 0 ? 'archer' : 'spear' });
        slots.push({ x: 158, y: y + 4, kind: 'spear' });
        slots.push({ x: 206, y: y + 2, kind: 'infantry' });
      }
    }

    const cmdX = shape === 'ring' && !masked ? 188 : shape === 'wedge' && !masked ? 148 : shape === 'wings' && !masked ? 114 : 252;
    const drawItems: Array<{ y: number; fn: () => void }> = [];
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      drawItems.push({
        y: s.y,
        fn: () => drawUnit(
          getUnitSprite(s.kind, side, (frame + i) % 2 === 0 ? 'march0' : 'march1', flip, i % 3 === 0),
          mapX(s.x),
          s.y,
          1.25 * depthScale(s.y),
        ),
      });
    }
    drawItems.push({
      y: FIELD_MID_Y + 2,
      fn: () => drawUnit(getCommanderSprite(side, (frame % 4 === (isP ? 0 : 2)) ? 'attack1' : 'idle', flip), mapX(cmdX), FIELD_MID_Y + 2, 1.75),
    });
    drawItems.sort((a, z) => a.y - z.y);
    for (const item of drawItems) item.fn();
  };

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, halfW - 2, PIXEL_H); ctx.clip();
  ctx.drawImage(buildMeadowBg(b.seed, b.terrainId), 0, 0);
  ctx.fillStyle = 'rgba(20, 46, 90, 0.14)'; ctx.fillRect(0, 0, halfW, PIXEL_H);
  drawStandoffFormation('player', getBattleFormationMeta(b.playerFormationId).shape, false);
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.rect(halfW + 2, 0, halfW - 2, PIXEL_H); ctx.clip();
  ctx.drawImage(buildMeadowBg(b.seed + 3, b.terrainId), 0, 0);
  ctx.fillStyle = b.scouted ? 'rgba(95, 22, 26, 0.16)' : 'rgba(28, 22, 34, 0.42)';
  ctx.fillRect(halfW, 0, halfW, PIXEL_H);
  drawStandoffFormation('enemy', getBattleFormationMeta(b.enemyFormationId).shape, !b.scouted);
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
  ctx.drawImage(buildMeadowBg(b.seed, b.terrainId), 0, 0);

  const simTime = phase === 'decision' ? frozenTime : liveNow;
  const frame = Math.floor(simTime / 95);
  const bannerFrame = Math.floor(liveNow / 140);
  const fX = frontLineX(b);
  const pal = TERRAIN_PALETTES[b.terrainId] ?? TERRAIN_PALETTES.plain;

  // Distant horizon reserve horde & miniature flag waves behind the main battle
  drawDistantReserves(ctx, b, fX, bannerFrame);

  // Soft feathered Shield Wall aura along the vanguard if active (no hard rectangular box!)
  const drawShieldAura = (centerX: number, rgb: string, alpha: number) => {
    ctx.save();
    ctx.translate(centerX, FIELD_MID_Y);
    ctx.scale(0.32, 1.0);
    const r = (FIELD_BOT - FIELD_TOP) * 0.56;
    const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    g.addColorStop(0.65, `rgba(${rgb}, ${alpha * 0.45})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  if (b.clashSec < b.playerShieldUntil) drawShieldAura(Math.max(24, fX - 20), '95, 195, 255', 0.24);
  if (b.clashSec < b.enemyShieldUntil) drawShieldAura(Math.min(PIXEL_W - 24, fX + 20), '255, 110, 100', 0.20);

  // Stuck arrows embedded in the turf
  for (const sa of stuckArrows) {
    ctx.fillStyle = '#5c3c20';
    ctx.fillRect(Math.round(sa.x), Math.round(sa.y - 4), 1, 4);
    ctx.fillStyle = sa.side === 'player' ? '#d8ecff' : '#ffd0c4';
    ctx.fillRect(Math.round(sa.x - sa.dir), Math.round(sa.y - 5), 2, 1);
  }

  const drawList: { y: number; draw: () => void }[] = [];

  // Regimental Flag Forest: 6 swaying banners per side embedded right inside 2nd & 3rd echelons!
  const bannerLayout: ReadonlyArray<[number, number, boolean]> = [
    [28, 114, false],
    [24, 202, false],
    [30, 288, false],
    [58, 136, true],
    [52, 204, true],
    [60, 270, true],
  ];
  for (const side of ['player', 'enemy'] as const) {
    const dir = side === 'player' ? 1 : -1;
    const facingLeft = side === 'enemy';
    const men = side === 'player' ? b.playerMen : b.enemyMen;
    const maxMen = side === 'player' ? b.playerMax : b.enemyMax;
    const visibleBanners = Math.max(2, Math.ceil(bannerLayout.length * (men / Math.max(1, maxMen))));
    for (let bi = 0; bi < visibleBanners; bi++) {
      const [backDist, by, grand] = bannerLayout[bi];
      const bx = Math.max(22, Math.min(PIXEL_W - 22, fX - dir * backDist));
      const bSpr = getBannerSprite(side, bannerFrame + bi, facingLeft, grand);
      const sc = (grand ? 1.48 : 1.24) * depthScale(by);
      drawList.push({
        y: by,
        draw: () => {
          const dw = Math.round(bSpr.width * sc);
          const dh = Math.round(bSpr.height * sc);
          ctx.fillStyle = 'rgba(10, 16, 10, 0.38)';
          ctx.fillRect(Math.round(bx - dw * 0.28), by + 1, Math.round(dw * 0.56), 3);
          ctx.drawImage(bSpr, Math.round(bx - dw / 2), Math.round(by - dh + 4), dw, dh);
        },
      });
    }
  }

  // Live & fallen soldiers depth-sorted by Y
  for (const a of actors) {
    const facingLeft = a.state === 'retreat'
      ? (a.kind === 'cavalry'
        ? (a.vx < -14 ? true : a.vx > 14 ? false : a.side === 'enemy')
        : a.side === 'player')
      : a.side === 'enemy';
    const px = Math.round(a.x);
    const py = Math.round(a.y);
    const dSc = depthScale(a.y);

    if (a.state === 'dead') {
      const spr = getFallenSprite(a.side, (a.id & 1) === 1);
      const sc = 1.15 * dSc;
      drawList.push({
        y: py - 24,
        draw: () => {
          const dw = Math.round(spr.width * sc);
          const dh = Math.round(spr.height * sc);
          ctx.save();
          ctx.globalAlpha = 0.68;
          ctx.drawImage(spr, Math.round(px - dw / 2), Math.round(py - dh / 2), dw, dh);
          ctx.restore();
        },
      });
      continue;
    }

    const lunge = a.swingTimer > 0.08 ? (facingLeft ? -3 : 3) : 0;
    const knockY = -Math.round(a.z);
    const flashing = simTime < a.flashUntil;
    const edgeFade = a.state === 'retreat' && a.kind === 'cavalry' && a.y < 76
      ? Math.max(0, Math.min(1, (a.y - 52) / 24))
      : 1;

    drawList.push({
      y: py,
      draw: () => {
        if (edgeFade < 1) {
          ctx.save();
          ctx.globalAlpha = edgeFade;
        }
        const sw = Math.round((a.isCommander ? 18 : a.kind === 'cavalry' ? 18 : 11) * dSc);
        ctx.fillStyle = 'rgba(10, 16, 10, 0.42)';
        ctx.fillRect(Math.round(px - sw / 2), py + 1, sw, 3);

        if (a.isCommander) {
          ctx.strokeStyle = a.side === 'player' ? 'rgba(255, 224, 102, 0.88)' : 'rgba(255, 110, 95, 0.88)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(px, py + 1, Math.round(12 * dSc), Math.round(4.5 * dSc), 0, 0, Math.PI * 2);
          ctx.stroke();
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
          spr = getUnitSprite(a.kind, a.side, pose, facingLeft, (a.id % 5) === 0);
        }

        const baseScale = a.isCommander ? 1.38 : a.kind === 'cavalry' ? 1.14 : 1.02;
        const scale = baseScale * dSc;
        const dw = Math.round(spr.width * scale);
        const dh = Math.round(spr.height * scale);
        ctx.drawImage(spr, Math.round(px + lunge - dw / 2), Math.round(py - dh + 3 + knockY), dw, dh);

        // Braced Shield Wall & Leveled Steel Pikes on deployed heavy infantry while active!
        const shieldActive = a.side === 'player' ? b.clashSec < b.playerShieldUntil : b.clashSec < b.enemyShieldUntil;
        if (a.isShieldWall && shieldActive && a.rank === 0 && a.state === 'fight') {
          const fDir = a.side === 'player' ? 1 : -1;
          const shX = Math.round(px + fDir * Math.round(6 * dSc));
          const shH = Math.max(7, Math.round(10 * dSc));
          const shW = Math.max(3, Math.round(3.5 * dSc));
          const shY = Math.round(py - shH + 1);
          // Braced forward-leveled steel pike jutting past the shield wall
          ctx.fillStyle = '#8b633c';
          ctx.fillRect(Math.min(shX, shX + fDir * Math.round(9 * dSc)), Math.round(py - 7 * dSc), Math.round(9 * dSc), 1);
          ctx.fillStyle = '#e8f4ff';
          ctx.fillRect(Math.round(shX + fDir * Math.round(9 * dSc)), Math.round(py - 8 * dSc), 3, 2);
          // Planted iron-rimmed tower shield
          ctx.fillStyle = a.side === 'player' ? '#2c62a8' : '#a83434';
          ctx.fillRect(shX - Math.floor(shW / 2), shY, shW, shH);
          ctx.fillStyle = a.side === 'player' ? '#9fd4ff' : '#ffb8a8';
          ctx.fillRect(shX - Math.floor(shW / 2), shY, shW, 1);
          ctx.fillRect(shX - Math.floor(shW / 2), shY + shH - 1, shW, 1);
        }

        if (flashing) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fillRect(Math.round(px - dw * 0.32), Math.round(py - dh * 0.82 + knockY), Math.round(dw * 0.64), Math.round(dh * 0.64));
        }
        if (edgeFade < 1) {
          ctx.restore();
        }
      },
    });
  }

  // Crisp metallic lock-in gleam rippling down the frontline the instant Shield Wall locks into place!
  for (const side of ['player', 'enemy'] as const) {
    const lockedAt = shieldLockAt[side];
    if (lockedAt <= 0) continue;
    const lp = (simTime - lockedAt) / 420;
    if (lp < 0 || lp >= 1) continue;
    const sDir = side === 'player' ? 1 : -1;
    const gx = Math.round(fX - sDir * 2);
    const waveY = FIELD_TOP + lp * (FIELD_BOT - FIELD_TOP);
    const col = side === 'player' ? '145, 218, 255' : '255, 165, 145';
    ctx.save();
    ctx.globalAlpha = (1 - lp) * 0.85;
    const g = ctx.createLinearGradient(0, FIELD_TOP, 0, FIELD_BOT);
    g.addColorStop(0, `rgba(${col}, 0)`);
    g.addColorStop(Math.max(0.05, Math.min(0.95, lp)), `rgba(${col}, 0.95)`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(gx - 2, FIELD_TOP, 4, FIELD_BOT - FIELD_TOP);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 3, Math.round(waveY - 6), 6, 12);
    ctx.restore();
  }

  // Rising battlefield dust puffs interleaved by Y so troops march right through the haze!
  for (const d of dustPuffs) {
    const p = (simTime - d.bornAt) / d.lifeMs;
    if (p < 0 || p >= 1) continue;
    const alpha = d.alpha * (1 - p);
    const sz = Math.round(d.size * (0.8 + p * 0.65));
    drawList.push({
      y: Math.round(d.y + 4),
      draw: () => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pal.dust;
        ctx.fillRect(Math.round(d.x - sz / 2), Math.round(d.y - sz / 2), sz, Math.max(3, Math.round(sz * 0.65)));
        ctx.restore();
      },
    });
  }

  // Synchronized Arrow-Rain Volleys with crisp arcing flight paths & trails!
  for (const ar of arrows) {
    const f = (simTime - ar.startedAt) / ar.durationMs;
    if (f < 0) continue;
    if (f <= 1) {
      const ax = ar.sx + (ar.tx - ar.sx) * f;
      const ay = ar.sy + (ar.ty - ar.sy) * f - Math.sin(f * Math.PI) * ar.arcH;
      const prevF = Math.max(0, f - 0.045);
      const px0 = ar.sx + (ar.tx - ar.sx) * prevF;
      const py0 = ar.sy + (ar.ty - ar.sy) * prevF - Math.sin(prevF * Math.PI) * ar.arcH;
      drawList.push({
        y: 999,
        draw: () => {
          ctx.strokeStyle = ar.side === 'player' ? 'rgba(218, 240, 255, 0.72)' : 'rgba(255, 212, 198, 0.72)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(px0), Math.round(py0));
          ctx.lineTo(Math.round(ax), Math.round(ay));
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(ax), Math.round(ay), 2, 1);
        },
      });
    } else if (f <= 1.18) {
      drawList.push({
        y: 999,
        draw: () => {
          ctx.fillStyle = '#fff59d';
          ctx.fillRect(Math.round(ar.tx - 1), Math.round(ar.ty - 1), 3, 3);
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
      ctx.lineWidth = s.kind === 'hero' ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, s.kind === 'hero' ? 14 : 9, s.dir > 0 ? -0.95 : Math.PI - 0.95, s.dir > 0 ? 0.95 : Math.PI + 0.95);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx - 5, sy, 11, 1.5);
    }
    ctx.fillStyle = '#ff9800';
    ctx.fillRect(sx - 4, sy, 8, 1.5);
    ctx.fillRect(sx, sy - 4, 1.5, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 1, sy - 1, 2, 2);
  }

  // Cavalry impact or Shield Wall deflection shockwave!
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
      ctx.arc(burstFx.x, burstFx.y, 14 + bp * 124, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Soft radial atmospheric battle-dust haze centered on the contested melee seam (no boxy edges)
  if (phase === 'clash') {
    ctx.save();
    ctx.translate(fX, FIELD_MID_Y);
    ctx.scale(0.62, 1.0);
    const hr = (FIELD_BOT - FIELD_TOP) * 0.56;
    const hazeGrad = ctx.createRadialGradient(0, 0, hr * 0.1, 0, 0, hr);
    hazeGrad.addColorStop(0, 'rgba(220, 198, 152, 0.12)');
    hazeGrad.addColorStop(0.65, 'rgba(220, 198, 152, 0.05)');
    hazeGrad.addColorStop(1, 'rgba(220, 198, 152, 0)');
    ctx.fillStyle = hazeGrad;
    ctx.beginPath();
    ctx.arc(0, 0, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (phase === 'charge' && phaseElapsedMs > 1300) {
    ctx.fillStyle = `rgba(255, 248, 220, ${Math.min(0.62, (phaseElapsedMs - 1300) / 260)})`;
    ctx.fillRect(0, 0, PIXEL_W, PIXEL_H);
  }
  if (phase === 'decision') {
    ctx.fillStyle = 'rgba(8, 12, 18, 0.36)';
    ctx.fillRect(0, 0, PIXEL_W, PIXEL_H);
  }
};

// ---- Generic Troop Cut-in + Deployed Commander Portrait Composite Overlay ----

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

  const isEnemy = out.cutinSide === 'enemy';
  const p = Math.min(1, elapsed / 1300);
  const open = p < 0.1 ? p / 0.1 : p > 0.88 ? (1 - p) / 0.12 : 1;
  const slide = p < 0.16 ? 1 - Math.pow(1 - p / 0.16, 3) : 1;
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
    const panDir = isEnemy ? -1 : 1;
    const ix = (w - iw) / 2 + (p - 0.5) * 36 * dpr * panDir;
    const iy = stripY + (stripH - ih) / 2;

    if (isEnemy) {
      ctx.save(); ctx.translate(w, 0); ctx.scale(-1, 1);
      ctx.drawImage(img, w - ix - iw, iy, iw, ih);
      ctx.restore();
    } else {
      ctx.drawImage(img, ix, iy, iw, ih);
    }
    const grad = ctx.createLinearGradient(0, stripY, 0, stripY + stripH);
    grad.addColorStop(0, 'rgba(6, 10, 16, 0.52)');
    grad.addColorStop(0.5, 'rgba(6, 10, 16, 0.06)');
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

  // Slide-in actual deployed commander SD portrait on the active side!
  const portraitSrc = isEnemy ? b.enemyPortraitSrc : b.playerPortraitSrc;
  const portraitImg = portraitSrc ? portraitCache.get(portraitSrc) : undefined;
  const commanderLabel = isEnemy ? (b.enemyCommanderName ?? out.cutinSpeaker) : out.cutinSpeaker;
  const accentColor = (isEnemy ? b.enemyColor : b.playerColor) ?? meta.color;

  if (portraitImg && portraitImg.complete && portraitImg.naturalWidth > 0 && open > 0.25) {
    const cardSize = Math.min(Math.round(stripH * 0.84), Math.round(188 * dpr), Math.round(w * 0.22));
    const marginX = Math.round(Math.max(20 * dpr, w * 0.045));
    const slideOffset = Math.round((1 - slide) * 140 * dpr);
    const px = isEnemy ? w - marginX - cardSize + slideOffset : marginX - slideOffset;
    const py = Math.round(stripY + (stripH - cardSize) / 2);
    const radius = Math.round(12 * dpr);

    ctx.save();
    ctx.globalAlpha = open;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 18 * dpr;
    ctx.shadowOffsetY = 6 * dpr;

    ctx.beginPath();
    ctx.roundRect(px, py, cardSize, cardSize, radius);
    ctx.fillStyle = '#141920';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, cardSize, cardSize, radius);
    ctx.clip();
    if (isEnemy) {
      ctx.translate(px + cardSize, py);
      ctx.scale(-1, 1);
      ctx.drawImage(portraitImg, 0, 0, cardSize, cardSize);
    } else {
      ctx.drawImage(portraitImg, px, py, cardSize, cardSize);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.roundRect(px, py, cardSize, cardSize, radius);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.round(4 * dpr);
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(px + 2 * dpr, py + 2 * dpr, cardSize - 4 * dpr, cardSize - 4 * dpr, Math.max(4, radius - 2 * dpr));
    ctx.strokeStyle = 'rgba(255, 232, 160, 0.75)';
    ctx.lineWidth = Math.round(1.5 * dpr);
    ctx.stroke();

    const tagH = Math.round(24 * dpr);
    const tagY = py + cardSize - tagH;
    ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
    ctx.fillRect(px + 3 * dpr, tagY, cardSize - 6 * dpr, tagH - 3 * dpr);
    ctx.font = `800 ${Math.round(12.5 * dpr)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff5d6';
    ctx.fillText(commanderLabel, px + cardSize / 2, tagY + (tagH - 3 * dpr) / 2);
    ctx.restore();
  }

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

  const quote = `${commanderLabel}: "${out.cutinLine}"`;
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

  loadCutinArt(b);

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
    camY = FIELD_MID_Y;
    camZoom = 1.0;
  }
  simPrevPhase = phase;

  if (phase === 'charge' || phase === 'clash') {
    stepSoldierPhysics(b, phase, dt, now);
  }

  // Sweeping Panoramic Camera: showcases the full 3-echelon grand legion clash,
  // zooming dynamically only during Cavalry Wedge charges & breakthrough impacts!
  const fX = frontLineX(b);
  let targetCamX = PIXEL_W / 2;
  let targetCamY = FIELD_MID_Y;
  let targetZoom = 1.0;

  if (phase === 'charge') {
    targetCamX = PIXEL_W / 2;
    targetCamY = FIELD_MID_Y;
    targetZoom = 1.0 + Math.min(1, elapsed / 1500) * 0.05;
  } else if (phase === 'clash') {
    const chargingCav = actors.filter(a => a.side === 'player' && a.isCavalryCharge && a.state === 'charge');
    if (cavCamState === 'tracking' && chargingCav.length > 0) {
      const avgX = chargingCav.reduce((s, r) => s + r.x, 0) / chargingCav.length;
      if (avgX > PIXEL_W - 42) {
        cavCamState = 'idle';
      } else {
        targetCamX = Math.max(120, Math.min(PIXEL_W - 120, avgX + 26));
        targetCamY = FIELD_MID_Y;
        targetZoom = 1.22;
      }
    } else if (cavCamState === 'impact' && now - cavImpactAt < 820) {
      targetCamX = burstFx?.x ?? fX;
      targetCamY = FIELD_MID_Y;
      targetZoom = 1.28;
    } else {
      if (cavCamState !== 'idle') cavCamState = 'idle';
      // Wide panoramic tracking centered gently on the shifting frontline
      targetCamX = PIXEL_W / 2 + (fX - PIXEL_W / 2) * 0.55;
      targetCamY = FIELD_MID_Y;
      targetZoom = 1.05;
    }
  } else if (phase === 'decision') {
    targetCamX = PIXEL_W / 2 + (fX - PIXEL_W / 2) * 0.45;
    targetCamY = FIELD_MID_Y;
    targetZoom = 1.0;
  }

  const lerp = Math.min(1, dt * (cavCamState === 'tracking' ? 7.5 : 2.4));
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
  if ((phase === 'charge' && elapsed > 1250) || (burstFx && now - burstFx.startedAt < 450)) {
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
