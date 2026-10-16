import assert from 'node:assert/strict';
import {
  buildHumanPlayView,
  createHumanPlaySession,
} from '../src/regional/index.ts';
import type { HumanPublicDevelopment } from '../src/regional/index.ts';
import { buildStrategicReactions } from '../src/graphics/strategic-reactions.ts';

let passed = 0;
const check = (label: string, run: () => void) => {
  run();
  passed += 1;
  console.log(`PASS ${passed}: ${label}`);
};

const baseView = () => buildHumanPlayView(createHumanPlaySession(42, 'kingdom'));

check('AI territory capture produces named faction reaction', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 2, territoryId: 'league_home',
    previousOwnerFactionId: 'league', newOwnerFactionId: 'empire',
  }];
  const reaction = buildStrategicReactions(developments, view)
    .find(candidate => candidate.factionId === 'empire');
  assert.ok(reaction);
  assert.equal(reaction.factionId, 'empire');
  assert.equal(reaction.speakerId, 'empire_guard_commander');
  assert.equal(reaction.territoryId, 'league_home');
  assert.equal(reaction.kind, 'rival_home_captured');
});

check('player capture uses the publicly known actual capturing commander', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 2, territoryId: 'empire_home',
    previousOwnerFactionId: 'empire', newOwnerFactionId: 'kingdom',
    capturingForceId: 'kingdom_vanguard',
  }];
  const reaction = buildStrategicReactions(developments, view)
    .find(candidate => candidate.factionId === 'kingdom');
  assert.ok(reaction);
  assert.equal(reaction.speakerId, 'kingdom_vanguard_commander');
});

check('own routed force produces commander reaction', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'own_force_routed', round: 3, ownForceId: 'kingdom_guard', toTerritoryId: 'kingdom_home',
  }];
  const [reaction] = buildStrategicReactions(developments, view);
  assert.equal(reaction.kind, 'commander_routed');
  assert.equal(reaction.speakerId, 'kingdom_guard_commander');
});

check('observed enemy route produces opponent commander reaction', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'own_battle', round: 3, territoryId: 'empire_home', ownForceId: 'kingdom_vanguard',
    result: 'won', ownRole: 'attacker', opponentFactionId: 'empire', opponentForceId: 'empire_guard',
    opponentEstimatedStrengthBefore: 4500, opponentEstimatedStrengthAfter: 3000,
    opponentStatusAfter: 'routed', ownStrengthBefore: 6000, ownStrengthAfter: 4800,
  }];
  const [reaction] = buildStrategicReactions(developments, view);
  assert.equal(reaction.factionId, 'empire');
  assert.equal(reaction.speakerId, 'empire_guard_commander');
  assert.equal(reaction.kind, 'commander_routed');
});

check('capture into three territories preserves near-victory among highest-priority reactions', () => {
  const view = baseView();
  view.territories.find(territory => territory.id === 'empire_home')!.ownerFactionId = 'kingdom';
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 4, territoryId: 'empire_home',
    previousOwnerFactionId: 'empire', newOwnerFactionId: 'kingdom',
  }];
  const reactions = buildStrategicReactions(developments, view, 'broken_balance');
  const nearVictory = reactions.find(reaction => reaction.kind === 'near_victory');
  assert.ok(nearVictory);
  assert.equal(nearVictory.factionId, 'kingdom');
  assert.ok(
    reactions.some(reaction => reaction.kind === 'one_territory_left' && reaction.factionId === 'empire'),
    'the same capture should also surface the losing faction reaching its last territory',
  );
});

check('standard campaign does not treat three territories as near victory', () => {
  const view = baseView();
  view.territories.find(territory => territory.id === 'empire_frontier')!.ownerFactionId = 'kingdom';
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 4, territoryId: 'empire_frontier',
    previousOwnerFactionId: 'empire', newOwnerFactionId: 'kingdom',
  }];
  const reactions = buildStrategicReactions(developments, view, 'three_banners_border_war');
  assert.equal(reactions.some(reaction => reaction.kind === 'near_victory'), false);
});

check('home breach creates defender reaction from public front change', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'front_changed', round: 2, territoryId: 'kingdom_home',
    attackerFactionId: 'league', depth: 1, direction: 'advanced',
  }];
  const reactions = buildStrategicReactions(developments, view);
  const reaction = reactions.find(candidate => candidate.kind === 'home_breached');
  assert.ok(reaction);
  assert.equal(reaction.factionId, 'kingdom');
  assert.equal(reaction.speakerId, 'kingdom_guard_commander');
});

check('home capture shows losing home reaction and winning milestone', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 3, territoryId: 'kingdom_home',
    previousOwnerFactionId: 'kingdom', newOwnerFactionId: 'league',
  }];
  const reactions = buildStrategicReactions(developments, view);
  assert.ok(reactions.some(reaction => reaction.kind === 'home_lost' && reaction.factionId === 'kingdom'));
  assert.ok(reactions.some(reaction => reaction.kind === 'rival_home_captured' && reaction.factionId === 'league'));
});

check('two simultaneous enemy fronts create one faction pressure reaction', () => {
  const view = baseView();
  view.territories.find(territory => territory.id === 'kingdom_home')!.activeFront = {
    attackerFactionId: 'league', depth: 1, totalControlPoints: 2,
  };
  view.territories.find(territory => territory.id === 'kingdom_frontier')!.activeFront = {
    attackerFactionId: 'empire', depth: 1, totalControlPoints: 1,
  };
  const developments: HumanPublicDevelopment[] = [{
    kind: 'front_changed', round: 3, territoryId: 'kingdom_frontier',
    attackerFactionId: 'empire', depth: 1, direction: 'advanced',
  }];
  const reactions = buildStrategicReactions(developments, view);
  assert.ok(reactions.some(reaction => reaction.kind === 'two_front_pressure' && reaction.factionId === 'kingdom'));
});

check('reaction DTO contains no combat hidden truth fields', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 2, territoryId: 'league_home',
    previousOwnerFactionId: 'league', newOwnerFactionId: 'empire',
  }];
  const serialized = JSON.stringify(buildStrategicReactions(developments, view));
  for (const forbidden of ['doctrine', 'strength', 'powerRatio', 'battleTactics', 'intent']) {
    assert.equal(serialized.includes(forbidden), false, `reaction leaked ${forbidden}`);
  }
});

check('same public input produces same reactions', () => {
  const view = baseView();
  const developments: HumanPublicDevelopment[] = [{
    kind: 'territory_captured', round: 2, territoryId: 'league_home',
    previousOwnerFactionId: 'league', newOwnerFactionId: 'empire',
  }];
  const viewBefore = structuredClone(view);
  const developmentsBefore = structuredClone(developments);
  assert.deepEqual(buildStrategicReactions(developments, view), buildStrategicReactions(developments, view));
  assert.deepEqual(view, viewBefore);
  assert.deepEqual(developments, developmentsBefore);
});

console.log(`Strategic reaction validation PASS: ${passed} checks.`);
