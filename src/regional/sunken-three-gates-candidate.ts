import {
  executeProposedCommand,
  type FactionAiContext,
  type ProposedCommand,
} from './ai.ts';
import { createNineTerritoryHumanPlayCandidateWorld } from './human-candidate.ts';
import { proposeSeededCommandForForce } from './seeded-ai.ts';
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import {
  appendRegionalHistory,
  currentFactionId,
} from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';

export const SUNKEN_THREE_GATES_GATE_PAIRS = {
  gray: ['kingdom_frontier', 'empire_kingdom_frontier'],
  bronze: ['empire_frontier', 'league_empire_frontier'],
  blackwater: ['league_frontier', 'kingdom_league_frontier'],
} as const satisfies Record<string, readonly [TerritoryId, TerritoryId]>;

export type SunkenThreeGatesGateId = keyof typeof SUNKEN_THREE_GATES_GATE_PAIRS;

export const SUNKEN_THREE_GATES_REQUIRED_GATES: Record<
  FactionId,
  readonly SunkenThreeGatesGateId[]
> = {
  kingdom: ['gray', 'blackwater'],
  empire: ['gray', 'bronze'],
  league: ['bronze', 'blackwater'],
};

export const SUNKEN_THREE_GATES_HOME_TERRITORIES: Record<FactionId, TerritoryId> = {
  kingdom: 'kingdom_home',
  empire: 'empire_home',
  league: 'league_home',
};

const requiredTerritoriesForGates = (
  gateIds: readonly SunkenThreeGatesGateId[],
): TerritoryId[] => [
  ...new Set(gateIds.flatMap(gateId => SUNKEN_THREE_GATES_GATE_PAIRS[gateId])),
];

export const SUNKEN_THREE_GATES_REQUIRED_TERRITORIES: Record<
  FactionId,
  readonly TerritoryId[]
> = {
  kingdom: requiredTerritoriesForGates(SUNKEN_THREE_GATES_REQUIRED_GATES.kingdom),
  empire: requiredTerritoriesForGates(SUNKEN_THREE_GATES_REQUIRED_GATES.empire),
  league: requiredTerritoriesForGates(SUNKEN_THREE_GATES_REQUIRED_GATES.league),
};

const setHomePresentationState = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
  name: string,
  pointNames: readonly [string, string],
): void => {
  const territory = world.territories[territoryId];
  territory.name = name;
  territory.defense = 0.1;
  territory.controlPoints = [
    { id: `${territoryId}_fort`, name: pointNames[0], kind: 'fort' },
    { id: `${territoryId}_castle`, name: pointNames[1], kind: 'castle' },
  ];
  territory.activeFront = null;
};

const setGateHalf = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
  name: string,
  pointNames: readonly [string, string],
): void => {
  const territory = world.territories[territoryId];
  territory.name = name;
  territory.defense = 0;
  territory.controlPoints = [
    { id: `${territoryId}_gate_1`, name: pointNames[0], kind: 'fort' },
    { id: `${territoryId}_gate_2`, name: pointNames[1], kind: 'fort' },
  ];
  territory.activeFront = null;
};

const refreshInitialEnemyReports = (world: RegionalWorldState): void => {
  for (const knowledge of Object.values(world.knowledge)) {
    for (const report of Object.values(knowledge.enemyForceReports)) {
      const force = world.forces[report.forceId];
      if (!force) continue;
      report.believedTerritoryId = force.territoryId;
      report.believedStatus = force.status;
      report.observedAtRound = 0;
    }
  }
};

/**
 * Headless-only world candidate for the paper-qualified
 * 《침강지의 세 관문》 Split-Gate Ring.
 *
 * This intentionally reuses the stable nine runtime Territory IDs and does
 * not register a HumanScenarioId, so the Codex graphics scenario selector
 * remains untouched while the regional rules can be validated.
 */
export function createSunkenThreeGatesCandidateWorld(seed = 42): RegionalWorldState {
  const world = createNineTerritoryHumanPlayCandidateWorld(seed);

  setHomePresentationState(world, 'kingdom_home', '백맥성', ['피난광장', '백맥성채']);
  setHomePresentationState(world, 'empire_home', '기록성', ['복원청', '봉인서고']);
  setHomePresentationState(world, 'league_home', '자유항', ['연맹시장', '수문성채']);

  setGateHalf(world, 'kingdom_frontier', '회백 서벽', ['백염보루', '회백문턱']);
  setGateHalf(world, 'empire_kingdom_frontier', '회백 동벽', ['단층감시소', '회백동문']);
  setGateHalf(world, 'empire_frontier', '청동 북단', ['청동방벽', '기록권문']);
  setGateHalf(world, 'league_empire_frontier', '청동 남단', ['남단석교', '청동수문']);
  setGateHalf(world, 'league_frontier', '흑수 북안', ['검은나루', '흑수권문']);
  setGateHalf(world, 'kingdom_league_frontier', '흑수 남안', ['남안보루', '침강수문']);

  // Preserve the paper-audited strength cycle:
  // kingdom(6000) > empire(4700) on gray,
  // empire(5800) > league(5400) on bronze,
  // league(4800) > kingdom(4500) on blackwater.
  world.forces.league_vanguard.territoryId = 'league_empire_frontier';
  world.forces.league_guard.territoryId = 'league_frontier';

  refreshInitialEnemyReports(world);
  validateRegionalWorldState(world);
  return world;
}

export function sunkenThreeGatesWinner(
  world: RegionalWorldState,
): FactionId | undefined {
  return world.factionOrder.find(factionId =>
    SUNKEN_THREE_GATES_REQUIRED_GATES[factionId]
      .every(gateId => sunkenThreeGatesGateController(world, gateId) === factionId)
  );
}

export function sunkenThreeGatesGateController(
  world: RegionalWorldState,
  gateId: SunkenThreeGatesGateId,
): FactionId | undefined {
  const [firstId, secondId] = SUNKEN_THREE_GATES_GATE_PAIRS[gateId];
  const first = world.territories[firstId];
  const second = world.territories[secondId];
  if (first.activeFront || second.activeFront) return undefined;
  if (first.ownerFactionId !== second.ownerFactionId) return undefined;
  return first.ownerFactionId;
}

export function sunkenThreeGatesAiContext(
  world: RegionalWorldState,
  factionId: FactionId,
): FactionAiContext {
  return {
    victoryTerritoryThreshold: null,
    objectiveTerritoryIds: SUNKEN_THREE_GATES_REQUIRED_TERRITORIES[factionId]
      .filter(territoryId => {
        const territory = world.territories[territoryId];
        return territory.ownerFactionId !== factionId || territory.activeFront !== null;
      }),
  };
}

export function runSunkenThreeGatesAiPhase(
  world: RegionalWorldState,
): { proposals: ProposedCommand[]; winnerFactionId?: FactionId } {
  validateRegionalWorldState(world);
  const factionId = currentFactionId(world);
  const forceIds = Object.values(world.forces)
    .filter(force => force.factionId === factionId)
    .map(force => force.id)
    .sort();
  const proposals: ProposedCommand[] = [];
  let decisionOrdinal = 0;

  for (const forceId of forceIds) {
    if (world.factions[factionId].commandBudget <= 0) break;
    if (!world.forces[forceId]) continue;

    const proposal = proposeSeededCommandForForce(
      world,
      forceId,
      decisionOrdinal,
      sunkenThreeGatesAiContext(world, factionId),
    );
    decisionOrdinal += 1;
    proposals.push(proposal);
    appendRegionalHistory(world, 'ai_choice', {
      factionId,
      forceId,
      kind: proposal.kind,
      targetTerritoryId: proposal.targetTerritoryId,
      priorityBand: proposal.priorityBand,
      rationale: proposal.rationale,
      decisionOrdinal: decisionOrdinal - 1,
    });
    executeProposedCommand(world, proposal);

    const winnerFactionId = sunkenThreeGatesWinner(world);
    if (winnerFactionId) {
      validateRegionalWorldState(world);
      return { proposals, winnerFactionId };
    }
  }

  validateRegionalWorldState(world);
  return { proposals };
}
