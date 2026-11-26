import type { ProposedCommand } from './ai.ts';
import { createCourts, createOfficerLives, delegateFieldBattle, delegatedReport, officerLife, recordGrandObservation, sendCourier, type Courier } from './officer-lives.ts';
import { applyLayoutV2, establishMazeCity } from './maze-city.ts';
import { createEconomy } from './economy.ts';
import { defaultFieldPlan } from './field-battle.ts';
import type { MissionReport } from '../delegation/campaign.ts';
import {
  ALLY_AID_COOLDOWN, ALLY_AID_FOOD, ALLY_AID_GOLD, ALLY_SEND_AMOUNT, appeaseRebellion, BETRAYAL_INFAMY, CAPTIVE_RANSOM_MIN, CAPTIVE_RELEASE_INFAMY, captiveRecruitCostFor, checkTerritoryPacified, developCostFor, FEAST_COST, FEAST_UNREST, fortifyCostFor, giftCostFor, JOINT_WAR_COST, JOINT_WAR_ROUNDS, MAX_DEVELOPED, MAX_FORTIFIED, MAX_GOODWILL, MAX_INFAMY, maybeCaptureEnemyOfficer, mercenaries, ownedTerritories, pendingRebellionsFor, reinforcement, rationCostFor, RELIEF_FOOD_COST, RELIEF_UNREST, resolveRebellionOutcome, sabotageCostFor, SABOTAGE_ROUNDS, SABOTAGE_UNREST, SELL_FOOD_AMOUNT, SELL_FOOD_GOLD, syncConqueredTerritories, syncEmpireScale, TRUCE_COST, TRUCE_ROUNDS, TRIBUTE_AMOUNT, TRIBUTE_ROUNDS, OPENING_GRACE_ROUNDS, allianceBetween, alliesOf, atPeace, openingGrace, truceBetween, wouldAcceptAlliance, wouldAcceptTruce, wouldPayTribute, type CaptiveOfficer, type DiplomaticOffer, type PendingRebellion, type TaxLevel,
} from './economy.ts';
import {
  COURT_OFFICE_IDS, EDICT_DURATION_ROUNDS, EDICT_IDS, TERRITORY_FOCUS_IDS, courtCandidatesFor, factionStatecraftMods, type CourtOfficeId, type NationalEdictId, type TerritoryFocusId,
} from './statecraft.ts';
import {
  HERO_SCOUT_COST, toCommander, visitingWanderingHeroes, wanderingHeroById, type WanderingHero,
} from './wandering-heroes.ts';
import type {
  FactionId,
  ForceState,
  ForceStatus,
  RegionalWorldState,
  TerritoryId,
} from './types.ts';
import { attackForce } from './battle.ts';
import type { BattlePowerModifiers } from './battle.ts';
import {
  defenseBattleSetup,
  fieldBattleSetup,
  fieldModifiers,
  aiFieldOutcome,
  fieldOutcome,
  grandFieldOutcome,
  recordBonds,
  recordExperience,
  recordGrandOfficers,
  recordOfficers,
  runFieldBattle,
  type FieldBattleOrders,
  type FieldBattleSetup,
} from './field-battle.ts';
import {
  PROTOTYPE_COMMANDER_DOCTRINES,
  PROTOTYPE_COMMANDER_TACTICS,
  PROTOTYPE_STRATEGISTS,
  chooseDoctrineStrategy,
  chooseDoctrineTactic,
  createTacticalBattleState,
  finalizeTacticalBattle,
  isClashTactic,
  isGrandStrategy,
  maybeResolveEncounter,
  resolveTacticalClash,
  tacticalBattleSeed,
  commanderTacticalProfile,
  factionStrategistProfile,
} from './battle-tactics.ts';
import type {
  ClashTactic,
  GrandStrategy,
  TacticalBattlePresentationState,
  TacticalStrategyCue,
} from './battle-tactics.ts';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  createHumanPlayCandidateWorld,
} from './human-candidate.ts';
import {
  PROTOTYPE_HOME_TERRITORIES,
  scenarioAiContext,
  scenarioWinner,
  type HumanScenarioId,
} from './human-scenarios.ts';
import {
  estimateObservedStrength,
  observeTerritoryForFaction,
  reportAgeRounds,
  reportFreshness,
  scoutTerritory,
} from './knowledge.ts';
import { resolveRoundStartStrategicEvent } from './events.ts';
import { executeProposedCommand, proposeWesternRecruitment } from './ai.ts';
import { proposeSeededCommandForForce } from './seeded-ai.ts';
import {
  advanceFactionPhase,
  appendRegionalHistory,
  currentFactionId,
  ownerReadyForceAt,
  redeployForce,
  RegionalCommandError,
  withdrawFrontAttacker,
  canRestForce,
  restForce,
} from './transitions.ts';
import { validateRegionalWorldState } from './validation.ts';
import { westernPlayerDefeatReason, isWesternFactionEliminated, isCampaignRoundStartPhase } from './campaign-rules.ts';
import { buildWesternRecruitmentView, listWesternRecruitmentCandidates, type WesternRecruitmentMode } from './western-recruitment.ts';
import { recruitWesternForce } from './transitions.ts';
import { createWesternCampaignWorld } from './western-campaign.ts';

export interface HumanPlaySession {
  world: RegionalWorldState;
  playerFactionId: FactionId;
  rotateFactionOrderEachRound: boolean;
  scenarioId?: HumanScenarioId;
  pendingBattleContact?: HumanBattleContact;
  /** The player fights enemy attacks on their forces as field battles (the AI phase pauses for them). */
  fieldDefense?: boolean;
  /** An enemy attack waiting for the player's defense battle. */
  pendingDefense?: HumanDefenseContact;
  /** Battles between AI factions are fought unseen on the field battle rules too (instead of the formula). */
  fieldBattlesForAll?: boolean;
  /** The last report from an officer who was handed a battle (for the screen; not part of the world). */
  lastGeneralReport?: { commanderId: string; report: MissionReport; courier: Courier };
  /** What the front commanders did at the end of the last player phase (for the screen). */
  lastFrontActions?: FrontAction[];
}

export interface HumanDefenseContact {
  round: number;
  attackerFactionId: FactionId;
  attackerForceId: string;
  defenderForceId: string;
  targetTerritoryId: TerritoryId;
  proposal: ProposedCommand;
  /** Where the paused AI phase picks up after the battle. */
  resume: { forceIds: string[]; nextIndex: number; decisionOrdinal: number };
}

export interface HumanBattleContact {
  kind: 'battle_contact';
  round: number;
  attackerForceId: string;
  attackerCommanderId: string;
  attackerStatus: ForceStatus;
  targetTerritoryId: TerritoryId;
  defenderForceId: string;
  defenderFactionId: FactionId;
  defenderCommanderId: string;
  defenderStatus: ForceStatus;
  estimatedStrength: number;
}

export interface HumanUnopposedContact {
  kind: 'unopposed';
  round: number;
  attackerForceId: string;
  targetTerritoryId: TerritoryId;
}

export type HumanAttackContact = HumanBattleContact | HumanUnopposedContact;

export interface HumanTerritoryView {
  id: TerritoryId;
  name: string;
  ownerFactionId: FactionId;
  defense: number;
  adjacentTerritoryIds: TerritoryId[];
  controlPoints: { id: string; name: string; kind: 'fort' | 'castle' }[];
  activeFront: null | {
    attackerFactionId: FactionId;
    depth: number;
    totalControlPoints: number;
    entryTerritoryId?: TerritoryId;
  };
}

export interface HumanOwnForceView {
  id: string;
  commanderId: string;
  doctrine: 'aggressive' | 'balanced' | 'cautious';
  territoryId: TerritoryId;
  strength: number;
  maxStrength?: number;
  status: ForceStatus;
  routedAtRound: number | null;
  actedThisRound: boolean;
}

export interface HumanEnemyReportView {
  forceId: string;
  believedTerritoryId: TerritoryId;
  estimatedStrength: number;
  believedStatus: ForceStatus;
  observedAtRound: number;
  ageRounds: number;
  freshness: 'CURRENT' | 'RECENT' | 'STALE';
}

export interface HumanEmptyTerritoryObservationView {
  territoryId: TerritoryId;
  observedAtRound: number;
  ageRounds: number;
  freshness: 'CURRENT' | 'RECENT' | 'STALE';
}

export interface HumanPlayView {
  round: number;
  activeFactionId: FactionId;
  factionOrder: FactionId[];
  playerFactionId: FactionId;
  commandBudget: number;
  maxCommandBudget: number;
  territories: HumanTerritoryView[];
  ownForces: HumanOwnForceView[];
  enemyReports: HumanEnemyReportView[];
  emptyTerritoryObservations: HumanEmptyTerritoryObservationView[];
  /** The player's allies: they share what they hold and see around it. */
  allyFactionIds?: FactionId[];
  winnerFactionId?: FactionId;
  defeatReason?: 'country_eliminated' | 'no_forces';
}

export type HumanCommandKind = 'ATTACK' | 'SCOUT' | 'REDEPLOY' | 'WITHDRAW' | 'REST' | 'RECRUIT';

export interface HumanCommand {
  kind: HumanCommandKind;
  forceId: string;
  targetTerritoryId: TerritoryId;
  recruitmentMode?:WesternRecruitmentMode;
  battleTactics?: {
    strategy: GrandStrategy;
    clashes: [ClashTactic, ClashTactic, ClashTactic];
  };
  /** A committed contact fought as a real-time field battle: the plan and the player's inputs. */
  fieldBattle?: FieldBattleOrders;
}

export interface HumanLegalCommand extends HumanCommand {
  description: string;
}

export interface HumanCommandResult {
  kind: HumanCommandKind;
  forceId: string;
  targetTerritoryId: TerritoryId;
  outcome:
    | 'battle_win_or_advance'
    | 'battle_hold'
    | 'unopposed_advance'
    | 'scout_resolved'
    | 'redeployed'
    | 'withdrawn'
    | 'rested'
    | 'recruited';
  ownStrengthAfter: number;
  commandBudgetAfter: number;
  territoryOwnerAfter: FactionId;
  activeFrontDepthAfter: number | null;
  opponentObservationAfter?: {
    forceId: string;
    estimatedStrength: number;
    status: ForceStatus | 'destroyed';
  };
  /** Field battles only: what happened to the player's commanders. */
  fieldBattle?: {
    winner: 'attacker' | 'defender';
    draw: boolean;
    /** Officers wounded: out for a few rounds. */
    wounded: string[];
    /** The force's own commander was hurt but keeps leading it. */
    leaderWounded: boolean;
    merit: Record<string, number>;
    lengthTicks: number;
  };
  scoutObservation?: {
    territoryId: TerritoryId;
    observedAtRound: number;
    observedForces: {
      forceId: string;
      estimatedStrength: number;
      believedStatus: ForceStatus;
    }[];
    clearedForceIds: string[];
  };
  capturedOfficer?: { id: string; name: string; originFactionId: FactionId };
}

const tacticalModifiersForHumanAttack = (
  session: HumanPlaySession,
  command: HumanCommand,
): BattlePowerModifiers | undefined => {
  if (!command.battleTactics) return undefined;
  if (command.kind !== 'ATTACK') {
    throw new RegionalCommandError('battle tactics are only valid for ATTACK');
  }
  const { strategy, clashes } = command.battleTactics;
  if (!isGrandStrategy(strategy)) throw new RegionalCommandError('invalid grand strategy');
  if (!Array.isArray(clashes) || clashes.length !== 3 || !clashes.every(isClashTactic)) {
    throw new RegionalCommandError('battle tactics require exactly three valid clashes');
  }
  const outcome = finalizeTacticalBattle(resolveHumanBattleTactics(session, command, strategy, clashes));
  return {
    attackerMultiplier: outcome.attackerPowerMultiplier,
    defenderMultiplier: outcome.defenderPowerMultiplier,
  };
};

/**
 * Resolve only an already committed contact. The renderer receives resolved
 * clashes and the existing strategy cues, never the defender's World doctrine.
 * Final command settlement uses the same replay, including encounter timing.
 */
export function resolveHumanBattleTactics(
  session: HumanPlaySession,
  command: HumanCommand,
  strategy: GrandStrategy,
  clashes: readonly ClashTactic[],
): TacticalBattlePresentationState {
  const { world, playerFactionId } = session;
  if (command.kind !== 'ATTACK') {
    throw new RegionalCommandError('battle tactics are only valid for ATTACK');
  }
  if (!isGrandStrategy(strategy)) throw new RegionalCommandError('invalid grand strategy');
  if (!Array.isArray(clashes) || clashes.length > 3 || !clashes.every(isClashTactic)) {
    throw new RegionalCommandError('battle contact requires up to three valid clashes');
  }

  const attacker = world.forces[command.forceId];
  const target = world.territories[command.targetTerritoryId];
  if (!attacker || !target) {
    throw new RegionalCommandError('committed battle contact no longer matches attacker or target');
  }
  const defender = target.ownerFactionId === playerFactionId
    ? target.activeFront ? world.forces[target.activeFront.attackerForceId] : undefined
    : ownerReadyForceAt(world, target.id);
  if (!defender || defender.status !== 'ready') {
    throw new RegionalCommandError('committed battle contact no longer matches a battle-ready defender');
  }

  const attackerCommander = commanderTacticalProfile(world,attacker.commanderId);
  const defenderCommander = commanderTacticalProfile(world,defender.commanderId);
  if (!attackerCommander || !defenderCommander) {
    throw new RegionalCommandError('committed battle contact lost a tactical commander profile');
  }
  const contact = session.pendingBattleContact;
  const contactMatches = Boolean(
    contact &&
    contact.round === world.round &&
    contact.attackerForceId === attacker.id &&
    contact.attackerCommanderId === attacker.commanderId &&
    contact.attackerStatus === attacker.status &&
    contact.targetTerritoryId === target.id &&
    contact.defenderForceId === defender.id &&
    contact.defenderFactionId === defender.factionId &&
    contact.defenderCommanderId === defender.commanderId &&
    contact.defenderStatus === defender.status,
  );
  if (!contactMatches) {
    throw new RegionalCommandError('battle tactics require a matching committed battle contact');
  }
  const attackerDoctrine = world.commanders[attacker.commanderId]?.doctrine ?? 'balanced';
  const defenderDoctrine = world.commanders[defender.commanderId]?.doctrine
    ?? PROTOTYPE_COMMANDER_DOCTRINES[defender.commanderId]
    ?? 'balanced';
  const seed = tacticalBattleSeed(world.round, attacker.id, command.targetTerritoryId);
  const defenderStrategy = chooseDoctrineStrategy(defenderDoctrine, seed, defender.commanderId);
  // Presentation gets an intentionally ambiguous observation, not a 1:1 alias
  // of the hidden exact strategy. Frontal and flanking preparations both read
  // as forward activity before the first clash; only a reserved posture is
  // distinguishable at this stage.
  const defenderStrategyCue: TacticalStrategyCue = defenderStrategy === 'feigned_counter'
    ? 'reserved_posture'
    : 'forward_activity';
  let state = createTacticalBattleState({
    seed,
    attacker: {
      factionId: attacker.factionId,
      commanderId: attacker.commanderId,
      doctrine: attackerDoctrine,
      commander: attackerCommander,
      strategist: factionStrategistProfile(world,attacker.factionId),
      strategy,
    },
    defender: {
      factionId: defender.factionId,
      commanderId: defender.commanderId,
      doctrine: defenderDoctrine,
      commander: defenderCommander,
      strategist: factionStrategistProfile(world,defender.factionId),
      strategy: defenderStrategy,
    },
  });
  for (let index = 0; index < clashes.length; index += 1) {
    const clash = (index + 1) as 1 | 2 | 3;
    const defenderTactic = chooseDoctrineTactic(
      defenderDoctrine,
      clash,
      seed,
      defender.commanderId,
      state.momentum,
    );
    state = resolveTacticalClash(state, clashes[index], defenderTactic);
    state = maybeResolveEncounter(state);
  }
  // Copy only public profiles so callers cannot mutate shared tactical content
  // or inspect the defender's exact authored strategy/doctrine.
  const publicAttacker = (side: typeof state.spec.attacker) => ({
    factionId: side.factionId,
    commanderId: side.commanderId,
    commander: { ...side.commander },
    strategist: { ...side.strategist },
    strategy: side.strategy,
  });
  const publicDefender = (side: typeof state.spec.defender) => ({
    factionId: side.factionId,
    commanderId: side.commanderId,
    commander: { ...side.commander },
    strategist: { ...side.strategist },
  });
  return {
    ...state,
    spec: {
      seed: state.spec.seed,
      attacker: publicAttacker(state.spec.attacker),
      defender: publicDefender(state.spec.defender),
    },
    defenderStrategyCue,
  };
}

export interface HumanAdvanceResult {
  /** The AI phase paused: an enemy attack waits for the player's defense battle. */
  awaitingDefense?: boolean;
  winnerFactionId?: FactionId;
  defeatReason?: 'country_eliminated' | 'no_forces';
  playerTurnReady: boolean;
  aiPhasesResolved: number;
  publicDevelopments: HumanPublicDevelopment[];
}

export interface HumanFunSessionSummary {
  totalPlayerActions: number;
  playerActionRounds: number;
  attacks: number;
  distinctAttackTerritories: number;
  scouts: number;
  repeatedScoutActions: number;
  repeatedScoutTerritories: number;
  redeploys: number;
  homeRedeploys: number;
  withdrawals: number;
  roundsWithTwoActions: number;
  playerCaptures: number;
  playerTerritoriesLost: number;
  rivalFactionsEngaged: number;
  aiVsAiBattles: number;
  aiVsAiCaptures: number;
}

export type HumanPublicDevelopment =
  | { kind:'own_force_recruited';round:number;ownForceId:string;territoryId:TerritoryId;mode:WesternRecruitmentMode;ownStrengthBefore:number;ownStrengthAfter:number }
  | { kind:'own_force_rested';round:number;ownForceId:string;territoryId:TerritoryId;ownStrengthBefore:number;ownStrengthAfter:number }
  | {
      kind: 'territory_captured';
      round: number;
      territoryId: TerritoryId;
      previousOwnerFactionId: FactionId;
      newOwnerFactionId: FactionId;
      capturingForceId?: string;
    }
  | {
      kind: 'front_changed';
      round: number;
      territoryId: TerritoryId;
      attackerFactionId: FactionId;
      depth: number;
      direction: 'advanced' | 'countered' | 'withdrawn';
    }
  | {
      kind: 'own_battle';
      round: number;
      territoryId: TerritoryId;
      ownForceId: string;
      result: 'won' | 'held' | 'lost';
      ownRole: 'attacker' | 'defender';
      opponentFactionId: FactionId;
      opponentForceId: string;
      opponentEstimatedStrengthBefore: number;
      opponentEstimatedStrengthAfter: number;
      opponentStatusAfter: ForceStatus | 'destroyed';
      ownStrengthBefore: number;
      ownStrengthAfter: number;
    }
  | {
      kind: 'own_force_routed';
      round: number;
      ownForceId: string;
      toTerritoryId: TerritoryId;
    }
  | {
      kind: 'own_force_recovered';
      round: number;
      ownForceId: string;
      territoryId: TerritoryId;
    }
  | {
      kind: 'own_force_destroyed';
      round: number;
      ownForceId: string;
      fromTerritoryId: TerritoryId;
    }
  | {
      kind: 'player_event';
      round: number;
      eventId: string;
      territoryId: TerritoryId;
    };

const sessionScenarioId = (session: HumanPlaySession): HumanScenarioId =>
  session.scenarioId ?? 'three_banners_border_war';

const winnerForSession = (session: HumanPlaySession): FactionId | undefined =>
  scenarioWinner(sessionScenarioId(session), session.world);

const ensureRoundStartEvent = (session: HumanPlaySession) => {
  const { world } = session;
  if (!isCampaignRoundStartPhase(world)) return;
  resolveRoundStartStrategicEvent(world);
};

const historyDataString = (
  value: unknown,
): string | undefined => typeof value === 'string' ? value : undefined;

const historyDataNumber = (
  value: unknown,
): number | undefined => typeof value === 'number' ? value : undefined;

export function buildHumanFunSessionSummary(
  session: HumanPlaySession,
): HumanFunSessionSummary {
  const { world, playerFactionId } = session;
  const actionCountsByRound = new Map<number, number>();
  const scoutCountsByTerritory = new Map<TerritoryId, number>();
  const attackedTerritories = new Set<TerritoryId>();
  const engagedRivalFactions = new Set<FactionId>();
  let attacks = 0;
  let scouts = 0;
  let redeploys = 0;
  let homeRedeploys = 0;
  let withdrawals = 0;
  let playerCaptures = 0;
  let playerTerritoriesLost = 0;
  let aiVsAiBattles = 0;
  let aiVsAiCaptures = 0;

  const recordPlayerAction = (round: number) => {
    actionCountsByRound.set(round, (actionCountsByRound.get(round) ?? 0) + 1);
  };

  for (const entry of world.history) {
    const data = entry.data ?? {};

    if(entry.kind==='force_rested' || entry.kind==='force_recruited') {
      if(data.factionId===playerFactionId)recordPlayerAction(entry.round);
      continue;
    }

    if (entry.kind === 'scout_resolved') {
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      if (factionId === playerFactionId) {
        const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
        scouts += 1;
        recordPlayerAction(entry.round);
        if (territoryId) {
          scoutCountsByTerritory.set(territoryId, (scoutCountsByTerritory.get(territoryId) ?? 0) + 1);
        }
      }
      continue;
    }

    if (entry.kind === 'force_redeployed') {
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      if (factionId === playerFactionId) {
        redeploys += 1;
        recordPlayerAction(entry.round);
        if (world.campaignId !== 'western_campaign_v0_1' && historyDataString(data.toTerritoryId) === PROTOTYPE_HOME_TERRITORIES[playerFactionId]) {
          homeRedeploys += 1;
        }
      }
      continue;
    }

    if (entry.kind === 'front_withdrawn') {
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      if (factionId === playerFactionId) {
        withdrawals += 1;
        recordPlayerAction(entry.round);
      }
      continue;
    }

    if (entry.kind === 'battle_resolved') {
      const attackerFactionId = historyDataString(data.attackerFactionId) as FactionId | undefined;
      const defenderFactionId = historyDataString(data.defenderFactionId) as FactionId | undefined;
      if (attackerFactionId === playerFactionId) {
        attacks += 1;
        recordPlayerAction(entry.round);
        const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
        if (territoryId) attackedTerritories.add(territoryId);
        if (defenderFactionId && defenderFactionId !== playerFactionId) {
          engagedRivalFactions.add(defenderFactionId);
        }
      } else if (defenderFactionId === playerFactionId && attackerFactionId) {
        engagedRivalFactions.add(attackerFactionId);
      } else if (
        attackerFactionId &&
        defenderFactionId &&
        defenderFactionId !== playerFactionId
      ) {
        aiVsAiBattles += 1;
      }
      continue;
    }

    if (entry.kind === 'front_advanced_unopposed') {
      const attackerFactionId = historyDataString(data.attackerFactionId) as FactionId | undefined;
      if (attackerFactionId === playerFactionId) {
        attacks += 1;
        recordPlayerAction(entry.round);
        const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
        if (territoryId) attackedTerritories.add(territoryId);
      }
      continue;
    }

    if (entry.kind === 'territory_captured' || entry.kind === 'territory_captured_unopposed') {
      const previousOwnerFactionId = historyDataString(data.previousOwnerFactionId) as FactionId | undefined;
      const newOwnerFactionId = historyDataString(data.newOwnerFactionId) as FactionId | undefined;
      if (newOwnerFactionId === playerFactionId) playerCaptures += 1;
      if (previousOwnerFactionId === playerFactionId && newOwnerFactionId && newOwnerFactionId !== playerFactionId) {
        playerTerritoriesLost += 1;
      }
      if (
        previousOwnerFactionId &&
        newOwnerFactionId &&
        previousOwnerFactionId !== playerFactionId &&
        newOwnerFactionId !== playerFactionId
      ) {
        aiVsAiCaptures += 1;
      }
      if (entry.kind === 'territory_captured_unopposed' && newOwnerFactionId === playerFactionId) {
        attacks += 1;
        recordPlayerAction(entry.round);
        const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
        if (territoryId) attackedTerritories.add(territoryId);
      }
    }
  }

  const scoutCounts = [...scoutCountsByTerritory.values()];
  const repeatedScoutActions = scoutCounts.reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  const repeatedScoutTerritories = scoutCounts.filter(count => count > 1).length;

  return {
    totalPlayerActions: attacks + scouts + redeploys + withdrawals,
    playerActionRounds: actionCountsByRound.size,
    attacks,
    distinctAttackTerritories: attackedTerritories.size,
    scouts,
    repeatedScoutActions,
    repeatedScoutTerritories,
    redeploys,
    homeRedeploys,
    withdrawals,
    roundsWithTwoActions: [...actionCountsByRound.values()].filter(count => count >= 2).length,
    playerCaptures,
    playerTerritoriesLost,
    rivalFactionsEngaged: engagedRivalFactions.size,
    aiVsAiBattles,
    aiVsAiCaptures,
  };
}

export function buildHumanPublicDevelopments(
  session: HumanPlaySession,
  historyStartIndex: number,
): HumanPublicDevelopment[] {
  const { world, playerFactionId } = session;
  const result: HumanPublicDevelopment[] = [];
  const opponentStatusAfterBattle = (
    battleHistoryId: string,
    opponentForceId: string,
  ): ForceStatus | 'destroyed' => {
    const descendantIds = new Set<string>([battleHistoryId]);
    for (const candidate of world.history) {
      if (!candidate.causedBy || !descendantIds.has(candidate.causedBy)) continue;
      descendantIds.add(candidate.id);
      if (historyDataString(candidate.data?.forceId) !== opponentForceId) continue;
      if (candidate.kind === 'force_destroyed_no_retreat') return 'destroyed';
      if (candidate.kind === 'force_routed' || candidate.kind === 'force_displaced') return 'routed';
    }
    return 'ready';
  };

  for (const entry of world.history.slice(Math.max(0, historyStartIndex))) {
    const data = entry.data ?? {};
    if (entry.kind === 'force_recruited') {
      if (data.factionId === playerFactionId && typeof data.forceId === 'string' && typeof data.territoryId === 'string' &&
        (data.mode === 'reinforce' || data.mode === 'recreate') && typeof data.strengthBefore === 'number' && typeof data.strengthAfter === 'number')
        result.push({kind:'own_force_recruited',round:entry.round,ownForceId:data.forceId,territoryId:data.territoryId,
          mode:data.mode,ownStrengthBefore:data.strengthBefore,ownStrengthAfter:data.strengthAfter});
      continue;
    }
    if(entry.kind==='force_rested') {
      if(data.factionId===playerFactionId && typeof data.forceId==='string' && typeof data.territoryId==='string' &&
        typeof data.strengthBefore==='number' && typeof data.strengthAfter==='number')
        result.push({kind:'own_force_rested',round:entry.round,ownForceId:data.forceId,territoryId:data.territoryId,
          ownStrengthBefore:data.strengthBefore,ownStrengthAfter:data.strengthAfter});
      continue;
    }

    if (entry.kind === 'territory_captured' || entry.kind === 'territory_captured_unopposed') {
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      const previousOwnerFactionId = historyDataString(data.previousOwnerFactionId) as FactionId | undefined;
      const newOwnerFactionId = historyDataString(data.newOwnerFactionId) as FactionId | undefined;
      const capturingForceId = historyDataString(data.attackerForceId) ?? historyDataString(data.forceId);
      if (territoryId && previousOwnerFactionId && newOwnerFactionId) {
        result.push({
          kind: 'territory_captured',
          round: entry.round,
          territoryId,
          previousOwnerFactionId,
          newOwnerFactionId,
          ...(capturingForceId && newOwnerFactionId === playerFactionId ? { capturingForceId } : {}),
        });
      }
      continue;
    }

    if (entry.kind === 'front_advanced' || entry.kind === 'front_advanced_unopposed') {
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      const depth = historyDataNumber(data.depth);
      const attackerFactionId = historyDataString(data.attackerFactionId) as FactionId | undefined;
      if (territoryId && typeof depth === 'number' && attackerFactionId) {
        result.push({
          kind: 'front_changed',
          round: entry.round,
          territoryId,
          attackerFactionId,
          depth,
          direction: 'advanced',
        });
      }
      continue;
    }

    if (entry.kind === 'front_counteradvanced') {
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      const depth = historyDataNumber(data.depthAfter);
      const attackerFactionId = historyDataString(data.attackerFactionId) as FactionId | undefined;
      if (territoryId && typeof depth === 'number' && attackerFactionId) {
        result.push({
          kind: 'front_changed',
          round: entry.round,
          territoryId,
          attackerFactionId,
          depth,
          direction: 'countered',
        });
      }
      continue;
    }

    if (entry.kind === 'front_withdrawn') {
      const territoryId = historyDataString(data.fromTerritoryId) as TerritoryId | undefined;
      const attackerFactionId = historyDataString(data.factionId) as FactionId | undefined;
      if (territoryId && attackerFactionId) {
        result.push({
          kind: 'front_changed',
          round: entry.round,
          territoryId,
          attackerFactionId,
          depth: 0,
          direction: 'withdrawn',
        });
      }
      continue;
    }

    if (entry.kind === 'battle_resolved') {
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      const attackerForceId = historyDataString(data.attackerForceId);
      const defenderForceId = historyDataString(data.defenderForceId);
      const attackerFactionId = historyDataString(data.attackerFactionId) as FactionId | undefined;
      const defenderFactionId = historyDataString(data.defenderFactionId) as FactionId | undefined;
      const winner = historyDataString(data.winner);
      const attackerLoss = historyDataNumber(data.attackerLoss);
      const defenderLoss = historyDataNumber(data.defenderLoss);
      const attackerAfter = historyDataNumber(data.attackerStrengthAfter);
      const defenderAfter = historyDataNumber(data.defenderStrengthAfter);

      if (
        territoryId &&
        attackerForceId &&
        defenderForceId &&
        attackerFactionId === playerFactionId &&
        defenderFactionId &&
        typeof attackerLoss === 'number' &&
        typeof defenderLoss === 'number' &&
        typeof attackerAfter === 'number' &&
        typeof defenderAfter === 'number'
      ) {
        result.push({
          kind: 'own_battle',
          round: entry.round,
          territoryId,
          ownForceId: attackerForceId,
          result: winner === 'attacker' ? 'won' : 'lost',
          ownRole: 'attacker',
          opponentFactionId: defenderFactionId,
          opponentForceId: defenderForceId,
          opponentEstimatedStrengthBefore: estimateObservedStrength(defenderAfter + defenderLoss),
          opponentEstimatedStrengthAfter: estimateObservedStrength(defenderAfter),
          opponentStatusAfter: opponentStatusAfterBattle(entry.id, defenderForceId),
          ownStrengthBefore: attackerAfter + attackerLoss,
          ownStrengthAfter: attackerAfter,
        });
      } else if (
        territoryId &&
        defenderForceId &&
        attackerForceId &&
        defenderFactionId === playerFactionId &&
        attackerFactionId &&
        typeof attackerLoss === 'number' &&
        typeof defenderLoss === 'number' &&
        typeof defenderAfter === 'number' &&
        typeof attackerAfter === 'number'
      ) {
        result.push({
          kind: 'own_battle',
          round: entry.round,
          territoryId,
          ownForceId: defenderForceId,
          result: winner === 'defender' ? 'held' : 'lost',
          ownRole: 'defender',
          opponentFactionId: attackerFactionId,
          opponentForceId: attackerForceId,
          opponentEstimatedStrengthBefore: estimateObservedStrength(attackerAfter + attackerLoss),
          opponentEstimatedStrengthAfter: estimateObservedStrength(attackerAfter),
          opponentStatusAfter: opponentStatusAfterBattle(entry.id, attackerForceId),
          ownStrengthBefore: defenderAfter + defenderLoss,
          ownStrengthAfter: defenderAfter,
        });
      }
      continue;
    }

    if (entry.kind === 'force_routed' || entry.kind === 'force_displaced') {
      const forceId = historyDataString(data.forceId);
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      const toTerritoryId = historyDataString(data.toTerritoryId) as TerritoryId | undefined;
      if (forceId && toTerritoryId && factionId === playerFactionId) {
        result.push({
          kind: 'own_force_routed',
          round: entry.round,
          ownForceId: forceId,
          toTerritoryId,
        });
      }
      continue;
    }

    if (entry.kind === 'force_recovered') {
      const forceId = historyDataString(data.forceId);
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      if (forceId && territoryId && factionId === playerFactionId) {
        result.push({
          kind: 'own_force_recovered',
          round: entry.round,
          ownForceId: forceId,
          territoryId,
        });
      }
      continue;
    }

    if (entry.kind === 'force_destroyed_no_retreat') {
      const forceId = historyDataString(data.forceId);
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      const fromTerritoryId = historyDataString(data.fromTerritoryId) as TerritoryId | undefined;
      if (forceId && fromTerritoryId && factionId === playerFactionId) {
        result.push({
          kind: 'own_force_destroyed',
          round: entry.round,
          ownForceId: forceId,
          fromTerritoryId,
        });
      }
      continue;
    }

    if (entry.kind === 'event_triggered') {
      const factionId = historyDataString(data.factionId) as FactionId | undefined;
      const eventId = historyDataString(data.eventId);
      const territoryId = historyDataString(data.territoryId) as TerritoryId | undefined;
      if (factionId === playerFactionId && eventId && territoryId) {
        result.push({
          kind: 'player_event',
          round: entry.round,
          eventId,
          territoryId,
        });
      }
    }
  }

  return result;
}

export function createHumanPlaySession(
  seed = 42,
  playerFactionId: FactionId = 'kingdom',
): HumanPlaySession {
  const world = createHumanPlayCandidateWorld(seed);
  return {
    world,
    playerFactionId,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'three_banners_border_war',
  };
}

export function buildHumanPlayView(session: HumanPlaySession): HumanPlayView {
  const { world, playerFactionId } = session;
  validateRegionalWorldState(world);
  const knowledge = world.knowledge[playerFactionId];
  const winnerFactionId = winnerForSession(session);
  const defeatReason = westernPlayerDefeatReason(world, playerFactionId);

  return {
    round: world.round,
    activeFactionId: currentFactionId(world),
    factionOrder: [...world.factionOrder],
    playerFactionId,
    commandBudget: world.factions[playerFactionId].commandBudget,
    maxCommandBudget: world.factions[playerFactionId].maxCommandBudget,
    ...(world.economy?.alliances?.length ? { allyFactionIds: alliesOf(world, playerFactionId) } : {}),
    territories: Object.values(world.territories)
      .map(territory => ({
        id: territory.id,
        name: territory.name,
        ownerFactionId: territory.ownerFactionId,
        defense: territory.defense,
        adjacentTerritoryIds: [...territory.adjacentTerritoryIds],
        controlPoints: territory.controlPoints.map(point => ({ ...point })),
        activeFront: territory.activeFront
          ? {
              attackerFactionId: territory.activeFront.attackerFactionId,
              depth: territory.activeFront.depth,
              totalControlPoints: territory.controlPoints.length,
              entryTerritoryId: territory.activeFront.entryTerritoryId,
            }
          : null,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    ownForces: Object.values(world.forces)
      .filter(force => force.factionId === playerFactionId)
      .map(force => ({
        id: force.id,
        commanderId: force.commanderId,
        doctrine: world.commanders[force.commanderId].doctrine,
        territoryId: force.territoryId,
        strength: force.strength,
        ...(force.maxStrength!==undefined?{maxStrength:force.maxStrength}:{}),
        status: force.status,
        routedAtRound: force.routedAtRound,
        actedThisRound: force.actedThisRound,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    enemyReports: Object.values(knowledge.enemyForceReports)
      .map(report => ({
        forceId: report.forceId,
        believedTerritoryId: report.believedTerritoryId,
        estimatedStrength: report.estimatedStrength,
        believedStatus: report.believedStatus,
        observedAtRound: report.observedAtRound,
        ageRounds: reportAgeRounds(report, world.round),
        freshness: reportFreshness(report, world.round),
      }))
      .sort((a, b) => (a.forceId < b.forceId ? -1 : a.forceId > b.forceId ? 1 : 0)),
    emptyTerritoryObservations: Object.entries(knowledge.territoryObservations)
      .filter(([, observation]) => observation?.observedEmpty === true)
      .map(([territoryId, observation]) => ({
        territoryId: territoryId as TerritoryId,
        observedAtRound: observation!.observedAtRound,
        ageRounds: reportAgeRounds(observation!, world.round),
        freshness: reportFreshness(observation!, world.round),
      }))
      .sort((a, b) =>
        a.territoryId < b.territoryId ? -1 : a.territoryId > b.territoryId ? 1 : 0,
      ),
    ...(winnerFactionId ? { winnerFactionId } : {}),
    ...(defeatReason ? { defeatReason } : {}),
  };
}

export function createWesternHumanPlaySession(seed:number,playerFactionId:FactionId):HumanPlaySession {
  const world=createWesternCampaignWorld(seed);
  if(!world.factions[playerFactionId])throw new RegionalCommandError(`unknown western player faction ${playerFactionId}`);
  return {world,playerFactionId,scenarioId:'western_campaign',rotateFactionOrderEachRound:true};
}

export function previewNextPlayerPhases(session: HumanPlaySession): FactionId[] {
  if (!session.world.factionOrder.includes(session.playerFactionId)) throw new RegionalCommandError('unknown player faction');
  if (winnerForSession(session) || westernPlayerDefeatReason(session.world,session.playerFactionId)) return [];
  const order = [...session.world.factionOrder];
  let activeIndex = session.world.activeFactionIndex;
  const result: FactionId[] = [];

  for (let guard = 0; guard < order.length * 2 + 1; guard += 1) {
    activeIndex += 1;
    if (activeIndex >= order.length) {
      activeIndex = 0;
      if (session.rotateFactionOrderEachRound) {
        order.push(order.shift()!);
      }
    }
    const factionId = order[activeIndex];
    if (factionId === session.playerFactionId) return result;
    if (isWesternFactionEliminated(session.world,factionId)) continue;
    result.push(factionId);
  }

  throw new RegionalCommandError('previewNextPlayerPhases exceeded phase guard');
}

const canIssueHumanCommand = (session: HumanPlaySession): void => {
  const { world, playerFactionId } = session;
  if (winnerForSession(session)) throw new RegionalCommandError('campaign already has a winner');
  if (westernPlayerDefeatReason(world, playerFactionId)) throw new RegionalCommandError('player campaign has ended in defeat');
  if (currentFactionId(world) !== playerFactionId) {
    throw new RegionalCommandError('it is not the player faction phase');
  }
};

export function listHumanLegalCommands(session: HumanPlaySession): HumanLegalCommand[] {
  const all = listHumanLegalCommandsIgnoringTruces(session);
  const { world, playerFactionId } = session;
  if (!world.economy) return all;
  return all.filter(c => {
    if (c.kind !== 'ATTACK') return true;
    const t = world.territories[c.targetTerritoryId];
    const other = t.ownerFactionId === playerFactionId ? t.activeFront?.attackerFactionId : t.ownerFactionId;
    return !other || !atPeace(world, playerFactionId, other);
  });
}

function listHumanLegalCommandsIgnoringTruces(session: HumanPlaySession): HumanLegalCommand[] {
  const { world, playerFactionId } = session;
  if (winnerForSession(session)) return [];
  if (westernPlayerDefeatReason(world, playerFactionId)) return [];
  if (currentFactionId(world) !== playerFactionId) return [];
  if (session.pendingBattleContact) return [];
  if (world.factions[playerFactionId].commandBudget <= 0) return [];

  const result: HumanLegalCommand[] = [];
  for(const candidate of listWesternRecruitmentCandidates(buildWesternRecruitmentView(world,playerFactionId))){
    result.push({kind:'RECRUIT',forceId:candidate.forceId,targetTerritoryId:candidate.targetTerritoryId,recruitmentMode:candidate.mode,description:`${candidate.forceId} ${candidate.mode==='recreate'?'재창설':'충원'} → ${candidate.targetTerritoryId}`});
  }
  const ownReadyForceAt = (territoryId: TerritoryId, excludeForceId?: string): boolean =>
    Object.values(world.forces).some(
      force =>
        force.id !== excludeForceId &&
        force.factionId === playerFactionId &&
        force.status === 'ready' &&
        force.territoryId === territoryId,
    );

  for (const force of Object.values(world.forces)
    .filter(force => force.factionId === playerFactionId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (force.status !== 'ready' || force.actedThisRound) continue;
    const current = world.territories[force.territoryId];
    if(canRestForce(world,force.id)) result.push({kind:'REST',forceId:force.id,targetTerritoryId:current.id,description:`${force.id} 재정비 → ${current.id}`});
    const defendingActiveFront =
      current.ownerFactionId === playerFactionId &&
      current.activeFront &&
      current.activeFront.attackerFactionId !== playerFactionId;

    const scoutTargets = [force.territoryId, ...current.adjacentTerritoryIds].sort();
    for (const targetTerritoryId of scoutTargets) {
      result.push({
        kind: 'SCOUT',
        forceId: force.id,
        targetTerritoryId,
        description: `${force.id} 정찰 → ${targetTerritoryId}`,
      });
    }

    if (defendingActiveFront) {
      result.push({
        kind: 'ATTACK',
        forceId: force.id,
        targetTerritoryId: current.id,
        description: `${force.id} 반격 → ${current.id}`,
      });
      continue;
    }

    if (
      current.ownerFactionId !== playerFactionId &&
      current.activeFront?.attackerFactionId === playerFactionId &&
      current.activeFront.attackerForceId === force.id
    ) {
      result.push({
        kind: 'ATTACK',
        forceId: force.id,
        targetTerritoryId: current.id,
        description: `${force.id} 전선 계속 공격 → ${current.id}`,
      });

      const entryTerritoryId = current.activeFront.entryTerritoryId;
      if (
        world.territories[entryTerritoryId].ownerFactionId === playerFactionId &&
        !ownReadyForceAt(entryTerritoryId, force.id)
      ) {
        result.push({
          kind: 'WITHDRAW',
          forceId: force.id,
          targetTerritoryId: entryTerritoryId,
          description: `${force.id} 전선 철수 → ${entryTerritoryId}`,
        });
      }
    }

    for (const targetTerritoryId of [...current.adjacentTerritoryIds].sort()) {
      const target = world.territories[targetTerritoryId];
      if (
        target.ownerFactionId !== playerFactionId && !target.activeFront &&
        current.activeFront?.attackerForceId !== force.id
      ) {
        result.push({
          kind: 'ATTACK',
          forceId: force.id,
          targetTerritoryId,
          description: `${force.id} 공격 → ${targetTerritoryId}`,
        });
      }

      if (
        target.ownerFactionId === playerFactionId &&
        !ownReadyForceAt(targetTerritoryId, force.id) &&
        !Object.values(world.territories).some(
          territory => territory.activeFront?.attackerForceId === force.id,
        )
      ) {
        result.push({
          kind: 'REDEPLOY',
          forceId: force.id,
          targetTerritoryId,
          description: `${force.id} 재배치 → ${targetTerritoryId}`,
        });
      }
    }
  }

  return result;
}

/** Setup for fighting the pending contact as a field battle. */
export function humanFieldBattleSetup(session: HumanPlaySession): FieldBattleSetup {
  const contact = session.pendingBattleContact;
  if (!contact) throw new RegionalCommandError('field battle requires a committed battle contact');
  return fieldBattleSetup(session.world, session.playerFactionId, contact);
}

export function beginHumanBattleContact(
  session: HumanPlaySession,
  command: HumanCommand,
): HumanAttackContact {
  canIssueHumanCommand(session);
  if (session.pendingBattleContact) {
    throw new RegionalCommandError('another battle contact is already pending');
  }
  if (command.kind !== 'ATTACK') {
    throw new RegionalCommandError('battle contact requires ATTACK');
  }
  if (command.battleTactics) {
    throw new RegionalCommandError('battle contact must begin before tactical choices');
  }

  const legal = listHumanLegalCommands(session).some(candidate =>
    candidate.kind === 'ATTACK' &&
    candidate.forceId === command.forceId &&
    candidate.targetTerritoryId === command.targetTerritoryId,
  );
  if (!legal) throw new RegionalCommandError('battle contact requires a legal ATTACK');

  const { world, playerFactionId } = session;
  const attacker = world.forces[command.forceId];
  const target = world.territories[command.targetTerritoryId];
  if (!attacker || !target) throw new RegionalCommandError('battle contact target is missing');

  let defender: ForceState | undefined;
  if (target.ownerFactionId === playerFactionId) {
    const front = target.activeFront;
    if (!front) throw new RegionalCommandError('friendly battle contact requires activeFront counterattack');
    defender = world.forces[front.attackerForceId];
    if (!defender || defender.status !== 'ready') {
      throw new RegionalCommandError('activeFront attacker is not battle-ready');
    }
  } else {
    defender = ownerReadyForceAt(world, target.id);
  }

  if (!defender) {
    return {
      kind: 'unopposed',
      round: world.round,
      attackerForceId: attacker.id,
      targetTerritoryId: target.id,
    };
  }

  try { commanderTacticalProfile(world,attacker.commanderId); }
  catch { throw new RegionalCommandError('battle contact requires tactical profile for attacker commander'); }
  try { commanderTacticalProfile(world,defender.commanderId); }
  catch { throw new RegionalCommandError('battle contact requires tactical profile for defender commander'); }

  const contact: HumanBattleContact = {
    kind: 'battle_contact',
    round: world.round,
    attackerForceId: attacker.id,
    attackerCommanderId: attacker.commanderId,
    attackerStatus: attacker.status,
    targetTerritoryId: target.id,
    defenderForceId: defender.id,
    defenderFactionId: defender.factionId,
    defenderCommanderId: defender.commanderId,
    defenderStatus: defender.status,
    estimatedStrength: estimateObservedStrength(defender.strength),
  };
  session.pendingBattleContact = contact;
  return contact;
}

export function executeHumanCommand(
  session: HumanPlaySession,
  command: HumanCommand,
): HumanCommandResult {
  canIssueHumanCommand(session);
  if ((command.battleTactics || command.fieldBattle) && command.kind !== 'ATTACK') {
    throw new RegionalCommandError('battle tactics are only valid for ATTACK');
  }
  if (command.battleTactics && command.fieldBattle) {
    throw new RegionalCommandError('a battle is fought either by tactics or on the field, not both');
  }
  if (session.pendingBattleContact) {
    const contact = session.pendingBattleContact;
    if (
      command.kind !== 'ATTACK' ||
      command.forceId !== contact.attackerForceId ||
      command.targetTerritoryId !== contact.targetTerritoryId
    ) {
      throw new RegionalCommandError('pending battle contact must be resolved before another command');
    }
    if (!command.battleTactics && !command.fieldBattle) {
      throw new RegionalCommandError('pending battle contact requires battle tactics or a field battle');
    }
  } else if (command.battleTactics || command.fieldBattle) {
    throw new RegionalCommandError('battle tactics require committed battle contact');
  }
  const { world, playerFactionId } = session;
  const force = world.forces[command.forceId];
  if (command.kind!=='RECRUIT'&&(!force || force.factionId !== playerFactionId)) {
    throw new RegionalCommandError('human command Force is missing or not owned by player');
  }

  let outcome: HumanCommandResult['outcome'];
  let fieldReport: HumanCommandResult['fieldBattle'];
  let scoutObservation: HumanCommandResult['scoutObservation'];
  let opponentObservationAfter: HumanCommandResult['opponentObservationAfter'];
  let capturedOfficer: HumanCommandResult['capturedOfficer'];
  if(command.kind==='RECRUIT'){
    if(!command.recruitmentMode)throw new RegionalCommandError('RECRUIT requires recruitment mode');
    recruitWesternForce(world,command.forceId,command.targetTerritoryId,command.recruitmentMode);outcome='recruited';
  }else if (command.kind === 'ATTACK') {
    let tacticalModifiers = tacticalModifiersForHumanAttack(session, command);
    let field: ReturnType<typeof runFieldBattle> | undefined;
    let fieldSetup: FieldBattleSetup | undefined;
    const grandResult = command.fieldBattle?.grand;
    if (command.fieldBattle) {
      fieldSetup = humanFieldBattleSetup(session);
      if (grandResult) {
        tacticalModifiers = fieldModifiers(grandFieldOutcome(grandResult, 'attacker'));
      } else {
        field = runFieldBattle(fieldSetup, command.fieldBattle);
        tacticalModifiers = fieldModifiers(fieldOutcome(field));
      }
    }
    // Striking a realm during the opening grace ends it for that realm.
    const struck = defenderFor(world, { ...command, factionId: playerFactionId } as never)?.factionId ?? world.territories[command.targetTerritoryId]?.ownerFactionId;
    if (world.economy && struck && struck !== playerFactionId && world.round <= OPENING_GRACE_ROUNDS && !world.economy.graceBroken?.includes(struck)) {
      (world.economy.graceBroken ??= []).push(struck);
    }
    const result = attackForce(
      world,
      command.forceId,
      command.targetTerritoryId,
      tacticalModifiers,
    );
    if (grandResult && fieldSetup) {
      const grandOfficers = recordGrandOfficers(world, playerFactionId, fieldSetup.forceCommanderId, grandResult);
      recordGrandObservation(
        world,
        playerFactionId,
        fieldSetup.forceCommanderId,
        command.targetTerritoryId,
        grandResult.winner === 'player',
        grandResult.winner === 'draw',
        grandResult.playerLossRate,
        grandOfficers.leaderWounded,
      );
      recordExperience(world, [command.forceId, session.pendingBattleContact?.defenderForceId ?? '']);
      fieldReport = {
        winner: grandFieldOutcome(grandResult, 'attacker').winner,
        draw: grandResult.winner === 'draw',
        wounded: grandOfficers.wounded,
        leaderWounded: grandOfficers.leaderWounded,
        merit: grandOfficers.merit,
        lengthTicks: Math.max(15, Math.round(grandResult.seconds * 15)),
      };
    } else if (field && fieldSetup) {
      recordOfficers(world, playerFactionId, field, fieldSetup.forceCommanderId);
      hearGeneral(session, fieldSetup, command.fieldBattle!, field);
      recordBonds(world, playerFactionId, field);
      recordExperience(world, [command.forceId, session.pendingBattleContact?.defenderForceId ?? '']);
      fieldReport = {
        winner: fieldOutcome(field).winner,
        draw: field.result?.winner === 'draw',
        wounded: field.wounded.filter(id => id !== fieldSetup!.forceCommanderId),
        leaderWounded: field.wounded.includes(fieldSetup.forceCommanderId),
        merit: { ...field.merit },
        lengthTicks: field.tick,
      };
    }
    session.pendingBattleContact = undefined;
    if ('battle' in result) {
      outcome = result.battle.winner === 'attacker'
        ? 'battle_win_or_advance'
        : 'battle_hold';
      const opponentAfter = world.forces[result.battle.defenderForceId];
      opponentObservationAfter = {
        forceId: result.battle.defenderForceId,
        estimatedStrength: opponentAfter ? estimateObservedStrength(opponentAfter.strength) : 0,
        status: opponentAfter?.status ?? 'destroyed',
      };
      if (outcome === 'battle_win_or_advance' && world.economy) {
        const decisive = !opponentAfter || opponentAfter.status !== 'ready' || Boolean(grandResult && grandResult.enemyLossRate >= 0.35);
        const cap = maybeCaptureEnemyOfficer(
          world,
          playerFactionId,
          force.commanderId,
          result.battle.defenderFactionId,
          command.targetTerritoryId,
          `atk:${command.forceId}:${world.history.length}`,
          decisive,
        );
        if (cap) {
          capturedOfficer = { id: cap.id, name: cap.officer.name, originFactionId: cap.originFactionId };
          appendRegionalHistory(world, 'economy_event', {
            factionId: playerFactionId,
            kind: 'officer_captured',
            territoryId: command.targetTerritoryId,
            partner: cap.originFactionId,
            officer: cap.officer.name,
          });
        }
      }
      observeTerritoryForFaction(world, playerFactionId, command.targetTerritoryId);
    } else {
      outcome = 'unopposed_advance';
      observeTerritoryForFaction(world, playerFactionId, command.targetTerritoryId);
    }
  } else if (command.kind === 'SCOUT') {
    const scout = scoutTerritory(world, command.forceId, command.targetTerritoryId);
    scoutObservation = {
      territoryId: command.targetTerritoryId,
      observedAtRound: world.round,
      observedForces: scout.observedForceIds.map(forceId => {
        const report = world.knowledge[playerFactionId].enemyForceReports[forceId];
        return {
          forceId,
          estimatedStrength: report.estimatedStrength,
          believedStatus: report.believedStatus,
        };
      }),
      clearedForceIds: [...scout.clearedForceIds],
    };
    outcome = 'scout_resolved';
  } else if (command.kind === 'REDEPLOY') {
    redeployForce(world, command.forceId, command.targetTerritoryId);
    outcome = 'redeployed';
  } else if(command.kind==='REST') {
    if(command.targetTerritoryId!==force.territoryId)throw new RegionalCommandError('REST target must be current Territory');
    restForce(world,command.forceId);outcome='rested';
  } else {
    const current = world.territories[force.territoryId];
    const front = current?.activeFront;
    if (!front || front.attackerForceId !== force.id) {
      throw new RegionalCommandError('WITHDRAW requires current activeFront attacker');
    }
    if (front.entryTerritoryId !== command.targetTerritoryId) {
      throw new RegionalCommandError('WITHDRAW target must be the activeFront entry Territory');
    }
    withdrawFrontAttacker(world, command.forceId);
    outcome = 'withdrawn';
  }

  syncConqueredTerritories(world);
  const target = world.territories[command.targetTerritoryId];
  return {
    kind: command.kind,
    forceId: command.forceId,
    targetTerritoryId: command.targetTerritoryId,
    outcome,
    ownStrengthAfter: world.forces[command.forceId]?.strength ?? 0,
    commandBudgetAfter: world.factions[playerFactionId].commandBudget,
    territoryOwnerAfter: target.ownerFactionId,
    activeFrontDepthAfter: target.activeFront?.depth ?? null,
    ...(opponentObservationAfter ? { opponentObservationAfter } : {}),
    ...(scoutObservation ? { scoutObservation } : {}),
    ...(fieldReport ? { fieldBattle: fieldReport } : {}),
    ...(capturedOfficer ? { capturedOfficer } : {}),
  };
}

/** The force an AI attack would fight, if any. */
const defenderFor = (world: RegionalWorldState, proposal: ProposedCommand): ForceState | undefined => {
  if (proposal.kind !== 'ATTACK' || !proposal.targetTerritoryId) return undefined;
  const target = world.territories[proposal.targetTerritoryId];
  if (!target) return undefined;
  const defender = target.ownerFactionId === proposal.factionId
    ? (target.activeFront ? world.forces[target.activeFront.attackerForceId] : undefined)
    : ownerReadyForceAt(world, target.id);
  return defender && defender.status === 'ready' && defender.factionId !== proposal.factionId ? defender : undefined;
};

/** The player's force an AI attack would fight, if any. */
const playerDefenderFor = (session: HumanPlaySession, proposal: ProposedCommand): ForceState | undefined => {
  const defender = defenderFor(session.world, proposal);
  return defender?.factionId === session.playerFactionId ? defender : undefined;
};

type AiPhaseResume = HumanDefenseContact['resume'];

const runCurrentAiPhase = (session: HumanPlaySession, resume?: AiPhaseResume): FactionId | 'awaiting_defense' | undefined => {
  const { world, playerFactionId } = session;
  const factionId = currentFactionId(world);
  if (!resume) {
    const recruitment = proposeWesternRecruitment(world);
    if (recruitment) {
      appendRegionalHistory(world, 'ai_choice', { factionId, forceId: recruitment.forceId, kind: recruitment.kind,
        targetTerritoryId: recruitment.targetTerritoryId, priorityBand: recruitment.priorityBand, rationale: recruitment.rationale, decisionOrdinal: 0 });
      executeProposedCommand(world, recruitment);
      return winnerForSession(session);
    }
  }
  const forceIds = resume?.forceIds ?? Object.values(world.forces)
    .filter(force => force.factionId === factionId)
    .map(force => force.id)
    .sort();
  let decisionOrdinal = resume?.decisionOrdinal ?? 0;

  for (let index = resume?.nextIndex ?? 0; index < forceIds.length; index += 1) {
    const forceId = forceIds[index];
    if (world.factions[factionId].commandBudget <= 0) break;
    if (!world.forces[forceId]) continue;
    const proposal = proposeSeededCommandForForce(
      world,
      forceId,
      decisionOrdinal,
      scenarioAiContext(sessionScenarioId(session), world, factionId),
    );
    decisionOrdinal += 1;
    appendRegionalHistory(world, 'ai_choice', {
      factionId,
      forceId,
      kind: proposal.kind,
      targetTerritoryId: proposal.targetTerritoryId,
      priorityBand: proposal.priorityBand,
      rationale: proposal.rationale,
      decisionOrdinal: decisionOrdinal - 1,
    });
    // A truce holds: no attack on a faction this one is at peace with.
    if (proposal.kind === 'ATTACK' && proposal.targetTerritoryId && world.economy) {
      const target = world.territories[proposal.targetTerritoryId];
      const other = defenderFor(world, proposal)?.factionId ?? target?.ownerFactionId;
      if (other && other !== factionId && (atPeace(world, factionId, other) || openingGrace(world, factionId, other))) {
        appendRegionalHistory(world, 'ai_hold', { factionId, forceId, commanderId: world.forces[forceId]?.commanderId, rationale: 'truce' });
        continue;
      }
    }
    const defender = session.fieldDefense ? playerDefenderFor(session, proposal) : undefined;
    if (defender) {
      session.pendingDefense = {
        round: world.round,
        attackerFactionId: factionId,
        attackerForceId: forceId,
        defenderForceId: defender.id,
        targetTerritoryId: proposal.targetTerritoryId!,
        proposal,
        resume: { forceIds, nextIndex: index + 1, decisionOrdinal },
      };
      return 'awaiting_defense';
    }
    const historyBeforeCommand = world.history.length;
    // AI against AI: fought out unseen on the same field battle rules.
    const aiDefender = session.fieldBattlesForAll ? defenderFor(world, proposal) : undefined;
    if (aiDefender && aiDefender.factionId !== playerFactionId) {
      const outcome = aiFieldOutcome(world, forceId, aiDefender.id, proposal.targetTerritoryId!);
      executeProposedCommand(world, proposal, fieldModifiers(outcome));
      recordExperience(world, [forceId, aiDefender.id]);
    } else {
      executeProposedCommand(world, proposal);
    }
    const playerBattle = world.history.slice(historyBeforeCommand).find(entry => {
      if (entry.kind !== 'battle_resolved') return false;
      const data = entry.data ?? {};
      return historyDataString(data.attackerFactionId) === playerFactionId ||
        historyDataString(data.defenderFactionId) === playerFactionId;
    });
    if (playerBattle) {
      const territoryId = historyDataString(playerBattle.data?.territoryId) as TerritoryId | undefined;
      if (territoryId) observeTerritoryForFaction(world, playerFactionId, territoryId);
    }
    const winnerFactionId = winnerForSession(session);
    if (winnerFactionId) return winnerFactionId;
  }
  return undefined;
};

export function advanceToPlayerPhase(session: HumanPlaySession): HumanAdvanceResult {
  if (!session.world.factionOrder.includes(session.playerFactionId)) throw new RegionalCommandError('unknown player faction');
  if (session.pendingBattleContact) {
    throw new RegionalCommandError('pending battle contact must be resolved before phase advancement');
  }
  if (session.pendingDefense) {
    throw new RegionalCommandError('pending defense battle must be fought before phase advancement');
  }
  const historyStartIndex = session.world.history.length;
  let aiPhasesResolved = 0;
  for (let guard = 0; guard < session.world.factionOrder.length * 2 + 2; guard += 1) {
    const winnerFactionId = winnerForSession(session);
    if (winnerFactionId) {
      return {
        winnerFactionId,
        playerTurnReady: false,
        aiPhasesResolved,
        publicDevelopments: buildHumanPublicDevelopments(session, historyStartIndex),
      };
    }

    const defeatReason=westernPlayerDefeatReason(session.world,session.playerFactionId);
    if(defeatReason)return {defeatReason,playerTurnReady:false,aiPhasesResolved,publicDevelopments:buildHumanPublicDevelopments(session,historyStartIndex)};
    if(isWesternFactionEliminated(session.world,currentFactionId(session.world))) {
      advanceFactionPhase(session.world,{rotateFactionOrderOnNewRound:session.rotateFactionOrderEachRound});continue;
    }

    ensureRoundStartEvent(session);
    if (currentFactionId(session.world) === session.playerFactionId) {
      return {
        playerTurnReady: true,
        aiPhasesResolved,
        publicDevelopments: buildHumanPublicDevelopments(session, historyStartIndex),
      };
    }

    const aiWinner = runCurrentAiPhase(session);
    if (aiWinner === 'awaiting_defense') {
      return {
        awaitingDefense: true,
        playerTurnReady: false,
        aiPhasesResolved,
        publicDevelopments: buildHumanPublicDevelopments(session, historyStartIndex),
      };
    }
    aiPhasesResolved += 1;
    if (aiWinner) {
      return {
        winnerFactionId: aiWinner,
        playerTurnReady: false,
        aiPhasesResolved,
        publicDevelopments: buildHumanPublicDevelopments(session, historyStartIndex),
      };
    }
    advanceFactionPhase(session.world, {
      rotateFactionOrderOnNewRound: session.rotateFactionOrderEachRound,
    });
  }
  throw new RegionalCommandError('advanceToPlayerPhase exceeded phase guard');
}

/** Setup for the defense battle the AI phase is waiting for. */
export function humanDefenseSetup(session: HumanPlaySession): FieldBattleSetup {
  const defense = session.pendingDefense;
  if (!defense) throw new RegionalCommandError('no defense battle is pending');
  return defenseBattleSetup(session.world, session.playerFactionId, defense);
}

export interface HumanDefenseResult {
  /** Who held the ground. */
  held: boolean;
  draw: boolean;
  territoryId: TerritoryId;
  ownForceId: string;
  ownStrengthBefore: number;
  ownStrengthAfter: number;
  attackerFactionId: FactionId;
  attackerForceId: string;
  attackerEstimateBefore: number;
  attackerEstimateAfter: number;
  wounded: string[];
  leaderWounded: boolean;
  merit: Record<string, number>;
  lengthTicks: number;
  capturedOfficer?: { id: string; name: string; originFactionId: FactionId };
  /** The rest of the enemy turns after the battle. */
  advance: HumanAdvanceResult;
}

/** Settles the paused enemy attack with the player's defense battle, then carries on with the AI phases. */
export function resolveHumanDefense(session: HumanPlaySession, orders: FieldBattleOrders): HumanDefenseResult {
  const defense = session.pendingDefense;
  if (!defense) throw new RegionalCommandError('no defense battle is pending');
  const { world, playerFactionId } = session;
  const historyStartIndex = world.history.length;
  const setup = humanDefenseSetup(session);
  const grandResult = orders.grand;
  const battle = grandResult ? undefined : runFieldBattle(setup, orders);
  const outcome = grandResult ? grandFieldOutcome(grandResult, 'defender') : fieldOutcome(battle!, 'defender');
  const own = world.forces[defense.defenderForceId];
  const foe = world.forces[defense.attackerForceId];
  const ownStrengthBefore = own?.strength ?? 0;
  const attackerEstimateBefore = estimateObservedStrength(foe?.strength ?? 0);
  executeProposedCommand(world, defense.proposal, fieldModifiers(outcome));
  observeTerritoryForFaction(world, playerFactionId, defense.targetTerritoryId);
  let merit: Record<string, number> = {};
  let grandWounded: string[] = [];
  let grandLeaderWounded = false;
  if (grandResult) {
    const grandOfficers = recordGrandOfficers(world, playerFactionId, setup.forceCommanderId, grandResult);
    merit = grandOfficers.merit;
    grandWounded = grandOfficers.wounded;
    grandLeaderWounded = grandOfficers.leaderWounded;
    recordGrandObservation(
      world,
      playerFactionId,
      setup.forceCommanderId,
      defense.targetTerritoryId,
      grandResult.winner === 'player',
      grandResult.winner === 'draw',
      grandResult.playerLossRate,
      grandOfficers.leaderWounded,
    );
  } else if (battle) {
    recordOfficers(world, playerFactionId, battle, setup.forceCommanderId);
    hearGeneral(session, setup, orders, battle);
    recordBonds(world, playerFactionId, battle);
    merit = { ...battle.merit };
  }
  recordExperience(world, [defense.defenderForceId, defense.attackerForceId]);
  let capturedOfficer: HumanDefenseResult['capturedOfficer'];
  if (outcome.winner === 'defender' && world.economy) {
    const foeAfter = world.forces[defense.attackerForceId];
    const decisive = !foeAfter || foeAfter.status !== 'ready' || outcome.attackerLossRate >= 0.35;
    const cap = maybeCaptureEnemyOfficer(
      world,
      playerFactionId,
      setup.forceCommanderId,
      defense.attackerFactionId,
      defense.targetTerritoryId,
      `def:${defense.defenderForceId}:${world.history.length}`,
      decisive,
    );
    if (cap) {
      capturedOfficer = { id: cap.id, name: cap.officer.name, originFactionId: cap.originFactionId };
      appendRegionalHistory(world, 'economy_event', {
        factionId: playerFactionId,
        kind: 'officer_captured',
        territoryId: defense.targetTerritoryId,
        partner: cap.originFactionId,
        officer: cap.officer.name,
      });
    }
  }
  session.pendingDefense = undefined;
  const report: Omit<HumanDefenseResult, 'advance'> = {
    held: outcome.winner === 'defender',
    draw: grandResult ? grandResult.winner === 'draw' : battle!.result?.winner === 'draw',
    territoryId: defense.targetTerritoryId,
    ownForceId: defense.defenderForceId,
    ownStrengthBefore,
    ownStrengthAfter: world.forces[defense.defenderForceId]?.strength ?? 0,
    attackerFactionId: defense.attackerFactionId,
    attackerForceId: defense.attackerForceId,
    attackerEstimateBefore,
    attackerEstimateAfter: estimateObservedStrength(world.forces[defense.attackerForceId]?.strength ?? 0),
    wounded: grandResult ? grandWounded : battle!.wounded.filter(id => id !== setup.forceCommanderId),
    leaderWounded: grandResult ? grandLeaderWounded : battle!.wounded.includes(setup.forceCommanderId),
    merit,
    lengthTicks: grandResult ? Math.max(15, Math.round(grandResult.seconds * 15)) : battle!.tick,
    ...(capturedOfficer ? { capturedOfficer } : {}),
  };
  const withEarlier = (rest: HumanAdvanceResult): HumanAdvanceResult => ({
    ...rest,
    publicDevelopments: buildHumanPublicDevelopments(session, historyStartIndex),
  });
  const winnerFactionId = winnerForSession(session);
  if (winnerFactionId) {
    return { ...report, advance: withEarlier({ winnerFactionId, playerTurnReady: false, aiPhasesResolved: 0, publicDevelopments: [] }) };
  }
  // Finish the paused AI phase, then go on to the player's turn as usual.
  const rest = runCurrentAiPhase(session, defense.resume);
  if (rest === 'awaiting_defense') {
    return { ...report, advance: withEarlier({ awaitingDefense: true, playerTurnReady: false, aiPhasesResolved: 0, publicDevelopments: [] }) };
  }
  if (rest) return { ...report, advance: withEarlier({ winnerFactionId: rest, playerTurnReady: false, aiPhasesResolved: 1, publicDevelopments: [] }) };
  advanceFactionPhase(world, { rotateFactionOrderOnNewRound: session.rotateFactionOrderEachRound });
  const advance = advanceToPlayerPhase(session);
  return { ...report, advance: withEarlier({ ...advance, aiPhasesResolved: advance.aiPhasesResolved + 1 }) };
}

export function endHumanPlayerPhase(session: HumanPlaySession): HumanAdvanceResult {
  canIssueHumanCommand(session);
  if (session.pendingBattleContact) {
    throw new RegionalCommandError('pending battle contact must be resolved before ending the player phase');
  }
  session.lastFrontActions = runFrontCommanders(session);
  advanceFactionPhase(session.world, {
    rotateFactionOrderOnNewRound: session.rotateFactionOrderEachRound,
  });
  return advanceToPlayerPhase(session);
}

// ---- statecraft (needs world.economy; outside the command budget) ----

const playerTreasury = (session: HumanPlaySession) => {
  const t = session.world.economy?.factions[session.playerFactionId];
  if (!t) throw new RegionalCommandError('this campaign has no economy');
  if (currentFactionId(session.world) !== session.playerFactionId) throw new RegionalCommandError('statecraft only in your own phase');
  return t;
};

export function setHumanTax(session: HumanPlaySession, level: TaxLevel): void {
  const t = playerTreasury(session);
  if (level !== 'low' && level !== 'normal' && level !== 'high') throw new RegionalCommandError('invalid tax level');
  t.tax = level;
}

/** Invest gold in an own, quiet territory: one step per territory per round. */
export function developHumanTerritory(session: HumanPlaySession, territoryId: TerritoryId): number {
  const t = playerTreasury(session);
  const eco = session.world.economy!;
  const territory = session.world.territories[territoryId];
  if (!territory || territory.ownerFactionId !== session.playerFactionId) throw new RegionalCommandError('develop only your own territory');
  const holding = eco.territories[territoryId];
  if (holding.developed >= MAX_DEVELOPED) throw new RegionalCommandError('territory fully developed');
  if (holding.unrest >= 60) throw new RegionalCommandError('too restless to develop');
  if (eco.developedThisRound.includes(territoryId)) throw new RegionalCommandError('already developed this round');
  const cost = developCostFor(session.playerFactionId, holding.developed, session.world.round, session.world);
  if (t.gold < cost) throw new RegionalCommandError('not enough gold');
  t.gold -= cost;
  holding.developed += 1;
  eco.developedThisRound.push(territoryId);
  appendRegionalHistory(session.world, 'territory_developed', { factionId: session.playerFactionId, territoryId, level: holding.developed });
  return holding.developed;
}

/** Offer gold for a truce. The other side decides from its own situation. */
export function proposeHumanTruce(session: HumanPlaySession, factionId: FactionId): boolean {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  if (factionId === playerFactionId || !world.factions[factionId]) throw new RegionalCommandError('invalid truce partner');
  if (atPeace(world, playerFactionId, factionId)) throw new RegionalCommandError('already at truce');
  if (t.gold < TRUCE_COST) throw new RegionalCommandError('not enough gold');
  const accepted = wouldAcceptTruce(world, playerFactionId, factionId);
  if (accepted) {
    t.gold -= TRUCE_COST;
    world.economy!.truces.push({ a: playerFactionId, b: factionId, untilRound: world.round + TRUCE_ROUNDS });
    if (world.economy!.goodwill) delete world.economy!.goodwill[`${playerFactionId}>${factionId}`];
  }
  appendRegionalHistory(world, 'truce_proposed', { factionId: playerFactionId, partnerFactionId: factionId, accepted });
  return accepted;
}

/** Pay gold to fill out a force standing in a quiet home territory: once per force per round. */
export function reinforceHumanForce(session: HumanPlaySession, forceId: string): number {
  const t = playerTreasury(session);
  const force = session.world.forces[forceId];
  if (!force || force.factionId !== session.playerFactionId) throw new RegionalCommandError('reinforce only your own force');
  const offer = reinforcement(session.world, forceId);
  if (!offer) throw new RegionalCommandError('cannot reinforce here now');
  if (t.gold < offer.cost) throw new RegionalCommandError('not enough gold');
  t.gold -= offer.cost;
  force.strength += offer.men;
  (session.world.economy!.reinforcedThisRound ??= []).push(forceId);
  appendRegionalHistory(session.world, 'force_reinforced', { factionId: session.playerFactionId, forceId, men: offer.men });
  return offer.men;
}

/** Hire a free company: fills the force to full at once, even on a front. Once per round. */
export function hireHumanMercenaries(session: HumanPlaySession, forceId: string): number {
  const t = playerTreasury(session);
  const force = session.world.forces[forceId];
  if (!force || force.factionId !== session.playerFactionId) throw new RegionalCommandError('hire only for your own force');
  const offer = mercenaries(session.world, forceId);
  if (!offer) throw new RegionalCommandError('no mercenaries now');
  if (t.gold < offer.cost) throw new RegionalCommandError('not enough gold');
  t.gold -= offer.cost;
  force.strength += offer.men;
  (session.world.economy!.hiredThisRound ??= []).push(session.playerFactionId);
  appendRegionalHistory(session.world, 'mercenaries_hired', { factionId: session.playerFactionId, forceId, men: offer.men });
  return offer.men;
}

/** Send a gift: builds goodwill that makes a later truce easier. Returns the new goodwill. */
export function sendHumanGift(session: HumanPlaySession, factionId: FactionId): number {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  if (factionId === playerFactionId || !world.factions[factionId]) throw new RegionalCommandError('invalid gift receiver');
  const goodwill = (world.economy!.goodwill ??= {});
  const key = `${playerFactionId}>${factionId}`;
  if ((goodwill[key] ?? 0) >= MAX_GOODWILL) throw new RegionalCommandError('goodwill already full');
  const cost = giftCostFor(playerFactionId, world);
  if (t.gold < cost) throw new RegionalCommandError('not enough gold');
  t.gold -= cost;
  goodwill[key] = (goodwill[key] ?? 0) + 1;
  appendRegionalHistory(world, 'gift_sent', { factionId: playerFactionId, partnerFactionId: factionId });
  return goodwill[key];
}

/** Hold a feast in an own territory: unrest falls at once. Once per territory per round. */
export function holdHumanFeast(session: HumanPlaySession, territoryId: TerritoryId): boolean {
  const t = playerTreasury(session);
  const eco = session.world.economy!;
  if (session.world.territories[territoryId]?.ownerFactionId !== session.playerFactionId) throw new RegionalCommandError('feast only in your own territory');
  if (eco.feastedThisRound?.includes(territoryId)) throw new RegionalCommandError('already feasted this round');
  if (t.gold < FEAST_COST) throw new RegionalCommandError('not enough gold');
  t.gold -= FEAST_COST;
  eco.territories[territoryId].unrest = Math.max(0, eco.territories[territoryId].unrest - FEAST_UNREST);
  const pacified = checkTerritoryPacified(eco.territories[territoryId]);
  (eco.feastedThisRound ??= []).push(territoryId);
  appendRegionalHistory(session.world, 'feast_held', { factionId: session.playerFactionId, territoryId });
  if (pacified) appendRegionalHistory(session.world, 'economy_event', { factionId: session.playerFactionId, kind: 'pacified', territoryId });
  return pacified;
}

/** Spend surplus food to calm unrest in an own territory. Once per territory per round. */
export function reliefHumanTerritory(session: HumanPlaySession, territoryId: TerritoryId): boolean {
  const t = playerTreasury(session);
  const eco = session.world.economy!;
  if (session.world.territories[territoryId]?.ownerFactionId !== session.playerFactionId) throw new RegionalCommandError('relief only in your own territory');
  if (eco.relievedThisRound?.includes(territoryId)) throw new RegionalCommandError('already relieved this round');
  if (t.food < RELIEF_FOOD_COST) throw new RegionalCommandError('not enough food');
  t.food -= RELIEF_FOOD_COST;
  eco.territories[territoryId].unrest = Math.max(0, eco.territories[territoryId].unrest - RELIEF_UNREST);
  const pacified = checkTerritoryPacified(eco.territories[territoryId]);
  (eco.relievedThisRound ??= []).push(territoryId);
  appendRegionalHistory(session.world, 'food_relief', { factionId: session.playerFactionId, territoryId });
  if (pacified) appendRegionalHistory(session.world, 'economy_event', { factionId: session.playerFactionId, kind: 'pacified', territoryId });
  return pacified;
}

/** Feed extra rations to an own force for +10% battle staying power this round. */
export function rationHumanForce(session: HumanPlaySession, forceId: string): void {
  const t = playerTreasury(session);
  const eco = session.world.economy!;
  const force = session.world.forces[forceId];
  if (!force || force.factionId !== session.playerFactionId || force.status !== 'ready') throw new RegionalCommandError('ration only your own ready force');
  if (eco.rationedForces?.includes(forceId)) throw new RegionalCommandError('already rationed this round');
  const foodCost = rationCostFor(session.playerFactionId, session.world);
  if (t.food < foodCost) throw new RegionalCommandError('not enough food');
  t.food -= foodCost;
  (eco.rationedForces ??= []).push(forceId);
  appendRegionalHistory(session.world, 'force_rationed', { factionId: session.playerFactionId, forceId });
}

/** Sell surplus grain for gold once per round. */
export function sellHumanFood(session: HumanPlaySession): { food: number; gold: number } {
  const t = playerTreasury(session);
  const eco = session.world.economy!;
  if (eco.soldFoodThisRound?.includes(session.playerFactionId)) throw new RegionalCommandError('already sold food this round');
  if (t.food < SELL_FOOD_AMOUNT) throw new RegionalCommandError('not enough food');
  t.food -= SELL_FOOD_AMOUNT;
  t.gold += SELL_FOOD_GOLD;
  (eco.soldFoodThisRound ??= []).push(session.playerFactionId);
  appendRegionalHistory(session.world, 'food_sold', { factionId: session.playerFactionId, food: SELL_FOOD_AMOUNT, gold: SELL_FOOD_GOLD });
  return { food: SELL_FOOD_AMOUNT, gold: SELL_FOOD_GOLD };
}

/** A battle handed to the officer: their report reaches the player, and what it showed goes into their record. */
function hearGeneral(session: HumanPlaySession, setup: FieldBattleSetup, orders: FieldBattleOrders, battle: ReturnType<typeof runFieldBattle>): void {
  session.lastGeneralReport = undefined;
  const report = delegatedReport(session.world, session.playerFactionId, setup, orders, battle);
  if (!report) return;
  const courier = sendCourier(session.world, session.playerFactionId, setup.forceCommanderId, setup.territoryId, report);
  if (courier.arrived) session.lastGeneralReport = { commanderId: setup.forceCommanderId, report, courier };
}

/** Reports that reached the court and the player has not read yet, oldest first. */
export function unreadCourierReports(session: HumanPlaySession): Courier[] {
  return (session.world.couriers ?? []).filter(c => c.factionId === session.playerFactionId && c.arrived && !c.read);
}

/** Reports still on the road (the player knows a rider is coming, not what it says). */
export function couriersOnTheRoad(session: HumanPlaySession): { commanderId: string; territoryId: TerritoryId; arriveRound: number }[] {
  return (session.world.couriers ?? []).filter(c => c.factionId === session.playerFactionId && !c.arrived)
    .map(({ commanderId, territoryId, arriveRound }) => ({ commanderId, territoryId, arriveRound }));
}

export function markCourierRead(session: HumanPlaySession, courier: Courier): void {
  if (!(session.world.couriers ?? []).includes(courier)) throw new RegionalCommandError('unknown report');
  courier.read = true;
}

// ---- front commanders: an officer runs a force on their own judgment ----

export interface FrontAction { forceId: string; commanderId: string; kind: 'ATTACK' | 'REST' | 'SCOUT' | 'HOLD'; targetTerritoryId?: TerritoryId; reason: string }

export function appointFrontCommander(session: HumanPlaySession, forceId: string, autonomy: 'limited' | 'full'): void {
  const force = session.world.forces[forceId];
  if (!force || force.factionId !== session.playerFactionId) throw new RegionalCommandError('appoint only over your own force');
  if (!officerLife(session.world, session.playerFactionId, force.commanderId)) throw new RegionalCommandError('this officer has no record');
  (session.world.appointments ??= {})[forceId] = { autonomy, sinceRound: session.world.round };
}

export function dismissFrontCommander(session: HumanPlaySession, forceId: string): void {
  if (session.world.appointments) delete session.world.appointments[forceId];
}

/**
 * At the end of the player's phase, each appointed force that has not acted
 * does what its commander thinks best, from what the player's side knows.
 * Battles are fought by the commander; their reports come by courier.
 * Uses the command budget the player left.
 */
export function runFrontCommanders(session: HumanPlaySession): FrontAction[] {
  const { world, playerFactionId } = session;
  const out: FrontAction[] = [];
  const ids = Object.keys(world.appointments ?? {}).sort();
  for (const forceId of ids) {
    const force = world.forces[forceId];
    const post = world.appointments![forceId];
    if (!force || force.factionId !== playerFactionId) { delete world.appointments![forceId]; continue; }
    const life = officerLife(world, playerFactionId, force.commanderId);
    if (!life) continue;
    const legal = listHumanLegalCommands(session).filter(c => c.forceId === forceId);
    if (legal.length === 0) continue;
    const h = life.hidden;
    const bold = h.tags.includes('aggressive') || h.ambition > 0.6;
    const careful = h.tags.includes('cautious');
    const need = careful ? 1.3 : bold ? 0.8 : 1.05;
    const reports = world.knowledge[playerFactionId]?.enemyForceReports ?? {};
    const enemyAt = (t: TerritoryId) => Object.values(reports).filter(r => r.believedTerritoryId === t).reduce((s, r) => s + r.estimatedStrength, 0);
    const act = (kind: FrontAction['kind'], reason: string, targetTerritoryId?: TerritoryId) =>
      out.push({ forceId, commanderId: force.commanderId, kind, reason, ...(targetTerritoryId ? { targetTerritoryId } : {}) });

    const attacks = legal.filter(c => c.kind === 'ATTACK')
      .map(c => ({ c, foe: enemyAt(c.targetTerritoryId) }))
      .filter(x => x.foe === 0 ? bold || force.strength > 2500 : force.strength >= x.foe * need)
      .sort((a, b) => a.foe - b.foe || a.c.targetTerritoryId.localeCompare(b.c.targetTerritoryId));
    const rest = legal.find(c => c.kind === 'REST');
    const scout = legal.find(c => c.kind === 'SCOUT');
    const worn = force.maxStrength !== undefined && force.strength < force.maxStrength * (careful ? 0.75 : 0.55);
    try {
      if (worn && rest) {
        executeHumanCommand(session, rest);
        act('REST', '병력을 추스른다');
      } else if (attacks.length > 0) {
        const { c, foe } = attacks[0];
        const contact = beginHumanBattleContact(session, c);
        if (contact.kind === 'battle_contact') {
          const setup = humanFieldBattleSetup(session);
          const orders = delegateFieldBattle(world, playerFactionId, setup, defaultFieldPlan(setup), post.autonomy);
          executeHumanCommand(session, { ...c, fieldBattle: orders });
        } else executeHumanCommand(session, c);
        act('ATTACK', foe === 0 ? '적이 보이지 않는 틈을 노린다' : '이길 만하다고 본다', c.targetTerritoryId);
      } else if (scout && careful) {
        executeHumanCommand(session, scout);
        act('SCOUT', '먼저 살핀다', scout.targetTerritoryId);
      } else if (scout && Object.keys(reports).length === 0) {
        executeHumanCommand(session, scout);
        act('SCOUT', '적이 어디 있는지 모른다', scout.targetTerritoryId);
      } else {
        act('HOLD', careful ? '때가 아니라고 본다' : '마땅한 상대가 없다');
      }
    } catch {
      act('HOLD', '명령력이 남지 않았다');
    }
  }
  if (out.length) appendRegionalHistory(world, 'front_commanders_acted', { actions: out.map(a => `${a.forceId}:${a.kind}:${a.targetTerritoryId ?? ''}`) });
  return out;
}

// ---- alliances and tribute ----

const diplomacyTarget = (session: HumanPlaySession, factionId: FactionId) => {
  const t = playerTreasury(session);
  if (factionId === session.playerFactionId || !session.world.factions[factionId]) throw new RegionalCommandError('invalid partner');
  return t;
};

/** Propose an alliance. Needs goodwill already earned; the other side weighs its own position. */
export function proposeHumanAlliance(session: HumanPlaySession, factionId: FactionId): boolean {
  diplomacyTarget(session, factionId);
  const { world, playerFactionId } = session;
  if (allianceBetween(world, playerFactionId, factionId)) throw new RegionalCommandError('already allied');
  const accepted = wouldAcceptAlliance(world, playerFactionId, factionId);
  const eco = world.economy!;
  if (accepted) {
    (eco.alliances ??= []).push({ a: playerFactionId, b: factionId, sinceRound: world.round });
    eco.truces = eco.truces.filter(t => !((t.a === playerFactionId && t.b === factionId) || (t.a === factionId && t.b === playerFactionId)));
    if (eco.goodwill) delete eco.goodwill[`${playerFactionId}>${factionId}`];
  }
  appendRegionalHistory(world, 'alliance_proposed', { factionId: playerFactionId, partnerFactionId: factionId, accepted });
  return accepted;
}

/** Break an alliance. Every court hears of it: goodwill falls everywhere and betrayal infamy lingers. */
export function breakHumanAlliance(session: HumanPlaySession, factionId: FactionId): void {
  diplomacyTarget(session, factionId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (!allianceBetween(world, playerFactionId, factionId)) throw new RegionalCommandError('not allied');
  eco.alliances = (eco.alliances ?? []).filter(x => !((x.a === playerFactionId && x.b === factionId) || (x.a === factionId && x.b === playerFactionId)));
  eco.jointWars = (eco.jointWars ?? []).filter(j => !(j.requester === playerFactionId && j.ally === factionId));
  for (const key of Object.keys(eco.goodwill ?? {})) if (key.startsWith(`${playerFactionId}>`)) eco.goodwill![key] = Math.max(0, eco.goodwill![key] - 1);
  eco.infamy ??= {};
  eco.infamy[playerFactionId] = Math.min(MAX_INFAMY, (eco.infamy[playerFactionId] ?? 0) + BETRAYAL_INFAMY);
  appendRegionalHistory(world, 'alliance_broken', { factionId: playerFactionId, partnerFactionId: factionId });
}

/** Direct an ally to focus its armies against a chosen enemy for JOINT_WAR_ROUNDS rounds. */
export function requestHumanJointWar(session: HumanPlaySession, allyId: FactionId, targetId: FactionId): void {
  const t = diplomacyTarget(session, allyId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (!allianceBetween(world, playerFactionId, allyId)) throw new RegionalCommandError('not allied');
  if (!world.factions[targetId] || targetId === playerFactionId || targetId === allyId || ownedTerritories(world, targetId).length === 0) {
    throw new RegionalCommandError('invalid joint war target');
  }
  if (atPeace(world, allyId, targetId)) throw new RegionalCommandError('ally is at peace with target');
  if (t.gold < JOINT_WAR_COST) throw new RegionalCommandError('not enough gold');
  t.gold -= JOINT_WAR_COST;
  eco.jointWars = (eco.jointWars ?? []).filter(j => !(j.requester === playerFactionId && j.ally === allyId));
  eco.jointWars.push({ requester: playerFactionId, ally: allyId, target: targetId, untilRound: world.round + JOINT_WAR_ROUNDS });
  appendRegionalHistory(world, 'economy_event', { factionId: playerFactionId, kind: 'joint_war_called', partner: allyId, against: targetId });
}

/** Ask an ally for emergency gold or food. Returns transferred amount (0 if ally lacks surplus). */
export function requestHumanAllyAid(session: HumanPlaySession, allyId: FactionId, resource: 'gold' | 'food'): number {
  const mine = diplomacyTarget(session, allyId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (!allianceBetween(world, playerFactionId, allyId)) throw new RegionalCommandError('not allied');
  const key = `${playerFactionId}>${allyId}`;
  if ((eco.aidCooldown?.[key] ?? 0) > world.round) throw new RegionalCommandError('aid on cooldown');
  const theirs = eco.factions[allyId];
  const amount = resource === 'gold' ? ALLY_AID_GOLD : ALLY_AID_FOOD;
  const reserve = resource === 'gold' ? 200 : 150;
  if (!theirs || theirs[resource] < amount + reserve) return 0;
  theirs[resource] -= amount;
  mine[resource] += amount;
  (eco.aidCooldown ??= {})[key] = world.round + ALLY_AID_COOLDOWN;
  appendRegionalHistory(world, 'ally_aid_received', { factionId: playerFactionId, partnerFactionId: allyId, resource, amount });
  return amount;
}

/** Send gold or food to an ally to bolster their war effort and build goodwill. */
export function sendHumanAllyAid(session: HumanPlaySession, allyId: FactionId, resource: 'gold' | 'food'): number {
  const mine = diplomacyTarget(session, allyId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (!allianceBetween(world, playerFactionId, allyId)) throw new RegionalCommandError('not allied');
  if (mine[resource] < ALLY_SEND_AMOUNT) throw new RegionalCommandError(resource === 'gold' ? 'not enough gold' : 'not enough food');
  const theirs = eco.factions[allyId];
  mine[resource] -= ALLY_SEND_AMOUNT;
  if (theirs) theirs[resource] += ALLY_SEND_AMOUNT;
  const key = `${playerFactionId}>${allyId}`;
  (eco.goodwill ??= {})[key] = Math.min(MAX_GOODWILL, (eco.goodwill[key] ?? 0) + 1);
  appendRegionalHistory(world, 'ally_aid_sent', { factionId: playerFactionId, partnerFactionId: allyId, resource, amount: ALLY_SEND_AMOUNT });
  return ALLY_SEND_AMOUNT;
}

/** Demand tribute from a weaker realm. If it pays, it buys peace for the tribute's term; if not, its goodwill is gone. */
export function demandHumanTribute(session: HumanPlaySession, factionId: FactionId): boolean {
  diplomacyTarget(session, factionId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (atPeace(world, playerFactionId, factionId)) throw new RegionalCommandError('already at truce');
  if (eco.demandedThisRound?.includes(factionId)) throw new RegionalCommandError('already demanded this round');
  (eco.demandedThisRound ??= []).push(factionId);
  const accepted = wouldPayTribute(world, playerFactionId, factionId);
  if (accepted) {
    (eco.tributes ??= []).push({ payer: factionId, receiver: playerFactionId, amount: TRIBUTE_AMOUNT, untilRound: world.round + TRIBUTE_ROUNDS });
    eco.truces.push({ a: playerFactionId, b: factionId, untilRound: world.round + TRIBUTE_ROUNDS });
  } else if (eco.goodwill) delete eco.goodwill[`${playerFactionId}>${factionId}`];
  appendRegionalHistory(world, 'tribute_demanded', { factionId: playerFactionId, partnerFactionId: factionId, accepted });
  return accepted;
}

/** Offer tribute to a stronger realm: peace for the term, and some goodwill. Always taken. */
export function payHumanTribute(session: HumanPlaySession, factionId: FactionId): void {
  const t = diplomacyTarget(session, factionId);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (atPeace(world, playerFactionId, factionId)) throw new RegionalCommandError('already at truce');
  if (t.gold < TRIBUTE_AMOUNT) throw new RegionalCommandError('not enough gold');
  (eco.tributes ??= []).push({ payer: playerFactionId, receiver: factionId, amount: TRIBUTE_AMOUNT, untilRound: world.round + TRIBUTE_ROUNDS });
  eco.truces.push({ a: playerFactionId, b: factionId, untilRound: world.round + TRIBUTE_ROUNDS });
  const goodwill = (eco.goodwill ??= {});
  const key = `${playerFactionId}>${factionId}`;
  goodwill[key] = Math.min(MAX_GOODWILL, (goodwill[key] ?? 0) + 1);
  appendRegionalHistory(world, 'tribute_offered', { factionId: playerFactionId, partnerFactionId: factionId });
}

/** Tribute AI realms asked of the player this round, still unanswered. */
export function pendingTributeDemands(session: HumanPlaySession): FactionId[] {
  return (session.world.economy?.demands ?? []).filter(d => d.to === session.playerFactionId && d.round === session.world.round).map(d => d.from);
}

/**
 * Answer a demand. Paying: tribute for its term and peace with the demander.
 * Refusing: the demander's goodwill is gone, and it remembers (its armies are
 * already the stronger).
 */
export function answerTributeDemand(session: HumanPlaySession, from: FactionId, pay: boolean): void {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const demand = (eco.demands ?? []).find(d => d.from === from && d.to === playerFactionId);
  if (!demand) throw new RegionalCommandError('no such demand');
  eco.demands = eco.demands!.filter(d => d !== demand);
  if (pay) {
    if (t.gold < TRIBUTE_AMOUNT) throw new RegionalCommandError('not enough gold');
    (eco.tributes ??= []).push({ payer: playerFactionId, receiver: from, amount: TRIBUTE_AMOUNT, untilRound: world.round + TRIBUTE_ROUNDS });
    eco.truces.push({ a: playerFactionId, b: from, untilRound: world.round + TRIBUTE_ROUNDS });
  } else if (eco.goodwill) delete eco.goodwill[`${playerFactionId}>${from}`];
  appendRegionalHistory(world, 'tribute_demand_answered', { factionId: playerFactionId, partnerFactionId: from, paid: pay });
}

/** Proactive diplomatic offers from AI realms waiting for the player's answer this round. */
export function pendingDiplomaticOffers(session: HumanPlaySession): DiplomaticOffer[] {
  return (session.world.economy?.offers ?? []).filter(o => o.to === session.playerFactionId && o.round === session.world.round);
}

/** Accept or decline an AI envoy's peace, alliance, or joint-war offer. */
export function answerDiplomaticOffer(session: HumanPlaySession, offerId: string, accept: boolean): DiplomaticOffer {
  const mine = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const offer = (eco.offers ?? []).find(o => o.id === offerId && o.to === playerFactionId);
  if (!offer) throw new RegionalCommandError('no such offer');
  eco.offers = eco.offers!.filter(o => o !== offer);
  const theirs = eco.factions[offer.from];
  if (accept) {
    if (offer.kind === 'peace_offer') {
      const paid = Math.min(theirs?.gold ?? 0, offer.gold ?? 0);
      if (theirs) theirs.gold -= paid;
      mine.gold += paid;
      if (!atPeace(world, playerFactionId, offer.from)) {
        eco.truces.push({ a: playerFactionId, b: offer.from, untilRound: world.round + TRUCE_ROUNDS });
      }
    } else if (offer.kind === 'alliance_offer') {
      if (!allianceBetween(world, playerFactionId, offer.from)) {
        (eco.alliances ??= []).push({ a: playerFactionId, b: offer.from, sinceRound: world.round });
        eco.truces = eco.truces.filter(t => !((t.a === playerFactionId && t.b === offer.from) || (t.a === offer.from && t.b === playerFactionId)));
        if (eco.goodwill) delete eco.goodwill[`${playerFactionId}>${offer.from}`];
      }
    } else if (offer.kind === 'joint_war_offer') {
      const paid = Math.min(theirs?.gold ?? 0, offer.gold ?? 0);
      if (theirs) theirs.gold -= paid;
      mine.gold += paid;
      const key = `${playerFactionId}>${offer.from}`;
      (eco.goodwill ??= {})[key] = Math.min(MAX_GOODWILL, (eco.goodwill[key] ?? 0) + 1);
      if (offer.target && allianceBetween(world, playerFactionId, offer.from)) {
        eco.jointWars = (eco.jointWars ?? []).filter(j => !(j.requester === playerFactionId && j.ally === offer.from));
        eco.jointWars.push({ requester: playerFactionId, ally: offer.from, target: offer.target, untilRound: world.round + JOINT_WAR_ROUNDS });
      }
    }
  } else if (offer.kind === 'joint_war_offer' && eco.goodwill) {
    const key = `${playerFactionId}>${offer.from}`;
    if (eco.goodwill[key]) eco.goodwill[key] = Math.max(0, eco.goodwill[key] - 1);
  }
  appendRegionalHistory(world, 'diplomatic_offer_answered', { factionId: playerFactionId, partnerFactionId: offer.from, kind: offer.kind, accepted: accept });
  return offer;
}

/** Reinforce a friendly territory's walls/fortifications (+8% defense per level, max 2). */
export function fortifyHumanTerritory(session: HumanPlaySession, territoryId: TerritoryId): number {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const territory = world.territories[territoryId];
  if (!territory || territory.ownerFactionId !== playerFactionId) throw new RegionalCommandError('fortify only your own territory');
  if (territory.activeFront) throw new RegionalCommandError('cannot fortify active front');
  const eco = world.economy!;
  const h = eco.territories[territoryId];
  const cur = h.fortified ?? 0;
  if (cur >= MAX_FORTIFIED) throw new RegionalCommandError('fully fortified');
  if (eco.fortifiedThisRound?.includes(territoryId)) throw new RegionalCommandError('already fortified this round');
  const cost = fortifyCostFor(playerFactionId, cur);
  if (t.gold < cost) throw new RegionalCommandError('not enough gold');
  t.gold -= cost;
  h.fortified = cur + 1;
  (eco.fortifiedThisRound ??= []).push(territoryId);
  appendRegionalHistory(world, 'economy_event', { factionId: playerFactionId, kind: 'fortify', territoryId });
  return h.fortified;
}

/** Infiltrate a bordering hostile territory: spike unrest (+25), weaken defenses (-12% for 2 rounds), and refresh intel. */
export function sabotageHumanTerritory(session: HumanPlaySession, territoryId: TerritoryId): { unrestAfter: number; observedForces: number } {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const territory = world.territories[territoryId];
  if (!territory || territory.ownerFactionId === playerFactionId) throw new RegionalCommandError('sabotage only enemy territory');
  if (atPeace(world, playerFactionId, territory.ownerFactionId)) throw new RegionalCommandError('cannot sabotage peace partner');
  const borders = territory.adjacentTerritoryIds.some(adj => world.territories[adj]?.ownerFactionId === playerFactionId);
  if (!borders) throw new RegionalCommandError('sabotage target must border your land');
  const eco = world.economy!;
  if (eco.sabotagedThisRound?.includes(playerFactionId)) throw new RegionalCommandError('already sabotaged this round');
  const cost = sabotageCostFor(playerFactionId, world);
  if (t.gold < cost) throw new RegionalCommandError('not enough gold');
  t.gold -= cost;
  (eco.sabotagedThisRound ??= []).push(playerFactionId);
  const h = eco.territories[territoryId];
  const bonusUnrest = factionStatecraftMods(world, playerFactionId).sabotageUnrestBonus;
  h.unrest = Math.min(100, h.unrest + SABOTAGE_UNREST + bonusUnrest);
  h.sabotagedUntilRound = world.round + SABOTAGE_ROUNDS - 1;
  const obs = observeTerritoryForFaction(world, playerFactionId, territoryId);
  appendRegionalHistory(world, 'economy_event', { factionId: playerFactionId, kind: 'sabotage', territoryId });
  return { unrestAfter: h.unrest, observedForces: obs.observedForceIds.length };
}

/** Sync empire growth bonuses immediately after a human conquest so extra command points appear right away. */
export function syncHumanEmpireScale(session: HumanPlaySession): void {
  syncEmpireScale(session.world);
}

/** Adopt a 4-round quarterly national edict (commerce, granary, military, or espionage). */
export function setHumanEdict(session: HumanPlaySession, edictId: NationalEdictId): { id: NationalEdictId; untilRound: number } {
  playerTreasury(session);
  const { world, playerFactionId } = session;
  if (!EDICT_IDS.includes(edictId)) throw new RegionalCommandError('invalid edict');
  const eco = world.economy!;
  const current = eco.edicts?.[playerFactionId];
  if (current && current.untilRound >= world.round && current.id === edictId) {
    throw new RegionalCommandError('already enacting this edict');
  }
  const entry = { id: edictId, untilRound: world.round + EDICT_DURATION_ROUNDS - 1 };
  (eco.edicts ??= {})[playerFactionId] = entry;
  appendRegionalHistory(world, 'edict_set', { factionId: playerFactionId, edictId, untilRound: entry.untilRound });
  return entry;
}

/** Appoint (or dismiss with null) a native/recruited officer to one of the 3 court offices. */
export function appointHumanCourtOffice(
  session: HumanPlaySession,
  office: CourtOfficeId,
  officerId: string | null,
): void {
  playerTreasury(session);
  const { world, playerFactionId } = session;
  if (!COURT_OFFICE_IDS.includes(office)) throw new RegionalCommandError('invalid court office');
  const eco = world.economy!;
  const map = ((eco.courtOffices ??= {})[playerFactionId] ??= {});
  if (!officerId) {
    delete map[office];
    return;
  }
  const valid = courtCandidatesFor(world, playerFactionId).some(o => o.id === officerId);
  if (!valid) throw new RegionalCommandError('unknown court officer');
  // An officer holds at most one court office at a time; swap cleanly if moved.
  for (const k of COURT_OFFICE_IDS) {
    if (k !== office && map[k] === officerId) delete map[k];
  }
  map[office] = officerId;
  appendRegionalHistory(world, 'court_appointed', { factionId: playerFactionId, office, officerId });
}

/** Assign a strategic specialization focus to an owned territory (requires developed >= 1). */
export function setHumanTerritoryFocus(
  session: HumanPlaySession,
  territoryId: TerritoryId,
  focus: TerritoryFocusId | null,
): void {
  playerTreasury(session);
  const { world, playerFactionId } = session;
  const territory = world.territories[territoryId];
  if (!territory || territory.ownerFactionId !== playerFactionId) throw new RegionalCommandError('focus only your own territory');
  const h = world.economy!.territories[territoryId];
  if (focus && h.developed < 1) throw new RegionalCommandError('develop territory before setting focus');
  if (focus && !TERRITORY_FOCUS_IDS.includes(focus)) throw new RegionalCommandError('invalid territory focus');
  if (focus) h.focus = focus;
  else delete h.focus;
  appendRegionalHistory(world, 'territory_focus', { factionId: playerFactionId, territoryId, focus: focus ?? 'none' });
}

/** Recruit a currently visiting unique wandering hero into battle staff & court offices. */
export function recruitHumanWanderingHero(session: HumanPlaySession, heroId: string): WanderingHero {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const visiting = visitingWanderingHeroes(world, playerFactionId);
  const hero = visiting.find(h => h.id === heroId) ?? wanderingHeroById(heroId);
  if (!hero || !visiting.some(h => h.id === hero.id)) throw new RegionalCommandError('hero not visiting now');
  if (eco.recruitedWanderers?.includes(hero.id)) throw new RegionalCommandError('hero already recruited');
  if (t.gold < hero.recruitGold) throw new RegionalCommandError('not enough gold');
  t.gold -= hero.recruitGold;
  (eco.recruitedWanderers ??= []).push(hero.id);
  const roster = ((eco.recruitedOfficers ??= {})[playerFactionId] ??= []);
  roster.push(toCommander(hero));
  appendRegionalHistory(world, 'wandering_hero_recruited', { factionId: playerFactionId, heroId: hero.id, name: hero.name });
  return hero;
}

/** Pay gold once per round to scout a fresh set of visiting wandering heroes. */
export function scoutHumanWanderingHeroes(session: HumanPlaySession): WanderingHero[] {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  if (eco.scoutedHeroThisRound?.includes(playerFactionId)) throw new RegionalCommandError('already scouted heroes this round');
  if (t.gold < HERO_SCOUT_COST) throw new RegionalCommandError('not enough gold');
  t.gold -= HERO_SCOUT_COST;
  (eco.scoutedHeroThisRound ??= []).push(playerFactionId);
  const offsets = (eco.scoutedHeroOffset ??= {});
  offsets[playerFactionId] = (offsets[playerFactionId] ?? 0) + 1;
  return visitingWanderingHeroes(world, playerFactionId);
}

/** Persuade a captured enemy officer to join your battle advisor roster permanently. */
export function recruitCaptiveOfficer(session: HumanPlaySession, captiveId: string): CaptiveOfficer {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const captive = (eco.captives ?? []).find(c => c.id === captiveId);
  if (!captive) throw new RegionalCommandError('no such captive');
  const cost = captiveRecruitCostFor(world, playerFactionId, captive);
  if (t.gold < cost) throw new RegionalCommandError('not enough gold');
  t.gold -= cost;
  eco.captives = (eco.captives ?? []).filter(c => c.id !== captiveId);
  eco.recruitedOfficers ??= {};
  const list = (eco.recruitedOfficers[playerFactionId] ??= []);
  if (!list.some(o => o.id === captive.officer.id)) list.push(captive.officer);
  appendRegionalHistory(world, 'economy_event', {
    factionId: playerFactionId,
    kind: 'officer_recruited',
    partner: captive.originFactionId,
    officer: captive.officer.name,
  });
  return captive;
}

/** Ransom a captured enemy officer back for gold (origin treasury pays, with merchant guild minimum guarantee). */
export function ransomCaptiveOfficer(session: HumanPlaySession, captiveId: string): { captive: CaptiveOfficer; goldReceived: number } {
  const t = playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const captive = (eco.captives ?? []).find(c => c.id === captiveId);
  if (!captive) throw new RegionalCommandError('no such captive');
  eco.captives = (eco.captives ?? []).filter(c => c.id !== captiveId);
  const originTreasury = eco.factions[captive.originFactionId];
  const fromOrigin = originTreasury ? Math.min(originTreasury.gold, captive.ransomGold) : 0;
  if (originTreasury) originTreasury.gold -= fromOrigin;
  const goldReceived = Math.max(CAPTIVE_RANSOM_MIN, fromOrigin);
  t.gold += goldReceived;
  appendRegionalHistory(world, 'economy_event', {
    factionId: playerFactionId,
    kind: 'officer_ransomed',
    partner: captive.originFactionId,
    officer: captive.officer.name,
    gold: goldReceived,
  });
  return { captive, goldReceived };
}

/** Release a captured enemy officer unconditionally for diplomatic goodwill (+1) and infamy reduction (-2). */
export function releaseCaptiveOfficer(session: HumanPlaySession, captiveId: string): { captive: CaptiveOfficer; goodwillAfter: number; infamyAfter: number } {
  playerTreasury(session);
  const { world, playerFactionId } = session;
  const eco = world.economy!;
  const captive = (eco.captives ?? []).find(c => c.id === captiveId);
  if (!captive) throw new RegionalCommandError('no such captive');
  eco.captives = (eco.captives ?? []).filter(c => c.id !== captiveId);
  const key = `${playerFactionId}>${captive.originFactionId}`;
  const goodwillAfter = Math.min(MAX_GOODWILL, (eco.goodwill?.[key] ?? 0) + 1);
  (eco.goodwill ??= {})[key] = goodwillAfter;
  let infamyAfter = 0;
  if (eco.infamy?.[playerFactionId]) {
    infamyAfter = Math.max(0, eco.infamy[playerFactionId] - CAPTIVE_RELEASE_INFAMY);
    if (infamyAfter === 0) delete eco.infamy[playerFactionId];
    else eco.infamy[playerFactionId] = infamyAfter;
  }
  appendRegionalHistory(world, 'economy_event', {
    factionId: playerFactionId,
    kind: 'officer_released',
    partner: captive.originFactionId,
    officer: captive.officer.name,
  });
  return { captive, goodwillAfter, infamyAfter };
}

export function pendingHumanRebellions(session: HumanPlaySession): PendingRebellion[] {
  return pendingRebellionsFor(session.world, session.playerFactionId);
}

export function appeaseHumanRebellion(session: HumanPlaySession, rebellionId: string) {
  playerTreasury(session);
  const res = appeaseRebellion(session.world, session.playerFactionId, rebellionId);
  appendRegionalHistory(session.world, 'economy_event', {
    factionId: session.playerFactionId,
    kind: 'rebellion_appeased',
    territoryId: res.territoryId,
  });
  return res;
}

export function resolveHumanRebellionBattle(
  session: HumanPlaySession,
  rebellionId: string,
  won: boolean,
  playerLossRate: number,
  respondingForceId?: string,
) {
  playerTreasury(session);
  const res = resolveRebellionOutcome(
    session.world,
    session.playerFactionId,
    rebellionId,
    won,
    playerLossRate,
    respondingForceId,
  );
  syncHumanEmpireScale(session);
  appendRegionalHistory(session.world, 'economy_event', {
    factionId: session.playerFactionId,
    kind: res.won ? 'rebellion_crushed' : 'rebellion_failed',
    territoryId: res.territoryId,
    ...(res.defectedTo ? { partner: res.defectedTo } : {}),
  });
  return res;
}

export function abandonHumanRebellion(session: HumanPlaySession, rebellionId: string) {
  return resolveHumanRebellionBattle(session, rebellionId, false, 0);
}

/**
 * Turns on everything the finished game plays with (statecraft, officers'
 * hidden lives, courts and couriers, the maze city). Call once on a fresh
 * western session, before the first phase advance.
 */
export function enableFullCampaign(session: HumanPlaySession): void {
  const { world, playerFactionId } = session;
  session.fieldDefense = true;
  session.fieldBattlesForAll = true;
  world.economy = createEconomy(world, [playerFactionId]);
  world.lives = createOfficerLives(world, playerFactionId);
  applyLayoutV2(world);
  establishMazeCity(world);
  world.courts = createCourts(world);
}
