import assert from 'node:assert/strict';
import {
  advanceFactionPhase,
  attackForce,
  canonicalSerializeRegionalWorldState,
  createHumanScenarioWorld,
  createSunkenThreeGatesCandidateWorld,
  deserializeRegionalWorldState,
  HUMAN_SCENARIOS,
  listHumanLegalCommands,
  serializeRegionalWorldState,
  SUNKEN_THREE_GATES_GATE_PAIRS,
  SUNKEN_THREE_GATES_HOME_TERRITORIES,
  SUNKEN_THREE_GATES_REQUIRED_GATES,
  SUNKEN_THREE_GATES_REQUIRED_TERRITORIES,
  runSunkenThreeGatesAiPhase,
  sunkenThreeGatesAiContext,
  sunkenThreeGatesGateController,
  sunkenThreeGatesWinner,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type {
  FactionId,
  HumanPlaySession,
  TerritoryId,
} from '../src/regional/index.ts';

let passed = 0;
const check = (label: string, run: () => void): void => {
  run();
  passed += 1;
  console.log(`PASS STG_${String(passed).padStart(2, '0')} ${label}`);
};

const factionIds: FactionId[] = ['kingdom', 'empire', 'league'];

check('world validates as an isolated 9-territory 3+3+3 candidate', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  validateRegionalWorldState(world);
  assert.equal(Object.keys(world.territories).length, 9);
  for (const factionId of factionIds) {
    assert.equal(
      Object.values(world.territories)
        .filter(territory => territory.ownerFactionId === factionId).length,
      3,
    );
  }
});

check('split-gate ring keeps the exact audited adjacency cycle', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  const cycle: readonly [TerritoryId, TerritoryId][] = [
    ['kingdom_home', 'kingdom_frontier'],
    ['kingdom_frontier', 'empire_kingdom_frontier'],
    ['empire_kingdom_frontier', 'empire_home'],
    ['empire_home', 'empire_frontier'],
    ['empire_frontier', 'league_empire_frontier'],
    ['league_empire_frontier', 'league_home'],
    ['league_home', 'league_frontier'],
    ['league_frontier', 'kingdom_league_frontier'],
    ['kingdom_league_frontier', 'kingdom_home'],
  ];
  for (const [a, b] of cycle) {
    assert.ok(world.territories[a].adjacentTerritoryIds.includes(b), `${a} -> ${b}`);
    assert.ok(world.territories[b].adjacentTerritoryIds.includes(a), `${b} -> ${a}`);
  }
});

check('all six gate halves are two-control-point defense-zero fronts', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  const gateTerritoryIds = [...new Set(Object.values(SUNKEN_THREE_GATES_GATE_PAIRS).flat())];
  assert.equal(gateTerritoryIds.length, 6);
  for (const territoryId of gateTerritoryIds) {
    const territory = world.territories[territoryId];
    assert.equal(territory.controlPoints.length, 2);
    assert.equal(territory.defense, 0);
    assert.ok(territory.controlPoints.every(point => point.kind === 'fort'));
  }
  for (const factionId of factionIds) {
    assert.equal(SUNKEN_THREE_GATES_REQUIRED_GATES[factionId].length, 2);
    assert.equal(SUNKEN_THREE_GATES_REQUIRED_TERRITORIES[factionId].length, 4);
  }
});

check('homes retain two control points and defense 0.1', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  for (const territoryId of Object.values(SUNKEN_THREE_GATES_HOME_TERRITORIES)) {
    const territory = world.territories[territoryId];
    assert.equal(territory.controlPoints.length, 2);
    assert.equal(territory.defense, 0.1);
  }
});

check('opening force placement preserves the paper-audited strength cycle', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  const expected: Record<string, [TerritoryId, number]> = {
    kingdom_vanguard: ['kingdom_frontier', 6000],
    kingdom_guard: ['kingdom_league_frontier', 4500],
    empire_guard: ['empire_kingdom_frontier', 4700],
    empire_vanguard: ['empire_frontier', 5800],
    league_vanguard: ['league_empire_frontier', 5400],
    league_guard: ['league_frontier', 4800],
  };
  for (const [forceId, [territoryId, strength]] of Object.entries(expected)) {
    assert.equal(world.forces[forceId].territoryId, territoryId);
    assert.equal(world.forces[forceId].strength, strength);
  }
  for (const homeTerritoryId of Object.values(SUNKEN_THREE_GATES_HOME_TERRITORIES)) {
    assert.equal(
      Object.values(world.forces).some(force => force.territoryId === homeTerritoryId),
      false,
    );
  }
});

check('initial enemy reports match the swapped split-gate deployment', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  for (const [viewerFactionId, knowledge] of Object.entries(world.knowledge)) {
    for (const report of Object.values(knowledge.enemyForceReports)) {
      const force = world.forces[report.forceId];
      assert.notEqual(force.factionId, viewerFactionId);
      assert.equal(report.believedTerritoryId, force.territoryId);
      assert.equal(report.observedAtRound, 0);
    }
  }
});

check('same seed is canonically deterministic and survives world serialization', () => {
  const a = createSunkenThreeGatesCandidateWorld(5150);
  const b = createSunkenThreeGatesCandidateWorld(5150);
  assert.equal(
    canonicalSerializeRegionalWorldState(a),
    canonicalSerializeRegionalWorldState(b),
  );
  const restored = deserializeRegionalWorldState(serializeRegionalWorldState(a));
  assert.equal(
    canonicalSerializeRegionalWorldState(restored),
    canonicalSerializeRegionalWorldState(a),
  );
});

check('each faction opens with attack access to both rival gate directions', () => {
  const expectedTargets: Record<FactionId, TerritoryId[]> = {
    kingdom: ['empire_kingdom_frontier', 'league_frontier'],
    empire: ['kingdom_frontier', 'league_empire_frontier'],
    league: ['empire_frontier', 'kingdom_league_frontier'],
  };
  for (const factionId of factionIds) {
    const world = createSunkenThreeGatesCandidateWorld(42);
    world.activeFactionIndex = world.factionOrder.indexOf(factionId);
    const session: HumanPlaySession = {
      world,
      playerFactionId: factionId,
      rotateFactionOrderEachRound: true,
    };
    const attackTargets = [...new Set(
      listHumanLegalCommands(session)
        .filter(command => command.kind === 'ATTACK')
        .map(command => command.targetTerritoryId),
    )].sort();
    assert.deepEqual(attackTargets, [...expectedTargets[factionId]].sort());
  }
});

check('first winning attack on a two-CP gate half creates a front instead of instant capture', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  const targetTerritoryId: TerritoryId = 'empire_kingdom_frontier';
  const previousOwner = world.territories[targetTerritoryId].ownerFactionId;

  const result = attackForce(world, 'kingdom_vanguard', targetTerritoryId);

  assert.equal('consequence' in result, true);
  if (!('consequence' in result)) throw new Error('expected defended battle result');
  assert.equal(result.battle.winner, 'attacker');
  assert.equal(result.consequence, 'front_created');
  assert.equal(world.territories[targetTerritoryId].ownerFactionId, previousOwner);
  assert.equal(world.territories[targetTerritoryId].activeFront?.attackerFactionId, 'kingdom');
  assert.equal(world.territories[targetTerritoryId].activeFront?.attackerForceId, 'kingdom_vanguard');
  assert.equal(world.territories[targetTerritoryId].activeFront?.depth, 1);
  assert.equal(world.forces.kingdom_vanguard.territoryId, targetTerritoryId);
});

check('two-gate victory needs a second player phase after both first breakthroughs', () => {
  const world = createSunkenThreeGatesCandidateWorld(42);
  const decisive = { attackerMultiplier: 2, defenderMultiplier: 1 };

  const grayFirst = attackForce(
    world,
    'kingdom_vanguard',
    'empire_kingdom_frontier',
    decisive,
  );
  const blackFirst = attackForce(
    world,
    'kingdom_guard',
    'league_frontier',
    decisive,
  );

  assert.ok('consequence' in grayFirst && grayFirst.consequence === 'front_created');
  assert.ok('consequence' in blackFirst && blackFirst.consequence === 'front_created');
  assert.equal(sunkenThreeGatesWinner(world), undefined);
  assert.equal(world.territories.empire_kingdom_frontier.ownerFactionId, 'empire');
  assert.equal(world.territories.league_frontier.ownerFactionId, 'league');

  advanceFactionPhase(world, { rotateFactionOrderOnNewRound: false });
  advanceFactionPhase(world, { rotateFactionOrderOnNewRound: false });
  advanceFactionPhase(world, { rotateFactionOrderOnNewRound: false });

  assert.equal(world.round, 2);
  assert.equal(world.activeFactionIndex, 0);
  assert.equal(world.factions.kingdom.commandBudget, 2);
  assert.equal(world.forces.kingdom_vanguard.actedThisRound, false);
  assert.equal(world.forces.kingdom_guard.actedThisRound, false);

  const graySecond = attackForce(
    world,
    'kingdom_vanguard',
    'empire_kingdom_frontier',
    decisive,
  );
  const blackSecond = attackForce(
    world,
    'kingdom_guard',
    'league_frontier',
    decisive,
  );

  assert.ok('consequence' in graySecond && graySecond.consequence === 'territory_captured');
  assert.ok('consequence' in blackSecond && blackSecond.consequence === 'territory_captured');
  assert.equal(world.territories.empire_kingdom_frontier.ownerFactionId, 'kingdom');
  assert.equal(world.territories.league_frontier.ownerFactionId, 'kingdom');
  assert.equal(sunkenThreeGatesWinner(world), 'kingdom');
});

check('two-gate victory requires all four uncontested gate-half territories', () => {
  const initial = createSunkenThreeGatesCandidateWorld(42);
  assert.equal(sunkenThreeGatesWinner(initial), undefined);
  assert.equal(sunkenThreeGatesGateController(initial, 'gray'), undefined);
  assert.equal(sunkenThreeGatesGateController(initial, 'bronze'), undefined);
  assert.equal(sunkenThreeGatesGateController(initial, 'blackwater'), undefined);

  for (const factionId of factionIds) {
    const world = createSunkenThreeGatesCandidateWorld(42);
    const required = SUNKEN_THREE_GATES_REQUIRED_TERRITORIES[factionId];
    for (const territoryId of required) {
      world.territories[territoryId].ownerFactionId = factionId;
    }
    for (const gateId of SUNKEN_THREE_GATES_REQUIRED_GATES[factionId]) {
      assert.equal(sunkenThreeGatesGateController(world, gateId), factionId);
    }
    assert.equal(sunkenThreeGatesWinner(world), factionId);

    const missingOne = createSunkenThreeGatesCandidateWorld(42);
    for (const territoryId of required) {
      missingOne.territories[territoryId].ownerFactionId = factionId;
    }
    const removed = required[required.length - 1];
    missingOne.territories[removed].ownerFactionId =
      factionIds.find(candidate => candidate !== factionId)!;
    assert.notEqual(sunkenThreeGatesWinner(missingOne), factionId);
  }

  const contested = createSunkenThreeGatesCandidateWorld(42);
  contested.activeFactionIndex = contested.factionOrder.indexOf('empire');
  const breach = attackForce(
    contested,
    'empire_guard',
    'kingdom_frontier',
    { attackerMultiplier: 2, defenderMultiplier: 1 },
  );
  assert.ok('consequence' in breach && breach.consequence === 'front_created');

  contested.territories.empire_kingdom_frontier.ownerFactionId = 'kingdom';
  contested.territories.league_frontier.ownerFactionId = 'kingdom';
  contested.forces.league_guard.territoryId = 'league_home';
  validateRegionalWorldState(contested);

  assert.equal(
    SUNKEN_THREE_GATES_REQUIRED_TERRITORIES.kingdom.every(
      territoryId => contested.territories[territoryId].ownerFactionId === 'kingdom',
    ),
    true,
  );
  assert.equal(contested.territories.kingdom_frontier.activeFront?.attackerFactionId, 'empire');
  assert.equal(sunkenThreeGatesGateController(contested, 'gray'), undefined);
  assert.equal(sunkenThreeGatesWinner(contested), undefined);
});

check('AI context targets only required gate halves that are not securely controlled', () => {
  const expectedOpeningTargets: Record<FactionId, TerritoryId[]> = {
    kingdom: ['empire_kingdom_frontier', 'league_frontier'],
    empire: ['kingdom_frontier', 'league_empire_frontier'],
    league: ['empire_frontier', 'kingdom_league_frontier'],
  };
  for (const factionId of factionIds) {
    const world = createSunkenThreeGatesCandidateWorld(42);
    const context = sunkenThreeGatesAiContext(world, factionId);
    assert.equal(context.victoryTerritoryThreshold, null);
    assert.deepEqual(
      [...(context.objectiveTerritoryIds ?? [])].sort(),
      [...expectedOpeningTargets[factionId]].sort(),
    );
  }

  const breached = createSunkenThreeGatesCandidateWorld(42);
  breached.activeFactionIndex = breached.factionOrder.indexOf('empire');
  const breach = attackForce(
    breached,
    'empire_guard',
    'kingdom_frontier',
    { attackerMultiplier: 2, defenderMultiplier: 1 },
  );
  assert.ok('consequence' in breach && breach.consequence === 'front_created');
  const kingdomContext = sunkenThreeGatesAiContext(breached, 'kingdom');
  assert.ok(kingdomContext.objectiveTerritoryIds?.includes('kingdom_frontier'));
});

check('candidate remains headless and does not register in graphical HUMAN_SCENARIOS', () => {
  assert.equal(Object.hasOwn(HUMAN_SCENARIOS, 'sunken_three_gates'), false);
});

check('existing standard scenario remains one-CP frontier and unchanged by candidate creation', () => {
  createSunkenThreeGatesCandidateWorld(42);
  const standard = createHumanScenarioWorld('three_banners_border_war', 42);
  for (const territoryId of [
    'kingdom_frontier',
    'kingdom_league_frontier',
    'empire_frontier',
    'empire_kingdom_frontier',
    'league_frontier',
    'league_empire_frontier',
  ] as TerritoryId[]) {
    assert.equal(standard.territories[territoryId].controlPoints.length, 1);
  }
  assert.equal(standard.territories.kingdom_home.name, '왕도령');
});

check('candidate AI runs multi-round legally and deterministically with real front movement', () => {
  const simulate = (seed: number) => {
    const world = createSunkenThreeGatesCandidateWorld(seed);
    const trace: string[] = [];
    let winnerFactionId: FactionId | undefined;

    while (world.round <= 6 && !winnerFactionId) {
      const factionId = world.factionOrder[world.activeFactionIndex];
      const result = runSunkenThreeGatesAiPhase(world);
      for (const proposal of result.proposals) {
        trace.push([
          world.round,
          factionId,
          proposal.forceId,
          proposal.kind,
          proposal.targetTerritoryId ?? 'none',
          proposal.priorityBand,
          proposal.rationale,
        ].join('|'));
      }
      winnerFactionId = result.winnerFactionId;
      if (!winnerFactionId) {
        advanceFactionPhase(world, { rotateFactionOrderOnNewRound: true });
      }
      validateRegionalWorldState(world);
    }

    return {
      world,
      trace,
      winnerFactionId,
      battleCount: world.history.filter(entry => entry.kind === 'battle_resolved').length,
      frontAdvanceCount: world.history.filter(entry =>
        entry.kind === 'front_advanced' || entry.kind === 'front_advanced_unopposed'
      ).length,
    };
  };

  const a = simulate(73);
  const b = simulate(73);

  assert.ok(a.trace.length > 0);
  assert.ok(a.battleCount > 0);
  assert.ok(a.frontAdvanceCount > 0);
  assert.deepEqual(a.trace, b.trace);
  assert.equal(a.winnerFactionId, b.winnerFactionId);
  assert.equal(a.battleCount, b.battleCount);
  assert.equal(a.frontAdvanceCount, b.frontAdvanceCount);
  assert.equal(
    canonicalSerializeRegionalWorldState(a.world),
    canonicalSerializeRegionalWorldState(b.world),
  );
});

console.log(`Sunken Three Gates headless validation: ${passed}/${passed} PASS`);
