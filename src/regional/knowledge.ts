import type {
  EnemyForceReport,
  FactionKnowledge,
  FactionId,
  ForceState,
  RegionalWorldState,
  TerritoryId,
} from './types.ts';
import {
  appendRegionalHistory,
  consumeProactiveCommand,
  RegionalCommandError,
  requireProactiveForce,
} from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';

export type KnowledgeFreshness = 'CURRENT' | 'RECENT' | 'STALE';

export const estimateObservedStrength = (strength: number): number =>
  Math.max(500, Math.round(strength / 500) * 500);

export function reportAgeRounds(
  report: Pick<EnemyForceReport, 'observedAtRound'>,
  currentRound: number,
): number {
  return Math.max(0, currentRound - report.observedAtRound);
}

export function reportFreshness(
  report: Pick<EnemyForceReport, 'observedAtRound'>,
  currentRound: number,
): KnowledgeFreshness {
  const age = reportAgeRounds(report, currentRound);
  if (age === 0) return 'CURRENT';
  if (age <= 2) return 'RECENT';
  return 'STALE';
}

export function territoryIntelFreshness(
  knowledge: FactionKnowledge,
  territoryId: TerritoryId,
  currentRound: number,
): KnowledgeFreshness | 'UNKNOWN' {
  const territoryObservation = knowledge.territoryObservations[territoryId];
  // A timestamp-only observation means "this Territory was observed", not
  // "this Territory was observed empty". Occupied freshness is carried by
  // EnemyForceReport; negative information requires explicit observedEmpty.
  let latestObserved = territoryObservation?.observedEmpty === true
    ? territoryObservation.observedAtRound
    : -1;
  for (const report of Object.values(knowledge.enemyForceReports)) {
    if (report.believedTerritoryId === territoryId) {
      latestObserved = Math.max(latestObserved, report.observedAtRound);
    }
  }
  return latestObserved < 0
    ? 'UNKNOWN'
    : reportFreshness({ observedAtRound: latestObserved }, currentRound);
}

const reportFromForce = (
  force: ForceState,
  observedAtRound: number,
): EnemyForceReport => ({
  forceId: force.id,
  believedTerritoryId: force.territoryId,
  estimatedStrength: estimateObservedStrength(force.strength),
  believedStatus: force.status,
  observedAtRound,
});

export interface ScoutResult {
  kind: 'scout_resolved';
  historyId: string;
  observedForceIds: string[];
  clearedForceIds: string[];
}

export interface TerritoryObservationResult {
  observedForceIds: string[];
  clearedForceIds: string[];
}

export function observeTerritoryForFaction(
  world: RegionalWorldState,
  factionId: FactionId,
  targetTerritoryId: TerritoryId,
): TerritoryObservationResult {
  const reports = world.knowledge[factionId].enemyForceReports;
  const visibleEnemyForces = Object.values(world.forces)
    .filter(
      candidate =>
        candidate.factionId !== factionId &&
        candidate.territoryId === targetTerritoryId,
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const visibleIds = new Set(visibleEnemyForces.map(candidate => candidate.id));

  const clearedForceIds = Object.values(reports)
    .filter(
      report =>
        report.believedTerritoryId === targetTerritoryId &&
        !visibleIds.has(report.forceId),
    )
    .map(report => report.forceId)
    .sort();

  for (const staleForceId of clearedForceIds) {
    delete reports[staleForceId];
  }
  for (const enemyForce of visibleEnemyForces) {
    reports[enemyForce.id] = reportFromForce(enemyForce, world.round);
  }
  world.knowledge[factionId].territoryObservations[targetTerritoryId] = {
    observedAtRound: world.round,
    ...(visibleEnemyForces.length === 0 ? { observedEmpty: true } : {}),
  };

  return {
    observedForceIds: visibleEnemyForces.map(enemyForce => enemyForce.id),
    clearedForceIds,
  };
}

export function scoutTerritory(
  world: RegionalWorldState,
  forceId: string,
  targetTerritoryId: TerritoryId,
): ScoutResult {
  validateRegionalWorldState(world);
  const { force, factionId } = requireProactiveForce(world, forceId);
  const currentTerritory = world.territories[force.territoryId];
  const targetTerritory = world.territories[targetTerritoryId];
  if (!targetTerritory) throw new RegionalCommandError(`unknown Territory ${targetTerritoryId}`);
  if (
    targetTerritoryId !== force.territoryId &&
    !currentTerritory.adjacentTerritoryIds.includes(targetTerritoryId)
  ) {
    throw new RegionalCommandError('SCOUT target must be current or adjacent Territory');
  }

  consumeProactiveCommand(world, force, factionId);
  const { observedForceIds, clearedForceIds } = observeTerritoryForFaction(
    world,
    factionId,
    targetTerritoryId,
  );
  const history = appendRegionalHistory(world, 'scout_resolved', {
    factionId,
    scoutForceId: forceId,
    territoryId: targetTerritoryId,
    observedForceIds,
    clearedForceIds,
  });
  validateRegionalWorldState(world);
  return {
    kind: 'scout_resolved',
    historyId: history.id,
    observedForceIds,
    clearedForceIds,
  };
}

export function getFactionReport(
  world: RegionalWorldState,
  factionId: FactionId,
  enemyForceId: string,
): EnemyForceReport | undefined {
  return world.knowledge[factionId].enemyForceReports[enemyForceId];
}
