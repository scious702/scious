// Officers with hidden lives in the western campaign: lives are fixed by the
// seed, the player view never carries the hidden self, a battle handed to an
// officer replays exactly in the world, dishonest officers shade bad days, and
// what the player saw goes into the officer's record.
import assert from 'node:assert/strict';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  buildHumanPlayView,
  createHumanScenarioWorld,
  createOfficerLives,
  appointFrontCommander,
  defaultFieldPlan,
  endHumanPlayerPhase,
  humanDefenseSetup,
  resolveHumanDefense,
  courierRounds,
  createCourts,
  deliverCouriers,
  hops,
  sendCourier,
  unreadCourierReports,
  delegateFieldBattle,
  delegatedReport,
  executeHumanCommand,
  humanFieldBattleSetup,
  listHumanLegalCommands,
  officerDossier,
  runFieldBattle,
  serializeRegionalWorldState,
  validateRegionalWorldState,
  type HumanPlaySession,
} from '../src/regional/index.ts';
import type { ArmyPlan } from '../src/arena/roster.ts';

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

const session = (seed: number, faction = 'cardora'): HumanPlaySession => {
  const s: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
    fieldBattlesForAll: true,
  };
  s.world.lives = createOfficerLives(s.world, faction);
  advanceToPlayerPhase(s);
  return s;
};

const plan = (lead: string): ArmyPlan[] => [
  { slot: 'center', kind: 'infantry', stance: 'attack', men: 0, veteran: false, commanders: [lead] },
  { slot: 'left', kind: 'infantry', stance: 'attack', men: 0, veteran: false, commanders: [] },
  { slot: 'right', kind: 'spear', stance: 'attack', men: 0, veteran: false, commanders: [] },
  { slot: 'free1', kind: 'archer', stance: 'hold', men: 0, veteran: false, commanders: [] },
  { slot: 'free2', kind: 'cavalry', stance: 'hold', men: 0, veteran: false, commanders: [] },
];

/** Finds a player attack that meets a defender (fresh session per try). */
const FACTIONS = ['cardora', 'varken', 'serat', 'kassel', 'velasie'];
const contactFor = (seed: number) => {
  for (const faction of FACTIONS) {
    const count = listHumanLegalCommands(session(seed, faction)).filter(x => x.kind === 'ATTACK').length;
    for (let i = 0; i < count; i++) {
      const s = session(seed, faction);
      const command = listHumanLegalCommands(s).filter(x => x.kind === 'ATTACK')[i];
      if (beginHumanBattleContact(s, command).kind === 'battle_contact') return { s, command, faction };
    }
  }
  return null;
};

check('OF01_LIVES_FIXED_BY_SEED_AND_VARY_ACROSS_SEEDS', () => {
  assert.equal(JSON.stringify(session(3).world.lives), JSON.stringify(session(3).world.lives));
  const differ = new Set([1, 2, 3, 4, 5, 6].map(seed => JSON.stringify(Object.values(session(seed).world.lives!).map(l => l.hidden))));
  assert.ok(differ.size >= 5);
  validateRegionalWorldState(session(1).world);
});

check('OF02_PLAYER_SEES_ONLY_PUBLIC_TRACES', () => {
  const s = session(2);
  const view = JSON.stringify(buildHumanPlayView(s));
  for (const word of ['honesty', 'ambition', 'prowess', '"true"']) assert.ok(!view.includes(word), `view leaks ${word}`);
  const commander = Object.values(s.world.forces).find(f => f.factionId === 'cardora')!.commanderId;
  const dossier = JSON.stringify(officerDossier(s.world, 'cardora', commander));
  assert.ok(dossier.length > 2 && !dossier.includes('"true"'));
});

check('OF03_HANDED_BATTLE_REPLAYS_EXACTLY_AND_IS_RECORDED', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const found = contactFor(seed);
    if (!found) continue;
    const { s, command, faction } = found;
    const setup = humanFieldBattleSetup(s);
    for (const autonomy of ['strict', 'limited', 'full'] as const) {
      const orders = delegateFieldBattle(s.world, faction, setup, plan(setup.forceCommanderId), autonomy);
      const a = runFieldBattle(setup, orders);
      const b = runFieldBattle(setup, orders);
      assert.equal(a.tick, b.tick);
      assert.ok(a.result);
    }
    const orders = delegateFieldBattle(s.world, faction, setup, plan(setup.forceCommanderId), 'limited');
    const before = officerDossier(s.world, faction, setup.forceCommanderId).length;
    executeHumanCommand(s, { ...command, fieldBattle: orders });
    assert.ok(s.lastGeneralReport, 'a report came back');
    assert.ok(officerDossier(s.world, faction, setup.forceCommanderId).length > before, 'the record grew');
    validateRegionalWorldState(s.world);
    return;
  }
  assert.fail('no contact found');
});

check('OF04_DISHONEST_OFFICERS_SHADE_BAD_DAYS', () => {
  let shaded = 0;
  let honestShaded = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const found = contactFor(seed);
    if (!found) continue;
    const { s, faction } = found;
    const setup = humanFieldBattleSetup(s);
    const orders = delegateFieldBattle(s.world, faction, setup, plan(setup.forceCommanderId), 'limited');
    const r = delegatedReport(s.world, faction, setup, orders, runFieldBattle(setup, orders))!;
    const told = Number(r.official.find(l => l.startsWith('아군 손실'))?.match(/[\d,]+/)?.[0].replace(/,/g, '') ?? NaN);
    if (told < Math.round(r.ownLost / 50) * 50 - 50) {
      if (s.world.lives![`${faction}:${setup.forceCommanderId}`].hidden.honesty < 0.5) shaded++; else honestShaded++;
    }
  }
  assert.equal(honestShaded, 0, 'honest officers never shade');
  console.log(`  shaded reports: ${shaded}`);
});

check('OF05_SAME_SEED_SAME_STORY', () => {
  const run = () => {
    const found = contactFor(7) ?? contactFor(8)!;
    const setup = humanFieldBattleSetup(found.s);
    executeHumanCommand(found.s, { ...found.command, fieldBattle: delegateFieldBattle(found.s.world, found.faction, setup, plan(setup.forceCommanderId), 'full') });
    return serializeRegionalWorldState(found.s.world);
  };
  assert.equal(run(), run());
});

check('OF06_REPORTS_TAKE_AS_LONG_AS_THE_RIDER', () => {
  const s = session(1);
  s.world.courts = createCourts(s.world);
  const court = s.world.courts.cardora;
  const ids = Object.keys(s.world.territories);
  const far = ids.reduce((a, b) => (hops(s.world, court, b) > hops(s.world, court, a) ? b : a));
  const near = s.world.territories[court].adjacentTerritoryIds[0];
  assert.equal(courierRounds(s.world, 'cardora', near), 0, 'next door arrives at once');
  const delay = courierRounds(s.world, 'cardora', far);
  assert.ok(delay >= 2, `far battle delay ${delay}`);
  const commander = Object.values(s.world.forces).find(f => f.factionId === 'cardora')!.commanderId;
  const report = { observed: ['시험: 멀리서 싸웠다.'] } as never;
  const before = officerDossier(s.world, 'cardora', commander).length;
  sendCourier(s.world, 'cardora', commander, far, report);
  assert.equal(officerDossier(s.world, 'cardora', commander).length, before, 'nothing known before the rider arrives');
  assert.equal(unreadCourierReports(s).length, 0);
  for (let i = 0; i < delay; i++) { s.world.round += 1; deliverCouriers(s.world); }
  assert.equal(officerDossier(s.world, 'cardora', commander).length, before + 1, 'learned on arrival');
  assert.equal(unreadCourierReports(s).length, 1);
  validateRegionalWorldState(s.world);
});

const frontCampaign = (seed: number, faction: string, rounds: number) => {
  const s = session(seed, faction);
  s.world.courts = createCourts(s.world);
  for (const f of Object.values(s.world.forces).filter(x => x.factionId === faction)) appointFrontCommander(s, f.id, seed % 2 ? 'full' : 'limited');
  const kinds: string[] = [];
  for (let r = 0; r < rounds; r++) {
    let adv = endHumanPlayerPhase(s);
    kinds.push(...(s.lastFrontActions ?? []).map(a => a.kind));
    while (adv.awaitingDefense) {
      const setup = humanDefenseSetup(s);
      adv = resolveHumanDefense(s, delegateFieldBattle(s.world, faction, setup, defaultFieldPlan(setup), 'limited')).advance;
    }
    if (adv.winnerFactionId || adv.defeatReason) break;
  }
  validateRegionalWorldState(s.world);
  return { kinds, world: serializeRegionalWorldState(s.world) };
};

check('OF07_FRONT_COMMANDERS_RUN_THEIR_FORCES', () => {
  const all: string[] = [];
  for (const [seed, faction] of [[1, 'varken'], [2, 'serat'], [3, 'cardora']] as const) all.push(...frontCampaign(seed, faction, 8).kinds);
  assert.ok(all.includes('ATTACK'), 'someone attacked');
  assert.ok(new Set(all).size >= 2, `varied actions: ${[...new Set(all)].join()}`);
  console.log(`  actions: ${['ATTACK', 'SCOUT', 'REST', 'HOLD'].map(k => `${k} ${all.filter(x => x === k).length}`).join(', ')}`);
  assert.equal(frontCampaign(1, 'varken', 6).world, frontCampaign(1, 'varken', 6).world, 'same seed, same war');
});

console.log(`Officers: ${passed}/7 PASS`);
