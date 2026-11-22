// Battle arena simulation. Pure and deterministic: same seed + same inputs →
// same battle. One tick ≈ 1/15 s at normal speed. Armies are the only actors;
// soldiers exist only on screen.
//
// Information: each side keeps its own perception of the other. Army AI, the
// enemy general and the player's crises read only that perception. Combat
// itself uses true positions (it is the physical world).
import {
  ALL_CARD_IDS,
  COUNTER_AXIS,
  MAX_CARD_PLAYS,
  TACTIC_CARDS,
  TELEGRAPH_TICKS,
  beatsAxis,
  enemyHabitOf,
  predictEnemyTelegraph,
  type CardId,
  type TacticAxis,
} from './cards.ts';
import {
  ABILITIES,
  COMBOS,
  ENEMY_PRESETS,
  KIND_NAME,
  SLOT_NAME,
  centerCombos,
  COMMANDERS,
  type AbilityId,
  type ArmyPlan,
  type Commander,
  type EnemyPreset,
  type ComboId,
  type CrisisKind,
  type GambitId,
  type Slot,
  type Stance,
  type Tag,
  type UnitKind,
} from './roster.ts';

export type Side = 'player' | 'enemy';

export const FIELD = { width: 160, height: 90 } as const;
export const FORESTS = [
  { x: 80, y: 6, r: 12 },
  { x: 80, y: 84, r: 12 },
] as const;

export interface Circle { x: number; y: number; r: number }
/** A river running top to bottom at x, crossable anywhere slowly and at fords freely. */
export interface River { x: number; halfWidth: number; fords: number[]; fordHalf: number }
export interface Terrain { id: string; name: string; forests: Circle[]; hills: Circle[]; river: River | null }

export const TERRAINS: Terrain[] = [
  { id: 'plain', name: '들판', forests: [...FORESTS], hills: [], river: null },
  { id: 'hills', name: '언덕', forests: [{ x: 80, y: 6, r: 10 }], hills: [{ x: 112, y: 45, r: 11 }, { x: 52, y: 72, r: 8 }], river: null },
  { id: 'river', name: '강', forests: [{ x: 60, y: 84, r: 9 }], hills: [], river: { x: 88, halfWidth: 3, fords: [22, 66], fordHalf: 6 } },
  { id: 'ridge', name: '능선', forests: [{ x: 80, y: 84, r: 10 }], hills: [{ x: 46, y: 45, r: 12 }, { x: 40, y: 20, r: 7 }], river: null },
  { id: 'woods', name: '숲', forests: [{ x: 80, y: 6, r: 12 }, { x: 80, y: 84, r: 12 }, { x: 100, y: 30, r: 7 }, { x: 62, y: 58, r: 7 }], hills: [], river: null },
];
export const terrainById = (id: string): Terrain => TERRAINS.find(t => t.id === id) ?? TERRAINS[0];
export const TICKS_PER_SECOND = 15;
export const TIME_LIMIT = 300 * TICKS_PER_SECOND;
export const START_ENVOYS = 3;
const CONTACT = 9.5;

interface Effect { kind: 'power' | 'speed' | 'cohesionLoss' | 'flankGuard' | 'hold'; value: number; until: number }

type Order =
  | { kind: 'attack'; targetId: string; via: { x: number; y: number }[] }
  | { kind: 'move'; x: number; y: number; hold: boolean }
  | { kind: 'face'; targetId: string; from: number };

export interface Army {
  id: string;
  side: Side;
  slot: Slot;
  kind: UnitKind;
  veteran: boolean;
  stance: Stance;
  /** Optional Unicorn-Overlord style pre-battle standing order. */
  gambit?: GambitId;
  /** Player: commander ids (center: chief, deputy, staff). Enemy: none. */
  commanders: string[];
  /** Behaviour tags: player = chief/wing commander tags; enemy = preset tags. */
  tags: Tag[];
  maxMen: number;
  men: number;
  baseMorale: number;
  morale: number;
  cohesion: number;
  fatigue: number;
  x: number;
  y: number;
  facing: number;
  homeX: number;
  homeY: number;
  status: 'ready' | 'routing' | 'gone';
  targetId: string | null;
  order: Order | null;
  pursuing: boolean;
  effects: Effect[];
  /** Distance moved since last contact; cavalry charges when it is long. */
  runUp: number;
  chargeUntil: number;
  stopUntil: number;
  rallied: boolean;
  /** Archers: ticks of shooting left. */
  arrows: number;
  /** Archers: the army being shot at this tick (for drawing). */
  shootingId: string | null;
  /** Reserves (4th/5th armies) keep pace behind their own center until given an order. */
  follow: boolean;
  /** Name of whoever leads now (changes when a chief is wounded). */
  leadName: string | null;
}

interface Seen { x: number; y: number; tick: number; px: number; py: number; ptick: number; visible: boolean; status: Army['status']; men: number; kind: UnitKind }

export interface Crisis {
  id: number;
  kind: CrisisKind;
  tick: number;
  armyId: string;
  enemyId?: string;
  title: string;
  text: string;
}

export interface CrisisOption {
  id: string;
  label: string;
  detail: string;
  envoys: number;
  commanderId?: string;
}

export interface LogEntry { tick: number; text: string; tone?: 'good' | 'bad' | 'warn' }

export interface Input { tick: number; crisisId: number; optionId: string }

export interface BattleResult { winner: Side | 'draw'; tick: number; reason: string }

export interface ActiveCardBuff {
  cardId: CardId;
  axis: TacticAxis | 'rally';
  side: Side;
  until: number;
}

export interface EnemyTelegraph {
  id: number;
  enemyArmyId: string;
  trueCardId: CardId;
  startsAt: number;
  firesAt: number;
  predictedAxis: TacticAxis | null;
  advisorName: string;
  advisorRole: string;
  warningText: string;
}

export interface TacticVisualEvent {
  seq: number;
  kind: 'card' | 'break';
  tick: number;
  side: Side;
  armyId: string;
  enemyId?: string;
  cardId: CardId;
  axis: TacticAxis | 'rally';
  commanderName: string;
  line: string;
}

export interface TacticsState {
  enabled: boolean;
  scouted: boolean;
  playerHand: CardId[];
  playerUsed: CardId[];
  playerPlaysLeft: number;
  enemyHand: CardId[];
  enemyUsed: CardId[];
  enemyPlaysLeft: number;
  activeCards: Record<string, ActiveCardBuff>;
  telegraph: EnemyTelegraph | null;
  telegraphSeq: number;
  nextEnemyCardTick: number;
  revealedEnemyAxes: TacticAxis[];
  eventSeq: number;
  lastEvent: TacticVisualEvent | null;
}

export interface Battle {
  seed: number;
  rng: number;
  tick: number;
  presetId: string;
  enemyName: string;
  flankEagerness: number;
  terrain: Terrain;
  /** Commanders available in this battle (player side), by id. */
  roster: Record<string, Commander>;
  /** Commanders wounded in this battle: out of the fight, abilities lost. */
  wounded: string[];
  /** Merit earned by commanders in this battle. */
  merit: Record<string, number>;
  /** Damage each army has dealt to each enemy army (for merit). */
  damageBy: Record<string, Record<string, number>>;
  armies: Army[];
  perception: Record<Side, Record<string, Seen>>;
  combos: ComboId[];
  envoys: number;
  usedAbilities: string[];
  crisis: Crisis | null;
  crisisSeq: number;
  /** Crisis keys already raised → tick raised. */
  raised: Record<string, number>;
  inputs: Input[];
  /** What the player saw and did. */
  log: LogEntry[];
  /** What the enemy general decided. Hidden until the battle ends. */
  enemyLog: LogEntry[];
  enemyCommitted: string[];
  /** Nobody is watching (AI against AI): the player side is run by a general too, and no crises stop the battle. */
  autoPlayer: boolean;
  /** The player's reserves are run by a general (full delegation), but crises still come up for the commander. */
  reserveGeneral: boolean;
  tactics: TacticsState;
  result: BattleResult | null;
}

// ---- small helpers ----

const rand = (b: Battle): number => {
  // mulberry32
  b.rng = (b.rng + 0x6d2b79f5) | 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const angleDiff = (a: number, b: number): number => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const inForest = (b: Battle, p: { x: number; y: number }): boolean => b.terrain.forests.some(f => dist(p, f) < f.r);
const onHill = (b: Battle, p: { x: number; y: number }): boolean => b.terrain.hills.some(h => dist(p, h) < h.r);
const atFord = (r: River, y: number): boolean => r.fords.some(f => Math.abs(y - f) < r.fordHalf);
const inRiver = (b: Battle, p: { x: number; y: number }): boolean => {
  const r = b.terrain.river;
  return Boolean(r && Math.abs(p.x - r.x) < r.halfWidth && !atFord(r, p.y));
};
export const cmdOf = (b: Battle, id: string | undefined): Commander | undefined => (id ? b.roster[id] : undefined);
const fit = (b: Battle, id: string | undefined): boolean => Boolean(id && b.roster[id] && !b.wounded.includes(id));
const other = (side: Side): Side => side === 'player' ? 'enemy' : 'player';
const alive = (a: Army): boolean => a.status !== 'gone';
const effect = (a: Army, kind: Effect['kind'], tick: number): number =>
  a.effects.filter(e => e.kind === kind && e.until > tick).reduce((m, e) => m * e.value, 1);
const hasEffect = (a: Army, kind: Effect['kind'], tick: number): boolean => a.effects.some(e => e.kind === kind && e.until > tick);

export const armyById = (b: Battle, id: string | undefined): Army | undefined => b.armies.find(a => a.id === id);
export const playerArmies = (b: Battle): Army[] => b.armies.filter(a => a.side === 'player');
export const time = (tick: number): string => {
  const s = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const armyName = (a: Army): string => {
  if (a.side === 'player') return `${SLOT_NAME[a.slot]}${a.leadName ? `(${a.leadName})` : ''}`;
  return `적 ${SLOT_NAME[a.slot]}`;
};

/** Enemy name as the player knows it: slot is guessable from position, unit type from sight. */
const seenName = (b: Battle, enemyId: string): string => {
  const seen = b.perception.player[enemyId];
  return seen ? `적 ${KIND_NAME[seen.kind]}` : '적';
};

const log = (b: Battle, text: string, tone?: LogEntry['tone']): void => { b.log.push({ tick: b.tick, text, tone }); };
const enemyLog = (b: Battle, text: string): void => { b.enemyLog.push({ tick: b.tick, text }); };

// ---- unit kinds ----

/**
 * Unit kinds, after Total War's rock-paper-scissors: cavalry rides down
 * swordsmen and archers but is stopped by spears; swordsmen cut through
 * spearmen; archers lose every melee and are there to shoot.
 */
export interface UnitProfile {
  speed: number;
  /** Turning per tick when free / when locked in melee. */
  turn: number;
  turnEngaged: number;
  melee: number;
  /** Multipliers on cohesion and morale this kind loses when hit. */
  cohesionTaken: number;
  moraleTaken: number;
  /** Cavalry charge: damage multiplier and how long it lasts after contact. */
  charge: number;
  chargeTicks: number;
  meleeFatigue: number;
  /** Archers: range, damage per tick at range, ticks of shooting. */
  range: number;
  volley: number;
  ammo: number;
}

export const UNIT: Record<UnitKind, UnitProfile> = {
  infantry: { speed: 0.13, turn: 0.06, turnEngaged: 0.022, melee: 1, cohesionTaken: 0.85, moraleTaken: 0.9, charge: 1, chargeTicks: 0, meleeFatigue: 0.025, range: 0, volley: 0, ammo: 0 },
  spear: { speed: 0.12, turn: 0.05, turnEngaged: 0.02, melee: 1, cohesionTaken: 0.8, moraleTaken: 0.9, charge: 1, chargeTicks: 0, meleeFatigue: 0.025, range: 0, volley: 0, ammo: 0 },
  cavalry: { speed: 0.3, turn: 0.12, turnEngaged: 0.04, melee: 1, cohesionTaken: 1, moraleTaken: 1, charge: 2.5, chargeTicks: 45, meleeFatigue: 0.05, range: 0, volley: 0, ammo: 0 },
  archer: { speed: 0.12, turn: 0.07, turnEngaged: 0.03, melee: 0.5, cohesionTaken: 1.4, moraleTaken: 1.3, charge: 1, chargeTicks: 0, meleeFatigue: 0.03, range: 24, volley: 0.5, ammo: 900 },
};

/**
 * Melee damage multiplier: MATCHUP[attacker][defender]. The one table to edit
 * when tuning who beats whom.
 */
export const MATCHUP: Record<UnitKind, Record<UnitKind, number>> = {
  infantry: { infantry: 1, spear: 1.35, cavalry: 0.9, archer: 1.2 },
  spear: { infantry: 0.75, spear: 1, cavalry: 1.8, archer: 1.1 },
  cavalry: { infantry: 1.3, spear: 0.45, cavalry: 1, archer: 1.7 },
  archer: { infantry: 1, spear: 1, cavalry: 1, archer: 1 },
};

/**
 * Spearmen facing the horses with their line intact ("braced") cancel the
 * charge. Hit from the side or rear, or with a broken line, they are just men.
 */
const bracedAgainst = (attacker: Army, victim: Army, where: 'front' | 'flank' | 'rear'): boolean =>
  attacker.kind === 'cavalry' && victim.kind === 'spear' && where === 'front' && victim.cohesion > 50;

const canShoot = (a: Army): boolean => a.kind === 'archer' && a.arrows > 0;

// ---- reserves ----

/** How far behind and to the side of the center the reserves keep. */
export const FOLLOW = { back: 12, side: 12 } as const;

/** The spot a reserve keeps relative to its center (in the side's own forward direction). */
export const followPoint = (side: Side, slot: Slot, center: { x: number; y: number }): { x: number; y: number } => {
  const forward = side === 'player' ? 1 : -1;
  const lateral = (slot === 'free1' ? -1 : 1) * forward;
  return { x: center.x - forward * FOLLOW.back, y: clamp(center.y + lateral * FOLLOW.side, 3, FIELD.height - 3) };
};

/** A reserve still following moves its home to its spot behind the center. */
const updateFollow = (b: Battle, a: Army): void => {
  if (!a.follow || a.order) return;
  const center = b.armies.find(c => c.side === a.side && c.slot === 'center');
  if (!center || center.status !== 'ready') { a.follow = false; return; }
  const spot = followPoint(a.side, a.slot, center);
  a.homeX = spot.x;
  a.homeY = spot.y;
};

/**
 * Order to attack a foe. If a friend is already fighting it, go around that
 * friend and come in from the side instead of pushing through our own line.
 */
const attackOrder = (b: Battle, a: Army, foe: Army): Order => {
  const friendOnIt = b.armies.some(f => f.side === a.side && f !== a && f.status === 'ready' && dist(f, foe) <= CONTACT);
  if (!friendOnIt) return { kind: 'attack', targetId: foe.id, via: [] };
  const sideSign = a.y >= foe.y ? 1 : -1;
  const back = a.side === 'player' ? -1 : 1;
  return { kind: 'attack', targetId: foe.id, via: [{ x: foe.x + back * 2, y: clamp(foe.y + sideSign * 13, 3, FIELD.height - 3) }] };
};

/**
 * A reserve that is still following, or was told to hold, waits for enemies to
 * come close. Once sent somewhere to fight it acts like any line army there.
 */
const waiting = (a: Army): boolean => a.slot.startsWith('free') && (a.follow || a.stance === 'hold');

/** Gives a reserve an order: from now on it goes where it is sent, not after the center. */
const commit = (a: Army, order: Order): void => {
  a.order = order;
  a.follow = false;
  a.stance = 'attack';
};

// ---- setup ----

const PLAYER_HOMES: Record<Slot, [number, number]> = {
  center: [34, 45], left: [34, 22], right: [34, 68], free1: [22, 33], free2: [22, 57],
};
const enemyHome = (slot: Slot): [number, number] => {
  const [x, y] = PLAYER_HOMES[slot];
  // The enemy faces the other way, so its left wing is at the bottom.
  return [FIELD.width - x, FIELD.height - y];
};

const makeArmy = (
  side: Side, slot: Slot, kind: UnitKind, men: number, veteran: boolean, stance: Stance, commanders: string[], tags: Tag[],
): Army => {
  men = Math.max(1, Math.floor(Number.isFinite(men) ? men : 1));
  const [x, y] = side === 'player' ? PLAYER_HOMES[slot] : enemyHome(slot);
  const morale = veteran ? 82 : 72;
  return {
    id: `${side}-${slot}`, side, slot, kind, veteran, stance, commanders, tags,
    maxMen: men, men, baseMorale: morale, morale, cohesion: 100, fatigue: 0,
    x, y, facing: side === 'player' ? 0 : Math.PI, homeX: x, homeY: y,
    status: 'ready', targetId: null, order: null, pursuing: false, effects: [],
    runUp: 0, chargeUntil: 0, stopUntil: 0, rallied: false,
    arrows: UNIT[kind].ammo, shootingId: null, follow: slot.startsWith('free'), leadName: null,
  };
};

const DEFAULT_ROSTER: Record<string, Commander> = Object.fromEntries(COMMANDERS.map(c => [c.id, c]));

export const centerTeam = (plan: ArmyPlan[], roster: Record<string, Commander> = DEFAULT_ROSTER) => {
  const center = plan.find(p => p.slot === 'center');
  const [chief, deputy, staff] = (center?.commanders ?? []).map(id => roster[id]?.tags);
  return { chief, deputy, staff };
};

/** Battles fought together in the center before two commanders read each other without words. */
export const COMRADE_BOND = 3;
export const bondKey = (a: string, b: string): string => [a, b].sort().join('|');

export interface BattleOptions {
  terrain?: Terrain | string;
  /** Player-side commanders by id (default: the arena's eight). */
  roster?: Commander[];
  /** Holding ground: the enemy's morale bonus (territory defense, castles). */
  defenderBonus?: number;
  /** The same for the player when the player holds the ground (counterattacks). */
  attackerBonus?: number;
  /** Both sides run by generals; for battles between AI factions. */
  autoPlayer?: boolean;
  /** Only the player's reserves run by a general (crises still raised). */
  reserveGeneral?: boolean;
  /** How well pairs of commanders know each other from fighting together ("a|b" sorted → battles). */
  bonds?: Record<string, number>;
  /** Enables the finite tactical card mind-game + enemy telegraphs. */
  tacticalCards?: boolean;
  /** Whether the player scouted the enemy commander's tactical habits before battle. */
  scouted?: boolean;
}

export const createBattle = (seed: number, plan: ArmyPlan[], enemy: EnemyPreset | string, options: BattleOptions = {}): Battle => {
  const preset = typeof enemy === 'string' ? ENEMY_PRESETS.find(p => p.id === enemy) ?? ENEMY_PRESETS[0] : enemy;
  const roster = options.roster ? Object.fromEntries(options.roster.map(c => [c.id, c])) : DEFAULT_ROSTER;
  const terrain = typeof options.terrain === 'string' ? terrainById(options.terrain) : options.terrain ?? TERRAINS[0];
  const armies = [
    ...plan.map(p => {
      const lead = roster[p.commanders[0] ?? ''];
      const stance = p.gambit === 'hold' || p.gambit === 'support' ? 'hold' : p.gambit ? 'attack' : p.stance;
      const a = makeArmy('player', p.slot, p.kind, p.men, p.veteran, stance, p.commanders, lead?.tags ?? []);
      a.gambit = p.gambit;
      if (p.gambit && p.gambit !== 'support') a.follow = false;
      if (p.gambit === 'support') a.follow = true;
      a.leadName = lead?.name ?? null;
      return a;
    }),
    ...preset.armies.map(p => makeArmy('enemy', p.slot, p.kind, p.men, p.veteran, p.stance, [], p.tags)),
  ];
  const b: Battle = {
    seed, rng: seed | 0, tick: 0, presetId: preset.id, enemyName: preset.name, flankEagerness: preset.flankEagerness,
    terrain, roster, wounded: [], merit: {}, damageBy: {},
    armies, perception: { player: {}, enemy: {} }, combos: centerCombos(centerTeam(plan, roster)),
    envoys: START_ENVOYS, usedAbilities: [], crisis: null, crisisSeq: 0, raised: {}, inputs: [],
    log: [], enemyLog: [], enemyCommitted: [], autoPlayer: Boolean(options.autoPlayer), reserveGeneral: Boolean(options.reserveGeneral),
    tactics: {
      enabled: Boolean(options.tacticalCards),
      scouted: options.scouted ?? true,
      playerHand: [...ALL_CARD_IDS],
      playerUsed: [],
      playerPlaysLeft: MAX_CARD_PLAYS,
      enemyHand: [...enemyHabitOf(preset.id).hand],
      enemyUsed: [],
      enemyPlaysLeft: MAX_CARD_PLAYS,
      activeCards: {},
      telegraph: null,
      telegraphSeq: 0,
      nextEnemyCardTick: 120,
      revealedEnemyAxes: [],
      eventSeq: 0,
      lastEvent: null,
    },
    result: null,
  };
  // Commanders who have fought side by side in the center before: their own combo.
  const centerIds = (plan.find(p => p.slot === 'center')?.commanders ?? []).filter(Boolean);
  if (centerIds.some((x, i) => centerIds.slice(i + 1).some(y => (options.bonds?.[bondKey(x, y)] ?? 0) >= COMRADE_BOND))) {
    b.combos.push('comrades');
  }
  for (const [side, bonus] of [['enemy', options.defenderBonus], ['player', options.attackerBonus]] as const) {
    if (!bonus) continue;
    for (const a of b.armies.filter(x => x.side === side)) {
      a.baseMorale += Math.round(bonus * 40);
      a.morale = a.baseMorale;
    }
  }
  for (const a of b.armies) {
    a.y += (rand(b) - 0.5) * 3;
    a.morale += Math.round((rand(b) - 0.5) * 6);
  }
  log(b, `전투 개시 · 전장: ${terrain.name}.`);
  for (const id of b.combos) log(b, `중앙군 조합 「${COMBOS[id].name}」 — ${COMBOS[id].effect}`, 'good');
  // Opening plans: mobile cavalry wings (or any army with 'flank' gambit) swing around the enemy center.
  for (const a of b.armies) {
    const flankByGambit = a.gambit === 'flank';
    const flankByTag = !a.gambit && a.kind === 'cavalry' && a.stance === 'attack' && (a.slot === 'left' || a.slot === 'right') && a.tags.includes('mobile');
    if (flankByGambit || flankByTag) {
      const edgeY = a.y < FIELD.height / 2 ? 12 : FIELD.height - 12;
      const enemyCenter = b.armies.find(e => e.side !== a.side && e.slot === 'center')!;
      a.order = { kind: 'attack', targetId: enemyCenter.id, via: [{ x: 80, y: edgeY }, { x: enemyCenter.homeX + (a.side === 'player' ? 8 : -8), y: edgeY }] };
      if (a.side === 'player') log(b, `${armyName(a)}: 측면 우회 작전으로 적 중앙을 노린다.`);
      else enemyLog(b, `${armyName(a)}이(가) 처음부터 측면 우회에 나섰다.`);
    }
  }
  perceive(b, 'player');
  perceive(b, 'enemy');
  return b;
};

/** What an army will do on its own, in one line, for the plan screen. */
export const planBehaviour = (p: ArmyPlan, roster: Record<string, Commander> = DEFAULT_ROSTER): string => {
  if (p.slot.startsWith('free')) return p.kind === 'archer'
    ? '중앙군 뒤를 따라다닌다 · 사거리에 들어온 적은 쏜다 · 보내면 그쪽으로 간다'
    : '중앙군 뒤를 따라다닌다 · 가까이 온 적만 상대 · 보내면 그쪽으로 간다';
  if (p.kind === 'archer') return `${p.stance === 'attack' ? '사거리까지 다가가' : '제자리에서'} 쏜다 · 적이 붙으면 물러서고, 잡히면 약하다 · 화살은 1분치`;
  const tags = roster[p.commanders[0] ?? '']?.tags ?? [];
  const wing = p.slot === 'left' || p.slot === 'right';
  if (wing && p.kind === 'cavalry' && p.stance === 'attack' && tags.includes('mobile')) return '시작하자마자 바깥쪽으로 돌아 적 중앙의 측면을 친다. 그동안 이 자리가 빈다';
  const parts: string[] = [];
  parts.push(p.stance === 'attack' ? '앞의 적에게 전진' : '제자리에서 다가오는 적만 상대');
  if (tags.includes('aggressive')) parts.push('적이 무너지면 쫓으려 함');
  if (tags.includes('cautious')) parts.push('느리지만 쫓지 않음');
  if (tags.includes('steadfast')) parts.push('대형이 잘 안 무너짐');
  if (tags.length === 0) parts.push('지휘관 없음: 스스로 대응하지 못함');
  return parts.join(' · ');
};

// ---- perception ----

const visionRange = (b: Battle, viewer: Army): number => {
  let range = 34;
  if (viewer.tags.includes('perceptive')) range += 10;
  if (onHill(b, viewer)) range += 10;
  if (viewer.side === 'player') {
    const staff = cmdOf(b, armyById(b, 'player-center')?.commanders[2] ?? '');
    if (staff?.tags.includes('perceptive')) range += 14;
  }
  return range;
};

const perceive = (b: Battle, side: Side): void => {
  const viewers = b.armies.filter(a => a.side === side && alive(a));
  for (const target of b.armies.filter(a => a.side !== side)) {
    const seen = b.perception[side][target.id];
    const visible = alive(target) && viewers.some(v => {
      const range = visionRange(b, v);
      return dist(v, target) <= (inForest(b, target) ? Math.min(range, 10 + (range - 34) / 2) : range);
    });
    if (!visible) {
      if (seen) seen.visible = false;
      continue;
    }
    if (!seen) {
      b.perception[side][target.id] = { x: target.x, y: target.y, tick: b.tick, px: target.x, py: target.y, ptick: b.tick, visible: true, status: target.status, men: target.men, kind: target.kind };
      continue;
    }
    if (b.tick - seen.ptick >= 10 || !seen.visible) { seen.px = seen.x; seen.py = seen.y; seen.ptick = seen.tick; }
    Object.assign(seen, { x: target.x, y: target.y, tick: b.tick, visible: true, status: target.status, men: target.men, kind: target.kind });
  }
};

/** Enemies this side may act on: seen now or within the last 2 seconds. */
const known = (b: Battle, side: Side): { army: Army; seen: Seen }[] =>
  b.armies
    .filter(a => a.side !== side && alive(a))
    .map(a => ({ army: a, seen: b.perception[side][a.id] }))
    .filter((e): e is { army: Army; seen: Seen } => Boolean(e.seen) && (e.seen.visible || b.tick - e.seen.tick < 30));

// ---- army decisions ----

const laneY = (a: Army): number => a.homeY;

const chooseTarget = (b: Battle, a: Army): void => {
  if (a.status !== 'ready' || a.order?.kind === 'attack' || a.order?.kind === 'move') return;
  const current = armyById(b, a.targetId ?? undefined);
  if (a.pursuing && current && current.status === 'routing') return;
  a.pursuing = false;
  const enemies = known(b, a.side).filter(e => e.seen.status !== 'routing' || dist(a, e.seen) < CONTACT);
  if (enemies.length === 0) { a.targetId = null; return; }
  const free = waiting(a);
  const holdRadius = free ? 14 : 26;
  const candidates = a.stance === 'hold' || free
    ? enemies.filter(e => dist({ x: a.homeX, y: a.homeY }, e.seen) < holdRadius || dist(a, e.seen) < CONTACT + 2)
    : enemies;
  let best: Army | null = null;
  let bestScore = Infinity;
  for (const e of candidates) {
    const score = dist(a, e.seen) + 2.2 * Math.abs(e.seen.y - laneY(a));
    if (score < bestScore) { bestScore = score; best = e.army; }
  }
  a.targetId = best?.id ?? null;
};

/**
 * A general: runs one side's reserves from what that side has seen. The enemy
 * always has one; the player side gets one only in battles nobody watches
 * (AI against AI).
 */
const general = (b: Battle, side: Side): void => {
  const foe = other(side);
  // +1 when "forward" is toward larger x (the player side), -1 for the enemy.
  const fwd = side === 'player' ? 1 : -1;
  const note = (text: string) => (side === 'enemy' ? enemyLog(b, text) : log(b, text));
  const mine = b.armies.filter(a => a.side === side);
  const seen = known(b, side);
  const seenCenter = seen.find(e => e.army.slot === 'center');
  // Archers it can see, close enough to be shooting at its armies.
  const shooters = seen.filter(e => e.army.kind === 'archer' && e.seen.status === 'ready'
    && mine.some(m => m.status === 'ready' && dist(m, e.seen) <= UNIT.archer.range + 2));
  for (const f of mine.filter(a => a.slot.startsWith('free') && a.status === 'ready' && !b.enemyCommitted.includes(a.id))) {
    if (f.kind !== 'archer' && shooters.length > 0 && b.tick > 300) {
      const prey = shooters.sort((p, q) => dist(f, p.seen) - dist(f, q.seen))[0];
      commit(f, { kind: 'attack', targetId: prey.army.id, via: [] });
      b.enemyCommitted.push(f.id);
      note(`화살을 쏘는 적 궁병을 잡으라고 ${armyName(f)}을(를) 보냈다.`);
      continue;
    }
    if (f.kind === 'cavalry') {
      if (b.tick < 150 || !seenCenter) continue;
      // Exposure on each edge: the other side's wing there is broken, missing, busy or pushed far forward.
      const exposure = (top: boolean): boolean => {
        const wing = b.armies.find(a => a.side === foe && (a.slot === 'left' || a.slot === 'right') && (a.homeY < FIELD.height / 2) === top);
        const wingSeen = wing ? b.perception[side][wing.id] : undefined;
        if (!wingSeen || wingSeen.status !== 'ready') return true;
        const busy = mine.some(m => m.status === 'ready' && dist(m, wingSeen) < CONTACT + 1);
        const advanced = side === 'enemy' ? wingSeen.x > 70 : wingSeen.x < FIELD.width - 70;
        return busy || advanced;
      };
      const options = [true, false].filter(exposure);
      if (options.length === 0 || rand(b) > b.flankEagerness * 0.25) continue;
      const top = options.length === 2 ? rand(b) < 0.5 : options[0];
      const edgeY = top ? 9 : FIELD.height - 9;
      const archers = seen.find(e => e.army.kind === 'archer' && e.seen.status === 'ready');
      const goal = archers ?? seenCenter;
      const midX = side === 'enemy' ? 84 : FIELD.width - 84;
      commit(f, { kind: 'attack', targetId: goal.army.id, via: [{ x: midX, y: edgeY }, { x: goal.seen.x + fwd * 16, y: (edgeY + goal.seen.y) / 2 }] });
      b.enemyCommitted.push(f.id);
      note(`${armyName(f)}을(를) ${top ? '위쪽' : '아래쪽'} 숲길로 돌려 ${archers ? '상대 궁병' : '상대 중앙 뒤'}을(를) 노렸다.`);
    } else {
      const ownWingBroken = mine.find(a => (a.slot === 'left' || a.slot === 'right') && a.status !== 'ready');
      const ownCenter = mine.find(a => a.slot === 'center')!;
      if (ownWingBroken) {
        const x = ownWingBroken.homeX + fwd * 6;
        commit(f, { kind: 'move', x, y: ownWingBroken.homeY, hold: true });
        f.stance = 'hold';
        f.homeX = x;
        f.homeY = ownWingBroken.homeY;
        b.enemyCommitted.push(f.id);
        note(`${armyName(f)}(으)로 무너진 ${SLOT_NAME[ownWingBroken.slot]} 자리를 메웠다.`);
      } else if (ownCenter.status === 'ready' && ownCenter.morale < 62 && seenCenter && inContact(b, ownCenter).length > 0) {
        commit(f, { kind: 'attack', targetId: seenCenter.army.id, via: [{ x: seenCenter.seen.x - fwd * 12, y: seenCenter.seen.y + (f.y < 45 ? -10 : 10) }] });
        b.enemyCommitted.push(f.id);
        note(`흔들리는 중앙을 돕기 위해 ${armyName(f)}을(를) 투입했다.`);
      }
    }
  }
};

// ---- movement ----


const centerSpeedFactor = (b: Battle, a: Army): number => {
  if (a.side !== 'player' || a.slot !== 'center') return 1;
  let f = 1;
  if (b.combos.includes('cautious_clash')) f *= 0.85;
  if (b.combos.includes('reins')) f *= 0.9;
  return f;
};

const activeCardOf = (b: Battle, a: Army): ActiveCardBuff | undefined => {
  const c = b.tactics.activeCards[a.id];
  return c && c.until > b.tick ? c : undefined;
};

const speedOf = (b: Battle, a: Army): number => {
  let s = UNIT[a.kind].speed * (1 - a.fatigue / 300) * effect(a, 'speed', b.tick) * centerSpeedFactor(b, a);
  if (activeCardOf(b, a)?.cardId === 'wedge_charge') s *= 1.35;
  if (a.tags.includes('aggressive')) s *= 1.08;
  if (a.tags.includes('cautious')) s *= 0.92;
  if (inForest(b, a)) s *= 0.6;
  if (inRiver(b, a)) s *= 0.35;
  return s;
};

const inContact = (b: Battle, a: Army): Army[] =>
  b.armies.filter(e => e.side !== a.side && e.status !== 'gone' && dist(a, e) <= CONTACT);

const turnToward = (a: Army, angle: number, engaged = false): void => {
  const rate = engaged ? UNIT[a.kind].turnEngaged : UNIT[a.kind].turn;
  const d = angleDiff(angle, a.facing);
  a.facing += clamp(d, -rate, rate);
};

const stepToward = (b: Battle, a: Army, gx: number, gy: number, stopAt: number): boolean => {
  let x = gx;
  let y = gy;
  // Across a river and close to it: head for the nearest ford first.
  const r = b.terrain.river;
  if (r && Math.sign(a.x - r.x) !== Math.sign(gx - r.x) && Math.abs(a.x - r.x) < 14 && !atFord(r, a.y)) {
    const ford = r.fords.reduce((p, q) => Math.abs(q - a.y) < Math.abs(p - a.y) ? q : p);
    if (Math.abs(ford - a.y) < 30) { x = r.x; y = ford; }
  }
  const d = Math.hypot(x - a.x, y - a.y);
  const angle = Math.atan2(y - a.y, x - a.x);
  if (Math.hypot(gx - a.x, gy - a.y) <= stopAt + 0.05) return true;
  turnToward(a, angle);
  const s = Math.min(speedOf(b, a), x === gx && y === gy ? d - stopAt : d);
  a.x = clamp(a.x + Math.cos(angle) * s, 1, FIELD.width - 1);
  a.y = clamp(a.y + Math.sin(angle) * s, 1, FIELD.height - 1);
  a.runUp += s;
  return false;
};

/** How close an army walks up to its target: archers stop inside their range. */
const approachDistance = (a: Army): number => canShoot(a) ? UNIT.archer.range - 3 : CONTACT - 1;

/**
 * Archers with arrows: stand and shoot at a visible enemy in range; step back
 * from an enemy that closes in. Returns true when it handled the move.
 */
const skirmish = (b: Battle, a: Army): boolean => {
  const near = known(b, a.side).filter(e => e.seen.visible && e.seen.status === 'ready');
  const threat = near.filter(e => dist(a, e.seen) < 13).sort((p, q) => dist(a, p.seen) - dist(a, q.seen))[0];
  if (threat) {
    const away = Math.atan2(a.y - threat.seen.y, a.x - threat.seen.x);
    const tx = clamp(a.x + Math.cos(away) * 6, 2, FIELD.width - 2);
    const ty = clamp(a.y + Math.sin(away) * 6, 2, FIELD.height - 2);
    stepToward(b, a, tx, ty, 0);
    a.facing = away + Math.PI;
    return true;
  }
  if (a.order?.kind === 'attack' && a.order.via.length > 0) return false;
  const inRange = near.filter(e => dist(a, e.seen) <= UNIT.archer.range);
  if (inRange.length === 0) return false;
  const target = inRange.find(e => e.army.id === a.targetId) ?? inRange.sort((p, q) => dist(a, p.seen) - dist(a, q.seen))[0];
  turnToward(a, Math.atan2(target.seen.y - a.y, target.seen.x - a.x));
  return true;
};

/** Cavalry on a flanking route keeps riding past anyone who bars the way (taking hits) instead of stopping to fight. */
const ridingPast = (a: Army): boolean => a.kind === 'cavalry' && a.order?.kind === 'attack' && a.order.via.length > 0;

const move = (b: Battle, a: Army): void => {
  if (a.status === 'gone') return;
  if (a.status === 'routing') {
    const edgeX = a.side === 'player' ? -5 : FIELD.width + 5;
    const angle = Math.atan2(a.homeY - a.y, edgeX - a.x);
    a.facing = angle;
    const s = UNIT[a.kind].speed * 1.1;
    a.x += Math.cos(angle) * s;
    a.y += Math.sin(angle) * s * 0.3;
    return;
  }
  const contacts = inContact(b, a);
  if (contacts.length > 0 && !ridingPast(a)) {
    // Stand and fight; face the primary foe.
    const facingFoe = a.order?.kind === 'face' && b.tick >= a.order.from ? armyById(b, a.order.targetId) : undefined;
    const primary = facingFoe && contacts.includes(facingFoe) ? facingFoe : contacts.find(c => c.id === a.targetId) ?? contacts[0];
    turnToward(a, Math.atan2(primary.y - a.y, primary.x - a.x), true);
    if (a.kind === 'cavalry' && a.runUp >= 12) a.chargeUntil = b.tick + UNIT.cavalry.chargeTicks;
    a.runUp = 0;
    return;
  }
  if (b.tick < a.stopUntil || hasEffect(a, 'hold', b.tick)) return;
  updateFollow(b, a);
  if (canShoot(a) && skirmish(b, a)) return;

  const order = a.order;
  if (order?.kind === 'face') {
    const foe = armyById(b, order.targetId);
    if (!foe || foe.status !== 'ready') { a.order = null; return; }
    if (b.tick >= order.from) turnToward(a, Math.atan2(foe.y - a.y, foe.x - a.x));
    return;
  }
  if (order?.kind === 'move') {
    if (stepToward(b, a, order.x, order.y, 0.5)) {
      if (order.hold) { a.homeX = order.x; a.homeY = order.y; }
      a.order = null;
    }
    return;
  }
  if (order?.kind === 'attack') {
    const target = armyById(b, order.targetId);
    if (!target || target.status === 'gone') { a.order = null; return; }
    if (order.via.length > 0) {
      const wp = order.via[0];
      if (stepToward(b, a, wp.x, wp.y, 2)) order.via.shift();
      return;
    }
    // Final approach: go where this side last saw the target.
    const seen = b.perception[a.side][target.id];
    const goal = seen?.visible ? target : seen ?? target;
    if (stepToward(b, a, goal.x, goal.y, approachDistance(a))) {
      if (!seen?.visible) a.order = null;
    }
    a.targetId = target.id;
    return;
  }
  const target = armyById(b, a.targetId ?? undefined);
  const seen = target ? b.perception[a.side][target.id] : undefined;
  if (target && seen) {
    stepToward(b, a, seen.x, seen.y, approachDistance(a));
    return;
  }
  // No enemy in sight: an attacking army marches up its own lane to find one.
  if (a.stance === 'attack' && !waiting(a)) {
    stepToward(b, a, a.side === 'player' ? FIELD.width - 30 : 30, laneY(a), 0.5);
    return;
  }
  stepToward(b, a, a.homeX, a.homeY, 0.5);
  if (dist(a, { x: a.homeX, y: a.homeY }) < 1) turnToward(a, a.side === 'player' ? 0 : Math.PI);
};

const separate = (b: Battle): void => {
  const live = b.armies.filter(a => a.status === 'ready');
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const p = live[i];
      const q = live[j];
      if (p.side !== q.side) continue;
      const d = dist(p, q);
      if (d >= 9 || d === 0) continue;
      const push = (9 - d) * 0.05;
      const dy = (q.y - p.y) / d;
      const dx = (q.x - p.x) / d;
      p.x -= dx * push; p.y -= dy * push;
      q.x += dx * push; q.y += dy * push;
    }
  }
};

// ---- combat ----

const K = 0.00038;

const powerMods = (b: Battle, a: Army, victim: Army): number => {
  let m = effect(a, 'power', b.tick);
  if (a.veteran) m *= 1.2;
  // The real skill of whoever leads this army now.
  if (a.side === 'player') {
    const lead = a.commanders.slice(0, a.slot === 'center' ? 2 : 1).find(id => fit(b, id));
    m *= cmdOf(b, lead)?.prowess ?? 1;
  }
  if (a.morale < 30) m *= 0.75;
  if (a.side === 'player' && a.slot === 'center') {
    if (b.combos.includes('offensive_rhythm') && victim.morale < 50) m *= 1.15;
    if (b.combos.includes('reins')) m *= 1.1;
    if (b.combos.includes('comrades')) m *= 1.1;
  }
  return m;
};

const sideMultiplier = (b: Battle, victim: Army, attacker: Army): { mult: number; where: 'front' | 'flank' | 'rear' } => {
  const bearing = Math.atan2(attacker.y - victim.y, attacker.x - victim.x);
  const off = Math.abs(angleDiff(bearing, victim.facing));
  let where: 'front' | 'flank' | 'rear' = off <= 0.96 ? 'front' : off <= 2.18 ? 'flank' : 'rear';
  if (where !== 'front' && hasEffect(victim, 'flankGuard', b.tick)) where = 'front';
  let mult = where === 'front' ? 1 : where === 'flank' ? 1.7 : 2.4;
  if (where !== 'front' && victim.side === 'player' && victim.slot === 'center' && b.combos.includes('iron_wall')) mult -= 0.4;
  return { mult, where };
};

const combat = (b: Battle): void => {
  const damage = new Map<Army, { men: number; morale: number; cohesion: number }>();
  const add = (v: Army, men: number, morale: number, cohesion: number) => {
    const d = damage.get(v) ?? { men: 0, morale: 0, cohesion: 0 };
    d.men += men; d.morale += morale; d.cohesion += cohesion;
    damage.set(v, d);
  };
  for (const a of b.armies) {
    if (a.status !== 'ready') continue;
    const contacts = inContact(b, a);
    if (contacts.length === 0 || ridingPast(a)) continue;
    const victim = contacts.find(c => c.id === a.targetId) ?? contacts.reduce((p, q) => dist(a, p) <= dist(a, q) ? p : q);
    let mult = UNIT[a.kind].melee * (0.5 + a.morale / 200) * (0.55 + a.cohesion / 220) * (1 - a.fatigue / 250) * powerMods(b, a, victim);
    const { mult: sideMult, where } = sideMultiplier(b, victim, a);
    const myCard = activeCardOf(b, a);
    const foeCard = activeCardOf(b, victim);
    // Feint/volley breaks spear bracing; iron phalanx blocks cavalry charges.
    const braced = bracedAgainst(a, victim, where) && myCard?.cardId !== 'feint_volley';
    const phalanxHold = foeCard?.cardId === 'iron_phalanx';
    const charging = a.kind === 'cavalry' && b.tick <= a.chargeUntil && !braced && !phalanxHold;
    if (charging) mult *= UNIT.cavalry.charge;
    // A spear line caught from the side or disrupted by feint_volley loses its edge against horses.
    mult *= a.kind === 'cavalry' && victim.kind === 'spear' && !braced ? 1 : MATCHUP[a.kind][victim.kind];
    if (myCard?.cardId === 'wedge_charge') mult *= phalanxHold ? 0.85 : 1.35;
    if (myCard?.cardId === 'iron_phalanx') mult *= 1.35;
    if (myCard?.cardId === 'feint_volley') mult *= (where !== 'front' || victim.kind === 'spear' ? 1.35 : 1.15);
    if (phalanxHold) mult *= 0.65;
    if (victim.status === 'routing') mult *= 1.6;
    if (onHill(b, a) && !onHill(b, victim)) mult *= 1.2;
    if (inRiver(b, victim)) mult *= 1.3;
    if (inRiver(b, a)) mult *= 0.8;
    const noise = 0.85 + rand(b) * 0.3;
    const men = a.men * K * mult * sideMult * noise;
    const shock = (charging ? 0.25 : 0) + (myCard?.cardId === 'wedge_charge' && !phalanxHold ? 0.12 : 0);
    const morale = (where === 'front' ? 0.02 : where === 'flank' ? 0.08 : 0.14) + shock;
    const cohesion = (where === 'front' ? 0.08 : where === 'flank' ? 0.25 : 0.4) + shock + (myCard?.cardId === 'feint_volley' ? 0.35 : 0);
    add(victim, men, morale, cohesion);
    credit(b, a, victim, men);
    a.fatigue = Math.min(100, a.fatigue + UNIT[a.kind].meleeFatigue);
    if (victim.side === 'player' && where !== 'front') {
      const key = `hit:${a.id}:${victim.id}`;
      if (!(key in b.raised) && !(`flank:${a.id}` in b.raised)) {
        b.raised[key] = b.tick;
        log(b, `${armyName(victim)}이(가) ${where === 'rear' ? '후방' : '측면'}에서 기습당했다!`, 'bad');
      }
    }
  }
  // Archers shoot at what their side can see, within range, when not in melee.
  for (const a of b.armies) {
    a.shootingId = null;
    if (a.status !== 'ready' || !canShoot(a) || inContact(b, a).length > 0) continue;
    const targets = known(b, a.side).filter(e => e.seen.visible && dist(a, e.army) <= UNIT.archer.range);
    if (targets.length === 0) continue;
    const t = targets.find(e => e.army.id === a.targetId) ?? targets.sort((p, q) => dist(a, p.army) - dist(a, q.army))[0];
    const victim = t.army;
    let mult = UNIT.archer.volley * (0.5 + a.morale / 200) * (0.55 + a.cohesion / 220) * powerMods(b, a, victim);
    if (activeCardOf(b, a)?.cardId === 'feint_volley') mult *= 1.4;
    if (activeCardOf(b, victim)?.cardId === 'iron_phalanx') mult *= 0.7;
    if (victim.kind === 'cavalry') mult *= 1.15;
    if (victim.status === 'routing') mult *= 1.2;
    if (inForest(b, victim)) mult *= 0.5;
    // Shooting into a melee: aim carefully past friends.
    if (inContact(b, victim).length > 0) mult *= 0.7;
    const shot = a.men * K * mult * (0.85 + rand(b) * 0.3);
    add(victim, shot, 0.03, 0.04);
    credit(b, a, victim, shot);
    a.arrows -= 1;
    a.shootingId = victim.id;
    if (a.arrows === 0 && a.side === 'player') log(b, `${armyName(a)}의 화살이 떨어졌다.`, 'warn');
  }
  for (const [v, d] of damage) {
    if (v.status === 'gone') continue;
    const lossScale = UNIT[v.kind].moraleTaken * (v.veteran ? 0.8 : 1) * (v.tags.includes('inspiring') ? 0.85 : 1);
    let cohesionScale = UNIT[v.kind].cohesionTaken * effect(v, 'cohesionLoss', b.tick) * (v.tags.includes('steadfast') ? 0.7 : 1);
    if (v.side === 'player' && v.slot === 'center' && b.combos.includes('spear_shield')) cohesionScale *= 0.7;
    if (v.side === 'player' && v.slot === 'center' && b.combos.includes('comrades')) cohesionScale *= 0.85;
    const men = Math.min(v.men, d.men);
    v.men -= men;
    if (v.status === 'ready') {
      v.morale -= (men / v.maxMen * 110 + d.morale) * lossScale;
      v.cohesion = Math.max(0, v.cohesion - d.cohesion * cohesionScale);
      v.fatigue = Math.min(100, v.fatigue + 0.025);
    }
  }
};

// ---- commanders: merit, wounds, succession ----

const credit = (b: Battle, a: Army, victim: Army, men: number): void => {
  (b.damageBy[victim.id] ??= {})[a.id] = (b.damageBy[victim.id]?.[a.id] ?? 0) + men;
};

const addMerit = (b: Battle, a: Army, points: number): void => {
  for (const id of a.commanders) if (fit(b, id)) b.merit[id] = (b.merit[id] ?? 0) + points;
};

/** Who leads the army now: the first unwounded of chief and deputy (wings: their one commander). */
const refreshLead = (b: Battle, a: Army): void => {
  const leadId = a.commanders.slice(0, a.slot === 'center' ? 2 : 1).find(id => fit(b, id));
  const lead = cmdOf(b, leadId);
  a.tags = lead?.tags ?? [];
  a.leadName = lead?.name ?? null;
};

const wound = (b: Battle, a: Army, id: string): void => {
  if (!fit(b, id)) return;
  const wasLead = a.leadName === b.roster[id].name;
  b.wounded.push(id);
  refreshLead(b, a);
  const name = b.roster[id].name;
  if (wasLead && a.leadName) log(b, `${name} 부상! ${a.leadName}이(가) ${SLOT_NAME[a.slot]} 지휘를 이어받는다.`, 'bad');
  else if (wasLead) log(b, `${name} 부상! ${SLOT_NAME[a.slot]}은(는) 지휘관 없이 싸운다.`, 'bad');
  else log(b, `${name} 부상으로 물러났다.`, 'bad');
};

/** Heavy losses and routs can wound the commanders riding with an army. */
const woundCheck = (b: Battle, a: Army, routed: boolean): void => {
  if (a.side !== 'player') return;
  for (const id of a.commanders) {
    if (!fit(b, id)) continue;
    if (rand(b) < (routed ? 0.35 : 0.004)) wound(b, a, id);
  }
};

/** When an enemy army breaks, the armies that hurt it most share the credit. */
const meritForRout = (b: Battle, broken: Army): void => {
  const dealt = b.damageBy[broken.id] ?? {};
  const top = Object.entries(dealt).sort((p, q) => q[1] - p[1])[0];
  const winner = top ? armyById(b, top[0]) : undefined;
  if (winner && winner.side === 'player') addMerit(b, winner, 2);
};

// ---- status ----

const updateStatus = (b: Battle): void => {
  for (const a of b.armies) {
    if (a.status === 'gone') continue;
    const engaged = inContact(b, a).length > 0;
    if (a.status === 'ready') {
      const nearbyRout = b.armies.some(f => f.side === a.side && f !== a && f.status === 'routing' && dist(f, a) < 22);
      if (nearbyRout) a.morale -= 0.05;
      if (!engaged) {
        if (a.morale < a.baseMorale - 10) a.morale += 0.03;
        a.cohesion = Math.min(100, a.cohesion + (hasEffect(a, 'hold', b.tick) ? 0.3 : 0.15));
        a.fatigue = Math.max(0, a.fatigue - 0.02);
      }
      a.morale = clamp(a.morale, 0, 100);
      if (engaged && a.men < a.maxMen * 0.7) woundCheck(b, a, false);
      if (a.morale < 12 || a.men < a.maxMen * 0.08) {
        a.status = 'routing';
        woundCheck(b, a, true);
        if (a.side === 'enemy') meritForRout(b, a);
        a.order = null;
        a.targetId = null;
        if (a.side === 'player') log(b, `${armyName(a)}이(가) 무너져 달아난다!`, 'bad');
        else if (b.perception.player[a.id]?.visible) log(b, `${seenName(b, a.id)} 부대가 무너져 달아난다.`, 'good');
        else enemyLog(b, `${armyName(a)}이(가) 무너졌다 (아군은 보지 못함).`);
      }
    } else if (a.status === 'routing') {
      const chased = b.armies.some(e => e.side !== a.side && e.status === 'ready' && dist(e, a) < 18);
      if (!chased) a.morale += 0.06;
      const offField = a.x < 0 || a.x > FIELD.width;
      if (offField || a.men < a.maxMen * 0.05) {
        a.status = 'gone';
        if (a.side === 'player') log(b, `${armyName(a)}이(가) 전장을 떠났다.`, 'bad');
      } else if (!a.rallied && !chased && a.morale >= 28 && (a.commanders.some(id => fit(b, id)) || (a.side === 'enemy' && a.tags.length > 0))) {
        a.status = 'ready';
        a.rallied = true;
        a.cohesion = 40;
        a.homeX = a.x;
        a.homeY = a.y;
        if (a.side === 'player') log(b, `${armyName(a)}이(가) 대열을 다시 세웠다.`, 'good');
      }
    }
  }
};

// ---- pursuit ----

const pursuitCheck = (b: Battle): void => {
  for (const a of b.armies) {
    if (a.status !== 'ready' || a.pursuing) continue;
    const target = armyById(b, a.targetId ?? undefined);
    if (!target || target.status !== 'routing') continue;
    if (a.side === 'enemy' || b.autoPlayer) {
      if (a.tags.includes('aggressive')) {
        a.pursuing = true;
        enemyLog(b, `${armyName(a)}이(가) 무너진 상대를 쫓아갔다.`);
      }
      continue;
    }
    if (!a.tags.includes('aggressive')) continue;
    const key = `pursuit:${a.id}:${target.id}`;
    if (key in b.raised) continue;
    b.raised[key] = b.tick;
    if (a.slot === 'center' && b.combos.includes('cautious_clash')) {
      const staff = cmdOf(b, a.commanders[2]);
      log(b, `${staff?.name ?? '참모'}이(가) 중앙군의 추격을 제지했다. 「신중론과의 충돌」`, 'warn');
      continue;
    }
    const lead = cmdOf(b, a.commanders[0]);
    raise(b, {
      kind: 'pursuit', armyId: a.id, enemyId: target.id,
      title: `${lead?.name ?? armyName(a)}: "추격하겠습니다!"`,
      text: `${seenName(b, target.id)} 부대가 무너졌습니다. ${armyName(a)}이(가) 쫓아가려 합니다. 쫓으면 적을 더 깎지만 전열에 구멍이 납니다.`,
    });
    return;
  }
  // Pursuers stop when the quarry is gone or they run too deep.
  for (const a of b.armies) {
    if (!a.pursuing) continue;
    const target = armyById(b, a.targetId ?? undefined);
    const tooDeep = a.side === 'player' ? a.x > 150 : a.x < 10;
    if (!target || target.status !== 'routing' || tooDeep) {
      a.pursuing = false;
      a.targetId = null;
      if (a.side === 'player' && target) log(b, `${armyName(a)}이(가) 추격을 마치고 돌아선다.`);
    }
  }
};

// ---- crises (player side, from player perception only) ----

const raise = (b: Battle, c: Omit<Crisis, 'id' | 'tick'>): void => {
  b.crisis = { ...c, id: ++b.crisisSeq, tick: b.tick };
  log(b, c.title, 'warn');
};

const flankWarnRange = (b: Battle): number => {
  const staff = cmdOf(b, armyById(b, 'player-center')?.commanders[2] ?? '');
  return 34 + (staff?.tags.some(t => t === 'cautious' || t === 'perceptive') ? 12 : 0);
};

const detectCrisis = (b: Battle): void => {
  if (b.crisis) return;
  const mine = b.armies.filter(a => a.side === 'player' && a.status === 'ready');
  // 1. An enemy army we can see is closing on one of our armies from the side or rear.
  const range = flankWarnRange(b);
  for (const [enemyId, seen] of Object.entries(b.perception.player)) {
    if (!seen.visible || seen.status !== 'ready' || seen.tick === seen.ptick || seen.kind === 'archer') continue;
    const key = `flank:${enemyId}`;
    if (key in b.raised && b.tick - b.raised[key] < 300) continue;
    const vx = (seen.x - seen.px) / (seen.tick - seen.ptick);
    const vy = (seen.y - seen.py) / (seen.tick - seen.ptick);
    const speed = Math.hypot(vx, vy);
    if (speed < 0.05) continue;
    if (mine.some(m => dist(m, seen) <= CONTACT)) continue;
    let pick: Army | null = null;
    for (const t of mine) {
      const d = dist(t, seen);
      if (d > range) continue;
      // Only armies that are pinned (fighting or holding still) can be caught on the flank.
      const pinned = inContact(b, t).length > 0 || Boolean(t.shootingId) || (!t.order && dist(t, { x: t.homeX, y: t.homeY }) < 2 && !t.targetId);
      if (!pinned) continue;
      const bearing = Math.atan2(seen.y - t.y, seen.x - t.x);
      if (Math.abs(angleDiff(bearing, t.facing)) < 1.2) continue;
      const toward = (vx * (t.x - seen.x) + vy * (t.y - seen.y)) / (d * speed);
      if (toward < 0.6) continue;
      if (!pick || d < dist(pick, seen)) pick = t;
    }
    if (!pick) continue;
    b.raised[key] = b.tick;
    raise(b, {
      kind: 'flank', armyId: pick.id, enemyId,
      title: pick.kind === 'archer' ? `${seenName(b, enemyId)}이(가) ${armyName(pick)}을(를) 노린다` : `${seenName(b, enemyId)} 우회 움직임 포착`,
      text: `${seenName(b, enemyId)} 약 ${Math.round(seen.men / 50) * 50}이(가) ${armyName(pick)}의 ${Math.abs(angleDiff(Math.atan2(seen.y - pick.y, seen.x - pick.x), pick.facing)) > 2.2 ? '후방' : '측면'}으로 다가오고 있습니다.`,
    });
    return;
  }
  // 2. A wing has broken.
  for (const slot of ['left', 'right'] as const) {
    const wing = armyById(b, `player-${slot}`)!;
    const key = `wing:${slot}`;
    if (wing.status === 'routing' && !(key in b.raised)) {
      b.raised[key] = b.tick;
      raise(b, {
        kind: 'wing', armyId: wing.id,
        title: `${SLOT_NAME[slot]} 붕괴`,
        text: `${armyName(wing)}이(가) 무너졌습니다. 중앙군 ${slot === 'left' ? '왼쪽' : '오른쪽'} 측면이 비었습니다.`,
      });
      return;
    }
  }
  // 3. The center is wavering.
  const center = armyById(b, 'player-center')!;
  if (center.status === 'ready' && center.morale > 62) delete b.raised.center;
  if (center.status === 'ready' && center.morale < 50 && !('center' in b.raised) && inContact(b, center).length > 0) {
    b.raised.center = b.tick;
    raise(b, {
      kind: 'center', armyId: center.id,
      title: '중앙군이 흔들린다',
      text: `${armyName(center)}의 사기가 떨어지고 있습니다 (병력 ${Math.round(center.men)} / ${center.maxMen}). 이대로면 무너질 수 있습니다.`,
    });
  }
};

// ---- crisis options ----

const freeArmies = (b: Battle): Army[] =>
  b.armies.filter(a => a.side === 'player' && a.slot.startsWith('free') && a.status === 'ready' && !a.order);

const nearestFree = (b: Battle, to: { x: number; y: number }): Army | undefined =>
  freeArmies(b).sort((p, q) => dist(p, to) - dist(q, to))[0];

const delegateText = (b: Battle, crisis: Crisis): string => {
  const a = armyById(b, crisis.armyId)!;
  const lead = cmdOf(b, a.commanders[0] ?? '');
  if (crisis.kind === 'pursuit') return `${lead?.name ?? armyName(a)}의 뜻대로 추격한다`;
  if (!lead) return '아무도 대응하지 않는다';
  const tags = lead.tags;
  if (crisis.kind === 'flank') {
    if (tags.includes('cautious') || tags.includes('steadfast')) return `${lead.name}이(가) 스스로 방향을 돌려 맞선다 (조금 늦게)`;
    if (tags.includes('aggressive')) return `${lead.name}은(는) 무시하고 앞의 적을 더 세게 민다`;
    return `${lead.name}이(가) 지켜본다`;
  }
  if (crisis.kind === 'center') {
    if (tags.includes('steadfast')) return `${lead.name}이(가) 그 자리에서 버티며 대열을 추스른다`;
    if (tags.includes('cautious')) return `${lead.name}이(가) 조금 물러나 숨을 고른다`;
    return `${lead.name}은(는) 그대로 싸운다`;
  }
  return '그대로 둔다';
};

export const crisisOptions = (b: Battle): CrisisOption[] => {
  const c = b.crisis;
  if (!c) return [];
  const army = armyById(b, c.armyId)!;
  const enemy = armyById(b, c.enemyId);
  const opts: CrisisOption[] = [];
  if (c.kind === 'pursuit') {
    return [
      { id: 'allow', label: '추격 허가', detail: '무너진 적을 끝까지 쫓는다. 전열에 구멍이 생긴다.', envoys: 0 },
      { id: 'deny', label: '제자리 유지', detail: '쫓지 않고 다음 적을 상대한다.', envoys: 0 },
    ];
  }
  const free = nearestFree(b, enemy ?? army);
  if (c.kind === 'flank' && enemy) {
    if (free) opts.push({ id: `free:${free.id}`, label: `${armyName(free)} 투입해 차단`, detail: `${KIND_NAME[free.kind]} ${Math.round(free.men)}이(가) 다가오는 적을 막는다. 이 군대는 다른 위기에 쓸 수 없게 된다.`, envoys: 1 });
    opts.push({ id: 'face', label: `${armyName(army)} 방향 전환`, detail: '다가오는 적 쪽으로 돌아선다. 지금 싸우는 적에게 측면을 내줄 수 있다.', envoys: 1 });
  }
  if (c.kind === 'center') {
    if (free) opts.push({ id: `free:${free.id}`, label: `${armyName(free)} 중앙 증원`, detail: `${KIND_NAME[free.kind]} ${Math.round(free.men)}이(가) 중앙의 적에게 달려든다. 예비 병력이 줄어든다.`, envoys: 1 });
    opts.push({ id: 'pullback', label: '중앙군 후퇴 재정비', detail: '15걸음 물러나 대열을 추스른다. 전선을 내준다.', envoys: 2 });
  }
  if (c.kind === 'wing') {
    if (free) opts.push({ id: `free:${free.id}`, label: `${armyName(free)}(으)로 빈자리 메우기`, detail: `${KIND_NAME[free.kind]} ${Math.round(free.men)}이(가) 무너진 ${SLOT_NAME[army.slot]} 자리로 간다.`, envoys: 1 });
  }
  // Commanders' own abilities.
  for (const pa of b.armies.filter(a => a.side === 'player' && a.status === 'ready')) {
    for (const cid of pa.commanders) {
      const cmd = cmdOf(b, cid);
      if (!cmd || b.usedAbilities.includes(cid) || b.wounded.includes(cid)) continue;
      const ability = ABILITIES[cmd.ability];
      if (!ability.crises.includes(c.kind)) continue;
      if (!abilityApplies(b, cmd.ability, pa, c)) continue;
      opts.push({ id: `ability:${cid}`, label: `${cmd.name} 「${ability.name}」`, detail: `${ability.summary}. 대가: ${ability.cost}.`, envoys: 0, commanderId: cid });
    }
  }
  opts.push({ id: 'delegate', label: '현장에 맡긴다', detail: delegateText(b, c), envoys: 0 });
  return opts;
};

const abilityApplies = (b: Battle, id: AbilityId, own: Army, c: Crisis): boolean => {
  const enemy = armyById(b, c.enemyId);
  switch (id) {
    case 'frontal_push': return inContact(b, own).length > 0;
    case 'intercept': return Boolean(enemy) || c.kind === 'wing';
    case 'predict': return freeArmies(b).length > 0;
    case 'shield_wall': return own.id === c.armyId || (c.kind === 'wing' && own.slot === 'center');
    case 'counterattack': return own.id === c.armyId;
    case 'orderly_retreat': return own.id === c.armyId || (c.kind === 'wing' && own.slot === 'center');
    case 'harass': return Boolean(enemy && b.perception.player[enemy.id]?.visible);
    case 'rally_all': return true;
  }
};

// ---- applying a choice ----

const sendFree = (b: Battle, free: Army, crisis: Crisis, fast: boolean): void => {
  const army = armyById(b, crisis.armyId)!;
  const enemy = armyById(b, crisis.enemyId);
  if (crisis.kind === 'wing') {
    commit(free, { kind: 'move', x: army.homeX, y: army.homeY, hold: true });
    free.stance = 'hold';
  } else if (crisis.kind === 'center') {
    const foe = inContact(b, army)[0];
    if (foe) commit(free, attackOrder(b, free, foe));
  } else if (enemy) {
    commit(free, { kind: 'attack', targetId: enemy.id, via: [] });
  }
  free.stance = 'attack';
  if (fast) free.effects.push({ kind: 'speed', value: 1.6, until: b.tick + 300 });
};

const applyAbility = (b: Battle, cid: string, crisis: Crisis): void => {
  const cmd = cmdOf(b, cid)!;
  const own = b.armies.find(a => a.side === 'player' && a.commanders.includes(cid))!;
  const enemy = armyById(b, crisis.enemyId);
  const t = b.tick;
  b.usedAbilities.push(cid);
  b.merit[cid] = (b.merit[cid] ?? 0) + 1;
  switch (cmd.ability) {
    case 'frontal_push':
      own.effects.push({ kind: 'power', value: 1.45, until: t + 200 });
      own.cohesion = Math.max(0, own.cohesion - 20);
      break;
    case 'intercept': {
      const foe = enemy ?? inContact(b, own)[0];
      if (foe) {
        foe.stopUntil = t + 90;
        foe.cohesion = Math.max(0, foe.cohesion - 35);
        foe.morale -= 10;
      }
      own.effects.push({ kind: 'power', value: 0.7, until: t + 150 });
      break;
    }
    case 'predict': {
      const free = nearestFree(b, enemy ?? own);
      if (free) sendFree(b, free, crisis, true);
      break;
    }
    case 'shield_wall':
      own.effects.push({ kind: 'flankGuard', value: 1, until: t + 250 }, { kind: 'hold', value: 1, until: t + 250 });
      break;
    case 'counterattack':
      own.morale = Math.min(100, own.morale + 20);
      own.effects.push({ kind: 'power', value: 1.3, until: t + 150 });
      own.fatigue = Math.min(100, own.fatigue + 25);
      break;
    case 'orderly_retreat':
      own.order = { kind: 'move', x: own.x - 14, y: own.y, hold: true };
      own.effects.push({ kind: 'speed', value: 1.5, until: t + 120 });
      own.cohesion = Math.min(100, own.cohesion + 30);
      own.morale = Math.min(100, own.morale + 8);
      break;
    case 'harass':
      if (enemy) {
        enemy.morale -= 22;
        enemy.cohesion = Math.max(0, enemy.cohesion - 25);
      }
      break;
    case 'rally_all':
      for (const a of b.armies.filter(x => x.side === 'player')) {
        if (a.status === 'ready') a.morale = Math.min(100, a.morale + 12);
        else if (a.status === 'routing' && dist(a, own) < 30) a.morale += 15;
      }
      break;
  }
  log(b, `${cmd.name}${cmd.line ? `: "${cmd.line}"` : ''} 「${ABILITIES[cmd.ability].name}」`, 'good');
};

const applyDelegate = (b: Battle, crisis: Crisis): void => {
  const a = armyById(b, crisis.armyId)!;
  const lead = cmdOf(b, a.commanders[0] ?? '');
  const tags = lead?.tags ?? [];
  if (crisis.kind === 'pursuit') {
    a.pursuing = true;
    return;
  }
  if (crisis.kind === 'flank' && crisis.enemyId) {
    if (tags.includes('cautious') || tags.includes('steadfast')) a.order = { kind: 'face', targetId: crisis.enemyId, from: b.tick + 20 };
    else if (tags.includes('aggressive')) a.effects.push({ kind: 'power', value: 1.1, until: b.tick + 100 });
  }
  if (crisis.kind === 'center') {
    if (tags.includes('steadfast')) a.effects.push({ kind: 'cohesionLoss', value: 0.6, until: b.tick + 150 });
    else if (tags.includes('cautious')) a.order = { kind: 'move', x: a.x - 6, y: a.y, hold: true };
  }
};

/** Answer for commanders under strict orders: let the crisis pass. Not offered in the player's list. */
export const HOLD_ORDERS = 'hold-orders';

export const choose = (b: Battle, optionId: string): boolean => {
  const crisis = b.crisis;
  if (!crisis) return false;
  // A commander under strict orders does not improvise: the crisis passes without a response.
  if (optionId === HOLD_ORDERS) {
    b.inputs.push({ tick: b.tick, crisisId: crisis.id, optionId });
    log(b, `${crisis.title} — 명령대로 대응하지 않았다.`);
    b.crisis = null;
    return true;
  }
  const option = crisisOptions(b).find(o => o.id === optionId);
  if (!option || option.envoys > b.envoys) return false;
  b.inputs.push({ tick: b.tick, crisisId: crisis.id, optionId });
  b.envoys -= option.envoys;
  const army = armyById(b, crisis.armyId)!;
  if (optionId === 'allow') { army.pursuing = true; log(b, `${armyName(army)}에 추격을 허가했다.`); }
  else if (optionId === 'deny') { army.targetId = null; log(b, `${armyName(army)}에 제자리를 지키게 했다.`); }
  else if (optionId === 'face' && crisis.enemyId) { army.order = { kind: 'face', targetId: crisis.enemyId, from: b.tick }; log(b, `${armyName(army)}: 방향 전환.`); }
  else if (optionId === 'pullback') {
    army.order = { kind: 'move', x: army.x - 15, y: army.y, hold: true };
    army.cohesion = Math.min(100, army.cohesion + 20);
    log(b, `${armyName(army)}: 후퇴해 재정비한다.`);
  } else if (optionId.startsWith('free:')) {
    const free = armyById(b, optionId.slice(5))!;
    sendFree(b, free, crisis, false);
    log(b, `${armyName(free)} 출동.`);
  } else if (optionId.startsWith('ability:')) applyAbility(b, optionId.slice(8), crisis);
  else if (optionId === 'delegate') { applyDelegate(b, crisis); log(b, `현장에 맡겼다: ${delegateText(b, crisis)}.`); }
  b.crisis = null;
  return true;
};

// ---- orders outside crises ----

export type Lane = 'left' | 'center' | 'right';
export const LANE_NAME: Record<Lane, string> = { left: '좌익', center: '중앙', right: '우익' };

/** Free armies the player may send right now, and what it costs. */
export const freeOrderCost = 1;

/** Sends a free army to support a lane: it attacks the enemy the lane's army is fighting, or takes the lane's place. */
export const orderFree = (b: Battle, armyId: string, lane: Lane): boolean => {
  if (b.crisis || b.result || b.envoys < freeOrderCost) return false;
  const free = armyById(b, armyId);
  if (!free || free.side !== 'player' || !free.slot.startsWith('free') || free.status !== 'ready') return false;
  b.inputs.push({ tick: b.tick, crisisId: 0, optionId: `order:${armyId}:${lane}` });
  b.envoys -= freeOrderCost;
  const laneArmy = armyById(b, `player-${lane}`)!;
  // The enemy the lane is fighting, or the nearest one we can see coming at it.
  const foe = laneArmy.status !== 'ready' ? undefined : inContact(b, laneArmy)[0]
    ?? known(b, 'player').filter(e => e.seen.visible && e.seen.status === 'ready' && dist(laneArmy, e.seen) < 18)
      .sort((p, q) => dist(laneArmy, p.seen) - dist(laneArmy, q.seen))[0]?.army;
  if (foe) commit(free, attackOrder(b, free, foe));
  else {
    commit(free, { kind: 'move', x: laneArmy.status === 'ready' ? laneArmy.x - 8 : laneArmy.homeX, y: laneArmy.homeY, hold: true });
    free.homeY = laneArmy.homeY;
  }
  free.stance = 'attack';
  log(b, `${armyName(free)}을(를) ${LANE_NAME[lane]}에 보냈다.`);
  return true;
};

// ---- tactical cards, RPS counter-breaks, enemy telegraphs ----

const activateCard = (b: Battle, side: Side, cardId: CardId, army: Army): void => {
  const def = TACTIC_CARDS[cardId];
  if (cardId === 'rally_cry') {
    army.morale = Math.min(100, army.morale + 22);
    army.cohesion = Math.min(100, army.cohesion + 20);
    if (army.status === 'routing') army.status = 'ready';
    army.effects.push({ kind: 'flankGuard', value: 1, until: b.tick + def.durationTicks });
  }
  b.tactics.activeCards[army.id] = { cardId, axis: def.axis, side, until: b.tick + def.durationTicks };

  // Record enemy habit axis when seen firing.
  if (side === 'enemy' && def.axis !== 'rally' && !b.tactics.revealedEnemyAxes.includes(def.axis)) {
    b.tactics.revealedEnemyAxes.push(def.axis);
  }

  // Check for RPS Counter-Break against opposing engaged/nearby enemy with an active card!
  const opposing = b.armies
    .filter(e => e.side !== side && e.status !== 'gone' && (army.targetId === e.id || e.targetId === army.id || dist(army, e) < 28))
    .sort((p, q) => dist(army, p) - dist(army, q));

  let brokenTarget: Army | undefined;
  let selfBrokenBy: Army | undefined;
  for (const foe of opposing) {
    const fBuff = activeCardOf(b, foe);
    if (!fBuff) continue;
    if (beatsAxis(def.axis, fBuff.axis)) {
      brokenTarget = foe;
      break;
    }
    if (beatsAxis(fBuff.axis, def.axis)) {
      selfBrokenBy = foe;
      break;
    }
  }

  const commanderName = side === 'player'
    ? (army.leadName ?? SLOT_NAME[army.slot])
    : `${b.enemyName} 지휘관`;

  if (brokenTarget) {
    delete b.tactics.activeCards[brokenTarget.id];
    brokenTarget.morale = Math.max(5, brokenTarget.morale - 14);
    brokenTarget.cohesion = Math.max(5, brokenTarget.cohesion - 22);
    b.tactics.eventSeq += 1;
    b.tactics.lastEvent = {
      seq: b.tactics.eventSeq,
      kind: 'break',
      tick: b.tick,
      side,
      armyId: army.id,
      enemyId: brokenTarget.id,
      cardId,
      axis: def.axis,
      commanderName,
      line: def.cutinLine,
    };
    if (side === 'player') {
      log(b, `상성 역전! ${armyName(army)}의 「${def.name}」이(가) ${seenName(b, brokenTarget.id)}의 전술을 깨뜨렸다!`, 'good');
    } else {
      log(b, `역카운터! ${seenName(b, army.id)}의 「${def.name}」에 ${armyName(brokenTarget)}의 전술이 깨졌다!`, 'bad');
    }
    return;
  }

  if (selfBrokenBy) {
    // Fired into an already-waiting counter-card!
    delete b.tactics.activeCards[army.id];
    army.morale = Math.max(5, army.morale - 14);
    army.cohesion = Math.max(5, army.cohesion - 22);
    const winnerBuff = activeCardOf(b, selfBrokenBy)!;
    const winnerDef = TACTIC_CARDS[winnerBuff.cardId];
    const winnerName = selfBrokenBy.side === 'player'
      ? (selfBrokenBy.leadName ?? SLOT_NAME[selfBrokenBy.slot])
      : `${b.enemyName} 지휘관`;
    b.tactics.eventSeq += 1;
    b.tactics.lastEvent = {
      seq: b.tactics.eventSeq,
      kind: 'break',
      tick: b.tick,
      side: selfBrokenBy.side,
      armyId: selfBrokenBy.id,
      enemyId: army.id,
      cardId: winnerBuff.cardId,
      axis: winnerBuff.axis,
      commanderName: winnerName,
      line: winnerDef.cutinLine,
    };
    if (selfBrokenBy.side === 'player') {
      log(b, `상성 역전! 기다리고 있던 ${armyName(selfBrokenBy)}의 「${winnerDef.name}」이(가) 적의 「${def.name}」을(를) 산산조각냈다!`, 'good');
    } else {
      log(b, `역카운터! 적의 「${winnerDef.name}」에 ${armyName(army)}의 「${def.name}」이(가) 막혔다!`, 'bad');
    }
    return;
  }

  b.tactics.eventSeq += 1;
  b.tactics.lastEvent = {
    seq: b.tactics.eventSeq,
    kind: 'card',
    tick: b.tick,
    side,
    armyId: army.id,
    cardId,
    axis: def.axis,
    commanderName,
    line: def.cutinLine,
  };
  if (side === 'player') {
    log(b, `${armyName(army)}: 전술 카드 「${def.name}」 발동!`, 'good');
  } else if (b.perception.player[army.id]?.visible) {
    log(b, `${seenName(b, army.id)}이(가) 「${def.name}」 전술을 펼쳤다!`, 'warn');
  }
};

/** Player plays one of their finite tactical cards on an allied army (works even while paused). */
export const playTacticCard = (b: Battle, cardId: CardId, armyId: string): boolean => {
  if (!b.tactics.enabled || b.result || b.crisis) return false;
  if (b.tactics.playerPlaysLeft <= 0) return false;
  if (!b.tactics.playerHand.includes(cardId) || b.tactics.playerUsed.includes(cardId)) return false;
  const army = armyById(b, armyId);
  if (!army || army.side !== 'player' || army.status === 'gone') return false;
  if (cardId !== 'rally_cry' && army.status !== 'ready') return false;
  b.inputs.push({ tick: b.tick, crisisId: 0, optionId: `card:${cardId}:${armyId}` });
  b.tactics.playerUsed.push(cardId);
  b.tactics.playerPlaysLeft -= 1;
  activateCard(b, 'player', cardId, army);
  return true;
};

const pickEnemyCard = (b: Battle, enemyArmy: Army): CardId | null => {
  const avail = b.tactics.enemyHand.filter(c => !b.tactics.enemyUsed.includes(c));
  if (avail.length === 0) return null;

  // 1. If fighting a player army with an active card, 70% chance enemy tries to counter-play!
  const nearbyPlayer = b.armies.find(p => p.side === 'player' && p.status === 'ready' && dist(enemyArmy, p) < 28 && activeCardOf(b, p));
  if (nearbyPlayer) {
    const pBuff = activeCardOf(b, nearbyPlayer)!;
    if (pBuff.axis !== 'rally' && rand(b) < 0.72) {
      const counterAxis = COUNTER_AXIS[pBuff.axis];
      const counterCard = avail.find(c => TACTIC_CARDS[c].axis === counterAxis);
      if (counterCard) return counterCard;
    }
  }

  // 2. Otherwise follow enemy general's habit (first available preferred card, with a 25% feint/surprise chance).
  const habit = enemyHabitOf(b.presetId);
  if (rand(b) < 0.75) {
    for (const axis of habit.preferred) {
      const c = avail.find(id => TACTIC_CARDS[id].axis === axis);
      if (c) return c;
    }
  }
  return avail[Math.floor(rand(b) * avail.length) % avail.length];
};

const stepTactics = (b: Battle): void => {
  // Clean up expired active card buffs.
  for (const [id, buff] of Object.entries(b.tactics.activeCards)) {
    if (buff.until <= b.tick) delete b.tactics.activeCards[id];
  }
  if (!b.tactics.enabled || b.autoPlayer) return;

  // Resolve active enemy telegraph when its wind-up completes.
  const tg = b.tactics.telegraph;
  if (tg) {
    const enemyArmy = armyById(b, tg.enemyArmyId);
    if (!enemyArmy || enemyArmy.status !== 'ready') {
      b.tactics.telegraph = null;
      return;
    }
    if (b.tick >= tg.firesAt) {
      b.tactics.telegraph = null;
      b.tactics.enemyUsed.push(tg.trueCardId);
      b.tactics.enemyPlaysLeft -= 1;
      b.tactics.nextEnemyCardTick = b.tick + 180 + Math.floor(rand(b) * 90);
      activateCard(b, 'enemy', tg.trueCardId, enemyArmy);
    }
    return;
  }

  // Consider opening a new enemy telegraph if enemy has cards left and is visibly engaged/close.
  if (b.tactics.enemyPlaysLeft <= 0 || b.tick < b.tactics.nextEnemyCardTick) return;
  if (b.tick % 15 !== 0) return;

  const candidates = b.armies.filter(e =>
    e.side === 'enemy' && e.status === 'ready' && !activeCardOf(b, e) &&
    b.perception.player[e.id]?.visible &&
    b.armies.some(p => p.side === 'player' && p.status === 'ready' && dist(e, p) < 24),
  );
  if (candidates.length === 0) return;

  const chosen = candidates.find(e => inContact(b, e).length > 0) ?? candidates[0];
  const cardId = pickEnemyCard(b, chosen);
  if (!cardId) return;

  const pred = predictEnemyTelegraph(b, chosen, cardId, b.tactics.scouted);
  b.tactics.telegraphSeq += 1;
  b.tactics.telegraph = {
    id: b.tactics.telegraphSeq,
    enemyArmyId: chosen.id,
    trueCardId: cardId,
    startsAt: b.tick,
    firesAt: b.tick + TELEGRAPH_TICKS,
    predictedAxis: pred.predictedAxis,
    advisorName: pred.advisorName,
    advisorRole: pred.advisorRole,
    warningText: pred.warningText,
  };
};

// ---- end ----

/** Share of the side's starting troops whose armies have broken (routing or gone). */
export const brokenShare = (b: Battle, side: Side): number => {
  const all = b.armies.filter(a => a.side === side);
  const total = all.reduce((s, a) => s + a.maxMen, 0);
  return all.filter(a => a.status !== 'ready').reduce((s, a) => s + a.maxMen, 0) / total;
};
export const DEFEAT_SHARE = 0.6;
/** At the time limit, one side wins only if its foe has this much more of its army broken. */
export const TIMEOUT_MARGIN = 0.2;
const checkEnd = (b: Battle): void => {
  const p = brokenShare(b, 'player') >= DEFEAT_SHARE;
  const e = brokenShare(b, 'enemy') >= DEFEAT_SHARE;
  if (p || e) {
    const winner: Side | 'draw' = p && e ? 'draw' : p ? 'enemy' : 'player';
    b.result = { winner, tick: b.tick, reason: `${winner === 'enemy' ? '아군' : '적군'} 병력의 60% 이상이 무너졌다` };
  } else if (b.tick >= TIME_LIMIT) {
    const gap = brokenShare(b, 'enemy') - brokenShare(b, 'player');
    b.result = {
      winner: gap >= TIMEOUT_MARGIN ? 'player' : gap <= -TIMEOUT_MARGIN ? 'enemy' : 'draw',
      tick: b.tick,
      reason: `시간 종료 · 무너진 병력 아군 ${Math.round(brokenShare(b, 'player') * 100)}% / 적 ${Math.round(brokenShare(b, 'enemy') * 100)}%`,
    };
  }
  if (b.result) log(b, b.result.winner === 'player' ? '승리!' : b.result.winner === 'enemy' ? '패배.' : '무승부.', b.result.winner === 'player' ? 'good' : 'bad');
};

// ---- main step ----

const stepGambits = (b: Battle): void => {
  if (b.tick % 15 !== 0) return;
  for (const a of b.armies) {
    if (a.side !== 'player' || a.status !== 'ready' || !a.gambit) continue;

    // 'support': follow behind center, then auto-rush to reinforce a threatened allied front!
    if (a.gambit === 'support' && a.follow && !a.order) {
      const allies = b.armies
        .filter(f => f.side === 'player' && f.id !== a.id && f.status === 'ready')
        .map(f => ({ f, foes: inContact(b, f) }))
        .filter(x => x.foes.length > 0);
      const needy = allies
        .filter(x => x.f.morale < 75 || x.foes.length >= 2 || b.tick >= 200)
        .sort((p, q) => p.f.morale - q.f.morale)[0];
      if (needy) {
        const threat = needy.foes[0];
        commit(a, attackOrder(b, a, threat));
        a.stance = 'attack';
        log(b, `${armyName(a)}이(가) 위기 지원 작전으로 ${armyName(needy.f)} 전선에 자동 출동!`, 'good');
      }
      continue;
    }

    // 'hunt_archers': prioritize visible enemy archers when not locked in melee.
    if (a.gambit === 'hunt_archers' && inContact(b, a).length === 0) {
      const archer = known(b, 'player')
        .filter(e => e.seen.visible && e.seen.status === 'ready' && e.army.kind === 'archer')
        .sort((p, q) => dist(a, p.seen) - dist(a, q.seen))[0]?.army;
      if (archer && a.targetId !== archer.id) {
        a.targetId = archer.id;
        a.order = attackOrder(b, a, archer);
      }
    }
  }
};

/** Advances one tick. Does nothing while a crisis waits for the player or after the end. */
export const step = (b: Battle): void => {
  if (b.result || b.crisis) return;
  perceive(b, 'player');
  perceive(b, 'enemy');
  if (b.tick % 10 === 0) for (const a of b.armies) chooseTarget(b, a);
  if (b.tick % 20 === 0) {
    general(b, 'enemy');
    if (b.autoPlayer || b.reserveGeneral) general(b, 'player');
  }
  stepGambits(b);
  for (const a of b.armies) move(b, a);
  separate(b);
  stepTactics(b);
  combat(b);
  updateStatus(b);
  pursuitCheck(b);
  if (!b.autoPlayer) detectCrisis(b);
  checkEnd(b);
  b.tick += 1;
};

/** Runs to the end, answering every crisis with `pick` (default: leave it to the field). */
export const runHeadless = (b: Battle, pick: (b: Battle, options: CrisisOption[]) => string = () => 'delegate', maxTicks = TIME_LIMIT + 10): Battle => {
  for (let i = 0; i < maxTicks * 2 && !b.result; i++) {
    if (b.crisis) choose(b, pick(b, crisisOptions(b)));
    else step(b);
  }
  return b;
};

/** Rebuilds a battle from its seed, plan and recorded inputs. */
export const replay = (
  seed: number, plan: ArmyPlan[], enemy: EnemyPreset | string, inputs: Input[], untilTick: number, options: BattleOptions = {},
): Battle => {
  const b = createBattle(seed, plan, enemy, options);
  let i = 0;
  while (b.tick < untilTick && !b.result) {
    while (inputs[i]?.crisisId === 0 && inputs[i].tick === b.tick && !b.crisis) {
      const opt = inputs[i++].optionId;
      if (opt.startsWith('card:')) {
        const [, cardId, armyId] = opt.split(':');
        playTacticCard(b, cardId as CardId, armyId);
      } else {
        const [, armyId, lane] = opt.split(':');
        orderFree(b, armyId, lane as Lane);
      }
    }
    if (b.crisis) {
      const input = inputs[i++];
      if (!input || input.crisisId !== b.crisis.id) break;
      choose(b, input.optionId);
    } else step(b);
  }
  return b;
};

/** What the player is allowed to see of the enemy: last-seen ghosts for hidden armies. */
export const playerView = (b: Battle) =>
  b.armies
    .filter(a => a.side === 'enemy')
    .map(a => ({ army: a, seen: b.perception.player[a.id] }))
    .filter(e => e.seen && (e.seen.visible || b.tick - e.seen.tick < 15 * TICKS_PER_SECOND))
    .map(e => ({ id: e.army.id, slot: e.army.slot, ...e.seen! }));
