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
  ALLY_AID_GOLD,
  BETRAYAL_INFAMY,
  allyFlankSupport,
  answerDiplomaticOffer,
  developCostFor,
  effectiveTerritoryDefense,
  EMPIRE_TIER2_TERRITORIES,
  EMPIRE_TIER3_TERRITORIES,
  FACTION_TRAITS,
  factionTraitOf,
  FORTIFY_COST,
  FORTIFY_DEFENSE_BONUS,
  fortificationOf,
  fortifyCostFor,
  fortifyHumanTerritory,
  giftCostFor,
  GIFT_COST,
  infamyOf,
  isSabotaged,
  jointWarTarget,
  mercenaries,
  pendingDiplomaticOffers,
  pincerSupport,
  requestHumanAllyAid,
  requestHumanJointWar,
  SABOTAGE_COST,
  SABOTAGE_DEFENSE_PENALTY,
  SABOTAGE_UNREST,
  sabotageCostFor,
  sabotageHumanTerritory,
  sendHumanAllyAid,
  serializeRegionalWorldState,
  settleEconomyRound,
  setHumanTax,
  syncHumanEmpireScale,
  terrainForTerritory,
  truceBetween,
  validateRegionalWorldState,
  WESTERN_FACTION_IDS,
  commanderPerkOf,
  captiveRecruitCostFor,
  fieldBattleSetup,
  isVeteranForce,
  maybeCaptureEnemyOfficer,
  ransomCaptiveOfficer,
  recruitCaptiveOfficer,
  reinforcement,
  releaseCaptiveOfficer,
  seasonOf,
  commanderWhisper,
  maybeTriggerCourtEvent,
  resolveCourtEventChoice,
  CAPTURE_UNREST,
  OCCUPIED_UNREST_DRIFT,
  PACIFY_UNREST_AT,
  REBELLION_APPEASE_FOOD,
  REBELLION_APPEASE_GOLD,
  TAX_UNREST,
  abandonHumanRebellion,
  appeaseHumanRebellion,
  pendingHumanRebellions,
  reliefHumanTerritory,
  resolveHumanRebellionBattle,
  syncConqueredTerritories,
  type HumanPlaySession,
} from '../src/regional/index.ts';
import {
  availableBattleFormations,
  BATTLE_TIER_META,
  canDeployCard,
  commitGrandDecision,
  computeBattleDifficultyTier,
  createGrandBattle,
  defaultGrandFormation,
  DEPLOY_COST,
  deployPlayerNow,
  formationMatchup,
  GRAND_TERRAIN_META,
  HOLD_CMD_BONUS,
  openDecisionMoment,
  pickEnemyBattleFormation,
  STALL_CMD_THRESHOLD,
  STALL_TRIGGER_SEC,
  START_CMD,
  stepGrandClash,
} from '../src/arena/grand-battle.ts';
import {
  advanceTutorialAfterDecision,
  createCombatTutorialState,
  guardTutorialGuaranteedWin,
  isTutorialActionAllowed,
  onTutorialChargeStart,
  prepareTutorialDecision,
} from '../src/arena/combat-tutorial.ts';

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
  for (const id of ids.slice(0, PROSPERITY_TERRITORIES)) { s.world.territories[id].ownerFactionId = 'cardora'; s.world.economy!.territories[id].lastOwner = 'cardora'; s.world.economy!.territories[id].developed = 3; }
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
  assert.ok(view1.peaceWith?.includes(enemy), "the truce partner is spared");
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

check('EC20_BETRAYAL_INFAMY_BLOCKS_NEW_ALLIANCE_AND_DECAYS', () => {
  const s = session();
  const eco = s.world.economy!;
  eco.factions.cardora.gold = 10000;
  const [ally, other] = s.world.factionOrder.filter(f => f !== 'cardora');
  for (let i = 0; i < 3; i++) sendHumanGift(s, ally);
  assert.equal(proposeHumanAlliance(s, ally), true);
  breakHumanAlliance(s, ally);
  assert.equal(infamyOf(s.world, 'cardora'), BETRAYAL_INFAMY, 'breaking alliance inflicts betrayal infamy');
  for (let i = 0; i < 3; i++) sendHumanGift(s, other);
  assert.equal(proposeHumanAlliance(s, other), false, 'betrayers cannot forge new alliances while infamous');
  for (let r = 0; r < BETRAYAL_INFAMY; r++) { s.world.round += 1; settleEconomyRound(s.world); }
  assert.equal(infamyOf(s.world, 'cardora'), 0, 'infamy decays back to 0');
});

check('EC21_ALLY_JOINT_WAR_AID_AND_FLANK_SUPPORT', () => {
  const s = session();
  const eco = s.world.economy!;
  eco.factions.cardora.gold = 5000;
  eco.factions.cardora.food = 1000;
  const [ally, foe] = s.world.factionOrder.filter(f => f !== 'cardora');
  eco.alliances = [{ a: 'cardora', b: ally, sinceRound: 1 }];
  requestHumanJointWar(s, ally, foe);
  assert.equal(jointWarTarget(s.world, ally), foe, 'joint war sets active target for ally');
  assert.equal(buildFactionAiView(s.world, ally).coalitionTarget, foe, 'ally AI treats joint war target as priority');
  eco.factions[ally].gold = 1000;
  const goldBefore = eco.factions.cardora.gold;
  assert.equal(requestHumanAllyAid(s, ally, 'gold'), ALLY_AID_GOLD);
  assert.equal(eco.factions.cardora.gold, goldBefore + ALLY_AID_GOLD);
  assert.throws(() => requestHumanAllyAid(s, ally, 'gold'), /aid on cooldown/);
  sendHumanAllyAid(s, ally, 'food');
  assert.equal(eco.goodwill![`cardora>${ally}`], 1, 'sending aid improves goodwill');
  // Find a territory adjacent to an ally-owned territory and verify flank support.
  const allyTerr = ownedTerritories(s.world, ally)[0];
  const adj = s.world.territories[allyTerr].adjacentTerritoryIds[0];
  assert.equal(allyFlankSupport(s.world, 'cardora', adj), true, 'adjacent ally grants flank support');
});

check('EC22_DIPLOMATIC_OFFERS_AND_FRONTLINE_MERC_LIMIT', () => {
  const s = session();
  const eco = s.world.economy!;
  const other = s.world.factionOrder.find(f => f !== 'cardora')!;
  eco.factions[other].gold = 500;
  const goldBefore = eco.factions.cardora.gold;
  eco.offers = [{ id: 'test-peace', kind: 'peace_offer', from: other, to: 'cardora', round: s.world.round, gold: 200 }];
  assert.equal(pendingDiplomaticOffers(s).length, 1);
  answerDiplomaticOffer(s, 'test-peace', true);
  assert.equal(eco.factions.cardora.gold, goldBefore + 200, 'accepting peace offer transfers indemnity');
  assert.ok(truceBetween(s.world, 'cardora', other), 'and signs truce');
  // Frontline mercenary hiring costs 1.5x and only fills half of missing strength.
  const force = Object.values(s.world.forces).find(f => f.factionId === 'cardora' && f.status === 'ready')!;
  force.strength = 2000;
  const homeOffer = mercenaries(s.world, force.id)!;
  assert.equal(homeOffer.men, (force.maxStrength ?? 6000) - 2000);
  const enemyTerr = ownedTerritories(s.world, other)[0];
  force.territoryId = enemyTerr;
  const frontOffer = mercenaries(s.world, force.id)!;
  assert.ok(frontOffer.onFront && frontOffer.men < homeOffer.men, 'frontline mercenaries are capped');
});

check('EC23_FORTIFY_SABOTAGE_AND_PINCER', () => {
  const s = session();
  const eco = s.world.economy!;
  eco.factions.cardora.gold = 5000;
  // Fortify own territory: defense rises by +8% per level, max once per round.
  const ownId = ownedTerritories(s.world, 'cardora')[0];
  const baseDef = effectiveTerritoryDefense(s.world, ownId);
  assert.equal(fortifyHumanTerritory(s, ownId), 1);
  assert.equal(fortificationOf(s.world, ownId), 1);
  assert.ok(Math.abs(effectiveTerritoryDefense(s.world, ownId) - (baseDef + FORTIFY_DEFENSE_BONUS)) < 1e-6);
  assert.throws(() => fortifyHumanTerritory(s, ownId), /already fortified/);

  // Sabotage bordering hostile territory: unrest +25, defense -12% (floored at 0), intel refreshed.
  const myTerrs = ownedTerritories(s.world, 'cardora');
  const enemyId = myTerrs
    .flatMap(id => s.world.territories[id].adjacentTerritoryIds)
    .find(id => s.world.territories[id].ownerFactionId !== 'cardora')!;
  const enemyDefBefore = effectiveTerritoryDefense(s.world, enemyId);
  const unrestBefore = eco.territories[enemyId].unrest;
  const res = sabotageHumanTerritory(s, enemyId);
  assert.equal(res.unrestAfter, Math.min(100, unrestBefore + SABOTAGE_UNREST));
  assert.equal(isSabotaged(s.world, enemyId), true);
  assert.ok(Math.abs(effectiveTerritoryDefense(s.world, enemyId) - Math.max(0, enemyDefBefore - SABOTAGE_DEFENSE_PENALTY)) < 1e-6);
  assert.throws(() => sabotageHumanTerritory(s, enemyId), /already sabotaged/);

  // Pincer support triggers when two distinct ready friendly forces occupy different territories adjacent to the target.
  const myForces = Object.values(s.world.forces).filter(f => f.factionId === 'cardora' && f.status === 'ready');
  assert.ok(myForces.length >= 2);
  const target = Object.values(s.world.territories).find(t => t.adjacentTerritoryIds.length >= 2 && t.ownerFactionId !== 'cardora')!;
  const [adjA, adjB] = target.adjacentTerritoryIds;
  myForces[0].territoryId = adjA;
  myForces[1].territoryId = adjB;
  assert.equal(pincerSupport(s.world, myForces[0].id, target.id), true, 'two flanking friendly forces form a pincer');
  myForces[1].territoryId = adjA;
  assert.equal(pincerSupport(s.world, myForces[0].id, target.id), false, 'forces stacked on the same territory do not form a pincer');
});

check('EC24_EMPIRE_SCALE_EXPANDS_BUDGET_AND_CAP', () => {
  const s = session();
  const fac = s.world.factions.cardora;
  const vanguard = s.world.forces.cardora_vanguard;
  const guard = s.world.forces.cardora_guard;
  assert.equal(fac.maxCommandBudget, 2);
  const occupied = new Set(Object.values(s.world.forces).map(f => f.territoryId));
  const freeOthers = Object.values(s.world.territories).filter(t => t.ownerFactionId !== 'cardora' && !occupied.has(t.id));
  // Expand to Tier 2 (7 territories).
  for (const t of freeOthers) {
    if (ownedTerritories(s.world, 'cardora').length >= EMPIRE_TIER2_TERRITORIES) break;
    t.ownerFactionId = 'cardora';
  }
  syncHumanEmpireScale(s);
  assert.equal(fac.maxCommandBudget, 3, 'Tier 2 grants maxCommandBudget 3');
  assert.equal(vanguard.maxStrength, 5500, 'Tier 2 expands vanguard cap by +500');
  assert.equal(guard.maxStrength, 5000, 'Tier 2 expands guard cap by +500');
  validateRegionalWorldState(s.world);

  // Expand to Tier 3 (13 territories).
  for (const t of freeOthers) {
    if (ownedTerritories(s.world, 'cardora').length >= EMPIRE_TIER3_TERRITORIES) break;
    t.ownerFactionId = 'cardora';
  }
  syncHumanEmpireScale(s);
  assert.equal(fac.maxCommandBudget, 4, 'Tier 3 grants maxCommandBudget 4');
  assert.equal(vanguard.maxStrength, 6000, 'Tier 3 expands vanguard cap by +1000');
  assert.equal(guard.maxStrength, 5500, 'Tier 3 expands guard cap by +1000');
  validateRegionalWorldState(s.world);
});

check('EC25_ALL_15_FACTION_TRAITS_AND_COST_MODIFIERS', () => {
  assert.equal(WESTERN_FACTION_IDS.length, 15);
  for (const id of WESTERN_FACTION_IDS) {
    const tr = factionTraitOf(id);
    assert.ok(tr && tr.name.length > 0 && tr.summary.length > 0, `trait defined for ${id}`);
  }
  assert.equal(Object.keys(FACTION_TRAITS).length, 15);
  // Check representative discounts match their lore traits
  assert.ok(developCostFor('scholeria', 0) < developCostFor('varken', 0), 'Scholeria develops cheaper');
  assert.ok(fortifyCostFor('rovain', 0) < FORTIFY_COST[0], 'Rovain fortifies cheaper');
  assert.ok(sabotageCostFor('velasie') < SABOTAGE_COST, 'Velasie sabotages cheaper');
  assert.ok(giftCostFor('arkel_holy_city') < GIFT_COST, 'Arkel sends diplomatic gifts cheaper');

  // Nerva food yield > plain owner on the same territory
  const s = session(1, 'nerva');
  const tId = ownedTerritories(s.world, 'nerva')[0];
  const nervaFood = territoryYield(s.world, tId).food;
  s.world.territories[tId].ownerFactionId = 'varken';
  const varkenFood = territoryYield(s.world, tId).food;
  assert.ok(nervaFood > varkenFood, 'Nerva produces more food from the same land');
});

check('EC26_TERRAIN_AND_TRAIT_GRAND_BATTLE_EFFECTS', () => {
  assert.equal(terrainForTerritory('북방 산록', 't1'), 'hills');
  assert.equal(terrainForTerritory('남부 하곡', 't2'), 'river');
  assert.equal(terrainForTerritory('서부 삼림', 't3'), 'woods');
  assert.equal(terrainForTerritory('중앙 평야', 't4'), 'plain');

  // Cavalry hits harder on plain than on river, and Varken cavalry trait amplifies charge damage
  const plain = createGrandBattle(7, defaultGrandFormation(), 'aggressive', true, { terrainId: 'plain' });
  const river = createGrandBattle(7, defaultGrandFormation(), 'aggressive', true, { terrainId: 'river' });
  const varkenPlain = createGrandBattle(7, defaultGrandFormation(), 'aggressive', true, { terrainId: 'plain', playerUnitMods: factionTraitOf('varken')!.unitMods });
  deployPlayerNow(plain, 'cavalry');
  deployPlayerNow(river, 'cavalry');
  deployPlayerNow(varkenPlain, 'cavalry');
  assert.ok(plain.enemyMen < river.enemyMen, 'cavalry deals more charge damage on plain than river');
  assert.ok(varkenPlain.enemyMen < plain.enemyMen, 'Varken cavalry trait deals extra charge damage');

  // River extends shield wall duration over plain; hills extend archer duration over woods
  const riverInf = createGrandBattle(9, defaultGrandFormation(), 'steadfast', true, { terrainId: 'river' });
  const plainInf = createGrandBattle(9, defaultGrandFormation(), 'steadfast', true, { terrainId: 'plain' });
  deployPlayerNow(riverInf, 'infantry');
  deployPlayerNow(plainInf, 'infantry');
  assert.ok(riverInf.playerShieldUntil > plainInf.playerShieldUntil, 'river extends infantry shield wall');

  const hillsArc = createGrandBattle(9, defaultGrandFormation(), 'mobile', true, { terrainId: 'hills' });
  const woodsArc = createGrandBattle(9, defaultGrandFormation(), 'mobile', true, { terrainId: 'woods' });
  deployPlayerNow(hillsArc, 'archer');
  deployPlayerNow(woodsArc, 'archer');
  assert.ok(hillsArc.playerArchersUntil > woodsArc.playerArchersUntil, 'hills extend archer volley over woods');
  assert.ok(GRAND_TERRAIN_META.hills.archerDmgMul > GRAND_TERRAIN_META.woods.archerDmgMul);
});

check('EC27_COMMANDER_STRATEGIC_PERKS', () => {
  // Every western faction's vanguard and guard commanders have distinct perks
  for (const id of WESTERN_FACTION_IDS) {
    const vp = commanderPerkOf(`${id}_vanguard_commander`);
    const gp = commanderPerkOf(`${id}_guard_commander`);
    assert.ok(vp.name && gp.name, `perks defined for ${id}`);
    assert.notEqual(vp.id, gp.id, `${id} vanguard and guard have complementary perks`);
  }
  // Find a faction whose guard commander is a forager, and one with iron_warden, and one with drillmaster
  const foragerFac = WESTERN_FACTION_IDS.find(id => commanderPerkOf(`${id}_guard_commander`).id === 'forager')!;
  const drillFac = WESTERN_FACTION_IDS.find(id =>
    commanderPerkOf(`${id}_vanguard_commander`).id === 'drillmaster'
    || commanderPerkOf(`${id}_guard_commander`).id === 'drillmaster')!;
  assert.ok(foragerFac && drillFac, 'forager and drillmaster exist among 15 western factions');

  // Forager discounts reinforcement cost relative to non-forager commander in the same faction
  const sf = session(1, foragerFac);
  const vForce = sf.world.forces[`${foragerFac}_vanguard`];
  const gForce = sf.world.forces[`${foragerFac}_guard`];
  vForce.strength = 3000;
  gForce.strength = 3000;
  const vCost = reinforcement(sf.world, vForce.id)!.cost;
  const gCost = reinforcement(sf.world, gForce.id)!.cost;
  assert.ok(gCost < vCost, `forager guard reinforces cheaper (${gCost} < ${vCost})`);

  // Drillmaster becomes veteran after 1 field battle instead of 2
  const sd = session(1, drillFac);
  const drillForceId = commanderPerkOf(`${drillFac}_vanguard_commander`).id === 'drillmaster'
    ? `${drillFac}_vanguard` : `${drillFac}_guard`;
  const normalForceId = drillForceId.endsWith('_vanguard') ? `${drillFac}_guard` : `${drillFac}_vanguard`;
  sd.world.forceExperience = { [drillForceId]: 1, [normalForceId]: 1 };
  assert.equal(isVeteranForce(sd.world, drillForceId), true, 'drillmaster reaches veteran after 1 battle');
  assert.equal(isVeteranForce(sd.world, normalForceId), false, 'non-drillmaster still needs 2 battles');
});

check('EC28_CAPTIVE_OFFICER_CAPTURE_RECRUIT_RANSOM_RELEASE', () => {
  const s = session(2, 'cardora');
  const eco = s.world.economy!;
  eco.factions.cardora.gold = 1000;
  const enemyFac = 'varken';
  const targetTid = ownedTerritories(s.world, enemyFac)[0];
  // Deterministically capture 3 distinct officers from varken across different battle salts
  let tries = 0;
  while ((eco.captives?.length ?? 0) < 3 && tries < 40) {
    maybeCaptureEnemyOfficer(s.world, 'cardora', 'cardora_vanguard_commander', enemyFac, targetTid, `test:${tries}`, true);
    tries += 1;
  }
  assert.equal(eco.captives?.length, 3, 'captured 3 distinct enemy officers without duplicates');
  const [c1, c2, c3] = eco.captives!;
  assert.equal(new Set([c1.officer.id, c2.officer.id, c3.officer.id]).size, 3);

  // 1. Recruit c1 -> joins battle roster immediately
  const recruitCost = captiveRecruitCostFor(s.world, 'cardora', c1);
  const goldBeforeRecruit = eco.factions.cardora.gold;
  recruitCaptiveOfficer(s, c1.id);
  assert.equal(eco.factions.cardora.gold, goldBeforeRecruit - recruitCost);
  assert.ok(eco.recruitedOfficers?.cardora?.some(o => o.id === c1.officer.id), 'recruited officer stored');
  const setup = fieldBattleSetup(s.world, 'cardora', {
    attackerForceId: 'cardora_vanguard',
    defenderForceId: `${enemyFac}_vanguard`,
    targetTerritoryId: targetTid,
    estimatedStrength: 4000,
  });
  assert.ok(setup.roster.some(o => o.id === c1.officer.id), 'recruited enemy officer enters field battle advisor roster');
  assert.ok(setup.playerCommanderPerkLabel && setup.enemyCommanderPerkLabel, 'setup exposes commander perk labels');

  // 2. Ransom c2 -> adds gold to player treasury
  const goldBeforeRansom = eco.factions.cardora.gold;
  const { goldReceived } = ransomCaptiveOfficer(s, c2.id);
  assert.ok(goldReceived >= 120 && eco.factions.cardora.gold === goldBeforeRansom + goldReceived);

  // 3. Release c3 -> increases goodwill and reduces betrayal infamy
  eco.infamy = { cardora: 5 };
  const { goodwillAfter, infamyAfter } = releaseCaptiveOfficer(s, c3.id);
  assert.equal(goodwillAfter, 1);
  assert.equal(infamyAfter, 3);
  assert.equal(eco.captives?.length, 0);
  validateRegionalWorldState(s.world);
});

check('EC29_GRAND_BATTLE_MOMENTUM_AND_COUNTERS', () => {
  // 1. Command Momentum prevents immediate double-card mashing
  const b = createGrandBattle(42, defaultGrandFormation(), 'aggressive', true, { terrainId: 'plain', enemyFormationId: 'standard' });
  assert.equal(b.playerCmd, START_CMD);
  assert.equal(b.enemyCmd, START_CMD);
  assert.equal(canDeployCard(b, 'player', 'cavalry'), true);
  assert.ok(deployPlayerNow(b, 'cavalry') !== null, 'opening card succeeds with START_CMD');
  assert.equal(b.playerCmd, START_CMD - DEPLOY_COST.cavalry);
  assert.equal(canDeployCard(b, 'player', 'infantry'), false, 'cannot spam second card without momentum');
  assert.equal(deployPlayerNow(b, 'infantry'), null);

  // 2. Archer pierces active Shield Wall (extra instant damage + cuts shield duration)
  const bPierce = createGrandBattle(11, defaultGrandFormation(), 'steadfast', true, { terrainId: 'plain' });
  const bNormal = createGrandBattle(11, defaultGrandFormation(), 'steadfast', true, { terrainId: 'plain' });
  bPierce.enemyShieldUntil = 5.0;
  deployPlayerNow(bPierce, 'archer');
  deployPlayerNow(bNormal, 'archer');
  assert.ok(bPierce.enemyMen < bNormal.enemyMen, 'archer deals piercing damage against enemy shield wall');
  assert.ok(bPierce.enemyShieldUntil < 5.0, 'archer shreds enemy shield wall duration');

  // 3. Cavalry overruns active Archers (extra damage + scatters archers)
  const bOverrun = createGrandBattle(12, defaultGrandFormation(), 'mobile', true, { terrainId: 'plain' });
  const bOpen = createGrandBattle(12, defaultGrandFormation(), 'mobile', true, { terrainId: 'plain' });
  bOverrun.enemyArchersUntil = 5.0;
  deployPlayerNow(bOverrun, 'cavalry');
  deployPlayerNow(bOpen, 'cavalry');
  assert.ok(bOverrun.enemyMen < bOpen.enemyMen, 'cavalry deals overrun bonus against exposed archers');
  assert.equal(bOverrun.enemyArchersUntil, -1, 'cavalry scatters enemy archers');

  // 4. Infantry Shield Wall blocks & punishes Cavalry charge (-men, -front, -cmd)
  const bBlock = createGrandBattle(13, defaultGrandFormation(), 'steadfast', true, { terrainId: 'plain' });
  bBlock.enemyShieldUntil = 5.0;
  const menBefore = bBlock.playerMen;
  const out = deployPlayerNow(bBlock, 'cavalry');
  assert.equal(out?.cavalryBlocked, 'player');
  assert.ok(bBlock.playerMen < menBefore, 'blocked cavalry suffers heavy self casualties');
  assert.ok(bBlock.front < 0, 'blocked cavalry loses frontline');

  // 5. Holding during decision awards +HOLD_CMD_BONUS momentum
  const bHold = createGrandBattle(14, defaultGrandFormation(), 'mobile', true, { terrainId: 'plain' });
  bHold.playerCmd = 50;
  openDecisionMoment(bHold);
  commitGrandDecision(bHold, 'none');
  assert.equal(bHold.playerCmd, 50 + HOLD_CMD_BONUS, 'holding grants command momentum bonus');

  // 6. Enemy performs reactive live deploy during clash without waiting for decision pause
  const bLive = createGrandBattle(15, defaultGrandFormation(), 'aggressive', true, { terrainId: 'plain' });
  deployPlayerNow(bLive, 'archer'); // exposes player archers -> enemy AI should react with live cavalry!
  let enemyActedLive = false;
  for (let i = 0; i < 60; i++) {
    const res = stepGrandClash(bLive, 0.1);
    if (bLive.lastOutcome && bLive.lastOutcome.playerDeploy === 'none' && bLive.lastOutcome.enemyDeploy !== 'none') {
      enemyActedLive = true;
      break;
    }
    if (res !== 'continue') break;
  }
  assert.equal(enemyActedLive, true, 'enemy deploys reactively in real-time during clash');
});

check('EC30_SEASONS_COURT_EVENTS_AND_NPC_WHISPERS', () => {
  // 1. 4-Season cycle: Spring (R1), Summer (R2), Autumn (R3), Winter (R4), Year 2 Spring (R5)
  assert.equal(seasonOf(1).id, 'spring');
  assert.equal(seasonOf(1).devCostMul, 0.85);
  assert.equal(seasonOf(2).id, 'summer');
  assert.equal(seasonOf(3).id, 'autumn');
  assert.equal(seasonOf(3).foodMul, 1.25);
  assert.equal(seasonOf(4).id, 'winter');
  assert.equal(seasonOf(4).upkeepMul, 1.35);
  assert.equal(seasonOf(5).year, 2);
  assert.equal(seasonOf(5).id, 'spring');

  // 2. Seasonal modifiers affect develop cost (Spring discount) and Winter food upkeep
  assert.ok(developCostFor('cardora', 0, 1) < developCostFor('cardora', 0, 2), 'spring discounts territory development');
  const s = session(5, 'cardora');
  const springLedger = ledger(s.world, 'cardora');
  s.world.round = 4; // Winter
  const winterLedger = ledger(s.world, 'cardora');
  assert.ok(winterLedger.upkeep > springLedger.upkeep, 'winter raises military food upkeep');
  assert.ok(winterLedger.food < springLedger.food, 'winter reduces food harvest');

  // 3. Court & Frontline NPC Dilemma Events trigger deterministically every 2 rounds starting R2
  const sEv = session(7, 'cardora');
  sEv.world.economy!.factions.cardora.gold = 1000;
  sEv.world.economy!.factions.cardora.food = 1000;
  assert.equal(maybeTriggerCourtEvent(sEv.world, 'cardora'), null, 'no court event on round 1');
  sEv.world.round = 2;
  const ev = maybeTriggerCourtEvent(sEv.world, 'cardora');
  assert.ok(ev && ev.choices.length >= 2 && ev.dialogue.length > 0, 'court event spawns on round 2');
  assert.equal(maybeTriggerCourtEvent(sEv.world, 'cardora')?.id, ev.id, 'pending event does not duplicate');
  const picked = ev.choices[0];
  const outcome = resolveCourtEventChoice(sEv.world, 'cardora', picked.id);
  assert.ok(outcome.reactionLine.length > 0 && outcome.summary.length > 0, 'resolving returns NPC reaction & summary');
  assert.equal(sEv.world.economy!.pendingCourtEvent, undefined, 'pending event cleared after choice');
  assert.ok(sEv.world.economy!.seenCourtEvents?.includes(ev.id), 'event recorded in seenCourtEvents');
  validateRegionalWorldState(sEv.world);
  assert.ok(serializeRegionalWorldState(sEv.world).includes(ev.id), 'court event history persists in save JSON');

  // 4. Contextual NPC Commander Whispers react to opening, winter, and food crisis
  const sW = session(1, 'cardora');
  const wOpen = commanderWhisper(sW.world, 'cardora');
  assert.ok(wOpen && wOpen.text.length > 0 && wOpen.tone === 'info', 'opening whisper renders');
  sW.world.round = 4;
  const wWinter = commanderWhisper(sW.world, 'cardora');
  assert.ok(wWinter && wWinter.text.includes('겨울') && wWinter.tone === 'warn', 'winter whisper warns of upkeep');
  sW.world.economy!.factions.cardora.food = 50;
  const wStarve = commanderWhisper(sW.world, 'cardora');
  assert.ok(wStarve && wStarve.tone === 'urgent', 'low food triggers urgent commander whisper');
});

check('EC31_PLAYABLE_COMBAT_TUTORIAL_DRILLS', () => {
  const b = createGrandBattle(77, defaultGrandFormation(), 'aggressive', true, {
    playerMen: 2200,
    enemyMen: 1950,
    terrainId: 'plain',
  });
  const tut = createCombatTutorialState({ coachName: '교관', fromCampaign: true });
  assert.equal(tut.step, 'standoff');

  onTutorialChargeStart(b, tut);
  assert.equal(tut.step, 'counter_cav');
  assert.equal(isTutorialActionAllowed(tut, 'clash', 'infantry'), false, 'clash live deploy locked during scripted drills');

  // Drill 1: Infantry Shield Wall counters enemy Cavalry Charge
  prepareTutorialDecision(b, tut);
  assert.equal(isTutorialActionAllowed(tut, 'decision', 'cavalry'), false, 'wrong card blocked in drill 1');
  assert.equal(isTutorialActionAllowed(tut, 'decision', 'infantry'), true, 'infantry allowed in drill 1');
  const out1 = commitGrandDecision(b, 'infantry');
  assert.equal(out1.cavalryBlocked, 'enemy', 'drill 1 blocks scripted enemy cavalry');
  // During scripted drills, guardTutorialGuaranteedWin prevents premature enemy death
  b.enemyMen = 50;
  b.front = 95;
  guardTutorialGuaranteedWin(b, tut);
  assert.ok(b.enemyMen >= Math.ceil(b.enemyMax * 0.28), 'rebels stay standing until all 4 drills complete');
  assert.ok(b.front <= 68, 'frontline capped during scripted drills');
  advanceTutorialAfterDecision(b, tut, 'infantry');
  assert.equal(tut.step, 'pierce_shield');
  assert.equal(tut.drillsCompleted, 1);

  // Drill 2: Archer Volley pierces enemy Shield Wall
  b.clashSec = b.nextDecisionSec;
  prepareTutorialDecision(b, tut);
  assert.equal(isTutorialActionAllowed(tut, 'decision', 'archer'), true);
  const enemyBeforeDrill2 = b.enemyMen;
  commitGrandDecision(b, 'archer');
  assert.ok(b.enemyMen < enemyBeforeDrill2, 'drill 2 archer deals instant shield-piercing damage');
  advanceTutorialAfterDecision(b, tut, 'archer');
  assert.equal(tut.step, 'overrun_archer');

  // Drill 3: Cavalry Charge overruns exposed enemy Archers
  b.clashSec = b.nextDecisionSec;
  prepareTutorialDecision(b, tut);
  assert.equal(isTutorialActionAllowed(tut, 'decision', 'cavalry'), true);
  commitGrandDecision(b, 'cavalry');
  assert.equal(b.enemyArchersUntil, -1, 'drill 3 cavalry overruns and scatters enemy archers');
  advanceTutorialAfterDecision(b, tut, 'cavalry');
  assert.equal(tut.step, 'hold_momentum');

  // Drill 4: Hold line to build Command Momentum, then unlock free_finish
  b.clashSec = b.nextDecisionSec;
  prepareTutorialDecision(b, tut);
  assert.equal(isTutorialActionAllowed(tut, 'decision', 'none'), true);
  const cmdBeforeHold = b.playerCmd;
  commitGrandDecision(b, 'none');
  assert.equal(b.playerCmd, cmdBeforeHold + HOLD_CMD_BONUS, 'drill 4 holding awards command momentum');
  advanceTutorialAfterDecision(b, tut, 'none');
  assert.equal(tut.step, 'free_finish');
  assert.equal(tut.drillsCompleted, 4);
  assert.equal(isTutorialActionAllowed(tut, 'clash', 'cavalry'), true, 'free_finish unlocks live real-time deployment');

  // Guaranteed win: even if player takes heavy damage in free_finish, royal reinforcements rally
  b.playerMen = 100;
  b.front = -95;
  guardTutorialGuaranteedWin(b, tut);
  assert.ok(b.playerMen >= Math.ceil(b.playerMax * 0.36), 'tutorial player cannot lose to casualties');
  assert.ok(b.front >= -48, 'tutorial player cannot lose to frontline collapse');
});

check('EC32_CONQUERED_TERRITORY_PACIFICATION_AND_REBELLIONS', () => {
  // 1. Capturing an enemy territory marks it occupied with CAPTURE_UNREST and records formerOwner
  const s = session(19, 'cardora');
  const enemyTid = Object.values(s.world.territories).find(t => t.ownerFactionId !== 'cardora')!.id;
  const origOwner = s.world.territories[enemyTid].ownerFactionId;
  s.world.territories[enemyTid].ownerFactionId = 'cardora';
  // Evacuate any enemy force on enemyTid to keep world valid
  const enemyHome = Object.values(s.world.territories).find(t => t.ownerFactionId === origOwner && t.id !== enemyTid)!.id;
  for (const f of Object.values(s.world.forces)) {
    if (f.territoryId === enemyTid && f.factionId !== 'cardora') f.territoryId = enemyHome;
  }
  syncConqueredTerritories(s.world);
  const h = s.world.economy!.territories[enemyTid];
  assert.equal(h.occupied, true, 'newly conquered territory is marked occupied');
  assert.equal(h.formerOwner, origOwner, 'formerOwner is recorded');
  assert.ok(h.unrest >= CAPTURE_UNREST, 'conquered territory starts with elevated unrest');

  // 2. Ungarrisoned conquered territory rises by OCCUPIED_UNREST_DRIFT (+ TAX_UNREST.normal - adminDecay) and spawns a PendingRebellion at REVOLT_AT
  const adminDecay = factionTraitOf('cardora')?.unrestDecayBonus ?? 0;
  const netDrift = OCCUPIED_UNREST_DRIFT + TAX_UNREST.normal - adminDecay;
  const unrestBefore = h.unrest;
  settleEconomyRound(s.world);
  assert.equal(h.unrest, unrestBefore + netDrift, 'ungarrisoned occupied territory drifts upward');

  // Push to REVOLT_AT -> triggers PendingRebellion for human faction
  h.unrest = REVOLT_AT - netDrift;
  settleEconomyRound(s.world);
  const rebs = pendingHumanRebellions(s);
  assert.equal(rebs.length, 1, 'unrest reaching REVOLT_AT creates a playable PendingRebellion');
  assert.equal(rebs[0].territoryId, enemyTid);
  assert.equal(rebs[0].formerOwner, origOwner);
  assert.ok(rebs[0].rebelStrength >= 1000);

  // 3. Winning the rebellion suppression battle pacifies the territory and awards gold
  const goldBefore = s.world.economy!.factions.cardora.gold;
  const winRes = resolveHumanRebellionBattle(s, rebs[0].id, true, 0.15);
  assert.equal(winRes.won, true);
  assert.equal(h.occupied, false, 'crushing rebellion pacifies conquered territory');
  assert.ok(h.unrest <= PACIFY_UNREST_AT, 'crushing rebellion restores order');
  assert.ok(s.world.economy!.factions.cardora.gold > goldBefore, 'crushing rebellion loots rebel treasury');
  assert.equal(pendingHumanRebellions(s).length, 0);
  validateRegionalWorldState(s.world);

  // 4. Appeasing a rebellion spends gold + food and clears the rebellion
  h.occupied = true;
  h.unrest = REVOLT_AT;
  settleEconomyRound(s.world);
  const rebs2 = pendingHumanRebellions(s);
  assert.equal(rebs2.length, 1);
  s.world.economy!.factions.cardora.gold = 500;
  s.world.economy!.factions.cardora.food = 500;
  appeaseHumanRebellion(s, rebs2[0].id);
  assert.equal(s.world.economy!.factions.cardora.gold, 500 - REBELLION_APPEASE_GOLD);
  assert.equal(s.world.economy!.factions.cardora.food, 500 - REBELLION_APPEASE_FOOD);
  assert.equal(pendingHumanRebellions(s).length, 0);

  // 5. Pacifying via relief/feast clears occupied status once unrest <= PACIFY_UNREST_AT
  h.occupied = true;
  h.unrest = PACIFY_UNREST_AT + 10;
  const pacified = reliefHumanTerritory(s, enemyTid);
  assert.equal(pacified, true, 'relief bringing unrest <= PACIFY_UNREST_AT pacifies territory');
  assert.equal(h.occupied, false);

  // 6. Abandoning / losing rebellion on conquered territory defects back to formerOwner cleanly (preserving world invariants)
  h.occupied = true;
  h.formerOwner = origOwner;
  h.unrest = REVOLT_AT;
  settleEconomyRound(s.world);
  const rebs3 = pendingHumanRebellions(s);
  assert.equal(rebs3.length, 1);
  const loseRes = abandonHumanRebellion(s, rebs3[0].id);
  assert.equal(loseRes.won, false);
  assert.equal(loseRes.defectedTo, origOwner, 'abandoned conquered territory defects back to former owner');
  assert.equal(s.world.territories[enemyTid].ownerFactionId, origOwner);
  validateRegionalWorldState(s.world);
});

check('EC33_ANTI_TURTLE_TELEGRAPH_AND_TIER_SCALING', () => {
  // 1. Territory development + round + veteran + fortification scales battle tier 1 -> 2 -> 3
  const t1 = computeBattleDifficultyTier({ round: 1, territoryDeveloped: 0, territoryFortified: 0, enemyVeteran: false });
  assert.equal(t1.tier, 1, 'early undeveloped battle starts at Tier 1');
  const t2 = computeBattleDifficultyTier({ round: 6, territoryDeveloped: 1, territoryFortified: 0, enemyVeteran: false });
  assert.equal(t2.tier, 2, 'mid-campaign developed territory scales to Tier 2');
  assert.ok(t2.reasons.some(r => r.includes('영지 발전 1단계')));
  const t3 = computeBattleDifficultyTier({ round: 14, territoryDeveloped: 2, territoryFortified: 1, enemyVeteran: true });
  assert.equal(t3.tier, 3, 'late-campaign fortified developed veteran battle scales to Tier 3');
  assert.ok(BATTLE_TIER_META[3].telegraphSec < BATTLE_TIER_META[1].telegraphSec, 'higher tier tightens telegraph window');

  // 2. Proactive Archer Opening Volley deals immediate damage even without enemy shield wall
  const bArch = createGrandBattle(41, defaultGrandFormation(), 'aggressive', true, {
    playerMen: 2200,
    enemyMen: 2200,
    enemyTier: 1,
  });
  const enemyBeforeVolley = bArch.enemyMen;
  const frontBeforeVolley = bArch.front;
  const archOut = deployPlayerNow(bArch, 'archer');
  assert.ok(archOut, 'archer deploys immediately');
  assert.ok(bArch.enemyMen < enemyBeforeVolley, 'proactive archer deals opening volley damage immediately');
  assert.ok(bArch.front > frontBeforeVolley, 'proactive archer pushes frontline forward');

  // 3. Anti-turtle stall penalty: sitting at full momentum with no active play accelerates enemy & pushes front back
  const bStall = createGrandBattle(42, defaultGrandFormation(), 'balanced', true, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyTier: 1,
  });
  bStall.playerCmd = STALL_CMD_THRESHOLD + 6;
  bStall.enemyCmd = 10;
  bStall.nextDecisionSec = 99;
  bStall.enemyNextLiveSec = 99;
  const frontStart = bStall.front;
  for (let i = 0; i < 35; i++) stepGrandClash(bStall, 0.1);
  assert.ok(bStall.playerStallSec >= STALL_TRIGGER_SEC, 'stalling at capped momentum accumulates stall timer');
  assert.ok(bStall.front < frontStart - 1.5, 'stalling concedes frontline ground to the enemy');

  // 4. Live enemy telegraph queues before landing, allowing live Infantry Shield Wall counter!
  const bTg = createGrandBattle(43, defaultGrandFormation(), 'aggressive', true, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyTier: 1,
  });
  bTg.enemyCmd = 90;
  bTg.playerCmd = 75;
  bTg.nextDecisionSec = 99;
  bTg.enemyNextLiveSec = 0.2;
  // Step until telegraph appears
  let appeared = false;
  for (let i = 0; i < 15; i++) {
    stepGrandClash(bTg, 0.1);
    if (bTg.enemyTelegraph) {
      appeared = true;
      break;
    }
  }
  assert.equal(appeared, true, 'live enemy deploy queues a visible telegraph before resolving');
  // Force incoming cavalry telegraph so we can verify real-time Shield Wall block
  bTg.enemyTelegraph = {
    shownCard: 'cavalry',
    actualCard: 'cavalry',
    isFeint: false,
    feintDetected: false,
    masked: false,
    startedAt: bTg.clashSec,
    resolvesAt: bTg.clashSec + 0.5,
  };
  deployPlayerNow(bTg, 'infantry');
  for (let i = 0; i < 8; i++) stepGrandClash(bTg, 0.1);
  assert.equal(bTg.enemyTelegraph, null, 'telegraph clears after resolving');
  assert.equal(bTg.lastOutcome?.cavalryBlocked, 'enemy', 'raising shield wall during cavalry telegraph blocks the charge live');

  // 5. Tier 2 unscouted battle masks enemy telegraphs (Fog of War); Tier 3 triggers Last Stand below 40% HP
  const bFog = createGrandBattle(44, defaultGrandFormation(), 'balanced', false, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyTier: 2,
  });
  bFog.enemyCmd = 90;
  bFog.nextDecisionSec = 99;
  bFog.enemyNextLiveSec = 0.1;
  for (let i = 0; i < 10 && !bFog.enemyTelegraph; i++) stepGrandClash(bFog, 0.1);
  assert.ok(bFog.enemyTelegraph?.masked, 'Tier 2 unscouted battle masks live enemy telegraph');

  const bLast = createGrandBattle(45, defaultGrandFormation(), 'aggressive', true, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyTier: 3,
  });
  bLast.enemyMen = Math.floor(bLast.enemyMax * 0.35);
  bLast.nextDecisionSec = 99;
  bLast.enemyNextLiveSec = 99;
  stepGrandClash(bLast, 0.1);
  assert.equal(bLast.enemyLastStand, true, 'Tier 3 enemy enters Last Stand frenzy below 40% men');
});

check('EC34_PREBATTLE_FORMATIONS_BALANCE_AND_MATCHUP', () => {
  // 1. 4 base formations available with clean registry hook for future commander specialties
  const forms = availableBattleFormations();
  assert.deepEqual(forms.map(f => f.id), ['standard', 'spearhead', 'crane_wing', 'circle_shield']);

  // 2. Matchup triangle: spearhead > crane_wing > circle_shield > spearhead; standard is neutral vs all
  assert.equal(formationMatchup('spearhead', 'crane_wing'), 'advantage');
  assert.equal(formationMatchup('crane_wing', 'circle_shield'), 'advantage');
  assert.equal(formationMatchup('circle_shield', 'spearhead'), 'advantage');
  assert.equal(formationMatchup('spearhead', 'circle_shield'), 'disadvantage');
  assert.equal(formationMatchup('standard', 'spearhead'), 'neutral');
  assert.equal(formationMatchup('standard', 'crane_wing'), 'neutral');
  assert.equal(formationMatchup('standard', 'circle_shield'), 'neutral');

  // 3. Countering enemy formation grants meaningful (balanced) opening momentum & frontline edge
  const adv = createGrandBattle(51, { staffId: 'erin', battleFormationId: 'spearhead' }, 'balanced', true, {
    playerMen: 2200,
    enemyMen: 2200,
    enemyFormationId: 'crane_wing',
  });
  assert.equal(adv.formationMatchup, 'advantage');
  assert.ok(adv.playerCmd > START_CMD, 'spearhead into crane_wing starts with bonus momentum');
  assert.ok(adv.front > 0, 'spearhead into crane_wing starts with positive opening front');
  assert.ok(adv.liveBanner.includes('진형 우세'), 'advantage queues opening formation callout');

  // 4. Trade-off balance: circle_shield takes fewer casualties than spearhead under identical melee pressure
  const bCircle = createGrandBattle(52, { staffId: 'erin', battleFormationId: 'circle_shield' }, 'balanced', true, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyFormationId: 'standard',
  });
  const bSpear = createGrandBattle(52, { staffId: 'erin', battleFormationId: 'spearhead' }, 'balanced', true, {
    playerMen: 2400,
    enemyMen: 2400,
    enemyFormationId: 'standard',
  });
  bCircle.nextDecisionSec = 99;
  bCircle.enemyNextLiveSec = 99;
  bSpear.nextDecisionSec = 99;
  bSpear.enemyNextLiveSec = 99;
  for (let i = 0; i < 20; i++) {
    stepGrandClash(bCircle, 0.1);
    stepGrandClash(bSpear, 0.1);
  }
  assert.ok(bCircle.playerMen > bSpear.playerMen, 'circle_shield takes fewer casualties than spearhead in melee');

  // 5. Enemy formation selection is deterministic by seed/preset/terrain/tier
  const ef1 = pickEnemyBattleFormation(99, 'aggressive', 'plain', 2);
  const ef2 = pickEnemyBattleFormation(99, 'aggressive', 'plain', 2);
  assert.equal(ef1, ef2);
});

console.log(`Economy: ${passed}/34 PASS`);

