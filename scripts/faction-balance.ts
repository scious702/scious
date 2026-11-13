// Who wins the western campaign, how, and when, across many seeds. The
// player's realm is run by its own front commanders (so no faction gets a
// clumsy bot), with the economy and the victory conditions on.
//   npx tsx scripts/faction-balance.ts [games] [lastRound]
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  appointFrontCommander,
  createCourts,
  establishMazeCity,
  applyLayoutV2,
  createEconomy,
  createHumanScenarioWorld,
  createOfficerLives,
  defaultFieldPlan,
  delegateFieldBattle,
  endHumanPlayerPhase,
  humanDefenseSetup,
  ownedTerritories,
  resolveHumanDefense,
  statecraftVictory,
  type HumanPlaySession,
} from '../src/regional/index.ts';

const GAMES = Number(process.argv[2] ?? 8);
const LAST = Number(process.argv[3] ?? 80);

const play = (seed: number, faction: string) => {
  const s: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
    fieldDefense: true,
    fieldBattlesForAll: true,
  };
  // Every treasury runs on the AI's policy; the "player" realm only lends its seat.
  s.world.economy = createEconomy(s.world, []);
  s.world.lives = createOfficerLives(s.world, faction);
  applyLayoutV2(s.world);
  establishMazeCity(s.world);
  s.world.courts = createCourts(s.world);
  let adv = advanceToPlayerPhase(s);
  const settle = () => {
    while (adv.awaitingDefense) {
      const setup = humanDefenseSetup(s);
      adv = resolveHumanDefense(s, delegateFieldBattle(s.world, s.playerFactionId, setup, defaultFieldPlan(setup), 'limited')).advance;
    }
  };
  settle();
  let at30 = '';
  // Who holds the maze city, round by round.
  const holders: string[] = [];
  while (!adv.winnerFactionId && s.world.round <= LAST + 1) {
    if (adv.defeatReason) {
      // The seat's realm fell: hand the seat to another standing realm and carry on.
      const next = s.world.factionOrder.find(f => ownedTerritories(s.world, f).length > 0 && Object.values(s.world.forces).some(x => x.factionId === f));
      if (!next) break;
      s.playerFactionId = next;
      s.world.lives = { ...s.world.lives, ...createOfficerLives(s.world, next) };
      adv = advanceToPlayerPhase(s);
      settle();
      continue;
    }
    const seat = s.playerFactionId;
    for (const f of Object.values(s.world.forces)) if (f.factionId === seat && !s.world.appointments?.[f.id]) appointFrontCommander(s, f.id, 'limited');
    adv = endHumanPlayerPhase(s);
    settle();
    const cityOwner = s.world.mazeCity ? s.world.territories[s.world.mazeCity].ownerFactionId : '';
    if (holders.at(-1) !== cityOwner) holders.push(cityOwner);
    if (s.world.round === 30 && !at30) {
      at30 = [...s.world.factionOrder].map(f => [f, ownedTerritories(s.world, f).length] as const)
        .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([f, n]) => `${f} ${n}`).join(', ');
    }
  }
  const v = statecraftVictory(s.world);
  return { winner: adv.winnerFactionId ?? '-', kind: v?.kind ?? '-', round: s.world.round, at30, holders };
};

const FACTIONS = ['cardora', 'varken', 'serat', 'kassel', 'nerva', 'harzen', 'rovain', 'scholeria'];
const wins: Record<string, number> = {};
for (let i = 0; i < GAMES; i++) {
  const seed = 100 + i;
  const r = play(seed, FACTIONS[i % FACTIONS.length]);
  const key = r.winner.replace('(player out) ', '');
  wins[key] = (wins[key] ?? 0) + 1;
  console.log(`seed ${seed} (${FACTIONS[i % FACTIONS.length]}): ${r.winner} by ${r.kind} at R${r.round} · R30 leaders: ${r.at30}`);
  console.log(`  maze city: ${r.holders.length - 1} changes · ${r.holders.join(' → ')}${r.holders.at(-1) === r.winner ? ' (winner holds it)' : ''}`);
}
console.log('wins:', Object.entries(wins).sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${n}`).join(', '));
