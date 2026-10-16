import assert from 'node:assert/strict';
import {
  buildFactionAiView,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  deterministicHash32,
  generateCommandCandidates,
  proposeSeededCommandForForce,
  proposeSeededCommandFromView,
  runSeededFactionCommands,
  seededIndex,
  validateRegionalWorldState,
} from '../src/regional/index.ts';

const makeTwoHighAttackView = () => {
  const world = createFirstRegionalWorld();
  const view = buildFactionAiView(world, 'empire');
  const force = view.ownForces.empire_vanguard;
  force.territoryId = 'kingdom_home';
  view.territories.kingdom_home.ownerFactionId = 'empire';
  view.territories.kingdom_frontier.ownerFactionId = 'kingdom';
  view.territories.league_frontier.ownerFactionId = 'league';
  view.objectiveTerritoryIds = ['kingdom_frontier', 'league_frontier'];
  view.enemyForceReports = {
    kingdom_probe: {
      forceId: 'kingdom_probe',
      believedTerritoryId: 'kingdom_frontier',
      estimatedStrength: 5000,
      believedStatus: 'ready',
      observedAtRound: 1,
    },
    league_probe: {
      forceId: 'league_probe',
      believedTerritoryId: 'league_frontier',
      estimatedStrength: 5000,
      believedStatus: 'ready',
      observedAtRound: 1,
    },
  };
  return view;
};

export function runSlice5Validation() {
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

  check('RC5_01_HASH_AND_INDEX_ARE_DETERMINISTIC', () => {
    assert.equal(deterministicHash32('42|1|empire|empire_vanguard|0'), deterministicHash32('42|1|empire|empire_vanguard|0'));
    assert.equal(seededIndex('abc', 3), seededIndex('abc', 3));
    assert.throws(() => seededIndex('abc', 0), /positive integer/);
  });

  check('RC5_02_ONE_HIGH_CANDIDATE_IGNORES_SEED_VARIATION', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const results = new Set<string>();
    for (const seed of [1, 2, 3, 999, 123456]) {
      world.seed = seed;
      const proposal = proposeSeededCommandForForce(world, 'empire_vanguard');
      results.add(`${proposal.kind}:${proposal.targetTerritoryId}`);
    }
    assert.deepEqual([...results], ['ATTACK:league_home']);
  });

  check('RC5_03_SAME_SEED_AND_STATE_PRODUCE_SAME_TIE_CHOICE', () => {
    const view = makeTwoHighAttackView();
    const a = proposeSeededCommandFromView(view, 'empire_vanguard', 77, 0);
    const b = proposeSeededCommandFromView(view, 'empire_vanguard', 77, 0);
    assert.deepEqual(a, b);
    assert.equal(a.priorityBand, 'high');
  });

  check('RC5_04_DIFFERENT_SEEDS_CAN_VARY_WITHIN_HIGH_TIE', () => {
    const view = makeTwoHighAttackView();
    const targets = new Set<string>();
    for (let seed = 1; seed <= 128; seed += 1) {
      const proposal = proposeSeededCommandFromView(view, 'empire_vanguard', seed, 0);
      targets.add(String(proposal.targetTerritoryId));
    }
    assert.deepEqual([...targets].sort(), ['kingdom_frontier', 'league_frontier']);
  });

  check('RC5_05_RANDOM_CHOICE_NEVER_FALLS_TO_LOW_WHEN_HIGH_EXISTS', () => {
    const view = makeTwoHighAttackView();
    const candidates = generateCommandCandidates(view, 'empire_vanguard');
    assert.ok(candidates.some(candidate => candidate.priorityBand === 'low'));
    for (let seed = 1; seed <= 64; seed += 1) {
      const proposal = proposeSeededCommandFromView(view, 'empire_vanguard', seed, 0);
      assert.equal(proposal.priorityBand, 'high');
      assert.equal(proposal.kind, 'ATTACK');
    }
  });

  check('RC5_06_ILLEGAL_TARGET_NEVER_ENTERS_SEEDED_POOL', () => {
    const view = makeTwoHighAttackView();
    view.territories.league_frontier.activeFront = {
      attackerFactionId: 'empire',
      depth: 1,
      ownAttackerForceId: 'empire_guard',
    };
    const candidates = generateCommandCandidates(view, 'empire_vanguard');
    assert.equal(
      candidates.some(
        candidate => candidate.kind === 'ATTACK' && candidate.targetTerritoryId === 'league_frontier',
      ),
      false,
    );
    for (let seed = 1; seed <= 32; seed += 1) {
      const proposal = proposeSeededCommandFromView(view, 'empire_vanguard', seed, 0);
      assert.notEqual(proposal.targetTerritoryId, 'league_frontier');
    }
  });

  check('RC5_07_HIDDEN_TRUTH_CHANGE_DOES_NOT_CHANGE_POOL_OR_SEEDED_CHOICE', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    world.seed = 515;
    const before = proposeSeededCommandForForce(world, 'empire_vanguard', 0);

    world.forces.league_guard.strength = 9000;
    world.forces.league_guard.territoryId = 'league_frontier';
    world.forces.league_vanguard.territoryId = 'league_home';
    validateRegionalWorldState(world);

    const after = proposeSeededCommandForForce(world, 'empire_vanguard', 0);
    assert.deepEqual(after, before);
  });

  check('RC5_08_DECISION_ORDINAL_CAN_VARY_TIE_WITH_SAME_CAMPAIGN_SEED', () => {
    const view = makeTwoHighAttackView();
    const targets = new Set<string>();
    for (let ordinal = 0; ordinal < 32; ordinal += 1) {
      targets.add(
        String(proposeSeededCommandFromView(view, 'empire_vanguard', 42, ordinal).targetTerritoryId),
      );
    }
    assert.deepEqual([...targets].sort(), ['kingdom_frontier', 'league_frontier']);
  });

  check('RC5_09_SEEDED_FACTION_RUN_IS_CANONICALLY_REPRODUCIBLE', () => {
    const run = () => {
      const world = createFirstRegionalWorld(9090);
      world.activeFactionIndex = 1;
      const proposals = runSeededFactionCommands(world);
      return {
        proposals,
        state: canonicalSerializeRegionalWorldState(world),
      };
    };
    assert.deepEqual(run(), run());
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 5 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice5Validation();
