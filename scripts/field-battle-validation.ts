// Field battles in the campaign: a committed attack fought in real time is
// settled by replaying it, deterministically, and leaves wounds and merit.
import assert from 'node:assert/strict';
import { WESTERN_FACTION_IDS } from '../src/regional/western-space.ts';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  buildHumanPlayView,
  createHumanScenarioWorld,
  deserializeRegionalWorldState,
  endHumanPlayerPhase,
  executeHumanCommand,
  humanDefenseSetup,
  humanFieldBattleSetup,
  isWounded,
  resolveHumanDefense,
  listHumanLegalCommands,
  normalizeFieldPlan,
  serializeRegionalWorldState,
  type FieldBattleSetup,
  type HumanLegalCommand,
  type HumanPlaySession,
} from '../src/regional/index.ts';
import { crisisOptions, choose, createBattle, step, type Battle } from '../src/arena/sim.ts';
import type { ArmyPlan } from '../src/arena/roster.ts';

const newSession = (seed: number, faction: string): HumanPlaySession => {
  const session: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
  };
  advanceToPlayerPhase(session);
  return session;
};

const clone = (s: HumanPlaySession): HumanPlaySession => ({ ...s, world: deserializeRegionalWorldState(serializeRegionalWorldState(s.world)), pendingBattleContact: s.pendingBattleContact ? { ...s.pendingBattleContact } : undefined });

/** Plays rounds (ending turns) until an attack meets a defender; returns the session with the contact committed. */
const findContact = (): { session: HumanPlaySession; command: HumanLegalCommand } => {
  for (const faction of WESTERN_FACTION_IDS) {
    for (let seed = 1; seed <= 6; seed++) {
      const session = newSession(seed, faction);
      for (let round = 0; round < 12; round++) {
        for (const command of listHumanLegalCommands(session).filter(c => c.kind === 'ATTACK')) {
          const probe = clone(session);
          const contact = beginHumanBattleContact(probe, command);
          if (contact.kind === 'battle_contact') {
            beginHumanBattleContact(session, command);
            return { session, command };
          }
        }
        if (buildHumanPlayView(session).winnerFactionId) break;
        endHumanPlayerPhase(session);
      }
    }
  }
  throw new Error('no contact found');
};

const planFrom = (setup: FieldBattleSetup): ArmyPlan[] => {
  const free = setup.roster.filter(c => c.id !== setup.forceCommanderId && !setup.unavailable.includes(c.id)).map(c => c.id);
  return [
    { slot: 'center', kind: 'infantry', stance: 'attack', men: 0, veteran: false, commanders: [setup.forceCommanderId, free[0], free[1]] },
    { slot: 'left', kind: 'infantry', stance: 'attack', men: 0, veteran: false, commanders: [free[2]] },
    { slot: 'right', kind: 'spear', stance: 'attack', men: 0, veteran: false, commanders: [free[3]] },
    { slot: 'free1', kind: 'archer', stance: 'hold', men: 0, veteran: false, commanders: [] },
    { slot: 'free2', kind: 'cavalry', stance: 'hold', men: 0, veteran: false, commanders: [] },
  ];
};

/** Fights the battle the way the UI does and returns its inputs. */
const fight = (setup: FieldBattleSetup, plan: ArmyPlan[]): Battle => {
  const b = createBattle(setup.seed, normalizeFieldPlan(setup, plan), setup.enemy, {
    terrain: setup.terrainId, roster: setup.roster, defenderBonus: setup.enemyBonus, attackerBonus: setup.playerBonus,
  });
  while (!b.result) {
    if (b.crisis) {
      const o = crisisOptions(b);
      choose(b, (o.find(x => x.id.startsWith('ability:')) ?? o.find(x => x.id.startsWith('free:') && x.envoys <= b.envoys) ?? o.at(-1)!).id);
    } else step(b);
  }
  return b;
};

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

const { session, command } = findContact();
const setup = humanFieldBattleSetup(session);
const plan = planFrom(setup);

check('FB01_SETUP_SPLITS_THE_FORCE_AND_SEATS_ITS_COMMANDER', () => {
  const strength = session.world.forces[command.forceId].strength;
  assert.equal(Object.values(setup.men).reduce((a, b) => a + b, 0), strength);
  assert.equal(setup.roster[0].id, session.world.forces[command.forceId].commanderId);
  assert.ok(setup.enemy.armies.reduce((s, a) => s + a.men, 0) > 0);
});

check('FB02_PLAN_RULES', () => {
  const swapped = plan.map(p => p.slot === 'center' ? { ...p, commanders: [p.commanders[1], p.commanders[0], p.commanders[2]] } : p);
  assert.throws(() => normalizeFieldPlan(setup, swapped), /force commander/);
  const twice = plan.map(p => p.slot === 'left' ? { ...p, commanders: [plan[0].commanders[1]] } : p);
  assert.throws(() => normalizeFieldPlan(setup, twice), /twice/);
  assert.throws(() => normalizeFieldPlan(setup, plan.slice(0, 4)), /five/);
});

const battle = fight(setup, plan);
const orders = { plan, inputs: battle.inputs };

check('FB03_ATTACK_SETTLED_BY_THE_FIELD_BATTLE', () => {
  const a = clone(session);
  const before = a.world.forces[command.forceId].strength;
  const result = executeHumanCommand(a, { ...command, fieldBattle: orders });
  assert.ok(result.fieldBattle, 'field report present');
  assert.equal(result.fieldBattle!.winner, battle.result!.winner === 'player' ? 'attacker' : 'defender');
  assert.ok(a.world.forces[command.forceId].strength < before, 'attacker lost men');
  assert.equal(a.pendingBattleContact, undefined, 'contact resolved');
  assert.equal(result.outcome, result.fieldBattle!.winner === 'attacker' ? 'battle_win_or_advance' : 'battle_hold');
});

check('FB04_SAME_ORDERS_SAME_WORLD', () => {
  const a = clone(session);
  const b = clone(session);
  executeHumanCommand(a, { ...command, fieldBattle: orders });
  executeHumanCommand(b, { ...command, fieldBattle: structuredClone(orders) });
  assert.equal(serializeRegionalWorldState(a.world), serializeRegionalWorldState(b.world));
});

check('FB05_WOUNDS_KEEP_OFFICERS_OUT_AND_SURVIVE_SAVE', () => {
  const a = clone(session);
  const result = executeHumanCommand(a, { ...command, fieldBattle: orders });
  const meritTotal = Object.values(result.fieldBattle!.merit).reduce((x, y) => x + y, 0);
  const restored = deserializeRegionalWorldState(serializeRegionalWorldState(a.world));
  for (const id of result.fieldBattle!.wounded.filter(id => id !== setup.forceCommanderId)) {
    assert.ok(isWounded(restored, a.playerFactionId, id), `${id} wounded after save`);
  }
  if (meritTotal > 0) assert.ok(restored.officers && Object.values(restored.officers).some(o => o.merit > 0), 'merit saved');
  // Force at least one wound to check the next setup leaves that officer out.
  const officer = plan[0].commanders[1];
  restored.officers = { ...(restored.officers ?? {}), [`${a.playerFactionId}:${officer}`]: { merit: 0, woundedUntilRound: restored.round + 2 } };
  const s2: HumanPlaySession = { ...a, world: restored };
  const setup2 = humanFieldBattleSetup({ ...s2, pendingBattleContact: session.pendingBattleContact });
  assert.ok(setup2.unavailable.includes(officer));
  assert.throws(() => normalizeFieldPlan(setup2, plan), /wounded/);
});

check('FB06_FIELD_BATTLE_REQUIRES_A_CONTACT', () => {
  const fresh = newSession(1, session.playerFactionId);
  const attack = listHumanLegalCommands(fresh).find(c => c.kind === 'ATTACK');
  if (attack) assert.throws(() => executeHumanCommand(fresh, { ...attack, fieldBattle: orders }), /committed battle contact/);
});

/** Ends turns with defense battles on until an enemy attack waits for the player. */
const findDefense = (): HumanPlaySession => {
  for (const faction of WESTERN_FACTION_IDS) {
    for (let seed = 1; seed <= 6; seed++) {
      const s = newSession(seed, faction);
      s.fieldDefense = true;
      for (let round = 0; round < 15; round++) {
        const advance = endHumanPlayerPhase(s);
        if (advance.awaitingDefense) return s;
        if (advance.winnerFactionId || advance.defeatReason) break;
      }
    }
  }
  throw new Error('no defense found');
};

const defended = findDefense();
const defenseSetup = humanDefenseSetup(defended);
const defensePlan = planFrom(defenseSetup).map(p => ({ ...p, stance: 'hold' as const }));
const defenseBattle = fight(defenseSetup, defensePlan);
const defenseOrders = { plan: defensePlan, inputs: defenseBattle.inputs };

check('FB07_ENEMY_ATTACK_WAITS_FOR_THE_DEFENSE_BATTLE', () => {
  assert.ok(defended.pendingDefense, 'defense pending');
  assert.equal(defenseSetup.role, 'defender');
  assert.equal(defenseSetup.roster[0].id, defended.world.forces[defended.pendingDefense!.defenderForceId].commanderId);
  assert.throws(() => endHumanPlayerPhase(clone(defended)), /pending defense|player phase|not active|phase/);
});

check('FB08_DEFENSE_SETTLES_AND_THE_TURN_GOES_ON', () => {
  const a = { ...clone(defended), pendingDefense: structuredClone(defended.pendingDefense), fieldDefense: true };
  const result = resolveHumanDefense(a, defenseOrders);
  assert.equal(a.pendingDefense === undefined || result.advance.awaitingDefense === true, true);
  assert.equal(result.held, defenseBattle.result!.winner !== 'enemy');
  assert.ok(result.ownStrengthAfter < result.ownStrengthBefore, 'defender lost men');
  assert.ok(result.advance.playerTurnReady || result.advance.awaitingDefense || result.advance.winnerFactionId || result.advance.defeatReason, 'advance continued');
  assert.ok(result.advance.publicDevelopments.some(d => d.kind === 'own_battle'), 'battle reported');
});

check('FB09_SAME_DEFENSE_SAME_WORLD', () => {
  const a = { ...clone(defended), pendingDefense: structuredClone(defended.pendingDefense), fieldDefense: true };
  const b = { ...clone(defended), pendingDefense: structuredClone(defended.pendingDefense), fieldDefense: true };
  resolveHumanDefense(a, defenseOrders);
  resolveHumanDefense(b, structuredClone(defenseOrders));
  assert.equal(serializeRegionalWorldState(a.world), serializeRegionalWorldState(b.world));
});

check('FB10_FORCES_THAT_COME_THROUGH_FIELD_BATTLES_TURN_VETERAN', () => {
  const a = clone(session);
  executeHumanCommand(a, { ...command, fieldBattle: orders });
  assert.equal(a.world.forceExperience?.[command.forceId], 1, 'one battle of experience');
  const b = clone(session);
  b.world.forceExperience = { [command.forceId]: 2 };
  const seasoned = humanFieldBattleSetup(b);
  assert.equal(seasoned.veteran, true);
  assert.ok(normalizeFieldPlan(seasoned, plan).every(p => p.veteran), 'all armies fight as veterans');
  assert.equal(humanFieldBattleSetup(clone(session)).veteran, false);
});

check('FB11_COMMANDERS_WHO_FIGHT_TOGETHER_FORM_BONDS', () => {
  const a = clone(session);
  executeHumanCommand(a, { ...command, fieldBattle: orders });
  const [chief, deputy] = plan[0].commanders;
  const key = `${a.playerFactionId}:${[chief, deputy].sort().join('|')}`;
  assert.equal(a.world.bonds?.[key], 1);
  const b = clone(session);
  b.world.bonds = { [key]: 3 };
  const setupB = humanFieldBattleSetup(b);
  const battle = createBattle(setupB.seed, normalizeFieldPlan(setupB, plan), setupB.enemy, { roster: setupB.roster, bonds: setupB.bonds });
  assert.ok(battle.combos.includes('comrades'), 'comrades combo after enough battles together');
});

check('FB12_AI_BATTLES_USE_THE_FIELD_RULES_WHEN_ASKED', () => {
  const a = newSession(4, 'cardora');
  const b = newSession(4, 'cardora');
  a.fieldBattlesForAll = true;
  for (let i = 0; i < 3; i++) { endHumanPlayerPhase(a); endHumanPlayerPhase(b); }
  const fought = Object.keys(a.world.forceExperience ?? {}).length;
  assert.ok(fought > 0, 'AI forces gained field experience');
  assert.equal(b.world.forceExperience, undefined, 'formula path unchanged without the option');
});

console.log(`Field battle: ${passed}/12 PASS`);
