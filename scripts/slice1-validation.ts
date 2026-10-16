import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  canonicalSerializeRegionalWorldState,
  commitSuccessfulCounterattackAdvance,
  createFirstRegionalWorld,
  deserializeRegionalWorldState,
  redeployForce,
  routeForce,
  serializeRegionalWorldState,
  unopposedAttack,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { RegionalWorldState } from '../src/regional/index.ts';

const expectCommandFailure = (fn: () => unknown, pattern: RegExp) => {
  assert.throws(fn, pattern);
};

const makeEmpireHomeUndefended = (world: RegionalWorldState) => {
  Object.assign(world.forces.empire_guard, {
    territoryId: 'empire_frontier' as const,
    status: 'routed' as const,
    routedAtRound: world.round,
  });
  validateRegionalWorldState(world);
};

const makeLeagueFrontierUndefended = (world: RegionalWorldState) => {
  Object.assign(world.forces.league_vanguard, {
    territoryId: 'league_home' as const,
    status: 'routed' as const,
    routedAtRound: world.round,
  });
  validateRegionalWorldState(world);
};

const makeContestedEmpireHome = (world: RegionalWorldState) => {
  world.forces.kingdom_vanguard.territoryId = 'empire_home';
  world.territories.empire_home.activeFront = {
    attackerFactionId: 'kingdom',
    attackerForceId: 'kingdom_vanguard',
    depth: 1,
    entryTerritoryId: 'kingdom_frontier',
  };
  world.activeFactionIndex = 1;
  validateRegionalWorldState(world);
};

export function runSlice1Validation() {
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

  check('RC1_01_REDEPLOY_CONSUMES_BUDGET_ACTS_AND_MOVES', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.kingdom_guard, {
      status: 'routed' as const,
      routedAtRound: 1,
    });
    const result = redeployForce(world, 'kingdom_vanguard', 'kingdom_home');
    assert.equal(result.kind, 'force_redeployed');
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_home');
    assert.equal(world.forces.kingdom_vanguard.actedThisRound, true);
    assert.equal(world.factions.kingdom.commandBudget, 1);
    assert.equal(world.history.at(-1)?.kind, 'force_redeployed');
  });

  check('RC1_02_REDEPLOY_REJECTS_OCCUPIED_NON_ADJACENT_AND_ENEMY_TARGET', () => {
    const occupied = createFirstRegionalWorld();
    expectCommandFailure(
      () => redeployForce(occupied, 'kingdom_vanguard', 'kingdom_home'),
      /same-faction ready Force/,
    );

    const nonAdjacent = createFirstRegionalWorld();
    expectCommandFailure(
      () => redeployForce(nonAdjacent, 'kingdom_guard', 'empire_home'),
      /must be adjacent/,
    );

    const enemy = createFirstRegionalWorld();
    expectCommandFailure(
      () => redeployForce(enemy, 'kingdom_vanguard', 'empire_home'),
      /must be friendly/,
    );
  });

  check('RC1_03_ROUTED_FORCE_CANNOT_TAKE_PROACTIVE_COMMAND', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.kingdom_vanguard, {
      status: 'routed' as const,
      routedAtRound: 1,
    });
    expectCommandFailure(
      () => unopposedAttack(world, 'kingdom_vanguard', 'empire_home'),
      /routed/,
    );
  });

  check('RC1_04_UNOPPOSED_ORDINARY_CAPTURE_CHANGES_OWNER_AND_MOVES_FORCE', () => {
    const world = createFirstRegionalWorld();
    makeLeagueFrontierUndefended(world);
    const result = unopposedAttack(world, 'kingdom_guard', 'league_frontier');
    assert.equal(result.kind, 'territory_captured_unopposed');
    assert.equal(world.territories.league_frontier.ownerFactionId, 'kingdom');
    assert.equal(world.territories.league_frontier.activeFront, null);
    assert.equal(world.forces.kingdom_guard.territoryId, 'league_frontier');
    assert.equal(world.forces.kingdom_guard.actedThisRound, true);
    assert.equal(world.factions.kingdom.commandBudget, 1);
    validateRegionalWorldState(world);
  });

  check('RC1_05_UNOPPOSED_IMPORTANT_FIRST_ADVANCE_CREATES_FRONT_AND_ENTERS', () => {
    const world = createFirstRegionalWorld();
    makeEmpireHomeUndefended(world);
    const result = unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(result.kind, 'front_advanced_unopposed');
    assert.equal(world.territories.empire_home.ownerFactionId, 'empire');
    assert.deepEqual(world.territories.empire_home.activeFront, {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    });
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'empire_home');
    validateRegionalWorldState(world);
  });

  check('RC1_06_SECOND_ROUND_ADVANCE_COMPLETES_IMPORTANT_CAPTURE', () => {
    const world = createFirstRegionalWorld();
    makeEmpireHomeUndefended(world);
    unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 2);
    assert.equal(world.activeFactionIndex, 0);
    assert.equal(world.forces.kingdom_vanguard.actedThisRound, false);
    const result = unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(result.kind, 'territory_captured_unopposed');
    assert.equal(world.territories.empire_home.ownerFactionId, 'kingdom');
    assert.equal(world.territories.empire_home.activeFront, null);
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'empire_home');
    validateRegionalWorldState(world);
  });

  check('RC1_07_OWNER_REMAINS_UNCHANGED_UNTIL_FINAL_CONTROL_POINT', () => {
    const world = createFirstRegionalWorld();
    makeEmpireHomeUndefended(world);
    unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(world.territories.empire_home.ownerFactionId, 'empire');
    assert.equal(world.territories.empire_home.activeFront?.depth, 1);
  });

  check('RC1_08_BUDGET_ZERO_AND_ACTED_FORCE_REJECT_FURTHER_COMMAND', () => {
    const noBudget = createFirstRegionalWorld();
    noBudget.factions.kingdom.commandBudget = 0;
    expectCommandFailure(
      () => unopposedAttack(noBudget, 'kingdom_vanguard', 'empire_home'),
      /no command budget/,
    );

    const acted = createFirstRegionalWorld();
    acted.forces.kingdom_vanguard.actedThisRound = true;
    expectCommandFailure(
      () => unopposedAttack(acted, 'kingdom_vanguard', 'empire_home'),
      /already acted/,
    );
  });

  check('RC1_09_ROUND_WRAP_RESETS_BUDGET_AND_ACTED_FLAGS', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_guard.actedThisRound = true;
    world.forces.empire_guard.actedThisRound = true;
    world.factions.kingdom.commandBudget = 0;
    world.factions.empire.commandBudget = 1;
    world.activeFactionIndex = 2;
    advanceFactionPhase(world);
    assert.equal(world.round, 2);
    assert.equal(world.activeFactionIndex, 0);
    for (const faction of Object.values(world.factions)) {
      assert.equal(faction.commandBudget, 2);
    }
    for (const force of Object.values(world.forces)) {
      assert.equal(force.actedThisRound, false);
    }
  });

  check('RC1_10_SAVE_RESTORE_MID_FRONT_IS_EXACT', () => {
    const world = createFirstRegionalWorld(991);
    makeEmpireHomeUndefended(world);
    unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    const restored = deserializeRegionalWorldState(serializeRegionalWorldState(world));
    assert.deepEqual(restored, world);
    assert.equal(
      canonicalSerializeRegionalWorldState(restored),
      canonicalSerializeRegionalWorldState(world),
    );
  });

  check('RC1_11_ROUTED_RECOVERY_WAITS_FOR_LATER_ROUND_AND_EMPTY_READY_SLOT', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.kingdom_vanguard, {
      territoryId: 'kingdom_home' as const,
      status: 'routed' as const,
      routedAtRound: 1,
    });
    world.activeFactionIndex = 2;
    advanceFactionPhase(world);
    assert.equal(world.round, 2);
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');

    redeployForce(world, 'kingdom_guard', 'kingdom_frontier');
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 3);
    assert.equal(world.forces.kingdom_vanguard.status, 'ready');
    assert.equal(world.forces.kingdom_vanguard.routedAtRound, null);
    assert.equal(world.history.some(entry => entry.kind === 'force_recovered'), true);
  });

  check('RC1_12_ENEMY_ENTRY_DISPLACES_ROUTED_FORCE_DETERMINISTICALLY', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.empire_guard, {
      status: 'routed' as const,
      routedAtRound: 1,
    });
    unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(world.forces.empire_guard.territoryId, 'empire_frontier');
    assert.equal(world.forces.empire_guard.status, 'routed');
    assert.equal(world.forces.empire_guard.routedAtRound, 1);
    assert.equal(world.history.some(entry => entry.kind === 'force_displaced'), true);
    validateRegionalWorldState(world);
  });

  check('RC1_13_ROUTE_PREFERS_EMPTY_READY_SLOT_BEFORE_OCCUPIED_FRIENDLY', () => {
    const world = createFirstRegionalWorld();
    delete world.forces.kingdom_vanguard;
    delete world.commanders.kingdom_vanguard_commander;
    world.territories.kingdom_frontier.ownerFactionId = 'empire';
    const result = routeForce(world, 'empire_guard');
    assert.equal(result.kind, 'force_routed');
    assert.equal(world.forces.empire_guard.territoryId, 'kingdom_frontier');
    assert.equal(world.forces.empire_guard.status, 'routed');
    validateRegionalWorldState(world);
  });

  check('RC1_14_NO_FRIENDLY_RETREAT_DESTROYS_FORCE_AND_COMMANDER', () => {
    const world = createFirstRegionalWorld();
    delete world.forces.kingdom_vanguard;
    delete world.commanders.kingdom_vanguard_commander;
    world.territories.kingdom_frontier.ownerFactionId = 'empire';
    const result = routeForce(world, 'kingdom_guard');
    assert.equal(result.kind, 'force_destroyed_no_retreat');
    assert.equal(world.forces.kingdom_guard, undefined);
    assert.equal(world.commanders.kingdom_guard_commander, undefined);
    assert.equal(world.history.at(-1)?.kind, 'force_destroyed_no_retreat');
    validateRegionalWorldState(world);
  });

  check('RC1_15_SUCCESSFUL_COUNTERADVANCE_EXPELS_ATTACKER_AS_ROUTED', () => {
    const world = createFirstRegionalWorld();
    makeContestedEmpireHome(world);
    const result = commitSuccessfulCounterattackAdvance(world, 'empire_home');
    assert.equal(result.kind, 'front_counteradvanced');
    assert.equal(world.territories.empire_home.activeFront, null);
    assert.equal(world.forces.kingdom_vanguard.territoryId, 'kingdom_frontier');
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');
    assert.equal(world.forces.kingdom_vanguard.routedAtRound, 1);
    validateRegionalWorldState(world);
  });

  check('RC1_16_ACTIVE_FRONT_ATTACKER_CANNOT_REDEPLOY', () => {
    const world = createFirstRegionalWorld();
    makeContestedEmpireHome(world);
    world.activeFactionIndex = 0;
    expectCommandFailure(
      () => redeployForce(world, 'kingdom_vanguard', 'kingdom_frontier'),
      /activeFront attacker cannot REDEPLOY|must be adjacent|must be friendly/,
    );
  });

  check('RC1_17_OWNER_READY_FORCE_BLOCKS_UNOPPOSED_ATTACK', () => {
    const world = createFirstRegionalWorld();
    expectCommandFailure(
      () => unopposedAttack(world, 'kingdom_vanguard', 'empire_home'),
      /requires no owner ready Force/,
    );
  });

  check('RC1_18_SAME_SEQUENCE_IS_CANONICALLY_DETERMINISTIC', () => {
    const run = () => {
      const world = createFirstRegionalWorld(5150);
      makeEmpireHomeUndefended(world);
      unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
      advanceFactionPhase(world);
      advanceFactionPhase(world);
      advanceFactionPhase(world);
      unopposedAttack(world, 'kingdom_vanguard', 'empire_home');
      return canonicalSerializeRegionalWorldState(world);
    };
    assert.equal(run(), run());
  });

  check('RC1_19_ACTIVE_FRONT_DEFENDER_CANNOT_REDEPLOY_AWAY', () => {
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
    expectCommandFailure(
      () => redeployForce(world, 'kingdom_guard', 'kingdom_frontier'),
      /activeFront defender cannot REDEPLOY/,
    );
    assert.equal(canonicalSerializeRegionalWorldState(world), before);
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 1 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice1Validation();
