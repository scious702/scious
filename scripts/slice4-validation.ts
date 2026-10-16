import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  buildFactionAiView,
  canonicalSerializeRegionalWorldState,
  createFirstRegionalWorld,
  executeProposedCommand,
  generateCommandCandidates,
  proposeCommandForForce,
  runDeterministicFactionCommands,
  validateRegionalWorldState,
} from '../src/regional/index.ts';

export function runSlice4Validation() {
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

  check('RC4_01_SAME_STATE_AND_KNOWLEDGE_PRODUCE_SAME_PROPOSAL', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const a = proposeCommandForForce(world, 'empire_vanguard');
    const b = proposeCommandForForce(world, 'empire_vanguard');
    assert.deepEqual(a, b);
    assert.equal(a.kind, 'ATTACK');
    assert.equal(a.targetTerritoryId, 'league_home');
  });

  check('RC4_02_FACTION_AI_VIEW_EXCLUDES_ENEMY_HIDDEN_FORCE_STATE', () => {
    const world = createFirstRegionalWorld();
    const before = buildFactionAiView(world, 'empire');
    assert.deepEqual(Object.keys(before.ownForces).sort(), ['empire_guard', 'empire_vanguard']);

    world.forces.league_guard.strength = 9000;
    world.forces.league_guard.territoryId = 'league_frontier';
    world.forces.league_vanguard.territoryId = 'league_home';
    validateRegionalWorldState(world);

    const after = buildFactionAiView(world, 'empire');
    assert.deepEqual(after, before);
  });

  check('RC4_03_UNSEEN_ENEMY_STRENGTH_CHANGE_DOES_NOT_CHANGE_COMMAND', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const before = proposeCommandForForce(world, 'empire_vanguard');
    world.forces.league_guard.strength = 9000;
    validateRegionalWorldState(world);
    const after = proposeCommandForForce(world, 'empire_vanguard');
    assert.deepEqual(after, before);
  });

  check('RC4_04_OBSERVED_STRENGTH_CHANGE_CAN_CHANGE_COMMAND', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const before = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(before.kind, 'ATTACK');

    const report = world.knowledge.empire.enemyForceReports.league_guard;
    report.estimatedStrength = 9000;
    report.observedAtRound = 1;
    const after = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(after.kind, 'HOLD');
    assert.notDeepEqual(after, before);
  });

  check('RC4_04B_AI_USES_PUBLIC_DEFENSE_AND_CONTROL_POINT_IN_ATTACK_JUDGMENT', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 0;
    world.commanders.kingdom_vanguard_commander.doctrine = 'balanced';
    world.forces.kingdom_vanguard.territoryId = 'empire_home';
    // Isolate attack-vs-hold judgment from the existing legal WITHDRAW option.
    // An occupied entry blocks withdrawal under the unchanged core contract.
    world.forces.kingdom_guard.territoryId = 'kingdom_frontier';
    world.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    world.knowledge.kingdom.enemyForceReports.empire_guard.estimatedStrength = 5000;
    world.knowledge.kingdom.enemyForceReports.empire_guard.observedAtRound = 1;
    validateRegionalWorldState(world);

    const defendedView = buildFactionAiView(world, 'kingdom');
    assert.ok(!generateCommandCandidates(defendedView, 'kingdom_vanguard')
      .some(candidate => candidate.kind === 'WITHDRAW'));
    assert.equal(defendedView.territories.empire_home.defense, 0.1);
    assert.deepEqual(
      defendedView.territories.empire_home.controlPointKinds,
      ['fort', 'castle'],
    );
    const defended = proposeCommandForForce(world, 'kingdom_vanguard');
    assert.equal(defended.kind, 'HOLD');
    assert.equal(defended.rationale, 'balanced_hold_against_current_strength');

    world.territories.empire_home.defense = 0;
    world.territories.empire_home.controlPoints[1].kind = 'fort';
    validateRegionalWorldState(world);
    const open = proposeCommandForForce(world, 'kingdom_vanguard');
    assert.equal(open.kind, 'ATTACK');
    assert.equal(open.targetTerritoryId, 'empire_home');
  });

  check('RC4_05_AGGRESSIVE_AND_CAUTIOUS_DIFFER_ON_SAME_STALE_INTEL', () => {
    const world = createFirstRegionalWorld();
    world.round = 4;
    world.activeFactionIndex = 1;
    const aggressive = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(aggressive.kind, 'ATTACK');

    world.commanders.empire_vanguard_commander.doctrine = 'cautious';
    const cautious = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(cautious.kind, 'SCOUT');
    assert.equal(cautious.targetTerritoryId, 'league_home');
  });

  check('RC4_05B_CAUTIOUS_SELF_SCOUT_CAN_USE_RECENT_INTEL_NEXT_PHASE', () => {
    const world = createFirstRegionalWorld();
    world.round = 4;
    world.activeFactionIndex = 1;
    world.forces.kingdom_vanguard.strength = 3500;
    validateRegionalWorldState(world);

    const staleProposal = proposeCommandForForce(world, 'empire_guard');
    assert.equal(staleProposal.kind, 'SCOUT');
    assert.equal(staleProposal.targetTerritoryId, 'kingdom_frontier');
    executeProposedCommand(world, staleProposal);
    assert.equal(
      world.knowledge.empire.enemyForceReports.kingdom_vanguard.estimatedStrength,
      3500,
    );
    assert.equal(
      world.knowledge.empire.enemyForceReports.kingdom_vanguard.observedAtRound,
      4,
    );

    advanceFactionPhase(world);
    advanceFactionPhase(world);
    advanceFactionPhase(world);
    assert.equal(world.round, 5);
    assert.equal(world.factionOrder[world.activeFactionIndex], 'empire');

    const recentProposal = proposeCommandForForce(world, 'empire_guard');
    assert.equal(recentProposal.kind, 'ATTACK');
    assert.equal(recentProposal.targetTerritoryId, 'kingdom_frontier');
    assert.equal(recentProposal.rationale, 'cautious_attack_on_recent_advantage');
  });

  check('RC4_06_OTHER_FORCE_ACTIVE_FRONT_IS_NOT_GENERATED_AS_ATTACK_TARGET', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'empire');
    view.territories.league_home.activeFront = {
      attackerFactionId: 'empire',
      depth: 1,
      ownAttackerForceId: 'empire_guard',
    };
    const candidates = generateCommandCandidates(view, 'empire_vanguard');
    assert.equal(
      candidates.some(
        candidate => candidate.kind === 'ATTACK' && candidate.targetTerritoryId === 'league_home',
      ),
      false,
    );
  });

  check('RC4_07_OCCUPIED_FRIENDLY_TERRITORY_IS_NOT_REDEPLOY_CANDIDATE', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'empire');
    view.territories.league_home.ownerFactionId = 'empire';
    view.ownForces.empire_third = {
      id: 'empire_third',
      factionId: 'empire',
      commanderId: 'empire_third_commander',
      territoryId: 'league_home',
      strength: 3000,
      status: 'ready',
      actedThisRound: false,
    };
    view.ownCommanderDoctrines.empire_third_commander = 'balanced';
    const candidates = generateCommandCandidates(view, 'empire_vanguard');
    assert.equal(candidates.some(candidate => candidate.kind === 'REDEPLOY'), false);
    assert.equal(candidates[0].kind, 'HOLD');
  });

  check('RC4_08_STALE_PROPOSAL_EXECUTES_AGAINST_CURRENT_WORLD_TRUTH', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    world.commanders.empire_guard_commander.doctrine = 'aggressive';

    const proposal = proposeCommandForForce(world, 'empire_guard');
    assert.equal(proposal.kind, 'ATTACK');
    assert.equal(proposal.targetTerritoryId, 'kingdom_frontier');

    Object.assign(world.forces.kingdom_vanguard, {
      territoryId: 'kingdom_home' as const,
      status: 'routed' as const,
      routedAtRound: 1,
    });
    validateRegionalWorldState(world);

    // Planning still uses the old report. Execution and its direct observation
    // must use the now-empty target, without learning the routed Force's location.
    assert.equal(world.knowledge.empire.enemyForceReports.kingdom_vanguard.believedTerritoryId, 'kingdom_frontier');
    const remoteGuardReport = structuredClone(world.knowledge.empire.enemyForceReports.kingdom_guard);

    executeProposedCommand(world, proposal);
    assert.equal(world.territories.kingdom_frontier.ownerFactionId, 'empire');
    assert.equal(world.forces.empire_guard.territoryId, 'kingdom_frontier');
    assert.equal(world.knowledge.empire.enemyForceReports.kingdom_vanguard, undefined);
    assert.deepEqual(world.knowledge.empire.territoryObservations.kingdom_frontier,
      { observedAtRound: 1, observedEmpty: true });
    assert.deepEqual(world.knowledge.empire.enemyForceReports.kingdom_guard, remoteGuardReport);
    assert.equal(world.factions.empire.commandBudget, 1);
    assert.equal(world.forces.empire_guard.actedThisRound, true);
  });

  check('RC4_09_AI_VS_AI_COMMANDS_CAN_CHANGE_FRONT_STATE', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const proposals = runDeterministicFactionCommands(world);
    assert.deepEqual(
      proposals.map(proposal => [proposal.forceId, proposal.kind, proposal.targetTerritoryId]),
      [
        ['empire_guard', 'HOLD', undefined],
        ['empire_vanguard', 'ATTACK', 'league_home'],
      ],
    );
    assert.equal(world.factions.empire.commandBudget, 1);
    assert.equal(world.territories.league_home.activeFront?.attackerFactionId, 'empire');
    assert.equal(world.forces.empire_vanguard.territoryId, 'league_home');
  });

  check('RC4_10_DETERMINISTIC_FACTION_RUN_IS_CANONICALLY_STABLE', () => {
    const run = () => {
      const world = createFirstRegionalWorld(4040);
      world.activeFactionIndex = 1;
      const proposals = runDeterministicFactionCommands(world);
      return {
        proposals,
        state: canonicalSerializeRegionalWorldState(world),
      };
    };
    assert.deepEqual(run(), run());
  });

  check('RC4_11_AI_VIEW_PUBLIC_FRONT_HIDES_ENEMY_ATTACKER_FORCE_ID', () => {
    const world = createFirstRegionalWorld();
    world.forces.kingdom_vanguard.territoryId = 'empire_home';
    world.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    validateRegionalWorldState(world);
    const empireView = buildFactionAiView(world, 'empire');
    const publicFront = empireView.territories.empire_home.activeFront;
    assert.ok(publicFront);
    assert.equal(publicFront.attackerFactionId, 'kingdom');
    assert.equal('ownAttackerForceId' in publicFront, false);

    const kingdomView = buildFactionAiView(world, 'kingdom');
    assert.equal(
      kingdomView.territories.empire_home.activeFront?.ownAttackerForceId,
      'kingdom_vanguard',
    );
    assert.equal(
      kingdomView.territories.empire_home.activeFront?.ownEntryTerritoryId,
      'kingdom_frontier',
    );
    assert.equal('ownEntryTerritoryId' in publicFront, false);
  });

  check('RC4_12_FORGED_HOLD_PROPOSAL_IS_REJECTED_BY_OWNERSHIP_CHECK', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    const proposal = proposeCommandForForce(world, 'empire_vanguard');
    assert.throws(
      () =>
        executeProposedCommand(world, {
          ...proposal,
          kind: 'HOLD',
          forceId: 'kingdom_vanguard',
        }),
      /missing or not owned/,
    );
  });

  check('RC4_13_PUBLIC_NEAR_WINNER_TARGET_GETS_ONE_BAND_PRIORITY_PRESSURE', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'kingdom');

    // Public map only: Empire now owns a third Territory beside kingdom_home.
    view.territories.kingdom_frontier.ownerFactionId = 'empire';
    view.territoryObservations.kingdom_frontier = { observedAtRound: view.round, observedEmpty: true };
    view.territoryObservations.league_frontier = { observedAtRound: view.round, observedEmpty: true };
    for (const report of Object.values(view.enemyForceReports)) {
      if (
        report.believedTerritoryId === 'kingdom_frontier' ||
        report.believedTerritoryId === 'league_frontier'
      ) {
        delete view.enemyForceReports[report.forceId];
      }
    }

    const candidates = generateCommandCandidates(view, 'kingdom_guard');
    const empireThreat = candidates.find(
      candidate => candidate.kind === 'ATTACK' && candidate.targetTerritoryId === 'kingdom_frontier',
    );
    const authoredObjective = candidates.find(
      candidate => candidate.kind === 'ATTACK' && candidate.targetTerritoryId === 'league_frontier',
    );
    assert.ok(empireThreat);
    assert.ok(authoredObjective);
    assert.equal(empireThreat.priorityBand, 'high');
    assert.match(empireThreat.rationale, /near_winner_pressure/);
    assert.equal(authoredObjective.priorityBand, 'high');
    assert.equal(candidates[0].targetTerritoryId, 'kingdom_frontier');
  });

  check('RC4_14_NEAR_WINNER_PRESSURE_DOES_NOT_OVERRIDE_DOCTRINE_HOLD', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'kingdom');
    view.territories.kingdom_frontier.ownerFactionId = 'empire';
    view.ownCommanderDoctrines.kingdom_guard_commander = 'cautious';
    view.territoryObservations.kingdom_frontier = { observedAtRound: view.round };
    view.enemyForceReports.empire_guard = {
      forceId: 'empire_guard',
      believedTerritoryId: 'kingdom_frontier',
      estimatedStrength: 9000,
      believedStatus: 'ready',
      observedAtRound: view.round,
    };

    const candidates = generateCommandCandidates(view, 'kingdom_guard');
    assert.equal(
      candidates.some(
        candidate =>
          candidate.targetTerritoryId === 'kingdom_frontier' &&
          (candidate.kind === 'ATTACK' || candidate.kind === 'SCOUT'),
      ),
      false,
    );
    assert.ok(candidates.some(candidate => candidate.kind === 'HOLD'));
  });

  check('RC4_15_OWN_THREE_TERRITORIES_PROMOTES_NON_OBJECTIVE_WIN_TARGET', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'kingdom');

    // Kingdom publicly owns 3 Territories. league_frontier remains authored objective,
    // while empire_frontier becomes a reachable non-objective winning target.
    view.territories.empire_home.ownerFactionId = 'kingdom';
    view.ownForces.kingdom_vanguard.territoryId = 'empire_home';
    view.territories.empire_frontier.ownerFactionId = 'empire';
    view.territoryObservations.empire_frontier = { observedAtRound: view.round, observedEmpty: true };
    for (const report of Object.values(view.enemyForceReports)) {
      if (report.believedTerritoryId === 'empire_frontier') {
        delete view.enemyForceReports[report.forceId];
      }
    }

    const candidates = generateCommandCandidates(view, 'kingdom_vanguard');
    const winningTarget = candidates.find(
      candidate => candidate.kind === 'ATTACK' && candidate.targetTerritoryId === 'empire_frontier',
    );
    assert.ok(winningTarget);
    assert.equal(winningTarget.priorityBand, 'high');
    assert.match(winningTarget.rationale, /own_win_pressure/);
  });

  check('RC4_16_AI_WITHDRAWS_OWN_FRONT_ON_CURRENT_DOCTRINE_HOLD', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    world.forces.empire_vanguard.territoryId = 'league_home';
    world.territories.league_home.activeFront = {
      attackerFactionId: 'empire',
      attackerForceId: 'empire_vanguard',
      depth: 1,
      entryTerritoryId: 'empire_frontier',
    };
    world.commanders.empire_vanguard_commander.doctrine = 'balanced';
    world.knowledge.empire.enemyForceReports.league_guard = {
      forceId: 'league_guard',
      believedTerritoryId: 'league_home',
      estimatedStrength: 8000,
      believedStatus: 'ready',
      observedAtRound: world.round,
    };
    validateRegionalWorldState(world);

    const proposal = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(proposal.kind, 'WITHDRAW');
    assert.equal(proposal.targetTerritoryId, 'empire_frontier');
    assert.equal(proposal.rationale, 'withdraw_when_current_intel_would_hold');

    const strengthBefore = world.forces.empire_vanguard.strength;
    executeProposedCommand(world, proposal);
    assert.equal(world.forces.empire_vanguard.territoryId, 'empire_frontier');
    assert.equal(world.forces.empire_vanguard.strength, strengthBefore);
    assert.equal(world.forces.empire_vanguard.actedThisRound, true);
    assert.equal(world.territories.league_home.activeFront, null);
  });

  check('RC4_17_AI_WITHDRAW_USES_RECENT_INTEL_ONLY_FOR_SEVERE_DISADVANTAGE', () => {
    const makeView = (estimatedStrength: number) => {
      const world = createFirstRegionalWorld();
      const view = buildFactionAiView(world, 'empire');
      view.ownCommanderDoctrines.empire_vanguard_commander = 'balanced';
      view.ownForces.empire_vanguard.territoryId = 'league_home';
      view.territories.league_home.activeFront = {
        attackerFactionId: 'empire',
        depth: 1,
        ownAttackerForceId: 'empire_vanguard',
        ownEntryTerritoryId: 'empire_frontier',
      };
      view.enemyForceReports.league_guard = {
        forceId: 'league_guard',
        believedTerritoryId: 'league_home',
        estimatedStrength,
        believedStatus: 'ready',
        observedAtRound: view.round - 1,
      };
      return view;
    };

    const moderate = generateCommandCandidates(makeView(6000), 'empire_vanguard');
    assert.equal(moderate.some(candidate => candidate.kind === 'WITHDRAW'), false);
    assert.equal(moderate[0].kind, 'SCOUT');

    const severe = generateCommandCandidates(makeView(9000), 'empire_vanguard');
    assert.equal(severe[0].kind, 'WITHDRAW');
    assert.equal(severe[0].rationale, 'withdraw_from_recent_severe_disadvantage');
  });

  check('RC4_18_AI_WITHDRAW_IS_BLOCKED_BY_READY_FORCE_AT_ENTRY_AND_NO_REDEPLOY_LEAK', () => {
    const world = createFirstRegionalWorld();
    const view = buildFactionAiView(world, 'empire');
    view.ownForces.empire_vanguard.territoryId = 'league_home';
    view.ownForces.empire_guard.territoryId = 'empire_frontier';
    view.territories.league_home.activeFront = {
      attackerFactionId: 'empire',
      depth: 1,
      ownAttackerForceId: 'empire_vanguard',
      ownEntryTerritoryId: 'empire_frontier',
    };
    view.enemyForceReports.league_guard = {
      forceId: 'league_guard',
      believedTerritoryId: 'league_home',
      estimatedStrength: 9000,
      believedStatus: 'ready',
      observedAtRound: view.round,
    };

    const candidates = generateCommandCandidates(view, 'empire_vanguard');
    assert.equal(candidates.some(candidate => candidate.kind === 'WITHDRAW'), false);
    assert.equal(candidates.some(candidate => candidate.kind === 'REDEPLOY'), false);
    assert.ok(candidates.some(candidate => candidate.kind === 'HOLD'));
  });

  check('RC4_19_WITHDRAW_PROPOSAL_TARGET_MUST_MATCH_CURRENT_FRONT_ENTRY', () => {
    const world = createFirstRegionalWorld();
    world.activeFactionIndex = 1;
    world.forces.empire_vanguard.territoryId = 'league_home';
    world.territories.league_home.activeFront = {
      attackerFactionId: 'empire',
      attackerForceId: 'empire_vanguard',
      depth: 1,
      entryTerritoryId: 'empire_frontier',
    };
    world.commanders.empire_vanguard_commander.doctrine = 'balanced';
    world.knowledge.empire.enemyForceReports.league_guard = {
      forceId: 'league_guard',
      believedTerritoryId: 'league_home',
      estimatedStrength: 8000,
      believedStatus: 'ready',
      observedAtRound: world.round,
    };
    validateRegionalWorldState(world);

    const proposal = proposeCommandForForce(world, 'empire_vanguard');
    assert.equal(proposal.kind, 'WITHDRAW');
    assert.throws(
      () => executeProposedCommand(world, {
        ...proposal,
        targetTerritoryId: 'empire_home',
      }),
      /no longer matches activeFront entry/,
    );
  });

  check('RC4_20_ACTIVE_FRONT_DEFENDER_AI_CANNOT_ATTACK_OR_REDEPLOY_AWAY', () => {
    const world = createFirstRegionalWorld();
    world.forces.league_vanguard.territoryId = 'kingdom_home';
    world.territories.kingdom_home.activeFront = {
      attackerFactionId: 'league',
      attackerForceId: 'league_vanguard',
      depth: 1,
      entryTerritoryId: 'league_frontier',
    };
    validateRegionalWorldState(world);

    const view = buildFactionAiView(world, 'kingdom');
    const candidates = generateCommandCandidates(view, 'kingdom_guard');
    assert.equal(
      candidates.some(
        candidate =>
          candidate.kind === 'ATTACK' && candidate.targetTerritoryId !== 'kingdom_home',
      ),
      false,
    );
    assert.equal(candidates.some(candidate => candidate.kind === 'REDEPLOY'), false);
    assert.ok(
      candidates.every(
        candidate =>
          candidate.kind === 'HOLD' ||
          candidate.targetTerritoryId === 'kingdom_home',
      ),
    );
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 4 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice4Validation();
