// Statecraft for the western campaign: gold, food, taxes, unrest, development,
// truces and round events. On only when world.economy exists (the game
// turns it on); without it every rule runs exactly as before.
//
// Design (master design §1.3, §7): no building-by-building upgrade chores.
// The player sets a few policies (tax, where to invest, whom to make peace
// with) and lives with what they cause.
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import { MAZE_CITY_GOLD, MAZE_CRACK_GOLD, rimTerritoriesOf } from './maze-city.ts';

export type TaxLevel = 'low' | 'normal' | 'high';
export const TAX_NAME: Record<TaxLevel, string> = { low: '낮음', normal: '보통', high: '높음' };

export interface FactionTreasury { gold: number; food: number; tax: TaxLevel }
export interface TerritoryHolding { unrest: number; developed: number; lastOwner: FactionId }
export interface Truce { a: FactionId; b: FactionId; untilRound: number }
export interface Tribute { payer: FactionId; receiver: FactionId; amount: number; untilRound: number }

export interface EconomyState {
  /** Factions run by people: the AI does not set their policies. */
  humans: FactionId[];
  factions: Record<FactionId, FactionTreasury>;
  territories: Record<TerritoryId, TerritoryHolding>;
  truces: Truce[];
  /** Territory ids developed this round (one step per territory per round). */
  developedThisRound: TerritoryId[];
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
  /** AI realms the player attacked during the opening grace: they no longer hold back. */
  graceBroken?: FactionId[];
  /** Round since which each realm has met the prosperity mark without a break. */
  prosperousSince?: Record<FactionId, number>;
  /** Gold paid every round from one realm to another until a round. */
  tributes?: Tribute[];
  /** Factions the player already pressed for tribute this round. */
  demandedThisRound?: FactionId[];
}

// ---- numbers (first guesses, tuned by playthrough) ----

export const TAX_GOLD: Record<TaxLevel, number> = { low: 0.7, normal: 1, high: 1.4 };
export const TAX_UNREST: Record<TaxLevel, number> = { low: -5, normal: -1, high: 7 };
export const FOOD_PER_THOUSAND = 12;
export const RECRUIT_GOLD_PER_MAN = 0.3;
/** Soldiers' pay, gold per thousand men per round. */
export const PAY_PER_THOUSAND = 16;
export const REINFORCE_STEP = 1000;
export const REINFORCE_GOLD_PER_MAN = 0.45;
export const FORCE_CAP = 6000;
/** Mercenaries fill a force to full at once, even on a front, at a steep price. */
export const MERCENARY_GOLD_PER_MAN = 0.9;
export const GIFT_COST = 150;
export const MAX_GOODWILL = 3;
export const FEAST_COST = 120;
export const FEAST_UNREST = 25;
export const RELIEF_FOOD_COST = 120;
export const RELIEF_UNREST = 20;
export const RATION_FOOD_COST = 150;
export const RATION_BATTLE_BONUS = 0.1;
export const SELL_FOOD_AMOUNT = 200;
export const SELL_FOOD_GOLD = 90;
export const ALLIANCE_GOODWILL = 2;
export const PROSPERITY_DEVELOPMENT = 27;
export const PROSPERITY_GOLD = 12000;
export const PROSPERITY_TERRITORIES = 12;
/** Prosperity wins only once it has lasted this many rounds: long enough for the neighbours to hear and act. */
export const PROSPERITY_ROUNDS = 8;
export const TRIBUTE_AMOUNT = 80;
export const TRIBUTE_ROUNDS = 5;
/** Demand tribute only from a realm your known armies outnumber this much. */
export const TRIBUTE_FORCE_RATIO = 1.8;
export const DEVELOP_COST = [250, 500, 800] as const;
export const MAX_DEVELOPED = 3;
export const CAPTURE_UNREST = 45;
export const REVOLT_AT = 85;
export const TRUCE_COST = 200;
export const TRUCE_ROUNDS = 6;
export const START_GOLD = 600;
export const START_FOOD = 400;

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
  gold = Math.round(gold * TAX_GOLD[tax]);
  food = Math.round(food);
  const men = armyMen(world, factionId) / 1000;
  const upkeep = Math.round(men * FOOD_PER_THOUSAND);
  const pay = Math.round(men * PAY_PER_THOUSAND);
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

/** An alliance takes earned goodwill and a reason: the target is pressed elsewhere or losing ground. */
export const wouldAcceptAlliance = (world: RegionalWorldState, proposer: FactionId, target: FactionId): boolean => {
  const goodwill = world.economy?.goodwill?.[`${proposer}>${target}`] ?? 0;
  if (goodwill < ALLIANCE_GOODWILL) return false;
  const fightingUs = territoriesOf(world).some(t => t.activeFront
    && ((t.activeFront.attackerFactionId === proposer && t.ownerFactionId === target) || (t.activeFront.attackerFactionId === target && t.ownerFactionId === proposer)));
  if (fightingUs) return false;
  const pressed = territoriesOf(world).some(t => t.activeFront && t.ownerFactionId === target && t.activeFront.attackerFactionId !== proposer);
  return goodwill >= MAX_GOODWILL || pressed || ownedTerritories(world, target).length <= 3;
};

/** A realm pays tribute when the demander's armies (as it sees them) far outnumber its own. */
export const wouldPayTribute = (world: RegionalWorldState, demander: FactionId, target: FactionId): boolean =>
  !allianceBetween(world, demander, target) && knownStrength(world, target, demander) >= armyMen(world, target) * TRIBUTE_FORCE_RATIO;

/**
 * Would this faction accept a truce from the proposer? It decides from what it
 * can see: its own strength against the proposer's known strength, and whether
 * it is already fighting elsewhere.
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
  return goodwill >= MAX_GOODWILL || mine < theirs * (1.15 + 0.3 * goodwill) || busy || losing;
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
export const mercenaries = (world: RegionalWorldState, forceId: string): { men: number; cost: number } | null => {
  const force = world.forces[forceId];
  const eco = world.economy;
  if (!force || !eco || force.status !== 'ready') return null;
  if (eco.hiredThisRound?.includes(force.factionId)) return null;
  const men = (force.maxStrength ?? FORCE_CAP) - force.strength;
  if (men < 200) return null;
  return { men, cost: Math.ceil(men * MERCENARY_GOLD_PER_MAN) };
};

/** What reinforcing this force would give and cost now, or null if it cannot be done. */
export const reinforcement = (world: RegionalWorldState, forceId: string): { men: number; cost: number } | null => {
  const force = world.forces[forceId];
  const eco = world.economy;
  if (!force || !eco || force.status !== 'ready') return null;
  if (world.territories[force.territoryId]?.ownerFactionId !== force.factionId) return null;
  if (world.territories[force.territoryId].activeFront) return null;
  if (eco.reinforcedThisRound?.includes(forceId)) return null;
  const men = Math.min(REINFORCE_STEP, (force.maxStrength ?? FORCE_CAP) - force.strength);
  if (men < 100) return null;
  return { men, cost: Math.ceil(men * REINFORCE_GOLD_PER_MAN) };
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
  eco.reinforcedThisRound = [];
  eco.hiredThisRound = [];
  eco.feastedThisRound = [];
  eco.relievedThisRound = [];
  eco.rationedForces = [];
  eco.soldFoodThisRound = [];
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
  // A demand the player let pass is a refusal.
  eco.demands = (eco.demands ?? []).filter(d => d.round >= world.round);

  // Conquest unsettles: a territory that changed hands starts restless.
  for (const t of territoriesOf(world)) {
    const h = eco.territories[t.id] ??= { unrest: 10, developed: 0, lastOwner: t.ownerFactionId };
    if (h.lastOwner !== t.ownerFactionId) {
      h.unrest = Math.max(h.unrest, CAPTURE_UNREST);
      h.developed = Math.max(0, h.developed - 1);
      h.lastOwner = t.ownerFactionId;
    }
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
    // Unrest drifts with the tax and cools where troops stand guard.
    for (const id of owned) {
      const h = eco.territories[id];
      const garrison = forcesOf(world).some(x => x.factionId === f && x.territoryId === id && x.status === 'ready');
      h.unrest = Math.max(0, Math.min(100, h.unrest + TAX_UNREST[treasury.tax] - (garrison ? 4 : 0)));
      if (h.unrest >= REVOLT_AT) {
        // A revolt: the year's taxes burn, the garrison bleeds, the anger spends itself.
        treasury.gold = Math.max(0, treasury.gold - 150);
        const guard = forcesOf(world).find(x => x.factionId === f && x.territoryId === id && x.strength > 1);
        if (guard) guard.strength = Math.max(1, Math.floor(guard.strength * 0.85));
        h.unrest = 50;
        h.developed = Math.max(0, h.developed - 1);
        out.push({ factionId: f, kind: 'revolt', territoryId: id });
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
