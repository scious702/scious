import assert from 'node:assert/strict';
import {
  advanceToPlayerPhase,
  buildHumanPlayView,
  canonicalSerializeRegionalWorldState,
  createHumanPlayCandidateWorld,
  createHumanPlaySession,
  endHumanPlayerPhase,
  executeHumanCommand,
  listHumanLegalCommands,
  validateRegionalWorldState,
} from '../src/regional/index.ts';

export function runSlice8Validation() {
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

  check('RC8_01_HUMAN_CANDIDATE_USES_ROLE_SYMMETRIC_DOCTRINE', () => {
    const world = createHumanPlayCandidateWorld();
    for (const factionId of world.factionOrder) {
      assert.equal(world.commanders[`${factionId}_vanguard_commander`].doctrine, 'aggressive');
      assert.equal(world.commanders[`${factionId}_guard_commander`].doctrine, 'balanced');
    }
  });

  check('RC8_02_HUMAN_VIEW_EXPOSES_OWN_TRUTH_AND_KNOWLEDGE_NOT_ENEMY_TRUTH', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    const view = buildHumanPlayView(session);
    assert.deepEqual(view.ownForces.map(force => force.id), ['kingdom_guard', 'kingdom_vanguard']);
    assert.equal(view.enemyReports.length, 4);
    assert.equal('history' in view, false);
    const serialized = JSON.stringify(view);
    assert.equal(serialized.includes('attackerForceId'), false);
    assert.equal(serialized.includes('defenderStrengthAfter'), false);
  });

  check('RC8_03_UNOBSERVED_ENEMY_TRUTH_MUTATION_DOES_NOT_CHANGE_HUMAN_VIEW', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    const before = buildHumanPlayView(session);

    session.world.forces.empire_vanguard.strength = 9000;
    session.world.forces.empire_vanguard.territoryId = 'empire_home';
    session.world.forces.empire_guard.territoryId = 'empire_frontier';
    validateRegionalWorldState(session.world);

    const after = buildHumanPlayView(session);
    assert.deepEqual(after, before);
  });

  check('RC8_04_SCOUT_IS_LOCAL_AND_UPDATES_ONLY_AFTER_COMMAND', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    const legal = listHumanLegalCommands(session);
    assert.equal(
      legal.some(
        command =>
          command.kind === 'SCOUT' &&
          command.forceId === 'kingdom_guard' &&
          command.targetTerritoryId === 'empire_home',
      ),
      false,
    );

    session.world.forces.empire_guard.strength = 5100;
    const before = buildHumanPlayView(session).enemyReports.find(
      report => report.forceId === 'empire_guard',
    );
    assert.equal(before?.estimatedStrength, 4500);

    executeHumanCommand(session, {
      kind: 'SCOUT',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'empire_home',
    });
    const after = buildHumanPlayView(session).enemyReports.find(
      report => report.forceId === 'empire_guard',
    );
    assert.equal(after?.estimatedStrength, 5000);
    assert.equal(after?.freshness, 'CURRENT');
  });

  check('RC8_05_ATTACK_RESULT_IS_SANITIZED_AND_DOES_NOT_RETURN_BATTLE_RECORD', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    const result = executeHumanCommand(session, {
      kind: 'ATTACK',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'empire_home',
    });
    assert.equal(result.outcome, 'battle_win_or_advance');
    assert.equal(result.activeFrontDepthAfter, 1);
    assert.equal(result.territoryOwnerAfter, 'empire');
    assert.equal('battle' in result, false);
    assert.equal('defenderLoss' in result, false);
    assert.equal('enemyStrengthAfter' in result, false);
    assert.equal(result.opponentObservationAfter?.estimatedStrength, 3500);
    assert.notEqual(result.opponentObservationAfter?.estimatedStrength, session.world.forces.empire_guard.strength);
  });

  check('RC8_06_SUCCESSFUL_ADVANCE_OPENS_REAL_REAR_REDEPLOY_CHOICE', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    executeHumanCommand(session, {
      kind: 'ATTACK',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'empire_home',
    });
    const legal = listHumanLegalCommands(session);
    assert.equal(
      legal.some(
        command =>
          command.kind === 'REDEPLOY' &&
          command.forceId === 'kingdom_guard' &&
          command.targetTerritoryId === 'kingdom_frontier',
      ),
      true,
    );
    executeHumanCommand(session, {
      kind: 'REDEPLOY',
      forceId: 'kingdom_guard',
      targetTerritoryId: 'kingdom_frontier',
    });
    assert.equal(session.world.forces.kingdom_guard.territoryId, 'kingdom_frontier');
    assert.equal(session.world.factions.kingdom.commandBudget, 0);
  });

  check('RC8_07_END_PHASE_RUNS_AI_UNTIL_PLAYER_RETURNS_WITH_CYCLIC_INITIATIVE', () => {
    const session = createHumanPlaySession(42);
    const initial = advanceToPlayerPhase(session);
    assert.equal(initial.playerTurnReady, true);
    assert.deepEqual(initial.publicDevelopments, []);
    assert.deepEqual(session.world.factionOrder, ['kingdom', 'empire', 'league']);

    const round2 = endHumanPlayerPhase(session);
    assert.equal(round2.playerTurnReady, true);
    assert.equal(round2.aiPhasesResolved, 4);
    assert.ok(round2.publicDevelopments.length > 0);
    assert.equal(session.world.round, 2);
    assert.deepEqual(session.world.factionOrder, ['empire', 'league', 'kingdom']);
    assert.equal(buildHumanPlayView(session).activeFactionId, 'kingdom');
  });

  check('RC8_08_SAME_SEED_AND_HUMAN_COMMANDS_REPLAY_EXACT', () => {
    const run = () => {
      const session = createHumanPlaySession(8080);
      advanceToPlayerPhase(session);
      executeHumanCommand(session, {
        kind: 'ATTACK',
        forceId: 'kingdom_vanguard',
        targetTerritoryId: 'empire_home',
      });
      executeHumanCommand(session, {
        kind: 'REDEPLOY',
        forceId: 'kingdom_guard',
        targetTerritoryId: 'kingdom_frontier',
      });
      endHumanPlayerPhase(session);
      return {
        state: canonicalSerializeRegionalWorldState(session.world),
        view: buildHumanPlayView(session),
      };
    };
    assert.deepEqual(run(), run());
  });

  check('RC8_09_HUMAN_CANNOT_COMMAND_ENEMY_FORCE', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    assert.throws(
      () =>
        executeHumanCommand(session, {
          kind: 'SCOUT',
          forceId: 'empire_guard',
          targetTerritoryId: 'empire_home',
        }),
      /not owned by player/,
    );
  });

  check('RC8_10_LEGAL_COMMANDS_DISAPPEAR_AFTER_BUDGET_IS_SPENT', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    executeHumanCommand(session, {
      kind: 'ATTACK',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'empire_home',
    });
    executeHumanCommand(session, {
      kind: 'REDEPLOY',
      forceId: 'kingdom_guard',
      targetTerritoryId: 'kingdom_frontier',
    });
    assert.deepEqual(listHumanLegalCommands(session), []);
  });

  check('RC8_11_DIRECT_BATTLE_REFRESHES_ESTIMATED_ENEMY_SURVIVOR_WITHOUT_EXACT_LEAK', () => {
    const session = createHumanPlaySession();
    advanceToPlayerPhase(session);
    const before = buildHumanPlayView(session).enemyReports.find(
      report => report.forceId === 'empire_guard',
    );
    assert.equal(before?.estimatedStrength, 4500);
    assert.equal(before?.observedAtRound, 0);

    const result = executeHumanCommand(session, {
      kind: 'ATTACK',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'empire_home',
    });
    assert.equal(session.world.forces.empire_guard.strength, 3572);
    assert.deepEqual(result.opponentObservationAfter, {
      forceId: 'empire_guard',
      estimatedStrength: 3500,
      status: 'ready',
    });

    const after = buildHumanPlayView(session).enemyReports.find(
      report => report.forceId === 'empire_guard',
    );
    assert.equal(after?.estimatedStrength, 3500);
    assert.equal(after?.observedAtRound, session.world.round);
    assert.notEqual(after?.estimatedStrength, session.world.forces.empire_guard.strength);
  });

  check('RC8_12_PUBLIC_DEVELOPMENTS_DO_NOT_EXPOSE_ENEMY_EXACT_CASUALTY', () => {
    const session = createHumanPlaySession(42);
    advanceToPlayerPhase(session);
    const advanced = endHumanPlayerPhase(session);
    const serialized = JSON.stringify(advanced.publicDevelopments);
    assert.equal(serialized.includes('attackerLoss'), false);
    assert.equal(serialized.includes('defenderLoss'), false);
    assert.equal(serialized.includes('defenderStrengthAfter'), false);
    assert.equal(serialized.includes('enemyStrength'), false);
  });

  check('RC8_13_HUMAN_CAN_WITHDRAW_ACTIVE_FRONT_ATTACKER_TO_ENTRY_TERRITORY', () => {
    const session = createHumanPlaySession(42);
    advanceToPlayerPhase(session);
    const vanguard = session.world.forces.kingdom_vanguard;
    vanguard.territoryId = 'empire_home';
    session.world.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    validateRegionalWorldState(session.world);

    const legal = listHumanLegalCommands(session);
    assert.ok(
      legal.some(
        command =>
          command.kind === 'WITHDRAW' &&
          command.forceId === 'kingdom_vanguard' &&
          command.targetTerritoryId === 'kingdom_frontier',
      ),
    );

    const strengthBefore = vanguard.strength;
    const result = executeHumanCommand(session, {
      kind: 'WITHDRAW',
      forceId: 'kingdom_vanguard',
      targetTerritoryId: 'kingdom_frontier',
    });
    assert.equal(result.outcome, 'withdrawn');
    assert.equal(vanguard.territoryId, 'kingdom_frontier');
    assert.equal(vanguard.strength, strengthBefore);
    assert.equal(vanguard.actedThisRound, true);
    assert.equal(session.world.factions.kingdom.commandBudget, 1);
    assert.equal(session.world.territories.empire_home.activeFront, null);
    validateRegionalWorldState(session.world);
  });

  check('RC8_14_WITHDRAW_IS_BLOCKED_WHEN_ENTRY_TERRITORY_HAS_READY_FRIENDLY_FORCE', () => {
    const session = createHumanPlaySession(42);
    advanceToPlayerPhase(session);
    session.world.forces.kingdom_vanguard.territoryId = 'empire_home';
    session.world.forces.kingdom_guard.territoryId = 'kingdom_frontier';
    session.world.territories.empire_home.activeFront = {
      attackerFactionId: 'kingdom',
      attackerForceId: 'kingdom_vanguard',
      depth: 1,
      entryTerritoryId: 'kingdom_frontier',
    };
    validateRegionalWorldState(session.world);

    assert.equal(
      listHumanLegalCommands(session).some(command => command.kind === 'WITHDRAW'),
      false,
    );
    const before = canonicalSerializeRegionalWorldState(session.world);
    assert.throws(
      () => executeHumanCommand(session, {
        kind: 'WITHDRAW',
        forceId: 'kingdom_vanguard',
        targetTerritoryId: 'kingdom_frontier',
      }),
      /already has same-faction ready Force/,
    );
    assert.equal(canonicalSerializeRegionalWorldState(session.world), before);
  });

  check('RC8_15_HUMAN_ACTIVE_FRONT_DEFENDER_IS_PINNED_TO_CURRENT_FRONT', () => {
    const session = createHumanPlaySession(42);
    advanceToPlayerPhase(session);
    session.world.forces.league_vanguard.territoryId = 'kingdom_home';
    session.world.territories.kingdom_home.activeFront = {
      attackerFactionId: 'league',
      attackerForceId: 'league_vanguard',
      depth: 1,
      entryTerritoryId: 'league_frontier',
    };
    validateRegionalWorldState(session.world);

    const guardCommands = listHumanLegalCommands(session).filter(
      command => command.forceId === 'kingdom_guard',
    );
    assert.ok(
      guardCommands.some(
        command => command.kind === 'ATTACK' && command.targetTerritoryId === 'kingdom_home',
      ),
    );
    assert.equal(
      guardCommands.some(
        command => command.kind === 'ATTACK' && command.targetTerritoryId !== 'kingdom_home',
      ),
      false,
    );
    assert.equal(guardCommands.some(command => command.kind === 'REDEPLOY'), false);
    assert.ok(guardCommands.some(command => command.kind === 'SCOUT'));
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 8 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice8Validation();
