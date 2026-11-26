// Statecraft for the western campaign: gold, food, taxes, unrest, development,
// truces and round events. On only when world.economy exists (the game
// turns it on); without it every rule runs exactly as before.
//
// Design (master design §1.3, §7): no building-by-building upgrade chores.
// The player sets a few policies (tax, where to invest, whom to make peace
// with) and lives with what they cause.
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import type { Commander } from '../arena/roster.ts';
import { MAZE_CITY_GOLD, MAZE_CRACK_GOLD, rimTerritoriesOf } from './maze-city.ts';
import { factionTraitOf } from './faction-traits.ts';
import { commanderPerkOf } from './commander-perks.ts';
import { factionOfficers } from './faction-officers.ts';
import { seasonOf } from './seasons.ts';
import type { PendingCourtEvent } from './court-events.ts';
import {
  factionStatecraftMods,
  type CourtOfficeId,
  type NationalEdictId,
  type TerritoryFocusId,
} from './statecraft.ts';

export type TaxLevel = 'low' | 'normal' | 'high';
export const TAX_NAME: Record<TaxLevel, string> = { low: '낮음', normal: '보통', high: '높음' };

export interface FactionTreasury { gold: number; food: number; tax: TaxLevel }
export interface TerritoryHolding {
  unrest: number;
  developed: number;
  lastOwner: FactionId;
  /** Previous owner before conquest; loyalist rebellions may defect back to them if crushed/ignored. */
  formerOwner?: FactionId;
  /** True while a newly conquered territory has not yet been pacified (rises in unrest unless governed!). */
  occupied?: boolean;
  fortified?: number;
  sabotagedUntilRound?: number;
  /** Strategic territory specialization unlocked at developed >= 1. */
  focus?: TerritoryFocusId;
}
export interface Truce { a: FactionId; b: FactionId; untilRound: number }
export interface Tribute { payer: FactionId; receiver: FactionId; amount: number; untilRound: number }

export interface PendingRebellion {
  id: string;
  territoryId: TerritoryId;
  factionId: FactionId;
  formerOwner?: FactionId;
  rebelName: string;
  rebelStrength: number;
  round: number;
}

export interface DiplomaticOffer {
  id: string;
  kind: 'peace_offer' | 'alliance_offer' | 'joint_war_offer';
  from: FactionId;
  to: FactionId;
  round: number;
  gold?: number;
  target?: FactionId;
}

export interface JointWar {
  requester: FactionId;
  ally: FactionId;
  target: FactionId;
  untilRound: number;
}

export interface CaptiveOfficer {
  id: string;
  officer: Commander;
  originFactionId: FactionId;
  capturedRound: number;
  ransomGold: number;
  recruitGold: number;
  sourceTerritoryId: TerritoryId;
}

export interface EconomyState {
  /** Factions run by people: the AI does not set their policies. */
  humans: FactionId[];
  factions: Record<FactionId, FactionTreasury>;
  territories: Record<TerritoryId, TerritoryHolding>;
  truces: Truce[];
  /** Territory ids developed this round (one step per territory per round). */
  developedThisRound: TerritoryId[];
  /** Territory ids fortified this round (one step per territory per round). */
  fortifiedThisRound?: TerritoryId[];
  /** Factions that ran a sabotage operation this round (once per faction per round). */
  sabotagedThisRound?: FactionId[];
  /** Force ids reinforced this round (once per force per round). */
  reinforcedThisRound?: string[];
  /** Factions that hired mercenaries this round (once per faction per round). */
  hiredThisRound?: FactionId[];
  /** Territory ids that held a feast this round. */
  feastedThisRound?: TerritoryId[];
  /** Territory ids that received food relief this round. */
  relievedThisRound?: TerritoryId[];
  /** Force ids fed extra rations this round (+10% battle staying power). */
  rationedForces?: string[];
  /** Factions that sold surplus food for gold this round. */
  soldFoodThisRound?: FactionId[];
  /** Goodwill bought with gifts, keyed "giver>receiver" (0..3). Spent when a truce is made. */
  goodwill?: Record<string, number>;
  /** Standing alliances: no war between them, and they see what the other holds. */
  alliances?: { a: FactionId; b: FactionId; sinceRound: number; untilRound?: number; against?: FactionId }[];
  /** Tribute an AI realm demanded of the player, waiting for an answer in the player's phase. */
  demands?: { from: FactionId; to: FactionId; round: number }[];
  /** Proactive diplomatic offers from AI realms (peace indemnity, alliance proposal, joint war call). */
  offers?: DiplomaticOffer[];
  /** Active allied joint-offensive directives: ally prioritizes attacking target until round. */
  jointWars?: JointWar[];
  /** Rounds of betrayal infamy remaining per faction (blocks new alliances, hardens truces). */
  infamy?: Record<FactionId, number>;
  /** Cooldown round until next ally aid request, keyed "requester>ally". */
  aidCooldown?: Record<string, number>;
  /** AI realms the player attacked during the opening grace: they no longer hold back. */
  graceBroken?: FactionId[];
  /** Round since which each realm has met the prosperity mark without a break. */
  prosperousSince?: Record<FactionId, number>;
  /** Gold paid every round from one realm to another until a round. */
  tributes?: Tribute[];
  /** Factions the player already pressed for tribute this round. */
  demandedThisRound?: FactionId[];
  /** Captured enemy officers awaiting recruitment, ransom, or release. */
  captives?: CaptiveOfficer[];
  /** Enemy officers recruited into a faction's battle advisor roster. */
  recruitedOfficers?: Record<FactionId, Commander[]>;
  /** Pending interactive NPC court/frontline dilemma event waiting for the player's choice. */
  pendingCourtEvent?: PendingCourtEvent;
  /** Last round a court event triggered (prevents duplicate triggers on reload). */
  lastCourtEventRound?: number;
  /** IDs of court events already encountered in this campaign. */
  seenCourtEvents?: string[];
  /** Active uprisings in misgoverned or unpacified conquered territories awaiting player suppression. */
  pendingRebellions?: PendingRebellion[];
  /** Quarterly national edict chosen by a faction (4 rounds). */
  edicts?: Record<FactionId, { id: NationalEdictId; untilRound: number }>;
  /** Officers appointed to the 3 court offices (chancellor, quartermaster, spymaster). */
  courtOffices?: Record<FactionId, Partial<Record<CourtOfficeId, string>>>;
  /** IDs of unique wandering heroes already recruited by any faction. */
  recruitedWanderers?: string[];
  /** Number of times each faction refreshed visiting wandering heroes via scouting. */
  scoutedHeroOffset?: Record<FactionId, number>;
  /** Factions that already scouted wandering heroes this round (once per round). */
  scoutedHeroThisRound?: FactionId[];
  /** Faction story acts (2, 3) already resolved by each faction. */
  completedStoryActs?: Record<FactionId, number[]>;
  /** Pending newly-unlocked Act 2 or Act 3 story chapter awaiting the player's choice. */
  pendingStoryAct?: { factionId: FactionId; act: 2 | 3 };
}

// ---- numbers (tuned for balanced multi-path play) ----

export const TAX_GOLD: Record<TaxLevel, number> = { low: 0.7, normal: 1, high: 1.4 };
export const TAX_UNREST: Record<TaxLevel, number> = { low: -5, normal: -1, high: 7 };
export const FOOD_PER_THOUSAND = 12;
export const RECRUIT_GOLD_PER_MAN = 0.3;
/** Soldiers' pay, gold per thousand men per round. */
export const PAY_PER_THOUSAND = 16;
export const REINFORCE_STEP = 1000;
export const REINFORCE_GOLD_PER_MAN = 0.45;
export const FORCE_CAP = 6000;
/** Mercenaries fill a force on home ground, or partially reinforce on enemy fronts at a steep surcharge. */
export const MERCENARY_GOLD_PER_MAN = 0.9;
export const MERCENARY_FRONT_MULTIPLIER = 1.5;
export const GIFT_COST = 150;
export const MAX_GOODWILL = 3;
export const FEAST_COST = 120;
export const FEAST_UNREST = 25;
export const RELIEF_FOOD_COST = 120;
export const RELIEF_UNREST = 20;
export const RATION_FOOD_COST = 150;
export const RATION_BATTLE_BONUS = 0.1;
export const ALLY_FLANK_BONUS = 0.08;
export const PINCER_ATTACK_BONUS = 0.14;
export const FORTIFY_COST = [220, 420] as const;
export const MAX_FORTIFIED = 2;
export const FORTIFY_DEFENSE_BONUS = 0.08;
export const SABOTAGE_COST = 160;
export const SABOTAGE_UNREST = 25;
export const SABOTAGE_DEFENSE_PENALTY = 0.12;
export const SABOTAGE_ROUNDS = 2;
export const EMPIRE_TIER2_TERRITORIES = 7;
export const EMPIRE_TIER3_TERRITORIES = 13;
export const SELL_FOOD_AMOUNT = 200;
export const SELL_FOOD_GOLD = 90;
export const ALLIANCE_GOODWILL = 2;
export const BETRAYAL_INFAMY = 6;
export const MAX_INFAMY = 12;
export const JOINT_WAR_COST = 100;
export const JOINT_WAR_ROUNDS = 5;
export const ALLY_AID_GOLD = 180;
export const ALLY_AID_FOOD = 180;
export const ALLY_SEND_AMOUNT = 150;
export const ALLY_AID_COOLDOWN = 5;
export const PROSPERITY_DEVELOPMENT = 20;
export const PROSPERITY_GOLD = 7500;
export const PROSPERITY_TERRITORIES = 10;
/** Prosperity wins only once it has lasted this many rounds: long enough for the neighbours to hear and act. */
export const PROSPERITY_ROUNDS = 6;
export const TRIBUTE_AMOUNT = 80;
export const TRIBUTE_ROUNDS = 5;
/** Demand tribute only from a realm your known armies outnumber this much. */
export const TRIBUTE_FORCE_RATIO = 1.8;
export const DEVELOP_COST = [250, 500, 800] as const;
export const MAX_DEVELOPED = 3;
export const CAPTURE_UNREST = 58;
export const OCCUPIED_UNREST_DRIFT = 10;
export const PACIFY_UNREST_AT = 25;
export const REVOLT_AT = 85;
export const REBELLION_APPEASE_GOLD = 180;
export const REBELLION_APPEASE_FOOD = 120;
export const TRUCE_COST = 200;
export const TRUCE_ROUNDS = 6;
export const START_GOLD = 600;
export const START_FOOD = 400;
export const CAPTIVE_RECRUIT_GOLD = 180;
export const CAPTIVE_RANSOM_GOLD = 240;
export const CAPTIVE_RANSOM_MIN = 120;
export const CAPTIVE_RELEASE_INFAMY = 2;

export const developCostFor = (factionId: FactionId, currentLevel: number, round?: number, world?: RegionalWorldState): number => {
  const base = DEVELOP_COST[currentLevel] ?? 0;
  const seasonMul = round !== undefined ? seasonOf(round).devCostMul : 1;
  const stateMul = world ? factionStatecraftMods(world, factionId).devCostMul : 1;
  return base ? Math.round(base * (factionTraitOf(factionId)?.devCostMul ?? 1) * seasonMul * stateMul) : 0;
};

export const fortifyCostFor = (factionId: FactionId, currentLevel: number): number => {
  const base = FORTIFY_COST[currentLevel] ?? 0;
  return base ? Math.round(base * (factionTraitOf(factionId)?.fortifyCostMul ?? 1)) : 0;
};

export const sabotageCostFor = (factionId: FactionId, world?: RegionalWorldState): number => {
  const stateMul = world ? factionStatecraftMods(world, factionId).diploCostMul : 1;
  return Math.round(SABOTAGE_COST * (factionTraitOf(factionId)?.sabotageCostMul ?? 1) * stateMul);
};

export const giftCostFor = (factionId: FactionId, world?: RegionalWorldState): number => {
  const stateMul = world ? factionStatecraftMods(world, factionId).diploCostMul : 1;
  return Math.round(GIFT_COST * (factionTraitOf(factionId)?.giftCostMul ?? 1) * stateMul);
};

export const rationCostFor = (factionId: FactionId, world?: RegionalWorldState): number => {
  const stateMul = world ? factionStatecraftMods(world, factionId).rationCostMul : 1;
  return Math.round(RATION_FOOD_COST * stateMul);
};

/** What a territory gives each round, before tax. */
export const territoryYield = (world: RegionalWorldState, territoryId: TerritoryId): { gold: number; food: number } => {
  const t = world.territories[territoryId];
  const dev = world.economy?.territories[territoryId]?.developed ?? 0;
  // The territory's own name (after the realm's): the realm's name says nothing about the land.
  const name = (t?.name ?? '').split(' · ').at(-1) ?? '';
  let gold = 45 + 10 * (t?.controlPoints.length ?? 1) + 25 * dev;
  let food = 50 + 20 * dev;
  // Land shapes what it gives, but no one kind of land outweighs the rest.
  if (/광산|광산권/.test(name)) gold += 20;
  else if (/도시|성도|항|공화국|연맹/.test(name)) gold += 15;
  else if (/연안|해양|반도/.test(name)) gold += 10;
  if (/곡창|평야|하곡|분지|하류/.test(name)) food += 50;
  if (/산록|고원|협곡/.test(name)) food -= 15;
  // Owner national trait multipliers on territory yield (before maze city trade).
  const trait = t ? factionTraitOf(t.ownerFactionId) : undefined;
  if (trait) {
    const mountainMul = trait.mountainGoldBonus && /광산|산록|고원|협곡/.test(name) ? 1 + trait.mountainGoldBonus : 1;
    gold = Math.round(gold * (trait.goldYieldMul ?? 1) * mountainMul);
    food = Math.round(food * (trait.foodYieldMul ?? 1));
  }
  // Territory specialization focus (unlocked at developed >= 1).
  const focus = world.economy?.territories[territoryId]?.focus;
  if (focus === 'commerce') gold = Math.round(gold * 1.35);
  else if (focus === 'granary') food = Math.round(food * 1.4);
  // The city on the pit's rim: the ertum trade runs through it.
  if (world.mazeCity === territoryId) gold += MAZE_CITY_GOLD;
  // Rim territories reach the maze down their own cracks: a smaller share of the trade.
  else if (world.mazeCity && rimTerritoriesOf(world).includes(territoryId)) gold += MAZE_CRACK_GOLD;
  return { gold, food };
};

export const createEconomy = (world: RegionalWorldState, humans: FactionId[] = []): EconomyState => ({
  humans: [...humans],
  factions: Object.fromEntries(world.factionOrder.map(id => [id, { gold: START_GOLD, food: START_FOOD, tax: 'normal' as TaxLevel }])),
  territories: Object.fromEntries(territoriesOf(world).map(t => [t.id, { unrest: 10, developed: 0, lastOwner: t.ownerFactionId }])),
  truces: [],
  developedThisRound: [],
});

// Always in id order: a loaded save holds the same things in a different key order,
// and the game must carry on the same either way.
const forcesOf = (world: RegionalWorldState) => Object.values(world.forces).sort((a, b) => a.id.localeCompare(b.id));
const territoriesOf = (world: RegionalWorldState) => Object.values(world.territories).sort((a, b) => a.id.localeCompare(b.id));

const rng = (world: RegionalWorldState, salt: string): number => {
  let h = (world.seed ^ (world.round * 2654435761)) >>> 0;
  for (const ch of salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

export const ownedTerritories = (world: RegionalWorldState, factionId: FactionId): TerritoryId[] =>
  territoriesOf(world).filter(t => t.ownerFactionId === factionId).map(t => t.id);

export const armyMen = (world: RegionalWorldState, factionId: FactionId): number =>
  forcesOf(world).filter(f => f.factionId === factionId).reduce((s, f) => s + f.strength, 0);

/** This faction's income and upkeep per round, as things stand. */
export const ledger = (world: RegionalWorldState, factionId: FactionId) => {
  const eco = world.economy;
  const tax = eco?.factions[factionId]?.tax ?? 'normal';
  let gold = 0;
  let food = 0;
  for (const id of ownedTerritories(world, factionId)) {
    const holding = eco?.territories[id];
    const y = territoryYield(world, id);
    // A territory in open revolt pays nothing; restless ones pay less.
    const order = holding ? Math.max(0, 1 - Math.max(0, holding.unrest - 50) / 50) : 1;
    gold += y.gold * order;
    food += y.food * order;
  }
  const season = seasonOf(world.round);
  const state = factionStatecraftMods(world, factionId);
  gold = Math.round(gold * TAX_GOLD[tax] * state.goldMul);
  food = Math.round(food * season.foodMul * state.foodMul);
  const myForces = forcesOf(world).filter(f => f.factionId === factionId);
  const men = myForces.reduce((s, f) => s + f.strength, 0) / 1000;
  const trait = factionTraitOf(factionId);
  const weightedUpkeepMen = myForces.reduce((s, f) => {
    const perk = commanderPerkOf(f.commanderId, world.commanders[f.commanderId]?.doctrine);
    return s + (f.strength / 1000) * (perk.upkeepMul ?? 1);
  }, 0);
  const upkeep = Math.round(weightedUpkeepMen * FOOD_PER_THOUSAND * (trait?.armyUpkeepMul ?? 1) * season.upkeepMul * state.upkeepMul);
  const pay = Math.round(men * PAY_PER_THOUSAND * (trait?.payMul ?? 1));
  return { gold, food, upkeep, pay, net: food - upkeep, netGold: gold - pay };
};

// ---- truces ----

export const truceBetween = (world: RegionalWorldState, a: FactionId, b: FactionId): Truce | undefined =>
  world.economy?.truces.find(t => ((t.a === a && t.b === b) || (t.a === b && t.b === a)) && t.untilRound >= world.round);

export const allianceBetween = (world: RegionalWorldState, a: FactionId, b: FactionId) =>
  world.economy?.alliances?.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));

/** No war between these two now: a truce or an alliance holds. */
export const atPeace = (world: RegionalWorldState, a: FactionId, b: FactionId): boolean =>
  Boolean(truceBetween(world, a, b) || allianceBetween(world, a, b));

export const alliesOf = (world: RegionalWorldState, f: FactionId): FactionId[] =>
  (world.economy?.alliances ?? []).filter(x => x.a === f || x.b === f).map(x => (x.a === f ? x.b : x.a));

export const tributesOf = (world: RegionalWorldState, f: FactionId): Tribute[] =>
  (world.economy?.tributes ?? []).filter(t => (t.payer === f || t.receiver === f) && t.untilRound >= world.round);

/** How strong `who` looks to `viewer`: its own armies if it is the viewer, otherwise what the viewer's reports say. */
const knownStrength = (world: RegionalWorldState, viewer: FactionId, who: FactionId): number => {
  if (viewer === who) return armyMen(world, who);
  const report = world.knowledge[viewer]?.enemyForceReports ?? {};
  return Object.values(report).filter(r => r.forceId.startsWith(`${who}_`)).reduce((s, r) => s + r.estimatedStrength, 0) || armyMen(world, who);
};

export const infamyOf = (world: RegionalWorldState, f: FactionId): number =>
  Math.max(0, world.economy?.infamy?.[f] ?? 0);

/** Active enemy faction that both `a` and `b` currently have a battle front against. */
export const sharedEnemyOf = (world: RegionalWorldState, a: FactionId, b: FactionId): FactionId | undefined => {
  const foesOf = (who: FactionId) => new Set(
    territoriesOf(world)
      .filter(t => t.activeFront && (t.ownerFactionId === who || t.activeFront.attackerFactionId === who))
      .map(t => (t.ownerFactionId === who ? t.activeFront!.attackerFactionId : t.ownerFactionId))
      .filter(x => x !== a && x !== b),
  );
  const fa = foesOf(a);
  for (const enemy of foesOf(b)) if (fa.has(enemy)) return enemy;
  return undefined;
};

/** True when an ally of `factionId` holds a territory adjacent to `territoryId` (flank/supply support). */
export const allyFlankSupport = (world: RegionalWorldState, factionId: FactionId, territoryId: TerritoryId): boolean => {
  const allies = alliesOf(world, factionId);
  if (allies.length === 0) return false;
  const territory = world.territories[territoryId];
  if (!territory) return false;
  return territory.adjacentTerritoryIds.some(adj => allies.includes(world.territories[adj]?.ownerFactionId));
};

/** True when another ready friendly force also borders `targetTerritoryId`, forming a 2-force pincer. */
export const pincerSupport = (world: RegionalWorldState, attackerForceId: string, targetTerritoryId: TerritoryId): boolean => {
  const attacker = world.forces[attackerForceId];
  const target = world.territories[targetTerritoryId];
  if (!attacker || !target) return false;
  return forcesOf(world).some(other =>
    other.id !== attacker.id
    && other.factionId === attacker.factionId
    && other.status === 'ready'
    && other.territoryId !== attacker.territoryId
    && target.adjacentTerritoryIds.includes(other.territoryId),
  );
};

export const fortificationOf = (world: RegionalWorldState, territoryId: TerritoryId): number =>
  Math.max(0, Math.min(MAX_FORTIFIED, world.economy?.territories[territoryId]?.fortified ?? 0));

export const isSabotaged = (world: RegionalWorldState, territoryId: TerritoryId): boolean =>
  (world.economy?.territories[territoryId]?.sabotagedUntilRound ?? 0) >= world.round;

/** Territory defense including fortifications and active espionage sabotage penalties. */
export const effectiveTerritoryDefense = (world: RegionalWorldState, territoryId: TerritoryId): number => {
  const t = world.territories[territoryId];
  const base = t?.defense ?? 0;
  const fort = fortificationOf(world, territoryId) * FORTIFY_DEFENSE_BONUS;
  const focusBonus = world.economy?.territories[territoryId]?.focus === 'fortress' ? 0.1 : 0;
  const spyBonus = t ? factionStatecraftMods(world, t.ownerFactionId).defenseBonus : 0;
  const sab = isSabotaged(world, territoryId) ? SABOTAGE_DEFENSE_PENALTY : 0;
  return Math.max(0, base + fort + focusBonus + spyBonus - sab);
};

/** Empire growth tier based on held territories: expands command budget & army caps. */
export const empireTierFor = (land: number): {
  tier: 1 | 2 | 3;
  maxCommandBudget: number;
  strengthBonus: number;
  nextAt: number | null;
  label: string;
} => {
  if (land >= EMPIRE_TIER3_TERRITORIES) {
    return { tier: 3, maxCommandBudget: 4, strengthBonus: 1000, nextAt: null, label: '패권 대국' };
  }
  if (land >= EMPIRE_TIER2_TERRITORIES) {
    return { tier: 2, maxCommandBudget: 3, strengthBonus: 500, nextAt: EMPIRE_TIER3_TERRITORIES, label: '중견 대국' };
  }
  return { tier: 1, maxCommandBudget: 2, strengthBonus: 0, nextAt: EMPIRE_TIER2_TERRITORIES, label: '영주국' };
};

/** Synchronize command budgets and army caps with each faction's territory count (western campaign with economy). */
export const syncEmpireScale = (world: RegionalWorldState): void => {
  if (!world.economy || world.campaignId !== 'western_campaign_v0_1') return;
  for (const f of world.factionOrder) {
    const faction = world.factions[f];
    if (!faction) continue;
    const land = ownedTerritories(world, f).length;
    const tier = empireTierFor(land);
    const prevMax = faction.maxCommandBudget;
    faction.maxCommandBudget = tier.maxCommandBudget;
    if (tier.maxCommandBudget > prevMax) {
      faction.commandBudget = Math.min(tier.maxCommandBudget, faction.commandBudget + (tier.maxCommandBudget - prevMax));
    } else if (faction.commandBudget > faction.maxCommandBudget) {
      faction.commandBudget = faction.maxCommandBudget;
    }
    for (const force of forcesOf(world)) {
      if (force.factionId !== f || force.maxStrength === undefined) continue;
      const baseMax = force.id.endsWith('_vanguard') ? 5000 : 4500;
      const desired = baseMax + tier.strengthBonus;
      force.maxStrength = Math.max(force.strength, desired);
    }
  }
};

/** Enemy target this faction agreed to attack under an allied joint-war pact. */
export const jointWarTarget = (world: RegionalWorldState, f: FactionId): FactionId | undefined => {
  const pact = (world.economy?.jointWars ?? []).find(
    j => j.ally === f && j.untilRound >= world.round && ownedTerritories(world, j.target).length > 0 && !atPeace(world, f, j.target),
  );
  return pact?.target;
};

/** An alliance takes earned goodwill, a clean reputation, and a genuine strategic reason for additional allies. */
export const wouldAcceptAlliance = (world: RegionalWorldState, proposer: FactionId, target: FactionId): boolean => {
  if (infamyOf(world, proposer) > 0) return false;
  const goodwill = world.economy?.goodwill?.[`${proposer}>${target}`] ?? 0;
  if (goodwill < ALLIANCE_GOODWILL) return false;
  const fightingUs = territoriesOf(world).some(t => t.activeFront
    && ((t.activeFront.attackerFactionId === proposer && t.ownerFactionId === target) || (t.activeFront.attackerFactionId === target && t.ownerFactionId === proposer)));
  if (fightingUs) return false;
  const pressed = territoriesOf(world).some(t => t.activeFront && t.ownerFactionId === target && t.activeFront.attackerFactionId !== proposer);
  const shared = Boolean(sharedEnemyOf(world, proposer, target));
  const small = ownedTerritories(world, target).length <= 3;
  const diploBonus = factionTraitOf(proposer)?.diplomacyBonus;
  // First ally: full goodwill is enough; additional allies demand shared threat, pressure, or clear strength advantage
  // to prevent zero-combat overlord cheese.
  if (alliesOf(world, proposer).length >= 1) {
    const strongProposer = knownStrength(world, target, proposer) >= armyMen(world, target) * (diploBonus ? 1.1 : 1.35);
    return pressed || shared || (goodwill >= MAX_GOODWILL && (small || strongProposer || Boolean(diploBonus)));
  }
  return goodwill >= MAX_GOODWILL || pressed || shared || small || Boolean(diploBonus);
};

/** A realm pays tribute when the demander's armies (as it sees them) far outnumber its own. */
export const wouldPayTribute = (world: RegionalWorldState, demander: FactionId, target: FactionId): boolean =>
  !allianceBetween(world, demander, target) && knownStrength(world, target, demander) >= armyMen(world, target) * TRIBUTE_FORCE_RATIO;

/**
 * Would this faction accept a truce from the proposer? It decides from what it
 * can see: its own strength against the proposer's known strength, reputation,
 * and whether it is already fighting elsewhere.
 */
export const wouldAcceptTruce = (world: RegionalWorldState, proposer: FactionId, target: FactionId): boolean => {
  const mine = armyMen(world, target);
  const report = world.knowledge[target]?.enemyForceReports ?? {};
  const theirsKnown = Object.values(report).filter(r => r.forceId.startsWith(`${proposer}_`)).reduce((s, r) => s + r.estimatedStrength, 0);
  const theirs = theirsKnown || armyMen(world, proposer);
  const busy = territoriesOf(world).some(t =>
    t.activeFront && (t.activeFront.attackerFactionId === target || t.ownerFactionId === target)
    && t.activeFront.attackerFactionId !== proposer && t.ownerFactionId !== proposer);
  const losing = ownedTerritories(world, target).length <= 2;
  const goodwill = world.economy?.goodwill?.[`${proposer}>${target}`] ?? 0;
  const infamyPenalty = infamyOf(world, proposer) > 0 ? 0.35 : 0;
  const diploBonus = factionTraitOf(proposer)?.diplomacyBonus ? 0.35 : 0;
  return goodwill >= MAX_GOODWILL || mine < theirs * (1.15 + 0.3 * goodwill + diploBonus - infamyPenalty) || busy || losing;
};

// ---- the round settlement ----

export interface EconomyEvent { factionId: FactionId; kind: string; territoryId?: TerritoryId; gold?: number; food?: number; unrest?: number; partner?: FactionId; against?: FactionId }

/** Round events: things that happen to a realm whether or not anyone planned them. */
const EVENTS: { kind: string; weight: number; apply: (world: RegionalWorldState, f: FactionId, territoryId: TerritoryId) => Omit<EconomyEvent, 'factionId' | 'kind'> }[] = [
  { kind: 'harvest', weight: 3, apply: () => ({ food: 160 }) },
  { kind: 'caravan', weight: 3, apply: () => ({ gold: 120 }) },
  { kind: 'ertum_find', weight: 1, apply: (w, _f, t) => (/광산|협곡|산록/.test(w.territories[t].name) ? { gold: 320 } : { gold: 90 }) },
  { kind: 'plague', weight: 2, apply: () => ({ food: -120, unrest: 15 }) },
  { kind: 'bandits', weight: 2, apply: () => ({ gold: -60, unrest: 12 }) },
  { kind: 'festival', weight: 1, apply: () => ({ gold: -50, unrest: -20 }) },
];

const pickEvent = (world: RegionalWorldState, f: FactionId) => {
  const total = EVENTS.reduce((s, e) => s + e.weight, 0);
  let roll = rng(world, `event:${f}`) * total;
  for (const e of EVENTS) { roll -= e.weight; if (roll <= 0) return e; }
  return EVENTS[0];
};

/** The AI's statecraft: taxes by need, invest the surplus, keep the peace at home. */
const aiPolicy = (world: RegionalWorldState, f: FactionId): void => {
  const eco = world.economy!;
  const t = eco.factions[f];
  const owned = ownedTerritories(world, f);
  const restless = owned.some(id => eco.territories[id].unrest > 60);
  t.tax = restless ? 'low' : t.gold < 200 ? 'high' : 'normal';
  if (t.gold > 1200) {
    const best = owned
      .filter(id => eco.territories[id].developed < MAX_DEVELOPED && eco.territories[id].unrest < 50)
      .sort((a, b) => territoryYield(world, b).gold - territoryYield(world, a).gold)[0];
    if (best) {
      const cost = DEVELOP_COST[eco.territories[best].developed];
      if (t.gold - cost > 400) { t.gold -= cost; eco.territories[best].developed += 1; }
    }
  }
  // Rich and at war: hire a free company for the weakest force on a front.
  if (t.gold > 1500) {
    const weakest = forcesOf(world).filter(x => x.factionId === f).sort((a, b) => a.strength - b.strength)[0];
    const offer = weakest && mercenaries(world, weakest.id);
    if (offer && t.gold - offer.cost > 600) { t.gold -= offer.cost; weakest.strength += offer.men; (eco.hiredThisRound ??= []).push(f); }
  }
  // Fill out worn-down forces standing at home.
  for (const force of forcesOf(world).filter(x => x.factionId === f).sort((a, b) => a.strength - b.strength)) {
    const offer = reinforcement(world, force.id);
    if (offer && t.gold - offer.cost > 300) { t.gold -= offer.cost; force.strength += offer.men; }
  }
};

/** What hiring mercenaries for this force would give and cost now, or null. */
export const mercenaries = (world: RegionalWorldState, forceId: string): { men: number; cost: number; onFront?: boolean } | null => {
  const force = world.forces[forceId];
  const eco = world.economy;
  if (!force || !eco || force.status !== 'ready') return null;
  if (eco.hiredThisRound?.includes(force.factionId)) return null;
  const missing = (force.maxStrength ?? FORCE_CAP) - force.strength;
  if (missing < 200) return null;
  const onFront = world.territories[force.territoryId]?.ownerFactionId !== force.factionId;
  const men = onFront ? Math.max(200, Math.floor(missing * 0.5)) : missing;
  const mercMul = factionTraitOf(force.factionId)?.mercCostMul ?? 1;
  const stateMul = factionStatecraftMods(world, force.factionId).reinforceCostMul;
  const rate = (onFront ? MERCENARY_GOLD_PER_MAN * MERCENARY_FRONT_MULTIPLIER : MERCENARY_GOLD_PER_MAN) * mercMul * stateMul;
  return { men, cost: Math.ceil(men * rate), ...(onFront ? { onFront: true } : {}) };
};

/** What reinforcing this force would give and cost now, or null if it cannot be done. */
export const reinforcement = (world: RegionalWorldState, forceId: string): { men: number; cost: number } | null => {
  const force = world.forces[forceId];
  const eco = world.economy;
  if (!force || !eco || force.status !== 'ready') return null;
  if (world.territories[force.territoryId]?.ownerFactionId !== force.factionId) return null;
  if (world.territories[force.territoryId].activeFront) return null;
  if (eco.reinforcedThisRound?.includes(forceId)) return null;
  const state = factionStatecraftMods(world, force.factionId);
  const fortressBonus = eco.territories[force.territoryId]?.focus === 'fortress' ? 200 : 0;
  const step = REINFORCE_STEP + state.reinforceMenBonus + fortressBonus;
  const men = Math.min(step, (force.maxStrength ?? FORCE_CAP) - force.strength);
  if (men < 100) return null;
  const reinMul = factionTraitOf(force.factionId)?.reinforceCostMul ?? 1;
  const perkMul = commanderPerkOf(force.commanderId, world.commanders[force.commanderId]?.doctrine).reinforceCostMul ?? 1;
  return { men, cost: Math.ceil(men * REINFORCE_GOLD_PER_MAN * reinMul * perkMul * state.reinforceCostMul) };
};

/**
 * Called once when a new round starts: income, upkeep and hunger, unrest and
 * revolts, events, truce expiry. Returns what happened, for history.
 */
export const settleEconomyRound = (world: RegionalWorldState): EconomyEvent[] => {
  const eco = world.economy;
  if (!eco) return [];
  const humanFactions = eco.humans;
  const out: EconomyEvent[] = [];
  eco.developedThisRound = [];
  eco.fortifiedThisRound = [];
  eco.sabotagedThisRound = [];
  eco.reinforcedThisRound = [];
  eco.hiredThisRound = [];
  eco.feastedThisRound = [];
  eco.relievedThisRound = [];
  eco.rationedForces = [];
  eco.soldFoodThisRound = [];
  eco.scoutedHeroThisRound = [];
  eco.truces = eco.truces.filter(t => t.untilRound >= world.round);
  eco.demandedThisRound = [];
  // Tribute rides once a round; a payer with an empty treasury pays what it has.
  eco.tributes = (eco.tributes ?? []).filter(t => t.untilRound >= world.round);
  for (const t of eco.tributes) {
    const payer = eco.factions[t.payer];
    const receiver = eco.factions[t.receiver];
    if (!payer || !receiver) continue;
    const paid = Math.min(payer.gold, t.amount);
    payer.gold -= paid;
    receiver.gold += paid;
    out.push({ factionId: t.payer, kind: 'tribute_paid', gold: -paid });
    out.push({ factionId: t.receiver, kind: 'tribute_received', gold: paid });
  }
  // An alliance with a realm that no longer stands ends; so does a coalition whose term ran out.
  eco.alliances = (eco.alliances ?? []).filter(x => ownedTerritories(world, x.a).length > 0 && ownedTerritories(world, x.b).length > 0
    && (x.untilRound === undefined || x.untilRound >= world.round));
  // Prune expired joint wars & diplomatic inbox items.
  eco.jointWars = (eco.jointWars ?? []).filter(j =>
    j.untilRound >= world.round && allianceBetween(world, j.requester, j.ally) && ownedTerritories(world, j.target).length > 0);
  // Decay betrayal infamy by 1 each round.
  if (eco.infamy) {
    for (const f of Object.keys(eco.infamy)) {
      const next = (eco.infamy[f] ?? 0) - 1;
      if (next <= 0) delete eco.infamy[f];
      else eco.infamy[f] = next;
    }
  }
  // A demand or offer the player let pass is a refusal.
  eco.demands = (eco.demands ?? []).filter(d => d.round >= world.round);
  eco.offers = (eco.offers ?? []).filter(o => o.round >= world.round);

  // Conquest unsettles: a territory that changed hands starts restless and marked occupied until pacified.
  syncConqueredTerritories(world);
  // Drop stale pending rebellions for territories the faction no longer owns.
  if (eco.pendingRebellions?.length) {
    eco.pendingRebellions = eco.pendingRebellions.filter(
      r => world.territories[r.territoryId]?.ownerFactionId === r.factionId,
    );
  }

  for (const f of world.factionOrder) {
    const treasury = eco.factions[f] ??= { gold: START_GOLD, food: START_FOOD, tax: 'normal' };
    const owned = ownedTerritories(world, f);
    if (owned.length === 0 && armyMen(world, f) === 0) continue;
    if (!humanFactions.includes(f)) aiPolicy(world, f);
    const l = ledger(world, f);
    treasury.gold = Math.max(0, treasury.gold + l.gold - l.pay);
    treasury.food += l.food - l.upkeep;
    // Hunger: an army without food melts away.
    if (treasury.food < 0) {
      for (const force of forcesOf(world).filter(x => x.factionId === f && x.strength > 1)) {
        force.strength = Math.max(1, Math.floor(force.strength * 0.92));
      }
      out.push({ factionId: f, kind: 'hunger', food: treasury.food });
      treasury.food = 0;
    }
    // Unrest drifts with tax & occupation resistance, and cools where troops garrison or admin traits stabilize rule.
    const adminDecay = factionTraitOf(f)?.unrestDecayBonus ?? 0;
    const stateMods = factionStatecraftMods(world, f);
    for (const id of owned) {
      const h = eco.territories[id];
      const garrisonForces = forcesOf(world).filter(x => x.factionId === f && x.territoryId === id && x.status === 'ready');
      const garrison = garrisonForces.length > 0;
      const wardenDecay = garrisonForces.reduce((max, x) => {
        const d = commanderPerkOf(x.commanderId, world.commanders[x.commanderId]?.doctrine).garrisonUnrestDecay ?? 0;
        return Math.max(max, d);
      }, 0);
      // Newly conquered, unpacified territories actively resist rule if left ungarrisoned!
      const occupationDrift = h.occupied ? (garrison ? -2 : OCCUPIED_UNREST_DRIFT) + stateMods.occupiedUnrestDelta : 0;
      h.unrest = Math.max(0, Math.min(100, h.unrest + TAX_UNREST[treasury.tax] + occupationDrift + stateMods.unrestDelta - (garrison ? 4 : 0) - wardenDecay - adminDecay));
      if (checkTerritoryPacified(h)) {
        out.push({ factionId: f, kind: 'pacified', territoryId: id });
      }
      if (h.unrest >= REVOLT_AT) {
        // A revolt: ungarrisoned uprisings burn deeper into treasury & food stores.
        const guard = forcesOf(world).find(x => x.factionId === f && x.territoryId === id && x.strength > 1);
        treasury.gold = Math.max(0, treasury.gold - (guard ? 150 : 220));
        if (!guard) treasury.food = Math.max(0, treasury.food - 80);
        if (guard) guard.strength = Math.max(1, Math.floor(guard.strength * 0.85));
        h.unrest = 50;
        h.developed = Math.max(0, h.developed - 1);
        out.push({ factionId: f, kind: 'revolt', territoryId: id });
        // For human realms, trigger an interactive Rebellion Uprising that must be crushed or appeased!
        if (humanFactions.includes(f)) {
          const list = (eco.pendingRebellions ??= []);
          if (!list.some(r => r.territoryId === id && r.factionId === f)) {
            const place = world.territories[id]?.name.split(' · ').at(-1) ?? id;
            const loyalist = Boolean(h.occupied && h.formerOwner && h.formerOwner !== f);
            list.push({
              id: `reb-r${world.round}-${id}`,
              territoryId: id,
              factionId: f,
              ...(loyalist && h.formerOwner ? { formerOwner: h.formerOwner } : {}),
              rebelName: loyalist ? `${place} 구세력 반란군` : `${place} 봉기 반란군`,
              rebelStrength: Math.round(1450 + h.developed * 220 + (loyalist ? 350 : 0)),
              round: world.round,
            });
          }
        }
      }
    }
    // One event now and then.
    if (owned.length > 0 && rng(world, `chance:${f}`) < 0.3) {
      const e = pickEvent(world, f);
      const territoryId = owned[Math.floor(rng(world, `where:${f}`) * owned.length)];
      const fx = e.apply(world, f, territoryId);
      treasury.gold = Math.max(0, treasury.gold + (fx.gold ?? 0));
      treasury.food = Math.max(0, treasury.food + (fx.food ?? 0));
      if (fx.unrest) eco.territories[territoryId].unrest = Math.max(0, Math.min(100, eco.territories[territoryId].unrest + fx.unrest));
      out.push({ factionId: f, kind: e.kind, territoryId, ...fx });
    }
    treasury.gold = Math.round(treasury.gold);
    treasury.food = Math.round(treasury.food);
  }
  // Prosperity must last: the clock starts when a realm meets the mark and stops when it slips.
  const since = (eco.prosperousSince ??= {});
  for (const f of world.factionOrder) {
    if (!prosperityMet(world, f)) delete since[f];
    else if (since[f] === undefined) { since[f] = world.round; out.push({ factionId: f, kind: 'prosperity_rumor' }); }
  }
  syncEmpireScale(world);
  aiDiplomacy(world, out);
  return out;
};

// ---- AI diplomacy: coalitions against the leader, tribute from the weak ----

export const COALITION_ROUNDS = 12;
export const MAX_AI_ALLIANCES = 2;

const borders = (world: RegionalWorldState, a: FactionId, b: FactionId): boolean =>
  territoriesOf(world).some(t => t.ownerFactionId === a && t.adjacentTerritoryIds.some(n => world.territories[n]?.ownerFactionId === b));

const atWar = (world: RegionalWorldState, a: FactionId, b: FactionId): boolean =>
  territoriesOf(world).some(t => t.activeFront
    && ((t.activeFront.attackerFactionId === a && t.ownerFactionId === b) || (t.activeFront.attackerFactionId === b && t.ownerFactionId === a)));

/**
 * The map is public: every court can count who holds the most land. When one
 * realm pulls ahead, its neighbours band together. A realm that towers over a
 * neighbour (by what it has seen of the neighbour's armies) asks for tribute.
 */
const aiDiplomacy = (world: RegionalWorldState, out: EconomyEvent[]): void => {
  const eco = world.economy!;
  const humans = new Set(eco.humans);
  const alive = world.factionOrder.filter(f => ownedTerritories(world, f).length > 0);
  const land = (f: FactionId) => ownedTerritories(world, f).length;
  const sorted = [...alive].sort((a, b) => land(b) - land(a) || a.localeCompare(b));
  const leader = sorted[0];
  const median = land(sorted[Math.floor(sorted.length / 2)] ?? leader) || 1;

  // Coalitions: neighbours of a realm holding at least twice the median land.
  // Whoever has prospered longest is feared too: the whole west hears of a full treasury.
  const rich = alive.filter(f => eco.prosperousSince?.[f] !== undefined).sort((a, b) => eco.prosperousSince![a] - eco.prosperousSince![b] || a.localeCompare(b))[0];
  const feared = rich ?? (leader && land(leader) >= Math.max(8, median * 2) ? leader : undefined);
  if (feared) {
    const wary = alive.filter(f => f !== feared && !humans.has(f) && borders(world, f, feared));
    for (let i = 0; i < wary.length; i++) for (let j = i + 1; j < wary.length; j++) {
      const [a, b] = [wary[i], wary[j]];
      if (allianceBetween(world, a, b) || atWar(world, a, b)) continue;
      if (alliesOf(world, a).length >= MAX_AI_ALLIANCES || alliesOf(world, b).length >= MAX_AI_ALLIANCES) continue;
      if (rng(world, `coalition:${a}:${b}`) > 0.35) continue;
      (eco.alliances ??= []).push({ a, b, sinceRound: world.round, untilRound: world.round + COALITION_ROUNDS, against: feared });
      out.push({ factionId: a, kind: 'coalition', partner: b, against: feared });
    }
  }

  // Tribute: an AI realm asks a neighbour it far outnumbers.
  for (const f of alive) {
    if (humans.has(f)) continue;
    for (const g of alive) {
      if (g === f || !borders(world, f, g) || atPeace(world, f, g)) continue;
      if (tributesOf(world, g).some(t => t.payer === g)) continue;
      if (armyMen(world, f) < knownStrength(world, f, g) * TRIBUTE_FORCE_RATIO) continue;
      if (rng(world, `demand:${f}:${g}`) > 0.25) continue;
      if (humans.has(g)) {
        if (!(eco.demands ??= []).some(d => d.from === f && d.to === g)) eco.demands.push({ from: f, to: g, round: world.round });
        out.push({ factionId: g, kind: 'tribute_demanded', partner: f });
      } else if (f !== feared && wouldPayTribute(world, f, g)) {
        // No realm feeds the one everyone fears.
        (eco.tributes ??= []).push({ payer: g, receiver: f, amount: TRIBUTE_AMOUNT, untilRound: world.round + TRIBUTE_ROUNDS });
        eco.truces.push({ a: f, b: g, untilRound: world.round + TRIBUTE_ROUNDS });
        out.push({ factionId: g, kind: 'became_tributary', partner: f });
      }
      break;
    }
  }

  // Proactive two-way diplomacy toward human players: shared-enemy goodwill, peace indemnities, alliance & joint-war envoys.
  for (const human of eco.humans) {
    if (!alive.includes(human)) continue;
    const offers = (eco.offers ??= []);
    const existingFrom = new Set(offers.filter(o => o.to === human && o.round === world.round).map(o => o.from));
    let sentThisRound = offers.filter(o => o.to === human && o.round === world.round).length;

    for (const f of alive) {
      if (f === human) continue;
      // Fighting the same enemy naturally builds camaraderie.
      const commonFoe = sharedEnemyOf(world, human, f);
      if (commonFoe && !atWar(world, human, f) && !allianceBetween(world, human, f) && infamyOf(world, human) === 0) {
        const key = `${human}>${f}`;
        const cur = eco.goodwill?.[key] ?? 0;
        if (cur < MAX_GOODWILL && rng(world, `bond:${human}:${f}`) < 0.35) {
          (eco.goodwill ??= {})[key] = cur + 1;
          out.push({ factionId: human, kind: 'shared_war_bond', partner: f, against: commonFoe });
        }
      }

      if (sentThisRound >= 2 || existingFrom.has(f)) continue;
      const aiTreasury = eco.factions[f];

      // 1. Peace offer with indemnity when the AI is losing a war against the human.
      if (atWar(world, f, human) && !atPeace(world, f, human)) {
        const outnumbered = armyMen(world, f) * 1.15 < armyMen(world, human) || land(f) <= 3;
        if (outnumbered && aiTreasury && aiTreasury.gold >= 140 && rng(world, `peace:${f}:${human}`) < 0.35) {
          const indemnity = Math.min(260, Math.max(120, Math.round(aiTreasury.gold * 0.35 / 10) * 10));
          offers.push({ id: `offer-r${world.round}-${f}-peace`, kind: 'peace_offer', from: f, to: human, round: world.round, gold: indemnity });
          out.push({ factionId: human, kind: 'peace_offer', partner: f, gold: indemnity });
          existingFrom.add(f);
          sentThisRound += 1;
          continue;
        }
      }

      // 2. Ally calls for joint offensive with war subsidy when under pressure.
      if (allianceBetween(world, f, human)) {
        const aiFoe = alive.find(e => e !== f && e !== human && !atPeace(world, human, e) && atWar(world, f, e));
        if (aiFoe && aiTreasury && aiTreasury.gold >= 240 && rng(world, `jwar:${f}:${aiFoe}`) < 0.32) {
          offers.push({ id: `offer-r${world.round}-${f}-jwar`, kind: 'joint_war_offer', from: f, to: human, round: world.round, gold: 150, target: aiFoe });
          out.push({ factionId: human, kind: 'joint_war_offer', partner: f, against: aiFoe, gold: 150 });
          existingFrom.add(f);
          sentThisRound += 1;
          continue;
        }
      }

      // 3. Proactive alliance proposal when sharing a threat or bordering with warm goodwill.
      if (!atPeace(world, f, human) && !atWar(world, f, human) && infamyOf(world, human) === 0) {
        const good = eco.goodwill?.[`${human}>${f}`] ?? 0;
        const pressed = territoriesOf(world).some(t => t.activeFront && t.ownerFactionId === f);
        const wantsAlly = Boolean(commonFoe) || (borders(world, f, human) && (good >= 1 || pressed) && alliesOf(world, f).length < MAX_AI_ALLIANCES);
        if (wantsAlly && world.round >= 3 && rng(world, `ally:${f}:${human}`) < 0.14) {
          offers.push({ id: `offer-r${world.round}-${f}-ally`, kind: 'alliance_offer', from: f, to: human, round: world.round, ...(commonFoe ? { target: commonFoe } : {}) });
          out.push({ factionId: human, kind: 'alliance_offer', partner: f, ...(commonFoe ? { against: commonFoe } : {}) });
          existingFrom.add(f);
          sentThisRound += 1;
        }
      }
    }
  }
};

export const recruitCost = (menAdded: number): number => Math.ceil(menAdded * RECRUIT_GOLD_PER_MAN);

/** The realm this faction's coalition stands against now, if it is in one. */
export const coalitionTarget = (world: RegionalWorldState, f: FactionId): FactionId | undefined =>
  (world.economy?.alliances ?? []).find(x => (x.a === f || x.b === f) && x.against && ownedTerritories(world, x.against).length > 0)?.against;

/** In the opening rounds the AI realms leave the player alone, unless the player strikes them first. */
export const OPENING_GRACE_ROUNDS = 4;
export const openingGrace = (world: RegionalWorldState, ai: FactionId, other: FactionId): boolean => {
  const eco = world.economy;
  return Boolean(eco && world.round <= OPENING_GRACE_ROUNDS && eco.humans.includes(other) && !eco.humans.includes(ai)
    && !eco.graceBroken?.includes(ai));
};

/** Realms this faction will not attack now (truce, alliance, or the opening grace toward the player). */
export const peacePartners = (world: RegionalWorldState, f: FactionId): FactionId[] =>
  world.factionOrder.filter(g => g !== f && (atPeace(world, f, g) || openingGrace(world, f, g)));

export const developmentOf = (world: RegionalWorldState, f: FactionId): number =>
  ownedTerritories(world, f).reduce((s, id) => s + (world.economy?.territories[id]?.developed ?? 0), 0);

/** Does this realm meet the prosperity mark right now? */
export const prosperityMet = (world: RegionalWorldState, f: FactionId): boolean =>
  ownedTerritories(world, f).length >= PROSPERITY_TERRITORIES && developmentOf(world, f) >= PROSPERITY_DEVELOPMENT
  && (world.economy?.factions[f]?.gold ?? 0) >= PROSPERITY_GOLD;

/** Rounds this realm has held the mark (0 when it does not meet it now). */
export const prosperityRounds = (world: RegionalWorldState, f: FactionId): number => {
  const since = world.economy?.prosperousSince?.[f];
  return since === undefined || !prosperityMet(world, f) ? 0 : world.round - since + 1;
};

/** Effective gold cost to recruit a captured enemy officer (discounted if any ready commander is a diplomat_envoy). */
export const captiveRecruitCostFor = (world: RegionalWorldState, factionId: FactionId, captive: CaptiveOfficer): number => {
  const hasEnvoy = forcesOf(world).some(f =>
    f.factionId === factionId
    && f.status === 'ready'
    && Boolean(commanderPerkOf(f.commanderId, world.commanders[f.commanderId]?.doctrine).recruitCostMul),
  );
  return hasEnvoy ? Math.round(captive.recruitGold * 0.75) : captive.recruitGold;
};

/**
 * Deterministically checks whether a victorious battle captures one of the defeated
 * faction's named officers. Avoids duplicates already held or recruited anywhere.
 */
export const maybeCaptureEnemyOfficer = (
  world: RegionalWorldState,
  captorFactionId: FactionId,
  captorCommanderId: string,
  loserFactionId: FactionId,
  territoryId: TerritoryId,
  salt: string,
  decisive: boolean,
): CaptiveOfficer | null => {
  const eco = world.economy;
  if (!eco || captorFactionId === loserFactionId) return null;
  const takenIds = new Set<string>([
    ...(eco.captives ?? []).map(c => c.officer.id),
    ...Object.values(eco.recruitedOfficers ?? {}).flat().map(c => c.id),
  ]);
  const pool = factionOfficers(loserFactionId).filter(o => !takenIds.has(o.id));
  if (pool.length === 0) return null;
  const perkBonus = commanderPerkOf(captorCommanderId, world.commanders[captorCommanderId]?.doctrine).captureChanceBonus ?? 0;
  const chance = Math.min(0.92, 0.55 + (decisive ? 0.2 : 0) + perkBonus);
  if (rng(world, `capture:${salt}:${captorFactionId}:${loserFactionId}:${territoryId}`) >= chance) return null;
  const officer = pool[Math.floor(rng(world, `capturePick:${salt}:${loserFactionId}:${territoryId}`) * pool.length)];
  const captive: CaptiveOfficer = {
    id: `cap-r${world.round}-${officer.id}`,
    officer,
    originFactionId: loserFactionId,
    capturedRound: world.round,
    ransomGold: CAPTIVE_RANSOM_GOLD,
    recruitGold: CAPTIVE_RECRUIT_GOLD,
    sourceTerritoryId: territoryId,
  };
  (eco.captives ??= []).push(captive);
  return captive;
};

/** Marks any newly captured territories as occupied & volatile immediately upon conquest. */
export const syncConqueredTerritories = (world: RegionalWorldState): void => {
  const eco = world.economy;
  if (!eco) return;
  for (const t of territoriesOf(world)) {
    const h = eco.territories[t.id] ??= { unrest: 10, developed: 0, lastOwner: t.ownerFactionId };
    if (h.lastOwner !== t.ownerFactionId) {
      h.formerOwner = h.lastOwner;
      h.occupied = true;
      h.unrest = Math.max(h.unrest, CAPTURE_UNREST);
      h.developed = Math.max(0, h.developed - 1);
      if (h.fortified) h.fortified = Math.max(0, h.fortified - 1);
      delete h.sabotagedUntilRound;
      h.lastOwner = t.ownerFactionId;
    }
  }
};

/** Pacifies an occupied conquered territory once its unrest falls to or below PACIFY_UNREST_AT. */
export const checkTerritoryPacified = (holding: TerritoryHolding | undefined): boolean => {
  if (!holding || !holding.occupied) return false;
  if (holding.unrest <= PACIFY_UNREST_AT) {
    holding.occupied = false;
    delete holding.formerOwner;
    return true;
  }
  return false;
};

export const pendingRebellionsFor = (world: RegionalWorldState, factionId: FactionId): PendingRebellion[] =>
  (world.economy?.pendingRebellions ?? []).filter(
    r => r.factionId === factionId && world.territories[r.territoryId]?.ownerFactionId === factionId,
  );

/** Resolves an active rebellion by appeasement (gold + food) without fighting. */
export const appeaseRebellion = (
  world: RegionalWorldState,
  factionId: FactionId,
  rebellionId: string,
): { territoryId: TerritoryId; pacified: boolean } => {
  const eco = world.economy;
  const list = eco?.pendingRebellions ?? [];
  const idx = list.findIndex(r => r.id === rebellionId && r.factionId === factionId);
  if (!eco || idx < 0) throw new Error('no such rebellion');
  const reb = list[idx];
  const treasury = eco.factions[factionId];
  if (treasury.gold < REBELLION_APPEASE_GOLD) throw new Error('not enough gold');
  if (treasury.food < REBELLION_APPEASE_FOOD) throw new Error('not enough food');
  treasury.gold -= REBELLION_APPEASE_GOLD;
  treasury.food -= REBELLION_APPEASE_FOOD;
  list.splice(idx, 1);
  const h = eco.territories[reb.territoryId];
  let pacified = false;
  if (h) {
    h.unrest = Math.min(h.unrest, 30);
    pacified = checkTerritoryPacified(h);
  }
  return { territoryId: reb.territoryId, pacified };
};

/**
 * Settles a playable Rebellion Suppression battle (or abandonment if won === false).
 * Victory pacifies the territory & awards spoils; defeat/abandonment ravages the province
 * and may cause an unpacified conquered territory to defect back to its former owner!
 */
export const resolveRebellionOutcome = (
  world: RegionalWorldState,
  factionId: FactionId,
  rebellionId: string,
  won: boolean,
  playerLossRate: number,
  respondingForceId?: string,
): { territoryId: TerritoryId; won: boolean; defectedTo?: FactionId; casualties: number; pacified: boolean; goldReward: number } => {
  const eco = world.economy;
  const list = eco?.pendingRebellions ?? [];
  const idx = list.findIndex(r => r.id === rebellionId && r.factionId === factionId);
  if (!eco || idx < 0) throw new Error('no such rebellion');
  const reb = list[idx];
  list.splice(idx, 1);

  const treasury = eco.factions[factionId];
  const t = world.territories[reb.territoryId];
  const h = eco.territories[reb.territoryId];
  let casualties = 0;

  if (respondingForceId) {
    const force = world.forces[respondingForceId];
    if (force && force.factionId === factionId && force.strength > 1) {
      const rate = won ? Math.min(0.22, Math.max(0.03, playerLossRate * 0.45)) : Math.min(0.35, Math.max(0.12, playerLossRate * 0.7));
      const next = Math.max(400, Math.round(force.strength * (1 - rate)));
      casualties = Math.max(0, force.strength - next);
      force.strength = Math.min(force.strength, next);
    }
  }

  if (won) {
    const goldReward = 80;
    treasury.gold += goldReward;
    if (h) {
      h.unrest = 18;
      h.occupied = false;
      delete h.formerOwner;
    }
    return { territoryId: reb.territoryId, won: true, casualties, pacified: true, goldReward };
  }

  // Defeat or abandonment: rebels ravage stores & fortifications, and conquered land may defect!
  treasury.gold = Math.max(0, treasury.gold - 140);
  treasury.food = Math.max(0, treasury.food - 100);
  if (h) {
    h.developed = Math.max(0, h.developed - 1);
    h.fortified = 0;
  }

  let defectedTo: FactionId | undefined;
  const owned = ownedTerritories(world, factionId);
  if (t && owned.length > 1 && !t.activeFront) {
    const candidateOwner: FactionId | undefined =
      (reb.formerOwner && world.factions[reb.formerOwner] && reb.formerOwner !== factionId)
        ? reb.formerOwner
        : t.adjacentTerritoryIds
            .map(n => world.territories[n]?.ownerFactionId)
            .find(o => o && o !== factionId);
    if (candidateOwner) {
      // Ensure any friendly forces stationed here can safely evacuate to another owned territory
      // without violating the single-ready-force-per-territory invariant.
      const stationed = forcesOf(world).filter(f => f.territoryId === t.id && f.factionId === factionId);
      const safeHomes = owned.filter(oid =>
        oid !== t.id && !forcesOf(world).some(f => f.factionId === factionId && f.status === 'ready' && f.territoryId === oid),
      );
      if (stationed.length <= safeHomes.length) {
        stationed.forEach((f, i) => { f.territoryId = safeHomes[i]; });
        t.ownerFactionId = candidateOwner;
        if (h) {
          h.lastOwner = candidateOwner;
          h.occupied = false;
          h.unrest = 25;
          delete h.formerOwner;
        }
        defectedTo = candidateOwner;
      }
    }
  }
  if (!defectedTo && h) {
    h.unrest = 70;
  }
  return { territoryId: reb.territoryId, won: false, ...(defectedTo ? { defectedTo } : {}), casualties, pacified: false, goldReward: 0 };
};

