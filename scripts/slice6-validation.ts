import assert from 'node:assert/strict';
import {
  BORDER_INTEL_PRIORITY,
  FRONT_OPPORTUNITY_PRIORITY,
  borderIntelCandidates,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  eligibleStrategicEventCandidates,
  frontOpportunityCandidates,
  getFactionReport,
  resolveRoundStartStrategicEvent,
  selectStrategicEventCandidate,
  strategicEventTriggerRoll,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type {
  RegionalWorldState,
  StrategicEventCandidate,
} from '../src/regional/index.ts';

const makeRoundStartWorld = (round: number, seed = 42): RegionalWorldState => {
  const world = createFirstRegionalWorld(seed);
  world.round = round;
  world.activeFactionIndex = 0;
  for (const faction of Object.values(world.factions)) {
    faction.commandBudget = faction.maxCommandBudget;
  }
  for (const force of Object.values(world.forces)) {
    force.actedThisRound = false;
  }
  return world;
};

const refreshAllReports = (world: RegionalWorldState, observedAtRound: number) => {
  for (const knowledge of Object.values(world.knowledge)) {
    for (const report of Object.values(knowledge.enemyForceReports)) {
      report.observedAtRound = observedAtRound;
    }
  }
};

const makeSingleBorderCandidateWorld = (seed = 42): RegionalWorldState => {
  const world = makeRoundStartWorld(3, seed);
  refreshAllReports(world, 3);
  world.knowledge.kingdom.enemyForceReports.empire_guard.observedAtRound = 0;
  validateRegionalWorldState(world);
  return world;
};

const addEmpireHomeFrontOpportunity = (world: RegionalWorldState) => {
  world.forces.kingdom_vanguard.territoryId = 'empire_home';
  world.territories.empire_home.activeFront = {
    attackerFactionId: 'kingdom',
    attackerForceId: 'kingdom_vanguard',
    depth: 1,
    entryTerritoryId: 'kingdom_frontier',
  };
  world.history.push({
    id: 'battle-prev',
    round: world.round - 1,
    kind: 'battle_resolved',
    data: {
      territoryId: 'empire_home',
      attackerLoss: 100,
      defenderLoss: 100,
    },
  });
  validateRegionalWorldState(world);
};

const findSeed = (
  factory: (seed: number) => RegionalWorldState,
  candidateSelector: (world: RegionalWorldState) => StrategicEventCandidate,
  triggered: boolean,
): number => {
  for (let seed = 1; seed <= 10000; seed += 1) {
    const world = factory(seed);
    const candidate = candidateSelector(world);
    if (strategicEventTriggerRoll(world, candidate).triggered === triggered) return seed;
  }
  throw new Error(`no seed found for triggered=${String(triggered)}`);
};

export function runSlice6Validation() {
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

  check('RC6_01_ROUND1_EVENTS_ARE_DISABLED', () => {
    const world = createFirstRegionalWorld();
    const before = canonicalSerializeRegionalWorldState(world);
    const result = resolveRoundStartStrategicEvent(world);
    assert.deepEqual(result, { status: 'disabled_round1' });
    assert.equal(canonicalSerializeRegionalWorldState(world), before);
    assert.equal(world.history.length, 0);
  });

  check('RC6_02_ROUND2_RECENT_INTEL_HAS_NO_ELIGIBLE_EVENT', () => {
    const world = makeRoundStartWorld(2);
    assert.deepEqual(borderIntelCandidates(world), []);
    assert.deepEqual(frontOpportunityCandidates(world), []);
    const result = resolveRoundStartStrategicEvent(world);
    assert.equal(result.status, 'no_eligible');
    assert.equal(world.history.filter(entry => entry.kind === 'event_triggered').length, 0);
    assert.equal(world.history.at(-1)?.kind, 'event_skipped');
  });

  check('RC6_03_ROUND3_STALE_BORDER_INTEL_BECOMES_ELIGIBLE', () => {
    const world = makeRoundStartWorld(3);
    const candidates = borderIntelCandidates(world);
    assert.ok(candidates.length > 0);
    assert.ok(candidates.every(candidate => candidate.eventId === 'BORDER_INTEL'));
    assert.ok(candidates.every(candidate => candidate.priority === BORDER_INTEL_PRIORITY));
  });

  check('RC6_04_SAME_SEED_AND_STATE_GIVE_SAME_SELECTION_ROLL_AND_RESULT', () => {
    const run = () => {
      const world = makeSingleBorderCandidateWorld(8181);
      const result = resolveRoundStartStrategicEvent(world);
      return {
        result,
        state: canonicalSerializeRegionalWorldState(world),
      };
    };
    assert.deepEqual(run(), run());
  });

  check('RC6_05_SAME_PRIORITY_TIE_CAN_VARY_BY_SEED', () => {
    const base = makeRoundStartWorld(3);
    const candidates: StrategicEventCandidate[] = [
      {
        candidateId: 'BORDER_INTEL:empire:kingdom_frontier',
        eventId: 'BORDER_INTEL',
        priority: BORDER_INTEL_PRIORITY,
        factionId: 'empire',
        targetTerritoryId: 'kingdom_frontier',
      },
      {
        candidateId: 'BORDER_INTEL:kingdom:empire_home',
        eventId: 'BORDER_INTEL',
        priority: BORDER_INTEL_PRIORITY,
        factionId: 'kingdom',
        targetTerritoryId: 'empire_home',
      },
    ];
    const selected = new Set<string>();
    for (let seed = 1; seed <= 128; seed += 1) {
      base.seed = seed;
      selected.add(selectStrategicEventCandidate(base, candidates)?.candidateId ?? 'none');
    }
    assert.deepEqual([...selected].sort(), candidates.map(candidate => candidate.candidateId).sort());
  });

  check('RC6_06_FRONT_OPPORTUNITY_PRIORITY_BEATS_BORDER_INTEL', () => {
    const world = makeRoundStartWorld(3);
    addEmpireHomeFrontOpportunity(world);
    const candidates = eligibleStrategicEventCandidates(world);
    assert.ok(candidates.some(candidate => candidate.eventId === 'BORDER_INTEL'));
    assert.ok(candidates.some(candidate => candidate.eventId === 'FRONT_OPPORTUNITY'));
    assert.equal(candidates[0].eventId, 'FRONT_OPPORTUNITY');
    assert.equal(candidates[0].priority, FRONT_OPPORTUNITY_PRIORITY);
    assert.equal(selectStrategicEventCandidate(world, candidates)?.eventId, 'FRONT_OPPORTUNITY');
  });

  check('RC6_07_BORDER_INTEL_TRIGGER_UPDATES_CURRENT_TRUTH_KNOWLEDGE', () => {
    const factory = (seed: number) => {
      const world = makeSingleBorderCandidateWorld(seed);
      Object.assign(world.forces.empire_guard, {
        strength: 4310,
        status: 'routed' as const,
        routedAtRound: 3,
      });
      validateRegionalWorldState(world);
      return world;
    };
    const selector = (world: RegionalWorldState) => borderIntelCandidates(world)[0];
    const seed = findSeed(factory, selector, true);
    const world = factory(seed);
    const ownerBefore = world.territories.empire_home.ownerFactionId;
    const result = resolveRoundStartStrategicEvent(world);
    assert.equal(result.status, 'triggered');
    assert.equal(result.candidate?.eventId, 'BORDER_INTEL');
    assert.deepEqual(getFactionReport(world, 'kingdom', 'empire_guard'), {
      forceId: 'empire_guard',
      believedTerritoryId: 'empire_home',
      estimatedStrength: 4500,
      believedStatus: 'routed',
      observedAtRound: 3,
    });
    assert.equal(world.territories.empire_home.ownerFactionId, ownerBefore);
    assert.equal(world.forces.empire_guard.strength, 4310);
  });

  check('RC6_08_FRONT_OPPORTUNITY_TRIGGER_REFRESHES_CURRENT_FRONT_REPORT', () => {
    const factory = (seed: number) => {
      const world = makeRoundStartWorld(3, seed);
      addEmpireHomeFrontOpportunity(world);
      world.forces.kingdom_vanguard.strength = 4310;
      validateRegionalWorldState(world);
      return world;
    };
    const selector = (world: RegionalWorldState) =>
      eligibleStrategicEventCandidates(world).find(
        candidate => candidate.eventId === 'FRONT_OPPORTUNITY',
      )!;
    const seed = findSeed(factory, selector, true);
    const world = factory(seed);
    const result = resolveRoundStartStrategicEvent(world);
    assert.equal(result.status, 'triggered');
    assert.equal(result.candidate?.eventId, 'FRONT_OPPORTUNITY');
    assert.deepEqual(getFactionReport(world, 'empire', 'kingdom_vanguard'), {
      forceId: 'kingdom_vanguard',
      believedTerritoryId: 'empire_home',
      estimatedStrength: 4500,
      believedStatus: 'ready',
      observedAtRound: 3,
    });
  });

  check('RC6_09_MAX_ONE_STRATEGIC_EVENT_RESOLUTION_PER_ROUND', () => {
    const factory = (seed: number) => makeSingleBorderCandidateWorld(seed);
    const selector = (world: RegionalWorldState) => borderIntelCandidates(world)[0];
    const seed = findSeed(factory, selector, true);
    const world = factory(seed);
    const first = resolveRoundStartStrategicEvent(world);
    const second = resolveRoundStartStrategicEvent(world);
    assert.equal(first.status, 'triggered');
    assert.equal(second.status, 'already_resolved');
    assert.equal(world.history.filter(entry => entry.kind === 'event_triggered').length, 1);
  });

  check('RC6_10_TRIGGERED_EVENT_NEVER_CHANGES_FORCE_OR_TERRITORY_STATE', () => {
    const factory = (seed: number) => makeSingleBorderCandidateWorld(seed);
    const selector = (world: RegionalWorldState) => borderIntelCandidates(world)[0];
    const seed = findSeed(factory, selector, true);
    const world = factory(seed);
    const forcesBefore = structuredClone(world.forces);
    const territoriesBefore = structuredClone(world.territories);
    const result = resolveRoundStartStrategicEvent(world);
    assert.equal(result.status, 'triggered');
    assert.deepEqual(world.forces, forcesBefore);
    assert.deepEqual(world.territories, territoriesBefore);
  });

  check('RC6_11_MIDROUND_EVENT_RESOLUTION_IS_REJECTED', () => {
    const wrongFactionIndex = makeRoundStartWorld(3);
    wrongFactionIndex.activeFactionIndex = 1;
    assert.throws(
      () => resolveRoundStartStrategicEvent(wrongFactionIndex),
      /round start/,
    );

    const spentBudget = makeRoundStartWorld(3);
    spentBudget.factions.kingdom.commandBudget = 1;
    assert.throws(
      () => resolveRoundStartStrategicEvent(spentBudget),
      /before command budget is spent/,
    );
  });

  check('RC6_12_FAILED_TOP_PRIORITY_TRIGGER_DOES_NOT_FALL_BACK', () => {
    const factory = (seed: number) => {
      const world = makeRoundStartWorld(3, seed);
      addEmpireHomeFrontOpportunity(world);
      return world;
    };
    const selector = (world: RegionalWorldState) =>
      selectStrategicEventCandidate(world, eligibleStrategicEventCandidates(world))!;
    const seed = findSeed(factory, selector, false);
    const world = factory(seed);
    assert.equal(selector(world).eventId, 'FRONT_OPPORTUNITY');
    const result = resolveRoundStartStrategicEvent(world);
    assert.equal(result.status, 'not_triggered');
    assert.equal(result.candidate?.eventId, 'FRONT_OPPORTUNITY');
    assert.equal(world.history.filter(entry => entry.kind === 'event_triggered').length, 0);
    assert.equal(resolveRoundStartStrategicEvent(world).status, 'already_resolved');
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 6 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice6Validation();
