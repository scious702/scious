// Statecraft rules: income and pay, hunger, unrest and revolt, investment,
// reinforcement, truces (player and AI both held to them), determinism, and
// that the AI reads only its own treasury.
import assert from 'node:assert/strict';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  REVOLT_AT,
  advanceToPlayerPhase,
  buildFactionAiView,
  createEconomy,
  createHumanScenarioWorld,
  developHumanTerritory,
  LAST_ROUND,
  MAZE_CITY_GOLD,
  MAZE_CITY_TERRITORY,
  MAZE_RIM_TERRITORIES,
  establishMazeCity,
  realmScore,
  territoryYield,
  generateCommandCandidates,
  alliesOf,
  answerTributeDemand,
  pendingTributeDemands,
  PROSPERITY_GOLD,
  PROSPERITY_ROUNDS,
  PROSPERITY_TERRITORIES,
  scenarioWinner,
  statecraftVictory,
  breakHumanAlliance,
  demandHumanTribute,
  payHumanTribute,
  proposeHumanAlliance,
  buildHumanPlayView,
  hireHumanMercenaries,
  holdHumanFeast,
  sendHumanGift,
  wouldAcceptTruce,
  ledger,
  listHumanLegalCommands,
  ownedTerritories,
  proposeHumanTruce,
  reinforceHumanForce,
  serializeRegionalWorldState,
  settleEconomyRound,
  setHumanTax,
  truceBetween,
  validateRegionalWorldState,
  type HumanPlaySession,
} from '../src/regional/index.ts';

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

const ownedTerritoriesOf = (s: HumanPlaySession, f: string) => Object.values(s.world.territories).filter(t => t.ownerFactionId === f).length;

const session = (seed = 1, faction = 'cardora'): HumanPlaySession => {
  const s: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
  };
  s.world.economy = createEconomy(s.world, [faction]);
  advanceToPlayerPhase(s);
  return s;
};

check('EC01_INCOME_MINUS_PAY_AND_FOOD_MINUS_UPKEEP', () => {
  const s = session();
  const t = s.world.economy!.factions.cardora;
  const before = { gold: t.gold, food: t.food };
  const l = ledger(s.world, 'cardora');
  settleEconomyRound(s.world);
  // Events can add or take a little; the base settlement must be there.
  assert.ok(Math.abs(t.gold - (before.gold + l.gold - l.pay)) <= 320, 'gold settles by income − pay');
  assert.ok(Math.abs(t.food - (before.food + l.net)) <= 160, 'food settles by yield − upkeep');
  validateRegionalWorldState(s.world);
});

check('EC02_HUNGER_THINS_ARMIES', () => {
  const s = session();
  const eco = s.world.economy!;
  for (const id of ownedTerritories(s.world, 'cardora')) eco.territories[id].unrest = 100; // pays nothing
  eco.factions.cardora.food = 0;
  const before = Object.values(s.world.forces).filter(f => f.factionId === 'cardora').reduce((a, f) => a + f.strength, 0);
  const events = settleEconomyRound(s.world);
  const after = Object.values(s.world.forces).filter(f => f.factionId === 'cardora').reduce((a, f) => a + f.strength, 0);
  assert.ok(events.some(e => e.factionId === 'cardora' && e.kind === 'hunger'));
  assert.ok(after < before);
});

check('EC03_HIGH_TAX_BREEDS_REVOLT', () => {
  const s = session();
  setHumanTax(s, 'high');
  const eco = s.world.economy!;
  const id = ownedTerritories(s.world, 'cardora')[0];
  eco.territories[id].unrest = REVOLT_AT - 2;
  for (const f of Object.values(s.world.forces)) if (f.territoryId === id) f.territoryId = ownedTerritories(s.world, 'cardora')[1];
  const events = settleEconomyRound(s.world);
  assert.ok(events.some(e => e.kind === 'revolt' && e.territoryId === id));
  assert.equal(eco.territories[id].unrest, 50);
});

check('EC04_DEVELOPMENT_RAISES_YIELD_ONCE_PER_ROUND', () => {
  const s = session();
  s.world.economy!.factions.cardora.gold = 5000;
  const id = ownedTerritories(s.world, 'cardora')[0];
  const before = ledger(s.world, 'cardora').gold;
  developHumanTerritory(s, id);
  assert.ok(ledger(s.world, 'cardora').gold > before);
  assert.throws(() => developHumanTerritory(s, id), /already developed/);
  s.world.economy!.factions.cardora.gold = 0;
  assert.throws(() => developHumanTerritory(s, ownedTerritories(s.world, 'cardora')[1]), /not enough gold/);
});

check('EC05_REINFORCE_COSTS_GOLD_AND_CAPS', () => {
  const s = session();
  const force = Object.values(s.world.forces).find(f => f.factionId === 'cardora' && f.status === 'ready' && f.maxStrength)!;
  force.strength = force.maxStrength! - 1500;
  s.world.economy!.factions.cardora.gold = 2000;
  const men = reinforceHumanForce(s, force.id);
  assert.equal(men, 1000);
  assert.ok(s.world.economy!.factions.cardora.gold < 2000);
  assert.throws(() => reinforceHumanForce(s, force.id), /cannot reinforce/);
});

check('EC06_TRUCE_BLOCKS_PLAYER_ATTACKS', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = session(seed);
    const attack = listHumanLegalCommands(s).find(c => c.kind === 'ATTACK');
    if (!attack) continue;
    const enemy = s.world.territories[attack.targetTerritoryId].ownerFactionId;
    if (enemy === 'cardora') continue;
    s.world.economy!.factions.cardora.gold = 1000;
    s.world.economy!.truces.push({ a: 'cardora', b: enemy, untilRound: s.world.round + 3 });
    assert.ok(truceBetween(s.world, enemy, 'cardora'));
    assert.ok(!listHumanLegalCommands(s).some(c => c.kind === 'ATTACK' && s.world.territories[c.targetTerritoryId].ownerFactionId === enemy));
    assert.throws(() => proposeHumanTruce(s, enemy), /already at truce/);
    return;
  }
  assert.fail('no attack found');
});

check('EC07_SAME_SEED_SAME_ECONOMY', () => {
  const run = () => { const s = session(4); for (let i = 0; i < 5; i++) { s.world.round += 1; settleEconomyRound(s.world); } return serializeRegionalWorldState(s.world); };
  assert.equal(run(), run());
});

check('EC08_AI_SEES_ONLY_ITS_OWN_TREASURY', () => {
  const s = session();
  s.world.economy!.factions.varken.gold = 12345;
  const view = JSON.stringify(buildFactionAiView(s.world, 'cardora'));
  assert.ok(!view.includes('12345'), 'another treasury leaked into the AI view');
  assert.equal(buildFactionAiView(s.world, 'varken').gold, 12345);
});

check('EC09_MERCENARIES_FILL_A_FORCE_ONCE_PER_ROUND', () => {
  const s = session();
  const [a, b] = Object.values(s.world.forces).filter(f => f.factionId === 'cardora' && f.status === 'ready');
  a.strength = 1000; b.strength = 1000;
  s.world.economy!.factions.cardora.gold = 10000;
  hireHumanMercenaries(s, a.id);
  assert.equal(a.strength, a.maxStrength);
  assert.throws(() => hireHumanMercenaries(s, b.id), /no mercenaries/);
  validateRegionalWorldState(s.world);
});

check('EC10_GIFTS_BUY_A_TRUCE', () => {
  const s = session();
  s.world.economy!.factions.cardora.gold = 10000;
  // Make the target feel strong and safe, so it refuses at first.
  const target = s.world.factionOrder.find(f => f !== 'cardora' && !wouldAcceptTruce(s.world, 'cardora', f));
  if (!target) return;
  for (let i = 0; i < 3; i++) sendHumanGift(s, target);
  assert.throws(() => sendHumanGift(s, target), /goodwill already full/);
  assert.ok(wouldAcceptTruce(s.world, 'cardora', target));
});

check('EC11_FEAST_CALMS_ONCE', () => {
  const s = session();
  const id = ownedTerritories(s.world, 'cardora')[0];
  s.world.economy!.territories[id].unrest = 70;
  holdHumanFeast(s, id);
  assert.equal(s.world.economy!.territories[id].unrest, 45);
  assert.throws(() => holdHumanFeast(s, id), /already feasted/);
});

check('EC12_ALLIANCE_NEEDS_GOODWILL_AND_HOLDS_THE_PEACE', () => {
  const s = session();
  const eco = s.world.economy!;
  eco.factions.cardora.gold = 10000;
  const target = s.world.factionOrder.find(f => f !== 'cardora')!;
  assert.equal(proposeHumanAlliance(s, target), false, 'no goodwill, no alliance');
  for (let i = 0; i < 3; i++) sendHumanGift(s, target);
  assert.equal(proposeHumanAlliance(s, target), true, 'full goodwill: allied');
  assert.ok(truceBetween(s.world, 'cardora', target) === undefined);
  assert.ok(!listHumanLegalCommands(s).some(c => c.kind === 'ATTACK' && s.world.territories[c.targetTerritoryId].ownerFactionId === target));
  assert.deepEqual(buildHumanPlayView(s).allyFactionIds, [target]);
  const other = s.world.factionOrder.find(f => f !== 'cardora' && f !== target)!;
  sendHumanGift(s, other);
  breakHumanAlliance(s, target);
  assert.equal(eco.goodwill![`cardora>${other}`], 0, 'breaking an alliance costs goodwill everywhere');
  validateRegionalWorldState(s.world);
});

check('EC13_TRIBUTE_FROM_THE_WEAK_ONLY', () => {
  const s = session();
  const eco = s.world.economy!;
  const target = s.world.factionOrder.find(f => f !== 'cardora')!;
  assert.equal(demandHumanTribute(s, target), false, 'equal realms refuse');
  assert.throws(() => demandHumanTribute(s, target), /already demanded/);
  const s2 = session();
  for (const f of Object.values(s2.world.forces)) if (f.factionId === target) f.strength = Math.max(1, Math.floor(f.strength / 4));
  const goldBefore = s2.world.economy!.factions.cardora.gold;
  assert.equal(demandHumanTribute(s2, target), true, 'a weak realm pays');
  s2.world.round += 1;
  settleEconomyRound(s2.world);
  assert.ok(s2.world.economy!.factions.cardora.gold > goldBefore, 'tribute came in');
  assert.ok(truceBetween(s2.world, 'cardora', target), 'and buys peace');
  void eco;
});

check('EC14_PAYING_TRIBUTE_BUYS_PEACE_AND_GOODWILL', () => {
  const s = session();
  const target = s.world.factionOrder.find(f => f !== 'cardora')!;
  payHumanTribute(s, target);
  assert.ok(truceBetween(s.world, 'cardora', target));
  assert.equal(s.world.economy!.goodwill![`cardora>${target}`], 1);
  assert.throws(() => payHumanTribute(s, target), /already at truce/);
});

check('EC15_VICTORY_BY_CONQUEST_PROSPERITY_OVERLORD_CHRONICLE', () => {
  const fresh = () => session();
  assert.equal(statecraftVictory(fresh().world), undefined, 'nobody has won at the start');
  // conquest
  let s = fresh();
  const ids = Object.keys(s.world.territories).sort();
  for (const id of ids.slice(0, 25)) s.world.territories[id].ownerFactionId = 'cardora';
  assert.deepEqual(statecraftVictory(s.world), { factionId: 'cardora', kind: 'conquest' });
  assert.equal(scenarioWinner('western_campaign', s.world), 'cardora');
  // prosperity
  s = fresh();
  for (const id of ids.slice(0, PROSPERITY_TERRITORIES)) { s.world.territories[id].ownerFactionId = 'cardora'; s.world.economy!.territories[id].developed = 3; }
  s.world.economy!.factions.cardora.gold = PROSPERITY_GOLD;
  assert.equal(statecraftVictory(s.world), undefined, 'meeting the mark once is not enough');
  for (let r = 0; r < PROSPERITY_ROUNDS; r++) { s.world.round += 1; settleEconomyRound(s.world); s.world.economy!.factions.cardora.gold = Math.max(s.world.economy!.factions.cardora.gold, PROSPERITY_GOLD); }
  assert.equal(statecraftVictory(s.world)?.kind, 'prosperity', 'held for its rounds, it wins');
  // overlord
  s = fresh();
  const others = s.world.factionOrder.filter(f => f !== 'cardora' && ownedTerritoriesOf(s, f) > 0).slice(0, 4);
  s.world.economy!.alliances = others.map(b => ({ a: 'cardora', b, sinceRound: 1 }));
  assert.deepEqual(statecraftVictory(s.world), { factionId: 'cardora', kind: 'overlord' });
  // chronicle
  s = fresh();
  s.world.round = LAST_ROUND + 1;
  assert.equal(statecraftVictory(s.world)?.kind, 'chronicle');
  // old worlds without an economy keep the one rule
  const old = createHumanScenarioWorld('western_campaign', 1);
  assert.equal(statecraftVictory(old), undefined);
});

check('EC16_NEIGHBOURS_BAND_TOGETHER_AGAINST_A_LEADER', () => {
  let formed = 0;
  for (let seed = 1; seed <= 6 && formed === 0; seed++) {
    const s = session(seed);
    // Hand a big block of the west to one AI realm.
    const leader = s.world.factionOrder.find(f => f !== 'cardora')!;
    const ids = Object.keys(s.world.territories).sort();
    const empty = (id: string) => !Object.values(s.world.forces).some(f => f.territoryId === id) && !s.world.territories[id].activeFront;
    for (const id of ids.filter(empty).slice(0, 16)) if (s.world.territories[id].ownerFactionId !== 'cardora') s.world.territories[id].ownerFactionId = leader;
    for (let r = 0; r < 6; r++) { s.world.round += 1; settleEconomyRound(s.world); }
    const coalitions = s.world.economy!.alliances ?? [];
    assert.ok(coalitions.every(a => a.a !== leader && a.b !== leader && a.a !== 'cardora' && a.b !== 'cardora'), 'only AI neighbours of the leader band together');
    assert.ok(s.world.factionOrder.every(f => f === 'cardora' || alliesOf(s.world, f).length <= 2));
    formed += coalitions.length;
    validateRegionalWorldState(s.world);
  }
  assert.ok(formed > 0, 'a coalition formed');
});

check('EC17_A_STRONG_NEIGHBOUR_DEMANDS_TRIBUTE_OF_THE_PLAYER', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = session(seed);
    for (const f of Object.values(s.world.forces)) if (f.factionId === 'cardora') f.strength = Math.max(1, Math.floor(f.strength / 5));
    for (let r = 0; r < 6 && pendingTributeDemands(s).length === 0; r++) { s.world.round += 1; settleEconomyRound(s.world); }
    const from = pendingTributeDemands(s)[0];
    if (!from) continue;
    s.world.economy!.factions.cardora.gold = 1000;
    answerTributeDemand(s, from, true);
    assert.ok(truceBetween(s.world, 'cardora', from), 'paying buys peace');
    assert.equal(pendingTributeDemands(s).includes(from), false);
    s.world.round += 1;
    settleEconomyRound(s.world);
    assert.ok(s.world.economy!.factions.cardora.gold < 1000 + 400, 'tribute left the treasury');
    return;
  }
  assert.fail('no demand in 20 seeds');
});

check('EC18_COALITIONS_MARCH_ON_THE_LEADER_AND_SPARE_THEIR_PARTNERS', () => {
  const s = session();
  const f = s.world.factionOrder.find(x => x !== 'cardora')!;
  const view0 = buildFactionAiView(s.world, f);
  const targets = Object.keys(view0.ownForces).flatMap(id => generateCommandCandidates(view0, id))
    .filter(c => c.kind === 'ATTACK' && c.targetTerritoryId).map(c => s.world.territories[c.targetTerritoryId!].ownerFactionId);
  const enemy = targets.find(o => o !== f);
  if (!enemy) return;
  // At peace with that enemy: no attack on it is even proposed.
  s.world.economy!.truces.push({ a: f, b: enemy, untilRound: s.world.round + 3 });
  const view1 = buildFactionAiView(s.world, f);
  assert.deepEqual(view1.peaceWith, [enemy]);
  assert.ok(!Object.keys(view1.ownForces).flatMap(id => generateCommandCandidates(view1, id))
    .some(c => c.kind === 'ATTACK' && s.world.territories[c.targetTerritoryId!].ownerFactionId === enemy));
  // In a coalition against it: attacks on it come first in their band.
  s.world.economy!.truces = [];
  const other = s.world.factionOrder.find(x => x !== f && x !== enemy && x !== 'cardora')!;
  s.world.economy!.alliances = [{ a: f, b: other, sinceRound: 1, untilRound: 20, against: enemy }];
  const view2 = buildFactionAiView(s.world, f);
  assert.equal(view2.coalitionTarget, enemy);
  const pressed = Object.keys(view2.ownForces).flatMap(id => generateCommandCandidates(view2, id)).filter(c => c.rationale.includes('coalition'));
  assert.ok(pressed.length > 0, 'coalition pressure applied');
});

check('EC19_THE_MAZE_CITY_IS_WORTH_FIGHTING_FOR', () => {
  const s = session();
  const plainGold = territoryYield(s.world, MAZE_CITY_TERRITORY).gold;
  establishMazeCity(s.world);
  validateRegionalWorldState(s.world);
  const city = s.world.territories[MAZE_CITY_TERRITORY];
  assert.ok(city.name.endsWith('대마궁 도시'));
  for (const id of MAZE_RIM_TERRITORIES) {
    assert.ok(city.adjacentTerritoryIds.includes(id) && s.world.territories[id].adjacentTerritoryIds.includes(city.id), `${id} borders the city`);
  }
  assert.ok(territoryYield(s.world, city.id).gold >= plainGold + MAZE_CITY_GOLD, 'the ertum trade pays');
  // The rim reaches the maze through cracks, for less than the city gets.
  const rimId = MAZE_RIM_TERRITORIES[0];
  const rimGold = territoryYield(s.world, rimId).gold;
  const plainRim = (() => { const m = s.world.mazeCity; s.world.mazeCity = undefined; const g = territoryYield(s.world, rimId).gold; s.world.mazeCity = m; return g; })();
  assert.ok(rimGold > plainRim && rimGold - plainRim < MAZE_CITY_GOLD, 'cracks pay less than the city');
  const holder = city.ownerFactionId;
  const before = realmScore(s.world, holder);
  city.ownerFactionId = s.world.factionOrder.find(f => f !== holder)!;
  assert.ok(realmScore(s.world, holder) < before - 30, 'losing it costs the chronicle');
  const view = buildFactionAiView(s.world, s.world.factionOrder[0]);
  assert.equal(view.mazeCity, city.id);
});

console.log(`Economy: ${passed}/19 PASS`);
