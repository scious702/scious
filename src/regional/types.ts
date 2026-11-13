export type FactionId = string;
export type CampaignId = 'regional_prototype' | 'western_campaign_v0_1';

export const REGIONAL_TERRITORY_IDS = [
  'kingdom_home',
  'kingdom_frontier',
  'kingdom_league_frontier',
  'empire_home',
  'empire_frontier',
  'empire_kingdom_frontier',
  'league_home',
  'league_frontier',
  'league_empire_frontier',
] as const;

export type TerritoryId = string;

export type ForceStatus = 'ready' | 'routed';
export type CommanderDoctrine = 'aggressive' | 'balanced' | 'cautious';
export type ControlPointKind = 'fort' | 'castle';

export interface FactionState {
  id: FactionId;
  commandBudget: number;
  maxCommandBudget: number;
}

export interface ControlPoint {
  id: string;
  name: string;
  kind: ControlPointKind;
}

export interface ActiveFront {
  attackerFactionId: FactionId;
  attackerForceId: string;
  depth: number;
  entryTerritoryId: TerritoryId;
}

export interface TerritoryState {
  id: TerritoryId;
  name: string;
  ownerFactionId: FactionId;
  adjacentTerritoryIds: TerritoryId[];
  defense: number;
  controlPoints: ControlPoint[];
  activeFront: ActiveFront | null;
}

export interface ForceState {
  id: string;
  factionId: FactionId;
  commanderId: string;
  territoryId: TerritoryId;
  strength: number;
  maxStrength?: number;
  status: ForceStatus;
  routedAtRound: number | null;
  actedThisRound: boolean;
}

export interface CommanderState {
  id: string;
  factionId: FactionId;
  doctrine: CommanderDoctrine;
}

export interface EnemyForceReport {
  forceId: string;
  believedTerritoryId: TerritoryId;
  estimatedStrength: number;
  believedStatus: ForceStatus;
  observedAtRound: number;
}

export interface FactionKnowledge {
  enemyForceReports: Record<string, EnemyForceReport>;
  // Absence of observedEmpty preserves uncertainty in older timestamp-only saves.
  territoryObservations: Partial<Record<TerritoryId, { observedAtRound: number; observedEmpty?: boolean }>>;
}

export interface RegionalHistoryEntry {
  id: string;
  round: number;
  kind: string;
  causedBy?: string;
  data?: Record<string, unknown>;
}

export interface RegionalWorldState {
  version: 1;
  campaignId?: CampaignId;
  seed: number;
  round: number;
  activeFactionIndex: number;
  factionOrder: FactionId[];
  factions: Record<FactionId, FactionState>;
  territories: Record<string, TerritoryState>;
  forces: Record<string, ForceState>;
  commanders: Record<string, CommanderState>;
  /** Field-battle officers by "faction:commander": wounds and merit. Absent in older saves. */
  officers?: Record<string, { woundedUntilRound?: number; merit: number }>;
  /** Statecraft (gold, food, taxes, unrest, truces). Absent: the campaign runs without an economy. */
  economy?: import('./economy.ts').EconomyState;
  /** Hidden lives of the player's officers ("faction:commander"). Never shown; only their public traces are. */
  lives?: Record<string, import('./officer-lives.ts').OfficerLife>;
  /** 'v2': the gap-free map; who borders whom follows it (new campaigns). */
  layout?: 'v2';
  /** The territory that is the city on the rim of the Great Maze (new campaigns). */
  mazeCity?: TerritoryId;
  /** Where each ruler holds court; officers' reports ride there. */
  courts?: Record<FactionId, TerritoryId>;
  /** Officers' reports on the road, and those that arrived. */
  couriers?: import('./officer-lives.ts').Courier[];
  /** Forces the player put under a front commander: they act on their commander's judgment at the end of the player's phase. */
  appointments?: Record<string, { autonomy: 'limited' | 'full'; sinceRound: number }>;
  /** Field battles each force has come through. Seasoned forces fight as veterans. Absent in older saves. */
  forceExperience?: Record<string, number>;
  /** Battles fought together in the center, by "faction:commanderA|commanderB". Absent in older saves. */
  bonds?: Record<string, number>;
  knowledge: Record<FactionId, FactionKnowledge>;
  history: RegionalHistoryEntry[];
}
