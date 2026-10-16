import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  applyBattleRecord,
  attackForce,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  resolveBattle,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type {
  BattleInput,
  FactionId,
  RegionalWorldState,
} from '../src/regional/index.ts';

const battleInput = (
  attackerStrength: number,
  defenderStrength: number,
  options: {
    territoryDefense?: number;
    ownerSide?: 'attacker' | 'defender';
    controlPointKind?: 'fort' | 'castle';
  } = {},
): BattleInput => {
  const attackerFactionId: FactionId = 'kingdom';
  const defenderFactionId: FactionId = 'empire';
  return {
    attackerForceId: 'attacker',
    defenderForceId: 'defender',
    attackerFactionId,
    defenderFactionId,
    attackerStrength,
    defenderStrength,
    territoryId: 'empire_home',
    territoryDefense: options.territoryDefense ?? 0,
    territoryOwnerFactionId:
      options.ownerSide === 'attacker' ? attackerFactionId : defenderFactionId,
    controlPointKind: options.controlPointKind ?? 'fort',
  };
};

const assertBattle = (
  input: BattleInput,
  expected: {
    winner: 'attacker' | 'defender';
    band: string;
    attackerAfter: number;
    defenderAfter: number;
  },
) => {
  const record = resolveBattle(input);
  assert.equal(record.winner, expected.winner);
  assert.equal(record.band, expected.band);
  assert.equal(record.attackerStrengthAfter, expected.attackerAfter);
  assert.equal(record.defenderStrengthAfter, expected.defenderAfter);
  return record;
};

const makeBattleApplyWorld = (): RegionalWorldState => {
  const world = createFirstRegionalWorld();
  world.forces.kingdom_vanguard.id = 'attacker';
  world.forces.empire_guard.id = 'defender';
  world.forces = {
    ...world.forces,
    attacker: world.forces.kingdom_vanguard,
    defender: world.forces.empire_guard,
  };
  delete world.forces.kingdom_vanguard;
  delete world.forces.empire_guard;
  world.forces.attacker.factionId = 'kingdom';
  world.forces.attacker.territoryId = 'kingdom_frontier';
  world.forces.attacker.strength = 6000;
  world.forces.defender.factionId = 'empire';
  world.forces.defender.territoryId = 'empire_home';
  world.forces.defender.strength = 4700;
  validateRegionalWorldState(world);
  return world;
};

export function runSlice2Validation() {
  const tests: { id: string; passed: boolean; message: string }[] = [];
  const check = (id: string, fn: () => void) => {
    try {
      fn();
      tests.push({ id, passed: true, message: 'PASS' });
    } catch (error) {
      tests.push({
        id,
        passed: false,
        message: error instanceof Error ? error.stack ?? error.message : String(error),
      });
    }
  };

  check('RC2_01_RESOLVE_BATTLE_IS_DETERMINISTIC_AND_INPUT_PURE', () => {
    const input = battleInput(6000, 4700, { territoryDefense: 0.1 });
    const snapshot = JSON.stringify(input);
    const a = resolveBattle(input);
    const b = resolveBattle(input);
    assert.deepEqual(a, b);
    assert.equal(JSON.stringify(input), snapshot);
  });

  check('RC2_02_OPEN_FIELD_CALIBRATION_MATRIX', () => {
    assertBattle(battleInput(5000, 5000), {
      winner: 'defender', band: 'close_defender_hold', attackerAfter: 3500, defenderAfter: 3900,
    });
    assertBattle(battleInput(5500, 5000), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4015, defenderAfter: 3800,
    });
    assertBattle(battleInput(6000, 5000), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4380, defenderAfter: 3800,
    });
    assertBattle(battleInput(7000, 5000), {
      winner: 'attacker', band: 'clear_attack_win', attackerAfter: 5600, defenderAfter: 3500,
    });
    assertBattle(battleInput(4500, 5000), {
      winner: 'defender', band: 'close_defender_hold', attackerAfter: 3150, defenderAfter: 3900,
    });
    assertBattle(battleInput(4000, 5000), {
      winner: 'defender', band: 'strong_defender_hold', attackerAfter: 2600, defenderAfter: 4100,
    });
  });

  check('RC2_03_HOME_DEFENSE_CHANGES_BREAKTHROUGH_THRESHOLD', () => {
    assertBattle(battleInput(5500, 5000, { territoryDefense: 0.1 }), {
      winner: 'defender', band: 'close_defender_hold', attackerAfter: 3850, defenderAfter: 3900,
    });
    assertBattle(battleInput(6000, 5000, { territoryDefense: 0.1 }), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4380, defenderAfter: 3800,
    });
  });

  check('RC2_04_FIRST_FIXTURE_OPENING_MATRIX', () => {
    assertBattle(battleInput(6000, 4700, { territoryDefense: 0.1 }), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4380, defenderAfter: 3572,
    });
    assertBattle(battleInput(5800, 4800, { territoryDefense: 0.1 }), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4234, defenderAfter: 3648,
    });
    assertBattle(battleInput(5400, 4500, { territoryDefense: 0.1 }), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 3942, defenderAfter: 3420,
    });
    assertBattle(battleInput(4500, 5400), {
      winner: 'defender', band: 'close_defender_hold', attackerAfter: 3150, defenderAfter: 4212,
    });
  });

  check('RC2_05_CASTLE_CALIBRATION_MATRIX', () => {
    assertBattle(battleInput(5500, 4500, { territoryDefense: 0.1, controlPointKind: 'castle' }), {
      winner: 'defender', band: 'close_defender_hold', attackerAfter: 3850, defenderAfter: 3510,
    });
    assertBattle(battleInput(6000, 4500, { territoryDefense: 0.1, controlPointKind: 'castle' }), {
      winner: 'attacker', band: 'costly_attack_win', attackerAfter: 4380, defenderAfter: 3420,
    });
    assertBattle(battleInput(8000, 4500, { territoryDefense: 0.1, controlPointKind: 'castle' }), {
      winner: 'attacker', band: 'clear_attack_win', attackerAfter: 6400, defenderAfter: 3150,
    });
  });

  check('RC2_06_OWNER_BONUS_FOLLOWS_OWNERSHIP_NOT_BATTLE_ROLE', () => {
    const defenderOwner = resolveBattle(
      battleInput(5000, 5000, { territoryDefense: 0.1, ownerSide: 'defender' }),
    );
    assert.equal(defenderOwner.winner, 'defender');
    assert.ok(Math.abs(defenderOwner.powerRatio - 1 / 1.1) < 1e-12);

    const attackerOwner = resolveBattle(
      battleInput(5000, 5000, { territoryDefense: 0.1, ownerSide: 'attacker' }),
    );
    assert.equal(attackerOwner.winner, 'attacker');
    assert.ok(Math.abs(attackerOwner.powerRatio - 1.1) < 1e-12);
  });

  check('RC2_07_APPLY_BATTLE_RECORD_COMMITS_ONLY_CASUALTY_AND_HISTORY', () => {
    const world = makeBattleApplyWorld();
    const record = resolveBattle({
      ...battleInput(6000, 4700, { territoryDefense: 0.1 }),
      attackerForceId: 'attacker',
      defenderForceId: 'defender',
    });
    const beforeOwner = world.territories.empire_home.ownerFactionId;
    const historyId = applyBattleRecord(world, record);
    assert.equal(world.forces.attacker.strength, 4380);
    assert.equal(world.forces.defender.strength, 3572);
    assert.equal(world.territories.empire_home.ownerFactionId, beforeOwner);
    assert.equal(world.territories.empire_home.activeFront, null);
    assert.equal(world.history.at(-1)?.id, historyId);
    assert.equal(world.history.at(-1)?.kind, 'battle_resolved');
  });

  check('RC2_08_APPLY_REJECTS_STALE_STRENGTH_RECORD', () => {
    const world = makeBattleApplyWorld();
    const record = resolveBattle({
      ...battleInput(6000, 4700, { territoryDefense: 0.1 }),
      attackerForceId: 'attacker',
      defenderForceId: 'defender',
    });
    world.forces.attacker.strength = 5999;
    assert.throws(() => applyBattleRecord(world, record), /stale attacker strength/);
  });

  check('RC2_09_INITIAL_INVASION_WIN_CREATES_FRONT_AND_MOVES_ATTACKER', () => {
    const world = createFirstRegionalWorld();
    const result = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in result);
    if (!('battle' in result)) return;
    assert.equal(result.battle.attackerStrengthAfter, 4380);
    assert.equal(result.battle.defenderStrengthAfter, 3572);
    assert.equal(result.consequence, 'front_created');
    assert.equal(world.territories.empire_home.ownerFactionId, 'empire');
    assert.equal(world.territories.empire_home.activeFront?.depth, 1);
    assert.equal(world.territories.empire_home.activeFront?.attackerForceId, 'kingdom_vanguard');
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'empire_home');
    assert.equal(world.factions.kingdom.commandBudget, 1);
    assert.equal(world.forces.kingdom_vanguard.actedThisRound, true);
  });

  check('RC2_10_FAILED_INITIAL_INVASION_STAYS_AT_ORIGIN_WITH_PERSISTENT_LOSS', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.strength = 4000;
    const result = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in result);
    if (!('battle' in result)) return;
    assert.equal(result.battle.winner, 'defender');
    assert.equal(result.consequence, 'initial_invasion_failed');
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_frontier');
    assert.equal(world.territories.empire_home.activeFront, null);
    assert.ok(world.forces.kingdom_vanguard.strength < 4000);
    assert.ok(world.forces.empire_guard.strength < 4700);
  });

  check('RC2_11_FAILED_BATTLE_INSIDE_FRONT_KEEPS_DEPTH_AND_POSITION', () => {
    const world = createFirstRegionalWorld();
    attackForce(world, 'kingdom_vanguard', 'empire_home');
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    world.forces.kingdom_vanguard.strength = 2000;
    const depthBefore = world.territories.empire_home.activeFront?.depth;
    const result = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in result);
    if (!('battle' in result)) return;
    assert.equal(result.battle.winner, 'defender');
    assert.equal(result.consequence, 'front_attack_failed');
    assert.equal(world.territories.empire_home.activeFront?.depth, depthBefore);
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'empire_home');
  });

  check('RC2_12_OWNER_COUNTERATTACK_USES_OWNER_BONUS_AND_CAN_EXPEL', () => {
    const world = createFirstRegionalWorld();
    attackForce(world, 'kingdom_vanguard', 'empire_home');
    advanceFactionPhase(world);
    world.forces.empire_guard.strength = 5000;
    world.forces.kingdom_vanguard.strength = 5000;
    const result = attackForce(world, 'empire_guard', 'empire_home');
    assert.ok('battle' in result);
    if (!('battle' in result)) return;
    assert.equal(result.battle.winner, 'attacker');
    assert.ok(Math.abs(result.battle.powerRatio - 1.1) < 1e-12);
    assert.equal(result.consequence, 'counterattack_advanced');
    assert.equal(world.territories.empire_home.activeFront, null);
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_frontier');
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');
  });

  check('RC2_13_THREE_ROUND_FRONT_REVERSAL_MATCHES_ACCEPTANCE_SEQUENCE', () => {
    const world = createFirstRegionalWorld();

    const r1k = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in r1k);
    if (!('battle' in r1k)) return;
    assert.equal(world.forces.kingdom_vanguard.strength, 4380);
    assert.equal(world.forces.empire_guard.strength, 3572);

    advanceFactionPhase(world);
    const r1e = attackForce(world, 'empire_guard', 'empire_home');
    assert.ok('battle' in r1e);
    if (!('battle' in r1e)) return;
    assert.equal(r1e.battle.winner, 'defender');
    assert.equal(world.forces.empire_guard.strength, 2500);
    assert.equal(world.forces.kingdom_vanguard.strength, 3416);

    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 2);
    const r2k = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in r2k);
    if (!('battle' in r2k)) return;
    assert.equal(r2k.battle.winner, 'attacker');
    assert.equal(world.forces.kingdom_vanguard.strength, 2494);
    assert.equal(world.forces.empire_guard.strength, 1900);
    assert.equal(world.forces.empire_guard.status, 'routed');
    assert.equal(world.territories.empire_home.ownerFactionId, 'kingdom');

    advanceFactionPhase(world);
    const r2e = attackForce(world, 'empire_vanguard', 'empire_home');
    assert.ok('battle' in r2e);
    if (!('battle' in r2e)) return;
    assert.equal(world.forces.empire_vanguard.strength, 4640);
    assert.equal(world.forces.kingdom_vanguard.strength, 1746);
    assert.equal(world.territories.empire_home.ownerFactionId, 'kingdom');
    assert.equal(world.territories.empire_home.activeFront?.attackerFactionId, 'empire');

    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 3);
    const r3k = attackForce(world, 'kingdom_vanguard', 'empire_home');
    assert.ok('battle' in r3k);
    if (!('battle' in r3k)) return;
    assert.equal(r3k.battle.winner, 'defender');
    assert.equal(world.forces.kingdom_vanguard.strength, 1135);
    assert.equal(world.forces.empire_vanguard.strength, 3805);

    advanceFactionPhase(world);
    const r3e = attackForce(world, 'empire_vanguard', 'empire_home');
    assert.ok('battle' in r3e);
    if (!('battle' in r3e)) return;
    assert.equal(r3e.battle.winner, 'attacker');
    assert.equal(world.forces.empire_vanguard.strength, 3044);
    assert.equal(world.forces.kingdom_vanguard.strength, 794);
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_frontier');
    assert.equal(world.territories.empire_home.ownerFactionId, 'empire');
    assert.equal(world.territories.empire_home.activeFront, null);
    validateRegionalWorldState(world);
  });

  check('RC2_14_SAME_BATTLE_SEQUENCE_IS_CANONICALLY_DETERMINISTIC', () => {
    const run = () => {
      const world = createFirstRegionalWorld(8801);
      attackForce(world, 'kingdom_vanguard', 'empire_home');
      advanceFactionPhase(world);
      attackForce(world, 'empire_guard', 'empire_home');
      return canonicalSerializeRegionalWorldState(world);
    };
    assert.equal(run(), run());
  });

  check('RC2_15_INVALID_BATTLE_INPUTS_ARE_REJECTED', () => {
    assert.throws(() => resolveBattle(battleInput(0, 5000)), /positive integer/);
    assert.throws(() => resolveBattle(battleInput(5000, 0)), /positive integer/);
    assert.throws(
      () => resolveBattle({ ...battleInput(5000, 5000), territoryOwnerFactionId: 'league' }),
      /owner must be one of the battle factions/,
    );
  });

  check('RC2_16_ACTIVE_FRONT_DEFENDER_CANNOT_ATTACK_ANOTHER_TERRITORY', () => {
    const world = createFirstRegionalWorld();
    world.forces.league_vanguard.territoryId = 'kingdom_home';
    world.territories.kingdom_home.activeFront = {
      attackerFactionId: 'league',
      attackerForceId: 'league_vanguard',
      depth: 1,
      entryTerritoryId: 'league_frontier',
    };
    validateRegionalWorldState(world);
    const before = canonicalSerializeRegionalWorldState(world);
    assert.throws(
      () => attackForce(world, 'kingdom_guard', 'league_frontier'),
      /activeFront defender cannot ATTACK another Territory/,
    );
    assert.equal(canonicalSerializeRegionalWorldState(world), before);
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 2 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice2Validation();
