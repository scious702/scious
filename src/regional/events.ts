import type { FactionId, RegionalHistoryEntry, RegionalWorldState, TerritoryId } from './types.ts';
import { observeTerritoryForFaction, territoryIntelFreshness } from './knowledge.ts';
import { deterministicHash32, seededIndex } from './seeded-ai.ts';
import { appendRegionalHistory, RegionalCommandError } from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';
import { isCampaignRoundStartPhase } from './campaign-rules.ts';

export type StrategicEventId = 'BORDER_INTEL' | 'FRONT_OPPORTUNITY';

export interface StrategicEventCandidate {
  candidateId: string;
  eventId: StrategicEventId;
  priority: number;
  factionId: FactionId;
  targetTerritoryId: TerritoryId;
}

export interface StrategicEventResolution {
  status:
    | 'disabled_round1'
    | 'already_resolved'
    | 'no_eligible'
    | 'not_triggered'
    | 'triggered';
  candidate?: StrategicEventCandidate;
  seedKey?: string;
  roll?: number;
  historyId?: string;
}

export const BORDER_INTEL_PRIORITY = 30;
export const FRONT_OPPORTUNITY_PRIORITY = 10;
export const STRATEGIC_EVENT_TRIGGER_PERCENT = 50;

const eventFreshnessAt = (
  world: RegionalWorldState,
  factionId: FactionId,
  territoryId: TerritoryId,
): 'CURRENT' | 'RECENT' | 'STALE' | 'UNKNOWN' => {
  return territoryIntelFreshness(world.knowledge[factionId], territoryId, world.round);
};

export function borderIntelCandidates(world: RegionalWorldState): StrategicEventCandidate[] {
  const candidates = new Map<string, StrategicEventCandidate>();
  for (const factionId of world.factionOrder) {
    for (const territory of Object.values(world.territories)) {
      if (territory.ownerFactionId !== factionId) continue;
      for (const adjacentTerritoryId of territory.adjacentTerritoryIds) {
        const adjacent = world.territories[adjacentTerritoryId];
        if (adjacent.ownerFactionId === factionId) continue;
        const freshness = eventFreshnessAt(world, factionId, adjacentTerritoryId);
        if (freshness !== 'STALE' && freshness !== 'UNKNOWN') continue;
        const candidateId = `BORDER_INTEL:${factionId}:${adjacentTerritoryId}`;
        candidates.set(candidateId, {
          candidateId,
          eventId: 'BORDER_INTEL',
          priority: BORDER_INTEL_PRIORITY,
          factionId,
          targetTerritoryId: adjacentTerritoryId,
        });
      }
    }
  }
  return [...candidates.values()].sort((a, b) =>
    a.candidateId < b.candidateId ? -1 : a.candidateId > b.candidateId ? 1 : 0,
  );
}

const latestBattleForTerritory = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
): RegionalHistoryEntry | undefined => {
  for (let index = world.history.length - 1; index >= 0; index -= 1) {
    const entry = world.history[index];
    if (entry.kind !== 'battle_resolved') continue;
    if (entry.data?.territoryId === territoryId) return entry;
  }
  return undefined;
};

export function frontOpportunityCandidates(world: RegionalWorldState): StrategicEventCandidate[] {
  const result: StrategicEventCandidate[] = [];
  for (const territory of Object.values(world.territories)) {
    if (!territory.activeFront) continue;
    const latestBattle = latestBattleForTerritory(world, territory.id);
    if (!latestBattle || latestBattle.round !== world.round - 1) continue;
    const attackerLoss = latestBattle.data?.attackerLoss;
    const defenderLoss = latestBattle.data?.defenderLoss;
    if (
      typeof attackerLoss !== 'number' ||
      typeof defenderLoss !== 'number' ||
      attackerLoss <= 0 ||
      defenderLoss <= 0
    ) {
      continue;
    }
    result.push({
      candidateId: `FRONT_OPPORTUNITY:${territory.ownerFactionId}:${territory.id}`,
      eventId: 'FRONT_OPPORTUNITY',
      priority: FRONT_OPPORTUNITY_PRIORITY,
      factionId: territory.ownerFactionId,
      targetTerritoryId: territory.id,
    });
  }
  return result.sort((a, b) =>
    a.candidateId < b.candidateId ? -1 : a.candidateId > b.candidateId ? 1 : 0,
  );
}

export function eligibleStrategicEventCandidates(
  world: RegionalWorldState,
): StrategicEventCandidate[] {
  return [...frontOpportunityCandidates(world), ...borderIntelCandidates(world)].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.candidateId < b.candidateId ? -1 : a.candidateId > b.candidateId ? 1 : 0;
  });
}

export function selectStrategicEventCandidate(
  world: RegionalWorldState,
  candidates: StrategicEventCandidate[],
  decisionOrdinal = 0,
): StrategicEventCandidate | undefined {
  if (candidates.length === 0) return undefined;
  if (!Number.isInteger(decisionOrdinal) || decisionOrdinal < 0) {
    throw new RegionalCommandError('event decisionOrdinal must be a non-negative integer');
  }
  const topPriority = Math.min(...candidates.map(candidate => candidate.priority));
  const topCandidates = candidates.filter(candidate => candidate.priority === topPriority);
  if (topCandidates.length === 1) return topCandidates[0];
  const seedKey = [world.seed, world.round, 'event-select', topPriority, decisionOrdinal].join('|');
  return topCandidates[seededIndex(seedKey, topCandidates.length)];
}

export function strategicEventTriggerRoll(
  world: RegionalWorldState,
  candidate: StrategicEventCandidate,
): { seedKey: string; roll: number; triggered: boolean } {
  const seedKey = [
    world.seed,
    world.round,
    candidate.eventId,
    candidate.candidateId,
    'trigger',
  ].join('|');
  const roll = deterministicHash32(seedKey) % 100;
  return {
    seedKey,
    roll,
    triggered: roll < STRATEGIC_EVENT_TRIGGER_PERCENT,
  };
}

const hasResolvedStrategicEventRound = (world: RegionalWorldState): boolean =>
  world.history.some(
    entry =>
      entry.round === world.round &&
      (entry.kind === 'event_triggered' || entry.kind === 'event_skipped'),
  );

const requireRoundStartWindow = (world: RegionalWorldState) => {
  if (!isCampaignRoundStartPhase(world)) {
    throw new RegionalCommandError('strategic event resolves only at round start');
  }
  for (const faction of Object.values(world.factions)) {
    if (faction.commandBudget !== faction.maxCommandBudget) {
      throw new RegionalCommandError('strategic event resolves before command budget is spent');
    }
  }
  if (Object.values(world.forces).some(force => force.actedThisRound)) {
    throw new RegionalCommandError('strategic event resolves before any Force acts');
  }
};

const applyBorderIntel = (
  world: RegionalWorldState,
  candidate: StrategicEventCandidate,
) => observeTerritoryForFaction(world, candidate.factionId, candidate.targetTerritoryId);

const applyFrontOpportunity = (
  world: RegionalWorldState,
  candidate: StrategicEventCandidate,
) => observeTerritoryForFaction(world, candidate.factionId, candidate.targetTerritoryId);

export function resolveRoundStartStrategicEvent(
  world: RegionalWorldState,
): StrategicEventResolution {
  validateRegionalWorldState(world);
  if (world.round === 1) return { status: 'disabled_round1' };
  // An eliminated roster leader can make a later phase the public first living
  // faction. That does not reopen an event already resolved in this round.
  if (world.campaignId === 'western_campaign_v0_1' && hasResolvedStrategicEventRound(world)) {
    return { status: 'already_resolved' };
  }
  requireRoundStartWindow(world);
  if (hasResolvedStrategicEventRound(world)) return { status: 'already_resolved' };

  const candidates = eligibleStrategicEventCandidates(world);
  if (candidates.length === 0) {
    const history = appendRegionalHistory(world, 'event_skipped', {
      reason: 'no_eligible',
      eligibleCandidateIds: [],
    });
    return { status: 'no_eligible', historyId: history.id };
  }

  appendRegionalHistory(world, 'event_eligible', {
    eligibleCandidateIds: candidates.map(candidate => candidate.candidateId),
    topPriority: candidates[0].priority,
  });

  const candidate = selectStrategicEventCandidate(world, candidates, 0)!;
  const { seedKey, roll, triggered } = strategicEventTriggerRoll(world, candidate);
  if (!triggered) {
    const history = appendRegionalHistory(world, 'event_skipped', {
      reason: 'trigger_roll',
      eventId: candidate.eventId,
      candidateId: candidate.candidateId,
      factionId: candidate.factionId,
      territoryId: candidate.targetTerritoryId,
      priority: candidate.priority,
      seedKey,
      roll,
    });
    return {
      status: 'not_triggered',
      candidate,
      seedKey,
      roll,
      historyId: history.id,
    };
  }

  const observation =
    candidate.eventId === 'BORDER_INTEL'
      ? applyBorderIntel(world, candidate)
      : applyFrontOpportunity(world, candidate);
  const history = appendRegionalHistory(world, 'event_triggered', {
    eventId: candidate.eventId,
    candidateId: candidate.candidateId,
    factionId: candidate.factionId,
    territoryId: candidate.targetTerritoryId,
    priority: candidate.priority,
    seedKey,
    roll,
    observedForceIds: observation.observedForceIds,
    clearedForceIds: observation.clearedForceIds,
  });
  validateRegionalWorldState(world);
  return {
    status: 'triggered',
    candidate,
    seedKey,
    roll,
    historyId: history.id,
  };
}
