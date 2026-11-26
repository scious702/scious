// Field battles: a committed player attack fought out in the real-time battle
// (src/arena). The world never trusts a result handed to it; it rebuilds the
// battle from the same seed, plan and recorded inputs and reads the outcome.
import {
  DEFAULT_PLAYER_PLAN,
  ENEMY_PRESETS,
  SLOTS,
  UNIT_KINDS,
  type AbilityId,
  type ArmyPlan,
  type Commander,
  type EnemyPreset,
  type Slot,
  type Stance,
  type Tag,
} from '../arena/roster.ts';
import { bondKey, createBattle, replay, runHeadless, terrainById, type Battle, type Input } from '../arena/sim.ts';
import { computeBattleDifficultyTier, type BattleDifficultyTier } from '../arena/grand-battle.ts';
import { counterattackControlPointKind, invasionControlPointKind, ownerBonusForBattle, type BattlePowerModifiers } from './battle.ts';
import { ALLY_FLANK_BONUS, PINCER_ATTACK_BONUS, RATION_BATTLE_BONUS, allyFlankSupport, effectiveTerritoryDefense, fortificationOf, isSabotaged, ownedTerritories, pincerSupport } from './economy.ts';
import { factionTraitOf, type FactionUnitMods } from './faction-traits.ts';
import { commanderPerkOf } from './commander-perks.ts';
import { factionOfficers } from './faction-officers.ts';
import { factionStatecraftMods } from './statecraft.ts';
import { tacticalBattleSeed } from './battle-tactics.ts';
import { CAMPAIGN_FACTION_CONTENT } from './campaign-content.ts';
import { estimateObservedStrength } from './knowledge.ts';
import { RegionalCommandError } from './transitions.ts';
import type { CommanderDoctrine, FactionId, RegionalWorldState, TerritoryId } from './types.ts';

/** Outcome of a player-fought 3-unit deployment Grand Battle. */
export interface GrandFieldResult {
  winner: 'player' | 'enemy' | 'draw';
  playerLossRate: number;
  enemyLossRate: number;
  seconds: number;
  staffId?: string;
}

/** What the player sends with the ATTACK that resolves a field battle. */
export interface FieldBattleOrders {
  plan: ArmyPlan[];
  inputs: Input[];
  /** Handed to the force commander instead of fought in person (full authority also runs the reserves). */
  autonomy?: 'strict' | 'limited' | 'full';
  /** Present when the player fought the battle in the 3-unit deployment Grand Battle screen. */
  grand?: GrandFieldResult;
}

/** Persistent record of an officer: wounds keep them out; merit accumulates. */
export interface OfficerState { woundedUntilRound?: number; merit: number }

/** How long a wound keeps a commander out of battle, in rounds. */
export const WOUND_ROUNDS = 3;

/** Field battles a force must come through before its men fight as veterans. */
export const VETERAN_BATTLES = 2;

export const isVeteranForce = (world: RegionalWorldState, forceId: string): boolean => {
  const force = world.forces[forceId];
  const req = force
    ? (commanderPerkOf(force.commanderId, world.commanders[force.commanderId]?.doctrine).veteranBattles ?? VETERAN_BATTLES)
    : VETERAN_BATTLES;
  return (world.forceExperience?.[forceId] ?? 0) >= req;
};

/** Share of the attacking force in each army. */
export const ARMY_SHARE: Record<Slot, number> = { center: 0.3, left: 0.2, right: 0.2, free1: 0.15, free2: 0.15 };

const DOCTRINE_TAGS: Record<CommanderDoctrine, Tag[]> = {
  aggressive: ['aggressive'],
  balanced: ['steadfast'],
  cautious: ['cautious', 'steadfast'],
};
const DOCTRINE_ABILITY: Record<CommanderDoctrine, AbilityId> = {
  aggressive: 'frontal_push',
  balanced: 'shield_wall',
  cautious: 'orderly_retreat',
};
const DOCTRINE_PRESET: Record<CommanderDoctrine, string> = {
  aggressive: 'aggressive',
  balanced: 'mobile',
  cautious: 'steadfast',
};

const officerKey = (factionId: FactionId, commanderId: string): string => `${factionId}:${commanderId}`;

export const officerState = (world: RegionalWorldState, factionId: FactionId, commanderId: string): OfficerState =>
  world.officers?.[officerKey(factionId, commanderId)] ?? { merit: 0 };

export const isWounded = (world: RegionalWorldState, factionId: FactionId, commanderId: string): boolean =>
  (officerState(world, factionId, commanderId).woundedUntilRound ?? -1) >= world.round;

/** The campaign commander of a force, as a battle commander. */
export const campaignCommander = (world: RegionalWorldState, factionId: FactionId, commanderId: string): Commander => {
  const doctrine = world.commanders[commanderId]?.doctrine ?? 'balanced';
  const content = CAMPAIGN_FACTION_CONTENT[factionId]?.commanders[commanderId];
  return {
    id: commanderId,
    name: content?.name ?? commanderId,
    tags: DOCTRINE_TAGS[doctrine],
    ability: DOCTRINE_ABILITY[doctrine],
    line: content?.oneLine ?? '',
  };
};

export const terrainForTerritory = (name: string, territoryId: TerritoryId): 'plain' | 'hills' | 'river' | 'woods' => {
  if (/산록|협곡|구릉|고원|광산|산악/.test(name)) return 'hills';
  if (/하곡|하류|연안|강|만|반도/.test(name)) return 'river';
  if (/숲|산림|삼림/.test(name)) return 'woods';
  if (/분지|평야|도시/.test(name)) return 'plain';
  let h = 0;
  for (const ch of territoryId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (['plain', 'hills', 'river', 'woods'] as const)[h % 4];
};

export interface FieldBattleSetup {
  /** The player attacks, or defends against an attack. */
  role: 'attacker' | 'defender';
  seed: number;
  territoryId: TerritoryId;
  terrainId: string;
  /** Enemy order of battle. Hidden from the player unless `scouted`. */
  enemy: EnemyPreset;
  /** Player commanders that may take part (force commander first). */
  roster: Commander[];
  /** Commanders who cannot fight this battle (wounded). */
  unavailable: string[];
  forceCommanderId: string;
  men: Record<Slot, number>;
  /** Holding-ground morale bonus: who owns the ground decides who gets it. */
  playerBonus: number;
  enemyBonus: number;
  /** The player scouted this territory recently enough to know the enemy's unit mix. */
  scouted: boolean;
  /** Seasoned forces fight as veterans (morale and attack). */
  veteran: boolean;
  /** How many battles pairs of the player's commanders have fought together in the center. */
  bonds: Record<string, number>;
  enemyVeteran: boolean;
  enemyEstimate: number;
  playerFactionId?: FactionId;
  enemyFactionId?: FactionId;
  enemyCommanderId?: string;
  enemyCommanderName?: string;
  playerAllySupport?: boolean;
  enemyAllySupport?: boolean;
  playerPincerSupport?: boolean;
  enemyPincerSupport?: boolean;
  territorySabotaged?: boolean;
  territoryFortified?: number;
  territoryDeveloped?: number;
  enemyTier?: BattleDifficultyTier;
  enemyTierReasons?: string[];
  playerUnitMods?: FactionUnitMods;
  enemyUnitMods?: FactionUnitMods;
  playerTraitBonusLabel?: string;
  enemyTraitBonusLabel?: string;
  playerCommanderPerkLabel?: string;
  enemyCommanderPerkLabel?: string;
}

const split = (strength: number): Record<Slot, number> => {
  const men = Object.fromEntries(SLOTS.map(s => [s, Math.floor(strength * ARMY_SHARE[s])])) as Record<Slot, number>;
  men.center += strength - SLOTS.reduce((sum, s) => sum + men[s], 0);
  return men;
};

interface SetupInput {
  playerForceId: string;
  enemyForceId: string;
  targetTerritoryId: TerritoryId;
  /** Who started it: the player attacking, or defending against an attack. */
  role: 'attacker' | 'defender';
  enemyEstimate: number;
}

const buildSetup = (world: RegionalWorldState, playerFactionId: FactionId, input: SetupInput): FieldBattleSetup => {
  const own = world.forces[input.playerForceId];
  const foe = world.forces[input.enemyForceId];
  const territory = world.territories[input.targetTerritoryId];
  if (!own || !foe || !territory) throw new RegionalCommandError('field battle participants are missing');
  const attacker = input.role === 'attacker' ? own : foe;
  const foeDoctrine = world.commanders[foe.commanderId]?.doctrine ?? 'balanced';
  const template = ENEMY_PRESETS.find(p => p.id === DOCTRINE_PRESET[foeDoctrine]) ?? ENEMY_PRESETS[0];
  const enemyMen = split(foe.strength);
  const enemy: EnemyPreset = {
    ...template,
    name: `${CAMPAIGN_FACTION_CONTENT[foe.factionId]?.name ?? foe.factionId} 군`,
    // An attacking enemy comes on along the whole line.
    armies: template.armies.map(a => ({
      ...a,
      men: Math.max(1, enemyMen[a.slot]),
      veteran: a.veteran || isVeteranForce(world, foe.id),
      stance: input.role === 'defender' && !a.slot.startsWith('free') ? 'attack' : a.stance,
    })),
  };
  // The side that owns the ground gets the territory's defense (and castle) as morale.
  const counterattack = territory.ownerFactionId === attacker.factionId;
  const controlPoint = counterattack
    ? counterattackControlPointKind(world, territory.id)
    : invasionControlPointKind(world, territory.id);
  const effDefense = effectiveTerritoryDefense(world, territory.id);
  const bonus = ownerBonusForBattle(effDefense, controlPoint);
  const playerOwnsGround = territory.ownerFactionId === playerFactionId;
  const rationBonus = world.economy?.rationedForces?.includes(own.id) ? RATION_BATTLE_BONUS : 0;
  const playerAllySupport = allyFlankSupport(world, playerFactionId, territory.id);
  const enemyAllySupport = allyFlankSupport(world, foe.factionId, territory.id);
  const playerPincerSupport = input.role === 'attacker' && pincerSupport(world, own.id, territory.id);
  const enemyPincerSupport = input.role === 'defender' && pincerSupport(world, foe.id, territory.id);
  const territorySabotaged = isSabotaged(world, territory.id);
  const territoryFortified = fortificationOf(world, territory.id);
  const territoryDeveloped = world.economy?.territories[territory.id]?.developed ?? 0;
  const devHomeBonus = territoryDeveloped * 0.03;
  const foeVeteran = isVeteranForce(world, foe.id);
  const foeLand = ownedTerritories(world, foe.factionId).length;
  const tierInfo = computeBattleDifficultyTier({
    round: world.round,
    territoryDeveloped,
    territoryFortified,
    enemyVeteran: foeVeteran,
    enemyEmpireLand: foeLand,
  });
  const pTrait = factionTraitOf(playerFactionId);
  const eTrait = factionTraitOf(foe.factionId);
  const pTraitBonus = (input.role === 'attacker' ? (pTrait?.attackBonus ?? 0) : (pTrait?.defenseBonus ?? 0))
    + (playerAllySupport ? (pTrait?.allyFlankExtra ?? 0) : 0)
    + (playerPincerSupport ? (pTrait?.pincerExtra ?? 0) : 0);
  const eTraitBonus = (input.role === 'defender' ? (eTrait?.attackBonus ?? 0) : (eTrait?.defenseBonus ?? 0))
    + (enemyAllySupport ? (eTrait?.allyFlankExtra ?? 0) : 0)
    + (enemyPincerSupport ? (eTrait?.pincerExtra ?? 0) : 0);
  const pPerk = commanderPerkOf(own.commanderId, world.commanders[own.commanderId]?.doctrine);
  const ePerk = commanderPerkOf(foe.commanderId, world.commanders[foe.commanderId]?.doctrine);
  const pPerkBonus = input.role === 'attacker'
    ? (pPerk.attackBonus ?? 0) + (effDefense > 0 ? (pPerk.siegeAttackBonus ?? 0) : 0) + (playerPincerSupport ? (pPerk.pincerBonus ?? 0) : 0)
    : (pPerk.defenseBonus ?? 0);
  const ePerkBonus = input.role === 'defender'
    ? (ePerk.attackBonus ?? 0) + (effDefense > 0 ? (ePerk.siegeAttackBonus ?? 0) : 0) + (enemyPincerSupport ? (ePerk.pincerBonus ?? 0) : 0)
    : (ePerk.defenseBonus ?? 0);
  const life = world.lives?.[`${playerFactionId}:${own.commanderId}`];
  // The battle is the real world: the officer's true skill counts, though no screen shows it.
  const force = { ...campaignCommander(world, playerFactionId, own.commanderId), ...(life ? { prowess: life.hidden.prowess } : {}) };
  const recruited = world.economy?.recruitedOfficers?.[playerFactionId] ?? [];
  const seenRoster = new Set<string>([force.id]);
  const roster: Commander[] = [force];
  for (const c of [...factionOfficers(playerFactionId), ...recruited]) {
    if (!seenRoster.has(c.id)) {
      seenRoster.add(c.id);
      roster.push(c);
    }
  }
  const report = world.knowledge[playerFactionId]?.enemyForceReports[foe.id];
  return {
    role: input.role,
    seed: (tacticalBattleSeed(world.round, attacker.id, territory.id) ^ world.seed) >>> 0,
    terrainId: terrainForTerritory(territory.name, territory.id),
    territoryId: territory.id,
    enemy,
    roster,
    unavailable: roster.filter(c => c.id !== force.id && isWounded(world, playerFactionId, c.id)).map(c => c.id),
    forceCommanderId: force.id,
    men: split(own.strength),
    playerBonus: (playerOwnsGround ? bonus + devHomeBonus : 0) + rationBonus + (playerAllySupport ? ALLY_FLANK_BONUS : 0) + (playerPincerSupport ? PINCER_ATTACK_BONUS : 0) + pTraitBonus + pPerkBonus + factionStatecraftMods(world, playerFactionId).battleBonus,
    enemyBonus: (playerOwnsGround ? 0 : bonus + devHomeBonus) + (enemyAllySupport ? ALLY_FLANK_BONUS : 0) + (enemyPincerSupport ? PINCER_ATTACK_BONUS : 0) + eTraitBonus + ePerkBonus,
    scouted: Boolean(report && world.round - report.observedAtRound <= 1),
    veteran: isVeteranForce(world, own.id),
    bonds: bondsOf(world, playerFactionId),
    enemyVeteran: foeVeteran,
    enemyEstimate: input.enemyEstimate,
    playerFactionId,
    enemyFactionId: foe.factionId,
    enemyCommanderId: foe.commanderId,
    enemyCommanderName: CAMPAIGN_FACTION_CONTENT[foe.factionId]?.commanders[foe.commanderId]?.name ?? enemy.name,
    ...(playerAllySupport ? { playerAllySupport: true } : {}),
    ...(enemyAllySupport ? { enemyAllySupport: true } : {}),
    ...(playerPincerSupport ? { playerPincerSupport: true } : {}),
    ...(enemyPincerSupport ? { enemyPincerSupport: true } : {}),
    ...(territorySabotaged ? { territorySabotaged: true } : {}),
    ...(territoryFortified > 0 ? { territoryFortified } : {}),
    ...(territoryDeveloped > 0 ? { territoryDeveloped } : {}),
    enemyTier: tierInfo.tier,
    ...(tierInfo.reasons.length ? { enemyTierReasons: tierInfo.reasons } : {}),
    ...(pTrait?.unitMods ? { playerUnitMods: pTrait.unitMods } : {}),
    ...(eTrait?.unitMods ? { enemyUnitMods: eTrait.unitMods } : {}),
    ...(pTrait && (pTraitBonus > 0 || pTrait.unitMods) ? { playerTraitBonusLabel: `${pTrait.glyph} ${pTrait.name}` } : {}),
    ...(eTrait && (eTraitBonus > 0 || eTrait.unitMods) ? { enemyTraitBonusLabel: `${eTrait.glyph} ${eTrait.name}` } : {}),
    playerCommanderPerkLabel: `${pPerk.glyph} ${pPerk.name}`,
    enemyCommanderPerkLabel: `${ePerk.glyph} ${ePerk.name}`,
  };
};

/** Setup for a player attack that met a defender (the pending contact). */
export const fieldBattleSetup = (
  world: RegionalWorldState,
  playerFactionId: FactionId,
  contact: { attackerForceId: string; targetTerritoryId: TerritoryId; defenderForceId: string; estimatedStrength: number },
): FieldBattleSetup => buildSetup(world, playerFactionId, {
  playerForceId: contact.attackerForceId,
  enemyForceId: contact.defenderForceId,
  targetTerritoryId: contact.targetTerritoryId,
  role: 'attacker',
  enemyEstimate: contact.estimatedStrength,
});

/** Setup for defending against an enemy attack on one of the player's forces. */
export const defenseBattleSetup = (
  world: RegionalWorldState,
  playerFactionId: FactionId,
  defense: { attackerForceId: string; defenderForceId: string; targetTerritoryId: TerritoryId },
): FieldBattleSetup => buildSetup(world, playerFactionId, {
  playerForceId: defense.defenderForceId,
  enemyForceId: defense.attackerForceId,
  targetTerritoryId: defense.targetTerritoryId,
  role: 'defender',
  enemyEstimate: estimateObservedStrength(world.forces[defense.attackerForceId]?.strength ?? 0),
});

/**
 * A battle between two AI factions, fought out unseen on the same field
 * battle rules. Both sides follow their commanders' doctrine; generals run the
 * reserves on both sides.
 */
export const aiFieldOutcome = (
  world: RegionalWorldState,
  attackerForceId: string,
  defenderForceId: string,
  targetTerritoryId: TerritoryId,
): FieldOutcome => {
  const attacker = world.forces[attackerForceId];
  const defender = world.forces[defenderForceId];
  const territory = world.territories[targetTerritoryId];
  if (!attacker || !defender || !territory) throw new RegionalCommandError('field battle participants are missing');
  const doctrineOf = (commanderId: string) => world.commanders[commanderId]?.doctrine ?? 'balanced';
  const templateFor = (doctrine: CommanderDoctrine) => ENEMY_PRESETS.find(p => p.id === DOCTRINE_PRESET[doctrine]) ?? ENEMY_PRESETS[0];
  // The attacker plays the "player" side of the battle model.
  const lead = campaignCommander(world, attacker.factionId, attacker.commanderId);
  const attackTemplate = templateFor(doctrineOf(attacker.commanderId));
  const wingOfficer = (slot: Slot): Commander => ({
    id: `${attacker.id}:${slot}`,
    name: '',
    tags: attackTemplate.armies.find(a => a.slot === slot)?.tags ?? [],
    ability: lead.ability,
    line: '',
  });
  const roster = [lead, wingOfficer('left'), wingOfficer('right')];
  const attackMen = split(attacker.strength);
  const plan: ArmyPlan[] = attackTemplate.armies.map(a => ({
    slot: a.slot,
    kind: a.kind,
    men: Math.max(1, attackMen[a.slot]),
    veteran: a.veteran || isVeteranForce(world, attacker.id),
    stance: a.slot.startsWith('free') ? 'hold' : 'attack',
    commanders: a.slot === 'center' ? [lead.id] : a.slot === 'left' || a.slot === 'right' ? [`${attacker.id}:${a.slot}`] : [],
  }));
  const defendTemplate = templateFor(doctrineOf(defender.commanderId));
  const defendMen = split(defender.strength);
  const enemy: EnemyPreset = {
    ...defendTemplate,
    armies: defendTemplate.armies.map(a => ({ ...a, men: Math.max(1, defendMen[a.slot]), veteran: a.veteran || isVeteranForce(world, defender.id) })),
  };
  const counterattack = territory.ownerFactionId === attacker.factionId;
  const bonus = ownerBonusForBattle(
    territory.defense,
    counterattack ? counterattackControlPointKind(world, territory.id) : invasionControlPointKind(world, territory.id),
  );
  const battle = runHeadless(createBattle(
    (tacticalBattleSeed(world.round, attacker.id, territory.id) ^ world.seed) >>> 0,
    plan,
    enemy,
    {
      terrain: terrainForTerritory(territory.name, territory.id),
      roster,
      autoPlayer: true,
      attackerBonus: counterattack ? bonus : 0,
      defenderBonus: counterattack ? 0 : bonus,
    },
  ));
  return fieldOutcome(battle, 'attacker');
};

/** Checks the player's plan against the setup and fixes the numbers the player does not choose. */
export const normalizeFieldPlan = (setup: FieldBattleSetup, plan: ArmyPlan[]): ArmyPlan[] => {
  if (!Array.isArray(plan) || plan.length !== SLOTS.length) throw new RegionalCommandError('field plan needs five armies');
  const seats: Record<Slot, number> = { center: 3, left: 1, right: 1, free1: 0, free2: 0 };
  const known = new Set(setup.roster.map(c => c.id));
  const used = new Set<string>();
  const out = SLOTS.map(slot => {
    const p = plan.find(x => x?.slot === slot);
    if (!p) throw new RegionalCommandError(`field plan is missing ${slot}`);
    if (!UNIT_KINDS.includes(p.kind)) throw new RegionalCommandError('field plan has an unknown unit kind');
    if (p.stance !== 'attack' && p.stance !== 'hold') throw new RegionalCommandError('field plan has an unknown stance');
    const commanders = (Array.isArray(p.commanders) ? p.commanders : []).slice(0, seats[slot]).map(id => (typeof id === 'string' ? id : ''));
    for (const id of commanders.filter(Boolean)) {
      if (!known.has(id)) throw new RegionalCommandError(`unknown commander ${id}`);
      if (setup.unavailable.includes(id)) throw new RegionalCommandError(`${id} is wounded`);
      if (used.has(id)) throw new RegionalCommandError(`${id} is seated twice`);
      used.add(id);
    }
    return { slot, kind: p.kind, stance: p.stance, men: Math.max(1, setup.men[slot]), veteran: setup.veteran, commanders };
  });
  if (out[0].commanders[0] !== setup.forceCommanderId) {
    throw new RegionalCommandError('the force commander must lead the center');
  }
  return out;
};

/** Replays the field battle exactly as the player fought it (finishing it if inputs stop early). */
export const runFieldBattle = (setup: FieldBattleSetup, orders: FieldBattleOrders): Battle => {
  const plan = normalizeFieldPlan(setup, orders.plan);
  if (!Array.isArray(orders.inputs)) throw new RegionalCommandError('field battle inputs must be a list');
  const options = {
    terrain: setup.terrainId, roster: setup.roster, defenderBonus: setup.enemyBonus, attackerBonus: setup.playerBonus, bonds: setup.bonds,
    reserveGeneral: orders.autonomy === 'full',
  };
  const battle = replay(setup.seed, plan, setup.enemy, orders.inputs, Number.MAX_SAFE_INTEGER, options);
  return battle.result ? battle : runHeadless(battle);
};

const lossRate = (battle: Battle, side: 'player' | 'enemy'): number => {
  const armies = battle.armies.filter(a => a.side === side);
  const total = armies.reduce((s, a) => s + a.maxMen, 0);
  // Men in broken armies are partly lost as stragglers.
  const lost = armies.reduce((s, a) => s + (a.maxMen - a.men) + (a.status === 'ready' ? 0 : a.men * 0.15), 0);
  return Math.min(0.6, Math.max(0.03, lost / total));
};

export interface FieldOutcome {
  winner: 'attacker' | 'defender';
  attackerLossRate: number;
  defenderLossRate: number;
}

/** The battle's verdict for the world. A draw leaves the ground with the defender. */
export const fieldOutcome = (battle: Battle, role: 'attacker' | 'defender' = 'attacker'): FieldOutcome => {
  const own = Math.round(lossRate(battle, 'player') * 1000) / 1000;
  const foe = Math.round(lossRate(battle, 'enemy') * 1000) / 1000;
  const playerWon = battle.result?.winner === 'player';
  return role === 'attacker'
    ? { winner: playerWon ? 'attacker' : 'defender', attackerLossRate: own, defenderLossRate: foe }
    : { winner: battle.result?.winner === 'enemy' ? 'attacker' : 'defender', attackerLossRate: foe, defenderLossRate: own };
};

/** Converts a Grand Battle result into a regional FieldOutcome. */
export const grandFieldOutcome = (grand: GrandFieldResult, role: 'attacker' | 'defender' = 'attacker'): FieldOutcome => {
  const clampRate = (r: number) => Math.round(Math.min(0.6, Math.max(0.03, r)) * 1000) / 1000;
  const own = clampRate(grand.playerLossRate);
  const foe = clampRate(grand.enemyLossRate);
  const playerWon = grand.winner === 'player';
  return role === 'attacker'
    ? { winner: playerWon ? 'attacker' : 'defender', attackerLossRate: own, defenderLossRate: foe }
    : { winner: grand.winner === 'enemy' ? 'attacker' : 'defender', attackerLossRate: foe, defenderLossRate: own };
};

export interface GrandOfficerOutcome {
  merit: Record<string, number>;
  wounded: string[];
  leaderWounded: boolean;
}

/** Records merit, bonds, and realistic heavy-battle wounds for a Grand Battle. */
export const recordGrandOfficers = (
  world: RegionalWorldState,
  factionId: FactionId,
  forceCommanderId: string,
  grand: GrandFieldResult,
): GrandOfficerOutcome => {
  world.officers ??= {};
  const merit: Record<string, number> = {};
  const leadPoints = grand.winner === 'player' ? 3 : 1;
  merit[forceCommanderId] = leadPoints;
  if (grand.staffId && grand.staffId !== forceCommanderId) {
    merit[grand.staffId] = grand.winner === 'player' ? 2 : 1;
  }
  for (const [id, points] of Object.entries(merit)) {
    const key = officerKey(factionId, id);
    world.officers[key] = { ...officerState(world, factionId, id), merit: officerState(world, factionId, id).merit + points };
  }

  // Record camaraderie bond between force commander and participating staff advisor
  if (grand.staffId && grand.staffId !== forceCommanderId) {
    world.bonds ??= {};
    const bKey = `${factionId}:${bondKey(forceCommanderId, grand.staffId)}`;
    world.bonds[bKey] = (world.bonds[bKey] ?? 0) + 1;
  }

  // Deterministic wound check on severe casualties or heavy defeat
  const wounded: string[] = [];
  const staffHeavyHit = grand.playerLossRate >= 0.34 || (grand.winner === 'enemy' && grand.playerLossRate >= 0.25);
  if (grand.staffId && grand.staffId !== forceCommanderId && staffHeavyHit) {
    const key = officerKey(factionId, grand.staffId);
    world.officers[key] = { ...officerState(world, factionId, grand.staffId), woundedUntilRound: world.round + WOUND_ROUNDS };
    wounded.push(grand.staffId);
  }
  const leaderWounded = grand.winner === 'enemy' && grand.playerLossRate >= 0.38;

  return { merit, wounded, leaderWounded };
};

export const fieldModifiers = (outcome: FieldOutcome): BattlePowerModifiers => ({
  attackerMultiplier: 1,
  defenderMultiplier: 1,
  fieldOutcome: outcome,
});

/** After the battle: wounds keep officers out for a while; merit adds up. */
const bondsOf = (world: RegionalWorldState, factionId: FactionId): Record<string, number> =>
  Object.fromEntries(Object.entries(world.bonds ?? {})
    .filter(([key]) => key.startsWith(`${factionId}:`))
    .map(([key, n]) => [key.slice(factionId.length + 1), n]));

/** The commanders of the center who fought this battle together know each other a little better. */
export const recordBonds = (world: RegionalWorldState, factionId: FactionId, battle: Battle): void => {
  const center = battle.armies.find(a => a.side === 'player' && a.slot === 'center');
  const ids = (center?.commanders ?? []).filter(Boolean);
  world.bonds ??= {};
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const key = `${factionId}:${bondKey(ids[i], ids[j])}`;
      world.bonds[key] = (world.bonds[key] ?? 0) + 1;
    }
  }
};

/** Both forces that came through a field battle gain experience. */
export const recordExperience = (world: RegionalWorldState, forceIds: string[]): void => {
  world.forceExperience ??= {};
  for (const id of forceIds) if (world.forces[id]) world.forceExperience[id] = (world.forceExperience[id] ?? 0) + 1;
};

export const recordOfficers = (world: RegionalWorldState, factionId: FactionId, battle: Battle, forceCommanderId: string): void => {
  world.officers ??= {};
  for (const [id, points] of Object.entries(battle.merit)) {
    const key = officerKey(factionId, id);
    world.officers[key] = { ...officerState(world, factionId, id), merit: officerState(world, factionId, id).merit + points };
  }
  // The force's own commander keeps leading it, wounded or not; only officers sit out.
  for (const id of battle.wounded.filter(w => w !== forceCommanderId)) {
    const key = officerKey(factionId, id);
    world.officers[key] = { ...officerState(world, factionId, id), woundedUntilRound: world.round + WOUND_ROUNDS };
  }
};

/** Default plan for a campaign battle: force commander leads the center, healthy officers fill the rest. */
export const defaultFieldPlan = (setup: FieldBattleSetup): ArmyPlan[] => {
  const free = setup.roster.filter(c => c.id !== setup.forceCommanderId && !setup.unavailable.includes(c.id)).map(c => c.id);
  const seats: Record<Slot, string[]> = {
    center: [setup.forceCommanderId, free[0] ?? '', free[1] ?? ''],
    left: [free[2] ?? ''],
    right: [free[3] ?? ''],
    free1: [],
    free2: [],
  };
  // Defending: the line holds its ground and lets the enemy come.
  const stance = (p: ArmyPlan): Stance => setup.role === 'defender' && !p.slot.startsWith('free') ? 'hold' : p.stance;
  return DEFAULT_PLAYER_PLAN.map(p => ({ ...p, stance: stance(p), men: setup.men[p.slot], veteran: setup.veteran, commanders: seats[p.slot] }));
};
