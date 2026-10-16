import assert from 'node:assert/strict';
import {
  PROTOTYPE_COMMANDER_TACTICS,
  PROTOTYPE_STRATEGISTS,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  chooseDoctrineStrategy,
  chooseDoctrineTactic,
  createHumanPlaySession,
  createTacticalBattleState,
  endHumanPlayerPhase,
  executeHumanCommand,
  finalizeTacticalBattle,
  listHumanLegalCommands,
  maybeResolveEncounter,
  resolveBattle,
  resolveTacticalClash,
  tacticMatchupEdge,
} from '../src/regional/index.ts';
import type {
  BattleInput,
  TacticalBattleSpec,
} from '../src/regional/index.ts';

const spec = (): TacticalBattleSpec => ({
  seed: 73,
  attacker: {
    factionId: 'kingdom',
    commanderId: 'kingdom_vanguard_commander',
    doctrine: 'aggressive',
    commander: PROTOTYPE_COMMANDER_TACTICS.kingdom_vanguard_commander,
    strategist: PROTOTYPE_STRATEGISTS.kingdom,
    strategy: 'frontal_pressure',
  },
  defender: {
    factionId: 'empire',
    commanderId: 'empire_guard_commander',
    doctrine: 'cautious',
    commander: PROTOTYPE_COMMANDER_TACTICS.empire_guard_commander,
    strategist: PROTOTYPE_STRATEGISTS.empire,
    strategy: 'feigned_counter',
  },
});

const battleInput: BattleInput = {
  attackerForceId: 'kingdom_vanguard',
  defenderForceId: 'empire_guard',
  attackerFactionId: 'kingdom',
  defenderFactionId: 'empire',
  attackerStrength: 5500,
  defenderStrength: 5000,
  territoryId: 'empire_home',
  territoryDefense: 0.1,
  territoryOwnerFactionId: 'empire',
  controlPointKind: 'fort',
};

const run = () => {
  assert.equal(tacticMatchupEdge('assault', 'maneuver'), 1);
  assert.equal(tacticMatchupEdge('maneuver', 'formation'), 1);
  assert.equal(tacticMatchupEdge('formation', 'assault'), 1);
  assert.equal(tacticMatchupEdge('assault', 'formation'), -1);
  assert.equal(tacticMatchupEdge('assault', 'assault'), 0);

  let state = createTacticalBattleState(spec());
  state = resolveTacticalClash(state, 'assault', 'maneuver');
  state = resolveTacticalClash(state, 'maneuver', 'formation');
  state = maybeResolveEncounter(state);
  state = resolveTacticalClash(state, 'formation', 'assault');
  state = maybeResolveEncounter(state);
  const outcome = finalizeTacticalBattle(state);

  assert.equal(outcome.state.clashes.length, 3);
  assert.ok(outcome.attackerPowerMultiplier >= 0.88 && outcome.attackerPowerMultiplier <= 1.12);
  assert.ok(outcome.defenderPowerMultiplier >= 0.91 && outcome.defenderPowerMultiplier <= 1.09);

  let repeat = createTacticalBattleState(spec());
  repeat = resolveTacticalClash(repeat, 'assault', 'maneuver');
  repeat = resolveTacticalClash(repeat, 'maneuver', 'formation');
  repeat = maybeResolveEncounter(repeat);
  repeat = resolveTacticalClash(repeat, 'formation', 'assault');
  repeat = maybeResolveEncounter(repeat);
  const repeatOutcome = finalizeTacticalBattle(repeat);
  assert.deepEqual(repeatOutcome, outcome);

  const baseline = resolveBattle(battleInput);
  const tactical = resolveBattle(battleInput, {
    attackerMultiplier: outcome.attackerPowerMultiplier,
    defenderMultiplier: outcome.defenderPowerMultiplier,
  });
  assert.equal(baseline.attackerTacticalMultiplier, 1);
  assert.equal(baseline.defenderTacticalMultiplier, 1);
  assert.equal(tactical.attackerTacticalMultiplier, outcome.attackerPowerMultiplier);
  assert.equal(tactical.defenderTacticalMultiplier, outcome.defenderPowerMultiplier);
  if (outcome.state.momentum > 0) assert.ok(tactical.powerRatio > baseline.powerRatio);
  if (outcome.state.momentum < 0) assert.ok(tactical.powerRatio < baseline.powerRatio);

  const strategyA = chooseDoctrineStrategy('aggressive', 99, 'enemy');
  const strategyB = chooseDoctrineStrategy('aggressive', 99, 'enemy');
  assert.equal(strategyA, strategyB);
  const tacticA = chooseDoctrineTactic('cautious', 2, 99, 'enemy', -5);
  const tacticB = chooseDoctrineTactic('cautious', 2, 99, 'enemy', -5);
  assert.equal(tacticA, tacticB);

  assert.throws(() => finalizeTacticalBattle(createTacticalBattleState(spec())), /three clashes/);

  const baselineSession = createHumanPlaySession(42, 'kingdom');
  const tacticalSession = createHumanPlaySession(42, 'kingdom');
  executeHumanCommand(baselineSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  const tacticalWorldBeforeContact = JSON.stringify(tacticalSession.world);
  const contact = beginHumanBattleContact(tacticalSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  assert.equal(contact.kind, 'battle_contact');
  if (contact.kind !== 'battle_contact') throw new Error('expected battle contact');
  assert.equal(contact.attackerCommanderId, 'kingdom_vanguard_commander');
  assert.equal(contact.attackerStatus, 'ready');
  assert.equal(contact.defenderForceId, 'empire_guard');
  assert.equal(contact.defenderCommanderId, 'empire_guard_commander');
  assert.equal(contact.defenderFactionId, 'empire');
  assert.equal(contact.defenderStatus, 'ready');
  assert.equal(JSON.stringify(tacticalSession.world), tacticalWorldBeforeContact);
  assert.deepEqual(listHumanLegalCommands(tacticalSession), []);

  const missingProfileSession = createHumanPlaySession(42, 'kingdom');
  const originalDefenderCommanderId = missingProfileSession.world.forces.empire_guard.commanderId;
  missingProfileSession.world.forces.empire_guard.commanderId = 'missing_profile_commander';
  const missingProfileBefore = JSON.stringify(missingProfileSession.world);
  assert.throws(() => beginHumanBattleContact(missingProfileSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  }), /tactical profile for defender commander/);
  assert.equal(missingProfileSession.pendingBattleContact, undefined);
  assert.equal(JSON.stringify(missingProfileSession.world), missingProfileBefore);
  missingProfileSession.world.forces.empire_guard.commanderId = originalDefenderCommanderId;
  executeHumanCommand(tacticalSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  });
  const baselineHistory = baselineSession.world.history.find(entry => entry.kind === 'battle_resolved');
  const tacticalHistory = tacticalSession.world.history.find(entry => entry.kind === 'battle_resolved');
  assert.equal(baselineHistory?.data?.attackerTacticalMultiplier, undefined);
  assert.equal(baselineHistory?.data?.defenderTacticalMultiplier, undefined);
  assert.equal(typeof tacticalHistory?.data?.attackerTacticalMultiplier, 'number');
  assert.equal(typeof tacticalHistory?.data?.defenderTacticalMultiplier, 'number');
  assert.notEqual(
    `${tacticalHistory?.data?.attackerTacticalMultiplier}/${tacticalHistory?.data?.defenderTacticalMultiplier}`,
    '1/1',
  );
  assert.equal(tacticalSession.pendingBattleContact, undefined);

  const directTacticalSession = createHumanPlaySession(42, 'kingdom');
  const directBefore = JSON.stringify(directTacticalSession.world);
  assert.throws(() => executeHumanCommand(directTacticalSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  }), /committed battle contact/);
  assert.equal(JSON.stringify(directTacticalSession.world), directBefore);

  const pendingOtherCommandSession = createHumanPlaySession(42, 'kingdom');
  beginHumanBattleContact(pendingOtherCommandSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  const pendingOtherWorldBefore = JSON.stringify(pendingOtherCommandSession.world);
  assert.throws(() => executeHumanCommand(pendingOtherCommandSession, {
    kind: 'SCOUT',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  }), /pending battle contact must be resolved/);
  assert.equal(JSON.stringify(pendingOtherCommandSession.world), pendingOtherWorldBefore);
  assert.ok(pendingOtherCommandSession.pendingBattleContact);

  const pendingEndTurnSession = createHumanPlaySession(42, 'kingdom');
  beginHumanBattleContact(pendingEndTurnSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  const pendingEndTurnBefore = JSON.stringify(pendingEndTurnSession.world);
  assert.throws(() => endHumanPlayerPhase(pendingEndTurnSession), /pending battle contact must be resolved/);
  assert.equal(JSON.stringify(pendingEndTurnSession.world), pendingEndTurnBefore);

  const pendingAdvanceSession = createHumanPlaySession(42, 'kingdom');
  beginHumanBattleContact(pendingAdvanceSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  const pendingAdvanceBefore = JSON.stringify(pendingAdvanceSession.world);
  assert.throws(() => advanceToPlayerPhase(pendingAdvanceSession), /pending battle contact must be resolved/);
  assert.equal(JSON.stringify(pendingAdvanceSession.world), pendingAdvanceBefore);

  const mismatchedContactSession = createHumanPlaySession(42, 'kingdom');
  const mismatchedContact = beginHumanBattleContact(mismatchedContactSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  if (mismatchedContact.kind !== 'battle_contact') throw new Error('expected battle contact');
  mismatchedContactSession.pendingBattleContact = {
    ...mismatchedContact,
    defenderForceId: 'empire_vanguard',
  };
  const mismatchedBefore = JSON.stringify(mismatchedContactSession.world);
  assert.throws(() => executeHumanCommand(mismatchedContactSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  }), /matching committed battle contact/);
  assert.equal(JSON.stringify(mismatchedContactSession.world), mismatchedBefore);

  const attackerCommanderChangedSession = createHumanPlaySession(42, 'kingdom');
  const attackerCommanderChangedContact = beginHumanBattleContact(attackerCommanderChangedSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  if (attackerCommanderChangedContact.kind !== 'battle_contact') throw new Error('expected battle contact');
  attackerCommanderChangedSession.world.forces.kingdom_vanguard.commanderId = 'kingdom_guard_commander';
  const attackerCommanderChangedBefore = JSON.stringify(attackerCommanderChangedSession.world);
  assert.throws(() => executeHumanCommand(attackerCommanderChangedSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  }), /matching committed battle contact/);
  assert.equal(JSON.stringify(attackerCommanderChangedSession.world), attackerCommanderChangedBefore);

  const missingDefenderSession = createHumanPlaySession(42, 'kingdom');
  const missingDefenderContact = beginHumanBattleContact(missingDefenderSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  if (missingDefenderContact.kind !== 'battle_contact') throw new Error('expected battle contact');
  delete missingDefenderSession.world.forces[missingDefenderContact.defenderForceId];
  const missingDefenderBefore = JSON.stringify(missingDefenderSession.world);
  assert.throws(() => executeHumanCommand(missingDefenderSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  }), /no longer matches a battle-ready defender/);
  assert.equal(JSON.stringify(missingDefenderSession.world), missingDefenderBefore);

  const unopposedSession = createHumanPlaySession(42, 'kingdom');
  delete unopposedSession.world.forces.empire_guard;
  delete unopposedSession.world.commanders.empire_guard_commander;
  const unopposedContact = beginHumanBattleContact(unopposedSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  assert.equal(unopposedContact.kind, 'unopposed');
  assert.equal(unopposedSession.pendingBattleContact, undefined);
  const unopposedResult = executeHumanCommand(unopposedSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
  });
  assert.equal(unopposedResult.outcome, 'unopposed_advance');

  const brokenCounterattackSession = createHumanPlaySession(42, 'kingdom');
  brokenCounterattackSession.world.territories.kingdom_frontier.activeFront = {
    attackerFactionId: 'empire',
    attackerForceId: 'empire_guard',
    depth: 1,
    entryTerritoryId: 'empire_home',
  };
  brokenCounterattackSession.world.forces.empire_guard.territoryId = 'kingdom_frontier';
  brokenCounterattackSession.world.forces.empire_guard.status = 'routed';
  brokenCounterattackSession.world.forces.empire_guard.routedAtRound = brokenCounterattackSession.world.round;
  brokenCounterattackSession.world.forces.kingdom_vanguard.territoryId = 'kingdom_frontier';
  const brokenCounterattackBefore = JSON.stringify(brokenCounterattackSession.world);
  assert.throws(() => beginHumanBattleContact(brokenCounterattackSession, {
    kind: 'ATTACK',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'kingdom_frontier',
  }), /activeFront attacker is not battle-ready/);
  assert.equal(brokenCounterattackSession.pendingBattleContact, undefined);
  assert.equal(JSON.stringify(brokenCounterattackSession.world), brokenCounterattackBefore);

  const illegalSession = createHumanPlaySession(42, 'kingdom');
  assert.throws(() => executeHumanCommand(illegalSession, {
    kind: 'SCOUT',
    forceId: 'kingdom_vanguard',
    targetTerritoryId: 'empire_home',
    battleTactics: {
      strategy: 'frontal_pressure',
      clashes: ['assault', 'maneuver', 'formation'],
    },
  }), /only valid for ATTACK/);

  console.log('battle tactics validation: PASS');
};

run();
