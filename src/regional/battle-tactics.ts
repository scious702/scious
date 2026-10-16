import type { CommanderDoctrine, FactionId, RegionalWorldState } from './types.ts';
import { westernFactionName } from './western-content.ts';

export type GrandStrategy = 'frontal_pressure' | 'flanking_maneuver' | 'feigned_counter';
export type ClashTactic = 'assault' | 'maneuver' | 'formation';

export interface TacticalCommanderProfile {
  command: number;
  assault: number;
  maneuver: number;
  formation: number;
  encounterPower: number;
  signatureSkill: string;
}

export interface TacticalStrategistProfile {
  id: string;
  name: string;
  intellect: number;
  insight: number;
}

export interface TacticalSideSpec {
  factionId: FactionId;
  commanderId: string;
  doctrine: CommanderDoctrine;
  commander: TacticalCommanderProfile;
  strategist: TacticalStrategistProfile;
  strategy: GrandStrategy;
}

export interface TacticalBattleSpec {
  seed: number;
  attacker: TacticalSideSpec;
  defender: TacticalSideSpec;
}

export interface TacticalClashRecord {
  clash: 1 | 2 | 3;
  attackerTactic: ClashTactic;
  defenderTactic: ClashTactic;
  matchupEdge: -1 | 0 | 1;
  attackerScore: number;
  defenderScore: number;
  momentumDelta: number;
  momentumAfter: number;
  result: 'attacker_edge' | 'even' | 'defender_edge';
  narrationKey:
    | 'central_breakthrough'
    | 'flank_attack'
    | 'formation_hold'
    | 'countercharge'
    | 'contested';
}

export interface TacticalEncounterRecord {
  clash: 2 | 3;
  attackerCommanderId: string;
  defenderCommanderId: string;
  attackerSkill: string;
  defenderSkill: string;
  winner: 'attacker' | 'defender' | 'draw';
  momentumDelta: number;
}

export interface TacticalBattleState {
  spec: TacticalBattleSpec;
  clashes: TacticalClashRecord[];
  momentum: number;
  encounter?: TacticalEncounterRecord;
}

export type TacticalStrategyCue = 'forward_activity' | 'reserved_posture';

/** Resolved contact feedback: doctrine and exact defender strategy remain inside the battle contact boundary. */
export type TacticalBattlePresentationState = Omit<TacticalBattleState, 'spec'> & {
  spec: {
    seed: number;
    attacker: Omit<TacticalSideSpec, 'doctrine'>;
    defender: Omit<TacticalSideSpec, 'doctrine' | 'strategy'>;
  };
  defenderStrategyCue: TacticalStrategyCue;
};

type TacticalBattleResolvableState = {
  clashes: TacticalClashRecord[];
  momentum: number;
};

export interface TacticalBattleOutcome<TState extends TacticalBattleResolvableState = TacticalBattleState> {
  state: TState;
  attackerPowerMultiplier: number;
  defenderPowerMultiplier: number;
  tacticalBand: 'attacker_advantage' | 'balanced' | 'defender_advantage';
}

export const GRAND_STRATEGY_COPY: Record<GrandStrategy, { name: string; description: string }> = {
  frontal_pressure: {
    name: '정면 압박',
    description: '초반부터 중앙에 병력을 집중해 상대가 진형을 갖추기 전에 밀어붙인다.',
  },
  flanking_maneuver: {
    name: '우회 기동',
    description: '초반 정면을 묶고 2차 접전부터 측면 기동으로 적 전열을 흔든다.',
  },
  feigned_counter: {
    name: '유인·반격',
    description: '첫 충격을 받아내며 상대를 끌어들인 뒤 후반 접전에서 강하게 되받아친다.',
  },
};

export const CLASH_TACTIC_COPY: Record<ClashTactic, { name: string; description: string }> = {
  assault: { name: '강공', description: '중앙에 힘을 집중해 빠르게 충돌하고 돌파한다.' },
  maneuver: { name: '기동', description: '정면을 피하고 측면과 빈틈을 노린다.' },
  formation: { name: '방진', description: '전열을 고정해 충격을 흡수하고 반격 기회를 만든다.' },
};

export const isGrandStrategy = (value: unknown): value is GrandStrategy =>
  value === 'frontal_pressure' || value === 'flanking_maneuver' || value === 'feigned_counter';

export const isClashTactic = (value: unknown): value is ClashTactic =>
  value === 'assault' || value === 'maneuver' || value === 'formation';

export const tacticalBattleSeed = (
  round: number,
  attackerForceId: string,
  targetTerritoryId: string,
): number => {
  const text = `${round}:${attackerForceId}:${targetTerritoryId}`;
  let value = 17;
  for (let index = 0; index < text.length; index += 1) value = (value * 31 + text.charCodeAt(index)) >>> 0;
  return value;
};

export const PROTOTYPE_STRATEGISTS: Record<FactionId, TacticalStrategistProfile> = {
  kingdom: { id: 'kingdom_strategist', name: '엘리안', intellect: 78, insight: 72 },
  empire: { id: 'empire_strategist', name: '세베른', intellect: 82, insight: 68 },
  league: { id: 'league_strategist', name: '리오나', intellect: 75, insight: 84 },
};

export const PROTOTYPE_COMMANDER_TACTICS: Record<string, TacticalCommanderProfile> = {
  kingdom_vanguard_commander: { command: 78, assault: 86, maneuver: 65, formation: 58, encounterPower: 83, signatureSkill: '왕가의 돌파검' },
  kingdom_guard_commander: { command: 82, assault: 58, maneuver: 62, formation: 86, encounterPower: 72, signatureSkill: '왕가의 철벽' },
  empire_vanguard_commander: { command: 80, assault: 84, maneuver: 72, formation: 60, encounterPower: 86, signatureSkill: '철혈참' },
  empire_guard_commander: { command: 84, assault: 57, maneuver: 64, formation: 88, encounterPower: 75, signatureSkill: '북벽진' },
  league_vanguard_commander: { command: 77, assault: 68, maneuver: 89, formation: 55, encounterPower: 80, signatureSkill: '질풍절영' },
  league_guard_commander: { command: 79, assault: 59, maneuver: 73, formation: 83, encounterPower: 70, signatureSkill: '유수반격' },
};

export const PROTOTYPE_COMMANDER_DOCTRINES: Record<string, CommanderDoctrine> = {
  kingdom_vanguard_commander: 'aggressive',
  kingdom_guard_commander: 'balanced',
  empire_vanguard_commander: 'aggressive',
  empire_guard_commander: 'cautious',
  league_vanguard_commander: 'balanced',
  league_guard_commander: 'cautious',
};

export function commanderTacticalProfile(world:RegionalWorldState,commanderId:string):TacticalCommanderProfile {
  if(world.campaignId!=='western_campaign_v0_1') {
    const profile=PROTOTYPE_COMMANDER_TACTICS[commanderId];
    if(!profile)throw new Error(`unknown tactical commander profile ${commanderId}`);
    return {...profile};
  }
  const commander=world.commanders[commanderId];
  if(!commander)throw new Error(`unknown tactical commander profile ${commanderId}`);
  if(commanderId===`${commander.factionId}_vanguard_commander`)
    return {...PROTOTYPE_COMMANDER_TACTICS.kingdom_vanguard_commander,signatureSkill:'선봉 돌파'};
  if(commanderId===`${commander.factionId}_guard_commander`)
    return {...PROTOTYPE_COMMANDER_TACTICS.kingdom_guard_commander,signatureSkill:'수비 철벽'};
  throw new Error(`unknown tactical commander profile ${commanderId}`);
}
export function factionStrategistProfile(world:RegionalWorldState,factionId:FactionId):TacticalStrategistProfile {
  if(!world.factions[factionId])throw new Error(`unknown strategist faction ${factionId}`);
  if(world.campaignId==='western_campaign_v0_1')return {...PROTOTYPE_STRATEGISTS.kingdom,id:`${factionId}_strategist`,name:`${westernFactionName(factionId)} 참모`};
  const profile=PROTOTYPE_STRATEGISTS[factionId];
  if(!profile)throw new Error(`unknown strategist faction ${factionId}`);
  return {...profile};
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const tacticSkill = (profile: TacticalCommanderProfile, tactic: ClashTactic): number =>
  profile[tactic];

export const tacticMatchupEdge = (attacker: ClashTactic, defender: ClashTactic): -1 | 0 | 1 => {
  if (attacker === defender) return 0;
  if (
    (attacker === 'assault' && defender === 'maneuver') ||
    (attacker === 'maneuver' && defender === 'formation') ||
    (attacker === 'formation' && defender === 'assault')
  ) return 1;
  return -1;
};

const strategyTacticBonus = (
  strategy: GrandStrategy,
  tactic: ClashTactic,
  clash: 1 | 2 | 3,
): number => {
  if (strategy === 'frontal_pressure') {
    if (tactic === 'assault') return clash === 1 ? 7 : clash === 2 ? 4 : 2;
    if (tactic === 'formation') return -1;
    return 0;
  }
  if (strategy === 'flanking_maneuver') {
    if (tactic === 'maneuver') return clash === 1 ? 1 : clash === 2 ? 7 : 5;
    if (tactic === 'assault' && clash === 1) return -2;
    return 0;
  }
  if (tactic === 'formation') return clash === 1 ? 6 : 2;
  if (tactic === 'assault') return clash === 1 ? -2 : clash === 2 ? 5 : 7;
  return 0;
};

const narrationFor = (
  attackerTactic: ClashTactic,
  defenderTactic: ClashTactic,
  delta: number,
): TacticalClashRecord['narrationKey'] => {
  if (Math.abs(delta) <= 2) return 'contested';
  if (delta > 0) {
    if (attackerTactic === 'maneuver') return 'flank_attack';
    if (attackerTactic === 'assault') return 'central_breakthrough';
    return 'countercharge';
  }
  if (defenderTactic === 'formation') return 'formation_hold';
  if (defenderTactic === 'maneuver') return 'flank_attack';
  return 'countercharge';
};

export const createTacticalBattleState = (spec: TacticalBattleSpec): TacticalBattleState => ({
  spec,
  clashes: [],
  momentum: 0,
});

export const resolveTacticalClash = (
  state: TacticalBattleState,
  attackerTactic: ClashTactic,
  defenderTactic: ClashTactic,
): TacticalBattleState => {
  if (state.clashes.length >= 3) throw new Error('tactical battle already has three clashes');
  const clash = (state.clashes.length + 1) as 1 | 2 | 3;
  const edge = tacticMatchupEdge(attackerTactic, defenderTactic);
  const attacker = state.spec.attacker;
  const defender = state.spec.defender;
  const attackerScore =
    tacticSkill(attacker.commander, attackerTactic) * 0.14 +
    attacker.commander.command * 0.04 +
    attacker.strategist.intellect * 0.025 +
    strategyTacticBonus(attacker.strategy, attackerTactic, clash) +
    edge * 8;
  const defenderScore =
    tacticSkill(defender.commander, defenderTactic) * 0.14 +
    defender.commander.command * 0.04 +
    defender.strategist.intellect * 0.025 +
    strategyTacticBonus(defender.strategy, defenderTactic, clash);
  const momentumDelta = Math.round(clamp(attackerScore - defenderScore, -16, 16));
  const momentumAfter = clamp(state.momentum + momentumDelta, -36, 36);
  const record: TacticalClashRecord = {
    clash,
    attackerTactic,
    defenderTactic,
    matchupEdge: edge,
    attackerScore,
    defenderScore,
    momentumDelta,
    momentumAfter,
    result: momentumDelta >= 3 ? 'attacker_edge' : momentumDelta <= -3 ? 'defender_edge' : 'even',
    narrationKey: narrationFor(attackerTactic, defenderTactic, momentumDelta),
  };
  return {
    ...state,
    clashes: [...state.clashes, record],
    momentum: momentumAfter,
  };
};

const hashText = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const seededUnit = (seed: number, key: string): number => {
  let value = (seed ^ hashText(key)) >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return (value >>> 0) / 0x100000000;
};

export const chooseDoctrineStrategy = (
  doctrine: CommanderDoctrine,
  seed: number,
  key: string,
): GrandStrategy => {
  const roll = seededUnit(seed, `${key}:strategy`);
  if (doctrine === 'aggressive') return roll < 0.65 ? 'frontal_pressure' : roll < 0.85 ? 'flanking_maneuver' : 'feigned_counter';
  if (doctrine === 'cautious') return roll < 0.62 ? 'feigned_counter' : roll < 0.82 ? 'flanking_maneuver' : 'frontal_pressure';
  return roll < 0.4 ? 'flanking_maneuver' : roll < 0.7 ? 'frontal_pressure' : 'feigned_counter';
};

export const chooseDoctrineTactic = (
  doctrine: CommanderDoctrine,
  clash: 1 | 2 | 3,
  seed: number,
  key: string,
  momentum: number,
): ClashTactic => {
  const roll = seededUnit(seed, `${key}:clash:${clash}:${momentum}`);
  if (doctrine === 'aggressive') {
    if (momentum < -10 && roll < 0.35) return 'formation';
    return roll < 0.58 ? 'assault' : roll < 0.83 ? 'maneuver' : 'formation';
  }
  if (doctrine === 'cautious') {
    if (momentum > 10 && roll < 0.3) return 'assault';
    return roll < 0.52 ? 'formation' : roll < 0.78 ? 'maneuver' : 'assault';
  }
  const cycle: ClashTactic[] = ['maneuver', 'formation', 'assault'];
  return roll < 0.45 ? cycle[(clash - 1) % cycle.length] : roll < 0.72 ? 'assault' : roll < 0.88 ? 'maneuver' : 'formation';
};

export const maybeResolveEncounter = (state: TacticalBattleState): TacticalBattleState => {
  if (state.encounter || state.clashes.length < 2) return state;
  const clash = state.clashes.length as 2 | 3;
  const intensity = state.clashes.slice(-2).reduce((sum, record) => sum + Math.abs(record.momentumDelta), 0);
  const roll = seededUnit(
    state.spec.seed,
    `${state.spec.attacker.commanderId}:${state.spec.defender.commanderId}:encounter:${clash}`,
  );
  const threshold = clamp(0.18 + intensity * 0.012, 0.18, 0.52);
  if (roll >= threshold) return state;

  const attackerRoll = seededUnit(state.spec.seed, `${state.spec.attacker.commanderId}:encounter-power:${clash}`);
  const defenderRoll = seededUnit(state.spec.seed, `${state.spec.defender.commanderId}:encounter-power:${clash}`);
  const attackerScore = state.spec.attacker.commander.encounterPower + Math.round((attackerRoll - 0.5) * 10);
  const defenderScore = state.spec.defender.commander.encounterPower + Math.round((defenderRoll - 0.5) * 10);
  const difference = attackerScore - defenderScore;
  const winner = difference >= 4 ? 'attacker' : difference <= -4 ? 'defender' : 'draw';
  const momentumDelta = winner === 'attacker' ? 6 : winner === 'defender' ? -6 : 0;
  const encounter: TacticalEncounterRecord = {
    clash,
    attackerCommanderId: state.spec.attacker.commanderId,
    defenderCommanderId: state.spec.defender.commanderId,
    attackerSkill: state.spec.attacker.commander.signatureSkill,
    defenderSkill: state.spec.defender.commander.signatureSkill,
    winner,
    momentumDelta,
  };
  return {
    ...state,
    encounter,
    momentum: clamp(state.momentum + momentumDelta, -36, 36),
  };
};

export const finalizeTacticalBattle = <TState extends TacticalBattleResolvableState>(
  state: TState,
): TacticalBattleOutcome<TState> => {
  if (state.clashes.length !== 3) throw new Error('tactical battle requires exactly three clashes');
  const momentum = state.momentum;
  const attackerPowerMultiplier = clamp(1 + momentum * 0.004, 0.88, 1.12);
  const defenderPowerMultiplier = clamp(1 - momentum * 0.003, 0.91, 1.09);
  return {
    state,
    attackerPowerMultiplier,
    defenderPowerMultiplier,
    tacticalBand: momentum >= 9 ? 'attacker_advantage' : momentum <= -9 ? 'defender_advantage' : 'balanced',
  };
};
