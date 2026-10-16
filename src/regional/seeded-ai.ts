import type { RegionalWorldState } from './types.ts';
import {
  buildFactionAiView,
  executeProposedCommand,
  generateCommandCandidates,
  proposeWesternRecruitment,
  type FactionAiContext,
  type FactionAiView,
  type ProposedCommand,
} from './ai.ts';
import { currentFactionId, RegionalCommandError } from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';

export function deterministicHash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function seededIndex(key: string, count: number): number {
  if (!Number.isInteger(count) || count < 1) {
    throw new RegionalCommandError('seededIndex count must be a positive integer');
  }
  return deterministicHash32(key) % count;
}

const proposalFromCandidate = (
  view: FactionAiView,
  forceId: string,
  candidate: ReturnType<typeof generateCommandCandidates>[number],
): ProposedCommand => {
  const force = view.ownForces[forceId];
  if (!force) throw new RegionalCommandError(`AI view has no own Force ${forceId}`);
  const targetSuffix = candidate.targetTerritoryId ?? 'none';
  return {
    id: `proposal-r${view.round}-${forceId}-${candidate.kind}-${targetSuffix}`,
    factionId: view.factionId,
    commanderId: force.commanderId,
    forceId,
    kind: candidate.kind,
    ...(candidate.targetTerritoryId ? { targetTerritoryId: candidate.targetTerritoryId } : {}),
    proposedAtRound: view.round,
    priorityBand: candidate.priorityBand,
    rationale: candidate.rationale,
  };
};

export function proposeSeededCommandFromView(
  view: FactionAiView,
  forceId: string,
  campaignSeed: number,
  decisionOrdinal = 0,
): ProposedCommand {
  if (!Number.isFinite(campaignSeed)) {
    throw new RegionalCommandError('campaignSeed must be finite');
  }
  if (!Number.isInteger(decisionOrdinal) || decisionOrdinal < 0) {
    throw new RegionalCommandError('decisionOrdinal must be a non-negative integer');
  }
  const candidates = generateCommandCandidates(view, forceId);
  const highCandidates = candidates.filter(candidate => candidate.priorityBand === 'high');
  if (highCandidates.length <= 1) {
    return proposalFromCandidate(view, forceId, highCandidates[0] ?? candidates[0]);
  }
  const key = [
    campaignSeed,
    view.round,
    view.factionId,
    forceId,
    decisionOrdinal,
  ].join('|');
  const candidate = highCandidates[seededIndex(key, highCandidates.length)];
  return proposalFromCandidate(view, forceId, candidate);
}

export function proposeSeededCommandForForce(
  world: RegionalWorldState,
  forceId: string,
  decisionOrdinal = 0,
  context: FactionAiContext = {},
): ProposedCommand {
  validateRegionalWorldState(world);
  const factionId = currentFactionId(world);
  const force = world.forces[forceId];
  if (!force || force.factionId !== factionId) {
    throw new RegionalCommandError(`${forceId} is not an active-faction Force`);
  }
  return proposeSeededCommandFromView(
    buildFactionAiView(world, factionId, context),
    forceId,
    world.seed,
    decisionOrdinal,
  );
}

export function runSeededFactionCommands(world: RegionalWorldState): ProposedCommand[] {
  validateRegionalWorldState(world);
  const recruitment = proposeWesternRecruitment(world);
  if (recruitment) { executeProposedCommand(world, recruitment); return [recruitment]; }
  const factionId = currentFactionId(world);
  const forceIds = Object.values(world.forces)
    .filter(force => force.factionId === factionId)
    .map(force => force.id)
    .sort();
  const proposals: ProposedCommand[] = [];
  let decisionOrdinal = 0;
  for (const forceId of forceIds) {
    if (world.factions[factionId].commandBudget <= 0) break;
    const proposal = proposeSeededCommandForForce(world, forceId, decisionOrdinal);
    decisionOrdinal += 1;
    proposals.push(proposal);
    executeProposedCommand(world, proposal);
  }
  return proposals;
}
