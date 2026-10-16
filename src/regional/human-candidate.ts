import { createFirstRegionalWorld } from './fixture.ts';
import type { RegionalWorldState, TerritoryState } from './types.ts';
import { validateRegionalWorldState } from './validation.ts';

export const HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND = true;

export function createHumanPlayCandidateWorld(seed = 42): RegionalWorldState {
  const world = createFirstRegionalWorld(seed);
  for (const factionId of world.factionOrder) {
    world.commanders[`${factionId}_vanguard_commander`].doctrine = 'aggressive';
    world.commanders[`${factionId}_guard_commander`].doctrine = 'balanced';
  }
  return world;
}

const frontier = (
  id: TerritoryState['id'],
  name: string,
  ownerFactionId: TerritoryState['ownerFactionId'],
  adjacentTerritoryIds: TerritoryState['adjacentTerritoryIds'],
  controlPointName: string,
): TerritoryState => ({
  id,
  name,
  ownerFactionId,
  adjacentTerritoryIds,
  defense: 0,
  controlPoints: [{ id: `${id}_fort`, name: controlPointName, kind: 'fort' }],
  activeFront: null,
});

export function createNineTerritoryHumanPlayCandidateWorld(seed = 42): RegionalWorldState {
  const world = createHumanPlayCandidateWorld(seed);

  world.territories.kingdom_home.adjacentTerritoryIds = ['kingdom_frontier', 'kingdom_league_frontier'];
  world.territories.kingdom_frontier.adjacentTerritoryIds = ['kingdom_home', 'empire_kingdom_frontier'];
  world.territories.empire_home.adjacentTerritoryIds = ['empire_kingdom_frontier', 'empire_frontier'];
  world.territories.empire_frontier.adjacentTerritoryIds = ['empire_home', 'league_empire_frontier'];
  world.territories.league_home.adjacentTerritoryIds = ['league_empire_frontier', 'league_frontier'];
  world.territories.league_frontier.adjacentTerritoryIds = ['league_home', 'kingdom_league_frontier'];

  world.territories.kingdom_league_frontier = frontier(
    'kingdom_league_frontier',
    '서문 변경',
    'kingdom',
    ['league_frontier', 'kingdom_home'],
    '서문 보루',
  );
  world.territories.empire_kingdom_frontier = frontier(
    'empire_kingdom_frontier',
    '철문 변경',
    'empire',
    ['kingdom_frontier', 'empire_home'],
    '철문 보루',
  );
  world.territories.league_empire_frontier = frontier(
    'league_empire_frontier',
    '풍혈 변경',
    'league',
    ['empire_frontier', 'league_home'],
    '풍혈 보루',
  );

  world.forces.kingdom_guard.territoryId = 'kingdom_league_frontier';
  world.forces.empire_guard.territoryId = 'empire_kingdom_frontier';
  world.forces.league_guard.territoryId = 'league_empire_frontier';

  for (const knowledge of Object.values(world.knowledge)) {
    const kingdomGuard = knowledge.enemyForceReports.kingdom_guard;
    if (kingdomGuard) kingdomGuard.believedTerritoryId = 'kingdom_league_frontier';
    const empireGuard = knowledge.enemyForceReports.empire_guard;
    if (empireGuard) empireGuard.believedTerritoryId = 'empire_kingdom_frontier';
    const leagueGuard = knowledge.enemyForceReports.league_guard;
    if (leagueGuard) leagueGuard.believedTerritoryId = 'league_empire_frontier';
  }

  validateRegionalWorldState(world);
  return world;
}
