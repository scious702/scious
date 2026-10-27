import { recruitCost, settleEconomyRound } from './economy.ts';
import { deliverCouriers } from './officer-lives.ts';
import type {
  FactionId,
  ForceState,
  RegionalHistoryEntry,
  RegionalWorldState,
  TerritoryId,
} from './types.ts';
import { validateRegionalWorldState } from './validation.ts';
import { assertCampaignActionOpen, isWesternFactionEliminated, westernWinner } from './campaign-rules.ts';
import { buildWesternRecruitmentView, listWesternRecruitmentCandidates, westernRecruitmentSlot, type WesternRecruitmentMode } from './western-recruitment.ts';

export class RegionalCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegionalCommandError';
  }
}

const commandFail = (message: string): never => {
  throw new RegionalCommandError(message);
};

export type RegionalTransitionResult = {
  kind: string;
  historyId: string;
};

export function currentFactionId(world: RegionalWorldState): FactionId {
  return world.factionOrder[world.activeFactionIndex];
}

const nextHistoryId = (world: RegionalWorldState): string =>
  `regional-${String(world.round).padStart(3, '0')}-${String(world.history.length + 1).padStart(4, '0')}`;

const appendHistory = (
  world: RegionalWorldState,
  kind: string,
  data?: Record<string, unknown>,
  causedBy?: string,
): RegionalHistoryEntry => {
  const entry: RegionalHistoryEntry = {
    id: nextHistoryId(world),
    round: world.round,
    kind,
    ...(causedBy ? { causedBy } : {}),
    ...(data ? { data } : {}),
  };
  world.history.push(entry);
  return entry;
};

export const appendRegionalHistory = appendHistory;

const friendlyReadyForceAt = (
  world: RegionalWorldState,
  factionId: FactionId,
  territoryId: TerritoryId,
  excludeForceId?: string,
): ForceState | undefined =>
  Object.values(world.forces).find(
    force =>
      force.id !== excludeForceId &&
      force.factionId === factionId &&
      force.territoryId === territoryId &&
      force.status === 'ready',
  );

export const ownerReadyForceAt = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
): ForceState | undefined => {
  const territory = world.territories[territoryId];
  return friendlyReadyForceAt(world, territory.ownerFactionId, territoryId);
};

const isFrontAttacker = (world: RegionalWorldState, forceId: string): boolean =>
  Object.values(world.territories).some(
    territory => territory.activeFront?.attackerForceId === forceId,
  );

export const requireProactiveForce = (
  world: RegionalWorldState,
  forceId: string,
): { force: ForceState; factionId: FactionId } => {
  assertCampaignActionOpen(world);
  const force = world.forces[forceId];
  if (!force) commandFail(`unknown Force ${forceId}`);
  const factionId = currentFactionId(world);
  if (force.factionId !== factionId) commandFail(`${forceId} does not belong to active faction`);
  if (force.status !== 'ready') commandFail(`${forceId} is routed and cannot take proactive commands`);
  if (force.actedThisRound) commandFail(`${forceId} already acted this round`);
  if (world.factions[factionId].commandBudget <= 0) commandFail(`${factionId} has no command budget`);
  return { force, factionId };
};

export const consumeProactiveCommand = (
  world: RegionalWorldState,
  force: ForceState,
  factionId: FactionId,
) => {
  world.factions[factionId].commandBudget -= 1;
  force.actedThisRound = true;
};

export function canRestForce(world:RegionalWorldState,forceId:string):boolean {
  const force=world.forces[forceId];
  if(world.campaignId!=='western_campaign_v0_1' || !force || westernWinner(world))return false;
  const territory=world.territories[force.territoryId];
  return force.factionId===currentFactionId(world) && force.status==='ready' && !force.actedThisRound &&
    world.factions[force.factionId].commandBudget>=1 && territory.ownerFactionId===force.factionId &&
    force.maxStrength!==undefined && force.strength<force.maxStrength;
}
export function restForce(world:RegionalWorldState,forceId:string):RegionalTransitionResult {
  validateRegionalWorldState(world);
  const {force,factionId}=requireProactiveForce(world,forceId);
  if(!canRestForce(world,forceId))throw new RegionalCommandError('REST requires an injured ready unacted Force in own territory and budget 1 in western campaign');
  const strengthBefore=force.strength;
  consumeProactiveCommand(world,force,factionId);
  force.strength=Math.min(force.maxStrength!,force.strength+Math.ceil(force.maxStrength!*0.1));
  const entry=appendHistory(world,'force_rested',{factionId,forceId,territoryId:force.territoryId,strengthBefore,strengthAfter:force.strength});
  validateRegionalWorldState(world);return {kind:'force_rested',historyId:entry.id};
}

export function recruitWesternForce(world:RegionalWorldState,forceId:string,targetTerritoryId:TerritoryId,mode:WesternRecruitmentMode):RegionalTransitionResult {
  validateRegionalWorldState(world);assertCampaignActionOpen(world);
  const factionId=currentFactionId(world),slot=westernRecruitmentSlot(factionId,forceId);
  const candidate=listWesternRecruitmentCandidates(buildWesternRecruitmentView(world,factionId)).find(c=>c.forceId===forceId&&c.targetTerritoryId===targetTerritoryId&&c.mode===mode);
  if(!slot||!candidate)throw new RegionalCommandError('RECRUIT requires budget 2 and a legal own reinforcement or missing role in uncontested own territory');
  if(mode==='recreate'){
    if(world.commanders[slot.commanderId])throw new RegionalCommandError('RECRUIT commander slot already exists');
    world.commanders[slot.commanderId]={id:slot.commanderId,factionId,doctrine:slot.doctrine};
    world.forces[forceId]={id:forceId,commanderId:slot.commanderId,factionId,territoryId:targetTerritoryId,strength:candidate.strengthAfter,maxStrength:slot.maxStrength,status:'ready',routedAtRound:null,actedThisRound:true};
  }else{
    world.forces[forceId].strength=candidate.strengthAfter;world.forces[forceId].actedThisRound=true;
  }
  world.factions[factionId].commandBudget-=2;
  const treasury=world.economy?.factions[factionId];
  if(treasury){const cost=recruitCost(candidate.strengthAfter-candidate.strengthBefore);if(treasury.gold<cost)throw new RegionalCommandError('RECRUIT needs gold');treasury.gold-=cost;}
  const entry=appendHistory(world,'force_recruited',{factionId,forceId,territoryId:targetTerritoryId,mode,strengthBefore:candidate.strengthBefore,strengthAfter:candidate.strengthAfter});
  validateRegionalWorldState(world);return {kind:'force_recruited',historyId:entry.id};
}

const sortedAdjacentFriendlyTerritories = (
  world: RegionalWorldState,
  force: ForceState,
  fromTerritoryId: TerritoryId,
): TerritoryId[] =>
  [...world.territories[fromTerritoryId].adjacentTerritoryIds]
    .filter(id =>
      world.territories[id].ownerFactionId === force.factionId &&
      !Object.values(world.forces).some(other =>
        other.territoryId === id &&
        other.status === 'ready' &&
        other.factionId !== force.factionId,
      ),
    )
    .sort();

const pickRetreatTerritory = (
  world: RegionalWorldState,
  force: ForceState,
  fromTerritoryId: TerritoryId,
  preferredTerritoryId?: TerritoryId,
): TerritoryId | null => {
  const adjacentFriendly = sortedAdjacentFriendlyTerritories(world, force, fromTerritoryId);
  if (
    preferredTerritoryId &&
    adjacentFriendly.includes(preferredTerritoryId) &&
    world.territories[preferredTerritoryId].ownerFactionId === force.factionId
  ) {
    return preferredTerritoryId;
  }
  const emptyReady = adjacentFriendly.find(
    id => !friendlyReadyForceAt(world, force.factionId, id, force.id),
  );
  return emptyReady ?? adjacentFriendly[0] ?? null;
};

const destroyForceNoRetreat = (
  world: RegionalWorldState,
  force: ForceState,
  fromTerritoryId: TerritoryId,
  causedBy?: string,
): RegionalTransitionResult => {
  const commanderId = force.commanderId;
  delete world.forces[force.id];
  delete world.commanders[commanderId];
  const history = appendHistory(
    world,
    'force_destroyed_no_retreat',
    { forceId: force.id, factionId: force.factionId, commanderId, fromTerritoryId },
    causedBy,
  );
  return { kind: 'force_destroyed_no_retreat', historyId: history.id };
};

export function routeForce(
  world: RegionalWorldState,
  forceId: string,
  options: { preferredTerritoryId?: TerritoryId; causedBy?: string; displacement?: boolean } = {},
): RegionalTransitionResult {
  const force = world.forces[forceId];
  if (!force) commandFail(`unknown Force ${forceId}`);
  const fromTerritoryId = force.territoryId;
  const target = pickRetreatTerritory(
    world,
    force,
    fromTerritoryId,
    options.preferredTerritoryId,
  );
  if (!target) {
    return destroyForceNoRetreat(world, force, fromTerritoryId, options.causedBy);
  }

  force.territoryId = target;
  force.status = 'routed';
  force.routedAtRound = world.round;
  const kind = options.displacement ? 'force_displaced' : 'force_routed';
  const history = appendHistory(
    world,
    kind,
    { forceId, factionId: force.factionId, fromTerritoryId, toTerritoryId: target },
    options.causedBy,
  );
  return { kind, historyId: history.id };
}

export const displaceEnemyRoutedForEntry = (
  world: RegionalWorldState,
  territoryId: TerritoryId,
  enteringFactionId: FactionId,
  causedBy?: string,
) => {
  const routedEnemyIds = Object.values(world.forces)
    .filter(
      force =>
        force.territoryId === territoryId &&
        force.status === 'routed' &&
        force.factionId !== enteringFactionId,
    )
    .map(force => force.id)
    .sort();
  for (const forceId of routedEnemyIds) {
    routeForce(world, forceId, { causedBy, displacement: true });
  }
};

export function redeployForce(
  world: RegionalWorldState,
  forceId: string,
  targetTerritoryId: TerritoryId,
): RegionalTransitionResult {
  validateRegionalWorldState(world);
  const { force, factionId } = requireProactiveForce(world, forceId);
  const origin = world.territories[force.territoryId];
  const target = world.territories[targetTerritoryId];
  if (!target) commandFail(`unknown Territory ${targetTerritoryId}`);
  if (
    origin.ownerFactionId === factionId &&
    origin.activeFront &&
    origin.activeFront.attackerFactionId !== factionId
  ) {
    commandFail('activeFront defender cannot REDEPLOY before resolving the front');
  }
  if (!origin.adjacentTerritoryIds.includes(targetTerritoryId)) commandFail('REDEPLOY target must be adjacent');
  if (target.ownerFactionId !== factionId) commandFail('REDEPLOY target must be friendly');
  if (friendlyReadyForceAt(world, factionId, targetTerritoryId, force.id)) {
    commandFail('REDEPLOY target already has same-faction ready Force');
  }
  if (isFrontAttacker(world, force.id)) commandFail('activeFront attacker cannot REDEPLOY');

  const fromTerritoryId = force.territoryId;
  consumeProactiveCommand(world, force, factionId);
  force.territoryId = targetTerritoryId;
  const history = appendHistory(world, 'force_redeployed', {
    forceId,
    factionId,
    fromTerritoryId,
    toTerritoryId: targetTerritoryId,
  });
  validateRegionalWorldState(world);
  return { kind: 'force_redeployed', historyId: history.id };
}

export function withdrawFrontAttacker(
  world: RegionalWorldState,
  forceId: string,
): RegionalTransitionResult {
  validateRegionalWorldState(world);
  const { force, factionId } = requireProactiveForce(world, forceId);
  const contested = world.territories[force.territoryId];
  const front = contested?.activeFront;
  if (!front || front.attackerForceId !== force.id || front.attackerFactionId !== factionId) {
    return commandFail('WITHDRAW requires the Force to be the activeFront attacker');
  }

  const destinationId = front.entryTerritoryId;
  const destination = world.territories[destinationId];
  if (destination.ownerFactionId !== factionId) {
    commandFail('WITHDRAW entry Territory must still be friendly-owned');
  }
  if (friendlyReadyForceAt(world, factionId, destinationId, force.id)) {
    commandFail('WITHDRAW entry Territory already has same-faction ready Force');
  }

  const fromTerritoryId = force.territoryId;
  const depthBefore = front.depth;
  consumeProactiveCommand(world, force, factionId);
  contested.activeFront = null;
  force.territoryId = destinationId;
  const history = appendHistory(world, 'front_withdrawn', {
    forceId,
    factionId,
    fromTerritoryId,
    toTerritoryId: destinationId,
    depthBefore,
  });
  validateRegionalWorldState(world);
  return { kind: 'front_withdrawn', historyId: history.id };
}

export function unopposedAttack(
  world: RegionalWorldState,
  forceId: string,
  targetTerritoryId: TerritoryId,
): RegionalTransitionResult {
  validateRegionalWorldState(world);
  const { force, factionId } = requireProactiveForce(world, forceId);
  const target = world.territories[targetTerritoryId];
  if (!target) commandFail(`unknown Territory ${targetTerritoryId}`);
  if (target.ownerFactionId === factionId) commandFail('ATTACK target must be enemy-owned');
  const origin = world.territories[force.territoryId];
  if (
    origin.ownerFactionId === factionId && origin.activeFront &&
    origin.activeFront.attackerFactionId !== factionId && targetTerritoryId !== origin.id
  ) commandFail('activeFront defender cannot ATTACK another Territory before resolving the front');
  if (isFrontAttacker(world, force.id) && target.activeFront?.attackerForceId !== force.id) {
    commandFail('activeFront attacker cannot ATTACK another Territory');
  }

  const continuingFront = target.activeFront?.attackerForceId === force.id;
  if (!continuingFront && !world.territories[force.territoryId].adjacentTerritoryIds.includes(targetTerritoryId)) {
    commandFail('ATTACK target must be adjacent or current activeFront');
  }
  if (target.activeFront && !continuingFront) commandFail('Territory already has another activeFront');
  if (ownerReadyForceAt(world, targetTerritoryId)) commandFail('UNOPPOSED_ATTACK requires no owner ready Force');

  const fromTerritoryId = force.territoryId;
  consumeProactiveCommand(world, force, factionId);

  if (target.controlPoints.length === 1) {
    const previousOwnerFactionId = target.ownerFactionId;
    target.ownerFactionId = factionId;
    target.activeFront = null;
    force.territoryId = targetTerritoryId;
    const history = appendHistory(world, 'territory_captured_unopposed', {
      forceId,
      territoryId: targetTerritoryId,
      previousOwnerFactionId,
      newOwnerFactionId: factionId,
    });
    displaceEnemyRoutedForEntry(world, targetTerritoryId, factionId, history.id);
    validateRegionalWorldState(world);
    return { kind: 'territory_captured_unopposed', historyId: history.id };
  }

  if (!target.activeFront) {
    target.activeFront = {
      attackerFactionId: factionId,
      attackerForceId: force.id,
      depth: 1,
      entryTerritoryId: fromTerritoryId,
    };
    force.territoryId = targetTerritoryId;
    const history = appendHistory(world, 'front_advanced_unopposed', {
      forceId,
      attackerFactionId: factionId,
      territoryId: targetTerritoryId,
      depth: 1,
    });
    displaceEnemyRoutedForEntry(world, targetTerritoryId, factionId, history.id);
    validateRegionalWorldState(world);
    return { kind: 'front_advanced_unopposed', historyId: history.id };
  }

  const nextDepth = target.activeFront.depth + 1;
  if (nextDepth >= target.controlPoints.length) {
    const previousOwnerFactionId = target.ownerFactionId;
    target.ownerFactionId = factionId;
    target.activeFront = null;
    const history = appendHistory(world, 'territory_captured_unopposed', {
      forceId,
      territoryId: targetTerritoryId,
      previousOwnerFactionId,
      newOwnerFactionId: factionId,
    });
    displaceEnemyRoutedForEntry(world, targetTerritoryId, factionId, history.id);
    validateRegionalWorldState(world);
    return { kind: 'territory_captured_unopposed', historyId: history.id };
  }

  target.activeFront.depth = nextDepth;
  const history = appendHistory(world, 'front_advanced_unopposed', {
    forceId,
    attackerFactionId: factionId,
    territoryId: targetTerritoryId,
    depth: nextDepth,
  });
  validateRegionalWorldState(world);
  return { kind: 'front_advanced_unopposed', historyId: history.id };
}

export function commitSuccessfulCounterattackAdvance(
  world: RegionalWorldState,
  territoryId: TerritoryId,
  causedBy?: string,
): RegionalTransitionResult {
  validateRegionalWorldState(world);
  const territory = world.territories[territoryId];
  const front = territory?.activeFront;
  if (!front) {
    throw new RegionalCommandError(`${territoryId} has no activeFront`);
  }
  const history = appendHistory(world, 'front_counteradvanced', {
    territoryId,
    attackerForceId: front.attackerForceId,
    attackerFactionId: front.attackerFactionId,
    depthBefore: front.depth,
    depthAfter: front.depth - 1,
  }, causedBy);
  front.depth -= 1;
  if (front.depth === 0) {
    const attackerForceId = front.attackerForceId;
    const preferredTerritoryId = front.entryTerritoryId;
    territory.activeFront = null;
    routeForce(world, attackerForceId, {
      preferredTerritoryId,
      causedBy: history.id,
    });
  }
  validateRegionalWorldState(world);
  return { kind: 'front_counteradvanced', historyId: history.id };
}

const recoverRoutedForFaction = (world: RegionalWorldState, factionId: FactionId) => {
  const byTerritory = new Map<TerritoryId, string[]>();
  for (const force of Object.values(world.forces)) {
    if (
      force.factionId !== factionId ||
      force.status !== 'routed' ||
      typeof force.routedAtRound !== 'number' ||
      world.round <= force.routedAtRound ||
      world.territories[force.territoryId].ownerFactionId !== factionId
    ) {
      continue;
    }
    const list = byTerritory.get(force.territoryId) ?? [];
    list.push(force.id);
    byTerritory.set(force.territoryId, list);
  }

  for (const territoryId of [...byTerritory.keys()].sort()) {
    if (friendlyReadyForceAt(world, factionId, territoryId)) continue;
    const forceId = byTerritory.get(territoryId)!.sort()[0];
    const force = world.forces[forceId];
    force.status = 'ready';
    force.routedAtRound = null;
    appendHistory(world, 'force_recovered', { forceId, factionId, territoryId });
  }
};

export function advanceFactionPhase(
  world: RegionalWorldState,
  options: { rotateFactionOrderOnNewRound?: boolean } = {},
): void {
  validateRegionalWorldState(world);
  assertCampaignActionOpen(world);
  const previousFactionId = currentFactionId(world);
  for (let skipped = 0; skipped < world.factionOrder.length * 2; skipped += 1) {
  const nextIndex = world.activeFactionIndex + 1;
  if (nextIndex >= world.factionOrder.length) {
    world.round += 1;
    if (options.rotateFactionOrderOnNewRound) {
      world.factionOrder = [
        ...world.factionOrder.slice(1),
        world.factionOrder[0],
      ];
    }
    world.activeFactionIndex = 0;
    for (const faction of Object.values(world.factions)) {
      faction.commandBudget = faction.maxCommandBudget;
    }
    for (const force of Object.values(world.forces)) {
      force.actedThisRound = false;
    }
    appendHistory(world, 'round_started', { round: world.round });
    for (const event of settleEconomyRound(world)) appendHistory(world, 'economy_event', { ...event });
    for (const c of deliverCouriers(world)) appendHistory(world, 'courier_arrived', { factionId: c.factionId, commanderId: c.commanderId, territoryId: c.territoryId });
  } else {
    world.activeFactionIndex = nextIndex;
  }
  if (!isWesternFactionEliminated(world,currentFactionId(world))) break;
  }

  const nextFactionId = currentFactionId(world);
  recoverRoutedForFaction(world, nextFactionId);
  appendHistory(world, 'faction_phase_started', {
    previousFactionId,
    factionId: nextFactionId,
    activeFactionIndex: world.activeFactionIndex,
  });
  validateRegionalWorldState(world);
}
