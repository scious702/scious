import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  buildFactionAiView,
  canonicalSerializeRegionalWorldState,
  createHumanScenarioWorld,
  deserializeRegionalWorldState,
  executeHumanCommand,
  generateCommandCandidates,
  HUMAN_SCENARIOS,
  listHumanLegalCommands,
  PROTOTYPE_HOME_TERRITORIES,
  scenarioAiContext,
  scenarioWinner,
  scenarioTerritoryCounts,
  serializeRegionalWorldState,
  territoryIntelFreshness,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { FactionId, HumanPlaySession, TerritoryId } from '../src/regional/index.ts';

const tests: { id: string; passed: boolean; message?: string }[] = [];
const check = (id: string, fn: () => void) => {
  try {
    fn();
    tests.push({ id, passed: true });
  } catch (error) {
    tests.push({ id, passed: false, message: error instanceof Error ? error.stack : String(error) });
  }
};

check('SCENARIO_01_STANDARD_IS_3_3_3_ROUND1', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  validateRegionalWorldState(world);
  assert.equal(world.round, 1);
  assert.deepEqual(scenarioTerritoryCounts('three_banners_border_war', 42), {
    kingdom: 3,
    empire: 3,
    league: 3,
  });
  assert.deepEqual(world.factionOrder, ['kingdom', 'empire', 'league']);
  assert.equal(Object.keys(world.territories).length, 9);
  assert.deepEqual(world.territories.kingdom_home.adjacentTerritoryIds.sort(), ['kingdom_frontier', 'kingdom_league_frontier'].sort());
  assert.deepEqual(world.territories.empire_home.adjacentTerritoryIds.sort(), ['empire_frontier', 'empire_kingdom_frontier'].sort());
  assert.deepEqual(world.territories.league_home.adjacentTerritoryIds.sort(), ['league_empire_frontier', 'league_frontier'].sort());
});

check('SCENARIO_02_BROKEN_BALANCE_IS_3_1_2_ROUND3', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  validateRegionalWorldState(world);
  assert.equal(world.round, 3);
  assert.deepEqual(scenarioTerritoryCounts('broken_balance', 42), {
    kingdom: 3,
    empire: 1,
    league: 2,
  });
  assert.equal(world.territories.empire_home.ownerFactionId, 'kingdom');
  assert.deepEqual(world.factionOrder, ['league', 'kingdom', 'empire']);
});

check('SCENARIO_03_BROKEN_BALANCE_EMPIRE_HAS_READY_PLUS_ROUTED_SURVIVOR', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  assert.equal(world.forces.empire_vanguard.territoryId, 'empire_frontier');
  assert.equal(world.forces.empire_vanguard.status, 'ready');
  assert.equal(world.forces.empire_vanguard.strength, 4300);
  assert.equal(world.forces.empire_guard.territoryId, 'empire_frontier');
  assert.equal(world.forces.empire_guard.status, 'routed');
  assert.equal(world.forces.empire_guard.routedAtRound, 2);
  assert.equal(world.forces.empire_guard.strength, 3100);
});

check('SCENARIO_04_BROKEN_BALANCE_STARTS_WITH_LEAGUE_FRONT_IN_KINGDOM_HOME', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  const front = world.territories.kingdom_home.activeFront;
  assert.ok(front);
  assert.equal(front.attackerFactionId, 'league');
  assert.equal(front.attackerForceId, 'league_vanguard');
  assert.equal(front.entryTerritoryId, 'league_frontier');
  assert.equal(front.depth, 1);
  assert.equal(world.forces.league_vanguard.territoryId, 'kingdom_home');
  assert.equal(world.forces.kingdom_guard.territoryId, 'kingdom_home');
  assert.equal(world.forces.kingdom_guard.status, 'ready');
  validateRegionalWorldState(world);
});

check('SCENARIO_05_BROKEN_BALANCE_STARTS_WITH_STALE_OLD_REPORTS', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  const report = world.knowledge.empire.enemyForceReports.kingdom_vanguard;
  assert.ok(report);
  assert.equal(report.believedTerritoryId, 'kingdom_frontier');
  assert.equal(report.observedAtRound, 0);
  assert.equal(world.forces.kingdom_vanguard.territoryId, 'empire_home');
  assert.equal(territoryIntelFreshness(world.knowledge.empire, 'kingdom_frontier', world.round), 'STALE');
});

check('SCENARIO_06_SAME_SEED_IS_CANONICALLY_DETERMINISTIC', () => {
  const a = createHumanScenarioWorld('broken_balance', 5150);
  const b = createHumanScenarioWorld('broken_balance', 5150);
  assert.equal(canonicalSerializeRegionalWorldState(a), canonicalSerializeRegionalWorldState(b));
});

check('SCENARIO_07_SCENARIO_METADATA_MATCHES_AUTHORED_COUNTS', () => {
  for (const scenario of Object.values(HUMAN_SCENARIOS)) {
    assert.deepEqual(
      scenarioTerritoryCounts(scenario.id, 42),
      scenario.startingTerritoryCounts,
    );
  }
});

const scenarioSession = (
  playerFactionId: FactionId,
  activeFactionIndex: number,
): HumanPlaySession => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  world.activeFactionIndex = activeFactionIndex;
  validateRegionalWorldState(world);
  return {
    world,
    playerFactionId,
    rotateFactionOrderEachRound: true,
    scenarioId: 'broken_balance',
  };
};

check('SCENARIO_08_LEAGUE_STARTS_WITH_CONTINUE_OR_WITHDRAW_FRONT_CHOICE', () => {
  const session = scenarioSession('league', 0);
  const commands = listHumanLegalCommands(session).filter(
    command => command.forceId === 'league_vanguard',
  );
  assert.ok(
    commands.some(
      command => command.kind === 'ATTACK' && command.targetTerritoryId === 'kingdom_home',
    ),
  );
  assert.ok(
    commands.some(
      command => command.kind === 'WITHDRAW' && command.targetTerritoryId === 'league_frontier',
    ),
  );
});

check('SCENARIO_09_KINGDOM_HOME_DEFENDER_MUST_ADDRESS_CURRENT_FRONT', () => {
  const session = scenarioSession('kingdom', 1);
  const commands = listHumanLegalCommands(session).filter(
    command => command.forceId === 'kingdom_guard',
  );
  assert.ok(
    commands.some(
      command => command.kind === 'ATTACK' && command.targetTerritoryId === 'kingdom_home',
    ),
  );
  assert.ok(commands.some(command => command.kind === 'SCOUT'));
  assert.equal(
    commands.some(
      command => command.kind === 'ATTACK' && command.targetTerritoryId !== 'kingdom_home',
    ),
    false,
  );
  assert.equal(commands.some(command => command.kind === 'REDEPLOY'), false);
});

check('SCENARIO_10_EMPIRE_ROUTED_GUARD_HAS_NO_PROACTIVE_COMMANDS', () => {
  const session = scenarioSession('empire', 2);
  const commands = listHumanLegalCommands(session);
  assert.ok(commands.some(command => command.forceId === 'empire_vanguard'));
  assert.equal(commands.some(command => command.forceId === 'empire_guard'), false);
});

check('SCENARIO_11_STANDARD_FOUR_TERRITORIES_IS_NOT_AUTOMATIC_VICTORY', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  world.territories.empire_frontier.ownerFactionId = 'kingdom';
  world.territories.league_frontier.ownerFactionId = 'kingdom';
  assert.equal(scenarioWinner('three_banners_border_war', world), undefined);
});

check('SCENARIO_12_STANDARD_REQUIRES_BOTH_RIVAL_HOMES', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  world.territories.empire_home.ownerFactionId = 'kingdom';
  assert.equal(scenarioWinner('three_banners_border_war', world), undefined);
  world.territories.league_home.ownerFactionId = 'kingdom';
  assert.equal(scenarioWinner('three_banners_border_war', world), 'kingdom');
});

check('SCENARIO_13_BROKEN_BALANCE_RETAINS_FOUR_TERRITORY_STRESS_RULE', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  assert.equal(scenarioWinner('broken_balance', world), undefined);
  world.territories.empire_frontier.ownerFactionId = 'kingdom';
  assert.equal(scenarioWinner('broken_balance', world), 'kingdom');
});

check('SCENARIO_14_STANDARD_AI_OBJECTIVES_MATCH_RIVAL_HOME_VICTORY_RULE', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  const view = buildFactionAiView(
    world,
    'kingdom',
    scenarioAiContext('three_banners_border_war', world, 'kingdom'),
  );
  assert.ok(view.objectiveTerritoryIds.includes('empire_home'));
  assert.ok(view.objectiveTerritoryIds.includes('league_home'));
  assert.ok(view.objectiveTerritoryIds.includes('league_frontier'));
  assert.equal(view.victoryTerritoryThreshold, null);
});

check('SCENARIO_15_STRESS_SCENARIO_RETAINS_TERRITORY_RACE_AI_PRESSURE', () => {
  const world = createHumanScenarioWorld('broken_balance', 42);
  const view = buildFactionAiView(
    world,
    'kingdom',
    scenarioAiContext('broken_balance', world, 'kingdom'),
  );
  assert.equal(view.victoryTerritoryThreshold, 4);
});

check('SCENARIO_16_STANDARD_AI_DOES_NOT_USE_LEGACY_FOUR_TERRITORY_WIN_PRESSURE', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  const view = buildFactionAiView(
    world,
    'kingdom',
    scenarioAiContext('three_banners_border_war', world, 'kingdom'),
  );
  view.territories.empire_frontier.ownerFactionId = 'kingdom';
  const candidates = generateCommandCandidates(view, 'kingdom_vanguard');
  assert.equal(
    candidates.some(candidate => candidate.rationale.includes('win_pressure')),
    false,
  );
});

check('SCENARIO_17_STANDARD_TWO_FORCES_COVER_TWO_FRONTIERS_AND_LEAVE_HOME_EMPTY', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  const expected: Record<FactionId, string[]> = {
    kingdom: ['kingdom_frontier', 'kingdom_league_frontier'],
    empire: ['empire_frontier', 'empire_kingdom_frontier'],
    league: ['league_frontier', 'league_empire_frontier'],
  };
  for (const factionId of world.factionOrder) {
    const readyTerritories = Object.values(world.forces)
      .filter(force => force.factionId === factionId && force.status === 'ready')
      .map(force => force.territoryId)
      .sort();
    assert.deepEqual(readyTerritories, [...expected[factionId]].sort());
    assert.equal(
      readyTerritories.includes(PROTOTYPE_HOME_TERRITORIES[factionId]),
      false,
    );
  }
});

check('SCENARIO_18_STANDARD_AI_PATH_OBJECTIVES_INCLUDE_SECOND_BORDER', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  const expected: Record<FactionId, TerritoryId> = {
    kingdom: 'empire_kingdom_frontier',
    empire: 'league_empire_frontier',
    league: 'kingdom_league_frontier',
  };
  for (const factionId of world.factionOrder) {
    const context = scenarioAiContext('three_banners_border_war', world, factionId);
    assert.ok(context.objectiveTerritoryIds?.includes(expected[factionId]));
  }
});

check('SCENARIO_19_STANDARD_INITIAL_REPORTS_MATCH_FRONTIER_DEPLOYMENT', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  assert.equal(
    world.knowledge.kingdom.enemyForceReports.empire_guard.believedTerritoryId,
    'empire_kingdom_frontier',
  );
  assert.equal(
    world.knowledge.kingdom.enemyForceReports.league_guard.believedTerritoryId,
    'league_empire_frontier',
  );
  assert.equal(
    world.knowledge.empire.enemyForceReports.kingdom_guard.believedTerritoryId,
    'kingdom_league_frontier',
  );
});

check('SCENARIO_20_STANDARD_NINE_TERRITORY_WORLD_IS_CANONICALLY_DETERMINISTIC', () => {
  const a = createHumanScenarioWorld('three_banners_border_war', 5150);
  const b = createHumanScenarioWorld('three_banners_border_war', 5150);
  assert.equal(canonicalSerializeRegionalWorldState(a), canonicalSerializeRegionalWorldState(b));
});

check('SCENARIO_21_VALIDATOR_REJECTS_UNKNOWN_TERRITORY_ID_AFTER_VARIABLE_MAP_SIZE_CHANGE', () => {
  const world = createHumanScenarioWorld('three_banners_border_war', 42);
  (world.territories as Record<string, unknown>).unknown_province = {
    ...world.territories.kingdom_home,
    id: 'unknown_province',
    adjacentTerritoryIds: [],
  };
  assert.throws(() => validateRegionalWorldState(world), /unknown territory id/);
});

check('SCENARIO_22_STANDARD_HOME_REDEPLOY_FORCES_A_BORDER_COMMITMENT_CHOICE', () => {
  for (const factionId of ['kingdom', 'empire', 'league'] as FactionId[]) {
    const world = createHumanScenarioWorld('three_banners_border_war', 42);
    world.activeFactionIndex = world.factionOrder.indexOf(factionId);
    validateRegionalWorldState(world);

    const session: HumanPlaySession = {
      world,
      playerFactionId: factionId,
      rotateFactionOrderEachRound: true,
      scenarioId: 'three_banners_border_war',
    };
    const homeTerritoryId = PROTOTYPE_HOME_TERRITORIES[factionId];
    const openingCommands = listHumanLegalCommands(session);
    const openingHomeRedeploys = openingCommands
      .filter(command => command.kind === 'REDEPLOY' && command.targetTerritoryId === homeTerritoryId)
      .sort((a, b) => a.forceId.localeCompare(b.forceId));

    assert.equal(openingHomeRedeploys.length, 2);
    assert.notEqual(openingHomeRedeploys[0].forceId, openingHomeRedeploys[1].forceId);
    for (const redeploy of openingHomeRedeploys) {
      assert.ok(
        openingCommands.some(command =>
          command.forceId === redeploy.forceId &&
          command.kind === 'ATTACK' &&
          world.territories[command.targetTerritoryId].ownerFactionId !== factionId
        ),
      );
    }

    const chosen = openingHomeRedeploys[0];
    const originTerritoryId = world.forces[chosen.forceId].territoryId;
    executeHumanCommand(session, chosen);

    assert.equal(world.forces[chosen.forceId].territoryId, homeTerritoryId);
    assert.equal(world.forces[chosen.forceId].actedThisRound, true);
    assert.equal(world.factions[factionId].commandBudget, 1);
    assert.equal(
      Object.values(world.forces).some(
        force =>
          force.factionId === factionId &&
          force.status === 'ready' &&
          force.territoryId === originTerritoryId,
      ),
      false,
    );

    const afterRedeploy = listHumanLegalCommands(session);
    assert.equal(
      afterRedeploy.some(
        command => command.kind === 'REDEPLOY' && command.targetTerritoryId === homeTerritoryId,
      ),
      false,
    );
    assert.ok(
      afterRedeploy.some(command =>
        command.forceId === openingHomeRedeploys[1].forceId &&
        command.kind === 'ATTACK'
      ),
    );
  }
});

check('SCENARIO_23_BUDGET_ONE_EXPERIMENT_DIFFERS_ONLY_BY_FACTION_COMMAND_BUDGET', () => {
  const standard = createHumanScenarioWorld('three_banners_border_war', 42);
  const experiment = createHumanScenarioWorld('three_banners_budget_one_experiment', 42);

  for (const factionId of standard.factionOrder) {
    standard.factions[factionId].commandBudget = 1;
    standard.factions[factionId].maxCommandBudget = 1;
    assert.equal(experiment.factions[factionId].commandBudget, 1);
    assert.equal(experiment.factions[factionId].maxCommandBudget, 1);
  }

  assert.equal(
    canonicalSerializeRegionalWorldState(experiment),
    canonicalSerializeRegionalWorldState(standard),
  );
  assert.equal(
    HUMAN_SCENARIOS.three_banners_budget_one_experiment.victoryRule.kind,
    HUMAN_SCENARIOS.three_banners_border_war.victoryRule.kind,
  );
});

check('SCENARIO_24_BUDGET_ONE_FORCES_ONE_FACTION_LEVEL_COMMAND_CHOICE', () => {
  for (const factionId of ['kingdom', 'empire', 'league'] as FactionId[]) {
    const world = createHumanScenarioWorld('three_banners_budget_one_experiment', 42);
    world.activeFactionIndex = world.factionOrder.indexOf(factionId);
    validateRegionalWorldState(world);

    const session: HumanPlaySession = {
      world,
      playerFactionId: factionId,
      rotateFactionOrderEachRound: true,
      scenarioId: 'three_banners_budget_one_experiment',
    };
    const opening = listHumanLegalCommands(session);
    const actionableForceIds = [...new Set(opening.map(command => command.forceId))];
    assert.equal(actionableForceIds.length, 2);

    const homeTerritoryId = PROTOTYPE_HOME_TERRITORIES[factionId];
    const chosen = opening.find(
      command => command.kind === 'REDEPLOY' && command.targetTerritoryId === homeTerritoryId,
    );
    assert.ok(chosen);
    const otherForceId = actionableForceIds.find(forceId => forceId !== chosen.forceId);
    assert.ok(otherForceId);
    assert.equal(world.forces[otherForceId].actedThisRound, false);

    executeHumanCommand(session, chosen);

    assert.equal(world.factions[factionId].commandBudget, 0);
    assert.equal(world.forces[otherForceId].actedThisRound, false);
    assert.equal(listHumanLegalCommands(session).length, 0);

    const restored = deserializeRegionalWorldState(serializeRegionalWorldState(world));
    assert.equal(restored.factions[factionId].commandBudget, 0);
    assert.equal(restored.factions[factionId].maxCommandBudget, 1);

    const roundBefore = restored.round;
    while (restored.round === roundBefore) {
      advanceFactionPhase(restored, { rotateFactionOrderOnNewRound: true });
    }

    for (const restoredFactionId of restored.factionOrder) {
      assert.equal(restored.factions[restoredFactionId].commandBudget, 1);
      assert.equal(restored.factions[restoredFactionId].maxCommandBudget, 1);
    }
    assert.equal(Object.values(restored.forces).every(force => !force.actedThisRound), true);
  }
});

const passed = tests.filter(test => test.passed).length;
for (const test of tests) {
  console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
}
console.log(`\nScenario validation: ${passed}/${tests.length} PASS`);
if (passed !== tests.length) process.exitCode = 1;
