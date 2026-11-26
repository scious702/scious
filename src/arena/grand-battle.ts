// Simple, Tactical 3-Unit Deployment & Command-Momentum Battle Engine
// - Symmetric Command Momentum (지휘 기세 0..100): prevents blind card-mashing;
//   forces timing, reading enemy deployments, and punishing openings.
// - True 3-Way Counter Triangle:
//   * Infantry Shield Wall (보병) > Cavalry Charge (기병): blocks & shatters cavalry (-195 men, -15 cmd).
//   * Archers (궁병) > Infantry Shield Wall (보병): piercing volley shreds dense shields (+50% arrow dmg, -1.8s shield).
//   * Cavalry Charge (기병) > Archers (궁병): flank overrun wipes rear archers (+135 bonus dmg, +4.5 front).
import { COMMANDERS, ENEMY_PRESETS, type Commander } from './roster.ts';
import { storyCommanderOf } from '../regional/story-cast.ts';

export type GrandPhase = 'split_standoff' | 'charge' | 'clash' | 'decision' | 'reveal' | 'cutin' | 'result';
export type DeployCardId = 'infantry' | 'archer' | 'cavalry';
export const DEPLOY_CARDS: DeployCardId[] = ['infantry', 'archer', 'cavalry'];

export const MAX_CMD = 100;
export const START_CMD = 60;
export const HOLD_CMD_BONUS = 14;
export const STALL_CMD_THRESHOLD = 92;
export const STALL_TRIGGER_SEC = 2.2;

export type BattleDifficultyTier = 1 | 2 | 3;

export interface BattleTierMeta {
  tier: BattleDifficultyTier;
  label: string;
  shortLabel: string;
  telegraphSec: number;
  feintChance: number;
  fogTelegraph: boolean;
  comboReadRate: number;
  lastStandAt: number;
  summary: string;
}

export const BATTLE_TIER_META: Record<BattleDifficultyTier, BattleTierMeta> = {
  1: {
    tier: 1,
    label: '1단계 · 정규 야전',
    shortLabel: '난이도 ★',
    telegraphSec: 1.55,
    feintChance: 0,
    fogTelegraph: false,
    comboReadRate: 0.68,
    lastStandAt: 0,
    summary: '정직한 전조(1.5초) · 단일 병종 대응',
  },
  2: {
    tier: 2,
    label: '2단계 · 정예·발전 영지전',
    shortLabel: '난이도 ★★',
    telegraphSec: 1.15,
    feintChance: 0,
    fogTelegraph: true,
    comboReadRate: 0.80,
    lastStandAt: 0,
    summary: '빠른 전조(1.1초) · 미끼 2연타 · 미정찰 시 기습 은폐',
  },
  3: {
    tier: 3,
    label: '3단계 · 대도시·명장 결전',
    shortLabel: '난이도 ★★★',
    telegraphSec: 0.95,
    feintChance: 0.28,
    fogTelegraph: true,
    comboReadRate: 0.88,
    lastStandAt: 0.4,
    summary: '초고속 전조(0.95초) · 양동(페인트) · 병력 40% 이하 결사 항전',
  },
};

export const computeBattleDifficultyTier = (opts: {
  round?: number;
  territoryDeveloped?: number;
  territoryFortified?: number;
  enemyVeteran?: boolean;
  enemyEmpireLand?: number;
}): { tier: BattleDifficultyTier; reasons: string[] } => {
  const round = opts.round ?? 1;
  const dev = opts.territoryDeveloped ?? 0;
  const fort = opts.territoryFortified ?? 0;
  const land = opts.enemyEmpireLand ?? 0;
  let score = 0;
  const reasons: string[] = [];

  if (dev >= 1) {
    score += dev;
    reasons.push(`영지 발전 ${dev}단계`);
  }
  if (fort >= 1) {
    score += 1;
    reasons.push(`축성 ${fort}단계`);
  }
  if (opts.enemyVeteran) {
    score += 2;
    reasons.push('적 정예 베테랑');
  }
  if (round >= 14) {
    score += 2;
    reasons.push(`후반전 R${round}`);
  } else if (round >= 6) {
    score += 1;
    reasons.push(`중반전 R${round}`);
  }
  if (land >= 8) {
    score += 1;
    reasons.push('대국 세력');
  }

  const tier: BattleDifficultyTier = score >= 4 ? 3 : score >= 2 ? 2 : 1;
  return { tier, reasons };
};

export interface EnemyTelegraph {
  shownCard: DeployCardId;
  actualCard: DeployCardId;
  isFeint: boolean;
  feintDetected: boolean;
  masked: boolean;
  startedAt: number;
  resolvesAt: number;
}

export const DEPLOY_COST: Record<DeployCardId, number> = {
  infantry: 45,
  archer: 50,
  cavalry: 60,
};

export type GrandTerrainId = 'plain' | 'hills' | 'river' | 'woods';
export const GRAND_TERRAINS: GrandTerrainId[] = ['plain', 'hills', 'river', 'woods'];

export interface GrandTerrainMeta {
  id: GrandTerrainId;
  name: string;
  glyph: string;
  effect: string;
  cavMul: number;
  archerDmgMul: number;
  archerDurBonus: number;
  shieldDurBonus: number;
  shieldPowMul: number;
  infantryMeleeMul: number;
}

export const GRAND_TERRAIN_META: Record<GrandTerrainId, GrandTerrainMeta> = {
  plain: {
    id: 'plain',
    name: '평야',
    glyph: '🌾',
    effect: '기병 돌격 +22%',
    cavMul: 1.22,
    archerDmgMul: 1.0,
    archerDurBonus: 0,
    shieldDurBonus: 0,
    shieldPowMul: 1.0,
    infantryMeleeMul: 1.0,
  },
  hills: {
    id: 'hills',
    name: '산악·구릉',
    glyph: '⛰',
    effect: '궁병 +25%(+1초) · 기병 -20%',
    cavMul: 0.80,
    archerDmgMul: 1.25,
    archerDurBonus: 1.0,
    shieldDurBonus: 0.4,
    shieldPowMul: 1.05,
    infantryMeleeMul: 1.0,
  },
  river: {
    id: 'river',
    name: '하곡·도하',
    glyph: '🌊',
    effect: '보병 방패벽 +1.4초 · 기병 -25%',
    cavMul: 0.75,
    archerDmgMul: 1.0,
    archerDurBonus: 0,
    shieldDurBonus: 1.4,
    shieldPowMul: 1.10,
    infantryMeleeMul: 1.0,
  },
  woods: {
    id: 'woods',
    name: '삼림',
    glyph: '🌲',
    effect: '보병 근접 +12% · 궁병 -22% · 기병 -18%',
    cavMul: 0.82,
    archerDmgMul: 0.78,
    archerDurBonus: -0.6,
    shieldDurBonus: 0.5,
    shieldPowMul: 1.04,
    infantryMeleeMul: 1.12,
  },
};

export interface GrandUnitMods {
  shieldDurBonus?: number;
  archerDurBonus?: number;
  cavalryMul?: number;
}

export interface DeployCardMeta {
  id: DeployCardId;
  name: string;
  glyph: string;
  role: string;
  stamina: string;
  cutinLine: string;
  color: string;
}

export const DEPLOY_META: Record<DeployCardId, DeployCardMeta> = {
  infantry: {
    id: 'infantry',
    name: '보병 투입',
    glyph: '🛡',
    role: '기병 격퇴 · 궁병에 취약',
    stamina: '기세 45',
    cutinLine: '방패를 올려라! 한 걸음도 물러서지 마라!',
    color: '#4f92e0',
  },
  archer: {
    id: 'archer',
    name: '궁병 투입',
    glyph: '🏹',
    role: '방패벽 파쇄 · 기병에 취약',
    stamina: '기세 50',
    cutinLine: '방패 틈을 노려라! 화살을 쏟아부어라!',
    color: '#57b87a',
  },
  cavalry: {
    id: 'cavalry',
    name: '기병 돌격',
    glyph: '🐎',
    role: '궁병 유린 · 방패벽에 패퇴',
    stamina: '기세 60',
    cutinLine: '전군 돌격! 적진을 단숨에 가로지른다!',
    color: '#e05a4f',
  },
};

export type BaseBattleFormationId = 'standard' | 'spearhead' | 'crane_wing' | 'circle_shield';
export type BattleFormationId = BaseBattleFormationId | (string & {});
export type FormationMatchup = 'advantage' | 'disadvantage' | 'neutral';
export type FormationShape = 'line' | 'wedge' | 'wings' | 'ring';

export interface BattleFormationSpecialty {
  /** Commander IDs that unlock this specialty formation (future expansion hook). */
  commanderIds?: string[];
  /** Faction IDs that unlock this specialty formation (future expansion hook). */
  factionIds?: string[];
  label: string;
}

export interface BattleFormationMeta {
  id: BattleFormationId;
  name: string;
  hanja: string;
  roleTag: string;
  summary: string;
  shape: FormationShape;
  accentColor: string;
  beats: BattleFormationId[];
  weakTo: BattleFormationId[];
  startCmdBonus: number;
  openingFront: number;
  powerMul: number;
  damageTakenMul: number;
  cavDmgMul: number;
  archerDmgMul: number;
  archerDurBonus: number;
  shieldDurBonus: number;
  /** Optional commander/faction specialty restriction; omitted on the 4 base formations. */
  specialty?: BattleFormationSpecialty;
}

export const BASE_BATTLE_FORMATIONS: BaseBattleFormationId[] = [
  'standard',
  'spearhead',
  'crane_wing',
  'circle_shield',
];

export const BATTLE_FORMATIONS: Record<string, BattleFormationMeta> = {
  standard: {
    id: 'standard',
    name: '정병진',
    hanja: '正兵陣',
    roleTag: '무상성 균형',
    summary: '전 진형 호각 · 아군 피해 -2% · 미정찰 시 가장 안정적',
    shape: 'line',
    accentColor: '#d4b468',
    beats: [],
    weakTo: [],
    startCmdBonus: 0,
    openingFront: 0,
    powerMul: 1.01,
    damageTakenMul: 0.98,
    cavDmgMul: 1.0,
    archerDmgMul: 1.0,
    archerDurBonus: 0,
    shieldDurBonus: 0,
  },
  spearhead: {
    id: 'spearhead',
    name: '봉시진',
    hanja: '鋒矢陣',
    roleTag: '기병·선공 돌파',
    summary: '개전 기세 +8 · 기병 +14% · 피해 +9% · 학익진에 강함 / 방원진에 약함',
    shape: 'wedge',
    accentColor: '#e06253',
    beats: ['crane_wing'],
    weakTo: ['circle_shield'],
    startCmdBonus: 8,
    openingFront: 3,
    powerMul: 1.03,
    damageTakenMul: 1.09,
    cavDmgMul: 1.14,
    archerDmgMul: 0.94,
    archerDurBonus: 0,
    shieldDurBonus: -0.3,
  },
  crane_wing: {
    id: 'crane_wing',
    name: '학익진',
    hanja: '鶴翼陣',
    roleTag: '궁병·포위 화력',
    summary: '궁병 +15% · 사격 +0.6초 · 피해 +4% · 방원진에 강함 / 봉시진에 약함',
    shape: 'wings',
    accentColor: '#57b87a',
    beats: ['circle_shield'],
    weakTo: ['spearhead'],
    startCmdBonus: 2,
    openingFront: 0,
    powerMul: 1.02,
    damageTakenMul: 1.04,
    cavDmgMul: 0.94,
    archerDmgMul: 1.15,
    archerDurBonus: 0.6,
    shieldDurBonus: 0,
  },
  circle_shield: {
    id: 'circle_shield',
    name: '방원진',
    hanja: '方圓陣',
    roleTag: '보병·방패 수비',
    summary: '아군 피해 -14% · 방패벽 +0.8초 · 봉시진에 강함 / 학익진에 약함',
    shape: 'ring',
    accentColor: '#5596e6',
    beats: ['spearhead'],
    weakTo: ['crane_wing'],
    startCmdBonus: -2,
    openingFront: -2,
    powerMul: 0.97,
    damageTakenMul: 0.86,
    cavDmgMul: 0.92,
    archerDmgMul: 0.96,
    archerDurBonus: 0,
    shieldDurBonus: 0.8,
  },
};

export const getBattleFormationMeta = (id?: string): BattleFormationMeta =>
  (id && BATTLE_FORMATIONS[id]) ? BATTLE_FORMATIONS[id] : BATTLE_FORMATIONS.standard;

/**
 * Returns the 4 core formations plus any registered commander/faction specialty formations.
 * Future commander-exclusive formations can simply be registered in BATTLE_FORMATIONS with `specialty`.
 */
export const availableBattleFormations = (commanderId?: string, factionId?: string): BattleFormationMeta[] => {
  const base = BASE_BATTLE_FORMATIONS.map(id => BATTLE_FORMATIONS[id]);
  const extras = Object.values(BATTLE_FORMATIONS).filter(meta => {
    if (!meta.specialty) return false;
    const byCmd = Boolean(commanderId && meta.specialty.commanderIds?.includes(commanderId));
    const byFac = Boolean(factionId && meta.specialty.factionIds?.includes(factionId));
    return byCmd || byFac;
  });
  return [...base, ...extras];
};

export const formationMatchup = (mine: BattleFormationId, opponent: BattleFormationId): FormationMatchup => {
  const m = getBattleFormationMeta(mine);
  const o = getBattleFormationMeta(opponent);
  if (m.beats.includes(o.id) || o.weakTo.includes(m.id)) return 'advantage';
  if (m.weakTo.includes(o.id) || o.beats.includes(m.id)) return 'disadvantage';
  return 'neutral';
};

export const pickEnemyBattleFormation = (
  seed: number,
  presetId: string,
  terrainId: GrandTerrainId,
  enemyTier: BattleDifficultyTier,
): BaseBattleFormationId => {
  // Deterministic selection biased by enemy doctrine, terrain, and battle tier.
  const h = Math.abs(((seed * 1103515245 + 12345) >>> 16) % 100);
  if (presetId === 'aggressive') {
    if (terrainId === 'river' && h < 40) return 'circle_shield';
    if (h < 58) return 'spearhead';
    if (h < 80) return 'crane_wing';
    return enemyTier >= 2 ? 'circle_shield' : 'standard';
  }
  if (presetId === 'steadfast') {
    if (h < 56) return 'circle_shield';
    if (h < 78) return 'crane_wing';
    if (h < 90) return 'standard';
    return 'spearhead';
  }
  // Mobile / balanced doctrine adapts strongly to terrain
  if (terrainId === 'hills') return h < 64 ? 'crane_wing' : h < 84 ? 'circle_shield' : 'standard';
  if (terrainId === 'plain') return h < 48 ? 'spearhead' : h < 80 ? 'crane_wing' : 'standard';
  if (terrainId === 'river' || terrainId === 'woods') return h < 48 ? 'circle_shield' : h < 76 ? 'crane_wing' : 'standard';
  return h < 34 ? 'crane_wing' : h < 64 ? 'spearhead' : h < 86 ? 'circle_shield' : 'standard';
};

export interface GrandFormation {
  staffId: string;
  battleFormationId?: BattleFormationId;
}

export const defaultGrandFormation = (): GrandFormation => ({
  staffId: 'erin',
  battleFormationId: 'standard',
});

export interface AdvisorChatter {
  speaker: string;
  role: string;
  text: string;
  tone: 'info' | 'warn' | 'urgent';
}

export interface DecisionOutcome {
  playerDeploy: DeployCardId | 'none';
  enemyDeploy: DeployCardId | 'none';
  cavalryBlocked: 'player' | 'enemy' | null;
  cutinType: DeployCardId | null;
  cutinSide: 'player' | 'enemy' | null;
  cutinSpeaker: string;
  cutinLine: string;
  headline: string;
}

export interface GrandBattleOptions {
  playerName?: string;
  enemyName?: string;
  playerMen?: number;
  enemyMen?: number;
  /** Holding-ground / veteran staying-power bonus (e.g. 0.15 = +15% effective combat power). */
  playerBonus?: number;
  enemyBonus?: number;
  roster?: Commander[];
  forceCommanderName?: string;
  enemyCommanderName?: string;
  playerPortraitSrc?: string;
  enemyPortraitSrc?: string;
  playerColor?: string;
  enemyColor?: string;
  terrainId?: GrandTerrainId;
  playerUnitMods?: GrandUnitMods;
  enemyUnitMods?: GrandUnitMods;
  enemyTier?: BattleDifficultyTier;
  enemyTierReasons?: string[];
  enemyFormationId?: BattleFormationId;
  forceCommanderId?: string;
  playerFactionId?: string;
}

export interface GrandBattle {
  seed: number;
  rng: number;
  presetId: string;
  terrainId: GrandTerrainId;
  enemyTier: BattleDifficultyTier;
  enemyTierReasons: string[];
  playerFormationId: BattleFormationId;
  enemyFormationId: BattleFormationId;
  formationMatchup: FormationMatchup;
  forceCommanderId?: string;
  playerFactionId?: string;
  playerUnitMods: GrandUnitMods;
  enemyUnitMods: GrandUnitMods;
  playerName: string;
  enemyName: string;
  forceCommanderName: string;
  enemyCommanderName?: string;
  playerPortraitSrc?: string;
  enemyPortraitSrc?: string;
  playerColor?: string;
  enemyColor?: string;
  scouted: boolean;
  formation: GrandFormation;
  roster: Record<string, Commander>;

  /** Tug-of-war frontline: -100 (enemy wins) .. 0 (center) .. +100 (player wins). */
  front: number;
  initialPlayerMen: number;
  initialEnemyMen: number;
  playerBonus: number;
  enemyBonus: number;
  playerMax: number;
  playerMen: number;
  enemyMax: number;
  enemyMen: number;
  playerDmgAcc: number;
  enemyDmgAcc: number;

  /** Shared tactical command momentum (0..100) for both sides. */
  playerCmd: number;
  enemyCmd: number;

  /** Anti-turtle stall tracker: seconds player sits near full momentum without acting. */
  playerStallSec: number;
  /** True once Tier 3 enemy drops below 40% men and enters Last Stand frenzy. */
  enemyLastStand: boolean;
  /** Visible incoming live enemy deploy windup (counterable before resolvesAt!). */
  enemyTelegraph: EnemyTelegraph | null;

  clashSec: number;
  nextDecisionSec: number;
  enemyNextLiveSec: number;
  decisionCount: number;

  /** Staying-power timers (seconds of clashSec until each active support fades/retreats). */
  playerShieldUntil: number;
  enemyShieldUntil: number;
  playerArchersUntil: number;
  enemyArchersUntil: number;
  playerCavalryState: 'none' | 'charging' | 'routed';
  playerCavalryUntil: number;
  enemyCavalryState: 'none' | 'charging' | 'routed';
  enemyCavalryUntil: number;

  /** Time-based restock cooldowns (clashSec when a card becomes ready again). */
  playerRestockAt: Record<DeployCardId, number>;
  enemyRestockAt: Record<DeployCardId, number>;

  /** Short live clash callout banner for counters & enemy live plays. */
  liveBanner: string;
  liveBannerUntil: number;
  liveBannerTone: 'good' | 'bad' | 'warn';

  pendingEnemyDeploy: DeployCardId | 'none';
  chatter: AdvisorChatter[];
  lastOutcome: DecisionOutcome | null;
  winner: 'player' | 'enemy' | 'draw' | null;
  winReason: string;
}

const nextRand = (b: { rng: number }): number => {
  b.rng = (b.rng + 0x6d2b79f5) | 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const enemyPreferenceText = (presetId: string): string => {
  if (presetId === 'steadfast') return '보병 방패벽 위주 · 기병을 받아치는 수비형';
  if (presetId === 'aggressive') return '기병 돌격 선호 · 빈틈을 놓치지 않는 맹공형';
  return '궁병 견제 후 기병 돌격을 노리는 기동형';
};

export const createGrandBattle = (
  seed: number,
  formation: GrandFormation,
  presetId: string,
  scouted = true,
  options: GrandBattleOptions = {},
): GrandBattle => {
  const preset = ENEMY_PRESETS.find(p => p.id === presetId) ?? ENEMY_PRESETS[0];
  const rosterList = options.roster && options.roster.length > 0 ? options.roster : COMMANDERS;
  const roster = Object.fromEntries(rosterList.map(c => [c.id, c]));
  const pMen = Math.max(100, Math.round(options.playerMen ?? 2000));
  const eMen = Math.max(100, Math.round(options.enemyMen ?? 2050));
  const terrainId: GrandTerrainId = options.terrainId && GRAND_TERRAIN_META[options.terrainId] ? options.terrainId : 'plain';
  const enemyTier: BattleDifficultyTier = options.enemyTier ?? 1;
  const playerFormationId: BattleFormationId = getBattleFormationMeta(formation.battleFormationId).id;
  const enemyFormationId: BattleFormationId = options.enemyFormationId
    ? getBattleFormationMeta(options.enemyFormationId).id
    : pickEnemyBattleFormation(seed, preset.id, terrainId, enemyTier);
  const pForm = getBattleFormationMeta(playerFormationId);
  const eForm = getBattleFormationMeta(enemyFormationId);
  const matchup = formationMatchup(playerFormationId, enemyFormationId);
  const pMatchCmd = matchup === 'advantage' ? 5 : matchup === 'disadvantage' ? -3 : 0;
  const eMatchCmd = matchup === 'disadvantage' ? 5 : matchup === 'advantage' ? -3 : 0;
  const matchFront = matchup === 'advantage' ? 5 : matchup === 'disadvantage' ? -5 : 0;
  const openingBanner = matchup === 'advantage'
    ? `⚔ 진형 우세! ${pForm.name}이(가) 적 ${eForm.name}의 약점을 찌릅니다!`
    : matchup === 'disadvantage'
      ? `⚠ 진형 불리! 적 ${eForm.name}에 ${pForm.name}이(가) 상성상 밀립니다 — 병종 상성으로 뒤집으십시오!`
      : '';
  return {
    seed,
    rng: (seed * 6151 + 29) | 0,
    presetId: preset.id,
    terrainId,
    enemyTier,
    enemyTierReasons: [...(options.enemyTierReasons ?? [])],
    playerFormationId,
    enemyFormationId,
    formationMatchup: matchup,
    ...(options.forceCommanderId ? { forceCommanderId: options.forceCommanderId } : {}),
    ...(options.playerFactionId ? { playerFactionId: options.playerFactionId } : {}),
    playerUnitMods: { ...(options.playerUnitMods ?? {}) },
    enemyUnitMods: { ...(options.enemyUnitMods ?? {}) },
    playerName: options.playerName ?? '아군',
    enemyName: options.enemyName ?? preset.name,
    forceCommanderName: options.forceCommanderName ?? '카렌',
    ...(options.enemyCommanderName ? { enemyCommanderName: options.enemyCommanderName } : {}),
    ...(options.playerPortraitSrc ? { playerPortraitSrc: options.playerPortraitSrc } : {}),
    ...(options.enemyPortraitSrc ? { enemyPortraitSrc: options.enemyPortraitSrc } : {}),
    ...(options.playerColor ? { playerColor: options.playerColor } : {}),
    ...(options.enemyColor ? { enemyColor: options.enemyColor } : {}),
    scouted,
    formation: { ...formation, battleFormationId: playerFormationId },
    roster,
    front: clamp(pForm.openingFront - eForm.openingFront + matchFront, -25, 25),
    initialPlayerMen: pMen,
    initialEnemyMen: eMen,
    playerBonus: options.playerBonus ?? 0,
    enemyBonus: options.enemyBonus ?? 0,
    playerMax: pMen,
    playerMen: pMen,
    enemyMax: eMen,
    enemyMen: eMen,
    playerDmgAcc: 0,
    enemyDmgAcc: 0,
    playerCmd: clamp(START_CMD + pForm.startCmdBonus + pMatchCmd, 20, MAX_CMD),
    enemyCmd: clamp(START_CMD + eForm.startCmdBonus + eMatchCmd, 20, MAX_CMD),
    playerStallSec: 0,
    enemyLastStand: false,
    enemyTelegraph: null,
    clashSec: 0,
    nextDecisionSec: 6.5,
    enemyNextLiveSec: 2.0,
    decisionCount: 0,
    playerShieldUntil: -1,
    enemyShieldUntil: -1,
    playerArchersUntil: -1,
    enemyArchersUntil: -1,
    playerCavalryState: 'none',
    playerCavalryUntil: -1,
    enemyCavalryState: 'none',
    enemyCavalryUntil: -1,
    playerRestockAt: { infantry: 0, archer: 0, cavalry: 0 },
    enemyRestockAt: { infantry: 0, archer: 0, cavalry: 0 },
    liveBanner: openingBanner,
    liveBannerUntil: openingBanner ? 3.8 : -1,
    liveBannerTone: matchup === 'advantage' ? 'good' : matchup === 'disadvantage' ? 'bad' : 'warn',
    pendingEnemyDeploy: 'none',
    chatter: [],
    lastOutcome: null,
    winner: null,
    winReason: '',
  };
};

/** Scale card impact proportionally to battle size (1.0 at ~2000 men). */
const scaleOf = (men: number): number => clamp(men / 2000, 0.35, 2.2);

/** Computes realistic campaign casualty rates (0.05..0.55) from a finished GrandBattle. */
export const grandBattleLossRates = (b: GrandBattle): { playerLossRate: number; enemyLossRate: number } => {
  const pLost = Math.max(0, b.playerMax - b.playerMen);
  const eLost = Math.max(0, b.enemyMax - b.enemyMen);
  const pRoutPenalty = b.winner === 'enemy' ? 0.1 : 0;
  const eRoutPenalty = b.winner === 'player' ? 0.1 : 0;
  const staff = b.roster[b.formation.staffId];
  const retreatSaving = staff?.ability === 'orderly_retreat' ? 0.85 : 1.0;
  const playerLossRate = Math.round(clamp((pLost / Math.max(1, b.playerMax) * 0.6 + pRoutPenalty) * retreatSaving, 0.05, 0.55) * 1000) / 1000;
  const enemyLossRate = Math.round(clamp(eLost / Math.max(1, b.enemyMax) * 0.6 + eRoutPenalty, 0.05, 0.55) * 1000) / 1000;
  return { playerLossRate, enemyLossRate };
};

export const isCardReady = (b: GrandBattle, side: 'player' | 'enemy', id: DeployCardId): boolean => {
  const map = side === 'player' ? b.playerRestockAt : b.enemyRestockAt;
  return b.clashSec >= map[id];
};

export const canDeployCard = (b: GrandBattle, side: 'player' | 'enemy', id: DeployCardId): boolean => {
  const cmd = side === 'player' ? b.playerCmd : b.enemyCmd;
  return isCardReady(b, side, id) && cmd >= DEPLOY_COST[id];
};

export const cardCooldownRemaining = (b: GrandBattle, side: 'player' | 'enemy', id: DeployCardId): number => {
  const map = side === 'player' ? b.playerRestockAt : b.enemyRestockAt;
  return Math.max(0, Math.ceil(map[id] - b.clashSec));
};

const COOLDOWN_SEC: Record<DeployCardId, number> = {
  infantry: 8.5,
  archer: 9.0,
  cavalry: 10.5,
};

const PROACTIVE_STAGGER_SEC = 1.6;
const CMD_REGEN_PER_SEC = 10.5;

/** Staff + terrain + formation + faction passive modifiers. */
const staffMods = (b: GrandBattle) => {
  const ab = b.roster[b.formation.staffId]?.ability;
  const ter = GRAND_TERRAIN_META[b.terrainId] ?? GRAND_TERRAIN_META.plain;
  const pForm = getBattleFormationMeta(b.playerFormationId);
  const eForm = getBattleFormationMeta(b.enemyFormationId);
  return {
    shieldDur: Math.max(3.4, (ab === 'shield_wall' ? 6.2 : 5.2) + ter.shieldDurBonus + pForm.shieldDurBonus + (b.playerUnitMods.shieldDurBonus ?? 0)),
    enemyShieldDur: Math.max(3.4, 5.2 + ter.shieldDurBonus + eForm.shieldDurBonus + (b.enemyUnitMods.shieldDurBonus ?? 0)),
    archerDur: Math.max(3.2, (ab === 'intercept' ? 6.7 : 5.6) + ter.archerDurBonus + pForm.archerDurBonus + (b.playerUnitMods.archerDurBonus ?? 0)),
    enemyArcherDur: Math.max(3.2, 5.6 + ter.archerDurBonus + eForm.archerDurBonus + (b.enemyUnitMods.archerDurBonus ?? 0)),
    cavDmgMul: (ab === 'frontal_push' ? 1.15 : 1.0) * ter.cavMul * pForm.cavDmgMul * (b.playerUnitMods.cavalryMul ?? 1.0),
    enemyCavDmgMul: ter.cavMul * eForm.cavDmgMul * (b.enemyUnitMods.cavalryMul ?? 1.0),
    archerDmgMul: ter.archerDmgMul * pForm.archerDmgMul,
    enemyArcherDmgMul: ter.archerDmgMul * eForm.archerDmgMul,
    predictBonus: ab === 'predict' ? 0.08 : 0,
    pForm,
    eForm,
    ter,
  };
};

interface SideApplyResult {
  cavalryBlocked: boolean;
  cavalryOverrun: boolean;
  archerPierced: boolean;
}

/**
 * Symmetric deployment resolver for either side:
 * - Infantry: small morale rally (+70) + Shield Wall (blocks cavalry & reduces melee damage).
 * - Archer: arrow volley; if enemy Shield Wall is up, pierces shields (+140 instant dmg, -2.0s shield).
 * - Cavalry: heavy charge; if blocked by Shield Wall, shatters (-240 men, -11 front, -15 cmd);
 *   if enemy Archers are active, overruns rear (+170 bonus dmg, +5 front, scatters archers).
 */
const applySideDeploy = (
  b: GrandBattle,
  side: 'player' | 'enemy',
  cardId: DeployCardId,
  opponentShieldUp: boolean,
  opponentArchersUp: boolean,
): SideApplyResult => {
  const isP = side === 'player';
  const ownMen = isP ? b.playerMen : b.enemyMen;
  const ownMax = Math.max(1, isP ? b.playerMax : b.enemyMax);
  const ownBonus = isP ? b.playerBonus : b.enemyBonus;
  const battleScale = scaleOf((b.initialPlayerMen + b.initialEnemyMen) / 2);
  const ownScale = scaleOf(isP ? b.initialPlayerMen : b.initialEnemyMen);
  const sizeEdge = Math.pow(ownScale / Math.max(0.1, battleScale), 0.45);
  const strikeScale = battleScale * sizeEdge * (0.72 + 0.28 * (ownMen / ownMax)) * (1 + clamp(ownBonus, -0.25, 0.45));
  const mods = staffMods(b);
  const sign = isP ? 1 : -1;

  if (isP) b.playerCmd = Math.max(0, b.playerCmd - DEPLOY_COST[cardId]);
  else b.enemyCmd = Math.max(0, b.enemyCmd - DEPLOY_COST[cardId]);

  let cavalryBlocked = false;
  let cavalryOverrun = false;
  let archerPierced = false;

  if (cardId === 'infantry') {
    const rally = Math.round(95 * battleScale * sizeEdge * mods.ter.infantryMeleeMul);
    if (isP) {
      b.playerMen = Math.min(b.playerMax, b.playerMen + rally);
      b.playerShieldUntil = b.clashSec + mods.shieldDur;
    } else {
      b.enemyMen = Math.min(b.enemyMax, b.enemyMen + rally);
      b.enemyShieldUntil = b.clashSec + mods.enemyShieldDur;
    }
    b.front = clamp(b.front + sign * 4.2 * mods.ter.infantryMeleeMul, -100, 100);
  } else if (cardId === 'archer') {
    if (isP) b.playerArchersUntil = b.clashSec + mods.archerDur;
    else b.enemyArchersUntil = b.clashSec + mods.enemyArcherDur;

    // Immediate Opening Volley rewards proactive Archer deployment (even if countered later!).
    const archMul = isP ? mods.archerDmgMul : mods.enemyArcherDmgMul;
    const targetTakenMul = isP ? mods.eForm.damageTakenMul : mods.pForm.damageTakenMul;
    const openingVolley = Math.round(68 * strikeScale * archMul * targetTakenMul);
    if (isP) b.enemyMen = Math.max(0, b.enemyMen - openingVolley);
    else b.playerMen = Math.max(0, b.playerMen - openingVolley);
    b.front = clamp(b.front + sign * 2.2 * archMul, -100, 100);

    if (opponentShieldUp) {
      archerPierced = true;
      const pierceDmg = Math.round(115 * strikeScale * archMul * targetTakenMul);
      if (isP) {
        b.enemyMen = Math.max(0, b.enemyMen - pierceDmg);
        b.enemyShieldUntil = Math.max(b.clashSec, b.enemyShieldUntil - 1.8);
      } else {
        b.playerMen = Math.max(0, b.playerMen - pierceDmg);
        b.playerShieldUntil = Math.max(b.clashSec, b.playerShieldUntil - 1.8);
      }
      b.front = clamp(b.front + sign * 4.5 * archMul, -100, 100);
    }
  } else if (cardId === 'cavalry') {
    const cavMul = isP ? mods.cavDmgMul : mods.enemyCavDmgMul;
    const targetTakenMul = isP ? mods.eForm.damageTakenMul : mods.pForm.damageTakenMul;
    if (opponentShieldUp) {
      cavalryBlocked = true;
      const selfLoss = Math.round(195 * battleScale);
      if (isP) {
        b.playerCavalryState = 'routed';
        b.playerCavalryUntil = b.clashSec + 4.5;
        b.playerMen = Math.max(0, b.playerMen - selfLoss);
        b.playerCmd = Math.max(0, b.playerCmd - 15);
      } else {
        b.enemyCavalryState = 'routed';
        b.enemyCavalryUntil = b.clashSec + 4.5;
        b.enemyMen = Math.max(0, b.enemyMen - selfLoss);
        b.enemyCmd = Math.max(0, b.enemyCmd - 15);
      }
      b.front = clamp(b.front - sign * 9, -100, 100);
    } else {
      cavalryOverrun = opponentArchersUp;
      const proactiveFirstStrike = !opponentArchersUp ? 25 : 0;
      const baseDmg = 205 + proactiveFirstStrike + (cavalryOverrun ? 135 : 0);
      const dmg = Math.round(baseDmg * strikeScale * cavMul * targetTakenMul);
      const push = (8.5 + (cavalryOverrun ? 4.5 : 1.5)) * mods.ter.cavMul;
      if (isP) {
        b.playerCavalryState = 'charging';
        b.playerCavalryUntil = b.clashSec + 5.0;
        b.enemyMen = Math.max(0, b.enemyMen - dmg);
        b.enemyArchersUntil = -1;
      } else {
        b.enemyCavalryState = 'charging';
        b.enemyCavalryUntil = b.clashSec + 5.0;
        b.playerMen = Math.max(0, b.playerMen - dmg);
        b.playerArchersUntil = -1;
      }
      b.front = clamp(b.front + sign * push, -100, 100);
    }
  }

  return { cavalryBlocked, cavalryOverrun, archerPierced };
};

const setLiveBanner = (b: GrandBattle, text: string, tone: 'good' | 'bad' | 'warn'): void => {
  b.liveBanner = text;
  b.liveBannerUntil = b.clashSec + 3.2;
  b.liveBannerTone = tone;
};

/** Player strikes live during clash (requires cooldown ready + enough Command Momentum). */
export const deployPlayerNow = (b: GrandBattle, cardId: DeployCardId): DecisionOutcome | null => {
  if (!canDeployCard(b, 'player', cardId)) return null;
  b.playerStallSec = 0;
  b.playerRestockAt[cardId] = b.clashSec + COOLDOWN_SEC[cardId];
  for (const other of DEPLOY_CARDS) {
    if (other !== cardId) {
      b.playerRestockAt[other] = Math.max(b.playerRestockAt[other], b.clashSec + PROACTIVE_STAGGER_SEC);
    }
  }

  const eShieldUp = b.clashSec < b.enemyShieldUntil;
  const eArchersUp = b.clashSec < b.enemyArchersUntil;
  const res = applySideDeploy(b, 'player', cardId, eShieldUp, eArchersUp);

  // Enemy notices the player's proactive deploy and prepares a counter-reaction (faster at Tier 2/3!).
  const tierDelay = b.enemyTier === 3 ? 0.85 : b.enemyTier === 2 ? 1.05 : 1.3;
  b.enemyNextLiveSec = Math.min(b.enemyNextLiveSec, b.clashSec + tierDelay + nextRand(b) * 0.55);

  const headline = res.cavalryBlocked
    ? '💥 적 보병 방패벽에 아군 기병이 정면 격퇴! 큰 손실(-기세 15)!'
    : res.cavalryOverrun
      ? '🐎 후열 유린! 적 궁병대를 짓밟고 전선을 돌파한다!'
      : res.archerPierced
        ? '🏹 관통 사격! 밀집한 적 방패벽을 화살비로 꿰뚫는다!'
        : cardId === 'cavalry'
          ? '🐎 아군 기병 선제 돌격! 빈틈을 찔러 전선을 밀어붙인다!'
          : cardId === 'archer'
            ? '🏹 아군 궁병 초탄 일제사격! 화살 지원 개시!'
            : '🛡 아군 보병 방패벽 전개! 전열을 다지며 기병 대비!';

  setLiveBanner(b, headline, res.cavalryBlocked ? 'bad' : (res.cavalryOverrun || res.archerPierced) ? 'good' : 'warn');

  const cutinType: DeployCardId | null = cardId === 'cavalry' ? null : cardId;
  const out: DecisionOutcome = {
    playerDeploy: cardId,
    enemyDeploy: 'none',
    cavalryBlocked: res.cavalryBlocked ? 'player' : null,
    cutinType,
    cutinSide: cutinType ? 'player' : null,
    cutinSpeaker: cutinType ? b.forceCommanderName : '',
    cutinLine: cutinType ? (storyCommanderOf(b.forceCommanderId)?.cutins[cutinType] ?? DEPLOY_META[cutinType].cutinLine) : '',
    headline,
  };
  b.lastOutcome = out;
  return out;
};

/** Enemy AI chooses a smart counter or doctrine card given live battlefield state, tier, and Command Momentum. */
const chooseEnemyCard = (b: GrandBattle, liveMode: boolean): DeployCardId | 'none' => {
  const avail = DEPLOY_CARDS.filter(id => canDeployCard(b, 'enemy', id));
  if (avail.length === 0) return 'none';

  const tierMeta = BATTLE_TIER_META[b.enemyTier];
  const pShieldUp = b.clashSec < b.playerShieldUntil;
  const pArchersUp = b.clashSec < b.playerArchersUntil;
  const pCavCharging = b.playerCavalryState === 'charging';

  // 1. Tactical counter reads (scales cleanly with enemy tier: 68% -> 80% -> 88%)
  if (pArchersUp && !pShieldUp && avail.includes('cavalry') && nextRand(b) < tierMeta.comboReadRate) {
    return 'cavalry'; // Punish exposed archers with flank overrun!
  }
  if (pShieldUp && avail.includes('archer') && nextRand(b) < tierMeta.comboReadRate) {
    return 'archer'; // Shred stationary shield wall with piercing volleys!
  }
  if (pCavCharging && b.clashSec >= b.enemyShieldUntil && avail.includes('infantry') && nextRand(b) < tierMeta.comboReadRate) {
    return 'infantry';
  }

  // Avoid suicidal cavalry into an already-active player shield wall (90% discipline)
  const safeAvail = (pShieldUp && nextRand(b) < 0.9) ? avail.filter(id => id !== 'cavalry') : avail;
  if (safeAvail.length === 0) return 'none';

  // 2. Punish a player who just dumped all momentum OR is stalling passively!
  const playerBroke = b.playerCmd < DEPLOY_COST.infantry;
  if (liveMode) {
    if (playerBroke && !pShieldUp && safeAvail.includes('cavalry') && nextRand(b) < tierMeta.comboReadRate) {
      return 'cavalry';
    }
    // Tier 2+: bait-and-punish! If enemy has plenty of momentum and player isn't defending, bait with Infantry or pressure with Archers
    if (b.enemyTier >= 2 && b.enemyCmd >= 72 && !pShieldUp && !pArchersUp && b.clashSec >= b.enemyShieldUntil) {
      if (safeAvail.includes('archer') && nextRand(b) < 0.55) return 'archer';
      if (safeAvail.includes('infantry') && nextRand(b) < 0.5) return 'infantry';
    }
    // Otherwise hold momentum unless near cap, last stand, or player is pushing hard
    const holdCap = b.enemyLastStand ? 62 : b.enemyTier === 3 ? 70 : 76;
    if (b.enemyCmd < holdCap && b.front < 18 && !playerBroke) return 'none';
  }

  // 3. Doctrine + terrain weighted selection
  const ter = b.terrainId;
  const order: DeployCardId[] =
    b.presetId === 'steadfast'
      ? (ter === 'hills' ? ['archer', 'infantry', 'cavalry'] : ['infantry', 'archer', 'cavalry'])
      : b.presetId === 'aggressive'
        ? (ter === 'river' ? ['infantry', 'cavalry', 'archer'] : ['cavalry', 'archer', 'infantry'])
        : (ter === 'woods' ? ['infantry', 'cavalry', 'archer'] : ['archer', 'cavalry', 'infantry']);

  // During decision pause, enemy occasionally holds if low on momentum to bait or build a counter
  if (!liveMode && b.enemyCmd < 60 && b.front > -12 && nextRand(b) < 0.25) {
    return 'none';
  }

  if (nextRand(b) < 0.78) {
    return order.find(id => safeAvail.includes(id)) ?? safeAvail[0];
  }
  return safeAvail[Math.floor(nextRand(b) * safeAvail.length) % safeAvail.length];
};

/** Starts a visible live enemy telegraph windup (player can react before resolvesAt!). */
const tryEnemyLiveDeploy = (b: GrandBattle): void => {
  if (b.enemyTelegraph) return;
  const pick = chooseEnemyCard(b, true);
  if (pick === 'none') {
    b.enemyNextLiveSec = b.clashSec + 1.4;
    return;
  }

  const tierMeta = BATTLE_TIER_META[b.enemyTier];
  const masked = tierMeta.fogTelegraph && !b.scouted;
  let shownCard: DeployCardId = pick;
  let isFeint = false;
  let feintDetected = false;

  // Tier 3 veteran/metropolis commanders occasionally disguise their telegraph as a feint!
  if (tierMeta.feintChance > 0 && nextRand(b) < tierMeta.feintChance) {
    const decoys = DEPLOY_CARDS.filter(c => c !== pick);
    shownCard = decoys[Math.floor(nextRand(b) * decoys.length) % decoys.length];
    isFeint = true;
    const staff = b.roster[b.formation.staffId];
    const perceptiveStaff = Boolean(staff && (staff.tags.includes('perceptive') || staff.ability === 'predict'));
    // Strategy preparation (scouting or perceptive staff) exposes the feint cleanly!
    feintDetected = b.scouted || perceptiveStaff;
  }

  b.enemyTelegraph = {
    shownCard,
    actualCard: pick,
    isFeint,
    feintDetected,
    masked,
    startedAt: b.clashSec,
    resolvesAt: b.clashSec + tierMeta.telegraphSec,
  };
};

/** Executes a finished live enemy telegraph windup against current player defenses. */
const resolveEnemyTelegraph = (b: GrandBattle): void => {
  const tg = b.enemyTelegraph;
  if (!tg) return;
  b.enemyTelegraph = null;

  const pick = tg.actualCard;
  if (!canDeployCard(b, 'enemy', pick)) {
    b.enemyNextLiveSec = b.clashSec + 1.2;
    return;
  }

  b.enemyRestockAt[pick] = b.clashSec + COOLDOWN_SEC[pick];
  for (const other of DEPLOY_CARDS) {
    if (other !== pick) {
      b.enemyRestockAt[other] = Math.max(b.enemyRestockAt[other], b.clashSec + PROACTIVE_STAGGER_SEC);
    }
  }
  const tierCooldownGap = b.enemyTier === 3 ? 2.4 : b.enemyTier === 2 ? 2.8 : 3.2;
  b.enemyNextLiveSec = b.clashSec + tierCooldownGap + nextRand(b) * 1.1;

  const pShieldUp = b.clashSec < b.playerShieldUntil;
  const pArchersUp = b.clashSec < b.playerArchersUntil;
  const res = applySideDeploy(b, 'enemy', pick, pShieldUp, pArchersUp);

  const feintTag = tg.isFeint ? '[양동 전환!] ' : '';
  const headline = res.cavalryBlocked
    ? '🛡 완벽한 타이밍! 아군 방패벽이 적 기병 돌격을 정면 격퇴했다!'
    : res.cavalryOverrun
      ? `${feintTag}⚠ 적 기병이 아군 궁병대를 짓밟고 후열을 유린했다!`
      : res.archerPierced
        ? `${feintTag}⚠ 적 궁병의 관통 사격! 아군 방패벽이 무너진다!`
        : pick === 'cavalry'
          ? `${feintTag}⚠ 적 기병 돌격! 전열이 흔들린다!`
          : pick === 'archer'
            ? `${feintTag}⚠ 적 궁병 초탄 일제사격! 화살비가 쏟아진다!`
            : `${feintTag}⚠ 적 보병 방패벽 전개! 기병 돌격에 주의!`;

  setLiveBanner(b, headline, res.cavalryBlocked ? 'good' : 'bad');

  b.lastOutcome = {
    playerDeploy: 'none',
    enemyDeploy: pick,
    cavalryBlocked: res.cavalryBlocked ? 'enemy' : null,
    cutinType: null,
    cutinSide: null,
    cutinSpeaker: '',
    cutinLine: '',
    headline,
  };
};

/** Opens a Command Decision moment: enemy secretly picks a smart unit to deploy & advisors speak up! */
export const openDecisionMoment = (b: GrandBattle): void => {
  b.decisionCount += 1;
  const enemyPick = chooseEnemyCard(b, false);
  b.pendingEnemyDeploy = enemyPick;

  const staff = b.roster[b.formation.staffId];
  const lines: AdvisorChatter[] = [];

  if (staff) {
    const perceptive = staff.tags.includes('perceptive');
    const aggressive = staff.tags.includes('aggressive');
    const cautious = staff.tags.includes('cautious') || staff.tags.includes('steadfast');
    let acc = (perceptive ? 0.78 : cautious ? 0.66 : 0.54) + staffMods(b).predictBonus;
    if (b.scouted) acc = Math.min(0.95, acc + 0.14);

    const roll = nextRand(b);
    let guessed: DeployCardId | 'none' = enemyPick;
    if (roll >= acc) {
      const others = DEPLOY_CARDS.filter(c => c !== enemyPick);
      guessed = others[Math.floor(nextRand(b) * others.length) % others.length];
    }

    const traitRole = perceptive ? '참모 · 통찰' : aggressive ? '참모 · 맹공' : cautious ? '참모 · 신중' : '참모';

    if (guessed === 'cavalry') {
      const text = aggressive
        ? '적이 기병 돌격을 준비합니다! 보병 방패벽으로 받아쳐 산산조각 낸 뒤 반격합시다!'
        : cautious
          ? '적 후방에서 말발굽 소리가 들립니다. 보병 방패벽을 올려 돌격을 꺾으면 적의 기세까지 날릴 수 있습니다.'
          : '적 기병대가 측면을 노리는 기색입니다. 지금 보병 방패벽을 올리면 치명적 역습이 가능합니다.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'warn' });
    } else if (guessed === 'infantry') {
      const text = aggressive
        ? '적이 보병 방패벽을 세우려 합니다! 지금 궁병을 투입하면 방패벽을 화살비로 꿰뚫을 수 있습니다!'
        : cautious
          ? '적이 방패벽을 굳히려 합니다. 기병은 막히면 대참사이니, 궁병 관통 사격으로 방패벽을 먼저 부수십시오.'
          : '적 보병 증원 기색입니다. 궁병 사격이 방패벽에 특히 치명적입니다. 기병 투입은 삼가십시오.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'warn' });
    } else if (guessed === 'archer') {
      const text = aggressive
        ? '적 궁병대가 고개를 내밀었습니다! 지금 기병으로 덮치면 후열을 통째로 유린할 수 있습니다!'
        : cautious
          ? '적 궁병대가 자리 잡으려 합니다. 방패벽이 없는 틈을 타 기병으로 짓밟거나 기세를 모아 다음 수를 보십시오.'
          : '적 궁병대 전개 조짐입니다. 적 방패벽이 없다면 기병 돌격으로 후열을 유린할 절호의 기회입니다.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'info' });
    } else {
      const text = aggressive
        ? '적이 기세를 아끼며 눈치를 보고 있습니다! 적 기세가 적을 때 선제 타격하거나 우리도 기세를 모읍시다!'
        : cautious
          ? '적이 당장 움직이지 않고 기세를 모으고 있습니다. 무리하게 카드를 쓰지 말고 전선을 유지해 기세를 확보하는 편이 유리합니다.'
          : '적이 추가 투입 없이 기세를 비축하려는 듯합니다. 전선 유지(+14 기세)로 응수하거나 빈틈을 찌르십시오.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'info' });
    }
  } else {
    lines.push({
      speaker: '전령',
      role: '보고',
      text: '적 진영이 움직이고 있습니다! 참모가 없어 적의 수를 예측할 수 없습니다. 기세와 상성을 보고 판단하십시오.',
      tone: 'warn',
    });
  }

  if (b.playerCmd < DEPLOY_COST.infantry) {
    lines.push({
      speaker: b.forceCommanderName,
      role: '기세 부족',
      text: '지휘 기세가 바닥났습니다! 전선 유지(+14 기세)로 숨을 고른 뒤 적의 빈틈에 맞춰 카드를 써야 합니다.',
      tone: 'urgent',
    });
  } else if (b.front < -15) {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열 위기',
      text: '전선이 밀리고 있습니다! 무작정 투입하지 말고 적 병종에 맞는 상성 카드로 흐름을 뒤집어야 합니다!',
      tone: 'urgent',
    });
  } else if (b.front > 15) {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열 우세',
      text: '우리가 우세하지만 적도 반격 기세를 모으고 있습니다. 방패벽·궁병·기병 상성을 맞춰 마무리합시다!',
      tone: 'info',
    });
  } else {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열',
      text: '보병>기병>궁병>보병 상성이 승부를 가릅니다. 무작정 누르기보다 적의 기세와 배치를 보고 받아치십시오.',
      tone: 'info',
    });
  }

  b.chatter = lines;
};

/** Commits the player's unit deployment against the enemy's hidden deployment! */
export const commitGrandDecision = (
  b: GrandBattle,
  playerDeploy: DeployCardId | 'none',
): DecisionOutcome => {
  const pPick: DeployCardId | 'none' =
    playerDeploy !== 'none' && canDeployCard(b, 'player', playerDeploy) ? playerDeploy : 'none';
  const ePick: DeployCardId | 'none' =
    b.pendingEnemyDeploy !== 'none' && canDeployCard(b, 'enemy', b.pendingEnemyDeploy) ? b.pendingEnemyDeploy : 'none';

  // Holding composure rewards +HOLD_CMD_BONUS command momentum!
  if (pPick === 'none') b.playerCmd = Math.min(MAX_CMD, b.playerCmd + HOLD_CMD_BONUS);
  if (ePick === 'none') b.enemyCmd = Math.min(MAX_CMD, b.enemyCmd + HOLD_CMD_BONUS);

  if (pPick !== 'none') b.playerRestockAt[pPick] = b.clashSec + COOLDOWN_SEC[pPick];
  if (ePick !== 'none') b.enemyRestockAt[ePick] = b.clashSec + COOLDOWN_SEC[ePick];

  // Snapshot simultaneous shield & archer presence so simultaneous plays trigger true counters!
  const pShieldUp = pPick === 'infantry' || b.clashSec < b.playerShieldUntil;
  const eShieldUp = ePick === 'infantry' || b.clashSec < b.enemyShieldUntil;
  const pArchersUp = pPick === 'archer' || b.clashSec < b.playerArchersUntil;
  const eArchersUp = ePick === 'archer' || b.clashSec < b.enemyArchersUntil;

  // Resolve Infantry first, then Archers, then Cavalry so simultaneous counter rules are deterministic
  let pRes: SideApplyResult = { cavalryBlocked: false, cavalryOverrun: false, archerPierced: false };
  let eRes: SideApplyResult = { cavalryBlocked: false, cavalryOverrun: false, archerPierced: false };

  if (pPick === 'infantry') pRes = applySideDeploy(b, 'player', 'infantry', eShieldUp, eArchersUp);
  if (ePick === 'infantry') eRes = applySideDeploy(b, 'enemy', 'infantry', pShieldUp, pArchersUp);
  if (pPick === 'archer') pRes = applySideDeploy(b, 'player', 'archer', eShieldUp, eArchersUp);
  if (ePick === 'archer') eRes = applySideDeploy(b, 'enemy', 'archer', pShieldUp, pArchersUp);
  if (pPick === 'cavalry') pRes = applySideDeploy(b, 'player', 'cavalry', eShieldUp, eArchersUp);
  if (ePick === 'cavalry') eRes = applySideDeploy(b, 'enemy', 'cavalry', pShieldUp, pArchersUp);

  const cavalryBlocked: 'player' | 'enemy' | null =
    pRes.cavalryBlocked ? 'player' : eRes.cavalryBlocked ? 'enemy' : null;

  let cutinType: DeployCardId | null = null;
  let cutinSide: 'player' | 'enemy' | null = null;
  if (pPick === 'infantry' || pPick === 'archer') {
    cutinType = pPick;
    cutinSide = 'player';
  } else if (pPick === 'none' && ePick !== 'none') {
    cutinType = ePick;
    cutinSide = 'enemy';
  }

  const cutinSpeaker = cutinSide === 'player' ? b.forceCommanderName : cutinSide === 'enemy' ? `${b.enemyName} 지휘관` : '';
  const cutinLine = cutinType
    ? (cutinSide === 'player'
        ? (storyCommanderOf(b.forceCommanderId)?.cutins[cutinType] ?? DEPLOY_META[cutinType].cutinLine)
        : DEPLOY_META[cutinType].cutinLine)
    : '';

  const headline =
    cavalryBlocked === 'enemy'
      ? '🛡 보병 방패벽이 적 기병 돌격을 정면으로 격퇴! 적 기세 붕괴!'
      : cavalryBlocked === 'player'
        ? '💥 적의 보병 방패벽에 아군 기병 돌격이 막혔다! 큰 손실!'
        : pRes.cavalryOverrun
          ? '🐎 후열 유린! 아군 기병이 적 궁병대를 짓밟고 돌파한다!'
          : eRes.cavalryOverrun
            ? '⚠ 적 기병이 아군 궁병대를 짓밟고 후열을 유린했다!'
            : pRes.archerPierced
              ? '🏹 관통 사격! 아군 궁병이 적의 방패벽을 화살비로 꿰뚫는다!'
              : eRes.archerPierced
                ? '⚠ 적 궁병의 관통 사격! 아군 방패벽이 뚫리고 있다!'
                : pPick === 'cavalry'
                  ? '🐎 아군 기병 돌격! 적진을 가로지른다!'
                  : pPick === 'archer'
                    ? '🏹 아군 궁병대 투입! 후열 화살 지원 개시!'
                    : pPick === 'infantry'
                      ? '🛡 아군 보병 방패벽 전개! 전선을 굳힌다!'
                      : ePick !== 'none'
                        ? `기세를 비축(+${HOLD_CMD_BONUS})하는 사이 적이 「${DEPLOY_META[ePick].name}」을(를) 투입했다!`
                        : `양측 모두 전선을 유지하며 지휘 기세(+${HOLD_CMD_BONUS})를 모은다!`;

  setLiveBanner(
    b,
    headline,
    (cavalryBlocked === 'enemy' || pRes.cavalryOverrun || pRes.archerPierced) ? 'good'
      : (cavalryBlocked === 'player' || eRes.cavalryOverrun || eRes.archerPierced) ? 'bad' : 'warn',
  );

  b.nextDecisionSec = b.clashSec + 8.0;
  b.enemyNextLiveSec = b.clashSec + 2.8 + nextRand(b) * 1.2;

  const out: DecisionOutcome = {
    playerDeploy: pPick,
    enemyDeploy: ePick,
    cavalryBlocked,
    cutinType,
    cutinSide,
    cutinSpeaker,
    cutinLine,
    headline,
  };
  b.lastOutcome = out;
  return out;
};

/** Continuous melee step: command regeneration, anti-turtle stall pressure, live telegraphs, and Tier 3 Last Stand. */
export const stepGrandClash = (b: GrandBattle, dt: number): 'continue' | 'decision' | 'ended' => {
  b.clashSec += dt;

  const pShield = b.clashSec < b.playerShieldUntil;
  const eShield = b.clashSec < b.enemyShieldUntil;
  const pArchers = b.clashSec < b.playerArchersUntil;
  const eArchers = b.clashSec < b.enemyArchersUntil;
  const pActive = pShield || pArchers || b.playerCavalryState === 'charging';

  // Anti-turtle stall tracker: sitting at near-max momentum with no active play surrenders initiative!
  if (b.playerCmd >= STALL_CMD_THRESHOLD && !pActive && !b.enemyTelegraph) {
    b.playerStallSec += dt;
  } else {
    b.playerStallSec = Math.max(0, b.playerStallSec - dt * 2.5);
  }
  const stalling = b.playerStallSec >= STALL_TRIGGER_SEC;

  // Tier 3 Last Stand frenzy when enemy drops below 40% troops!
  const tierMeta = BATTLE_TIER_META[b.enemyTier];
  if (!b.enemyLastStand && tierMeta.lastStandAt > 0 && b.enemyMen <= b.enemyMax * tierMeta.lastStandAt) {
    b.enemyLastStand = true;
    setLiveBanner(b, '🔥 적군 결사 항전 돌입! 기세 회복이 빨라집니다 — 끝까지 방심 금지!', 'bad');
  }

  // Symmetric command momentum regeneration (+ rally boost when pushed back, + enemy initiative on stall/last stand)
  const pRegen = CMD_REGEN_PER_SEC + (b.front < -18 ? 1.2 : 0);
  const eRegen = CMD_REGEN_PER_SEC
    + (b.front > 18 ? 1.2 : 0)
    + (stalling ? 3.6 : 0)
    + (b.enemyLastStand ? 2.8 : 0);
  b.playerCmd = Math.min(MAX_CMD, b.playerCmd + pRegen * dt);
  b.enemyCmd = Math.min(MAX_CMD, b.enemyCmd + eRegen * dt);

  if (b.clashSec >= b.playerCavalryUntil) b.playerCavalryState = 'none';
  if (b.clashSec >= b.enemyCavalryUntil) b.enemyCavalryState = 'none';

  // Resolve active live enemy telegraph windup when its countdown finishes!
  if (b.enemyTelegraph && b.clashSec >= b.enemyTelegraph.resolvesAt) {
    resolveEnemyTelegraph(b);
  } else if (!b.enemyTelegraph && b.clashSec >= b.enemyNextLiveSec && b.nextDecisionSec - b.clashSec > tierMeta.telegraphSec + 0.35) {
    // Queue a new live enemy telegraph windup so the player gets a real-time counter window!
    tryEnemyLiveDeploy(b);
  }

  const ter = GRAND_TERRAIN_META[b.terrainId] ?? GRAND_TERRAIN_META.plain;
  const pForm = getBattleFormationMeta(b.playerFormationId);
  const eForm = getBattleFormationMeta(b.enemyFormationId);
  const pMatchPow = b.formationMatchup === 'advantage' ? 1.05 : b.formationMatchup === 'disadvantage' ? 0.96 : 1.0;
  const eMatchPow = b.formationMatchup === 'disadvantage' ? 1.05 : b.formationMatchup === 'advantage' ? 0.96 : 1.0;
  const pShieldNow = b.clashSec < b.playerShieldUntil;
  const eShieldNow = b.clashSec < b.enemyShieldUntil;
  const pArchersNow = b.clashSec < b.playerArchersUntil;
  const eArchersNow = b.clashSec < b.enemyArchersUntil;

  let pPow = b.playerMen * (1 + b.playerBonus) * ter.infantryMeleeMul * pForm.powerMul * pMatchPow;
  let ePow = b.enemyMen * (1 + b.enemyBonus) * ter.infantryMeleeMul * eForm.powerMul * eMatchPow;

  if (pShieldNow) pPow *= 1.18 * ter.shieldPowMul;
  if (eShieldNow) ePow *= 1.18 * ter.shieldPowMul;
  if (pArchersNow) pPow *= 1 + (eShieldNow ? 0.34 : 0.22) * ter.archerDmgMul * pForm.archerDmgMul;
  if (eArchersNow) ePow *= 1 + (pShieldNow ? 0.34 : 0.22) * ter.archerDmgMul * eForm.archerDmgMul;
  if (b.playerCavalryState === 'charging') pPow *= 1 + 0.26 * ter.cavMul * pForm.cavDmgMul * (b.playerUnitMods.cavalryMul ?? 1);
  if (b.enemyCavalryState === 'charging') ePow *= 1 + 0.26 * ter.cavMul * eForm.cavDmgMul * (b.enemyUnitMods.cavalryMul ?? 1);

  const ratio = pPow / Math.max(1, ePow);
  const battleScale = scaleOf((b.initialPlayerMen + b.initialEnemyMen) / 2);

  // Shield Wall reduces melee casualties by 25%, BUT takes +50% piercing arrow damage from Archers!
  const pMeleeDmg = (24 + 18 * clamp(ratio, 0.45, 2.1)) * battleScale * (eShieldNow ? 0.75 : 1) * eForm.damageTakenMul;
  const eMeleeDmg = (24 + 18 * clamp(1 / Math.max(0.35, ratio), 0.45, 2.1)) * battleScale * (pShieldNow ? 0.75 : 1) * pForm.damageTakenMul;
  const pArrowChip = pArchersNow ? 25 * battleScale * ter.archerDmgMul * pForm.archerDmgMul * (eShieldNow ? 1.5 : 1) * eForm.damageTakenMul : 0;
  const eArrowChip = eArchersNow ? 25 * battleScale * ter.archerDmgMul * eForm.archerDmgMul * (pShieldNow ? 1.5 : 1) * pForm.damageTakenMul : 0;

  b.enemyDmgAcc += (pMeleeDmg + pArrowChip) * dt;
  b.playerDmgAcc += (eMeleeDmg + eArrowChip) * dt;
  const eLoss = Math.floor(b.enemyDmgAcc);
  const pLoss = Math.floor(b.playerDmgAcc);
  b.enemyDmgAcc -= eLoss;
  b.playerDmgAcc -= pLoss;
  b.enemyMen = Math.max(0, b.enemyMen - eLoss);
  b.playerMen = Math.max(0, b.playerMen - pLoss);

  const stallPush = stalling ? -2.4 * dt : 0;
  const push = clamp((ratio - 1) * 6.5, -4, 4) * dt + stallPush;
  b.front = clamp(b.front + push, -100, 100);

  if (b.front >= 98 || b.enemyMen <= b.enemyMax * 0.16) {
    b.enemyTelegraph = null;
    b.winner = 'player';
    b.winReason = '적 전선을 완전히 무너뜨리고 승리했습니다!';
    return 'ended';
  }
  if (b.front <= -98 || b.playerMen <= b.playerMax * 0.16) {
    b.enemyTelegraph = null;
    b.winner = 'enemy';
    b.winReason = '아군 보병 전선이 무너져 후퇴했습니다.';
    return 'ended';
  }

  if (!b.enemyTelegraph && b.clashSec >= b.nextDecisionSec) {
    openDecisionMoment(b);
    return 'decision';
  }
  return 'continue';
};
