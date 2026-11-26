import { coalitionTarget, jointWarTarget, peacePartners } from './economy.ts';
import type { BattlePowerModifiers } from './battle.ts';
import type {
  CommanderDoctrine,
  ControlPointKind,
  EnemyForceReport,
  FactionKnowledge,
  FactionId,
  ForceStatus,
  RegionalWorldState,
  TerritoryId,
} from './types.ts';
import {
  attackForce,
  BATTLE_POWER_EXPONENT,
  ownerBonusForBattle,
} from './battle.ts';
import { territoryIntelFreshness, scoutTerritory } from './knowledge.ts';
import {
  appendRegionalHistory,
  currentFactionId,
  redeployForce,
  RegionalCommandError,
  withdrawFrontAttacker,
  restForce,
  recruitWesternForce,
} from './transitions.ts';
import { listWesternRecruitmentCandidates, westernRecruitmentSlot, type WesternRecruitmentMode } from './western-recruitment.ts';
import { WESTERN_STARTING_PLACEMENT } from './western-campaign.ts';
import { validateRegionalWorldState } from './validation.ts';
import { assertCampaignActionOpen } from './campaign-rules.ts';

export type ProposedCommandKind = 'ATTACK' | 'SCOUT' | 'REDEPLOY' | 'WITHDRAW' | 'REST' | 'RECRUIT' | 'HOLD';
export type AiPriorityBand = 'high' | 'medium' | 'low';
export type AiIntelFreshness = 'CURRENT' | 'RECENT' | 'STALE' | 'UNKNOWN';

export interface ProposedCommand {
  id: string;
  factionId: FactionId;
  commanderId: string;
  forceId: string;
  kind: ProposedCommandKind;
  targetTerritoryId?: TerritoryId;
  proposedAtRound: number;
  priorityBand: AiPriorityBand;
  rationale: string;
  recruitmentMode?: WesternRecruitmentMode;
}

interface AiOwnForceView {
  id: string;
  factionId: FactionId;
  commanderId: string;
  territoryId: TerritoryId;
  strength: number;
  maxStrength?: number;
  status: ForceStatus;
  actedThisRound: boolean;
}

interface AiTerritoryView {
  id: TerritoryId;
  ownerFactionId: FactionId;
  adjacentTerritoryIds: TerritoryId[];
  defense: number;
  controlPointKinds: ControlPointKind[];
  activeFront: null | {
    attackerFactionId: FactionId;
    depth: number;
    ownAttackerForceId?: string;
    ownEntryTerritoryId?: TerritoryId;
  };
}

export interface FactionAiView {
  campaignId?: RegionalWorldState['campaignId'];
  round: number;
  factionId: FactionId;
  commandBudget: number;
  /** Own treasury, when the campaign has an economy. */
  gold?: number;
  /** The realm this faction's coalition stands against (public: the map shows who leads). */
  coalitionTarget?: FactionId;
  /** Realms at peace with this one (truces and alliances it made itself). */
  peaceWith?: FactionId[];
  /** The city on the Great Maze's rim, which every realm wants (public). */
  mazeCity?: TerritoryId;
  ownForces: Record<string, AiOwnForceView>;
  ownCommanderDoctrines: Record<string, CommanderDoctrine>;
  territories: Record<TerritoryId, AiTerritoryView>;
  enemyForceReports: Record<string, EnemyForceReport>;
  territoryObservations: FactionKnowledge['territoryObservations'];
  objectiveTerritoryIds: TerritoryId[];
  victoryTerritoryThreshold: number | null;
}

export interface FactionAiContext {
  objectiveTerritoryIds?: TerritoryId[];
  victoryTerritoryThreshold?: number | null;
}

export interface AiCandidate {
  kind: ProposedCommandKind;
  targetTerritoryId?: TerritoryId;
  priorityBand: AiPriorityBand;
  rationale: string;
}

export const FACTION_OBJECTIVES: Record<FactionId, TerritoryId[]> = {
  kingdom: ['empire_home', 'league_frontier'],
  empire: ['league_home', 'kingdom_frontier'],
  league: ['kingdom_home', 'empire_frontier'],
};

export function buildFactionAiView(
  world: RegionalWorldState,
  factionId: FactionId,
  context: FactionAiContext = {},
): FactionAiView {
  validateRegionalWorldState(world);
  const ownForces: Record<string, AiOwnForceView> = {};
  const ownCommanderDoctrines: Record<string, CommanderDoctrine> = {};

  for (const force of Object.values(world.forces)) {
    if (force.factionId !== factionId) continue;
    ownForces[force.id] = {
      id: force.id,
      factionId: force.factionId,
      commanderId: force.commanderId,
      territoryId: force.territoryId,
      strength: force.strength,
      ...(force.maxStrength!==undefined?{maxStrength:force.maxStrength}:{}),
      status: force.status,
      actedThisRound: force.actedThisRound,
    };
    ownCommanderDoctrines[force.commanderId] = world.commanders[force.commanderId].doctrine;
  }

  const territories = {} as Record<TerritoryId, AiTerritoryView>;
  for (const territory of Object.values(world.territories)) {
    const front = territory.activeFront;
    territories[territory.id] = {
      id: territory.id,
      ownerFactionId: territory.ownerFactionId,
      adjacentTerritoryIds: [...territory.adjacentTerritoryIds],
      defense: territory.defense,
      controlPointKinds: territory.controlPoints.map(point => point.kind),
      activeFront: front
        ? {
            attackerFactionId: front.attackerFactionId,
            depth: front.depth,
            ...(front.attackerFactionId === factionId
              ? {
                  ownAttackerForceId: front.attackerForceId,
                  ownEntryTerritoryId: front.entryTerritoryId,
                }
              : {}),
          }
        : null,
    };
  }

  return {
    ...(world.campaignId==='western_campaign_v0_1'?{campaignId:world.campaignId}:{}),
    round: world.round,
    factionId,
    commandBudget: world.factions[factionId].commandBudget,
    ...(world.economy ? { gold: world.economy.factions[factionId]?.gold ?? 0 } : {}),
    ...(world.economy && (coalitionTarget(world, factionId) ?? jointWarTarget(world, factionId))
      ? { coalitionTarget: coalitionTarget(world, factionId) ?? jointWarTarget(world, factionId) }
      : {}),
    ...(world.economy && peacePartners(world, factionId).length ? { peaceWith: peacePartners(world, factionId) } : {}),
    ...(world.mazeCity ? { mazeCity: world.mazeCity } : {}),
    ownForces,
    ownCommanderDoctrines,
    territories,
    enemyForceReports: structuredClone(world.knowledge[factionId].enemyForceReports),
    territoryObservations: structuredClone(world.knowledge[factionId].territoryObservations),
    objectiveTerritoryIds: [...(context.objectiveTerritoryIds ?? (world.campaignId === 'western_campaign_v0_1' ? [] : FACTION_OBJECTIVES[factionId]))],
    victoryTerritoryThreshold:
      context.victoryTerritoryThreshold === undefined ? (world.campaignId === 'western_campaign_v0_1' ? 49 : 4) : context.victoryTerritoryThreshold,
  };
}

const priorityRank: Record<AiPriorityBand, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const kindRank: Record<ProposedCommandKind, number> = {
  ATTACK: 0,
  SCOUT: 1,
  WITHDRAW: 2,
  REDEPLOY: 3,
  HOLD: 4,
  REST: 5,
  RECRUIT: 6,
};

const compareCandidates = (
  _view: FactionAiView,
  a: AiCandidate,
  b: AiCandidate,
): number => {
  const priorityDelta = priorityRank[a.priorityBand] - priorityRank[b.priorityBand];
  if (priorityDelta !== 0) return priorityDelta;
  const aTarget = a.targetTerritoryId;
  const bTarget = b.targetTerritoryId;
  if (aTarget && bTarget) {
    if (aTarget !== bTarget) return aTarget < bTarget ? -1 : 1;
  } else if (aTarget) {
    return -1;
  } else if (bTarget) {
    return 1;
  }
  return kindRank[a.kind] - kindRank[b.kind];
};

const reportsBelievedAt = (
  view: FactionAiView,
  territoryId: TerritoryId,
): EnemyForceReport[] =>
  Object.values(view.enemyForceReports).filter(
    report => report.believedTerritoryId === territoryId,
  );

const intelAt = (
  view: FactionAiView,
  territoryId: TerritoryId,
): { freshness: AiIntelFreshness; estimatedReadyStrength: number } => {
  const reports = reportsBelievedAt(view, territoryId);
  let estimatedReadyStrength = 0;
  for (const report of reports) {
    if (report.believedStatus === 'ready') estimatedReadyStrength += report.estimatedStrength;
  }
  return {
    freshness: territoryIntelFreshness(view, territoryId, view.round),
    estimatedReadyStrength,
  };
};

const battleControlPointKindForAi = (
  view: FactionAiView,
  territoryId: TerritoryId,
): ControlPointKind => {
  const territory = view.territories[territoryId];
  const rawIndex = territory.ownerFactionId === view.factionId
    ? Math.max(0, (territory.activeFront?.depth ?? 1) - 1)
    : Math.min(
        territory.activeFront?.depth ?? 0,
        territory.controlPointKinds.length - 1,
      );
  return territory.controlPointKinds[rawIndex];
};

const defenseAdjustedStrengthRatio = (
  view: FactionAiView,
  force: AiOwnForceView,
  targetTerritoryId: TerritoryId,
  estimatedReadyStrength: number,
): number => {
  if (estimatedReadyStrength <= 0) return Number.POSITIVE_INFINITY;
  const territory = view.territories[targetTerritoryId];
  const controlPointKind = battleControlPointKindForAi(view, targetTerritoryId);
  const ownerBonus = ownerBonusForBattle(territory.defense, controlPointKind);
  const ownerEquivalentStrengthMultiplier = Math.pow(
    1 + ownerBonus,
    1 / BATTLE_POWER_EXPONENT,
  );
  const rawRatio = force.strength / estimatedReadyStrength;
  return territory.ownerFactionId === view.factionId
    ? rawRatio * ownerEquivalentStrengthMultiplier
    : rawRatio / ownerEquivalentStrengthMultiplier;
};

const attackOrScoutCandidate = (
  view: FactionAiView,
  force: AiOwnForceView,
  doctrine: CommanderDoctrine,
  targetTerritoryId: TerritoryId,
): AiCandidate => {
  const intel = intelAt(view, targetTerritoryId);
  const ratio = defenseAdjustedStrengthRatio(
    view,
    force,
    targetTerritoryId,
    intel.estimatedReadyStrength,
  );

  if (doctrine === 'cautious') {
    if (intel.freshness === 'UNKNOWN' || intel.freshness === 'STALE') {
      return {
        kind: 'SCOUT',
        targetTerritoryId,
        priorityBand: 'high',
        rationale: `cautious_refresh_${intel.freshness.toLowerCase()}_intel`,
      };
    }
    if (intel.estimatedReadyStrength === 0 || ratio >= 1.15) {
      return {
        kind: 'ATTACK',
        targetTerritoryId,
        priorityBand: 'high',
        rationale:
          intel.freshness === 'RECENT'
            ? 'cautious_attack_on_recent_advantage'
            : 'cautious_attack_on_current_advantage',
      };
    }
    return {
      kind: 'HOLD',
      priorityBand: 'low',
      rationale:
        intel.freshness === 'RECENT'
          ? 'cautious_hold_against_recent_strength'
          : 'cautious_hold_against_current_strength',
    };
  }

  if (doctrine === 'balanced') {
    if (intel.freshness === 'UNKNOWN' || intel.freshness === 'STALE') {
      return {
        kind: 'SCOUT',
        targetTerritoryId,
        priorityBand: 'high',
        rationale: `balanced_refresh_${intel.freshness.toLowerCase()}_intel`,
      };
    }
    if (intel.estimatedReadyStrength === 0 || ratio >= 1.0) {
      return {
        kind: 'ATTACK',
        targetTerritoryId,
        priorityBand: 'high',
        rationale: 'balanced_attack_on_known_parity',
      };
    }
    if (intel.freshness === 'RECENT') {
      return {
        kind: 'SCOUT',
        targetTerritoryId,
        priorityBand: 'high',
        rationale: 'balanced_recheck_recent_disadvantage',
      };
    }
    return { kind: 'HOLD', priorityBand: 'low', rationale: 'balanced_hold_against_current_strength' };
  }

  if (intel.freshness === 'UNKNOWN' || intel.freshness === 'STALE') {
    return {
      kind: 'ATTACK',
      targetTerritoryId,
      priorityBand: 'high',
      rationale: `aggressive_press_on_${intel.freshness.toLowerCase()}_intel`,
    };
  }
  if (intel.estimatedReadyStrength === 0 || ratio >= 0.75) {
    return {
      kind: 'ATTACK',
      targetTerritoryId,
      priorityBand: 'high',
      rationale: 'aggressive_accept_known_risk',
    };
  }
  if (intel.freshness === 'RECENT') {
    return {
      kind: 'SCOUT',
      targetTerritoryId,
      priorityBand: 'medium',
      rationale: 'aggressive_recheck_recent_major_disadvantage',
    };
  }
  return { kind: 'HOLD', priorityBand: 'low', rationale: 'aggressive_hold_against_current_overmatch' };
};

const ownReadyForceAt = (
  view: FactionAiView,
  territoryId: TerritoryId,
  excludeForceId: string,
): boolean =>
  Object.values(view.ownForces).some(
    force =>
      force.id !== excludeForceId &&
      force.status === 'ready' &&
      force.territoryId === territoryId,
  );

const withObjectivePriority = (
  view: FactionAiView,
  candidate: AiCandidate,
): AiCandidate => {
  if (view.campaignId === 'western_campaign_v0_1' && view.objectiveTerritoryIds.length === 0) {
    return candidate;
  }
  if (!candidate.targetTerritoryId) return candidate;
  const target = view.territories[candidate.targetTerritoryId];
  if (
    target.activeFront &&
    (target.ownerFactionId === view.factionId || target.activeFront.attackerFactionId === view.factionId)
  ) {
    return candidate;
  }
  if (view.objectiveTerritoryIds.includes(candidate.targetTerritoryId)) return candidate;
  if (candidate.priorityBand === 'high') {
    return { ...candidate, priorityBand: 'medium' };
  }
  if (candidate.priorityBand === 'medium') {
    return { ...candidate, priorityBand: 'low' };
  }
  return candidate;
};

const promotePriorityOneBand = (priorityBand: AiPriorityBand): AiPriorityBand => {
  if (priorityBand === 'low') return 'medium';
  return 'high';
};

const territoryCountByFaction = (view: FactionAiView): Record<FactionId, number> => {
  const counts: Record<FactionId, number> = Object.fromEntries(
    [...new Set([view.factionId,...Object.values(view.territories).map(t=>t.ownerFactionId)])].map(id=>[id,0]));
  for (const territory of Object.values(view.territories)) {
    counts[territory.ownerFactionId] += 1;
  }
  return counts;
};

const targetThreatFaction = (
  view: FactionAiView,
  targetTerritoryId: TerritoryId,
): FactionId | undefined => {
  const target = view.territories[targetTerritoryId];
  if (target.ownerFactionId !== view.factionId) return target.ownerFactionId;
  if (target.activeFront && target.activeFront.attackerFactionId !== view.factionId) {
    return target.activeFront.attackerFactionId;
  }
  return undefined;
};

const withVictoryRacePressure = (
  view: FactionAiView,
  candidate: AiCandidate,
): AiCandidate => {
  if (!candidate.targetTerritoryId) return candidate;
  if (candidate.kind !== 'ATTACK' && candidate.kind !== 'SCOUT') return candidate;
  if (view.victoryTerritoryThreshold === null) return candidate;

  const counts = territoryCountByFaction(view);
  const target = view.territories[candidate.targetTerritoryId];
  const ownWinPressure =
    counts[view.factionId] === view.victoryTerritoryThreshold - 1 &&
    target.ownerFactionId !== view.factionId;
  const threatFactionId = targetThreatFaction(view, candidate.targetTerritoryId);
  const nearWinnerPressure =
    !!threatFactionId && counts[threatFactionId] === view.victoryTerritoryThreshold - 1;
  if (!ownWinPressure && !nearWinnerPressure) return candidate;

  const promoted = promotePriorityOneBand(candidate.priorityBand);
  const suffix = ownWinPressure ? 'own_win_pressure' : 'near_winner_pressure';
  if (promoted === candidate.priorityBand) {
    return {
      ...candidate,
      rationale: `${candidate.rationale}|${suffix}`,
    };
  }
  return {
    ...candidate,
    priorityBand: promoted,
    rationale: `${candidate.rationale}|${suffix}`,
  };
};

/** A coalition member goes after the realm the coalition stands against. */
const withCoalitionPressure = (view: FactionAiView, candidate: AiCandidate): AiCandidate => {
  if (!view.coalitionTarget || !candidate.targetTerritoryId) return candidate;
  if (candidate.kind !== 'ATTACK' && candidate.kind !== 'SCOUT') return candidate;
  if (view.territories[candidate.targetTerritoryId].ownerFactionId !== view.coalitionTarget) return candidate;
  return { ...candidate, priorityBand: promotePriorityOneBand(candidate.priorityBand), rationale: `${candidate.rationale}|coalition` };
};

/** Everyone wants the city on the pit's rim. */
const withMazePressure = (view: FactionAiView, candidate: AiCandidate): AiCandidate => {
  if (!view.mazeCity || candidate.targetTerritoryId !== view.mazeCity) return candidate;
  if (candidate.kind !== 'ATTACK' && candidate.kind !== 'SCOUT') return candidate;
  return { ...candidate, priorityBand: promotePriorityOneBand(candidate.priorityBand), rationale: `${candidate.rationale}|maze_city` };
};

const legalAttackTargets = (
  view: FactionAiView,
  force: AiOwnForceView,
): TerritoryId[] => {
  const current = view.territories[force.territoryId];
  const targets = new Set<TerritoryId>();

  if (
    current.ownerFactionId === view.factionId &&
    current.activeFront &&
    current.activeFront.attackerFactionId !== view.factionId
  ) {
    targets.add(current.id);
    return [...targets];
  }

  if (
    current.ownerFactionId !== view.factionId &&
    current.activeFront?.ownAttackerForceId === force.id
  ) {
    targets.add(current.id);
  }

  for (const territoryId of current.adjacentTerritoryIds) {
    if (current.activeFront?.ownAttackerForceId === force.id) continue;
    const territory = view.territories[territoryId];
    if (territory.ownerFactionId === view.factionId) continue;
    if (territory.activeFront) continue;
    targets.add(territoryId);
  }

  return [...targets].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
};

const redeployCandidates = (
  view: FactionAiView,
  force: AiOwnForceView,
): AiCandidate[] => {
  const current = view.territories[force.territoryId];
  if (
    current.activeFront?.ownAttackerForceId === force.id ||
    (
      current.ownerFactionId === view.factionId &&
      current.activeFront &&
      current.activeFront.attackerFactionId !== view.factionId
    )
  ) return [];
  return current.adjacentTerritoryIds
    .filter(territoryId => {
      const territory = view.territories[territoryId];
      if (territory.ownerFactionId !== view.factionId) return false;
      if (ownReadyForceAt(view, territoryId, force.id)) return false;
      return territory.adjacentTerritoryIds.some(
        neighborId => view.territories[neighborId].ownerFactionId !== view.factionId,
      );
    })
    .map(territoryId => {
      const territory = view.territories[territoryId];
      const towardObjective = territory.adjacentTerritoryIds.some(neighborId =>
        view.objectiveTerritoryIds.includes(neighborId),
      );
      return {
        kind: 'REDEPLOY' as const,
        targetTerritoryId: territoryId,
        priorityBand: towardObjective ? ('medium' as const) : ('low' as const),
        rationale: towardObjective
          ? 'redeploy_toward_authored_objective_front'
          : 'redeploy_toward_public_enemy_border',
      };
    });
};

const withdrawCandidate = (
  view: FactionAiView,
  force: AiOwnForceView,
  doctrine: CommanderDoctrine,
): AiCandidate | undefined => {
  const current = view.territories[force.territoryId];
  const front = current.activeFront;
  if (
    current.ownerFactionId === view.factionId ||
    !front ||
    front.ownAttackerForceId !== force.id ||
    !front.ownEntryTerritoryId
  ) {
    return undefined;
  }

  const entryTerritory = view.territories[front.ownEntryTerritoryId];
  if (entryTerritory.ownerFactionId !== view.factionId) return undefined;
  if (ownReadyForceAt(view, entryTerritory.id, force.id)) return undefined;

  const intel = intelAt(view, current.id);
  if (
    intel.estimatedReadyStrength <= 0 ||
    (intel.freshness !== 'CURRENT' && intel.freshness !== 'RECENT')
  ) {
    return undefined;
  }
  const ratio = defenseAdjustedStrengthRatio(
    view,
    force,
    current.id,
    intel.estimatedReadyStrength,
  );

  if (intel.freshness === 'RECENT') {
    if (ratio >= 0.75) return undefined;
    return {
      kind: 'WITHDRAW',
      targetTerritoryId: entryTerritory.id,
      priorityBand: 'high',
      rationale: 'withdraw_from_recent_severe_disadvantage',
    };
  }

  const localDoctrineDecision = attackOrScoutCandidate(
    view,
    force,
    doctrine,
    current.id,
  );
  if (localDoctrineDecision.kind !== 'HOLD') return undefined;

  return {
    kind: 'WITHDRAW',
    targetTerritoryId: entryTerritory.id,
    priorityBand: 'high',
    rationale: 'withdraw_when_current_intel_would_hold',
  };
};

// Stateless fallback: public ownership and own ready positions only. Return one
// legal adjacent step, never a stored route or a replacement for border doctrine.
const inlandRedeployCandidate = (
  view: FactionAiView,
  force: AiOwnForceView,
): AiCandidate | undefined => {
  const current = view.territories[force.territoryId];
  if (view.campaignId !== 'western_campaign_v0_1' ||
      current.ownerFactionId !== view.factionId || current.activeFront ||
      current.adjacentTerritoryIds.some(id => view.territories[id].ownerFactionId !== view.factionId) ||
      legalAttackTargets(view, force).length > 0) return undefined;
  const visited = new Set<TerritoryId>([current.id]);
  const queue: { id: TerritoryId; firstStep?: TerritoryId }[] = [{ id: current.id }];
  for (let index = 0; index < queue.length; index += 1) {
    const node = queue[index];
    const territory = view.territories[node.id];
    if (node.firstStep && territory.adjacentTerritoryIds.some(
      id => view.territories[id].ownerFactionId !== view.factionId,
    )) {
      return { kind: 'REDEPLOY', targetTerritoryId: node.firstStep,
        priorityBand: 'low', rationale: 'redeploy_through_own_inland_to_public_border' };
    }
    for (const id of [...territory.adjacentTerritoryIds].sort()) {
      const next = view.territories[id];
      if (visited.has(id) || next.ownerFactionId !== view.factionId ||
          next.activeFront || ownReadyForceAt(view, id, force.id)) continue;
      visited.add(id);
      queue.push({ id, firstStep: node.firstStep ?? id });
    }
  }
  return undefined;
};

export function generateCommandCandidates(
  view: FactionAiView,
  forceId: string,
): AiCandidate[] {
  const force = view.ownForces[forceId];
  if (!force) throw new RegionalCommandError(`AI view has no own Force ${forceId}`);
  if (force.status !== 'ready' || force.actedThisRound || view.commandBudget <= 0) {
    return [{ kind: 'HOLD', priorityBand: 'low', rationale: 'force_unavailable' }];
  }
  const doctrine = view.ownCommanderDoctrines[force.commanderId];
  const current=view.territories[force.territoryId];
  if(view.campaignId==='western_campaign_v0_1' && force.maxStrength!==undefined && force.strength<=force.maxStrength*0.5 &&
    current.ownerFactionId===view.factionId) {
    return [{kind:'REST',targetTerritoryId:force.territoryId,priorityBand:'high',rationale:'rest_understrength'}];
  }
  const candidates: AiCandidate[] = [];
  for (const targetTerritoryId of legalAttackTargets(view, force)) {
    // No point marching on a realm we are at peace with.
    const owner = view.territories[targetTerritoryId].ownerFactionId;
    if (owner !== view.factionId && view.peaceWith?.includes(owner)) continue;
    const doctrineCandidate = attackOrScoutCandidate(view, force, doctrine, targetTerritoryId);
    const objectiveCandidate = withObjectivePriority(view, doctrineCandidate);
    candidates.push(withMazePressure(view, withCoalitionPressure(view, withVictoryRacePressure(view, objectiveCandidate))));
  }
  const withdrawal = withdrawCandidate(view, force, doctrine);
  if (withdrawal) candidates.push(withdrawal);
  const redeploys = redeployCandidates(view, force);
  candidates.push(...redeploys);
  if (redeploys.length === 0 && !candidates.some(c => c.kind === 'ATTACK' || c.kind === 'SCOUT')) {
    const inland = inlandRedeployCandidate(view, force);
    if (inland) candidates.push(inland);
  }
  candidates.push({ kind: 'HOLD', priorityBand: 'low', rationale: 'no_better_command' });
  return candidates.sort((a, b) => compareCandidates(view, a, b));
}

export function proposeCommandFromView(
  view: FactionAiView,
  forceId: string,
): ProposedCommand {
  const force = view.ownForces[forceId];
  if (!force) throw new RegionalCommandError(`AI view has no own Force ${forceId}`);
  const candidate = generateCommandCandidates(view, forceId)[0];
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
}

export function proposeCommandForForce(
  world: RegionalWorldState,
  forceId: string,
): ProposedCommand {
  validateRegionalWorldState(world);
  const factionId = currentFactionId(world);
  const force = world.forces[forceId];
  if (!force || force.factionId !== factionId) {
    throw new RegionalCommandError(`${forceId} is not an active-faction Force`);
  }
  return proposeCommandFromView(buildFactionAiView(world, factionId), forceId);
}

export function executeProposedCommand(
  world: RegionalWorldState,
  proposal: ProposedCommand,
  battleModifiers?: BattlePowerModifiers,
): unknown {
  assertCampaignActionOpen(world);
  if (proposal.factionId !== currentFactionId(world)) {
    throw new RegionalCommandError('proposal faction is not active');
  }
  if (proposal.proposedAtRound !== world.round) {
    throw new RegionalCommandError('proposal is stale by round');
  }
  if (proposal.kind === 'RECRUIT') {
    const slot = westernRecruitmentSlot(proposal.factionId, proposal.forceId);
    if (!slot || slot.commanderId !== proposal.commanderId || !proposal.targetTerritoryId || !proposal.recruitmentMode) {
      throw new RegionalCommandError('invalid recruitment slot, commander, target or mode');
    }
    return recruitWesternForce(world, proposal.forceId, proposal.targetTerritoryId, proposal.recruitmentMode);
  }
  const force = world.forces[proposal.forceId];
  if (!force || force.factionId !== proposal.factionId) {
    throw new RegionalCommandError('proposal Force is missing or not owned by faction');
  }
  if (force.commanderId !== proposal.commanderId) {
    throw new RegionalCommandError('proposal commander does not control Force');
  }
  if (proposal.kind === 'HOLD') {
    return appendRegionalHistory(world, 'ai_hold', {
      factionId: proposal.factionId,
      forceId: proposal.forceId,
      commanderId: proposal.commanderId,
      rationale: proposal.rationale,
    });
  }
  if (!proposal.targetTerritoryId) throw new RegionalCommandError('proposal target is required');
  if (proposal.kind === 'ATTACK') {
    return attackForce(world, proposal.forceId, proposal.targetTerritoryId, battleModifiers);
  }
  if (proposal.kind === 'SCOUT') {
    return scoutTerritory(world, proposal.forceId, proposal.targetTerritoryId);
  }
  if (proposal.kind === 'WITHDRAW') {
    const front = world.territories[force.territoryId]?.activeFront;
    if (!front || front.entryTerritoryId !== proposal.targetTerritoryId) {
      throw new RegionalCommandError('WITHDRAW proposal target no longer matches activeFront entry');
    }
    return withdrawFrontAttacker(world, proposal.forceId);
  }
  if(proposal.kind==='REST') {
    if(proposal.targetTerritoryId!==force.territoryId)throw new RegionalCommandError('REST proposal target no longer matches current Territory');
    return restForce(world,proposal.forceId);
  }
  return redeployForce(world, proposal.forceId, proposal.targetTerritoryId);
}

export function runDeterministicFactionCommands(world: RegionalWorldState): ProposedCommand[] {
  validateRegionalWorldState(world);
  const recruitment = proposeWesternRecruitment(world);
  if (recruitment) { executeProposedCommand(world, recruitment); return [recruitment]; }
  const factionId = currentFactionId(world);
  const forceIds = Object.values(world.forces)
    .filter(force => force.factionId === factionId)
    .map(force => force.id)
    .sort();
  const proposals: ProposedCommand[] = [];
  for (const forceId of forceIds) {
    if (world.factions[factionId].commandBudget <= 0) break;
    const proposal = proposeCommandForForce(world, forceId);
    proposals.push(proposal);
    executeProposedCommand(world, proposal);
  }
  return proposals;
}

/** One country-level action before the existing per-Force runner. Own/public inputs only. */
export function proposeWesternRecruitment(world: RegionalWorldState): ProposedCommand | undefined {
  if (world.campaignId !== 'western_campaign_v0_1') return undefined;
  const factionId = currentFactionId(world);
  const view = buildFactionAiView(world, factionId);
  const candidates = listWesternRecruitmentCandidates(view);
  let candidate;
  for (const role of ['vanguard', 'guard'] as const) {
    const eligible = candidates.filter(c => c.mode === 'recreate' && c.forceId === `${factionId}_${role}`);
    candidate = eligible.find(c => c.targetTerritoryId === WESTERN_STARTING_PLACEMENT[factionId][role]) ?? eligible[0];
    if (candidate) break;
  }
  candidate ??= candidates.filter(c => c.mode === 'reinforce' && view.ownForces[c.forceId].strength <= view.ownForces[c.forceId].maxStrength! * 0.25)
    .sort((a,b) => a.forceId < b.forceId ? -1 : a.forceId > b.forceId ? 1 : 0)[0];
  if (!candidate) return undefined;
  const slot = westernRecruitmentSlot(factionId, candidate.forceId)!;
  return { id: `proposal-r${world.round}-${slot.forceId}-RECRUIT-${candidate.targetTerritoryId}-${candidate.mode}`,
    factionId, commanderId: slot.commanderId, forceId: slot.forceId, kind: 'RECRUIT',
    targetTerritoryId: candidate.targetTerritoryId, recruitmentMode: candidate.mode, proposedAtRound: world.round,
    priorityBand: 'high', rationale: candidate.mode === 'recreate' ? 'recruit_missing_slot' : 'recruit_critical_strength' };
}
