import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  deserializeRegionalWorldState,
  estimateObservedStrength,
  getFactionReport,
  reportAgeRounds,
  reportFreshness,
  scoutTerritory,
  serializeRegionalWorldState,
  validateRegionalWorldState,
} from '../src/regional/index.ts';

const cloneKnowledge = (world: ReturnType<typeof createFirstRegionalWorld>) =>
  structuredClone(world.knowledge);

export function runSlice3Validation() {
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

  check('RC3_01_INITIAL_KNOWLEDGE_HAS_ROUND0_ENEMY_REPORTS_ONLY', () => {
    const world = createFirstRegionalWorld();
    for (const factionId of world.factionOrder) {
      const reports = world.knowledge[factionId].enemyForceReports;
      assert.equal(Object.keys(reports).length, 4);
      for (const report of Object.values(reports)) {
        assert.notEqual(world.forces[report.forceId]?.factionId, factionId);
        assert.equal(report.observedAtRound, 0);
        assert.equal(report.believedStatus, 'ready');
      }
    }
    assert.deepEqual(getFactionReport(world, 'kingdom', 'empire_vanguard'), {
      forceId: 'empire_vanguard',
      believedTerritoryId: 'empire_frontier',
      estimatedStrength: 6000,
      believedStatus: 'ready',
      observedAtRound: 0,
    });
    assert.deepEqual(getFactionReport(world, 'kingdom', 'league_vanguard'), {
      forceId: 'league_vanguard',
      believedTerritoryId: 'league_frontier',
      estimatedStrength: 5500,
      believedStatus: 'ready',
      observedAtRound: 0,
    });
  });

  check('RC3_02_STRENGTH_ESTIMATE_ROUNDS_TO_500_WITH_MINIMUM_500', () => {
    assert.equal(estimateObservedStrength(4238), 4000);
    assert.equal(estimateObservedStrength(4310), 4500);
    assert.equal(estimateObservedStrength(499), 500);
    assert.equal(estimateObservedStrength(1), 500);
    assert.equal(estimateObservedStrength(5800), 6000);
  });

  check('RC3_03_UNOBSERVED_FORCE_MOVEMENT_DOES_NOT_CHANGE_KNOWLEDGE', () => {
    const world = createFirstRegionalWorld();
    const before = cloneKnowledge(world);
    world.forces.empire_vanguard.territoryId = 'empire_home';
    world.forces.empire_guard.territoryId = 'empire_frontier';
    validateRegionalWorldState(world);
    assert.deepEqual(world.knowledge, before);
    assert.equal(
      getFactionReport(world, 'kingdom', 'empire_vanguard')?.believedTerritoryId,
      'empire_frontier',
    );
  });

  check('RC3_04_UNOBSERVED_STRENGTH_CHANGE_DOES_NOT_CHANGE_KNOWLEDGE', () => {
    const world = createFirstRegionalWorld();
    const before = cloneKnowledge(world);
    world.forces.empire_vanguard.strength = 4310;
    validateRegionalWorldState(world);
    assert.deepEqual(world.knowledge, before);
    assert.equal(getFactionReport(world, 'kingdom', 'empire_vanguard')?.estimatedStrength, 6000);
  });

  check('RC3_05_SCOUT_UPDATES_POSITION_STRENGTH_STATUS_AND_OBSERVED_ROUND', () => {
    const world = createFirstRegionalWorld();
    world.forces.empire_guard.territoryId = 'empire_frontier';
    Object.assign(world.forces.empire_vanguard, {
      territoryId: 'empire_home' as const,
      strength: 4310,
      status: 'routed' as const,
      routedAtRound: 1,
    });
    validateRegionalWorldState(world);

    const result = scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(result.kind, 'scout_resolved');
    assert.deepEqual(result.observedForceIds, ['empire_vanguard']);
    assert.deepEqual(result.clearedForceIds, ['empire_guard']);
    assert.deepEqual(getFactionReport(world, 'kingdom', 'empire_vanguard'), {
      forceId: 'empire_vanguard',
      believedTerritoryId: 'empire_home',
      estimatedStrength: 4500,
      believedStatus: 'routed',
      observedAtRound: 1,
    });
    assert.equal(getFactionReport(world, 'kingdom', 'empire_guard'), undefined);
    assert.equal(world.factions.kingdom.commandBudget, 1);
    assert.equal(world.forces.kingdom_vanguard.actedThisRound, true);
  });

  check('RC3_06_SCOUT_EMPTY_TERRITORY_CLEARS_GHOST_REPORT_FOR_THAT_LOCATION', () => {
    const world = createFirstRegionalWorld();
    delete world.forces.empire_guard;
    delete world.commanders.empire_guard_commander;
    validateRegionalWorldState(world);
    assert.equal(
      getFactionReport(world, 'kingdom', 'empire_guard')?.believedTerritoryId,
      'empire_home',
    );
    const result = scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    assert.deepEqual(result.observedForceIds, []);
    assert.deepEqual(result.clearedForceIds, ['empire_guard']);
    assert.equal(getFactionReport(world, 'kingdom', 'empire_guard'), undefined);
  });

  check('RC3_07_DESTROYED_FORCE_REPORT_PERSISTS_UNTIL_REOBSERVATION', () => {
    const world = createFirstRegionalWorld();
    delete world.forces.empire_vanguard;
    delete world.commanders.empire_vanguard_commander;
    validateRegionalWorldState(world);
    assert.ok(getFactionReport(world, 'kingdom', 'empire_vanguard'));
    assert.equal(
      getFactionReport(world, 'kingdom', 'empire_vanguard')?.believedTerritoryId,
      'empire_frontier',
    );
  });

  check('RC3_08_SCOUT_RANGE_IS_CURRENT_OR_ADJACENT_ONLY', () => {
    const world = createFirstRegionalWorld();
    assert.throws(
      () => scoutTerritory(world, 'kingdom_guard', 'empire_home'),
      /current or adjacent/,
    );

    const current = createFirstRegionalWorld();
    current.forces.kingdom_vanguard.territoryId = 'empire_home';
    current.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    current.activeFactionIndex = 1;
    validateRegionalWorldState(current);
    const result = scoutTerritory(current, 'empire_guard', 'empire_home');
    assert.equal(result.kind, 'scout_resolved');
    assert.equal(
      getFactionReport(current, 'empire', 'kingdom_vanguard')?.believedTerritoryId,
      'empire_home',
    );
  });

  check('RC3_09_SCOUT_RESPECTS_BUDGET_AND_FORCE_ACTION_LIMIT', () => {
    const world = createFirstRegionalWorld();
    scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    assert.throws(
      () => scoutTerritory(world, 'kingdom_vanguard', 'empire_home'),
      /already acted/,
    );

    const noBudget = createFirstRegionalWorld();
    noBudget.factions.kingdom.commandBudget = 0;
    assert.throws(
      () => scoutTerritory(noBudget, 'kingdom_vanguard', 'empire_home'),
      /no command budget/,
    );
  });

  check('RC3_10_ROUTED_TO_READY_RECOVERY_DOES_NOT_AUTO_UPDATE_ENEMY_REPORT', () => {
    const world = createFirstRegionalWorld();
    Object.assign(world.forces.empire_guard, {
      status: 'routed' as const,
      routedAtRound: 1,
    });
    scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    assert.equal(getFactionReport(world, 'kingdom', 'empire_guard')?.believedStatus, 'routed');

    advanceFactionPhase(world);
    assert.equal(world.forces.empire_guard.status, 'routed');
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 2);
    advanceFactionPhase(world);
    assert.equal(world.forces.empire_guard.status, 'ready');
    assert.equal(getFactionReport(world, 'kingdom', 'empire_guard')?.believedStatus, 'routed');
    assert.equal(getFactionReport(world, 'kingdom', 'empire_guard')?.observedAtRound, 1);
  });

  check('RC3_11_FRESHNESS_IS_DERIVED_FROM_OBSERVED_ROUND_NOT_STORED', () => {
    const world = createFirstRegionalWorld();
    const report = getFactionReport(world, 'kingdom', 'empire_vanguard');
    assert.ok(report);
    assert.equal(reportAgeRounds(report, 1), 1);
    assert.equal(reportFreshness(report, 1), 'RECENT');

    scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    const current = getFactionReport(world, 'kingdom', 'empire_guard');
    assert.ok(current);
    assert.equal(reportFreshness(current, 1), 'CURRENT');
    assert.equal(reportFreshness(current, 2), 'RECENT');
    assert.equal(reportFreshness(current, 3), 'RECENT');
    assert.equal(reportFreshness(current, 4), 'STALE');
    assert.equal('freshness' in current, false);
  });

  check('RC3_12_SAVE_RESTORE_PRESERVES_KNOWLEDGE_AND_REPORT_AGE_INPUTS', () => {
    const world = createFirstRegionalWorld(3003);
    world.forces.empire_guard.strength = 4310;
    scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
    const restored = deserializeRegionalWorldState(serializeRegionalWorldState(world));
    assert.deepEqual(restored.knowledge, world.knowledge);
    assert.equal(
      canonicalSerializeRegionalWorldState(restored),
      canonicalSerializeRegionalWorldState(world),
    );
    const report = getFactionReport(restored, 'kingdom', 'empire_guard');
    assert.ok(report);
    assert.equal(report.observedAtRound, 1);
    assert.equal(reportFreshness(report, restored.round), 'CURRENT');
  });

  check('RC3_13_VALIDATOR_REJECTS_INVALID_REPORT_SHAPES_BUT_ALLOWS_STALE_MISSING_FORCE', () => {
    const badEstimate = createFirstRegionalWorld();
    badEstimate.knowledge.kingdom.enemyForceReports.empire_vanguard.estimatedStrength = 5750;
    assert.throws(
      () => validateRegionalWorldState(badEstimate),
      /500-step estimate/,
    );

    const futureObserved = createFirstRegionalWorld();
    futureObserved.knowledge.kingdom.enemyForceReports.empire_vanguard.observedAtRound = 2;
    assert.throws(
      () => validateRegionalWorldState(futureObserved),
      /invalid observedAtRound/,
    );

    const staleMissing = createFirstRegionalWorld();
    delete staleMissing.forces.empire_vanguard;
    delete staleMissing.commanders.empire_vanguard_commander;
    validateRegionalWorldState(staleMissing);
  });

  check('RC3_14_SCOUT_SEQUENCE_IS_CANONICALLY_DETERMINISTIC', () => {
    const run = () => {
      const world = createFirstRegionalWorld(8118);
      world.forces.empire_guard.strength = 4310;
      scoutTerritory(world, 'kingdom_vanguard', 'empire_home');
      return canonicalSerializeRegionalWorldState(world);
    };
    assert.equal(run(), run());
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 3 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice3Validation();
