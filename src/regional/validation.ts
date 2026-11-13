import { MAZE_CITY_TERRITORY, MAZE_RIM_TERRITORIES } from './maze-city.ts';
import { WESTERN_V2_ADJACENCY } from '../graphics/western-layout-v2.ts';
import {
  REGIONAL_TERRITORY_IDS,
  type FactionId,
  type ForceState,
  type RegionalWorldState,
  type TerritoryId,
} from './types.ts';
import { WESTERN_FACTION_IDS, WESTERN_TERRITORY_IDS, westernAdjacentTerritoryIds } from './western-space.ts';

export class RegionalStateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegionalStateValidationError';
  }
}

/** The approved western graph, plus the roads to the maze city when the campaign has one. */
const approvedAdjacency = (world: { mazeCity?: string; layout?: string }, id: string): string[] => {
  if (world.layout === 'v2') return [...(WESTERN_V2_ADJACENCY[id] ?? [])].sort();
  const base = westernAdjacentTerritoryIds(id);
  if (world.mazeCity !== MAZE_CITY_TERRITORY) return base;
  const extra = id === MAZE_CITY_TERRITORY ? MAZE_RIM_TERRITORIES : MAZE_RIM_TERRITORIES.includes(id) ? [MAZE_CITY_TERRITORY] : [];
  return [...new Set([...base, ...extra])].filter(x => x !== id).sort();
};

const fail = (message: string): never => {
  throw new RegionalStateValidationError(message);
};

const assertFiniteNonNegative = (value: number, label: string) => {
  if (!Number.isFinite(value) || value < 0) fail(`${label} must be a finite non-negative number`);
};

const assertNonNegativeInteger = (value: number, label: string) => {
  if (!Number.isInteger(value) || value < 0) fail(`${label} must be a non-negative integer`);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isActiveFrontAttacker = (
  world: RegionalWorldState,
  force: ForceState,
): boolean => {
  const territory = world.territories[force.territoryId];
  return territory.activeFront?.attackerForceId === force.id;
};

export function validateRegionalWorldState(world: RegionalWorldState): void {
  if (!isRecord(world)) fail('world must be an object');
  if (world.version !== 1) fail(`unsupported world version: ${String(world.version)}`);
  const campaignId = world.campaignId ?? 'regional_prototype';
  if (campaignId !== 'regional_prototype' && campaignId !== 'western_campaign_v0_1') {
    fail(`unsupported campaign: ${String(campaignId)}`);
  }
  const western = campaignId === 'western_campaign_v0_1';
  const allowedFactionIds = western ? WESTERN_FACTION_IDS : ['kingdom', 'empire', 'league'];
  const knownTerritoryIds = new Set<string>(western ? WESTERN_TERRITORY_IDS : REGIONAL_TERRITORY_IDS);
  for (const key of ['factions', 'territories', 'forces', 'commanders', 'knowledge'] as const) {
    if (!isRecord(world[key])) fail(`${key} must be an object`);
  }
  if (!Number.isFinite(world.seed)) fail('seed must be finite');
  if (!Number.isInteger(world.round) || world.round < 1) fail('round must be an integer >= 1');
  if (!Array.isArray(world.factionOrder)) fail('factionOrder must be an array');
  if (!Array.isArray(world.history)) fail('history must be an array');
  const historyIds = new Set<string>();
  for (const [index, rawEntry] of (world.history as unknown[]).entries()) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      fail(`history entry ${index} must be an object`);
    }
    const entry = rawEntry as Record<string, unknown>;
    const entryId = entry.id;
    if (typeof entryId !== 'string' || entryId.length === 0) {
      fail(`history entry ${index} must have a non-empty id`);
    }
    const validatedEntryId = entryId as string;
    if (historyIds.has(validatedEntryId)) fail(`history contains duplicate id ${validatedEntryId}`);
    historyIds.add(validatedEntryId);
    if (
      typeof entry.round !== 'number' ||
      !Number.isInteger(entry.round) ||
      entry.round < 1 ||
      entry.round > world.round
    ) {
      fail(`history entry ${validatedEntryId} has invalid round`);
    }
    const entryKind = entry.kind;
    if (typeof entryKind !== 'string' || entryKind.length === 0) {
      fail(`history entry ${validatedEntryId} must have a non-empty kind`);
    }
    const entryCausedBy = entry.causedBy;
    if (
      entryCausedBy !== undefined &&
      (typeof entryCausedBy !== 'string' || entryCausedBy.length === 0)
    ) {
      fail(`history entry ${validatedEntryId} has invalid causedBy`);
    }
    const entryData = entry.data;
    if (
      entryData !== undefined &&
      (!entryData || typeof entryData !== 'object' || Array.isArray(entryData))
    ) {
      fail(`history entry ${validatedEntryId} has invalid data`);
    }
  }

  const factionIds = Object.keys(world.factions) as FactionId[];
  if (factionIds.length !== allowedFactionIds.length || factionIds.some(id => !allowedFactionIds.includes(id))) {
    fail('faction roster does not match campaign');
  }
  if (western && Object.keys(world.territories).length !== WESTERN_TERRITORY_IDS.length) {
    fail('western territory roster must contain exactly 49 territories');
  }
  if (Object.keys(world.knowledge).length !== allowedFactionIds.length || Object.keys(world.knowledge).some(id => !allowedFactionIds.includes(id))) {
    fail('knowledge faction roster does not match campaign');
  }
  if (world.factionOrder.length !== factionIds.length) fail('factionOrder length must match factions');
  if (new Set(world.factionOrder).size !== world.factionOrder.length) fail('factionOrder contains duplicates');
  if (!world.knowledge || typeof world.knowledge !== 'object') fail('world is missing knowledge');
  for (const factionId of factionIds) {
    if (!world.factionOrder.includes(factionId)) fail(`factionOrder missing faction ${factionId}`);
    const faction = world.factions[factionId];
    if (!isRecord(faction)) fail(`${factionId} must be an object`);
    if (faction.id !== factionId) fail(`faction key/id mismatch for ${factionId}`);
    assertNonNegativeInteger(faction.commandBudget, `${factionId}.commandBudget`);
    assertNonNegativeInteger(faction.maxCommandBudget, `${factionId}.maxCommandBudget`);
    if (faction.commandBudget > faction.maxCommandBudget) fail(`${factionId} commandBudget exceeds max`);
  }
  if (
    !Number.isInteger(world.activeFactionIndex) ||
    world.activeFactionIndex < 0 ||
    world.activeFactionIndex >= world.factionOrder.length
  ) {
    fail('activeFactionIndex out of range');
  }

  for (const [territoryKey, territory] of Object.entries(world.territories) as [TerritoryId, RegionalWorldState['territories'][TerritoryId]][]) {
    if (!isRecord(territory)) fail(`${territoryKey} must be an object`);
    if (!knownTerritoryIds.has(territoryKey)) fail(`unknown territory id ${territoryKey}`);
    if (!Array.isArray(territory.adjacentTerritoryIds) || !Array.isArray(territory.controlPoints)) {
      fail(`${territoryKey} requires adjacency and control point arrays`);
    }
    if (western && JSON.stringify([...territory.adjacentTerritoryIds].sort()) !== JSON.stringify(approvedAdjacency(world, territoryKey))) {
      fail(`${territoryKey} adjacency differs from approved western graph`);
    }
    if (territory.id !== territoryKey) fail(`territory key/id mismatch for ${territoryKey}`);
    if (!world.factions[territory.ownerFactionId]) fail(`${territoryKey} has unknown owner`);
    assertFiniteNonNegative(territory.defense, `${territoryKey}.defense`);
    if (territory.controlPoints.length < 1) fail(`${territoryKey} must have at least one control point`);
    const controlPointIds = new Set<string>();
    for (const controlPoint of territory.controlPoints) {
      if (!controlPoint.id) fail(`${territoryKey} has control point without id`);
      if (controlPointIds.has(controlPoint.id)) fail(`${territoryKey} has duplicate control point id ${controlPoint.id}`);
      controlPointIds.add(controlPoint.id);
      if (controlPoint.kind !== 'fort' && controlPoint.kind !== 'castle') {
        fail(`${territoryKey} has invalid control point kind ${String(controlPoint.kind)}`);
      }
    }
    if (new Set(territory.adjacentTerritoryIds).size !== territory.adjacentTerritoryIds.length) {
      fail(`${territoryKey} has duplicate adjacency`);
    }
    for (const adjacentId of territory.adjacentTerritoryIds) {
      if (adjacentId === territoryKey) fail(`${territoryKey} cannot be adjacent to itself`);
      const adjacent = world.territories[adjacentId];
      if (!adjacent) fail(`${territoryKey} references missing adjacent territory ${adjacentId}`);
      if (!adjacent.adjacentTerritoryIds.includes(territoryKey)) {
        fail(`adjacency is not symmetric: ${territoryKey} -> ${adjacentId}`);
      }
    }

    const front = territory.activeFront;
    if (front) {
      if (front.attackerFactionId === territory.ownerFactionId) {
        fail(`${territoryKey} activeFront attacker cannot equal owner`);
      }
      if (!world.factions[front.attackerFactionId]) fail(`${territoryKey} activeFront has unknown attacker faction`);
      if (!world.territories[front.entryTerritoryId]) fail(`${territoryKey} activeFront has unknown entry territory`);
      if (!territory.adjacentTerritoryIds.includes(front.entryTerritoryId)) {
        fail(`${territoryKey} activeFront entry territory must be adjacent`);
      }
      if (!Number.isInteger(front.depth) || front.depth < 1 || front.depth >= territory.controlPoints.length) {
        fail(`${territoryKey} activeFront depth must be within 1..controlPoints.length-1`);
      }
      const attackingForce = world.forces[front.attackerForceId];
      if (!attackingForce) fail(`${territoryKey} activeFront attackerForceId is missing`);
      if (attackingForce.factionId !== front.attackerFactionId) {
        fail(`${territoryKey} activeFront faction/force mismatch`);
      }
      if (attackingForce.status !== 'ready') fail(`${territoryKey} activeFront attacker must be ready`);
      if (attackingForce.territoryId !== territoryKey) fail(`${territoryKey} activeFront attacker must be in territory`);
    }
  }

  const commanderUse = new Map<string, string>();
  const readyOccupancy = new Set<string>();

  for (const [forceKey, force] of Object.entries(world.forces)) {
    if (!isRecord(force)) fail(`${forceKey} must be an object`);
    if (force.id !== forceKey) fail(`force key/id mismatch for ${forceKey}`);
    if (western) {
      if (forceKey !== `${force.factionId}_vanguard` && forceKey !== `${force.factionId}_guard`) {
        fail(`western force ${forceKey} has unknown role id`);
      }
      if (force.commanderId !== `${forceKey}_commander`) {
        fail(`western force ${forceKey} has invalid commander binding`);
      }
    }
    if (!world.factions[force.factionId]) fail(`${forceKey} has unknown faction`);
    const territory = world.territories[force.territoryId];
    if (!territory) fail(`${forceKey} has unknown territory`);
    assertNonNegativeInteger(force.strength, `${forceKey}.strength`);
    if (force.strength === 0) fail(`${forceKey}.strength must be a positive integer`);
    if (western && (!Number.isInteger(force.maxStrength) || (force.maxStrength ?? 0) < 1 || force.strength > force.maxStrength!)) {
      fail(`${forceKey}.maxStrength must be a positive integer >= strength`);
    }
    if (force.status !== 'ready' && force.status !== 'routed') fail(`${forceKey} has invalid status ${String(force.status)}`);
    if (typeof force.actedThisRound !== 'boolean') fail(`${forceKey}.actedThisRound must be boolean`);

    if (force.status === 'ready' && force.routedAtRound !== null) {
      fail(`${forceKey} ready force cannot have routedAtRound`);
    }
    if (force.status === 'routed') {
      const routedAtRound = force.routedAtRound;
      if (typeof routedAtRound !== 'number') {
        fail(`${forceKey} routed force requires routedAtRound >= 1`);
      } else {
        if (!Number.isInteger(routedAtRound) || routedAtRound < 1) {
          fail(`${forceKey} routed force requires routedAtRound >= 1`);
        }
        if (routedAtRound > world.round) fail(`${forceKey} routedAtRound cannot be in the future`);
      }
      if (territory.ownerFactionId !== force.factionId) {
        fail(`${forceKey} routed force must be in friendly territory`);
      }
      const enemyReadyPresent = Object.values(world.forces).some(
        other =>
          other.id !== force.id &&
          other.territoryId === force.territoryId &&
          other.status === 'ready' &&
          other.factionId !== force.factionId,
      );
      if (enemyReadyPresent) fail(`${forceKey} routed force cannot remain with enemy ready Force`);
    }

    if (force.status === 'ready') {
      const occupancyKey = `${force.factionId}:${force.territoryId}`;
      if (readyOccupancy.has(occupancyKey)) fail(`duplicate same-faction ready Force at ${force.territoryId}`);
      readyOccupancy.add(occupancyKey);

      if (territory.ownerFactionId !== force.factionId && !isActiveFrontAttacker(world, force)) {
        fail(`${forceKey} ready force in enemy territory must be activeFront attacker`);
      }
    }

    const commander = world.commanders[force.commanderId];
    if (!commander) fail(`${forceKey} references missing commander ${force.commanderId}`);
    if (commander.factionId !== force.factionId) fail(`${forceKey} commander faction mismatch`);
    const previousForce = commanderUse.get(force.commanderId);
    if (previousForce) fail(`commander ${force.commanderId} assigned to multiple forces: ${previousForce}, ${forceKey}`);
    commanderUse.set(force.commanderId, forceKey);
  }

  for (const [commanderKey, commander] of Object.entries(world.commanders)) {
    if (commander.id !== commanderKey) fail(`commander key/id mismatch for ${commanderKey}`);
    if (!world.factions[commander.factionId]) fail(`${commanderKey} has unknown faction`);
    if (!['aggressive', 'balanced', 'cautious'].includes(commander.doctrine)) {
      fail(`${commanderKey} has invalid doctrine ${String(commander.doctrine)}`);
    }
    if (!commanderUse.has(commander.id)) fail(`${commanderKey} is not assigned to a Force`);
  }

  if (world.officers !== undefined) {
    if (!world.officers || typeof world.officers !== 'object' || Array.isArray(world.officers)) fail('officers must be an object');
    for (const [key, officer] of Object.entries(world.officers)) {
      const [factionId] = key.split(':');
      if (!world.factions[factionId as FactionId]) fail(`officer ${key} has unknown faction`);
      if (!officer || typeof officer !== 'object') fail(`officer ${key} must be an object`);
      if (!Number.isFinite(officer.merit) || officer.merit < 0) fail(`officer ${key} has invalid merit`);
      if (officer.woundedUntilRound !== undefined && !Number.isInteger(officer.woundedUntilRound)) fail(`officer ${key} has invalid wound`);
    }
  }

  if (world.lives !== undefined) {
    for (const [key, life] of Object.entries(world.lives)) {
      if (!life?.hidden || !Array.isArray(life.known) || !Number.isFinite(life.hidden.prowess)) fail(`life ${key} is malformed`);
    }
  }
  if (world.economy !== undefined) {
    const eco = world.economy;
    if (!eco || typeof eco !== 'object' || !eco.factions || !eco.territories || !Array.isArray(eco.truces)) fail('economy is malformed');
    for (const [id, t] of Object.entries(eco.factions)) {
      if (!Number.isFinite(t.gold) || !Number.isFinite(t.food) || t.gold < 0 || t.food < 0) fail(`economy ${id} treasury invalid`);
      if (!['low', 'normal', 'high'].includes(t.tax)) fail(`economy ${id} tax invalid`);
    }
    for (const [id, h] of Object.entries(eco.territories)) {
      if (!world.territories[id]) fail(`economy territory ${id} unknown`);
      if (!Number.isFinite(h.unrest) || h.unrest < 0 || h.unrest > 100) fail(`economy territory ${id} unrest invalid`);
      if (!Number.isInteger(h.developed) || h.developed < 0 || h.developed > 3) fail(`economy territory ${id} development invalid`);
    }
  }
  if (world.bonds !== undefined) {
    if (!world.bonds || typeof world.bonds !== 'object' || Array.isArray(world.bonds)) fail('bonds must be an object');
    for (const [key, n] of Object.entries(world.bonds)) {
      if (!Number.isInteger(n) || n < 0) fail(`bond ${key} must be a non-negative integer`);
    }
  }
  if (world.forceExperience !== undefined) {
    if (!world.forceExperience || typeof world.forceExperience !== 'object' || Array.isArray(world.forceExperience)) fail('forceExperience must be an object');
    for (const [forceId, battles] of Object.entries(world.forceExperience)) {
      if (!Number.isInteger(battles) || battles < 0) fail(`forceExperience ${forceId} must be a non-negative integer`);
    }
  }

  for (const factionId of factionIds) {
    const knowledge = world.knowledge[factionId];
    if (!knowledge || typeof knowledge !== 'object') fail(`${factionId} is missing FactionKnowledge`);
    if (!knowledge.enemyForceReports || typeof knowledge.enemyForceReports !== 'object') {
      fail(`${factionId} is missing enemyForceReports`);
    }
    if (
      !knowledge.territoryObservations ||
      typeof knowledge.territoryObservations !== 'object' ||
      Array.isArray(knowledge.territoryObservations)
    ) fail(`${factionId} is missing valid territoryObservations`);
    for (const [territoryId, observation] of Object.entries(knowledge.territoryObservations)) {
      if (!observation) throw new RegionalStateValidationError(`${factionId} observation ${territoryId} must be an object`);
      if (!Object.prototype.hasOwnProperty.call(world.territories, territoryId)) {
        fail(`${factionId} observation has unknown Territory ${territoryId}`);
      }
      if (
        !observation || typeof observation !== 'object' || Array.isArray(observation) ||
        !Number.isInteger(observation.observedAtRound) || observation.observedAtRound < 0 ||
        observation.observedAtRound > world.round
      ) fail(`${factionId} observation ${territoryId} has invalid observedAtRound`);
      if (observation.observedEmpty !== undefined && typeof observation.observedEmpty !== 'boolean') {
        fail(`${factionId} observation ${territoryId} has invalid observedEmpty`);
      }
    }
    for (const [reportKey, report] of Object.entries(knowledge.enemyForceReports)) {
      if (report.forceId !== reportKey) fail(`${factionId} report key/id mismatch for ${reportKey}`);
      if (!world.territories[report.believedTerritoryId]) {
        fail(`${factionId} report ${reportKey} has unknown believed Territory`);
      }
      if (!Number.isInteger(report.estimatedStrength) || report.estimatedStrength < 500 || report.estimatedStrength % 500 !== 0) {
        fail(`${factionId} report ${reportKey} estimatedStrength must be a positive 500-step estimate`);
      }
      if (report.believedStatus !== 'ready' && report.believedStatus !== 'routed') {
        fail(`${factionId} report ${reportKey} has invalid believedStatus`);
      }
      if (!Number.isInteger(report.observedAtRound) || report.observedAtRound < 0 || report.observedAtRound > world.round) {
        fail(`${factionId} report ${reportKey} has invalid observedAtRound`);
      }
      const actualForce = world.forces[report.forceId];
      if (actualForce && actualForce.factionId === factionId) {
        fail(`${factionId} cannot store own Force ${report.forceId} as enemy report`);
      }
    }
  }
}
