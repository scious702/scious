import type {
  CommanderState,
  FactionId,
  FactionState,
  FactionKnowledge,
  ForceState,
  RegionalWorldState,
  TerritoryId,
  TerritoryState,
} from './types.ts';

export const FIRST_FACTION_ORDER: FactionId[] = ['kingdom', 'empire', 'league'];

const factions = (): Record<FactionId, FactionState> => ({
  kingdom: { id: 'kingdom', commandBudget: 2, maxCommandBudget: 2 },
  empire: { id: 'empire', commandBudget: 2, maxCommandBudget: 2 },
  league: { id: 'league', commandBudget: 2, maxCommandBudget: 2 },
});

const territories = (): Record<string, TerritoryState> => ({
  kingdom_home: {
    id: 'kingdom_home',
    name: '왕도령',
    ownerFactionId: 'kingdom',
    adjacentTerritoryIds: ['kingdom_frontier', 'league_frontier'],
    defense: 0.1,
    controlPoints: [
      { id: 'kingdom_home_fort', name: '버들여울', kind: 'fort' },
      { id: 'kingdom_home_castle', name: '왕실 성채', kind: 'castle' },
    ],
    activeFront: null,
  },
  kingdom_frontier: {
    id: 'kingdom_frontier',
    name: '브란 변경',
    ownerFactionId: 'kingdom',
    adjacentTerritoryIds: ['kingdom_home', 'empire_home'],
    defense: 0,
    controlPoints: [{ id: 'kingdom_frontier_fort', name: '브란 남부', kind: 'fort' }],
    activeFront: null,
  },
  empire_home: {
    id: 'empire_home',
    name: '북부령',
    ownerFactionId: 'empire',
    adjacentTerritoryIds: ['kingdom_frontier', 'empire_frontier'],
    defense: 0.1,
    controlPoints: [
      { id: 'empire_home_fort', name: '북부 가도', kind: 'fort' },
      { id: 'empire_home_castle', name: '제국 전진기지', kind: 'castle' },
    ],
    activeFront: null,
  },
  empire_frontier: {
    id: 'empire_frontier',
    name: '북부 변경',
    ownerFactionId: 'empire',
    adjacentTerritoryIds: ['empire_home', 'league_home'],
    defense: 0,
    controlPoints: [{ id: 'empire_frontier_fort', name: '브란 나루', kind: 'fort' }],
    activeFront: null,
  },
  league_home: {
    id: 'league_home',
    name: '서부령',
    ownerFactionId: 'league',
    adjacentTerritoryIds: ['empire_frontier', 'league_frontier'],
    defense: 0.1,
    controlPoints: [
      { id: 'league_home_fort', name: '서부 여울', kind: 'fort' },
      { id: 'league_home_castle', name: '자유연맹 성채', kind: 'castle' },
    ],
    activeFront: null,
  },
  league_frontier: {
    id: 'league_frontier',
    name: '서부 변경',
    ownerFactionId: 'league',
    adjacentTerritoryIds: ['league_home', 'kingdom_home'],
    defense: 0,
    controlPoints: [{ id: 'league_frontier_fort', name: '돌십자로', kind: 'fort' }],
    activeFront: null,
  },
});

const commanders = (): Record<string, CommanderState> => ({
  kingdom_vanguard_commander: {
    id: 'kingdom_vanguard_commander',
    factionId: 'kingdom',
    doctrine: 'aggressive',
  },
  kingdom_guard_commander: {
    id: 'kingdom_guard_commander',
    factionId: 'kingdom',
    doctrine: 'balanced',
  },
  empire_vanguard_commander: {
    id: 'empire_vanguard_commander',
    factionId: 'empire',
    doctrine: 'aggressive',
  },
  empire_guard_commander: {
    id: 'empire_guard_commander',
    factionId: 'empire',
    doctrine: 'cautious',
  },
  league_vanguard_commander: {
    id: 'league_vanguard_commander',
    factionId: 'league',
    doctrine: 'balanced',
  },
  league_guard_commander: {
    id: 'league_guard_commander',
    factionId: 'league',
    doctrine: 'cautious',
  },
});

const readyForce = (
  id: string,
  factionId: FactionId,
  commanderId: string,
  territoryId: TerritoryId,
  strength: number,
): ForceState => ({
  id,
  factionId,
  commanderId,
  territoryId,
  strength,
  status: 'ready',
  routedAtRound: null,
  actedThisRound: false,
});

const forces = (): Record<string, ForceState> => ({
  kingdom_vanguard: readyForce(
    'kingdom_vanguard',
    'kingdom',
    'kingdom_vanguard_commander',
    'kingdom_frontier',
    6000,
  ),
  kingdom_guard: readyForce(
    'kingdom_guard',
    'kingdom',
    'kingdom_guard_commander',
    'kingdom_home',
    4500,
  ),
  empire_vanguard: readyForce(
    'empire_vanguard',
    'empire',
    'empire_vanguard_commander',
    'empire_frontier',
    5800,
  ),
  empire_guard: readyForce(
    'empire_guard',
    'empire',
    'empire_guard_commander',
    'empire_home',
    4700,
  ),
  league_vanguard: readyForce(
    'league_vanguard',
    'league',
    'league_vanguard_commander',
    'league_frontier',
    5400,
  ),
  league_guard: readyForce(
    'league_guard',
    'league',
    'league_guard_commander',
    'league_home',
    4800,
  ),
});

const estimateStrength = (strength: number): number =>
  Math.max(500, Math.round(strength / 500) * 500);

const initialKnowledge = (
  allForces: Record<string, ForceState>,
): Record<FactionId, FactionKnowledge> => {
  const result = {} as Record<FactionId, FactionKnowledge>;
  for (const factionId of FIRST_FACTION_ORDER) {
    const enemyForceReports: FactionKnowledge['enemyForceReports'] = {};
    for (const force of Object.values(allForces)) {
      if (force.factionId === factionId) continue;
      enemyForceReports[force.id] = {
        forceId: force.id,
        believedTerritoryId: force.territoryId,
        estimatedStrength: estimateStrength(force.strength),
        believedStatus: force.status,
        observedAtRound: 0,
      };
    }
    result[factionId] = { enemyForceReports, territoryObservations: {} };
  }
  return result;
};

export function createFirstRegionalWorld(seed = 42): RegionalWorldState {
  const initialForces = forces();
  return {
    version: 1,
    seed,
    round: 1,
    activeFactionIndex: 0,
    factionOrder: [...FIRST_FACTION_ORDER],
    factions: factions(),
    territories: territories(),
    forces: initialForces,
    commanders: commanders(),
    knowledge: initialKnowledge(initialForces),
    history: [],
  };
}
