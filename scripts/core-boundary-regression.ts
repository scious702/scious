import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  applyBattleRecord,
  attackForce,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  deserializeRegionalWorldState,
  RegionalCommandError,
  RegionalStateValidationError,
  resolveBattle,
  serializeRegionalWorldState,
  unopposedAttack,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { BattleRecord, RegionalWorldState } from '../src/regional/index.ts';

const tests: { id: string; error?: string }[] = [];
const check = (id: string, run: () => void) => {
  try { run(); tests.push({ id }); }
  catch (error) { tests.push({ id, error: error instanceof Error ? error.stack ?? error.message : String(error) }); }
};

const initialRecord = (world: RegionalWorldState): BattleRecord => resolveBattle({
  attackerForceId: 'kingdom_vanguard',
  defenderForceId: 'empire_guard',
  attackerFactionId: 'kingdom',
  defenderFactionId: 'empire',
  attackerStrength: world.forces.kingdom_vanguard.strength,
  defenderStrength: world.forces.empire_guard.strength,
  territoryId: 'empire_home',
  territoryDefense: world.territories.empire_home.defense,
  territoryOwnerFactionId: 'empire',
  controlPointKind: 'fort',
});

const rejectsAtomically = (world: RegionalWorldState, run: () => void) => {
  const before = canonicalSerializeRegionalWorldState(world);
  assert.throws(run, RegionalCommandError);
  assert.equal(canonicalSerializeRegionalWorldState(world), before, 'rejection must preserve strengths, history, budgets, and position');
};

check('CORE_BOUNDARY_STALE_DEFENSE_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  const record = initialRecord(world);
  world.territories.empire_home.defense = 1;
  rejectsAtomically(world, () => applyBattleRecord(world, record));
});

check('CORE_BOUNDARY_STALE_CONTROL_POINT_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  const record = initialRecord(world);
  world.territories.empire_home.controlPoints[0].kind = 'castle';
  rejectsAtomically(world, () => applyBattleRecord(world, record));
});

check('CORE_BOUNDARY_MOVED_ATTACKER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  const record = initialRecord(world);
  world.forces.kingdom_guard.status = 'routed';
  world.forces.kingdom_guard.routedAtRound = 1;
  world.forces.kingdom_vanguard.territoryId = 'kingdom_home';
  rejectsAtomically(world, () => applyBattleRecord(world, record));
});

check('CORE_BOUNDARY_MOVED_DEFENDER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  const record = initialRecord(world);
  world.forces.empire_vanguard.status = 'routed';
  world.forces.empire_vanguard.routedAtRound = 1;
  world.forces.empire_guard.territoryId = 'empire_frontier';
  rejectsAtomically(world, () => applyBattleRecord(world, record));
});

check('CORE_BOUNDARY_ROUTED_DEFENDER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  const record = initialRecord(world);
  world.forces.empire_guard.status = 'routed';
  world.forces.empire_guard.routedAtRound = 1;
  rejectsAtomically(world, () => applyBattleRecord(world, record));
});

const forgedFields: Partial<BattleRecord>[] = [
  { attackerStrengthAfter: -10 }, { defenderStrengthAfter: -10 },
  { attackerStrengthAfter: 6001 }, { defenderStrengthAfter: Number.NaN },
  { attackerLoss: -1 }, { defenderLoss: 9999 },
  { winner: 'defender' }, { band: 'strong_defender_hold' },
  { powerRatio: 99 }, { attackerPower: 1 }, { defenderPower: 1 },
  { attackerLossRate: 0 }, { defenderLossRate: 0 },
  { attackerTacticalMultiplier: 2 }, { defenderTacticalMultiplier: 0 },
];
for (const [index, forged] of forgedFields.entries()) {
  check(`CORE_BOUNDARY_FORGED_RECORD_${index + 1}_IS_ATOMIC`, () => {
    const world = createFirstRegionalWorld();
    const record = { ...initialRecord(world), ...forged };
    rejectsAtomically(world, () => applyBattleRecord(world, record));
  });
}

check('CORE_BOUNDARY_UNOPPOSED_PINNED_DEFENDER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  world.forces.league_vanguard.territoryId = 'kingdom_home';
  world.territories.kingdom_home.activeFront = {
    attackerFactionId: 'league', attackerForceId: 'league_vanguard', depth: 1,
    entryTerritoryId: 'league_frontier',
  };
  delete world.forces.league_guard;
  delete world.commanders.league_guard_commander;
  rejectsAtomically(world, () => unopposedAttack(world, 'kingdom_guard', 'league_frontier'));
});

for (const status of ['ready', 'routed'] as const) {
  check(`CORE_BOUNDARY_ZERO_${status.toUpperCase()}_STRENGTH_CANNOT_VALIDATE_OR_SAVE`, () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.strength = 0;
    world.forces.kingdom_vanguard.status = status;
    world.forces.kingdom_vanguard.routedAtRound = status === 'routed' ? 1 : null;
    const before = JSON.stringify(world);
    assert.throws(() => validateRegionalWorldState(world), RegionalStateValidationError);
    assert.throws(() => serializeRegionalWorldState(world), RegionalStateValidationError);
    assert.throws(() => deserializeRegionalWorldState(before), RegionalStateValidationError);
    assert.equal(JSON.stringify(world), before);
  });
}

check('CORE_BOUNDARY_VALID_RECORD_COMMITS_CASUALTY_ONLY', () => {
  const world = createFirstRegionalWorld();
  world.activeFactionIndex = 1; // Applying a resolved consequence is not a new proactive command.
  const historyId = applyBattleRecord(world, initialRecord(world));
  assert.equal(world.forces.kingdom_vanguard.strength, 4380);
  assert.equal(world.forces.empire_guard.strength, 3572);
  assert.equal(world.forces.kingdom_vanguard.actedThisRound, false);
  assert.equal(world.factions.kingdom.commandBudget, 2);
  assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_frontier');
  assert.equal(world.territories.empire_home.activeFront, null);
  assert.equal(world.history.at(-1)?.id, historyId);
  assert.equal(world.history.at(-1)?.kind, 'battle_resolved');
});

check('CORE_BOUNDARY_MINIMUM_STRENGTH_SURVIVES_VALID_BATTLE', () => {
  const world = createFirstRegionalWorld();
  world.forces.kingdom_vanguard.strength = 1;
  world.forces.empire_guard.strength = 1;
  applyBattleRecord(world, initialRecord(world));
  assert.equal(world.forces.kingdom_vanguard.strength, 1);
  assert.equal(world.forces.empire_guard.strength, 1);
  validateRegionalWorldState(world);
});

check('CORE_BOUNDARY_VALID_TACTICAL_BATTLE_AND_COUNTERATTACK_REPLAY', () => {
  const run = () => {
    const world = createFirstRegionalWorld(42);
    const invasion = attackForce(world, 'kingdom_vanguard', 'empire_home', {
      attackerMultiplier: 1.2, defenderMultiplier: 0.9,
    });
    assert.ok('battle' in invasion);
    if (!('battle' in invasion)) throw new Error('expected battle');
    assert.equal(invasion.battle.winner, 'attacker');
    assert.equal(invasion.battle.attackerStrengthAfter, 4800);
    assert.equal(invasion.battle.defenderStrengthAfter, 3290);
    advanceFactionPhase(world);
    const counterattack = attackForce(world, 'empire_guard', 'empire_home');
    assert.ok('battle' in counterattack);
    if (!('battle' in counterattack)) throw new Error('expected counterattack');
    assert.equal(counterattack.battle.winner, 'defender');
    validateRegionalWorldState(world);
    return canonicalSerializeRegionalWorldState(world);
  };
  assert.equal(run(), run());
});

check('CORE_BOUNDARY_OVERFLOWING_INVASION_MODIFIER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  rejectsAtomically(world, () => attackForce(world, 'kingdom_vanguard', 'empire_home', {
    attackerMultiplier: Number.MAX_VALUE, defenderMultiplier: 1,
  }));
});

check('CORE_BOUNDARY_OVERFLOWING_COUNTERATTACK_MODIFIER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  attackForce(world, 'kingdom_vanguard', 'empire_home');
  advanceFactionPhase(world);
  rejectsAtomically(world, () => attackForce(world, 'empire_guard', 'empire_home', {
    attackerMultiplier: Number.MAX_VALUE, defenderMultiplier: 1,
  }));
});

check('CORE_BOUNDARY_OVERFLOWING_DEFENDER_POWER_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  rejectsAtomically(world, () => attackForce(world, 'kingdom_vanguard', 'empire_home', {
    attackerMultiplier: 1, defenderMultiplier: Number.MAX_VALUE,
  }));
});

check('CORE_BOUNDARY_OVERFLOWING_RATIO_WITH_FINITE_POWERS_IS_ATOMIC', () => {
  const world = createFirstRegionalWorld();
  rejectsAtomically(world, () => attackForce(world, 'kingdom_vanguard', 'empire_home', {
    attackerMultiplier: 1e100, defenderMultiplier: 1e-300,
  }));
});

for (const test of tests) console.log(`${test.error ? 'FAIL' : 'PASS'} ${test.id}${test.error ? `\n${test.error}` : ''}`);
const failed = tests.filter(test => test.error).length;
console.log(`\nCore boundary regression: ${tests.length - failed}/${tests.length} PASS`);
if (failed) process.exitCode = 1;
