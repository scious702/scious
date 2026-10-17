import type {
  ControlPointKind,
  FactionId,
  RegionalWorldState,
  TerritoryId,
} from './types.ts';
import {
  appendRegionalHistory,
  commitSuccessfulCounterattackAdvance,
  consumeProactiveCommand,
  displaceEnemyRoutedForEntry,
  ownerReadyForceAt,
  RegionalCommandError,
  requireProactiveForce,
  routeForce,
  unopposedAttack,
} from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';
import { observeTerritoryForFaction } from './knowledge.ts';

export const BATTLE_POWER_EXPONENT = 0.85;
export const ATTACK_WIN_THRESHOLD = 1.05;
export const CASTLE_EXTRA_OWNER_BONUS = 0.1;

export type BattleBand =
  | 'clear_attack_win'
  | 'costly_attack_win'
  | 'close_defender_hold'
  | 'strong_defender_hold';

export interface BattleInput {
  attackerForceId: string;
  defenderForceId: string;
  attackerFactionId: FactionId;
  defenderFactionId: FactionId;
  attackerStrength: number;
  defenderStrength: number;
  territoryId: TerritoryId;
  territoryDefense: number;
  territoryOwnerFactionId: FactionId;
  controlPointKind: ControlPointKind;
}

export interface BattlePowerModifiers {
  attackerMultiplier: number;
  defenderMultiplier: number;
  /** A field battle already decided winner and losses; the formula only checks inputs. */
  fieldOutcome?: { winner: 'attacker' | 'defender'; attackerLossRate: number; defenderLossRate: number };
}

export interface BattleRecord extends BattleInput {
  attackerTacticalMultiplier: number;
  defenderTacticalMultiplier: number;
  attackerPower: number;
  defenderPower: number;
  powerRatio: number;
  band: BattleBand;
  winner: 'attacker' | 'defender';
  attackerLossRate: number;
  defenderLossRate: number;
  attackerLoss: number;
  defenderLoss: number;
  attackerStrengthAfter: number;
  defenderStrengthAfter: number;
  fieldOutcome?: BattlePowerModifiers['fieldOutcome'];
}

export interface AppliedBattleResult {
  battle: BattleRecord;
  historyId: string;
  consequence:
    | 'initial_invasion_failed'
    | 'front_attack_failed'
    | 'front_created'
    | 'territory_captured'
    | 'counterattack_failed'
    | 'counterattack_advanced';
}

const battleFail = (message: string): never => {
  throw new RegionalCommandError(message);
};

export const effectiveStrength = (strength: number): number =>
  Math.pow(strength, BATTLE_POWER_EXPONENT);

export const ownerBonusForBattle = (
  territoryDefense: number,
  controlPointKind: ControlPointKind,
): number => territoryDefense + (controlPointKind === 'castle' ? CASTLE_EXTRA_OWNER_BONUS : 0);

const lossRatesForRatio = (
  ratio: number,
): { band: BattleBand; attackerLossRate: number; defenderLossRate: number } => {
  if (ratio >= 1.3) {
    return { band: 'clear_attack_win', attackerLossRate: 0.2, defenderLossRate: 0.3 };
  }
  if (ratio >= ATTACK_WIN_THRESHOLD) {
    return { band: 'costly_attack_win', attackerLossRate: 0.27, defenderLossRate: 0.24 };
  }
  if (ratio >= 0.85) {
    return { band: 'close_defender_hold', attackerLossRate: 0.3, defenderLossRate: 0.22 };
  }
  return { band: 'strong_defender_hold', attackerLossRate: 0.35, defenderLossRate: 0.18 };
};

const integerLoss = (strength: number, rate: number): number =>
  Math.min(strength, Math.max(0, Math.round(strength * rate)));

export function resolveBattle(
  input: BattleInput,
  modifiers: BattlePowerModifiers = { attackerMultiplier: 1, defenderMultiplier: 1 },
): BattleRecord {
  if (!Number.isInteger(input.attackerStrength) || input.attackerStrength <= 0) {
    battleFail('attackerStrength must be a positive integer');
  }
  if (!Number.isInteger(input.defenderStrength) || input.defenderStrength <= 0) {
    battleFail('defenderStrength must be a positive integer');
  }
  if (!Number.isFinite(input.territoryDefense) || input.territoryDefense < 0) {
    battleFail('territoryDefense must be finite and non-negative');
  }
  if (
    input.territoryOwnerFactionId !== input.attackerFactionId &&
    input.territoryOwnerFactionId !== input.defenderFactionId
  ) {
    battleFail('territory owner must be one of the battle factions');
  }
  if (!Number.isFinite(modifiers.attackerMultiplier) || modifiers.attackerMultiplier <= 0) {
    battleFail('attacker tactical multiplier must be finite and positive');
  }
  if (!Number.isFinite(modifiers.defenderMultiplier) || modifiers.defenderMultiplier <= 0) {
    battleFail('defender tactical multiplier must be finite and positive');
  }

  const ownerBonus = ownerBonusForBattle(input.territoryDefense, input.controlPointKind);
  let attackerPower = effectiveStrength(input.attackerStrength) * modifiers.attackerMultiplier;
  let defenderPower = effectiveStrength(input.defenderStrength) * modifiers.defenderMultiplier;
  if (input.territoryOwnerFactionId === input.attackerFactionId) {
    attackerPower *= 1 + ownerBonus;
  } else {
    defenderPower *= 1 + ownerBonus;
  }

  const powerRatio = attackerPower / defenderPower;
  if (!Number.isFinite(attackerPower) || !Number.isFinite(defenderPower) || !Number.isFinite(powerRatio)) {
    battleFail('battle powers and powerRatio must be finite');
  }
  const field = modifiers.fieldOutcome;
  if (field) {
    const rates = [field.attackerLossRate, field.defenderLossRate];
    if (!rates.every(r => Number.isFinite(r) && r >= 0 && r < 1)) battleFail('field battle loss rates must be in [0, 1)');
    if (field.winner !== 'attacker' && field.winner !== 'defender') battleFail('field battle winner is invalid');
  }
  const formula = lossRatesForRatio(powerRatio);
  const attackerLossRate = field?.attackerLossRate ?? formula.attackerLossRate;
  const defenderLossRate = field?.defenderLossRate ?? formula.defenderLossRate;
  const band: BattleBand = !field ? formula.band
    : field.winner === 'attacker'
      ? (defenderLossRate - attackerLossRate >= 0.1 ? 'clear_attack_win' : 'costly_attack_win')
      : (attackerLossRate - defenderLossRate >= 0.1 ? 'strong_defender_hold' : 'close_defender_hold');
  // A field battle never wipes a force out by rounding; routs and destruction stay with the campaign rules.
  const survive = (strength: number, loss: number) => (field ? Math.min(loss, strength - 1) : loss);
  const attackerLoss = survive(input.attackerStrength, integerLoss(input.attackerStrength, attackerLossRate));
  const defenderLoss = survive(input.defenderStrength, integerLoss(input.defenderStrength, defenderLossRate));

  return {
    ...input,
    attackerTacticalMultiplier: modifiers.attackerMultiplier,
    defenderTacticalMultiplier: modifiers.defenderMultiplier,
    attackerPower,
    defenderPower,
    powerRatio,
    band,
    winner: field?.winner ?? (powerRatio >= ATTACK_WIN_THRESHOLD ? 'attacker' : 'defender'),
    attackerLossRate,
    defenderLossRate,
    attackerLoss,
    defenderLoss,
    attackerStrengthAfter: input.attackerStrength - attackerLoss,
    defenderStrengthAfter: input.defenderStrength - defenderLoss,
    ...(field ? { fieldOutcome: { ...field } } : {}),
  };
}

export function applyBattleRecord(
  world: RegionalWorldState,
  record: BattleRecord,
): string {
  validateRegionalWorldState(world);
  const attacker = world.forces[record.attackerForceId];
  const defender = world.forces[record.defenderForceId];
  const territory = world.territories[record.territoryId];
  if (!attacker) battleFail(`missing attacker Force ${record.attackerForceId}`);
  if (!defender) battleFail(`missing defender Force ${record.defenderForceId}`);
  if (!territory) battleFail(`missing Territory ${record.territoryId}`);
  if (attacker.factionId !== record.attackerFactionId) battleFail('stale attacker faction');
  if (defender.factionId !== record.defenderFactionId) battleFail('stale defender faction');
  if (attacker.strength !== record.attackerStrength) battleFail('stale attacker strength');
  if (defender.strength !== record.defenderStrength) battleFail('stale defender strength');
  if (territory.ownerFactionId !== record.territoryOwnerFactionId) battleFail('stale territory owner');
  if (territory.defense !== record.territoryDefense) battleFail('stale territory defense');
  if (attacker.status !== 'ready' || defender.status !== 'ready') battleFail('battle participants must be ready');
  if (attacker.factionId === defender.factionId) battleFail('battle participants must be enemies');
  if (defender.territoryId !== territory.id) battleFail('stale defender location');

  const origin = world.territories[attacker.territoryId];
  if (
    origin.ownerFactionId === attacker.factionId && origin.activeFront &&
    territory.id !== origin.id
  ) battleFail('activeFront defender cannot ATTACK another Territory before resolving the front');
  if (Object.values(world.territories).some(
    other => other.activeFront?.attackerForceId === attacker.id && other.id !== territory.id,
  )) battleFail('activeFront attacker cannot ATTACK another Territory');

  let controlPointKind: ControlPointKind;
  if (territory.ownerFactionId === attacker.factionId) {
    if (
      attacker.territoryId !== territory.id ||
      territory.activeFront?.attackerForceId !== defender.id
    ) battleFail('stale counterattack participants or location');
    controlPointKind = counterattackControlPointKind(world, territory.id);
  } else {
    if (ownerReadyForceAt(world, territory.id)?.id !== defender.id) battleFail('stale territory defender');
    const continuingFront = territory.activeFront?.attackerForceId === attacker.id;
    if (territory.activeFront && !continuingFront) battleFail('Territory already has another activeFront');
    if (!continuingFront && !origin.adjacentTerritoryIds.includes(territory.id)) {
      battleFail('stale attacker location');
    }
    controlPointKind = invasionControlPointKind(world, territory.id);
  }
  if (controlPointKind !== record.controlPointKind) battleFail('stale battle control point');

  // A record is a proposed consequence, not authority to invent casualties or results.
  // Check the entire current resolution before changing either Force or History.
  const currentRecord = resolveBattle(
    buildBattleInput(world, attacker.id, defender.id, territory.id, controlPointKind),
    {
      attackerMultiplier: record.attackerTacticalMultiplier,
      defenderMultiplier: record.defenderTacticalMultiplier,
      ...(record.fieldOutcome ? { fieldOutcome: record.fieldOutcome } : {}),
    },
  );
  for (const key of Object.keys(currentRecord) as (keyof BattleRecord)[]) {
    const expected = currentRecord[key];
    const same = typeof expected === 'object'
      ? JSON.stringify(record[key]) === JSON.stringify(expected)
      : record[key] === expected;
    if ((typeof expected === 'number' && !Number.isFinite(expected)) || !same) battleFail(`invalid battle record ${key}`);
  }

  attacker.strength = record.attackerStrengthAfter;
  defender.strength = record.defenderStrengthAfter;
  const history = appendRegionalHistory(world, 'battle_resolved', {
    territoryId: record.territoryId,
    attackerForceId: record.attackerForceId,
    defenderForceId: record.defenderForceId,
    attackerFactionId: record.attackerFactionId,
    defenderFactionId: record.defenderFactionId,
    winner: record.winner,
    band: record.band,
    powerRatio: record.powerRatio,
    ...(record.attackerTacticalMultiplier !== 1 || record.defenderTacticalMultiplier !== 1
      ? {
          attackerTacticalMultiplier: record.attackerTacticalMultiplier,
          defenderTacticalMultiplier: record.defenderTacticalMultiplier,
        }
      : {}),
    attackerLoss: record.attackerLoss,
    defenderLoss: record.defenderLoss,
    attackerStrengthAfter: record.attackerStrengthAfter,
    defenderStrengthAfter: record.defenderStrengthAfter,
  });
  return history.id;
}

export const invasionControlPointKind = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
): ControlPointKind => {
  const territory = world.territories[territoryId];
  const index = territory.activeFront?.depth ?? 0;
  return territory.controlPoints[Math.min(index, territory.controlPoints.length - 1)].kind;
};

export const counterattackControlPointKind = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
): ControlPointKind => {
  const territory = world.territories[territoryId];
  const depth = territory.activeFront?.depth ?? 1;
  return territory.controlPoints[Math.max(0, depth - 1)].kind;
};

const buildBattleInput = (
  world: RegionalWorldState,
  attackerForceId: string,
  defenderForceId: string,
  territoryId: TerritoryId,
  controlPointKind: ControlPointKind,
): BattleInput => {
  const attacker = world.forces[attackerForceId];
  const defender = world.forces[defenderForceId];
  const territory = world.territories[territoryId];
  return {
    attackerForceId,
    defenderForceId,
    attackerFactionId: attacker.factionId,
    defenderFactionId: defender.factionId,
    attackerStrength: attacker.strength,
    defenderStrength: defender.strength,
    territoryId,
    territoryDefense: territory.defense,
    territoryOwnerFactionId: territory.ownerFactionId,
    controlPointKind,
  };
};

const captureAfterBattle = (
  world: RegionalWorldState,
  attackerForceId: string,
  defenderForceId: string,
  territoryId: TerritoryId,
  battleHistoryId: string,
): 'front_created' | 'territory_captured' => {
  const attacker = world.forces[attackerForceId];
  const territory = world.territories[territoryId];
  if (territory.controlPoints.length === 1) {
    const previousOwnerFactionId = territory.ownerFactionId;
    territory.ownerFactionId = attacker.factionId;
    territory.activeFront = null;
    attacker.territoryId = territoryId;
    appendRegionalHistory(
      world,
      'territory_captured',
      {
        territoryId,
        attackerForceId,
        previousOwnerFactionId,
        newOwnerFactionId: attacker.factionId,
      },
      battleHistoryId,
    );
    routeForce(world, defenderForceId, { causedBy: battleHistoryId });
    displaceEnemyRoutedForEntry(world, territoryId, attacker.factionId, battleHistoryId);
    return 'territory_captured';
  }

  if (!territory.activeFront) {
    const entryTerritoryId = attacker.territoryId;
    territory.activeFront = {
      attackerFactionId: attacker.factionId,
      attackerForceId,
      depth: 1,
      entryTerritoryId,
    };
    attacker.territoryId = territoryId;
    appendRegionalHistory(
      world,
      'front_advanced',
      { territoryId, attackerForceId, attackerFactionId: attacker.factionId, depth: 1 },
      battleHistoryId,
    );
    displaceEnemyRoutedForEntry(world, territoryId, attacker.factionId, battleHistoryId);
    return 'front_created';
  }

  const nextDepth = territory.activeFront.depth + 1;
  if (nextDepth >= territory.controlPoints.length) {
    const previousOwnerFactionId = territory.ownerFactionId;
    territory.ownerFactionId = attacker.factionId;
    territory.activeFront = null;
    appendRegionalHistory(
      world,
      'territory_captured',
      {
        territoryId,
        attackerForceId,
        previousOwnerFactionId,
        newOwnerFactionId: attacker.factionId,
      },
      battleHistoryId,
    );
    routeForce(world, defenderForceId, { causedBy: battleHistoryId });
    displaceEnemyRoutedForEntry(world, territoryId, attacker.factionId, battleHistoryId);
    return 'territory_captured';
  }
  territory.activeFront.depth = nextDepth;
  appendRegionalHistory(
    world,
    'front_advanced',
    { territoryId, attackerForceId, attackerFactionId: attacker.factionId, depth: nextDepth },
    battleHistoryId,
  );
  return 'front_created';
};

function performAttack(
  world: RegionalWorldState,
  attackerForceId: string,
  targetTerritoryId: TerritoryId,
  battlePowerModifiers?: BattlePowerModifiers,
): AppliedBattleResult | ReturnType<typeof unopposedAttack> {
  validateRegionalWorldState(world);
  const { force: attacker, factionId } = requireProactiveForce(world, attackerForceId);
  const origin = world.territories[attacker.territoryId];
  const target = world.territories[targetTerritoryId];
  if (!target) battleFail(`unknown Territory ${targetTerritoryId}`);
  if (
    origin.ownerFactionId === factionId &&
    origin.activeFront &&
    origin.activeFront.attackerFactionId !== factionId &&
    targetTerritoryId !== origin.id
  ) {
    battleFail('activeFront defender cannot ATTACK another Territory before resolving the front');
  }
  if (Object.values(world.territories).some(
    territory => territory.activeFront?.attackerForceId === attacker.id && territory.id !== targetTerritoryId,
  )) battleFail('activeFront attacker cannot ATTACK another Territory');

  if (target.ownerFactionId === factionId) {
    const front = target.activeFront;
    if (!front) {
      throw new RegionalCommandError('friendly ATTACK requires activeFront counterattack');
    }
    if (attacker.territoryId !== targetTerritoryId) {
      battleFail('counterattack Force must already be in contested Territory');
    }
    const defender = world.forces[front.attackerForceId];
    if (!defender || defender.status !== 'ready') battleFail('activeFront attacker is not battle-ready');

    const input = buildBattleInput(
      world,
      attackerForceId,
      defender.id,
      targetTerritoryId,
      counterattackControlPointKind(world, targetTerritoryId),
    );
    const battle = resolveBattle(input, battlePowerModifiers);
    consumeProactiveCommand(world, attacker, factionId);
    const historyId = applyBattleRecord(world, battle);
    if (battle.winner === 'attacker') {
      commitSuccessfulCounterattackAdvance(world, targetTerritoryId, historyId);
      validateRegionalWorldState(world);
      return { battle, historyId, consequence: 'counterattack_advanced' };
    }
    validateRegionalWorldState(world);
    return { battle, historyId, consequence: 'counterattack_failed' };
  }

  const continuingFront = target.activeFront?.attackerForceId === attacker.id;
  if (!continuingFront && !origin.adjacentTerritoryIds.includes(targetTerritoryId)) {
    battleFail('ATTACK target must be adjacent or current activeFront');
  }
  if (target.activeFront && !continuingFront) battleFail('Territory already has another activeFront');

  const defender = ownerReadyForceAt(world, targetTerritoryId);
  if (!defender) return unopposedAttack(world, attackerForceId, targetTerritoryId);

  const input = buildBattleInput(
    world,
    attackerForceId,
    defender.id,
    targetTerritoryId,
    invasionControlPointKind(world, targetTerritoryId),
  );
  const battle = resolveBattle(input, battlePowerModifiers);
  consumeProactiveCommand(world, attacker, factionId);
  const historyId = applyBattleRecord(world, battle);

  if (battle.winner === 'attacker') {
    const consequence = captureAfterBattle(
      world,
      attackerForceId,
      defender.id,
      targetTerritoryId,
      historyId,
    );
    validateRegionalWorldState(world);
    return { battle, historyId, consequence };
  }

  validateRegionalWorldState(world);
  return {
    battle,
    historyId,
    consequence: continuingFront ? 'front_attack_failed' : 'initial_invasion_failed',
  };
}

export function attackForce(
  world: RegionalWorldState,
  attackerForceId: string,
  targetTerritoryId: TerritoryId,
  battlePowerModifiers?: BattlePowerModifiers,
): AppliedBattleResult | ReturnType<typeof unopposedAttack> {
  const attackerFactionId = world.forces[attackerForceId]?.factionId;
  const result = performAttack(world, attackerForceId, targetTerritoryId, battlePowerModifiers);
  observeTerritoryForFaction(world, attackerFactionId!, targetTerritoryId);
  if ('battle' in result) {
    observeTerritoryForFaction(world, result.battle.defenderFactionId, targetTerritoryId);
  }
  validateRegionalWorldState(world);
  return result;
}
