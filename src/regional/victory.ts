// Ways to win the western campaign beyond holding every territory. On only
// when world.economy exists (new games); older worlds keep the one rule.
//
//   패권 (conquest)    hold more than half of the west
//   번영 (prosperity)  build up the land and fill the treasury
//   맹주 (overlord)    lead allies and tributaries (diplomacy)
//   연대기의 끝 (chronicle) at the last round, the realm with the best record
import {
  PROSPERITY_DEVELOPMENT, PROSPERITY_GOLD, PROSPERITY_ROUNDS, PROSPERITY_TERRITORIES, developmentOf, ownedTerritories, prosperityRounds,
} from './economy.ts';
import type { FactionId, RegionalWorldState } from './types.ts';
import { MAZE_CITY_SCORE, holdsMazeCity } from './maze-city.ts';

export type VictoryKind = 'total' | 'conquest' | 'prosperity' | 'overlord' | 'chronicle';

export const VICTORY_NAME: Record<VictoryKind, string> = {
  total: '서부 통일', conquest: '패권', prosperity: '번영', overlord: '맹주', chronicle: '연대기의 끝',
};

export const CONQUEST_TERRITORIES = 25;
export const OVERLORD_FOLLOWERS = 4;
export const LAST_ROUND = 80;


/** Realms that follow this one: allies, and those paying it tribute now. */
export const followersOf = (world: RegionalWorldState, f: FactionId): FactionId[] => {
  const payers = (world.economy?.tributes ?? []).filter(t => t.receiver === f && t.untilRound >= world.round).map(t => t.payer);
  // A coalition against a common threat is a passing arrangement, not a following.
  const sworn = (world.economy?.alliances ?? []).filter(x => !x.against && (x.a === f || x.b === f)).map(x => (x.a === f ? x.b : x.a));
  return [...new Set([...sworn, ...payers])].filter(x => ownedTerritories(world, x).length > 0).sort();
};

/** The chronicle's measure of a realm. */
export const realmScore = (world: RegionalWorldState, f: FactionId): number =>
  ownedTerritories(world, f).length * 10 + developmentOf(world, f) * 5
  + Math.floor((world.economy?.factions[f]?.gold ?? 0) / 100) + followersOf(world, f).length * 15
  + (holdsMazeCity(world, f) ? MAZE_CITY_SCORE : 0);

export interface VictoryProgress { kind: Exclude<VictoryKind, 'total'>; label: string; done: boolean; detail: string }

/** One realm's way toward each victory. */
export const victoryProgress = (world: RegionalWorldState, f: FactionId): VictoryProgress[] => {
  const land = ownedTerritories(world, f).length;
  const dev = developmentOf(world, f);
  const gold = world.economy?.factions[f]?.gold ?? 0;
  const followers = followersOf(world, f).length;
  return [
    { kind: 'conquest', label: VICTORY_NAME.conquest, done: land >= CONQUEST_TERRITORIES, detail: `영지 ${land} / ${CONQUEST_TERRITORIES}` },
    { kind: 'prosperity', label: VICTORY_NAME.prosperity, done: prosperityRounds(world, f) >= PROSPERITY_ROUNDS,
      detail: `개발 ${dev} / ${PROSPERITY_DEVELOPMENT} · 금 ${gold} / ${PROSPERITY_GOLD} · 영지 ${land} / ${PROSPERITY_TERRITORIES} · 유지 ${prosperityRounds(world, f)} / ${PROSPERITY_ROUNDS}라운드` },
    { kind: 'overlord', label: VICTORY_NAME.overlord, done: followers >= OVERLORD_FOLLOWERS, detail: `동맹·조공국 ${followers} / ${OVERLORD_FOLLOWERS}` },
    { kind: 'chronicle', label: VICTORY_NAME.chronicle, done: false, detail: `R${LAST_ROUND}에 가장 높은 기록 · 지금 ${realmScore(world, f)}점` },
  ];
};

/** Who has won, and how. Checked in faction order; the chronicle closes the war at the last round. */
export const statecraftVictory = (world: RegionalWorldState): { factionId: FactionId; kind: VictoryKind } | undefined => {
  if (!world.economy) return undefined;
  for (const f of world.factionOrder) {
    const met = victoryProgress(world, f).find(p => p.done);
    if (met) return { factionId: f, kind: met.kind };
  }
  if (world.round > LAST_ROUND) {
    const best = [...world.factionOrder].sort((a, b) => realmScore(world, b) - realmScore(world, a) || a.localeCompare(b))[0];
    return { factionId: best, kind: 'chronicle' };
  }
  return undefined;
};
