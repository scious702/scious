// Statecraft Depth: National Edicts (quarterly policy), Court 3 Offices (character-driven
// administration using native + recruited officers), and Territory Focus (distinct strategic roles).
import type { Commander } from '../arena/roster.ts';
import { factionOfficers } from './faction-officers.ts';
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';

// ---- 1. National Edicts (분기 국책: 4 rounds = 1 year) ----

export type NationalEdictId = 'commerce' | 'granary' | 'military' | 'espionage';
export const EDICT_DURATION_ROUNDS = 4;

export interface NationalEdictMeta {
  id: NationalEdictId;
  name: string;
  glyph: string;
  tagline: string;
  summary: string;
}

export const NATIONAL_EDICTS: Record<NationalEdictId, NationalEdictMeta> = {
  commerce: {
    id: 'commerce',
    name: '상업 진흥',
    glyph: '💰',
    tagline: '번영 · 확장 빌드',
    summary: '금 수입 +22% · 영지 개발 비용 -15%',
  },
  granary: {
    id: 'granary',
    name: '둔전 · 비축',
    glyph: '🌾',
    tagline: '겨울 대비 · 장기전',
    summary: '식량 수입 +28% · 특식 식량 비용 -30%',
  },
  military: {
    id: 'military',
    name: '군제 개혁',
    glyph: '⚔',
    tagline: '공세 · 결전 빌드',
    summary: '보충·용병 비용 -20% · 야전 전투력 +7%',
  },
  espionage: {
    id: 'espionage',
    name: '첩보 · 회유',
    glyph: '🕵',
    tagline: '외교 · 팽창 안정',
    summary: '선물·공작 비용 -25% · 점령지 민심 진정 -3/R',
  },
};

export const EDICT_IDS: NationalEdictId[] = ['commerce', 'granary', 'military', 'espionage'];

// ---- 2. Court 3 Offices (궁정 3직책: 재상 · 군수관 · 첩보관) ----

export type CourtOfficeId = 'chancellor' | 'quartermaster' | 'spymaster';

export interface CourtOfficeMeta {
  id: CourtOfficeId;
  name: string;
  glyph: string;
  role: string;
}

export const COURT_OFFICES: Record<CourtOfficeId, CourtOfficeMeta> = {
  chancellor: { id: 'chancellor', name: '재상', glyph: '📜', role: '내정 · 세수 · 민심' },
  quartermaster: { id: 'quartermaster', name: '군수관', glyph: '🌾', role: '군량 · 보급 · 보충' },
  spymaster: { id: 'spymaster', name: '첩보관', glyph: '🗡', role: '외교 · 공작 · 방첩' },
};

export const COURT_OFFICE_IDS: CourtOfficeId[] = ['chancellor', 'quartermaster', 'spymaster'];

export interface CourtOfficeEffect {
  summary: string;
  quote: string;
  goldMul: number;
  foodMul: number;
  upkeepMul: number;
  devCostMul: number;
  diploCostMul: number;
  unrestDelta: number;
  reinforceMenBonus: number;
  defenseBonus: number;
  sabotageUnrestBonus: number;
}

const NEUTRAL_OFFICE_EFFECT: CourtOfficeEffect = {
  summary: '공석 (인물을 임명하면 성향별 내정 보너스가 적용됩니다)',
  quote: '',
  goldMul: 1,
  foodMul: 1,
  upkeepMul: 1,
  devCostMul: 1,
  diploCostMul: 1,
  unrestDelta: 0,
  reinforceMenBonus: 0,
  defenseBonus: 0,
  sabotageUnrestBonus: 0,
};

/** Evaluates an officer's contribution in a given court office based on their personality tags. */
export const courtOfficeEffectFor = (office: CourtOfficeId, officer?: Commander): CourtOfficeEffect => {
  if (!officer) return NEUTRAL_OFFICE_EFFECT;
  const has = (tag: Commander['tags'][number]) => officer.tags.includes(tag);

  if (office === 'chancellor') {
    if (has('perceptive')) {
      return {
        ...NEUTRAL_OFFICE_EFFECT,
        goldMul: 1.12,
        summary: '통찰 재상 · 금 수입 +12%',
        quote: '세수와 교역 장부의 빈틈을 메워 국고를 불려 놓겠습니다.',
      };
    }
    if (has('aggressive')) {
      return {
        ...NEUTRAL_OFFICE_EFFECT,
        goldMul: 1.07,
        devCostMul: 0.9,
        summary: '과감한 재상 · 금 수입 +7% · 영지 개발 -10%',
        quote: '돈은 쌓아 두는 게 아니라 굴려서 판을 키우는 겁니다!',
      };
    }
    return {
      ...NEUTRAL_OFFICE_EFFECT,
      unrestDelta: -2,
      summary: '신중/견실 재상 · 전 영지 민심 -2/R 안정',
      quote: '백성이 평온해야 세금도 군대도 오래 버팁니다.',
    };
  }

  if (office === 'quartermaster') {
    if (has('perceptive')) {
      return {
        ...NEUTRAL_OFFICE_EFFECT,
        foodMul: 1.14,
        summary: '통찰 군수관 · 식량 수입 +14%',
        quote: '수확 시기와 창고 동선을 최적화해 군량을 넉넉히 채우겠습니다.',
      };
    }
    if (has('aggressive')) {
      return {
        ...NEUTRAL_OFFICE_EFFECT,
        reinforceMenBonus: 200,
        summary: '맹공 군수관 · 부대 보충 시 +200명 추가',
        quote: '신병들을 빡세게 훈련시켜 전선으로 바로 밀어 넣겠습니다!',
      };
    }
    return {
      ...NEUTRAL_OFFICE_EFFECT,
      upkeepMul: 0.85,
      summary: '견실/신중 군수관 · 군량 소모 -15%',
      quote: '단 한 톨의 군량도 허투루 새지 않게 꽉 묶어 두겠습니다.',
    };
  }

  // spymaster
  if (has('perceptive')) {
    return {
      ...NEUTRAL_OFFICE_EFFECT,
      diploCostMul: 0.8,
      summary: '통찰 첩보관 · 선물·공작 비용 -20%',
      quote: '이웃 궁정의 약점을 꿰고 있으면 외교도 공작도 헐값이죠.',
    };
  }
  if (has('aggressive')) {
    return {
      ...NEUTRAL_OFFICE_EFFECT,
      sabotageUnrestBonus: 10,
      summary: '맹공 첩보관 · 공작 시 적 민심 +10 추가 교란',
      quote: '적 후방에 불씨를 던져 두겠습니다. 알아서 무너지게 말이죠.',
    };
  }
  return {
    ...NEUTRAL_OFFICE_EFFECT,
    defenseBonus: 0.04,
    summary: '견실/신중 첩보관 · 아군 영지 방어 +4% (방첩)',
    quote: '적의 밀정이 우리 성벽 근처에도 못 오게 철저히 막겠습니다.',
  };
};

/** Returns all officers eligible for court offices (native 4 + recruited captives). */
export const courtCandidatesFor = (world: RegionalWorldState, factionId: FactionId): Commander[] => {
  const native = factionOfficers(factionId);
  const recruited = world.economy?.recruitedOfficers?.[factionId] ?? [];
  return [...native, ...recruited];
};

// ---- 3. Territory Focus (영지 특화: 상업 거점 / 대곡창 / 군사 요새) ----

export type TerritoryFocusId = 'commerce' | 'granary' | 'fortress';

export interface TerritoryFocusMeta {
  id: TerritoryFocusId;
  name: string;
  glyph: string;
  summary: string;
}

export const TERRITORY_FOCUSES: Record<TerritoryFocusId, TerritoryFocusMeta> = {
  commerce: {
    id: 'commerce',
    name: '상업 거점',
    glyph: '🏛',
    summary: '이 영지 금 산출 +35%',
  },
  granary: {
    id: 'granary',
    name: '대곡창',
    glyph: '🌾',
    summary: '이 영지 식량 산출 +40%',
  },
  fortress: {
    id: 'fortress',
    name: '군사 요새',
    glyph: '🏰',
    summary: '영지 방어 +10% · 보충 시 +200명',
  },
};

export const TERRITORY_FOCUS_IDS: TerritoryFocusId[] = ['commerce', 'granary', 'fortress'];

// ---- Combined statecraft query helpers ----

export const activeEdictOf = (world: RegionalWorldState, factionId: FactionId): { id: NationalEdictId; untilRound: number } | undefined => {
  const entry = world.economy?.edicts?.[factionId];
  if (!entry || entry.untilRound < world.round) return undefined;
  return entry;
};

export const appointedOfficerOf = (
  world: RegionalWorldState,
  factionId: FactionId,
  office: CourtOfficeId,
): Commander | undefined => {
  const id = world.economy?.courtOffices?.[factionId]?.[office];
  if (!id) return undefined;
  return courtCandidatesFor(world, factionId).find(o => o.id === id);
};

export const territoryFocusOf = (world: RegionalWorldState, territoryId: TerritoryId): TerritoryFocusId | undefined =>
  world.economy?.territories[territoryId]?.focus;

/** Aggregated passive modifiers from a faction's active Edict + 3 Court Offices. */
export const factionStatecraftMods = (world: RegionalWorldState, factionId: FactionId) => {
  const edict = activeEdictOf(world, factionId)?.id;
  const chan = courtOfficeEffectFor('chancellor', appointedOfficerOf(world, factionId, 'chancellor'));
  const qm = courtOfficeEffectFor('quartermaster', appointedOfficerOf(world, factionId, 'quartermaster'));
  const spy = courtOfficeEffectFor('spymaster', appointedOfficerOf(world, factionId, 'spymaster'));

  return {
    edict,
    goldMul: (edict === 'commerce' ? 1.22 : 1) * chan.goldMul,
    foodMul: (edict === 'granary' ? 1.28 : 1) * qm.foodMul,
    upkeepMul: qm.upkeepMul,
    devCostMul: (edict === 'commerce' ? 0.85 : 1) * chan.devCostMul,
    diploCostMul: (edict === 'espionage' ? 0.75 : 1) * spy.diploCostMul,
    reinforceCostMul: edict === 'military' ? 0.8 : 1,
    rationCostMul: edict === 'granary' ? 0.7 : 1,
    battleBonus: edict === 'military' ? 0.07 : 0,
    unrestDelta: chan.unrestDelta,
    occupiedUnrestDelta: edict === 'espionage' ? -3 : 0,
    reinforceMenBonus: qm.reinforceMenBonus,
    defenseBonus: spy.defenseBonus,
    sabotageUnrestBonus: spy.sabotageUnrestBonus,
  };
};
