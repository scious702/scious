// Game controller: owns the running session and the UI's own state (selection,
// queued screens, battle in progress). Screens read from it and call its
// actions; it never touches the DOM.
import {
  readBattleCommitment,
  readGraphicsSave,
  writeBattleCommitment,
  writeGraphicsSave,
} from '../graphics/battle-commitment-storage.ts';
import { buildStrategicReactions, type StrategicReaction } from '../graphics/strategic-reactions.ts';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  buildHumanPlayView,
  buildHumanPublicDevelopments,
  campaignIdForWorld,
  createHumanScenarioWorld,
  decodeHumanSessionSave,
  endHumanPlayerPhase,
  executeHumanCommand,
  humanDefenseSetup,
  humanFieldBattleSetup,
  listHumanLegalCommands,
  resolveHumanDefense,
  serializeRegionalWorldState,
} from '../regional/index.ts';
import type {
  ClashTactic,
  FactionId,
  GrandStrategy,
  HumanBattleContact,
  HumanCommandResult,
  HumanLegalCommand,
  HumanPlaySession,
  HumanPlayView,
  HumanPublicDevelopment,
  HumanScenarioId,
  FieldBattleOrders,
  FieldBattleSetup,
  HumanAdvanceResult,
  TerritoryId,
} from '../regional/index.ts';
import { describeResult, factionName } from './text.ts';
import type { MissionReport } from '../delegation/campaign.ts';
import type { ArmyPlan } from '../arena/roster.ts';
import {
  BETRAYAL_INFAMY, CAPTIVE_RELEASE_INFAMY, COURT_OFFICES, FORTIFY_DEFENSE_BONUS, JOINT_WAR_ROUNDS, NATIONAL_EDICTS, SABOTAGE_DEFENSE_PENALTY, SABOTAGE_ROUNDS, SABOTAGE_UNREST, TAX_NAME, TERRITORY_FOCUSES, TRUCE_ROUNDS, abandonHumanRebellion, answerDiplomaticOffer, answerTributeDemand, appeaseHumanRebellion, appointHumanCourtOffice, pendingDiplomaticOffers, pendingHumanRebellions, pendingTributeDemands, appointFrontCommander, enableFullCampaign, OPENING_GRACE_ROUNDS, breakHumanAlliance, defaultFieldPlan, demandHumanTribute, payHumanTribute, proposeHumanAlliance, requestHumanAllyAid, requestHumanJointWar, sendHumanAllyAid, TRIBUTE_AMOUNT, TRIBUTE_ROUNDS, dismissFrontCommander, couriersOnTheRoad, markCourierRead, unreadCourierReports, delegateFieldBattle, officerLife, developHumanTerritory, fortifyHumanTerritory, sabotageHumanTerritory, setHumanEdict, setHumanTerritoryFocus, syncHumanEmpireScale, reinforceHumanForce, hireHumanMercenaries, sendHumanGift, holdHumanFeast, reliefHumanTerritory, rationHumanForce, sellHumanFood, proposeHumanTruce, setHumanTax, recruitCaptiveOfficer, ransomCaptiveOfficer, releaseCaptiveOfficer, recruitHumanWanderingHero, scoutHumanWanderingHeroes, checkFactionStoryUnlock, resolveFactionStoryChoice, maybeTriggerCourtEvent, resolveCourtEventChoice, resolveHumanRebellionBattle, type CaptiveOfficer, type CourtEventOutcome, type CourtOfficeId, type DiplomaticOffer, type NationalEdictId, type PendingCourtEvent, type PendingRebellion, type StoryActNumber, type StoryChoiceOutcome, type TaxLevel, type TerritoryFocusId,
} from '../regional/index.ts';
import type { FrontAction } from '../regional/index.ts';
import { CAMPAIGN_FACTION_CONTENT } from '../regional/campaign-content.ts';
import { isTutorialDone, markTutorialDone, TUTORIAL_STEPS } from './tutorial.ts';

const FRONT_VERB = { ATTACK: '공격', REST: '휴식', SCOUT: '정찰', HOLD: '대기' } as const;
const frontSummary = (session: HumanPlaySession, actions: FrontAction[]): string => actions.length === 0 ? '' :
  `전선 사령관: ${actions.map(a => `${commanderLabel(session, a.forceId)} ${FRONT_VERB[a.kind]}${a.targetTerritoryId ? `(${session.world.territories[a.targetTerritoryId]?.name.split(' · ').at(-1)})` : ''} — ${a.reason}`).join(', ')}. `;

const commanderLabel = (session: HumanPlaySession, forceId: string): string => {
  const f = session.world.forces[forceId];
  return f ? (CAMPAIGN_FACTION_CONTENT[f.factionId]?.commanders[f.commanderId]?.name ?? f.commanderId) : forceId;
};

const statecraftError = (e: unknown): string => {
  const m = e instanceof Error ? e.message : String(e);
  if (/not enough gold/.test(m)) return '금이 모자랍니다.';
  if (/not enough food/.test(m)) return '식량이 모자랍니다.';
  if (/already relieved/.test(m)) return '이 영지는 이번 라운드에 이미 구호했습니다.';
  if (/already rationed/.test(m)) return '이 부대는 이미 특식을 지급받았습니다.';
  if (/already sold food/.test(m)) return '이번 라운드에는 이미 잉여 식량을 판매했습니다.';
  if (/already scouted heroes/.test(m)) return '이번 라운드에는 이미 재야 인재를 탐색했습니다.';
  if (/hero already recruited/.test(m)) return '이미 등용된 영웅입니다.';
  if (/hero not visiting/.test(m)) return '현재 방문 중인 영웅이 아닙니다.';
  if (/too restless/.test(m)) return '민심이 들끓는 영지에는 투자할 수 없습니다.';
  if (/already developed/.test(m)) return '이 영지는 이번 라운드에 이미 투자했습니다.';
  if (/fully developed/.test(m)) return '더 개발할 수 없습니다.';
  if (/already fortified/.test(m)) return '이 영지는 이번 라운드에 이미 축성했습니다.';
  if (/fully fortified/.test(m)) return '성벽 축성이 이미 최대 단계입니다.';
  if (/cannot fortify/.test(m)) return '교전 중인 전선 영지에는 축성할 수 없습니다.';
  if (/already sabotaged/.test(m)) return '이번 라운드에는 이미 첩보 공작을 벌였습니다.';
  if (/sabotage target must border/.test(m)) return '아군 영지와 접경한 적 영지에서만 첩보 공작을 벌일 수 있습니다.';
  if (/cannot sabotage peace partner/.test(m)) return '동맹이나 휴전 중인 세력에는 공작을 벌일 수 없습니다.';
  if (/cannot reinforce/.test(m)) return '전선이 아닌 자기 영지에서, 라운드마다 한 번 보충할 수 있습니다.';
  if (/no mercenaries/.test(m)) return '이번 라운드에는 용병을 더 구할 수 없습니다.';
  if (/goodwill already full/.test(m)) return '호의가 이미 가득합니다. 휴전을 제안해 보세요.';
  if (/already feasted/.test(m)) return '이 영지는 이번 라운드에 이미 잔치를 열었습니다.';
  if (/already allied/.test(m)) return '이미 동맹입니다.';
  if (/already demanded/.test(m)) return '이번 라운드에는 이미 요구했습니다.';
  if (/already at truce/.test(m)) return '이미 휴전 중입니다.';
  if (/aid on cooldown/.test(m)) return '이 동맹국에는 아직 다시 원조를 요청할 수 없습니다.';
  if (/ally is at peace with target/.test(m)) return '동맹국이 그 세력과 이미 평화 관계라 공격할 수 없습니다.';
  if (/invalid joint war target/.test(m)) return '공동 공세 표적을 고를 수 없습니다.';
  if (/no such captive/.test(m)) return '이미 처리된 포로입니다.';
  if (/no such rebellion/.test(m)) return '이미 처리된 반란입니다.';
  if (/own phase/.test(m)) return '내 차례에만 할 수 있습니다.';
  return m;
};

const SAVE_KEY = 'regional-control-graphics-v1';
const BATTLE_COMMITMENT_KEY = 'regional-control-graphics-v1-battle-commitment';

/** A finished battle shown to the player before returning to the map. */
export interface BattleReport {
  territoryId: TerritoryId;
  perspective: 'attack' | 'defense';
  ownFactionId: FactionId;
  ownForceId: string;
  ownCommanderId?: string;
  ownStrengthBefore: number;
  ownStrengthAfter: number;
  opponentFactionId: FactionId;
  opponentEstimate?: {
    forceId: string;
    commanderId?: string;
    strength: number;
    freshness: 'CURRENT' | 'RECENT' | 'STALE';
  };
  opponentEstimateAfter?: { strength: number; status: 'ready' | 'routed' | 'destroyed' };
  result: 'win' | 'loss' | 'unopposed';
  headline: string;
  round: number;
  commandBudgetAfter?: number;
  activeFrontDepthAfter?: number | null;
  territoryOwnerAfter?: FactionId;
  /** Field battles: who was wounded, who earned merit (names resolved). */
  aftermath?: { draw: boolean; wounded: string[]; leaderWounded: string | null; merit: { name: string; points: number }[]; seconds: number };
  /** Enemy officer captured in this battle, if any. */
  capturedOfficer?: { id: string; name: string; originFactionId: FactionId };
}

/** A field battle the player is about to fight: their own attack, or a defense against an enemy attack. */
export type FieldBattle =
  | { kind: 'attack'; command: HumanLegalCommand; setup: FieldBattleSetup }
  | { kind: 'defense'; setup: FieldBattleSetup; before: HumanPlayView };

export type MapFlashKind = 'scout' | 'front' | 'capture' | 'hold' | 'move' | 'withdraw';
export interface MapFlash { territoryId: TerritoryId; kind: MapFlashKind; label: string }

export type Modal = 'menu' | 'factions' | 'chronicle' | 'pick-player' | 'statecraft' | 'general-report' | 'victory' | 'tribute' | 'court-event' | 'rebellion' | 'prologue' | 'story-chapter' | 'help' | null;

interface SaveFile {
  format: 'regional-control-graphics-v1' | 'regional-control-graphics-v2';
  campaignId?: HumanPlaySession['world']['campaignId'];
  scenarioId: HumanScenarioId;
  playerFactionId: FactionId;
  rotateFactionOrderEachRound: boolean;
  world: string;
  seenMomentIds?: string[];
}

interface BattleCommitmentFile extends Omit<SaveFile, 'format'> {
  format: 'regional-control-graphics-battle-v1' | 'regional-control-graphics-battle-v2';
  forceId: string;
  targetTerritoryId: TerritoryId;
  attackerStrategy?: GrandStrategy;
  attackerTactics: ClashTactic[];
  encounterAcknowledged: boolean;
}

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);

export class Game {
  session: HumanPlaySession | null = null;
  scenarioId: HumanScenarioId = 'western_campaign';
  selectedForceId: string | null = null;
  selectedTerritoryId: TerritoryId | null = null;
  lastDevelopments: HumanPublicDevelopment[] = [];
  battleReports: BattleReport[] = [];
  reactions: StrategicReaction[] = [];
  seenReactionIds = new Set<string>();
  pendingAttack: HumanLegalCommand | null = null;
  field: FieldBattle | null = null;
  /** Set by the app: opens the battle screen for a field battle. */
  onField: ((field: FieldBattle) => void) | null = null;
  /** Set by the app: launches the opening internal rebellion combat tutorial on first campaign start. */
  onOpeningTutorial: ((factionId: FactionId) => void) | null = null;
  /** Set by the app: launches a playable Grand Battle to crush a campaign rebellion. */
  onRebellionBattle: ((rebellion: PendingRebellion) => void) | null = null;
  recruitingForceId: string | null = null;
  message = '지도를 보고 부대를 선택하세요.';
  winnerDismissed = false;
  modal: Modal = null;
  /** Raw save waiting for the player to choose which faction to play. */
  pendingRawSave: { raw: string; factionIds: FactionId[] } | null = null;
  mapFlash: MapFlash | null = null;
  /** Territory the map camera should move to on the next draw. */
  focusTerritoryId: TerritoryId | null = null;
  /** What the middle of the command panel shows when a force is selected. */
  centerTab: 'territory' | 'officer' = 'territory';
  /** Active tab inside the statecraft modal. */
  statecraftTab: 'domestic' | 'diplomacy' | 'officers' = 'domestic';
  /** Selected enemy target per ally inside the diplomacy tab for joint war calls. */
  jointWarTargets: Record<string, FactionId> = {};
  /** Whether the floating left force dock is open on the strategy map. */
  showForcesDock = false;
  /** Active step of the interactive NPC commander tutorial, or null when finished/hidden. */
  tutorialStep: number | null = null;
  /** Epilogue reaction shown right after resolving a court dilemma event. */
  courtEventOutcome: CourtEventOutcome | null = null;
  /** Epilogue reaction shown right after resolving an Act 2 / Act 3 faction story chapter. */
  storyOutcome: StoryChoiceOutcome | null = null;
  /** Round in which the player dismissed the bottom-left commander whisper. */
  whisperDismissedRound = -1;
  busy = false;

  private queuedFlash: MapFlash | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onChange: () => void) {}

  // ---- reading ----

  get view(): HumanPlayView { return buildHumanPlayView(this.session!); }
  get legal(): HumanLegalCommand[] { return this.session ? listHumanLegalCommands(this.session) : []; }
  get battleLocked(): boolean { return Boolean(this.session?.pendingBattleContact || this.session?.pendingDefense); }
  get hasSave(): boolean {
    try { return Boolean(localStorage.getItem(SAVE_KEY)); } catch { return false; }
  }

  // ---- campaign ----

  begin(scenarioId: HumanScenarioId, playerFactionId: FactionId, seed: number): void {
    this.resetUiState();
    this.clearBattleCommitment();
    this.scenarioId = scenarioId;
    this.session = {
      world: createHumanScenarioWorld(scenarioId, seed),
      playerFactionId,
      rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
      scenarioId,
      fieldDefense: true,
      fieldBattlesForAll: true,
    };
    enableFullCampaign(this.session);
    const before = this.view;
    const opening = advanceToPlayerPhase(this.session);
    this.absorbDevelopments(opening.publicDevelopments, before);
    this.awaitDefense(opening, before);
    this.message = opening.aiPhasesResolved > 0
      ? `전쟁이 시작되었습니다. 첫 차례 전에 다른 세력 ${opening.aiPhasesResolved}곳이 움직였습니다.`
      : '전쟁이 시작되었습니다. 지도를 보고 첫 명령을 정하세요.';
    this.message += ` 처음 ${OPENING_GRACE_ROUNDS}라운드 동안은 이웃 나라들이 먼저 치지 않습니다. 우리가 먼저 치면 그 나라는 바로 반격해 옵니다.`;
    // Open on our own land.
    this.focusTerritoryId = Object.values(this.session.world.territories).find(t => t.ownerFactionId === playerFactionId)?.id ?? null;
    // Show the faction's Chapter 1 opening prologue when entering the strategy map.
    if (scenarioId === 'western_campaign') {
      this.modal = 'prologue';
    }
    // Every new campaign opens directly with the internal rebellion battle tutorial, then transitions to the strategy map!
    if (!isTutorialDone()) {
      this.tutorialStep = 0;
    }
    this.onOpeningTutorial?.(playerFactionId);
    this.onChange();
  }

  quitToSetup(): void {
    if (this.battleLocked) return;
    this.clearBattleCommitment();
    this.resetUiState();
    this.session = null;
    this.message = '지도를 보고 부대를 선택하세요.';
    this.onChange();
  }

  // ---- selection ----

  selectForce(forceId: string): void {
    const force = this.view.ownForces.find(f => f.id === forceId);
    if (!force) return;
    this.selectedForceId = forceId;
    this.selectedTerritoryId = force.territoryId;
    this.recruitingForceId = null;
    this.showForcesDock = true;
    this.centerTab = 'officer';
    this.onChange();
  }

  selectTerritory(territoryId: TerritoryId): void {
    if (!this.session) return;
    this.selectedTerritoryId = territoryId;
    this.centerTab = 'territory';
    // Only pair a force that can actually act on this territory or is standing on it.
    // Unreachable territories show info only (no stray attack/scout buttons!).
    const currentCanAct = this.selectedForceId
      && this.legal.some(c => c.forceId === this.selectedForceId && c.targetTerritoryId === territoryId);
    if (!currentCanAct) {
      const actor = this.legal.find(c => c.targetTerritoryId === territoryId);
      if (actor) {
        this.selectedForceId = actor.forceId;
      } else {
        const here = this.view.ownForces.filter(f => f.territoryId === territoryId);
        const ready = here.filter(f => this.legal.some(c => c.forceId === f.id));
        this.selectedForceId = (ready[0] ?? here[0])?.id ?? null;
      }
    }
    this.onChange();
  }

  toggleForcesDock(): void {
    this.showForcesDock = !this.showForcesDock;
    if (!this.showForcesDock && this.selectedForceId && !this.selectedTerritoryId) {
      this.selectedForceId = null;
    }
    this.onChange();
  }

  clearSelection(): void {
    this.selectedForceId = null;
    this.selectedTerritoryId = null;
    this.recruitingForceId = null;
    this.showForcesDock = false;
    this.onChange();
  }

  setModal(modal: Modal, tab?: 'domestic' | 'diplomacy' | 'officers'): void {
    this.modal = modal;
    if (tab) this.statecraftTab = tab;
    this.onChange();
  }

  setStatecraftTab(tab: 'domestic' | 'diplomacy' | 'officers'): void {
    this.statecraftTab = tab;
    this.onChange();
  }

  // ---- officers ----

  /** The last report of an officer who was handed a battle, until the player closes it. */
  generalReport: { commanderId: string; report: MissionReport; late?: number } | null = null;

  canDelegate(setup: FieldBattleSetup): boolean {
    return Boolean(this.session && officerLife(this.session.world, this.session.playerFactionId, setup.forceCommanderId));
  }

  delegateOrders(setup: FieldBattleSetup, plan: ArmyPlan[], autonomy: 'strict' | 'limited' | 'full'): FieldBattleOrders {
    return delegateFieldBattle(this.session!.world, this.session!.playerFactionId, setup, plan, autonomy);
  }

  /** After a battle settles: if an officer was handed it, their report opens. */
  private takeGeneralReport(): void {
    const r = this.session?.lastGeneralReport;
    if (!r) {
      // Sent from afar: the rider is on the road.
      const road = this.session ? couriersOnTheRoad(this.session).filter(c => c.arriveRound > this.session!.world.round) : [];
      const latest = road.at(-1);
      if (latest && this.session) {
        const name = this.session.world.territories[latest.territoryId]?.name.split(' · ').at(-1) ?? '';
        this.message += ` 맡긴 장군의 전령이 ${name}에서 출발했습니다. R${latest.arriveRound}쯤 도착합니다.`;
      }
      return;
    }
    this.session!.lastGeneralReport = undefined;
    markCourierRead(this.session!, r.courier);
    this.generalReport = r;
    this.modal = 'general-report';
  }

  /** Opens the next report a rider brought to court, if any. Returns true when it did. */
  openNextCourier(): boolean {
    if (!this.session) return false;
    const next = unreadCourierReports(this.session)[0];
    if (!next) return false;
    markCourierRead(this.session, next);
    this.generalReport = { commanderId: next.commanderId, report: next.report, late: next.arriveRound - next.sentRound };
    this.modal = 'general-report';
    return true;
  }

  closeModal(): void {
    if (this.modal === 'rebellion') {
      this.setModal(null);
      return;
    }
    if (this.modal === 'story-chapter') {
      this.storyOutcome = null;
      if (this.pendingCourtEvent) { this.modal = 'court-event'; this.onChange(); return; }
      if (this.envoyCount > 0) { this.modal = 'tribute'; this.onChange(); return; }
      this.setModal(null);
      return;
    }
    if (this.modal === 'court-event') {
      this.courtEventOutcome = null;
      if (this.pendingRebellions.length > 0) { this.modal = 'rebellion'; this.onChange(); return; }
      if (this.envoyCount > 0 && !this.pendingCourtEvent) { this.modal = 'tribute'; this.onChange(); return; }
      this.setModal(null);
      return;
    }
    if (this.modal === 'general-report' && this.openNextCourier()) { this.onChange(); return; }
    if (this.modal === 'general-report' && this.pendingRebellions.length > 0) { this.modal = 'rebellion'; this.onChange(); return; }
    if (this.modal === 'general-report' && this.pendingCourtEvent) { this.modal = 'court-event'; this.onChange(); return; }
    if (this.modal === 'general-report' && this.envoyCount > 0) { this.modal = 'tribute'; this.onChange(); return; }
    this.setModal(null);
  }

  // ---- tutorial, court events & NPC whispers ----

  get pendingCourtEvent(): PendingCourtEvent | null {
    return this.session?.world.economy?.pendingCourtEvent ?? null;
  }

  get pendingStoryAct(): { factionId: FactionId; act: StoryActNumber } | null {
    const p = this.session?.world.economy?.pendingStoryAct;
    return p && p.factionId === this.session?.playerFactionId ? p : null;
  }

  chooseStoryChoice(choiceId: 'a' | 'b'): void {
    if (!this.session || this.battleLocked) return;
    const pending = this.pendingStoryAct;
    if (!pending) return;
    try {
      const outcome = resolveFactionStoryChoice(this.session.world, pending.factionId, pending.act, choiceId);
      this.storyOutcome = outcome;
      this.message = `${outcome.chapterTitle}: ${outcome.summary}`;
    } catch (e) {
      this.message = statecraftError(e);
    }
    this.onChange();
  }

  startTutorial(): void {
    this.modal = null;
    this.tutorialStep = 0;
    this.onChange();
  }

  nextTutorialStep(): void {
    if (this.tutorialStep === null) return;
    const next = this.tutorialStep + 1;
    if (next >= TUTORIAL_STEPS.length) {
      this.tutorialStep = null;
      markTutorialDone();
      this.message = '브리핑을 마쳤습니다. 지도의 영지나 부대를 눌러 명령을 내려 보십시오.';
    } else {
      this.tutorialStep = next;
      // Step 2: open forces dock and focus on an owned territory so the player sees how it works
      if (next === 1 && this.session) {
        this.showForcesDock = true;
        const firstForce = this.view.ownForces[0];
        if (firstForce) {
          this.selectedForceId = firstForce.id;
          this.selectedTerritoryId = firstForce.territoryId;
          this.focusTerritoryId = firstForce.territoryId;
        }
      }
    }
    this.onChange();
  }

  prevTutorialStep(): void {
    if (this.tutorialStep === null || this.tutorialStep <= 0) return;
    this.tutorialStep -= 1;
    this.onChange();
  }

  skipTutorial(): void {
    this.tutorialStep = null;
    markTutorialDone();
    this.onChange();
  }

  dismissWhisper(): void {
    if (!this.session) return;
    this.whisperDismissedRound = this.session.world.round;
    this.onChange();
  }

  chooseCourtEvent(choiceId: string): void {
    if (!this.session || this.battleLocked) return;
    try {
      const outcome = resolveCourtEventChoice(this.session.world, this.session.playerFactionId, choiceId);
      this.courtEventOutcome = outcome;
      this.message = `${outcome.eventTitle}: ${outcome.summary}`;
      this.modal = 'court-event';
    } catch (error) {
      this.message = statecraftError(error);
    }
    this.onChange();
  }

  dismissCourtOutcome(): void {
    this.courtEventOutcome = null;
    if (this.pendingRebellions.length > 0) {
      this.modal = 'rebellion';
    } else if (this.envoyCount > 0) {
      this.modal = 'tribute';
    } else {
      this.modal = null;
    }
    this.onChange();
  }

  /** Active rebellions in player-owned territories waiting for suppression, appeasement, or abandonment. */
  get pendingRebellions(): PendingRebellion[] {
    return this.session?.world.economy ? pendingHumanRebellions(this.session) : [];
  }

  /** Called when the opening internal rebellion tutorial finishes or is skipped. */
  completeOpeningRebellion(won: boolean): void {
    if (!this.session) return;
    if (won && this.session.world.economy) {
      const cap = Object.values(this.session.world.territories).find(t => t.ownerFactionId === this.session!.playerFactionId);
      if (cap && this.session.world.economy.territories[cap.id]) {
        this.session.world.economy.territories[cap.id].unrest = 5;
      }
      this.message = '내부 반란군을 격파하고 수도를 안정시켰습니다! 이제 전략 지도에서 첫 명령을 내려 보십시오.';
    } else {
      this.message = '전략 지도로 이동했습니다. 점령한 영지를 방치하면 반란이 일어나니 치안을 잘 다스리십시오.';
    }
    this.onChange();
  }

  startRebellionBattle(rebellionId: string): void {
    if (!this.session || this.battleLocked) return;
    const reb = this.pendingRebellions.find(r => r.id === rebellionId);
    if (!reb) return;
    this.modal = null;
    this.onRebellionBattle?.(reb);
    this.onChange();
  }

  finishRebellionBattle(rebellionId: string, forceId: string | undefined, won: boolean, playerLossRate: number): void {
    if (!this.session) return;
    try {
      const res = resolveHumanRebellionBattle(this.session, rebellionId, won, playerLossRate, forceId);
      const place = this.session.world.territories[res.territoryId]?.name.split(' · ').at(-1) ?? res.territoryId;
      this.focusTerritoryId = res.territoryId;
      this.selectedTerritoryId = res.territoryId;
      if (res.won) {
        this.message = `${place}의 반란을 진압했습니다! 통치가 안정되고 반란군 군자금 +${res.goldReward}금을 노획했습니다.`;
      } else if (res.defectedTo) {
        this.message = `${place} 반란 진압에 실패해 영지가 ${factionName(res.defectedTo)} 측으로 넘어갔습니다!`;
      } else {
        this.message = `${place} 반란 진압에 실패했습니다. 영지가 크게 황폐화되었습니다.`;
      }
      if (this.pendingRebellions.length > 0) this.modal = 'rebellion';
    } catch (error) {
      this.message = statecraftError(error);
    }
    this.onChange();
  }

  appeasePendingRebellion(rebellionId: string): void {
    this.statecraft(() => {
      const res = appeaseHumanRebellion(this.session!, rebellionId);
      const place = this.session!.world.territories[res.territoryId]?.name.split(' · ').at(-1) ?? res.territoryId;
      return `${place} 반란군에 군자금과 식량을 풀어 회유했습니다. 영지 민심이 가라앉습니다.`;
    });
    if (this.pendingRebellions.length === 0 && this.modal === 'rebellion') this.setModal(null);
  }

  abandonPendingRebellion(rebellionId: string): void {
    this.statecraft(() => {
      const res = abandonHumanRebellion(this.session!, rebellionId);
      const place = this.session!.world.territories[res.territoryId]?.name.split(' · ').at(-1) ?? res.territoryId;
      this.focusTerritoryId = res.territoryId;
      return res.defectedTo
        ? `${place} 진압을 포기했습니다. 점령지가 ${factionName(res.defectedTo)}(으)로 이탈했습니다!`
        : `${place} 진압을 포기했습니다. 영지 개발이 파괴되고 치안이 무너졌습니다.`;
    });
    if (this.pendingRebellions.length === 0 && this.modal === 'rebellion') this.setModal(null);
  }

  appoint(forceId: string, autonomy: 'limited' | 'full' | null): void {
    if (!this.session || this.battleLocked) return;
    try {
      if (autonomy) appointFrontCommander(this.session, forceId, autonomy);
      else dismissFrontCommander(this.session, forceId);
      const name = commanderLabel(this.session, forceId);
      this.message = autonomy
        ? `${name}을(를) 전선 사령관으로 임명했습니다. 턴을 마칠 때 남은 명령력으로 스스로 움직입니다.`
        : `${name}의 전선 사령관 임명을 거두었습니다.`;
    } catch (e) { this.message = statecraftError(e); }
    this.onChange();
  }

  // ---- statecraft ----

  private statecraft(fn: () => string): void {
    if (!this.session || this.battleLocked) return;
    try { this.message = fn(); } catch (e) { this.message = statecraftError(e); }
    this.onChange();
  }

  setTax(level: TaxLevel): void {
    this.statecraft(() => { setHumanTax(this.session!, level); return `세율을 ${TAX_NAME[level]}(으)로 정했습니다. 다음 라운드부터 걷힙니다.`; });
  }

  setEdict(edictId: NationalEdictId): void {
    this.statecraft(() => {
      const e = setHumanEdict(this.session!, edictId);
      const m = NATIONAL_EDICTS[e.id];
      return `국책 「${m.glyph} ${m.name}」을(를) 선포했습니다 (R${e.untilRound}까지 · ${m.summary}).`;
    });
  }

  appointCourtOffice(office: CourtOfficeId, officerId: string | null): void {
    this.statecraft(() => {
      appointHumanCourtOffice(this.session!, office, officerId);
      const meta = COURT_OFFICES[office];
      return officerId
        ? `${meta.glyph} ${meta.name} 직책에 인물을 임명했습니다.`
        : `${meta.glyph} ${meta.name} 직책을 비웠습니다.`;
    });
  }

  setTerritoryFocus(territoryId: TerritoryId, focus: TerritoryFocusId | null): void {
    this.statecraft(() => {
      setHumanTerritoryFocus(this.session!, territoryId, focus);
      const place = this.session!.world.territories[territoryId]?.name.split(' · ').at(-1) ?? '';
      return focus
        ? `${place}의 특화를 「${TERRITORY_FOCUSES[focus].glyph} ${TERRITORY_FOCUSES[focus].name}」(으)로 지정했습니다.`
        : `${place}의 특화를 해제했습니다.`;
    });
  }

  recruitWanderingHero(heroId: string): void {
    this.statecraft(() => {
      const hero = recruitHumanWanderingHero(this.session!, heroId);
      return `★ ${hero.name}(${hero.epithet})을(를) 영입했습니다! “${hero.recruitQuote}” — 궁정 3직책과 야전 참모진에 바로 배치할 수 있습니다.`;
    });
  }

  scoutWanderingHeroes(): void {
    this.statecraft(() => {
      const list = scoutHumanWanderingHeroes(this.session!);
      return list.length > 0
        ? `새로운 재야 인재 ${list.length}명의 소식을 찾아냈습니다.`
        : '더 이상 찾아낼 재야 영웅이 남아 있지 않습니다.';
    });
  }

  develop(territoryId: TerritoryId): void {
    this.statecraft(() => {
      const level = developHumanTerritory(this.session!, territoryId);
      return `${this.session!.world.territories[territoryId].name.split(' · ').at(-1)}에 투자했습니다. 개발 ${level}단계.`;
    });
  }

  fortify(territoryId: TerritoryId): void {
    this.statecraft(() => {
      const level = fortifyHumanTerritory(this.session!, territoryId);
      const bonus = Math.round(level * FORTIFY_DEFENSE_BONUS * 100);
      return `${this.session!.world.territories[territoryId].name.split(' · ').at(-1)}의 성벽을 보강했습니다. 축성 ${level}단계 (방어 +${bonus}%).`;
    });
  }

  sabotage(territoryId: TerritoryId): void {
    this.statecraft(() => {
      const res = sabotageHumanTerritory(this.session!, territoryId);
      const name = this.session!.world.territories[territoryId].name.split(' · ').at(-1);
      const pen = Math.round(SABOTAGE_DEFENSE_PENALTY * 100);
      return `${name}에 첩자를 침투시켰습니다! 민심 +${SABOTAGE_UNREST} (현재 ${res.unrestAfter}), ${SABOTAGE_ROUNDS}라운드 방어 -${pen}% · 적 부대 ${res.observedForces}개 확인.`;
    });
  }

  reinforce(forceId: string): void {
    this.statecraft(() => `${reinforceHumanForce(this.session!, forceId)}명을 보충했습니다.`);
  }

  hire(forceId: string): void {
    this.statecraft(() => `용병 ${hireHumanMercenaries(this.session!, forceId)}명을 고용해 부대를 채웠습니다.`);
  }

  gift(factionId: FactionId): void {
    this.statecraft(() => `${factionName(factionId)}에 선물을 보냈습니다. 호의 ${sendHumanGift(this.session!, factionId)}/3.`);
  }

  feast(territoryId: TerritoryId): void {
    this.statecraft(() => {
      const pacified = holdHumanFeast(this.session!, territoryId);
      const place = this.session!.world.territories[territoryId].name.split(' · ').at(-1);
      return pacified
        ? `${place}에서 잔치를 열었습니다. 점령지 통치가 완전히 안정되었습니다!`
        : `${place}에서 잔치를 열었습니다. 민심이 가라앉습니다.`;
    });
  }

  relief(territoryId: TerritoryId): void {
    this.statecraft(() => {
      const pacified = reliefHumanTerritory(this.session!, territoryId);
      const place = this.session!.world.territories[territoryId].name.split(' · ').at(-1);
      return pacified
        ? `${place}에 구호 식량을 풀었습니다. 점령지 통치가 완전히 안정되었습니다!`
        : `${place}에 구호 식량을 풀었습니다. 민심이 안정됩니다.`;
    });
  }

  ration(forceId: string): void {
    this.statecraft(() => {
      rationHumanForce(this.session!, forceId);
      return `${commanderLabel(this.session!, forceId)} 부대에 특식을 지급했습니다. 이번 라운드 전투력이 10% 오릅니다.`;
    });
  }

  sellFood(): void {
    this.statecraft(() => {
      const { food, gold } = sellHumanFood(this.session!);
      return `잉여 식량 ${food}을(를) 팔아 금 ${gold}을(를) 확보했습니다.`;
    });
  }

  diplomacy(kind: 'ally' | 'break' | 'demand' | 'pay', factionId: FactionId): void {
    const name = factionName(factionId);
    this.statecraft(() => {
      if (kind === 'ally') return proposeHumanAlliance(this.session!, factionId)
        ? `${name}과(와) 동맹을 맺었습니다. 서로 공격하지 않고, 그들이 가진 땅 주변을 함께 봅니다.`
        : `${name}이(가) 동맹을 거절했습니다. 호의가 더 필요하거나, 아직 우리가 필요하지 않다고 봅니다.`;
      if (kind === 'break') { breakHumanAlliance(this.session!, factionId); return `${name}과(와)의 동맹을 깼습니다. 배신자 낙인(${BETRAYAL_INFAMY}라운드)이 찍혀 당분간 새 동맹을 맺기 어렵습니다.`; }
      if (kind === 'demand') return demandHumanTribute(this.session!, factionId)
        ? `${name}이(가) 조공을 바치기로 했습니다. ${TRIBUTE_ROUNDS}라운드 동안 매 라운드 금 ${TRIBUTE_AMOUNT}, 그동안 서로 공격하지 않습니다.`
        : `${name}이(가) 조공 요구를 거절했습니다. 그들의 호의도 사라졌습니다.`;
      payHumanTribute(this.session!, factionId);
      return `${name}에 조공을 바치기로 했습니다. ${TRIBUTE_ROUNDS}라운드 동안 매 라운드 금 ${TRIBUTE_AMOUNT}, 그동안 서로 공격하지 않습니다.`;
    });
  }

  requestJointWar(allyId: FactionId, targetId: FactionId): void {
    this.statecraft(() => {
      requestHumanJointWar(this.session!, allyId, targetId);
      return `동맹 ${factionName(allyId)}이(가) ${JOINT_WAR_ROUNDS}라운드 동안 ${factionName(targetId)}을(를) 향해 공동 공세를 펼칩니다!`;
    });
  }

  requestAllyAid(allyId: FactionId, resource: 'gold' | 'food'): void {
    const label = resource === 'gold' ? '금' : '식량';
    this.statecraft(() => {
      const got = requestHumanAllyAid(this.session!, allyId, resource);
      return got > 0
        ? `동맹 ${factionName(allyId)}에서 ${label} ${got}을(를) 지원받았습니다.`
        : `동맹 ${factionName(allyId)}의 ${label} 여유가 부족해 원조를 거절했습니다.`;
    });
  }

  sendAllyAid(allyId: FactionId, resource: 'gold' | 'food'): void {
    const label = resource === 'gold' ? '금' : '식량';
    this.statecraft(() => {
      const sent = sendHumanAllyAid(this.session!, allyId, resource);
      return `동맹 ${factionName(allyId)}에 ${label} ${sent}을(를) 원조했습니다. 결속과 호의가 깊어집니다.`;
    });
  }

  /** AI realms that asked for tribute this round and still wait for an answer. */
  get tributeDemands(): FactionId[] { return this.session && this.session.world.economy ? pendingTributeDemands(this.session) : []; }

  /** Proactive peace, alliance, and joint-war offers waiting for the player. */
  get diplomaticOffers(): DiplomaticOffer[] { return this.session && this.session.world.economy ? pendingDiplomaticOffers(this.session) : []; }

  /** Captured enemy officers currently held by the player. */
  get captives(): CaptiveOfficer[] { return this.session?.world.economy?.captives ?? []; }

  handleCaptive(captiveId: string, action: 'recruit' | 'ransom' | 'release'): void {
    this.statecraft(() => {
      if (action === 'recruit') {
        const cap = recruitCaptiveOfficer(this.session!, captiveId);
        return `${factionName(cap.originFactionId)} 출신 장수 ${cap.officer.name}을(를) 등용했습니다! 이제 야전 참모로 기용할 수 있습니다.`;
      }
      if (action === 'ransom') {
        const { captive, goldReceived } = ransomCaptiveOfficer(this.session!, captiveId);
        return `${captive.officer.name}의 몸값으로 금 ${goldReceived}을(를) 받아냈습니다.`;
      }
      const { captive, goodwillAfter, infamyAfter } = releaseCaptiveOfficer(this.session!, captiveId);
      const infamyNote = infamyAfter > 0 ? ` · 배신자 낙인 ${infamyAfter}R 남음` : ` · 배신자 낙인 ${CAPTIVE_RELEASE_INFAMY} 경감`;
      return `${captive.officer.name}을(를) 조건 없이 석방했습니다. ${factionName(captive.originFactionId)} 호의 ${goodwillAfter}/3${infamyNote}.`;
    });
  }

  /** Total unanswered diplomatic inbox items (demands + offers). */
  get envoyCount(): number { return this.tributeDemands.length + this.diplomaticOffers.length; }

  answerDemand(from: FactionId, pay: boolean): void {
    const name = factionName(from);
    this.statecraft(() => {
      answerTributeDemand(this.session!, from, pay);
      return pay
        ? `${name}에 조공을 바치기로 했습니다. ${TRIBUTE_ROUNDS}라운드 동안 매 라운드 금 ${TRIBUTE_AMOUNT}, 그동안 서로 공격하지 않습니다.`
        : `${name}의 요구를 거절했습니다. 그들은 이 일을 잊지 않을 것입니다.`;
    });
    if (this.envoyCount === 0 && this.modal === 'tribute') this.setModal(null);
  }

  answerOffer(offerId: string, accept: boolean): void {
    this.statecraft(() => {
      const o = answerDiplomaticOffer(this.session!, offerId, accept);
      const name = factionName(o.from);
      if (!accept) return `${name}의 제안을 정중히 거절했습니다.`;
      if (o.kind === 'peace_offer') return `${name}의 강화를 받아들였습니다. 배상금 ${o.gold ?? 0}을(를) 받고 ${TRUCE_ROUNDS}라운드 휴전합니다.`;
      if (o.kind === 'alliance_offer') return `${name}과(와) 동맹을 맺었습니다!`;
      return `동맹 ${name}의 공동 참전 요청에 응했습니다. 군자금 ${o.gold ?? 0}을(를) 받았습니다!`;
    });
    if (this.envoyCount === 0 && this.modal === 'tribute') this.setModal(null);
  }

  proposeTruce(factionId: FactionId): void {
    this.statecraft(() => proposeHumanTruce(this.session!, factionId)
      ? `${factionName(factionId)}이(가) 휴전을 받아들였습니다. ${TRUCE_ROUNDS}라운드 동안 서로 공격하지 않습니다.`
      : `${factionName(factionId)}이(가) 휴전 제안을 거절했습니다. 금은 그대로입니다.`);
  }

  startRecruit(forceId: string | null): void {
    this.recruitingForceId = forceId;
    this.onChange();
  }

  // ---- commands ----

  /** Attacks first go through the pre-battle screen; everything else runs now. */
  issue(command: HumanLegalCommand): void {
    this.selectedTerritoryId = command.targetTerritoryId;
    if (command.kind === 'ATTACK') {
      this.pendingAttack = command;
      this.onChange();
      return;
    }
    this.execute(command);
  }

  cancelAttack(): void {
    this.pendingAttack = null;
    this.onChange();
  }

  async confirmAttack(): Promise<void> {
    const command = this.pendingAttack;
    if (!command || !this.session) return;
    this.pendingAttack = null;
    try {
      const contact = beginHumanBattleContact(this.session, command);
      if (contact.kind === 'unopposed') {
        this.execute(command);
        return;
      }
      this.field = { kind: 'attack', command, setup: humanFieldBattleSetup(this.session) };
      await this.persistBattle();
      this.onField?.(this.field);
    } catch (error) {
      this.message = `전투 접촉 실패: ${errorText(error)}`;
    }
    this.onChange();
  }

  private execute(command: HumanLegalCommand): void {
    if (!this.session) return;
    const before = this.view;
    const historyStart = this.session.world.history.length;
    const beforeStrength = before.ownForces.find(f => f.id === command.forceId)?.strength ?? 0;
    const contact = this.session.pendingBattleContact;
    const roster = this.field?.setup.roster ?? [];
    try {
      const prevMaxBudget = this.session.world.factions[this.session.playerFactionId]?.maxCommandBudget ?? 2;
      const result = executeHumanCommand(this.session, command);
      syncHumanEmpireScale(this.session);
      const nextMaxBudget = this.session.world.factions[this.session.playerFactionId]?.maxCommandBudget ?? prevMaxBudget;
      if (command.kind === 'ATTACK') this.clearBattleCommitment();
      const developments = buildHumanPublicDevelopments(this.session, historyStart);
      if (developments.length > 0) this.lastDevelopments = developments;
      const after = this.view;
      this.message = describeResult(result, before, after, beforeStrength)
        + (result.capturedOfficer ? ` ⛓ 적장 ${result.capturedOfficer.name}(${factionName(result.capturedOfficer.originFactionId)}) 생포!` : '')
        + (nextMaxBudget > prevMaxBudget ? ` 대국 승격! 최대 명령력이 ${nextMaxBudget}(으)로 늘고 부대 정원이 확대되었습니다!` : '');
      this.pendingAttack = null;
      this.field = null;
      this.battleReports = command.kind === 'ATTACK' ? [reportFromAttack(before, result, contact, roster)] : [];
      this.takeGeneralReport();
      this.selectedTerritoryId = command.targetTerritoryId;
      if (!this.legal.some(c => c.forceId === command.forceId)) this.selectFirstReadyForce();
      if (developments.length > 0) this.queueReactions(developments, after);
      const flash = flashFor(result, before);
      if (command.kind === 'ATTACK') this.queuedFlash = flash;
      else this.showFlash(flash);
    } catch (error) {
      this.message = `명령 실패: ${errorText(error)}`;
    }
    this.onChange();
  }

  endTurn(): void {
    if (!this.session || this.battleLocked) return;
    try {
      this.clearFlash();
      const before = this.view;
      const advanced = endHumanPlayerPhase(this.session);
      const front = this.session.lastFrontActions ?? [];
      this.session.lastGeneralReport = undefined;
      this.pendingAttack = null;
      this.field = null;
      this.selectedForceId = null;
      this.selectedTerritoryId = null;
      this.showForcesDock = false;
      this.absorbDevelopments(advanced.publicDevelopments, before);
      if (this.awaitDefense(advanced, before)) { this.onChange(); return; }
      this.message = advanced.winnerFactionId
        ? `${factionName(advanced.winnerFactionId)}이(가) 캠페인 승리 조건을 달성했습니다.`
        : `${frontSummary(this.session, front)}다른 세력 ${advanced.aiPhasesResolved}곳의 차례가 끝났습니다. 다시 당신의 차례입니다.`;
      this.courtEventOutcome = null;
      this.storyOutcome = null;
      const storyUnlock = !advanced.winnerFactionId && !this.view.defeatReason
        ? checkFactionStoryUnlock(this.session.world, this.session.playerFactionId)
        : null;
      const courtEv = !advanced.winnerFactionId && !this.view.defeatReason
        ? maybeTriggerCourtEvent(this.session.world, this.session.playerFactionId)
        : null;
      if (!this.openNextCourier()) {
        if (this.pendingRebellions.length > 0) this.modal = 'rebellion';
        else if (storyUnlock) this.modal = 'story-chapter';
        else if (courtEv) this.modal = 'court-event';
        else if (this.envoyCount > 0) this.modal = 'tribute';
      }
    } catch (error) {
      this.message = `턴 진행 실패: ${errorText(error)}`;
    }
    this.onChange();
  }

  // ---- queued screens ----

  dismissBattleReport(): void {
    this.battleReports = this.battleReports.slice(1);
    if (this.battleReports.length === 0 && this.reactions.length === 0) this.releaseQueuedFlash();
    this.onChange();
  }

  dismissReaction(): void {
    this.reactions = this.reactions.slice(1);
    const next = this.reactions[0];
    if (next?.territoryId) {
      this.selectedTerritoryId = next.territoryId;
      this.focusTerritoryId = next.territoryId;
    } else {
      const force = this.session && this.selectedForceId
        ? this.view.ownForces.find(f => f.id === this.selectedForceId) : undefined;
      if (force) this.selectedTerritoryId = force.territoryId;
      this.releaseQueuedFlash();
    }
    this.onChange();
  }

  dismissWinner(): void {
    this.winnerDismissed = true;
    this.onChange();
  }

  // ---- battle ----

  /** The field battle is over: settle it in the world (which replays it to check). */
  finishField(orders: FieldBattleOrders): void {
    const field = this.field;
    if (!field) return;
    if (field.kind === 'attack') this.execute({ ...field.command, fieldBattle: orders });
    else this.finishDefense(field, orders);
  }

  /** If the enemy turn stopped for a defense battle, open it. Returns true when it did. */
  private awaitDefense(advanced: HumanAdvanceResult, before: HumanPlayView): boolean {
    if (!advanced.awaitingDefense || !this.session) return false;
    const setup = humanDefenseSetup(this.session);
    this.field = { kind: 'defense', setup, before };
    const territory = this.session.world.territories[setup.territoryId];
    this.message = `${factionName(this.session.pendingDefense!.attackerFactionId)}이(가) ${territory?.name ?? ''}의 아군을 공격해 옵니다. 방어전을 치릅니다.`;
    // A force under a front commander: the commander takes the defense.
    const post = this.session.world.appointments?.[this.session.pendingDefense!.defenderForceId];
    if (post && this.canDelegate(setup)) {
      this.finishDefense(this.field, this.delegateOrders(setup, defaultFieldPlan(setup), post.autonomy));
      return true;
    }
    this.onField?.(this.field);
    return true;
  }

  private finishDefense(field: Extract<FieldBattle, { kind: 'defense' }>, orders: FieldBattleOrders): void {
    if (!this.session) return;
    try {
      const result = resolveHumanDefense(this.session, orders);
      this.field = null;
      const developments = result.advance.publicDevelopments;
      this.lastDevelopments = developments;
      const roster = field.setup.roster;
      const nameOf = (id: string) => roster.find(c => c.id === id)?.name ?? id;
      const reports = reportsFromDevelopments(developments, field.before);
      const own = reports.find(r => r.territoryId === result.territoryId && r.perspective === 'defense');
      if (own) {
        own.aftermath = {
          draw: result.draw,
          wounded: result.wounded.map(nameOf),
          leaderWounded: result.leaderWounded ? nameOf(field.setup.forceCommanderId) : null,
          merit: Object.entries(result.merit).sort((a, b) => b[1] - a[1]).map(([id, points]) => ({ name: nameOf(id), points })),
          seconds: Math.round(result.lengthTicks / 15),
        };
        if (result.capturedOfficer) own.capturedOfficer = result.capturedOfficer;
      }
      this.battleReports = reports;
      this.takeGeneralReport();
      this.queueReactions(developments, this.view);
      this.message = (result.held ? '방어에 성공했습니다.' : '방어선이 뚫렸습니다.')
        + (result.capturedOfficer ? ` ⛓ 적장 ${result.capturedOfficer.name}(${factionName(result.capturedOfficer.originFactionId)}) 생포!` : '');
      if (this.awaitDefense(result.advance, this.view)) { this.onChange(); return; }
      if (result.advance.winnerFactionId) this.message += ` ${factionName(result.advance.winnerFactionId)}이(가) 캠페인 승리 조건을 달성했습니다.`;
      else if (result.advance.playerTurnReady) this.message += ' 다시 당신의 차례입니다.';
      this.selectFirstReadyForce();
      const courtEv = !result.advance.winnerFactionId && !this.view.defeatReason && result.advance.playerTurnReady
        ? maybeTriggerCourtEvent(this.session.world, this.session.playerFactionId)
        : null;
      if (!this.generalReport || this.modal !== 'general-report') {
        if (!this.openNextCourier()) {
          if (this.pendingRebellions.length > 0) this.modal = 'rebellion';
          else if (courtEv) this.modal = 'court-event';
        }
      }
    } catch (error) {
      this.message = `방어전 처리 실패: ${errorText(error)}`;
    }
    this.onChange();
  }

  // ---- save / load ----

  async save(): Promise<void> {
    if (!this.session) return;
    try {
      if (this.battleLocked || localStorage.getItem(BATTLE_COMMITMENT_KEY)) {
        this.message = '전투를 끝낸 뒤 저장할 수 있습니다.';
      } else {
        const payload: SaveFile = {
          format: 'regional-control-graphics-v2',
          campaignId: campaignIdForWorld(this.session.world),
          scenarioId: this.scenarioId,
          playerFactionId: this.session.playerFactionId,
          rotateFactionOrderEachRound: this.session.rotateFactionOrderEachRound,
          world: serializeRegionalWorldState(this.session.world),
          seenMomentIds: [...this.seenReactionIds],
        };
        await this.withLock(() => writeGraphicsSave(localStorage, SAVE_KEY, JSON.stringify(payload)));
        this.message = '현재 전황을 브라우저에 저장했습니다.';
      }
    } catch (error) {
      this.message = `저장 실패: ${errorText(error)}`;
    }
    this.modal = null;
    this.onChange();
  }

  async load(chosenPlayer?: FactionId): Promise<void> {
    try {
      if (this.battleLocked || localStorage.getItem(BATTLE_COMMITMENT_KEY)) {
        this.message = '전투를 끝낸 뒤 불러올 수 있습니다.';
        this.modal = null;
        this.onChange();
        return;
      }
      const raw = this.pendingRawSave?.raw ?? await this.withLock(() => readGraphicsSave(localStorage, SAVE_KEY));
      if (!raw) {
        this.message = '저장된 전황이 없습니다.';
        this.modal = null;
        this.onChange();
        return;
      }
      let decoded = decodeHumanSessionSave(raw, this.session ?? undefined);
      if ('selectionRequired' in decoded) {
        if (chosenPlayer && Object.hasOwn(decoded.world.factions, chosenPlayer)) {
          decoded = decodeHumanSessionSave(raw, {
            world: decoded.world,
            scenarioId: decoded.scenarioId,
            playerFactionId: chosenPlayer,
            rotateFactionOrderEachRound: true,
          });
        } else {
          this.pendingRawSave = { raw, factionIds: decoded.world.factionOrder };
          this.modal = 'pick-player';
          this.onChange();
          return;
        }
      }
      if ('selectionRequired' in decoded) throw new Error('플레이할 세력을 먼저 고르세요.');
      this.pendingRawSave = null;
      const restored = decoded.session;
      restored.fieldDefense = true;
      restored.fieldBattlesForAll = true;
      const before = buildHumanPlayView(restored);
      const advanced = !before.winnerFactionId && !before.defeatReason && before.activeFactionId !== restored.playerFactionId
        ? advanceToPlayerPhase(restored) : undefined;
      const battle = this.fieldFromSave(restored);
      if (battle) {
        // Persist before switching sessions so a failure keeps the running game.
        const payload = commitmentPayload(restored, battle, restored.scenarioId!, decoded.seenMomentIds);
        await this.withLock(() => writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload)));
      }
      this.resetUiState();
      this.scenarioId = restored.scenarioId!;
      this.session = restored;
      this.seenReactionIds = new Set(decoded.seenMomentIds);
      this.field = battle;
      this.message = '저장된 전황을 불러왔습니다.';
      if (advanced) this.absorbDevelopments(advanced.publicDevelopments, before);
      if (battle) this.onField?.(battle);
      else if (!(advanced && this.awaitDefense(advanced, before))) this.selectFirstReadyForce();
    } catch (error) {
      this.message = `불러오기 실패: ${errorText(error)}`;
    }
    this.modal = null;
    this.onChange();
  }

  /** Restores an unresolved battle left by a page reload. */
  async restoreBattle(): Promise<void> {
    try {
      const raw = await readBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<BattleCommitmentFile>;
      if (parsed.format !== 'regional-control-graphics-battle-v1' && parsed.format !== 'regional-control-graphics-battle-v2') {
        throw new Error('지원하지 않는 전투 복원 형식입니다.');
      }
      const decoded = decodeHumanSessionSave(raw);
      if ('selectionRequired' in decoded) throw new Error('전투 저장에 플레이어가 없습니다.');
      decoded.session.fieldDefense = true;
      decoded.session.fieldBattlesForAll = true;
      const battle = this.fieldFromSave(decoded.session);
      if (!battle) throw new Error('복원할 전투가 없습니다.');
      this.resetUiState();
      this.scenarioId = decoded.session.scenarioId ?? this.scenarioId;
      this.session = decoded.session;
      this.seenReactionIds = new Set(decoded.seenMomentIds);
      this.field = battle;
      if (battle.kind === 'attack') {
        this.selectedForceId = battle.command.forceId;
        this.selectedTerritoryId = battle.command.targetTerritoryId;
      }
      this.message = '새로고침 전에 시작한 전투가 있습니다. 편성부터 다시 치릅니다.';
      this.onField?.(battle);
    } catch (error) {
      if (!this.session) {
        try { this.clearBattleCommitment(); } catch { /* keep the original error */ }
      }
      this.message = `전투 복원 실패: ${errorText(error)}`;
    }
  }

  // ---- internals ----

  /** A save or reload with a committed contact resumes at the field battle's plan. */
  private fieldFromSave(restored: HumanPlaySession): Extract<FieldBattle, { kind: 'attack' }> | null {
    const contact = restored.pendingBattleContact;
    if (!contact) return null;
    const command: HumanLegalCommand = {
      kind: 'ATTACK',
      forceId: contact.attackerForceId,
      targetTerritoryId: contact.targetTerritoryId,
      description: '저장된 접촉 전투',
    };
    return { kind: 'attack', command, setup: humanFieldBattleSetup(restored) };
  }

  private absorbDevelopments(developments: HumanPublicDevelopment[], before: HumanPlayView): void {
    this.lastDevelopments = developments;
    this.battleReports = reportsFromDevelopments(developments, before);
    this.queueReactions(developments, this.view);
  }

  private queueReactions(developments: readonly HumanPublicDevelopment[], view: HumanPlayView): void {
    if (view.winnerFactionId) return;
    const next = buildStrategicReactions(developments, view, this.scenarioId).filter(r => !this.seenReactionIds.has(r.id));
    if (next.length === 0) return;
    next.forEach(r => this.seenReactionIds.add(r.id));
    const wasEmpty = this.reactions.length === 0;
    this.reactions = [...this.reactions, ...next];
    if (wasEmpty && next[0].territoryId) {
      this.selectedTerritoryId = next[0].territoryId;
      this.focusTerritoryId = next[0].territoryId;
    }
  }

  private selectFirstReadyForce(): void {
    if (!this.session) return;
    const view = this.view;
    const legal = this.legal;
    const force = view.ownForces.find(f => legal.some(c => c.forceId === f.id));
    this.selectedForceId = force?.id ?? null;
    if (force && !this.selectedTerritoryId) this.selectedTerritoryId = force.territoryId;
  }

  private resetUiState(): void {
    this.clearFlash();
    this.selectedForceId = null;
    this.selectedTerritoryId = null;
    this.lastDevelopments = [];
    this.battleReports = [];
    this.reactions = [];
    this.seenReactionIds = new Set();
    this.pendingAttack = null;
    this.field = null;
    this.recruitingForceId = null;
    this.showForcesDock = false;
    this.tutorialStep = null;
    this.courtEventOutcome = null;
    this.whisperDismissedRound = -1;
    this.winnerDismissed = false;
    this.modal = null;
    this.focusTerritoryId = null;
  }

  private showFlash(flash: MapFlash): void {
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.mapFlash = flash;
    this.flashTimer = setTimeout(() => {
      if (this.mapFlash === flash) this.mapFlash = null;
      this.flashTimer = null;
      this.onChange();
    }, 2600);
  }

  private releaseQueuedFlash(): void {
    if (!this.queuedFlash) return;
    this.showFlash(this.queuedFlash);
    this.queuedFlash = null;
  }

  private clearFlash(): void {
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = null;
    this.mapFlash = null;
    this.queuedFlash = null;
  }

  private clearBattleCommitment(): void {
    localStorage.setItem(BATTLE_COMMITMENT_KEY, '');
  }

  private async persistBattle(): Promise<void> {
    const battle = this.field;
    if (!this.session?.pendingBattleContact || !battle || battle.kind !== 'attack') return;
    const payload = commitmentPayload(this.session, battle, this.scenarioId, [...this.seenReactionIds]);
    await this.withLock(() => writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload)));
  }

  private async withLock<T>(operation: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error('저장 작업이 진행 중입니다.');
    this.busy = true;
    this.onChange();
    try {
      return await operation();
    } finally {
      this.busy = false;
    }
  }
}

const commitmentPayload = (
  session: HumanPlaySession,
  battle: Extract<FieldBattle, { kind: 'attack' }>,
  scenarioId: HumanScenarioId,
  seenMomentIds: readonly string[],
): BattleCommitmentFile => ({
  format: 'regional-control-graphics-battle-v2',
  campaignId: campaignIdForWorld(session.world),
  scenarioId,
  playerFactionId: session.playerFactionId,
  rotateFactionOrderEachRound: session.rotateFactionOrderEachRound,
  world: serializeRegionalWorldState(session.world),
  forceId: battle.command.forceId,
  targetTerritoryId: battle.command.targetTerritoryId,
  attackerTactics: [],
  seenMomentIds: [...seenMomentIds],
  encounterAcknowledged: false,
});

const flashFor = (result: HumanCommandResult, before: HumanPlayView): MapFlash => {
  const territoryId = result.targetTerritoryId;
  switch (result.kind) {
    case 'SCOUT': {
      const seen = result.scoutObservation?.observedForces.length ?? 0;
      return { territoryId, kind: 'scout', label: seen > 0 ? `적 ${seen}개 확인` : '적 미발견' };
    }
    case 'REDEPLOY': return { territoryId, kind: 'move', label: '재배치' };
    case 'WITHDRAW': return { territoryId, kind: 'withdraw', label: '철수' };
    case 'REST': return { territoryId, kind: 'move', label: '재정비' };
    case 'RECRUIT': return { territoryId, kind: 'move', label: '모집' };
  }
  if (result.outcome === 'battle_hold') return { territoryId, kind: 'hold', label: '공격 저지' };
  const target = before.territories.find(t => t.id === territoryId);
  if (target && target.ownerFactionId !== result.territoryOwnerAfter) return { territoryId, kind: 'capture', label: '점령' };
  return { territoryId, kind: 'front', label: '전선 진전' };
};

const reportFromAttack = (
  before: HumanPlayView,
  result: HumanCommandResult,
  contact?: HumanBattleContact,
  roster: { id: string; name: string }[] = [],
): BattleReport => {
  const nameOf = (id: string) => roster.find(c => c.id === id)?.name ?? id;
  const field = result.fieldBattle;
  const ownForce = before.ownForces.find(f => f.id === result.forceId);
  const target = before.territories.find(t => t.id === result.targetTerritoryId)!;
  const opponentFactionId = contact?.defenderFactionId ?? (
    target.ownerFactionId !== before.playerFactionId
      ? target.ownerFactionId
      : target.activeFront?.attackerFactionId ?? target.ownerFactionId);
  const report = before.enemyReports.find(r =>
    r.believedTerritoryId === result.targetTerritoryId && r.forceId.startsWith(`${opponentFactionId}_`));
  const captured = target.ownerFactionId !== result.territoryOwnerAfter;
  const unopposed = result.outcome === 'unopposed_advance';
  const headline = result.outcome === 'battle_hold'
    ? '공격 저지'
    : captured
      ? unopposed ? '무혈 점령' : '영지 점령'
      : result.activeFrontDepthAfter !== null
        ? unopposed ? '무혈 전진' : '방어선 돌파'
        : '공격 성공';
  return {
    territoryId: result.targetTerritoryId,
    perspective: 'attack',
    ownFactionId: before.playerFactionId,
    ownForceId: result.forceId,
    ownCommanderId: ownForce?.commanderId,
    ownStrengthBefore: ownForce?.strength ?? result.ownStrengthAfter,
    ownStrengthAfter: result.ownStrengthAfter,
    opponentFactionId,
    ...(contact
      ? { opponentEstimate: { forceId: contact.defenderForceId, commanderId: contact.defenderCommanderId, strength: contact.estimatedStrength, freshness: 'CURRENT' as const } }
      : report ? { opponentEstimate: { forceId: report.forceId, strength: report.estimatedStrength, freshness: report.freshness } } : {}),
    ...(result.opponentObservationAfter
      ? { opponentEstimateAfter: { strength: result.opponentObservationAfter.estimatedStrength, status: result.opponentObservationAfter.status } }
      : {}),
    result: result.outcome === 'battle_hold' ? 'loss' : unopposed ? 'unopposed' : 'win',
    headline,
    round: before.round,
    commandBudgetAfter: result.commandBudgetAfter,
    activeFrontDepthAfter: result.activeFrontDepthAfter,
    territoryOwnerAfter: result.territoryOwnerAfter,
    ...(field ? {
      aftermath: {
        draw: field.draw,
        wounded: field.wounded.map(nameOf),
        leaderWounded: field.leaderWounded ? nameOf(roster[0]?.id ?? '') : null,
        merit: Object.entries(field.merit).sort((a, b) => b[1] - a[1]).map(([id, points]) => ({ name: nameOf(id), points })),
        seconds: Math.round(field.lengthTicks / 15),
      },
    } : {}),
    ...(result.capturedOfficer ? { capturedOfficer: result.capturedOfficer } : {}),
  };
};

const reportsFromDevelopments = (developments: HumanPublicDevelopment[], before: HumanPlayView): BattleReport[] =>
  developments
    .filter((d): d is Extract<HumanPublicDevelopment, { kind: 'own_battle' }> => d.kind === 'own_battle')
    .map(d => {
      const won = d.result === 'won' || d.result === 'held';
      const defending = d.ownRole === 'defender';
      return {
        territoryId: d.territoryId,
        perspective: defending ? 'defense' : 'attack',
        ownFactionId: before.playerFactionId,
        ownForceId: d.ownForceId,
        ownCommanderId: before.ownForces.find(f => f.id === d.ownForceId)?.commanderId,
        ownStrengthBefore: d.ownStrengthBefore,
        ownStrengthAfter: d.ownStrengthAfter,
        opponentFactionId: d.opponentFactionId,
        opponentEstimate: { forceId: d.opponentForceId, strength: d.opponentEstimatedStrengthBefore, freshness: 'CURRENT' },
        opponentEstimateAfter: { strength: d.opponentEstimatedStrengthAfter, status: d.opponentStatusAfter },
        result: won ? 'win' : 'loss',
        headline: defending ? (won ? '방어 성공' : '방어선 돌파 허용') : (won ? '공격 성공' : '공격 실패'),
        round: d.round,
      };
    });
