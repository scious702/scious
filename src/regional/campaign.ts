import type { FactionId, RegionalWorldState } from './types.ts';
import type { ProposedCommand } from './ai.ts';
import { executeProposedCommand, proposeWesternRecruitment } from './ai.ts';
import { createFirstRegionalWorld } from './fixture.ts';
import { resolveRoundStartStrategicEvent } from './events.ts';
import { proposeSeededCommandForForce } from './seeded-ai.ts';
import {
  advanceFactionPhase,
  appendRegionalHistory,
  currentFactionId,
} from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';
import { countPublicTerritories, westernWinner, isCampaignRoundStartPhase, isWesternFactionEliminated } from './campaign-rules.ts';

export type CampaignTerminationReason = 'territorial_victory' | 'max_round' | 'deadlock';

export interface CampaignCommandTrace {
  round: number;
  factionId: FactionId;
  proposal: ProposedCommand;
}

export interface HeadlessCampaignSummary {
  seed: number;
  maxRound: number;
  endRound: number;
  terminationReason: CampaignTerminationReason;
  winnerFactionId?: FactionId;
  territoryCounts: Record<FactionId, number>;
  battleCount: number;
  captureCount: number;
  counterattackCount: number;
  scoutCount: number;
  redeployCount: number;
  triggeredEventCount: number;
  staleIntelDecisionCount: number;
  unknownIntelDecisionCount: number;
  totalCommandsProposed: number;
}

export interface HeadlessCampaignResult {
  world: RegionalWorldState;
  summary: HeadlessCampaignSummary;
  commandTrace: CampaignCommandTrace[];
}

export interface HeadlessCampaignOptions {
  rotateFactionOrderEachRound?: boolean;
}

const territoryCounts = (world: RegionalWorldState): Record<FactionId, number> => {
  return countPublicTerritories(world);
};

const winnerAtFour = (world: RegionalWorldState): FactionId | undefined => {
  if (world.campaignId === 'western_campaign_v0_1') return westernWinner(world);
  const counts = territoryCounts(world);
  return world.factionOrder.find(factionId => counts[factionId] >= 4);
};

const isMeaningfulRoundHistory = (kind: string): boolean =>
  [
    'battle_resolved',
    'territory_captured',
    'territory_captured_unopposed',
    'front_advanced',
    'front_advanced_unopposed',
    'front_counteradvanced',
    'force_redeployed',
    'scout_resolved',
    'force_routed',
    'force_displaced',
    'force_recovered',
    'force_rested',
    'force_recruited',
    'force_destroyed_no_retreat',
    'event_triggered',
  ].includes(kind);

const countHistory = (world: RegionalWorldState, kinds: string[]): number =>
  world.history.filter(entry => kinds.includes(entry.kind)).length;

const buildSummary = (
  world: RegionalWorldState,
  seed: number,
  maxRound: number,
  terminationReason: CampaignTerminationReason,
  commandTrace: CampaignCommandTrace[],
  winnerFactionId?: FactionId,
): HeadlessCampaignSummary => ({
  seed,
  maxRound,
  endRound: world.round,
  terminationReason,
  ...(winnerFactionId ? { winnerFactionId } : {}),
  territoryCounts: territoryCounts(world),
  battleCount: countHistory(world, ['battle_resolved']),
  captureCount: countHistory(world, ['territory_captured', 'territory_captured_unopposed']),
  counterattackCount: countHistory(world, ['front_counteradvanced']),
  scoutCount: countHistory(world, ['scout_resolved']),
  redeployCount: countHistory(world, ['force_redeployed']),
  triggeredEventCount: countHistory(world, ['event_triggered']),
  staleIntelDecisionCount: commandTrace.filter(entry => entry.proposal.rationale.includes('stale')).length,
  unknownIntelDecisionCount: commandTrace.filter(entry => entry.proposal.rationale.includes('unknown')).length,
  totalCommandsProposed: commandTrace.length,
});

export function runHeadlessCampaignFromWorld(
  initialWorld: RegionalWorldState,
  maxRound = 12,
  options: HeadlessCampaignOptions = {},
): HeadlessCampaignResult {
  if (!Number.isInteger(maxRound) || maxRound < 1) {
    throw new Error('maxRound must be a positive integer');
  }

  const world = structuredClone(initialWorld);
  const seed = world.seed;
  if (!Number.isFinite(seed)) throw new Error('campaign seed must be finite');
  const commandTrace: CampaignCommandTrace[] = [];
  let eventResolvedRound = 0;

  while (true) {
    validateRegionalWorldState(world);
    if (world.campaignId === 'western_campaign_v0_1') {
      const winnerFactionId = westernWinner(world);
      if (winnerFactionId) return {world,commandTrace,summary:buildSummary(world,seed,maxRound,'territorial_victory',commandTrace,winnerFactionId)};
    }

    if (isCampaignRoundStartPhase(world) && eventResolvedRound !== world.round) {
      resolveRoundStartStrategicEvent(world);
      eventResolvedRound = world.round;
    }

    const factionId = currentFactionId(world);
    const recruitment = proposeWesternRecruitment(world);
    if (recruitment) {
      commandTrace.push({ round: world.round, factionId, proposal: recruitment });
      appendRegionalHistory(world, 'ai_choice', { factionId, forceId: recruitment.forceId, kind: recruitment.kind,
        targetTerritoryId: recruitment.targetTerritoryId, priorityBand: recruitment.priorityBand, rationale: recruitment.rationale, decisionOrdinal: 0 });
      executeProposedCommand(world, recruitment);
    }
    const forceIds = Object.values(world.forces)
      .filter(force => force.factionId === factionId)
      .map(force => force.id)
      .sort();
    let decisionOrdinal = 0;

    for (const forceId of forceIds) {
      if (world.factions[factionId].commandBudget <= 0) break;
      if (!world.forces[forceId]) continue;

      const proposal = proposeSeededCommandForForce(world, forceId, decisionOrdinal);
      decisionOrdinal += 1;
      commandTrace.push({ round: world.round, factionId, proposal });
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

      const winnerFactionId = winnerAtFour(world);
      if (winnerFactionId) {
        validateRegionalWorldState(world);
        return {
          world,
          commandTrace,
          summary: buildSummary(
            world,
            seed,
            maxRound,
            'territorial_victory',
            commandTrace,
            winnerFactionId,
          ),
        };
      }
    }

    const isLastFaction = world.campaignId === 'western_campaign_v0_1'
      ? world.factionOrder.slice(world.activeFactionIndex + 1).every(id=>isWesternFactionEliminated(world,id))
      : world.activeFactionIndex === world.factionOrder.length - 1;
    if (isLastFaction) {
      const meaningfulThisRound = world.history.some(
        entry => entry.round === world.round && isMeaningfulRoundHistory(entry.kind),
      );
      if (!meaningfulThisRound) {
        validateRegionalWorldState(world);
        return {
          world,
          commandTrace,
          summary: buildSummary(world, seed, maxRound, 'deadlock', commandTrace),
        };
      }
      if (world.round >= maxRound) {
        validateRegionalWorldState(world);
        return {
          world,
          commandTrace,
          summary: buildSummary(world, seed, maxRound, 'max_round', commandTrace),
        };
      }
    }

    advanceFactionPhase(world, {
      rotateFactionOrderOnNewRound: options.rotateFactionOrderEachRound,
    });
  }
}

export function runHeadlessCampaign(
  seed: number,
  maxRound = 12,
  options: HeadlessCampaignOptions = {},
): HeadlessCampaignResult {
  if (!Number.isFinite(seed)) throw new Error('campaign seed must be finite');
  return runHeadlessCampaignFromWorld(createFirstRegionalWorld(seed), maxRound, options);
}
