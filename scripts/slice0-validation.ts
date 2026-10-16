import assert from 'node:assert/strict';
import {
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  deserializeRegionalWorldState,
  serializeRegionalWorldState,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { RegionalWorldState, TerritoryId } from '../src/regional/index.ts';

const EXPECTED_RING = {
  kingdom_home: ['kingdom_frontier', 'league_frontier'],
  kingdom_frontier: ['kingdom_home', 'empire_home'],
  empire_home: ['kingdom_frontier', 'empire_frontier'],
  empire_frontier: ['empire_home', 'league_home'],
  league_home: ['empire_frontier', 'league_frontier'],
  league_frontier: ['league_home', 'kingdom_home'],
} as const satisfies Partial<Record<TerritoryId, readonly TerritoryId[]>>;

const expectValidationFailure = (world: RegionalWorldState, pattern: RegExp) => {
  assert.throws(() => validateRegionalWorldState(world), pattern);
};

export function runSlice0Validation() {
  const tests: { id: string; passed: boolean; message: string }[] = [];
  const check = (id: string, fn: () => void) => {
    try {
      fn();
      tests.push({ id, passed: true, message: 'PASS' });
    } catch (error) {
      tests.push({ id, passed: false, message: error instanceof Error ? error.stack ?? error.message : String(error) });
    }
  };

  check('RC0_01_FACTORY_HAS_3_FACTIONS_6_TERRITORIES_6_FORCES_6_COMMANDERS', () => {
    const world = createFirstRegionalWorld(42);
    assert.equal(Object.keys(world.factions).length, 3);
    assert.equal(Object.keys(world.territories).length, 6);
    assert.equal(Object.keys(world.forces).length, 6);
    assert.equal(Object.keys(world.commanders).length, 6);
    assert.deepEqual(world.factionOrder, ['kingdom', 'empire', 'league']);
    assert.equal(world.activeFactionIndex, 0);
    assert.equal(world.round, 1);
    for (const faction of Object.values(world.factions)) {
      assert.equal(faction.commandBudget, 2);
      assert.equal(faction.maxCommandBudget, 2);
    }
    validateRegionalWorldState(world);
  });

  check('RC0_02_RING_TOPOLOGY_MATCHES_FIXTURE_AND_IS_SYMMETRIC', () => {
    const world = createFirstRegionalWorld();
    for (const territoryId of Object.keys(EXPECTED_RING) as (keyof typeof EXPECTED_RING)[]) {
      const expectedNeighbors = EXPECTED_RING[territoryId];
      assert.deepEqual(world.territories[territoryId].adjacentTerritoryIds, expectedNeighbors);
      for (const neighborId of expectedNeighbors) {
        const neighbor = world.territories[neighborId];
        assert.ok(neighbor.adjacentTerritoryIds.includes(territoryId));
      }
    }
  });

  check('RC0_03_INITIAL_FORCES_HAVE_EXPECTED_POSITION_STRENGTH_AND_READY_STATUS', () => {
    const world = createFirstRegionalWorld();
    assert.deepEqual(
      Object.fromEntries(Object.entries(world.forces).map(([id, force]) => [id, [force.territoryId, force.strength, force.status]])),
      {
        kingdom_vanguard: ['kingdom_frontier', 6000, 'ready'],
        kingdom_guard: ['kingdom_home', 4500, 'ready'],
        empire_vanguard: ['empire_frontier', 5800, 'ready'],
        empire_guard: ['empire_home', 4700, 'ready'],
        league_vanguard: ['league_frontier', 5400, 'ready'],
        league_guard: ['league_home', 4800, 'ready'],
      },
    );
    for (const force of Object.values(world.forces)) {
      assert.equal(force.routedAtRound, null);
      assert.equal(force.actedThisRound, false);
    }
  });

  check('RC0_04_DUPLICATE_SAME_FACTION_READY_FORCE_IS_REJECTED', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.territoryId = 'kingdom_home';
    expectValidationFailure(world, /duplicate same-faction ready Force/);
  });

  check('RC0_05_ROUTED_FORCE_MAY_COEXIST_WITH_FRIENDLY_READY_FORCE', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.kingdom_vanguard, {
      territoryId: 'kingdom_home',
      status: 'routed' as const,
      routedAtRound: 1,
    });
    validateRegionalWorldState(world);
    assert.equal(world.forces.kingdom_guard.territoryId, 'kingdom_home');
    assert.equal(world.forces.kingdom_guard.status, 'ready');
    assert.equal(world.forces.kingdom_vanguard.status, 'routed');
  });

  check('RC0_06_ROUTED_FORCE_REQUIRES_ROUTED_AT_ROUND_AND_FRIENDLY_TERRITORY', () => {
    const missingRound = createFirstRegionalWorld();
    missingRound.forces.kingdom_vanguard.status = 'routed';
    expectValidationFailure(missingRound, /requires routedAtRound/);

    const enemyTerritory = createFirstRegionalWorld();
    Object.assign(enemyTerritory.forces.kingdom_vanguard, {
      status: 'routed' as const,
      routedAtRound: 1,
      territoryId: 'empire_home' as const,
    });
    expectValidationFailure(enemyTerritory, /routed force must be in friendly territory/);
  });

  check('RC0_07_VALID_ACTIVE_FRONT_IDENTIFIES_READY_ATTACKER_FORCE', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.territoryId = 'empire_home';
    world.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    validateRegionalWorldState(world);
  });

  check('RC0_08_ACTIVE_FRONT_FORCE_MISMATCH_AND_ROUTED_ATTACKER_ARE_REJECTED', () => {
    const mismatch = createFirstRegionalWorld();
    mismatch.forces.kingdom_vanguard.territoryId = 'empire_home';
    mismatch.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'empire_guard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    expectValidationFailure(mismatch, /faction\/force mismatch/);

    const routed = createFirstRegionalWorld();
    Object.assign(routed.forces.kingdom_vanguard, {
      territoryId: 'empire_home' as const,
      status: 'routed' as const,
      routedAtRound: 1,
    });
    routed.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    expectValidationFailure(routed, /activeFront attacker must be ready|routed force must be in friendly territory/);
  });

  check('RC0_09_ACTIVE_FRONT_DEPTH_REJECTS_COMPLETED_OR_ORDINARY_FRONT', () => {
    const completed = createFirstRegionalWorld();
    completed.forces.kingdom_vanguard.territoryId = 'empire_home';
    completed.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 2,
      entryTerritoryId: 'kingdom_frontier',
    };
    expectValidationFailure(completed, /depth must be within/);

    const ordinary = createFirstRegionalWorld();
    ordinary.forces.kingdom_guard.territoryId = 'league_frontier';
    ordinary.territories.league_frontier.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_guard',
      depth: 1,
      entryTerritoryId: 'kingdom_home',
    };
    expectValidationFailure(ordinary, /depth must be within/);
  });

  check('RC0_10_READY_FORCE_IN_ENEMY_TERRITORY_REQUIRES_MATCHING_ACTIVE_FRONT', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.territoryId = 'empire_home';
    expectValidationFailure(world, /must be activeFront attacker/);
  });

  check('RC0_11_ASYMMETRIC_OR_MISSING_ADJACENCY_IS_REJECTED', () => {
    const asymmetric = createFirstRegionalWorld();
    asymmetric.territories.kingdom_home.adjacentTerritoryIds = ['kingdom_frontier'];
    expectValidationFailure(asymmetric, /adjacency is not symmetric/);

    const duplicate = createFirstRegionalWorld();
    duplicate.territories.kingdom_home.adjacentTerritoryIds.push('kingdom_frontier');
    expectValidationFailure(duplicate, /duplicate adjacency/);
  });

  check('RC0_12_COMMANDER_FORCE_RELATIONSHIP_IS_ONE_TO_ONE_AND_SAME_FACTION', () => {
    const duplicateCommander = createFirstRegionalWorld();
    duplicateCommander.forces.kingdom_guard.commanderId = 'kingdom_vanguard_commander';
    expectValidationFailure(duplicateCommander, /assigned to multiple forces/);

    const wrongFaction = createFirstRegionalWorld();
    wrongFaction.forces.kingdom_guard.commanderId = 'empire_guard_commander';
    expectValidationFailure(wrongFaction, /commander faction mismatch/);
  });

  check('RC0_13_SAVE_RESTORE_IS_DEEP_EQUAL_BUT_NOT_SHARED_REFERENCE', () => {
    const world = createFirstRegionalWorld(777);
    const serialized = serializeRegionalWorldState(world);
    const restored = deserializeRegionalWorldState(serialized);
    assert.deepEqual(restored, world);
    assert.notEqual(restored, world);
    assert.notEqual(restored.territories, world.territories);
    restored.forces.kingdom_guard.strength -= 1;
    assert.equal(world.forces.kingdom_guard.strength, 4500);
  });

  check('RC0_14_CANONICAL_SERIALIZATION_IS_STABLE_FOR_EQUIVALENT_OBJECT_KEY_ORDER', () => {
    const a = createFirstRegionalWorld(99);
    const b = createFirstRegionalWorld(99);
    b.forces = Object.fromEntries(Object.entries(b.forces).reverse()) as RegionalWorldState['forces'];
    b.commanders = Object.fromEntries(Object.entries(b.commanders).reverse()) as RegionalWorldState['commanders'];
    assert.equal(canonicalSerializeRegionalWorldState(a), canonicalSerializeRegionalWorldState(b));
  });

  check('RC0_15_ACTIVE_FACTION_INDEX_AND_FACTION_ORDER_ARE_VALIDATED', () => {
    const badIndex = createFirstRegionalWorld();
    badIndex.activeFactionIndex = 3;
    expectValidationFailure(badIndex, /activeFactionIndex out of range/);

    const duplicateOrder = createFirstRegionalWorld();
    duplicateOrder.factionOrder = ['kingdom', 'kingdom', 'league'];
    expectValidationFailure(duplicateOrder, /duplicates/);
  });

  check('RC0_16_ACTIVE_FRONT_ENTRY_MUST_BE_ADJACENT_AND_DEPTH_INTEGER', () => {
    const nonAdjacentEntry = createFirstRegionalWorld();
    nonAdjacentEntry.forces.kingdom_vanguard.territoryId = 'empire_home';
    nonAdjacentEntry.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_home',
    };
    expectValidationFailure(nonAdjacentEntry, /entry territory must be adjacent/);

    const fractionalDepth = createFirstRegionalWorld();
    fractionalDepth.forces.kingdom_vanguard.territoryId = 'empire_home';
    fractionalDepth.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1.5,
      entryTerritoryId: 'kingdom_frontier',
    };
    expectValidationFailure(fractionalDepth, /depth must be within/);
  });

  check('RC0_17_RUNTIME_ENUMS_AND_ROUTED_TIME_ARE_VALIDATED', () => {
    const invalidStatus = createFirstRegionalWorld();
    invalidStatus.forces.kingdom_guard.status = 'broken' as never;
    expectValidationFailure(invalidStatus, /invalid status/);

    const futureRouted = createFirstRegionalWorld();
    Object.assign(futureRouted.forces.kingdom_vanguard, {
      status: 'routed' as const,
      routedAtRound: 2,
    });
    expectValidationFailure(futureRouted, /cannot be in the future/);

    const invalidDoctrine = createFirstRegionalWorld();
    invalidDoctrine.commanders.kingdom_guard_commander.doctrine = 'reckless' as never;
    expectValidationFailure(invalidDoctrine, /invalid doctrine/);
  });

  check('RC0_18_HISTORY_ENTRY_SHAPE_AND_TIME_ARE_VALIDATED_AT_SAVE_BOUNDARY', () => {
    const nonObject = createFirstRegionalWorld();
    nonObject.history.push(null as never);
    expectValidationFailure(nonObject, /history entry 0 must be an object/);

    const futureRound = createFirstRegionalWorld();
    futureRound.history.push({ id: 'bad-future', round: 2, kind: 'test' });
    expectValidationFailure(futureRound, /bad-future has invalid round/);
    assert.throws(
      () => deserializeRegionalWorldState(JSON.stringify(futureRound)),
      /bad-future has invalid round/,
    );

    const duplicateId = createFirstRegionalWorld();
    duplicateId.history.push(
      { id: 'duplicate-history', round: 1, kind: 'test-a' },
      { id: 'duplicate-history', round: 1, kind: 'test-b' },
    );
    expectValidationFailure(duplicateId, /duplicate id duplicate-history/);

    const invalidData = createFirstRegionalWorld();
    invalidData.history.push({
      id: 'bad-data',
      round: 1,
      kind: 'test',
      data: [] as never,
    });
    expectValidationFailure(invalidData, /bad-data has invalid data/);
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 0 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice0Validation();
