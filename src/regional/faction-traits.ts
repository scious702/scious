// Asymmetric national traits for all 15 western campaign realms.
// Grounded directly in each realm's lore identity (western-country-copy.json)
// so choosing a nation meaningfully shapes economy, diplomacy, espionage, and field battles.
import type { FactionId } from './types.ts';

export interface FactionUnitMods {
  shieldDurBonus?: number;
  archerDurBonus?: number;
  cavalryMul?: number;
}

export interface FactionTrait {
  id: FactionId;
  name: string;
  glyph: string;
  summary: string;
  /** Multiplier on territory gold yield (e.g. 1.15 = +15%). */
  goldYieldMul?: number;
  /** Extra gold yield multiplier on mountain/mine territories (광산·산록·고원·협곡). */
  mountainGoldBonus?: number;
  /** Multiplier on territory food yield. */
  foodYieldMul?: number;
  /** Multiplier on army food upkeep. */
  armyUpkeepMul?: number;
  /** Multiplier on army gold pay. */
  payMul?: number;
  /** Multiplier on territory development gold cost. */
  devCostMul?: number;
  /** Multiplier on territory fortification gold cost. */
  fortifyCostMul?: number;
  /** Multiplier on force reinforcement gold cost. */
  reinforceCostMul?: number;
  /** Multiplier on mercenary hiring gold cost. */
  mercCostMul?: number;
  /** Multiplier on espionage sabotage gold cost. */
  sabotageCostMul?: number;
  /** Multiplier on diplomatic gift gold cost. */
  giftCostMul?: number;
  /** Extra unrest reduction per round on every owned territory. */
  unrestDecayBonus?: number;
  /** Truce & alliance diplomatic credibility bonus. */
  diplomacyBonus?: boolean;
  /** Flat combat bonus when attacking. */
  attackBonus?: number;
  /** Flat combat bonus when defending. */
  defenseBonus?: number;
  /** Extra combat bonus added on top of ally flank support. */
  allyFlankExtra?: number;
  /** Extra combat bonus added on top of 2-force pincer attacks. */
  pincerExtra?: number;
  /** Unit-specific battlefield modifiers in real-time Grand Battles. */
  unitMods?: FactionUnitMods;
}

export const FACTION_TRAITS: Record<string, FactionTrait> = {
  cardora: {
    id: 'cardora',
    name: '광산 연방',
    glyph: '⛰',
    summary: '산악·광산 영지 금 +15% · 축성 비용 -25%',
    mountainGoldBonus: 0.15,
    fortifyCostMul: 0.75,
  },
  varken: {
    id: 'varken',
    name: '북방 철군',
    glyph: '⚔',
    summary: '공격전 전투력 +10% · 야전 기병 돌격 +15%',
    attackBonus: 0.10,
    unitMods: { cavalryMul: 1.15 },
  },
  erbaine: {
    id: 'erbaine',
    name: '기사단 선거왕',
    glyph: '🐎',
    summary: '병력 보충 비용 -20% · 야전 기병 돌격 +18%',
    reinforceCostMul: 0.80,
    unitMods: { cavalryMul: 1.18 },
  },
  kassel: {
    id: 'kassel',
    name: '제후 방위 동맹',
    glyph: '🛡',
    summary: '방어전 전투력 +10% · 동맹 측면 지원 +6% 추가',
    defenseBonus: 0.10,
    allyFlankExtra: 0.06,
  },
  rovain: {
    id: 'rovain',
    name: '완충 요새로',
    glyph: '🏰',
    summary: '방어전 전투력 +12% · 성벽 축성 비용 -30%',
    defenseBonus: 0.12,
    fortifyCostMul: 0.70,
  },
  scholeria: {
    id: 'scholeria',
    name: '왕실 행정부',
    glyph: '📜',
    summary: '영지 투자 비용 -20% · 매 라운드 민심 추가 안정',
    devCostMul: 0.80,
    unrestDecayBonus: 2,
  },
  harzen: {
    id: 'harzen',
    name: '장궁 귀족가',
    glyph: '🏹',
    summary: '야전 궁병 유지 +1.4초 · 방어전 전투력 +8%',
    defenseBonus: 0.08,
    unitMods: { archerDurBonus: 1.4 },
  },
  rosen_dual_crown: {
    id: 'rosen_dual_crown',
    name: '이중 왕관',
    glyph: '👑',
    summary: '야전 보병 방패벽 +1.3초 · 매 라운드 민심 추가 안정',
    unrestDecayBonus: 2,
    unitMods: { shieldDurBonus: 1.3 },
  },
  westwind_march: {
    id: 'westwind_march',
    name: '변경 정찰대',
    glyph: '🦅',
    summary: '2부대 협공 추가 +6% · 첩보 공작 비용 -30%',
    pincerExtra: 0.06,
    sabotageCostMul: 0.70,
  },
  arkel_holy_city: {
    id: 'arkel_holy_city',
    name: '성도의 권위',
    glyph: '✦',
    summary: '선물 비용 -30% · 휴전·동맹 협상 우대 · 민심 안정',
    giftCostMul: 0.70,
    diplomacyBonus: true,
    unrestDecayBonus: 3,
  },
  nerva: {
    id: 'nerva',
    name: '대곡창 비축',
    glyph: '🌾',
    summary: '영지 식량 생산 +25% · 군량 유지비 -15%',
    foodYieldMul: 1.25,
    armyUpkeepMul: 0.85,
  },
  landed_principality: {
    id: 'landed_principality',
    name: '장원 징집권',
    glyph: '⚜',
    summary: '병력 급료 -18% · 야전 보병 방패벽 +1.2초',
    payMul: 0.82,
    unitMods: { shieldDurBonus: 1.2 },
  },
  serat: {
    id: 'serat',
    name: '칠도시 상단',
    glyph: '💰',
    summary: '영지 금 수입 +15% · 용병 고용 비용 -22%',
    goldYieldMul: 1.15,
    mercCostMul: 0.78,
  },
  seven_houses: {
    id: 'seven_houses',
    name: '칠대가문 금고',
    glyph: '⚖',
    summary: '영지 금 수입 +12% · 첩보 공작 -35% · 선물 -25%',
    goldYieldMul: 1.12,
    sabotageCostMul: 0.65,
    giftCostMul: 0.75,
  },
  velasie: {
    id: 'velasie',
    name: '해상 정보망',
    glyph: '⚓',
    summary: '영지 금 수입 +12% · 첩보 공작 -35% · 야전 궁병 +1.2초',
    goldYieldMul: 1.12,
    sabotageCostMul: 0.65,
    unitMods: { archerDurBonus: 1.2 },
  },
};

export const factionTraitOf = (factionId: FactionId): FactionTrait | undefined =>
  FACTION_TRAITS[factionId];
