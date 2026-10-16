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
  listHumanLegalCommands,
  resolveHumanBattleTactics,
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
  TacticalBattlePresentationState,
  TerritoryId,
} from '../regional/index.ts';
import { describeResult, factionName } from './text.ts';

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
}

/** An attack the player has committed to and is fighting through tactics. */
export interface TacticalBattle {
  command: HumanLegalCommand;
  beforeView: HumanPlayView;
  opponentFactionId: FactionId;
  opponentForceId: string;
  opponentCommanderId: string;
  opponentEstimatedStrength: number;
  strategy?: GrandStrategy;
  state?: TacticalBattlePresentationState;
  playbackClash: 1 | 2 | 3 | null;
  encounterAcknowledged: boolean;
}

export type MapFlashKind = 'scout' | 'front' | 'capture' | 'hold' | 'move' | 'withdraw';
export interface MapFlash { territoryId: TerritoryId; kind: MapFlashKind; label: string }

export type Modal = 'menu' | 'factions' | 'chronicle' | 'pick-player' | null;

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
  tactical: TacticalBattle | null = null;
  recruitingForceId: string | null = null;
  message = '지도를 보고 부대를 선택하세요.';
  winnerDismissed = false;
  modal: Modal = null;
  /** Raw save waiting for the player to choose which faction to play. */
  pendingRawSave: { raw: string; factionIds: FactionId[] } | null = null;
  mapFlash: MapFlash | null = null;
  /** Territory the map camera should move to on the next draw. */
  focusTerritoryId: TerritoryId | null = null;
  busy = false;

  private queuedFlash: MapFlash | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onChange: () => void) {}

  // ---- reading ----

  get view(): HumanPlayView { return buildHumanPlayView(this.session!); }
  get legal(): HumanLegalCommand[] { return this.session ? listHumanLegalCommands(this.session) : []; }
  get battleLocked(): boolean { return Boolean(this.session?.pendingBattleContact); }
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
    };
    const before = this.view;
    const opening = advanceToPlayerPhase(this.session);
    this.absorbDevelopments(opening.publicDevelopments, before);
    this.message = opening.aiPhasesResolved > 0
      ? `전쟁이 시작되었습니다. 첫 차례 전에 다른 세력 ${opening.aiPhasesResolved}곳이 움직였습니다.`
      : '전쟁이 시작되었습니다. 지도를 보고 첫 명령을 정하세요.';
    this.selectFirstReadyForce();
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
    this.onChange();
  }

  selectTerritory(territoryId: TerritoryId): void {
    if (!this.session) return;
    this.selectedTerritoryId = territoryId;
    if (!this.selectedForceId) {
      const here = this.view.ownForces.filter(f => f.territoryId === territoryId);
      const ready = here.filter(f => this.legal.some(c => c.forceId === f.id));
      this.selectedForceId = (ready.length === 1 ? ready[0] : here.length === 1 ? here[0] : null)?.id ?? null;
    }
    this.onChange();
  }

  clearSelection(): void {
    this.selectedForceId = null;
    this.selectedTerritoryId = null;
    this.recruitingForceId = null;
    this.onChange();
  }

  setModal(modal: Modal): void {
    this.modal = modal;
    this.onChange();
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
    const view = this.view;
    try {
      const contact = beginHumanBattleContact(this.session, command);
      if (contact.kind === 'unopposed') {
        this.execute(command);
        return;
      }
      this.tactical = {
        command,
        beforeView: view,
        opponentFactionId: contact.defenderFactionId,
        opponentForceId: contact.defenderForceId,
        opponentCommanderId: contact.defenderCommanderId,
        opponentEstimatedStrength: contact.estimatedStrength,
        playbackClash: null,
        encounterAcknowledged: true,
      };
      await this.persistBattle();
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
    try {
      const result = executeHumanCommand(this.session, command);
      if (command.kind === 'ATTACK') this.clearBattleCommitment();
      const developments = buildHumanPublicDevelopments(this.session, historyStart);
      if (developments.length > 0) this.lastDevelopments = developments;
      const after = this.view;
      this.message = describeResult(result, before, after, beforeStrength);
      this.pendingAttack = null;
      this.tactical = null;
      this.battleReports = command.kind === 'ATTACK' ? [reportFromAttack(before, result, contact)] : [];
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
      this.pendingAttack = null;
      this.tactical = null;
      this.selectedForceId = null;
      this.selectedTerritoryId = null;
      this.absorbDevelopments(advanced.publicDevelopments, before);
      this.message = advanced.winnerFactionId
        ? `${factionName(advanced.winnerFactionId)}이(가) 캠페인 승리 조건을 달성했습니다.`
        : `다른 세력 ${advanced.aiPhasesResolved}곳의 차례가 끝났습니다. 다시 당신의 차례입니다.`;
      this.selectFirstReadyForce();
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

  async chooseStrategy(strategy: GrandStrategy): Promise<void> {
    const battle = this.tactical;
    if (!battle || !this.session) return;
    battle.state = resolveHumanBattleTactics(this.session, battle.command, strategy, []);
    battle.strategy = strategy;
    battle.playbackClash = null;
    battle.encounterAcknowledged = true;
    await this.persistBattleOrReport();
  }

  async chooseTactic(tactic: ClashTactic): Promise<void> {
    const battle = this.tactical;
    if (!this.session || !battle?.state || battle.state.clashes.length >= 3) return;
    const clash = (battle.state.clashes.length + 1) as 1 | 2 | 3;
    const hadEncounter = Boolean(battle.state.encounter);
    battle.state = resolveHumanBattleTactics(
      this.session,
      battle.command,
      battle.state.spec.attacker.strategy,
      [...battle.state.clashes.map(c => c.attackerTactic), tactic],
    );
    battle.playbackClash = clash;
    if (!hadEncounter && battle.state.encounter) battle.encounterAcknowledged = false;
    await this.persistBattleOrReport();
  }

  /** Called by the battle stage when a clash animation finishes (or is skipped). */
  finishPlayback(clash: 1 | 2 | 3): void {
    const battle = this.tactical;
    if (!battle || battle.playbackClash !== clash) return;
    battle.playbackClash = null;
    if (battle.state?.encounter && !battle.encounterAcknowledged) { this.onChange(); return; }
    if (battle.state?.clashes.length === 3) { this.resolveBattle(); return; }
    this.onChange();
  }

  async acknowledgeEncounter(): Promise<void> {
    const battle = this.tactical;
    if (!battle) return;
    battle.encounterAcknowledged = true;
    await this.persistBattleOrReport(false);
    if (battle.state?.clashes.length === 3) { this.resolveBattle(); return; }
    this.onChange();
  }

  resolveBattle(): void {
    const battle = this.tactical;
    if (!battle?.state || battle.state.clashes.length !== 3 || !battle.strategy) return;
    const [a, b, c] = battle.state.clashes;
    this.execute({
      ...battle.command,
      battleTactics: { strategy: battle.strategy, clashes: [a.attackerTactic, b.attackerTactic, c.attackerTactic] },
    });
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
      const before = buildHumanPlayView(restored);
      const advanced = !before.winnerFactionId && !before.defeatReason && before.activeFactionId !== restored.playerFactionId
        ? advanceToPlayerPhase(restored) : undefined;
      const battle = this.tacticalFromSave(restored, decoded.battleReplay);
      if (battle) {
        // Persist before switching sessions so a failure keeps the running game.
        const payload = commitmentPayload(restored, battle, restored.scenarioId!, decoded.seenMomentIds);
        await this.withLock(() => writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload)));
      }
      this.resetUiState();
      this.scenarioId = restored.scenarioId!;
      this.session = restored;
      this.seenReactionIds = new Set(decoded.seenMomentIds);
      this.tactical = battle;
      this.message = '저장된 전황을 불러왔습니다.';
      if (advanced) this.absorbDevelopments(advanced.publicDevelopments, before);
      if (!battle) this.selectFirstReadyForce();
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
      const battle = this.tacticalFromSave(decoded.session, decoded.battleReplay);
      if (!battle) throw new Error('복원할 전투가 없습니다.');
      this.resetUiState();
      this.scenarioId = decoded.session.scenarioId ?? this.scenarioId;
      this.session = decoded.session;
      this.seenReactionIds = new Set(decoded.seenMomentIds);
      this.tactical = battle;
      this.selectedForceId = battle.command.forceId;
      this.selectedTerritoryId = battle.command.targetTerritoryId;
      this.message = '새로고침 전에 치르던 전투를 이어갑니다.';
    } catch (error) {
      if (!this.session) {
        try { this.clearBattleCommitment(); } catch { /* keep the original error */ }
      }
      this.message = `전투 복원 실패: ${errorText(error)}`;
    }
  }

  // ---- internals ----

  private tacticalFromSave(
    restored: HumanPlaySession,
    replay: { attackerStrategy?: GrandStrategy; attackerTactics: ClashTactic[]; encounterAcknowledged: boolean } | undefined,
  ): TacticalBattle | null {
    const contact = restored.pendingBattleContact;
    if (!contact) return null;
    const command: HumanLegalCommand = {
      kind: 'ATTACK',
      forceId: contact.attackerForceId,
      targetTerritoryId: contact.targetTerritoryId,
      description: '저장된 접촉 전투',
    };
    const battle: TacticalBattle = {
      command,
      beforeView: buildHumanPlayView(restored),
      opponentFactionId: contact.defenderFactionId,
      opponentForceId: contact.defenderForceId,
      opponentCommanderId: contact.defenderCommanderId,
      opponentEstimatedStrength: contact.estimatedStrength,
      playbackClash: null,
      encounterAcknowledged: replay?.encounterAcknowledged ?? false,
    };
    if (replay?.attackerStrategy) {
      battle.state = resolveHumanBattleTactics(restored, command, replay.attackerStrategy, replay.attackerTactics);
      battle.strategy = replay.attackerStrategy;
    }
    return battle;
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
    this.tactical = null;
    this.recruitingForceId = null;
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
    const battle = this.tactical;
    if (!this.session?.pendingBattleContact || !battle) return;
    const payload = commitmentPayload(this.session, battle, this.scenarioId, [...this.seenReactionIds]);
    await this.withLock(() => writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload)));
  }

  private async persistBattleOrReport(notify = true): Promise<void> {
    try {
      await this.persistBattle();
    } catch (error) {
      this.message = `전투 저장 실패: ${errorText(error)}`;
    }
    if (notify) this.onChange();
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
  battle: TacticalBattle,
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
  ...(battle.strategy ? { attackerStrategy: battle.strategy } : {}),
  attackerTactics: battle.state?.clashes.map(c => c.attackerTactic) ?? [],
  seenMomentIds: [...seenMomentIds],
  encounterAcknowledged: battle.encounterAcknowledged,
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
): BattleReport => {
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
