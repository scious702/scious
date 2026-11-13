// The finished game as the player gets it (everything on): a save in the
// middle and a load carry on exactly as if nothing happened, the session
// survives the save file format, and a whole war runs to an end.
import assert from 'node:assert/strict';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  appointFrontCommander,
  createHumanScenarioWorld,
  defaultFieldPlan,
  delegateFieldBattle,
  deserializeRegionalWorldState,
  enableFullCampaign,
  endHumanPlayerPhase,
  humanDefenseSetup,
  resolveHumanDefense,
  serializeRegionalWorldState,
  setHumanTax,
  validateRegionalWorldState,
  WESTERN_V2_ADJACENCY,
  OPENING_GRACE_ROUNDS,
  buildFactionAiView,
  type HumanAdvanceResult,
  type HumanPlaySession,
} from '../src/regional/index.ts';

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

const start = (seed: number, faction: string): { s: HumanPlaySession; adv: HumanAdvanceResult } => {
  const s: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
  };
  enableFullCampaign(s);
  return { s, adv: settle(s, advanceToPlayerPhase(s)) };
};

const settle = (s: HumanPlaySession, first: HumanAdvanceResult): HumanAdvanceResult => {
  let adv = first;
  while (adv.awaitingDefense) {
    const setup = humanDefenseSetup(s);
    adv = resolveHumanDefense(s, delegateFieldBattle(s.world, s.playerFactionId, setup, defaultFieldPlan(setup), 'limited')).advance;
  }
  return adv;
};

const round = (s: HumanPlaySession): HumanAdvanceResult => {
  for (const f of Object.values(s.world.forces)) if (f.factionId === s.playerFactionId && !s.world.appointments?.[f.id]) appointFrontCommander(s, f.id, 'limited');
  return settle(s, endHumanPlayerPhase(s));
};

/** What a save keeps: the world; the rest of the session is rebuilt on load. */
const saveAndLoad = (s: HumanPlaySession): HumanPlaySession => ({
  world: deserializeRegionalWorldState(serializeRegionalWorldState(s.world)),
  playerFactionId: s.playerFactionId,
  rotateFactionOrderEachRound: s.rotateFactionOrderEachRound,
  scenarioId: s.scenarioId,
  fieldDefense: true,
  fieldBattlesForAll: true,
});

check('FG01_SAVE_AND_LOAD_CARRY_ON_IDENTICALLY', () => {
  const run = (reloadAt: number | null) => {
    let { s, adv } = start(11, 'serat');
    setHumanTax(s, 'high');
    for (let r = 0; r < 8 && !adv.winnerFactionId && !adv.defeatReason; r++) {
      if (r === reloadAt) s = saveAndLoad(s);
      adv = round(s);
    }
    return serializeRegionalWorldState(s.world);
  };
  assert.equal(run(3), run(null));
});

check('FG02_A_SAVE_KEEPS_EVERY_NEW_PART', () => {
  let { s, adv } = start(5, 'cardora');
  for (let r = 0; r < 4 && !adv.defeatReason; r++) adv = round(s);
  const back = saveAndLoad(s).world;
  for (const key of ['economy', 'lives', 'courts', 'mazeCity', 'appointments'] as const) assert.ok(back[key], `${key} survives`);
  assert.deepEqual(back.economy, s.world.economy);
  validateRegionalWorldState(back);
});

check('FG03_A_WHOLE_WAR_RUNS_TO_AN_END', () => {
  let { s, adv } = start(21, 'cardora');
  for (let r = 0; r < 90 && !adv.winnerFactionId && !adv.defeatReason; r++) adv = round(s);
  assert.ok(adv.winnerFactionId || adv.defeatReason, `the war ended (round ${s.world.round})`);
  validateRegionalWorldState(s.world);
  console.log(`  ended at round ${s.world.round}: ${adv.winnerFactionId ? `winner ${adv.winnerFactionId}` : `player out (${adv.defeatReason})`}`);
});

check('FG04_OPENING_GRACE_SPARES_THE_PLAYER_UNTIL_THEY_STRIKE', () => {
  for (const faction of ['varken', 'serat', 'kassel']) {
    let { s, adv } = start(3, faction);
    // The player only passes: never strikes first.
    for (let r = 0; r < 3 && !adv.defeatReason; r++) adv = settle(s, endHumanPlayerPhase(s));
    const hits = s.world.history.filter(h => h.round <= OPENING_GRACE_ROUNDS
      && /attack_resolved|territory_captured/.test(h.kind)
      && (h.data?.defenderFactionId === faction || h.data?.previousOwnerFactionId === faction));
    assert.equal(hits.length, 0, `${faction} was attacked during the grace`);
    assert.ok(buildFactionAiView(s.world, s.world.factionOrder.find(f => f !== faction)!).peaceWith?.includes(faction));
  }
});

check('FG05_THE_GAP_FREE_MAP_IS_THE_RULES_MAP', () => {
  const { s } = start(2, 'kassel');
  assert.equal(s.world.layout, 'v2');
  const ids = Object.keys(s.world.territories);
  for (const id of ids) {
    assert.deepEqual([...s.world.territories[id].adjacentTerritoryIds].sort(), [...WESTERN_V2_ADJACENCY[id]].sort(), `${id} borders as drawn`);
    for (const n of s.world.territories[id].adjacentTerritoryIds) assert.ok(s.world.territories[n].adjacentTerritoryIds.includes(id), `${id}↔${n}`);
  }
  // Every territory can be reached from every other.
  const seen = new Set([ids[0]]);
  const queue = [ids[0]];
  while (queue.length) for (const n of s.world.territories[queue.shift()!].adjacentTerritoryIds) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  assert.equal(seen.size, ids.length, 'the map is one piece');
  assert.ok(s.world.territories[s.world.mazeCity!].adjacentTerritoryIds.length >= 4, 'several realms reach the city');
});

console.log(`Full game: ${passed}/5 PASS`);
