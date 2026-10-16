import assert from 'node:assert/strict';
import {
  attackForce, buildHumanPublicDevelopments, canonicalSerializeRegionalWorldState, createFirstRegionalWorld,
  createHumanPlaySession, deserializeRegionalWorldState, executeHumanCommand,
  executeProposedCommand, serializeRegionalWorldState, validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { ProposedCommand } from '../src/regional/index.ts';

const proposal: ProposedCommand = {
  id: 'battle-observation-fixture', factionId: 'kingdom', commanderId: 'kingdom_vanguard_commander',
  forceId: 'kingdom_vanguard', kind: 'ATTACK', targetTerritoryId: 'empire_home',
  proposedAtRound: 1, priorityBand: 'high', rationale: 'fixture_direct_contact',
};
let failures = 0;
let count = 0;
function check(id: string, test: () => void): void {
  count += 1;
  try { test(); console.log(`PASS ${id}`); }
  catch (error) { failures += 1; console.error(`FAIL ${id}`, error); }
}

check('BOBS_01_HUMAN_AND_AI_ATTACK_OBSERVE_SAME_TARGET', () => {
  const human = createHumanPlaySession(42);
  const ai = createFirstRegionalWorld(42);
  executeHumanCommand(human, { kind: 'ATTACK', forceId: 'kingdom_vanguard', targetTerritoryId: 'empire_home' });
  executeProposedCommand(ai, proposal);
  assert.deepEqual(ai.knowledge.kingdom.enemyForceReports.empire_guard,
    human.world.knowledge.kingdom.enemyForceReports.empire_guard);
  assert.equal(ai.knowledge.kingdom.enemyForceReports.empire_guard.observedAtRound, 1);
});

check('BOBS_02_DEFENDER_OBSERVES_SURVIVING_FRONT_ATTACKER', () => {
  const world = createFirstRegionalWorld(42);
  attackForce(world, 'kingdom_vanguard', 'empire_home');
  assert.deepEqual(world.knowledge.empire.enemyForceReports.kingdom_vanguard, {
    forceId: 'kingdom_vanguard', believedTerritoryId: 'empire_home',
    estimatedStrength: 4500, believedStatus: 'ready', observedAtRound: 1,
  });
});

check('BOBS_03_UNINVOLVED_FACTION_AND_REMOTE_FORCES_UNCHANGED', () => {
  const world = createFirstRegionalWorld(42);
  const league = structuredClone(world.knowledge.league);
  const remoteEnemy = structuredClone(world.knowledge.kingdom.enemyForceReports.empire_vanguard);
  const remoteOwn = structuredClone(world.knowledge.empire.enemyForceReports.kingdom_guard);
  attackForce(world, 'kingdom_vanguard', 'empire_home');
  assert.deepEqual(world.knowledge.league, league);
  assert.deepEqual(world.knowledge.kingdom.enemyForceReports.empire_vanguard, remoteEnemy);
  assert.deepEqual(world.knowledge.empire.enemyForceReports.kingdom_guard, remoteOwn);
});

check('BOBS_04_SAVE_RESTORE_EXACT_ATTACK_CONTINUATION', () => {
  const world = createFirstRegionalWorld(77);
  const restored = deserializeRegionalWorldState(serializeRegionalWorldState(world));
  attackForce(world, 'kingdom_vanguard', 'empire_home');
  attackForce(restored, 'kingdom_vanguard', 'empire_home');
  assert.equal(canonicalSerializeRegionalWorldState(world), canonicalSerializeRegionalWorldState(restored));
  assert.equal(world.knowledge.empire.enemyForceReports.kingdom_vanguard.observedAtRound, 1);
});

check('BOBS_05_REJECTED_ATTACK_PRESERVES_ALL_STATE_AND_KNOWLEDGE', () => {
  const world = createFirstRegionalWorld(42);
  world.forces.kingdom_vanguard.actedThisRound = true;
  const before = canonicalSerializeRegionalWorldState(world);
  assert.throws(() => attackForce(world, 'kingdom_vanguard', 'empire_home'), /acted/);
  assert.equal(canonicalSerializeRegionalWorldState(world), before);
});

check('BOBS_06_COUNTERATTACK_ROUTE_STATUS_FOLLOWS_HISTORY_CAUSE_CHAIN', () => {
  const session = createHumanPlaySession(42, 'empire');
  const world = session.world;
  world.activeFactionIndex = world.factionOrder.indexOf('empire');
  world.forces.kingdom_vanguard.territoryId = 'empire_home';
  world.forces.kingdom_vanguard.strength = 1000;
  world.forces.empire_guard.strength = 9000;
  world.territories.empire_home.activeFront = {
    attackerFactionId: 'kingdom',
    attackerForceId: 'kingdom_vanguard',
    depth: 1,
    entryTerritoryId: 'kingdom_frontier',
  };
  validateRegionalWorldState(world);

  const historyStartIndex = world.history.length;
  const resolved = attackForce(world, 'empire_guard', 'empire_home');
  assert.ok('battle' in resolved && resolved.battle.winner === 'attacker');
  assert.equal(world.forces.kingdom_vanguard.status, 'routed');
  const battleHistory = world.history.find(item => item.id === ('historyId' in resolved ? resolved.historyId : ''));
  const counteradvance = world.history.find(item =>
    item.kind === 'front_counteradvanced' && item.causedBy === battleHistory?.id
  );
  const routed = world.history.find(item =>
    item.kind === 'force_routed' && item.causedBy === counteradvance?.id
  );
  assert.ok(battleHistory && counteradvance && routed, 'counterattack consequence chain must remain attributable to battle');
  const battle = buildHumanPublicDevelopments(session, historyStartIndex)
    .find(item => item.kind === 'own_battle');
  assert.ok(battle && battle.kind === 'own_battle');
  assert.equal(battle.opponentForceId, 'kingdom_vanguard');
  assert.equal(battle.opponentStatusAfter, 'routed');
});

console.log(`Battle observation regression: ${count - failures}/${count} PASS`);
if (failures) process.exitCode = 1;
