import { readBattleCommitment, writeBattleCommitment, readGraphicsSave, writeGraphicsSave } from './battle-commitment-storage.ts';
import { CAMPAIGN_FACTION_CONTENT as FACTION_PRESENTATION_CONTENT, CAMPAIGN_TERRITORY_CONTENT as TERRITORY_PRESENTATION_CONTENT } from '../regional/campaign-content.ts';
import { WESTERN_SPACE, WESTERN_FACTION_IDS } from '../regional/western-space.ts';
import { WESTERN_MAP_POSITIONS, WESTERN_MAP_POLYGONS, WESTERN_MAP_ORDER, WESTERN_MAP_PASSAGES } from './western-map-layout.ts';
import { renderCampaignEmblem as renderFactionEmblem, renderCampaignPortrait as renderPrototypeCommanderPortrait, westernColor } from './campaign-presentation.ts';
import { factionStrategistProfile } from '../regional/battle-tactics.ts';
import './styles.css';
import './command-theme.css';
import './western-campaign.css';

import {
  CLASH_TACTIC_COPY,
  GRAND_STRATEGY_COPY,
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  HUMAN_SCENARIOS,
  PROTOTYPE_STRATEGISTS,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  buildHumanFunSessionSummary,
  buildHumanPublicDevelopments,
  buildHumanPlayView,
  createHumanScenarioWorld,
  deserializeRegionalWorldState,
  endHumanPlayerPhase,
  executeHumanCommand,
  finalizeTacticalBattle,
  listHumanLegalCommands,
  previewNextPlayerPhases,
  resolveHumanBattleTactics,
  serializeRegionalWorldState,
  decodeHumanSessionSave,
  campaignIdForWorld,
  listWesternRecruitmentCandidates,
  buildWesternRecruitmentView,
} from '../regional/index.ts';
import type {
  ClashTactic,
  FactionId,
  GrandStrategy,
  HumanCommandResult,
  HumanBattleContact,
  HumanFunSessionSummary,
  HumanLegalCommand,
  HumanPlaySession,
  HumanPlayView,
  HumanPublicDevelopment,
  HumanScenarioId,
  TacticalBattlePresentationState,
  TerritoryId,
} from '../regional/index.ts';
import {
  GRAPHICS_TERRITORY_ORDER,
  GRAPHICS_TERRITORY_POLYGONS,
  GRAPHICS_TERRITORY_POSITIONS,
} from './map-layout.ts';
import {
  startBattleCanvasPlayback,
  type BattleCanvasPlaybackHandle,
} from './battle-canvas-renderer.ts';
import {
  battlefieldThemeForTerritory,
  signatureEffectForCommander,
} from './prototype-visual-assets.ts';
import {
  buildStrategicReactions,
  type StrategicReaction,
} from './strategic-reactions.ts';
import {
  CONTROL_POINT_ICON_ASSETS,
  renderVisualIcon,
} from './visual-asset-registry.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app not found');

const SAVE_KEY = 'regional-control-graphics-v1';
const BATTLE_COMMITMENT_KEY = 'regional-control-graphics-v1-battle-commitment';

let session: HumanPlaySession | null = null;
let scenarioId: HumanScenarioId = 'western_campaign';
let selectedForceId: string | null = null;
let selectedTerritoryId: TerritoryId | null = null;
let lastDevelopments: HumanPublicDevelopment[] = [];
let battleScreenQueue: GraphicalBattleScreen[] = [];
let strategicReactionQueue: StrategicReaction[] = [];
let seenStrategicReactionIds = new Set<string>();
let pendingAttackCommand: HumanLegalCommand | null = null;
let recruitingForceId: string | null = null;
let recruitingTargetTerritoryId: TerritoryId | null = null;
let tacticalBattleSession: GraphicalTacticalSession | null = null;
let activeBattleCanvasPlayback: BattleCanvasPlaybackHandle | null = null;
let bannerMessage = '지도를 보고 부대를 선택하세요.';
let winnerDismissed = false;
let westernMapScale: number | 'fit' = 'fit';
let pendingWesternMapFocus: TerritoryId | null = null;
type MapFeedbackKind = 'scout' | 'front' | 'capture' | 'hold' | 'move' | 'withdraw';
interface MapFeedback {
  territoryId: TerritoryId;
  kind: MapFeedbackKind;
  label: string;
}
let activeMapFeedback: MapFeedback | null = null;
let pendingMapFeedback: MapFeedback | null = null;
let mapFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

interface GraphicalSaveFile {
  format: 'regional-control-graphics-v1' | 'regional-control-graphics-v2';
  campaignId?: HumanPlaySession['world']['campaignId'];
  scenarioId: HumanScenarioId;
  playerFactionId: FactionId;
  rotateFactionOrderEachRound: boolean;
  world: string;
  seenMomentIds?:string[];
}

interface GraphicalBattleCommitment {
  format: 'regional-control-graphics-battle-v1' | 'regional-control-graphics-battle-v2';
  campaignId?: HumanPlaySession['world']['campaignId'];
  scenarioId: HumanScenarioId;
  playerFactionId: FactionId;
  rotateFactionOrderEachRound: boolean;
  world: string;
  forceId: string;
  targetTerritoryId: TerritoryId;
  attackerStrategy?: GrandStrategy;
  attackerTactics: ClashTactic[];
  encounterAcknowledged: boolean;
  seenMomentIds?:string[];
}

interface GraphicalBattleScreen {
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
    status: 'ready' | 'routed';
  };
  opponentEstimateAfter?: {
    strength: number;
    status: 'ready' | 'routed' | 'destroyed';
  };
  result: 'win' | 'loss' | 'unopposed';
  headline: string;
  round: number;
  commandBudgetAfter?: number;
  activeFrontDepthAfter?: number | null;
  territoryOwnerAfter?: FactionId;
}

interface GraphicalTacticalSession {
  command: HumanLegalCommand;
  beforeView: HumanPlayView;
  opponentFactionId: FactionId;
  opponentForceId: string;
  opponentCommanderId: string;
  opponentContactEstimatedStrength: number;
  attackerStrategy?: GrandStrategy;
  defenderStrategyCue?: TacticalBattlePresentationState['defenderStrategyCue'];
  state?: TacticalBattlePresentationState;
  playbackClash: 1 | 2 | 3 | null;
  encounterAcknowledged: boolean;
  seenMomentIds?:string[];
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const factionName = (factionId: FactionId): string =>
  FACTION_PRESENTATION_CONTENT[factionId].name;

const forceRole = (forceId: string): string =>
  forceId.endsWith('_vanguard') ? '선봉군' : forceId.endsWith('_guard') ? '수비군' : '부대';

const commanderName = (factionId: FactionId, forceId: string): string =>
  FACTION_PRESENTATION_CONTENT[factionId].commanders[`${forceId}_commander`]?.name ?? forceRole(forceId);

const commanderDisplayName = (factionId: FactionId, commanderId: string): string =>
  FACTION_PRESENTATION_CONTENT[factionId].commanders[commanderId]?.name ?? commanderId;

const forceRoleIcon = (forceId: string): string =>
  renderVisualIcon(forceId.endsWith('_vanguard') ? 'vanguard' : forceId.endsWith('_guard') ? 'guard' : 'unknown_intel');

const forceStatusLabel = (force: HumanPlayView['ownForces'][number]): string =>
  force.status === 'routed' ? '패주' : force.actedThisRound ? '행동 완료' : '전투 가능';

const forceStatusIcon = (force: HumanPlayView['ownForces'][number], label?: string): string =>
  renderVisualIcon(force.status === 'routed' ? 'routed' : force.actedThisRound ? 'acted' : 'ready', label);

const renderControlPointIcon = (kind: keyof typeof CONTROL_POINT_ICON_ASSETS): string =>
  `<img class="visual-icon control-point-icon" src="${CONTROL_POINT_ICON_ASSETS[kind]}" alt="" aria-hidden="true" />`;

const commandName = (command: HumanLegalCommand): string => {
  switch (command.kind) {
    case 'ATTACK': return '공격';
    case 'SCOUT': return '정찰';
    case 'REDEPLOY': return '재배치';
    case 'WITHDRAW': return '철수';
    case 'REST': return '재정비';
    case 'RECRUIT': return command.recruitmentMode==='recreate'?'재창설':'충원';
  }
};

const commandIcon = (command: HumanLegalCommand): string => {
  switch (command.kind) {
    case 'ATTACK': return renderVisualIcon('attack');
    case 'SCOUT': return renderVisualIcon('scout');
    case 'REDEPLOY': return renderVisualIcon('redeploy');
    case 'WITHDRAW': return renderVisualIcon('withdraw');
    case 'REST': return '<span aria-hidden="true">✚</span>';
    case 'RECRUIT': return '<span aria-hidden="true">✚</span>';
  }
};

const isScenarioId = (value: unknown): value is HumanScenarioId =>
  typeof value === 'string' && Object.hasOwn(HUMAN_SCENARIOS, value);

const isFactionId = (value: unknown): value is FactionId =>
  typeof value==='string' && Object.hasOwn(FACTION_PRESENTATION_CONTENT,value);

const isGrandStrategy = (value: unknown): value is GrandStrategy =>
  value === 'frontal_pressure' || value === 'flanking_maneuver' || value === 'feigned_counter';

const isClashTactic = (value: unknown): value is ClashTactic =>
  value === 'assault' || value === 'maneuver' || value === 'formation';

const isTerritoryId = (value: unknown): value is TerritoryId =>
  typeof value === 'string' && (value in GRAPHICS_TERRITORY_POSITIONS || value in WESTERN_MAP_POSITIONS);

const territoryName = (view: HumanPlayView, territoryId: TerritoryId): string =>
  view.territories.find(territory => territory.id === territoryId)?.name ?? territoryId;

const factionCounts = (view: HumanPlayView): Record<FactionId, number> => {
  const result: Record<FactionId, number> = Object.fromEntries(view.factionOrder.map(id=>[id,0]));
  for (const territory of view.territories) result[territory.ownerFactionId] += 1;
  return result;
};

const campaignGoalProgress = (
  view: HumanPlayView,
  scenario: (typeof HUMAN_SCENARIOS)[HumanScenarioId],
): string => {
  const counts = factionCounts(view);
  const victoryRule = scenario.victoryRule;
  if (victoryRule.kind === 'territory_count') {
    return `목표 진행 · ${counts[view.playerFactionId]} / ${victoryRule.count} 영지`;
  }

  const rivals = view.factionOrder.filter(factionId => factionId !== view.playerFactionId);
  const goals = rivals.map(factionId => {
    const homeTerritoryId = victoryRule.homeTerritories[factionId];
    const captured = view.territories.find(territory => territory.id === homeTerritoryId)?.ownerFactionId === view.playerFactionId;
    return `${factionName(factionId)} 본거지 ${captured ? '✓' : '○'}`;
  });
  return `목표 진행 · ${goals.join(' · ')}`;
};

const campaignGoalLabel = (
  scenario: (typeof HUMAN_SCENARIOS)[HumanScenarioId],
): string => scenario.victoryRule.kind === 'territory_count'
  ? `승리: ${scenario.victoryRule.count}영지 확보`
  : '승리: 두 경쟁국 본거지 장악';

const developmentTerritoryId = (development: HumanPublicDevelopment): TerritoryId | null => {
  switch (development.kind) {
    case 'territory_captured': return development.territoryId;
    case 'front_changed': return development.territoryId;
    case 'own_battle': return development.territoryId;
    case 'own_force_routed': return development.toTerritoryId;
    case 'own_force_recovered': return development.territoryId;
    case 'own_force_rested': return development.territoryId;
    case 'own_force_recruited': return development.territoryId;
    case 'own_force_destroyed': return development.fromTerritoryId;
    case 'player_event': return development.territoryId;
  }
};

const developmentMapLabel = (development: HumanPublicDevelopment): string => {
  switch (development.kind) {
    case 'territory_captured':
      return `${factionName(development.newOwnerFactionId)} 점령`;
    case 'front_changed':
      return development.direction === 'advanced'
        ? `${factionName(development.attackerFactionId)} 전선 진전`
        : development.direction === 'countered'
          ? '전선 반격'
          : '전선 철수';
    case 'own_battle':
      return development.result === 'won'
        ? '아군 교전 승리'
        : development.result === 'held'
          ? '아군 방어 성공'
          : '아군 교전 패배';
    case 'own_force_routed': return '아군 패주';
    case 'own_force_recovered': return '아군 재편 완료';
    case 'own_force_rested': return `재정비 ${development.ownStrengthBefore} → ${development.ownStrengthAfter}`;
    case 'own_force_recruited': return `${development.mode==='recreate'?'재창설':'충원'} ${development.ownStrengthBefore} → ${development.ownStrengthAfter}`;
    case 'own_force_destroyed': return '아군 부대 소멸';
    case 'player_event': return '전략 사건 발생';
  }
};

const clearMapFeedback = (): void => {
  if (mapFeedbackTimer) clearTimeout(mapFeedbackTimer);
  mapFeedbackTimer = null;
  activeMapFeedback = null;
  pendingMapFeedback = null;
};

const activateMapFeedback = (feedback: MapFeedback): void => {
  if (mapFeedbackTimer) clearTimeout(mapFeedbackTimer);
  activeMapFeedback = feedback;
  mapFeedbackTimer = setTimeout(() => {
    if (activeMapFeedback === feedback) activeMapFeedback = null;
    mapFeedbackTimer = null;
    if (!tacticalBattleSession && battleScreenQueue.length === 0 && !pendingAttackCommand) render();
  }, 2600);
};

const mapFeedbackForResult = (
  result: HumanCommandResult,
  beforeView: HumanPlayView,
): MapFeedback => {
  if (result.kind === 'SCOUT') {
    const observed = result.scoutObservation?.observedForces.length ?? 0;
    return {
      territoryId: result.targetTerritoryId,
      kind: 'scout',
      label: observed > 0 ? `정찰 갱신 · 적 ${observed}개 확인` : '정찰 완료 · 적 미발견',
    };
  }
  if (result.kind === 'REDEPLOY') {
    return { territoryId: result.targetTerritoryId, kind: 'move', label: '재배치 완료' };
  }
  if (result.kind === 'WITHDRAW') {
    return { territoryId: result.targetTerritoryId, kind: 'withdraw', label: '철수 완료' };
  }
  if (result.kind === 'REST' || result.kind === 'RECRUIT') {
    return {territoryId:result.targetTerritoryId,kind:'move',label:result.kind==='REST'?'재정비 완료':'모집 완료'};
  }
  if (result.outcome === 'battle_hold') {
    return { territoryId: result.targetTerritoryId, kind: 'hold', label: '공격 저지' };
  }
  const beforeTarget = beforeView.territories.find(territory => territory.id === result.targetTerritoryId);
  if (beforeTarget && beforeTarget.ownerFactionId !== result.territoryOwnerAfter) {
    return { territoryId: result.targetTerritoryId, kind: 'capture', label: '영지 점령' };
  }
  if (result.activeFrontDepthAfter !== null) {
    return { territoryId: result.targetTerritoryId, kind: 'front', label: '전선 진전' };
  }
  return { territoryId: result.targetTerritoryId, kind: 'front', label: '공격 해결' };
};

const selectTerritoryFromMap = (territoryId: TerritoryId): void => {
  selectedTerritoryId = territoryId;
  if (session?.world.campaignId === 'western_campaign_v0_1' && westernMapScale === 'fit') {
    westernMapScale = 1;
    pendingWesternMapFocus = territoryId;
  }
  if (!session || selectedForceId) return;
  const view = buildHumanPlayView(session);
  const legal = listHumanLegalCommands(session);
  const forcesHere = view.ownForces.filter(force => force.territoryId === territoryId);
  const actionableHere = forcesHere.filter(force => legal.some(command => command.forceId === force.id));
  if (actionableHere.length === 1) {
    selectedForceId = actionableHere[0].id;
    return;
  }
  if (forcesHere.length === 1) selectedForceId = forcesHere[0].id;
};

const enqueueStrategicReactions = (
  developments: readonly HumanPublicDevelopment[],
  view: HumanPlayView,
): void => {
  if (view.winnerFactionId) return;
  const next = buildStrategicReactions(developments, view, scenarioId)
    .filter(reaction => !seenStrategicReactionIds.has(reaction.id));
  if (next.length === 0) return;
  for (const reaction of next) seenStrategicReactionIds.add(reaction.id);
  const wasEmpty = strategicReactionQueue.length === 0;
  strategicReactionQueue = [...strategicReactionQueue, ...next];
  if (wasEmpty && next[0].territoryId) selectedTerritoryId = next[0].territoryId;
};

const clearBattleCommitment = (): void => {
  localStorage.setItem(BATTLE_COMMITMENT_KEY, '');
};

let graphicsStorageBusy = false;
const withGraphicsStorageLock = async <T>(operation: () => Promise<T>): Promise<T> => {
  if (graphicsStorageBusy) throw new Error('저장 작업이 진행 중입니다.');
  graphicsStorageBusy = true;
  const wasInert = app!.inert;
  // Root inert survives innerHTML rendering and also blocks SVG map interaction.
  app!.inert = true;
  const controls = [...app!.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>('button, input, select')].map(control => ({ control, disabled: control.disabled }));
  controls.forEach(({ control }) => { control.disabled = true; });
  app!.setAttribute('aria-busy', 'true');
  try {
    return await operation();
  } finally {
    controls.forEach(({ control, disabled }) => { control.disabled = disabled; });
    app!.removeAttribute('aria-busy');
    app!.inert = wasInert;
    graphicsStorageBusy = false;
  }
};

const battleCommitmentPayload = (targetSession: HumanPlaySession, tactical: GraphicalTacticalSession, targetScenarioId: HumanScenarioId, momentIds: readonly string[]): GraphicalBattleCommitment => {
  const attackerTactics = tactical.state?.clashes.map(clash => clash.attackerTactic) ?? [];
  return {
    format: 'regional-control-graphics-battle-v2',
    campaignId: campaignIdForWorld(targetSession.world),
    scenarioId: targetScenarioId,
    playerFactionId: targetSession.playerFactionId,
    rotateFactionOrderEachRound: targetSession.rotateFactionOrderEachRound,
    world: serializeRegionalWorldState(targetSession.world),
    forceId: tactical.command.forceId,
    targetTerritoryId: tactical.command.targetTerritoryId,
    ...(tactical.attackerStrategy ? { attackerStrategy: tactical.attackerStrategy } : {}),
    attackerTactics,
    seenMomentIds:[...momentIds],
    encounterAcknowledged: tactical.encounterAcknowledged,
  };
};

const persistBattleCommitment = async (): Promise<void> => {
  const tactical = tacticalBattleSession;
  if (!session?.pendingBattleContact || !tactical) return;
  const payload = battleCommitmentPayload(session, tactical, scenarioId, [...seenStrategicReactionIds]);
  await withGraphicsStorageLock(async () => {
    await writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload));
  });
};

const restoreBattleCommitment = async (): Promise<boolean> => {
  try {
    const raw = await readBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<GraphicalBattleCommitment>;
    if (
      (parsed.format !== 'regional-control-graphics-battle-v1' && parsed.format !== 'regional-control-graphics-battle-v2') ||
      !isScenarioId(parsed.scenarioId) ||
      !isFactionId(parsed.playerFactionId) ||
      typeof parsed.rotateFactionOrderEachRound !== 'boolean' ||
      typeof parsed.world !== 'string' ||
      typeof parsed.forceId !== 'string' ||
      !isTerritoryId(parsed.targetTerritoryId) ||
      !Array.isArray(parsed.attackerTactics) ||
      parsed.attackerTactics.length > 3 ||
      !parsed.attackerTactics.every(isClashTactic) ||
      (parsed.attackerStrategy !== undefined && !isGrandStrategy(parsed.attackerStrategy)) ||
      (parsed.attackerTactics.length > 0 && !parsed.attackerStrategy) ||
      typeof parsed.encounterAcknowledged !== 'boolean'
    ) {
      throw new Error('지원하지 않는 접촉 전투 복원 형식입니다.');
    }

    const decoded=decodeHumanSessionSave(raw);
    if('selectionRequired'in decoded)throw new Error('접촉 전투 저장에 플레이어가 없습니다.');
    const restoredSession=decoded.session;
    const beforeView = buildHumanPlayView(restoredSession);
    const contact=restoredSession.pendingBattleContact;
    const replay=decoded.battleReplay;
    if(!contact||!replay)throw new Error('복원할 접촉 전투가 없습니다.');
    const command:HumanLegalCommand={kind:'ATTACK',forceId:contact.attackerForceId,targetTerritoryId:contact.targetTerritoryId,description:'저장된 접촉 전투'};

    const restoredTactical: GraphicalTacticalSession = {
      command,
      beforeView,
      opponentFactionId: contact.defenderFactionId,
      opponentForceId: contact.defenderForceId,
      opponentCommanderId: contact.defenderCommanderId,
      opponentContactEstimatedStrength: contact.estimatedStrength,
      playbackClash: null,
      encounterAcknowledged: replay.encounterAcknowledged,
    };
    if (replay.attackerStrategy) {
      const state = resolveHumanBattleTactics(
        restoredSession,
        command,
        replay.attackerStrategy,
        replay.attackerTactics,
      );
      restoredTactical.attackerStrategy = replay.attackerStrategy;
      restoredTactical.defenderStrategyCue = state.defenderStrategyCue;
      restoredTactical.state = state;
    }
    scenarioId = parsed.scenarioId;
    session = restoredSession;recruitingForceId=null;recruitingTargetTerritoryId=null;
    selectedForceId = command.forceId;
    selectedTerritoryId = command.targetTerritoryId;
    lastDevelopments = [];battleScreenQueue = [];strategicReactionQueue = [];
    seenStrategicReactionIds = new Set(decoded.seenMomentIds);pendingAttackCommand = null;
    tacticalBattleSession=restoredTactical;
    bannerMessage = '새로고침 전의 미해결 접촉 전투를 복원했습니다.';
    return true;
  } catch (error) {
    // Storage can itself be inaccessible. Cleanup must not mask the restore
    // error or prevent the start screen from rendering.
    if (!session) {
      try { clearBattleCommitment(); } catch { /* Keep the original restore error. */ }
    }
    bannerMessage = `접촉 전투 복원 실패: ${error instanceof Error ? error.message : String(error)}`;
    return false;
  }
};

const beginCampaign = (nextScenarioId: HumanScenarioId, playerFactionId: FactionId, seed: number) => {
  westernMapScale = 'fit';
  pendingWesternMapFocus = null;
  recruitingForceId = null;
  recruitingTargetTerritoryId = null;
  clearBattleCommitment();
  clearMapFeedback();
  winnerDismissed = false;
  scenarioId = nextScenarioId;
  session = {
    world: createHumanScenarioWorld(scenarioId, seed),
    playerFactionId,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId,
  };
  selectedForceId = null;
  selectedTerritoryId = null;
  battleScreenQueue = [];
  strategicReactionQueue = [];
  seenStrategicReactionIds = new Set<string>();
  pendingAttackCommand = null;
  tacticalBattleSession = null;
  const beforeOpeningView = buildHumanPlayView(session);
  const opening = advanceToPlayerPhase(session);
  lastDevelopments = opening.publicDevelopments;
  battleScreenQueue = battleScreensFromDevelopments(opening.publicDevelopments, beforeOpeningView);
  enqueueStrategicReactions(opening.publicDevelopments, buildHumanPlayView(session));
  bannerMessage = opening.aiPhasesResolved > 0
    ? `전쟁이 시작되었습니다. 첫 지휘 차례 전 다른 세력 ${opening.aiPhasesResolved}개 행동이 해결되었습니다.`
    : '전쟁이 시작되었습니다. 지도를 보고 첫 명령을 결정하세요.';
  render();
};

const saveGame = async (): Promise<void> => {
  if (!session) return;
  try {
  if (session.pendingBattleContact || localStorage.getItem(BATTLE_COMMITMENT_KEY)) {
    bannerMessage = '접촉 전투를 해결한 뒤 저장할 수 있습니다.';
    render();
    return;
  }
  const payload: GraphicalSaveFile = {
    format: 'regional-control-graphics-v2',
    campaignId: campaignIdForWorld(session.world),
    scenarioId,
    playerFactionId: session.playerFactionId,
    rotateFactionOrderEachRound: session.rotateFactionOrderEachRound,
    world: serializeRegionalWorldState(session.world),
    seenMomentIds:[...seenStrategicReactionIds],
  };
  await withGraphicsStorageLock(() => writeGraphicsSave(localStorage, SAVE_KEY, JSON.stringify(payload)));
  bannerMessage = '현재 전황을 브라우저에 저장했습니다.';
  } catch (error) {
    bannerMessage = `저장 실패: ${error instanceof Error ? error.message : String(error)}`;
  }
  render();
};

const loadGame = async (selectedPlayer?:unknown): Promise<void> => {
  try {
  if (session?.pendingBattleContact || localStorage.getItem(BATTLE_COMMITMENT_KEY)) {
    bannerMessage = '접촉 전투를 해결한 뒤 불러올 수 있습니다.';
    render();
    return;
  }
  const raw = await withGraphicsStorageLock(() => readGraphicsSave(localStorage, SAVE_KEY));
  if (!raw) {
    bannerMessage = '저장된 전황이 없습니다.';
    render();
    return;
  }

    let decoded=decodeHumanSessionSave(raw,session??undefined);
    if('selectionRequired'in decoded){
      if(typeof selectedPlayer==='string' && Object.hasOwn(decoded.world.factions,selectedPlayer)){
        decoded=decodeHumanSessionSave(raw,{world:decoded.world,scenarioId:decoded.scenarioId,playerFactionId:selectedPlayer,rotateFactionOrderEachRound:true});
      }else{
        app.innerHTML+=`<div class="raw-selection-overlay"><section><h2>저장된 판의 플레이 세력 선택</h2><p>선택을 완료하면 전황을 복원합니다.</p><select id="raw-player-select">${decoded.world.factionOrder.map(id=>`<option value="${id}">${escapeHtml(factionName(id))}</option>`).join('')}</select><button id="raw-load-confirm">선택하여 불러오기</button><button id="raw-load-cancel">취소</button></section></div>`;
        document.querySelector('#raw-load-confirm')?.addEventListener('click',()=>loadGame(document.querySelector<HTMLSelectElement>('#raw-player-select')?.value));
        document.querySelector('#raw-load-cancel')?.addEventListener('click',render);return;
      }
    }
    if('selectionRequired'in decoded)throw new Error('플레이 세력 선택을 완료하십시오.');
    const restoredSession=decoded.session;
    const beforeView=buildHumanPlayView(restoredSession);
    const advanced=!beforeView.winnerFactionId&&!beforeView.defeatReason&&beforeView.activeFactionId!==restoredSession.playerFactionId
      ? advanceToPlayerPhase(restoredSession):undefined;
    const view=buildHumanPlayView(restoredSession);
    const contact=restoredSession.pendingBattleContact;
    const restoredTactical:GraphicalTacticalSession|null=contact?{
      command:{kind:'ATTACK',forceId:contact.attackerForceId,targetTerritoryId:contact.targetTerritoryId,description:'저장된 접촉 전투'},beforeView:view,
      opponentFactionId:contact.defenderFactionId,opponentForceId:contact.defenderForceId,opponentCommanderId:contact.defenderCommanderId,
      opponentContactEstimatedStrength:contact.estimatedStrength,playbackClash:null,encounterAcknowledged:decoded.battleReplay?.encounterAcknowledged??false,
    }:null;
    if(restoredTactical&&decoded.battleReplay?.attackerStrategy){
      const replay=decoded.battleReplay;
      const state=resolveHumanBattleTactics(restoredSession,restoredTactical.command,replay.attackerStrategy!,replay.attackerTactics);
      restoredTactical.attackerStrategy=replay.attackerStrategy;
      restoredTactical.defenderStrategyCue=state.defenderStrategyCue;
      restoredTactical.state=state;
    }
    // Finish fallible persistence while the candidate session is still temporary.
    // Failure must preserve the already-running campaign and its presentation.
    if (restoredTactical) {
      const payload = battleCommitmentPayload(restoredSession, restoredTactical, restoredSession.scenarioId!, decoded.seenMomentIds);
      await withGraphicsStorageLock(async () => {
        await writeBattleCommitment(localStorage, BATTLE_COMMITMENT_KEY, JSON.stringify(payload));
      });
    }
    clearMapFeedback();
    scenarioId=restoredSession.scenarioId!;
    session=restoredSession;recruitingForceId=null;recruitingTargetTerritoryId=null;
    winnerDismissed = false;
    lastDevelopments = [];
    selectedForceId = null;
    selectedTerritoryId = null;
    battleScreenQueue = [];
    strategicReactionQueue = [];
    seenStrategicReactionIds = new Set<string>();
    pendingAttackCommand = null;
    tacticalBattleSession = null;
    seenStrategicReactionIds=new Set(decoded.seenMomentIds);
    tacticalBattleSession=restoredTactical;
    bannerMessage = '저장된 전황을 불러왔습니다.';
    if (advanced) {
      lastDevelopments = advanced.publicDevelopments;
      battleScreenQueue = battleScreensFromDevelopments(advanced.publicDevelopments, beforeView);
      enqueueStrategicReactions(advanced.publicDevelopments, buildHumanPlayView(session));
    }
  } catch (error) {
    bannerMessage = `불러오기 실패: ${error instanceof Error ? error.message : String(error)}`;
  }
  render();
};

const resultSummary = (
  result: HumanCommandResult,
  beforeView: HumanPlayView,
  beforeStrength: number,
): string => {
  const target = territoryName(buildHumanPlayView(session!), result.targetTerritoryId);
  const role = forceRole(result.forceId);
  const strengthChange = beforeStrength === result.ownStrengthAfter
    ? `병력 ${result.ownStrengthAfter.toLocaleString()}`
    : `병력 ${beforeStrength.toLocaleString()} → ${result.ownStrengthAfter.toLocaleString()}`;

  if (result.kind === 'SCOUT') {
    const observed = result.scoutObservation?.observedForces ?? [];
    if (observed.length === 0) {
      return `◉ 정찰 결과 · ${target}: 현재 확인된 적 부대 없음.`;
    }
    const contacts = observed.map(force =>
      `${forceRole(force.forceId)} 약 ${force.estimatedStrength.toLocaleString()} · ${force.believedStatus === 'routed' ? '패주' : '전투 가능'}`,
    ).join(' / ');
    return `◉ 정찰 결과 · ${target}: ${contacts}.`;
  }
  if (result.kind === 'REDEPLOY') return `${role}을 ${target}으로 재배치했습니다.`;
  if (result.kind === 'WITHDRAW') return `${role}이 전선을 접고 ${target}으로 철수했습니다.`;
  if (result.kind === 'REST' || result.kind === 'RECRUIT') return `${role} ${result.kind==='REST'?'재정비':'모집'} 완료 · ${strengthChange} · 명령력 ${result.commandBudgetAfter}`;

  if (result.outcome === 'battle_hold') {
    return `${role}의 ${target} 공격이 저지되었습니다. ${strengthChange}.`;
  }

  const beforeTarget = beforeView.territories.find(territory => territory.id === result.targetTerritoryId);
  const nowTarget = buildHumanPlayView(session!).territories.find(territory => territory.id === result.targetTerritoryId);
  if (beforeTarget && nowTarget && beforeTarget.ownerFactionId !== nowTarget.ownerFactionId) {
    return `${role}이 ${target}을 점령했습니다. ${strengthChange}.`;
  }
  if (result.activeFrontDepthAfter !== null && nowTarget) {
    return `${role}이 ${target} 전선을 밀었습니다. ${strengthChange} · 전선 ${result.activeFrontDepthAfter}/${nowTarget.controlPoints.length}.`;
  }
  return `${role}의 ${target} 공격이 해결되었습니다. ${strengthChange}.`;
};

const executeCommand = (command: HumanLegalCommand) => {
  if (!session) return;
  const beforeView = buildHumanPlayView(session);
  const historyStartIndex = session.world.history.length;
  const beforeStrength = beforeView.ownForces.find(force => force.id === command.forceId)?.strength ?? 0;
  const battleContact = session.pendingBattleContact;
  try {
    const result = executeHumanCommand(session, command);
    if (command.kind === 'ATTACK') clearBattleCommitment();
    const developments = buildHumanPublicDevelopments(session, historyStartIndex);
    if (developments.length > 0) {
      lastDevelopments = developments;
    }
    if (mapFeedbackTimer) clearTimeout(mapFeedbackTimer);
    mapFeedbackTimer = null;
    activeMapFeedback = null;
    const feedback = mapFeedbackForResult(result, beforeView);
    bannerMessage = resultSummary(result, beforeView, beforeStrength);
    pendingAttackCommand = null;
    tacticalBattleSession = null;
    battleScreenQueue = command.kind === 'ATTACK'
      ? [battleScreenFromPlayerAttack(beforeView, result, battleContact)]
      : [];
    selectedTerritoryId = command.targetTerritoryId;
    const remaining = listHumanLegalCommands(session);
    if (!remaining.some(candidate => candidate.forceId === command.forceId)) {
      selectedForceId = remaining[0]?.forceId ?? null;
      selectedTerritoryId = selectedForceId
        ? buildHumanPlayView(session).ownForces.find(force => force.id === selectedForceId)?.territoryId ?? null
        : null;
    }
    if (developments.length > 0) {
      enqueueStrategicReactions(developments, buildHumanPlayView(session));
    }
    if (command.kind === 'ATTACK') pendingMapFeedback = feedback;
    else activateMapFeedback(feedback);
  } catch (error) {
    bannerMessage = `명령 실패: ${error instanceof Error ? error.message : String(error)}`;
  }
  render();
};

const endTurn = () => {
  if (!session) return;
  try {
    clearMapFeedback();
    const beforeView = buildHumanPlayView(session);
    const advanced = endHumanPlayerPhase(session);
    lastDevelopments = advanced.publicDevelopments;
    battleScreenQueue = battleScreensFromDevelopments(advanced.publicDevelopments, beforeView);
    pendingAttackCommand = null;
    tacticalBattleSession = null;
    selectedForceId = null;
    selectedTerritoryId = null;
    enqueueStrategicReactions(advanced.publicDevelopments, buildHumanPlayView(session));
    bannerMessage = advanced.winnerFactionId
      ? `${factionName(advanced.winnerFactionId)}이 캠페인 승리 조건을 달성했습니다.`
      : `다른 세력 ${advanced.aiPhasesResolved}개 지휘 차례가 해결되었습니다. 다시 당신의 차례입니다.`;
  } catch (error) {
    bannerMessage = `턴 진행 실패: ${error instanceof Error ? error.message : String(error)}`;
  }
  render();
};

const describeDevelopment = (view: HumanPlayView, item: HumanPublicDevelopment): string => {
  if (item.kind === 'own_force_rested' || item.kind === 'own_force_recruited') {
    const action = item.kind==='own_force_rested'?'재정비':item.mode==='recreate'?'재창설':'충원';
    return `${forceRole(item.ownForceId)} ${action} · ${territoryName(view,item.territoryId)} · ${item.ownStrengthBefore.toLocaleString()} → ${item.ownStrengthAfter.toLocaleString()}`;
  }
  if (item.kind === 'territory_captured') {
    const presentation = TERRITORY_PRESENTATION_CONTENT[item.territoryId];
    if (presentation.contentStatus) {
      return `${territoryName(view, item.territoryId)} · ${factionName(item.previousOwnerFactionId)} → ${factionName(item.newOwnerFactionId)} · ${presentation.captureLine}`;
    }
    return `${territoryName(view, item.territoryId)}의 지배권이 ${factionName(item.previousOwnerFactionId)}에서 ${factionName(item.newOwnerFactionId)}으로 넘어갔습니다.`;
  }
  if (item.kind === 'front_changed') {
    const presentation = TERRITORY_PRESENTATION_CONTENT[item.territoryId];
    if (item.direction === 'advanced' && presentation.contentStatus) {
      return `${territoryName(view, item.territoryId)} · ${factionName(item.attackerFactionId)} ${presentation.frontAdvanceLine} · 전선 깊이 ${item.depth}.`;
    }
    const verb = item.direction === 'advanced' ? '전진' : item.direction === 'countered' ? '밀려남' : '철수';
    return `${territoryName(view, item.territoryId)} 전선: ${factionName(item.attackerFactionId)} ${verb} · 깊이 ${item.depth}.`;
  }
  if (item.kind === 'own_battle') {
    const opponentAfter = item.opponentStatusAfter === 'destroyed'
      ? '적 전멸'
      : `적 약 ${item.opponentEstimatedStrengthAfter.toLocaleString()}${item.opponentStatusAfter === 'routed' ? ' · 패주' : ''}`;
    return `${forceRole(item.ownForceId)} 전투 ${item.result === 'won' ? '승리' : item.result === 'held' ? '방어 성공' : '패배'} · 아군 ${item.ownStrengthAfter.toLocaleString()} · ${opponentAfter}.`;
  }
  if (item.kind === 'own_force_routed') {
    return `${forceRole(item.ownForceId)}이 패주해 ${territoryName(view, item.toTerritoryId)}으로 물러났습니다.`;
  }
  if (item.kind === 'own_force_recovered') {
    return `${forceRole(item.ownForceId)}이 ${territoryName(view, item.territoryId)}에서 재편을 마쳤습니다.`;
  }
  if (item.kind === 'own_force_destroyed') {
    return `${forceRole(item.ownForceId)}이 ${territoryName(view, item.fromTerritoryId)}에서 전멸했습니다.`;
  }
  return `${territoryName(view, item.territoryId)}에서 전략 사건이 발생했습니다.`;
};

const renderSetup = () => {
  const scenarioOptions = Object.values(HUMAN_SCENARIOS).sort((a,b)=>Number(b.id==='western_campaign')-Number(a.id==='western_campaign'))
    .map(scenario => `<option value="${scenario.id}">${escapeHtml(scenario.title)} — ${escapeHtml(scenario.subtitle)}</option>`)
    .join('');
  let hasSave = false;
  try { hasSave = Boolean(localStorage.getItem(SAVE_KEY)); } catch { /* Storage denial is shown below. */ }

  app.innerHTML = `
    <main class="setup-shell">
      <section class="setup-card">
        <div class="setup-introduction">
        <div class="setup-crest-row" aria-hidden="true">${(['kingdom', 'empire', 'league'] as const).map(factionId => renderFactionEmblem(factionId)).join('')}</div>
        <p class="eyebrow">BORDERLAND CHRONICLES</p>
        <h1>서부<br />군웅전</h1>
        <p class="setup-lead">영지 전선을 읽고, 두 부대에 한정된 명령을 투자해 시나리오의 승리 조건을 달성하십시오.</p>
        <span class="setup-edition">15개의 깃발, 49개의 영지. 당신의 전선을 그리십시오.</span>
        </div>
        <div class="setup-options">
        <h2>새 전쟁을 시작합니다</h2>
        ${bannerMessage.startsWith('접촉 전투 복원 실패') ? `<p class="message-banner" role="alert">${escapeHtml(bannerMessage)}</p>` : ''}
        <label>시나리오
          <select id="scenario-select">${scenarioOptions}</select>
        </label>
        <label>플레이 세력
          <select id="faction-select">
            ${WESTERN_FACTION_IDS.map(id=>`<option value="${id}">${escapeHtml(factionName(id))} — ${escapeHtml(FACTION_PRESENTATION_CONTENT[id].subtitle)}</option>`).join('')}
          </select>
        </label>
        <label>전쟁 시드
          <input id="seed-input" type="number" value="42" step="1" />
        </label>

        <div class="setup-actions">
          <button class="primary" id="start-button">전쟁 시작</button>
          <button id="load-button" ${hasSave ? '' : 'disabled'}>저장된 전황 불러오기</button>
        </div>

        <div class="design-note">
          <strong>지휘 안내</strong>
          <span>지도에서 부대를 고르고 공격·정찰·재배치·철수를 지시합니다. 각 명령은 지휘력과 해당 부대의 행동을 소비합니다.</span>
        </div>
        </div>
      </section>
    </main>`;

  document.querySelector<HTMLSelectElement>('#scenario-select')?.addEventListener('change',()=>{
    const western=document.querySelector<HTMLSelectElement>('#scenario-select')?.value==='western_campaign';
    const select=document.querySelector<HTMLSelectElement>('#faction-select');
    if(select)select.innerHTML=(western?WESTERN_FACTION_IDS:['kingdom','empire','league']).map(id=>`<option value="${id}">${escapeHtml(factionName(id))}</option>`).join('');
  });
  document.querySelector<HTMLButtonElement>('#start-button')?.addEventListener('click', () => {
    const scenario = document.querySelector<HTMLSelectElement>('#scenario-select')?.value;
    const faction = document.querySelector<HTMLSelectElement>('#faction-select')?.value;
    const seedValue = Number(document.querySelector<HTMLInputElement>('#seed-input')?.value ?? '42');
    if (!isScenarioId(scenario) || !isFactionId(faction) || !Number.isFinite(seedValue)) return;
    beginCampaign(scenario, faction, seedValue);
  });
  document.querySelector<HTMLButtonElement>('#load-button')?.addEventListener('click', loadGame);
};

const render = () => {
  activeBattleCanvasPlayback?.stop();
  activeBattleCanvasPlayback = null;
  if (!session) {
    renderSetup();
    return;
  }

  const view = buildHumanPlayView(session);
  const western=scenarioId==='western_campaign';
  const positions=western?WESTERN_MAP_POSITIONS:GRAPHICS_TERRITORY_POSITIONS;
  const polygons=western?WESTERN_MAP_POLYGONS:GRAPHICS_TERRITORY_POLYGONS;
  const order=western?WESTERN_MAP_ORDER:GRAPHICS_TERRITORY_ORDER;
  const scenario = HUMAN_SCENARIOS[scenarioId];
  const legal = listHumanLegalCommands(session);
  const counts = factionCounts(view);
  const winner = view.winnerFactionId;
  const nextPlayerPhases = winner ? [] : previewNextPlayerPhases(session);
  const selectedForce = view.ownForces.find(force => force.id === selectedForceId) ?? null;
  const selectedTerritory = view.territories.find(territory => territory.id === selectedTerritoryId) ?? null;
  const selectedForceCommands = selectedForceId ? legal.filter(command => command.forceId === selectedForceId) : [];
  const legalTargetIds = new Set(selectedForceCommands.map(command => command.targetTerritoryId));
  const attackTargetIds = new Set(
    selectedForceCommands.filter(command => command.kind === 'ATTACK').map(command => command.targetTerritoryId),
  );
  const scoutTargetIds = new Set(
    selectedForceCommands.filter(command => command.kind === 'SCOUT').map(command => command.targetTerritoryId),
  );

  const adjacencyPairs = new Set<string>();
  const links: string[] = [];
  const visibleTerritoryOrder = order.filter(territoryId =>
    view.territories.some(territory => territory.id === territoryId),
  );
  for (const territory of view.territories) {
    for (const adjacentId of territory.adjacentTerritoryIds) {
      const key = [territory.id, adjacentId].sort().join('|');
      if (adjacencyPairs.has(key)) continue;
      adjacencyPairs.add(key);
      const a = positions[territory.id];
      const b = positions[adjacentId];
      links.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`);
    }
  }

  const territoryNodes = visibleTerritoryOrder.map(territoryId => {
    const territory = view.territories.find(candidate => candidate.id === territoryId)!;
    const position = positions[territoryId];
    const ownForces = view.ownForces.filter(force => force.territoryId === territoryId);
    const enemyReports = view.enemyReports.filter(report => report.believedTerritoryId === territoryId);
    const emptyObservation = view.emptyTerritoryObservations.find(observation => observation.territoryId === territoryId);
    const front = territory.activeFront;
    const defensePercent = Math.round(territory.defense * 100);
    const feedback = activeMapFeedback?.territoryId === territory.id ? activeMapFeedback : null;
    const recentChanges = lastDevelopments
      .filter(development => developmentTerritoryId(development) === territory.id)
      .slice(-2);
    const recentChangeHtml = recentChanges.length > 0
      ? `<div class="recent-change-stack" aria-label="최근 공개 변화">
          ${recentChanges.map(development => `<span>${renderVisualIcon(development.kind === 'own_force_recovered' ? 'recovering' : 'recent_change')}${escapeHtml(developmentMapLabel(development))}</span>`).join('')}
        </div>`
      : '';
    const targetCommands = selectedForceCommands.filter(command => command.targetTerritoryId === territory.id);
    const mapQuickActions = targetCommands.length > 0
      ? `<div class="map-quick-actions" aria-label="${escapeHtml(territory.name)} 명령">
          ${targetCommands.map(command => `
            <button
              class="map-command map-command-${command.kind.toLowerCase()}"
              data-map-command-index="${legal.indexOf(command)}"
              title="${escapeHtml(commandName(command))} · ${escapeHtml(territory.name)}"
            ><span>${commandIcon(command)}</span><b>${commandName(command)}</b><small>${command.kind==='RECRUIT'?'-2 명령력':'-1 명령력'}</small></button>`).join('')}
        </div>`
      : '';
    const forceHtml = ownForces.map(force => `
      <button class="force-token ${selectedForceId === force.id ? 'selected' : ''} ${force.status === 'routed' ? 'routed' : ''}"
        data-force-id="${force.id}" data-force-territory-id="${force.territoryId}" title="${escapeHtml(commanderDisplayName(view.playerFactionId, force.commanderId))} · ${force.strength.toLocaleString()}">
        <span class="force-token-icon">${forceRoleIcon(force.id)}<i class="force-token-status">${forceStatusIcon(force, forceStatusLabel(force))}</i></span>
        <span class="force-token-copy"><b>${forceRole(force.id)}</b><small>클릭해 지휘</small></span>
        <strong>${force.strength.toLocaleString()}</strong>
      </button>`).join('');
    const intelHtml = enemyReports.length > 0
      ? `<div class="intel-stack">
          ${enemyReports.map(report => {
            const freshnessLabel = report.freshness === 'CURRENT'
              ? '최신'
              : report.freshness === 'RECENT'
                ? '최근'
                : '오래됨';
            return `<div class="intel-card freshness-${report.freshness.toLowerCase()}">
              <span class="intel-icon">${renderVisualIcon('scout')}</span>
              <span class="intel-copy">
                <b>적 ${forceRole(report.forceId)} · 약 ${report.estimatedStrength.toLocaleString()}</b>
                <small>${freshnessLabel} · ${report.believedStatus === 'routed' ? '패주 보고' : '전투 가능 보고'}</small>
              </span>
            </div>`;
          }).join('')}
        </div>`
      : emptyObservation
        ? `<div class="intel-card empty freshness-${emptyObservation.freshness.toLowerCase()}">
            <span class="intel-icon">${renderVisualIcon('scout')}</span>
            <span class="intel-copy"><b>적 부대 미발견</b><small>${emptyObservation.freshness === 'CURRENT' ? '최신 관측' : emptyObservation.freshness === 'RECENT' ? '최근 관측' : '오래된 관측'}</small></span>
          </div>`
        : territory.ownerFactionId !== view.playerFactionId
          ? `<div class="intel-card unknown"><span class="intel-icon">${renderVisualIcon('unknown_intel')}</span><span class="intel-copy"><b>적 정보 없음</b><small>정찰 필요</small></span></div>`
          : '';
    if(western)return `<button class="western-node ${selectedTerritoryId===territory.id?'selected':''} ${legalTargetIds.has(territory.id)?'legal-target':''} ${front?'contested':''}" style="left:${position.x}%;top:${position.y}%;--country-color:${westernColor(territory.ownerFactionId)}" data-territory-id="${territory.id}" title="${escapeHtml(territory.name)} · ${escapeHtml(factionName(territory.ownerFactionId))}${front?' · 전선 '+front.depth+'/'+front.totalControlPoints:''}">${visibleTerritoryOrder.indexOf(territoryId)+1}${ownForces.length?'⚑':''}${front?'!':''}</button>`;
    return `
      <div class="territory-node faction-${territory.ownerFactionId} ${selectedTerritoryId === territory.id ? 'selected' : ''} ${legalTargetIds.has(territory.id) ? 'legal-target has-map-actions' : ''} ${attackTargetIds.has(territory.id) ? 'attack-target' : ''} ${scoutTargetIds.has(territory.id) ? 'scout-target' : ''} ${recentChanges.length > 0 ? 'recent-change' : ''} ${feedback ? `map-feedback feedback-${feedback.kind}` : ''}"
        style="left:clamp(var(--node-edge, 74px), ${position.x}%, calc(100% - var(--node-edge, 74px)));top:${position.y}%" data-territory-id="${territory.id}" role="button" tabindex="0">
        ${feedback ? `<span class="map-feedback-badge">${escapeHtml(feedback.label)}</span>` : ''}
        <span class="territory-sigil">${renderFactionEmblem(territory.ownerFactionId)}</span>
        <span class="territory-owner">${factionName(territory.ownerFactionId)}</span>
        <strong>${escapeHtml(territory.name)}</strong>
        <small>${escapeHtml(TERRITORY_PRESENTATION_CONTENT[territory.id].shortRole)}</small>
        <div class="territory-metrics">
          <span class="territory-defense ${defensePercent > 0 ? 'fortified' : 'normal'}">◆ ${defensePercent > 0 ? `방어 +${defensePercent}%` : '일반 방어'}</span>
          <span class="territory-depth">거점 ${territory.activeFront?.depth ?? 0}/${territory.controlPoints.length}</span>
        </div>
        ${front ? `<span class="front-badge front-attacker-${front.attackerFactionId}">${factionName(front.attackerFactionId)} 공세 ${front.depth}/${front.totalControlPoints}</span>` : ''}
        <span class="territory-adjacencies">연결: ${territory.adjacentTerritoryIds.map(id => escapeHtml(territoryName(view, id))).join(' · ')}</span>
        ${recentChangeHtml}
        <div class="territory-tokens">${forceHtml}${intelHtml}</div>
        ${mapQuickActions}
      </div>`;
  }).join('');

  const territoryRegions = visibleTerritoryOrder.map(territoryId => {
    const territory = view.territories.find(candidate => candidate.id === territoryId)!;
    const feedback = activeMapFeedback?.territoryId === territoryId ? activeMapFeedback : null;
    const hasRecentChange = lastDevelopments.some(development => developmentTerritoryId(development) === territoryId);
    return `<polygon
      class="territory-region faction-${territory.ownerFactionId} ${selectedTerritoryId === territoryId ? 'selected' : ''} ${legalTargetIds.has(territoryId) ? 'legal-target' : ''} ${attackTargetIds.has(territoryId) ? 'attack-target' : ''} ${scoutTargetIds.has(territoryId) ? 'scout-target' : ''} ${territory.activeFront ? 'front-active' : ''} ${hasRecentChange ? 'recent-change' : ''} ${feedback ? `map-feedback feedback-${feedback.kind}` : ''}"
      data-territory-region-id="${territoryId}"
      style="${western?`fill:${westernColor(territory.ownerFactionId)};stroke:${selectedTerritoryId===territoryId?'#fff0a1':'#eee1bc'}`:''}" points="${polygons[territoryId]}"
    />`;
  }).join('');

  const selectedTerritoryOwnForces = selectedTerritory
    ? view.ownForces.filter(force => force.territoryId === selectedTerritory.id)
    : [];
  const forceCards = selectedTerritoryOwnForces.map(force => {
    const commander = FACTION_PRESENTATION_CONTENT[view.playerFactionId].commanders[force.commanderId];
    const actionable = legal.some(command => command.forceId === force.id);
    const forceStateClass = force.status === 'routed'
      ? 'routed'
      : force.actedThisRound
        ? 'acted'
        : actionable
          ? 'actionable'
          : 'waiting';
    return `
      <button class="force-card ${forceStateClass} ${selectedForceId === force.id ? 'selected' : ''}" data-force-id="${force.id}" data-force-territory-id="${force.territoryId}">
        ${renderPortrait(view.playerFactionId, force.id, commander?.name ?? forceRole(force.id))}
        <span class="force-card-copy"><strong>${escapeHtml(commander?.name ?? forceRole(force.id))}</strong><small>${forceRoleIcon(force.id)}${forceRole(force.id)} · ${escapeHtml(territoryName(view, force.territoryId))}</small>${commander?.oneLine ? `<small class="force-card-personality">${escapeHtml(commander.oneLine)}</small>` : ''}${commander?.identityStatus ? '<small class="force-card-prototype">인물 시안</small>' : ''}${actionable ? '<em>다음 명령 가능</em>' : ''}</span>
        <span class="force-stats"><b>${force.strength.toLocaleString()}</b><small>${forceStatusIcon(force)}${force.status === 'routed' ? '패주' : force.actedThisRound ? '행동 완료' : actionable ? '명령 가능' : '대기'}</small></span>
      </button>`;
  }).join('');

  const detailHtml = selectedTerritory
    ? renderTerritoryDetail(view, selectedTerritory.id)
    : renderFactionContext(view, scenario);

  const actionHtml = renderActions(view, legal, selectedForceId, selectedTerritoryId);
  const developmentsHtml = lastDevelopments.length > 0
    ? lastDevelopments.slice(-6).map(item => `<li>${escapeHtml(describeDevelopment(view, item))}</li>`).join('')
    : '<li class="muted">이번 지휘 차례 전에 공개된 새로운 변화가 없습니다.</li>';

  app.innerHTML = `
    <main class="game-shell ${western?'western-campaign':''}">
      <header class="topbar">
        <div>
          <p class="eyebrow">${escapeHtml(scenario.title)}</p>
          <h1>${factionName(view.playerFactionId)} 지휘부</h1>
        </div>
        <div class="round-box">
          <span>ROUND</span><strong>${view.round}</strong>
        </div>
        <div class="budget-box">
          <span>명령력</span>
          <strong>${view.commandBudget} / ${view.maxCommandBudget}</strong>
          <div class="budget-pips" aria-label="남은 명령력 ${view.commandBudget} / ${view.maxCommandBudget}">
            ${Array.from({ length: view.maxCommandBudget }, (_, index) => `<i class="${index < view.commandBudget ? 'available' : 'spent'}"></i>`).join('')}
          </div>
        </div>
        <div class="toolbar">
          <button id="session-copy-summary-button">세션 기록</button>
          <button id="save-button" ${session.pendingBattleContact ? 'disabled' : ''}>${session.pendingBattleContact ? '전투 중 저장 불가' : '저장'}</button>
          <button id="load-button" ${session.pendingBattleContact ? 'disabled' : ''}>${session.pendingBattleContact ? '전투 중 불러오기 불가' : '불러오기'}</button>
          <button id="new-button" ${session.pendingBattleContact ? 'disabled' : ''}>새 전쟁</button>
        </div>
      </header>

      <div class="scorebar-shell">
        ${scenarioId==='western_campaign'?`<div class="scorebar-scroll-hint" aria-hidden="true">↔ 좌우로 넘겨 전체 ${view.factionOrder.length}국 보기</div>`:''}
        <section class="scorebar" ${scenarioId==='western_campaign'?`role="region" tabindex="0" aria-label="${view.factionOrder.length}개국 영지 점유 현황. 좌우 방향키로 이동할 수 있습니다."`:''}>
          ${view.factionOrder.map(id=>`<span class="score faction-${id}">${renderFactionEmblem(id)}${escapeHtml(factionName(id))} <b>${counts[id]}/${view.territories.length}</b></span>`).join('')}
          <span class="victory-rule">${escapeHtml(campaignGoalLabel(scenario))}</span>
          <span class="victory-progress">${escapeHtml(campaignGoalProgress(view, scenario))}</span>
        </section>
      </div>

      <section class="initiative-bar">
        <span class="initiative-label">이번 Round</span>
        ${view.factionOrder.map(factionId => `
          <span class="initiative-chip faction-${factionId} ${factionId === view.activeFactionId ? 'current' : ''}">
            ${factionName(factionId)}${factionId === view.activeFactionId ? ' · 현재' : ''}
          </span>`).join('')}
        <span class="initiative-next">
          지휘 종료 후: ${nextPlayerPhases.length > 0 ? nextPlayerPhases.map(factionName).join(' → ') : '바로 다음 내 차례'}
        </span>
      </section>

      <section class="message-banner">${escapeHtml(bannerMessage)}</section>
      ${western?`<details class="western-public-chronicle"><summary>공개 전황 기록 · ${buildHumanPublicDevelopments(session,0).length}건</summary><ol>${buildHumanPublicDevelopments(session,0).map(d=>`<li>R${d.round} · ${escapeHtml(describeDevelopment(view,d))}</li>`).join('')}</ol></details>`:''}

      <div class="workspace">
        ${renderOwnCommandColumn(view, legal)}
        <section class="map-column">
            <div class="map-command-guide ${selectedForce ? 'target-step' : 'force-step'}">
              <span class="guide-step ${selectedForce ? 'done' : 'active'}"><b>1</b> 부대 선택</span>
              <i>→</i>
              <span class="guide-step ${selectedForce ? 'active' : ''}"><b>2</b> 지도에서 공격·정찰·재배치·철수</span>
              ${selectedForce
                ? `<strong>${escapeHtml(commanderDisplayName(view.playerFactionId, selectedForce.commanderId))} 지휘 중 · 행동 1회 · 명령력 1 소모</strong>`
                : '<strong>선봉군이나 수비군을 선택하세요</strong>'}
            </div>
      ${western?`<div class="western-map-toolbar"><label>지도 보기 <select id="western-map-zoom"><option value="fit" ${westernMapScale==='fit'?'selected':''}>전체 판도</option>${[1,1.5,2].map(n=>`<option value="${n}" ${westernMapScale===n?'selected':''}>${n*100}%</option>`).join('')}</select></label><small>숫자=영지 · ⚑=아군 · !=전선<br>${westernMapScale==='fit'?'영지 선택 → 상세 지도':'지도 안에서 스크롤 · 이동은 표시 통로만'}</small></div><div class="western-map-viewport ${westernMapScale==='fit'?'western-overview':''}">`:''}
      <div style="${western && westernMapScale!=='fit'?`width:${westernMapScale*100}%`:''}" class="map-board ${selectedForce ? 'command-mode' : ''} ${view.territories.length >= 9 ? 'map-density-nine' : ''}">
            <svg class="territory-map" viewBox="${western?'0 0 915 975':'0 0 1000 700'}" preserveAspectRatio="none" aria-hidden="true">${western?'<image href="/assets/western/world-geography-v08.png" width="1536" height="1024"/>':''}${territoryRegions}${western?WESTERN_MAP_PASSAGES.map(p=>`<polyline class="western-passage" points="${p.polyline.map(point=>point.join(',')).join(' ')}"/>`).join(''):''}</svg>
            <svg class="map-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${western?'':links.join('')}</svg>
            <div class="map-center" ${western?'hidden':''}>
          <span>${view.territories.length}영지 전쟁</span>
              <strong>${selectedForce
                ? `${escapeHtml(commanderDisplayName(view.playerFactionId, selectedForce.commanderId))} 선택 · 지도에서 명령`
                : '부대를 선택하세요'}</strong>
            </div>
            ${territoryNodes}
          </div>${western?'</div>':''}

          ${western?`<label class="western-territory-picker">영지 찾기<select id="western-territory-select"><option value="">영지 선택 · 49개</option>${WESTERN_MAP_ORDER.map(id=>view.territories.find(t=>t.id===id)!).map((t,i)=>`<option value="${t.id}" ${selectedTerritoryId===t.id?'selected':''}>${i+1}. ${escapeHtml(t.name)} · ${escapeHtml(factionName(t.ownerFactionId))}${t.activeFront?' [전선]':''}</option>`).join('')}</select></label>`:''}
          ${selectedTerritory ? `<div class="force-strip">
            <div class="section-heading"><span>${escapeHtml(selectedTerritory.name)} 주둔 아군</span><small>선택한 지역의 부대만 표시됩니다.</small></div>
            ${forceCards || '<div class="force-strip-empty">이 지역에 주둔 중인 아군 부대가 없습니다.</div>'}
          </div>` : ''}
        </section>

        <aside class="side-panel">
          <div class="field-report-content">
          ${scenarioId==='western_campaign'?`${actionHtml}<details class="western-territory-details"><summary>영지·세력 상세 정보</summary>${detailHtml}</details>`:`${detailHtml}${actionHtml}` }
          <section class="panel-block developments">
            <div class="section-heading"><span>최근 전황</span></div>
            <ul>${developmentsHtml}</ul>
          </section>
          </div>
          <button class="end-turn ${legal.length === 0 ? 'attention' : 'secondary'}" id="end-turn-button" ${winner || view.defeatReason || session.pendingBattleContact ? 'disabled' : ''}>
            <strong>${session.pendingBattleContact
              ? '전투 해결 중 · 지휘 종료 불가'
              : legal.length === 0
                ? '이번 지휘 완료 → 다른 세력 진행'
                : '지휘 종료 → 다른 세력 진행'}</strong>
            <small>${session.pendingBattleContact
              ? '접촉 전투를 먼저 해결하세요'
              : legal.length === 0
                ? '실행 가능한 명령이 더 없습니다'
                : `남은 명령력 ${view.commandBudget} · 원하면 지금 턴을 마칠 수 있습니다`}</small>
          </button>
        </aside>
      </div>

      ${view.defeatReason?`<section class="western-defeat" role="status"><h2>캠페인 종료 · 패배</h2><p>${view.defeatReason==='no_forces'?'지휘할 부대를 잃었습니다.':'영지와 침공 전선을 모두 잃었습니다.'}</p></section>`:''}
      ${winner && !winnerDismissed ? renderWinner(view, winner, buildHumanFunSessionSummary(session)) : ''}
      ${tacticalBattleSession ? renderTacticalBattleScreen(view, tacticalBattleSession) : ''}
      ${!tacticalBattleSession && battleScreenQueue[0] ? renderBattleScreen(view, battleScreenQueue[0]) : ''}
      ${!tacticalBattleSession && !battleScreenQueue[0] && strategicReactionQueue[0] ? renderStrategicReaction(view, strategicReactionQueue[0]) : ''}
      ${!tacticalBattleSession && !battleScreenQueue[0] && !strategicReactionQueue[0] && pendingAttackCommand ? renderPreBattleScreen(view, pendingAttackCommand) : ''}
    </main>`;

  document.querySelector<HTMLSelectElement>('#western-map-zoom')?.addEventListener('change',event=>{
    const raw=(event.currentTarget as HTMLSelectElement).value;
    const value=raw==='fit'?'fit':Number(raw);
    if(value==='fit'||[1,1.5,2].includes(value)){westernMapScale=value;render();}
  });
  document.querySelector<HTMLSelectElement>('#western-territory-select')?.addEventListener('change',event=>{
    const id=(event.currentTarget as HTMLSelectElement).value;if(id && view.territories.some(t=>t.id===id)){selectTerritoryFromMap(id);render();}
  });
  wireGameEvents();
  if (western && pendingWesternMapFocus) {
    const viewport = document.querySelector<HTMLElement>('.western-map-viewport');
    const node = document.querySelector<HTMLElement>(`.western-node[data-territory-id="${pendingWesternMapFocus}"]`);
    if (viewport && node) {
      const frame = viewport.getBoundingClientRect(), target = node.getBoundingClientRect();
      viewport.scrollTo({ left: viewport.scrollLeft + target.left - frame.left + target.width / 2 - frame.width / 2,
        top: viewport.scrollTop + target.top - frame.top + target.height / 2 - frame.height / 2 });
    }
    pendingWesternMapFocus = null;
  }
  mountBattleCanvasPlayback();
};

const opponentReportAt = (
  view: HumanPlayView,
  territoryId: TerritoryId,
  opponentFactionId: FactionId,
) => view.enemyReports.find(report =>
  report.believedTerritoryId === territoryId && report.forceId.startsWith(`${opponentFactionId}_`),
);

const battleScreenFromPlayerAttack = (
  beforeView: HumanPlayView,
  result: HumanCommandResult,
  battleContact?: HumanBattleContact,
): GraphicalBattleScreen => {
  const ownForce = beforeView.ownForces.find(force => force.id === result.forceId);
  const targetBefore = beforeView.territories.find(territory => territory.id === result.targetTerritoryId)!;
  const opponentFactionId = battleContact?.defenderFactionId ?? (
    targetBefore.ownerFactionId !== beforeView.playerFactionId
      ? targetBefore.ownerFactionId
      : targetBefore.activeFront?.attackerFactionId ?? targetBefore.ownerFactionId
  );
  const report = opponentReportAt(beforeView, result.targetTerritoryId, opponentFactionId);
  const ownerChanged = targetBefore.ownerFactionId !== result.territoryOwnerAfter;
  const headline = result.outcome === 'battle_hold'
    ? '공격 저지'
    : ownerChanged
      ? (result.outcome === 'unopposed_advance' ? '무수비 점령' : '영지 점령')
      : result.activeFrontDepthAfter !== null
        ? (result.outcome === 'unopposed_advance' ? '무수비 전선 진전' : '방어선 돌파 · 전선 진전')
        : '공격 성공';

  return {
    territoryId: result.targetTerritoryId,
    perspective: 'attack',
    ownFactionId: beforeView.playerFactionId,
    ownForceId: result.forceId,
    ownCommanderId: ownForce?.commanderId,
    ownStrengthBefore: ownForce?.strength ?? result.ownStrengthAfter,
    ownStrengthAfter: result.ownStrengthAfter,
    opponentFactionId,
    ...(battleContact ? {
      opponentEstimate: {
        forceId: battleContact.defenderForceId,
        commanderId: battleContact.defenderCommanderId,
        strength: battleContact.estimatedStrength,
        freshness: 'CURRENT' as const,
        status: battleContact.defenderStatus,
      },
    } : report ? {
      opponentEstimate: {
        forceId: report.forceId,
        strength: report.estimatedStrength,
        freshness: report.freshness,
        status: report.believedStatus,
      },
    } : {}),
    ...(result.opponentObservationAfter ? {
      opponentEstimateAfter: {
        strength: result.opponentObservationAfter.estimatedStrength,
        status: result.opponentObservationAfter.status,
      },
    } : {}),
    result: result.outcome === 'battle_hold' ? 'loss' : result.outcome === 'unopposed_advance' ? 'unopposed' : 'win',
    headline,
    round: beforeView.round,
    commandBudgetAfter: result.commandBudgetAfter,
    activeFrontDepthAfter: result.activeFrontDepthAfter,
    territoryOwnerAfter: result.territoryOwnerAfter,
  };
};

const battleScreensFromDevelopments = (
  developments: HumanPublicDevelopment[],
  beforeView: HumanPlayView,
): GraphicalBattleScreen[] => developments
  .filter((item): item is Extract<HumanPublicDevelopment, { kind: 'own_battle' }> => item.kind === 'own_battle')
  .map(item => {
    const ownForce = beforeView.ownForces.find(force => force.id === item.ownForceId);
    const won = item.result === 'won' || item.result === 'held';
    const headline = item.ownRole === 'defender'
      ? (won ? '방어 성공' : '방어선 돌파 허용')
      : (won ? '공격 성공' : '공격 실패');
    return {
      territoryId: item.territoryId,
      perspective: item.ownRole === 'defender' ? 'defense' as const : 'attack' as const,
      ownFactionId: beforeView.playerFactionId,
      ownForceId: item.ownForceId,
      ownCommanderId: ownForce?.commanderId,
      ownStrengthBefore: item.ownStrengthBefore,
      ownStrengthAfter: item.ownStrengthAfter,
      opponentFactionId: item.opponentFactionId,
      opponentEstimate: {
        forceId: item.opponentForceId,
        strength: item.opponentEstimatedStrengthBefore,
        freshness: 'CURRENT' as const,
        status: 'ready' as const,
      },
      opponentEstimateAfter: {
        strength: item.opponentEstimatedStrengthAfter,
        status: item.opponentStatusAfter,
      },
      result: won ? 'win' as const : 'loss' as const,
      headline,
      round: item.round,
    };
  });

const renderOwnBattleSide = (screen: GraphicalBattleScreen, side: 'attack' | 'defense'): string => {
  const loss = Math.max(0, screen.ownStrengthBefore - screen.ownStrengthAfter);
  const lossPercent = screen.ownStrengthBefore > 0 ? Math.round((loss / screen.ownStrengthBefore) * 100) : 0;
  const commander = screen.ownCommanderId
    ? commanderDisplayName(screen.ownFactionId, screen.ownCommanderId)
    : commanderName(screen.ownFactionId, screen.ownForceId);
  return `
    <section class="battle-side ${side === 'attack' ? 'attacker' : 'defender'} faction-${screen.ownFactionId}">
      <p class="battle-side-label">${side === 'attack' ? 'ATTACK · 공격' : 'DEFENSE · 방어'}</p>
      ${renderPortrait(screen.ownFactionId, screen.ownForceId, commander, 'large', screen.ownCommanderId)}
      <h3>${factionName(screen.ownFactionId)}</h3>
      <strong>${escapeHtml(commander)}</strong>
      <span>${forceRole(screen.ownForceId)}</span>
      <div class="battle-strength"><b>${screen.ownStrengthBefore.toLocaleString()}</b><span>→</span><b>${screen.ownStrengthAfter.toLocaleString()}</b></div>
      <small>아군 손실 ${loss.toLocaleString()} · ${lossPercent}%</small>
    </section>`;
};

const renderOpponentBattleSide = (screen: GraphicalBattleScreen, side: 'attack' | 'defense'): string => {
  if (screen.result === 'unopposed' && side === 'defense') {
    return `
      <section class="battle-side defender unopposed">
        <p class="battle-side-label">DEFENSE · 방어</p>
        <h3>수비 부대 없음</h3>
        <strong>무수비 지역</strong>
        <span>전투 없이 진격</span>
      </section>`;
  }

  const estimate = screen.opponentEstimate;
  const estimateAfter = screen.opponentEstimateAfter;
  const knownCommander = estimate
    ? estimate.commanderId
      ? commanderDisplayName(screen.opponentFactionId, estimate.commanderId)
      : commanderName(screen.opponentFactionId, estimate.forceId)
    : null;
  return `
    <section class="battle-side ${side === 'attack' ? 'attacker' : 'defender'} faction-${screen.opponentFactionId}">
      <p class="battle-side-label">${side === 'attack' ? 'ATTACK · 공격' : 'DEFENSE · 방어'}</p>
      ${estimate
        ? renderPortrait(screen.opponentFactionId, estimate.forceId, knownCommander ?? '적 지휘관', 'large', estimate.commanderId)
        : `<div class="commander-portrait large unknown faction-${screen.opponentFactionId}"><span class="portrait-mark">${renderFactionEmblem(screen.opponentFactionId)}</span>${renderVisualIcon('unknown_intel', '적 지휘관 정보 불명')}</div>`}
      <h3>${factionName(screen.opponentFactionId)}</h3>
      <strong>${escapeHtml(knownCommander ?? (side === 'attack' ? '적 공격부대' : '적 수비부대'))}</strong>
      <span>${estimate ? `${estimate.commanderId ? '전투 접촉' : '마지막 보고'} 약 ${estimate.strength.toLocaleString()} · ${estimate.freshness}` : '병력 정보 불명'}</span>
      <div class="battle-strength uncertain"><b>${estimate ? `~${estimate.strength.toLocaleString()}` : '?'}</b><span>→</span><b>${estimateAfter ? (estimateAfter.status === 'destroyed' ? '전멸' : `~${estimateAfter.strength.toLocaleString()}`) : '?'}</b></div>
      <small>${estimateAfter ? `전투 후 추정 · ${estimateAfter.status === 'routed' ? '패주' : estimateAfter.status === 'destroyed' ? '부대 소멸' : '전투 가능'} · 500 단위` : '전투 후 잔존 병력 미확인'}</small>
    </section>`;
};

const renderBattleScreen = (view: HumanPlayView, screen: GraphicalBattleScreen): string => {
  const target = territoryName(view, screen.territoryId);
  const playerAttacking = screen.perspective === 'attack';
  const playerWon = screen.result === 'win' || screen.result === 'unopposed';
  const left = playerAttacking
    ? renderOwnBattleSide(screen, 'attack')
    : renderOpponentBattleSide(screen, 'attack');
  const right = playerAttacking
    ? renderOpponentBattleSide(screen, 'defense')
    : renderOwnBattleSide(screen, 'defense');
  const status = screen.commandBudgetAfter !== undefined
    ? `<span>명령력 잔여 <b>${screen.commandBudgetAfter}</b></span>`
    : `<span>Round <b>${screen.round}</b></span>`;
  const frontOrOwner = screen.activeFrontDepthAfter !== undefined
    ? (screen.activeFrontDepthAfter !== null
      ? `<span>전선 깊이 <b>${screen.activeFrontDepthAfter}</b></span>`
      : screen.territoryOwnerAfter
        ? `<span>지배 세력 <b>${factionName(screen.territoryOwnerAfter)}</b></span>`
        : '')
    : '';

  return `
    <div class="battle-overlay">
      <section class="battle-screen">
        <div class="battle-heading">
          <p class="eyebrow">${playerAttacking ? 'ATTACK BATTLE · 공격전' : 'DEFENSE BATTLE · 방어전'} · ${escapeHtml(target)}</p>
          <h2>${escapeHtml(screen.headline)}</h2>
          <p>${playerWon ? '아군이 이번 교전에서 목적을 달성했습니다.' : '아군이 이번 교전에서 밀렸습니다.'}</p>
        </div>
        <div class="battlefield-strip" aria-hidden="true">
          <div class="battlefield-army left faction-${playerAttacking ? screen.ownFactionId : screen.opponentFactionId}">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
          <div class="battlefield-clash"><i></i><b>⚔</b><i></i></div>
          <div class="battlefield-army right faction-${playerAttacking ? screen.opponentFactionId : screen.ownFactionId}">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
        </div>
        <div class="battle-stage">
          ${left}
          <div class="battle-vs"><span>VS</span><b>${playerWon ? '아군 우세' : '적 우세'}</b></div>
          ${right}
        </div>
        <div class="battle-result-strip">
          <span>전투 지역 <b>${escapeHtml(target)}</b></span>
          ${status}
          ${frontOrOwner}
        </div>
        <button class="battle-return primary" id="battle-return-button">전투 결과 확인 · ${battleScreenQueue.length > 1 ? '다음 전투' : '지도 복귀'}</button>
      </section>
    </div>`;
};

const renderPortrait = (
  factionId: FactionId,
  forceId: string,
  label: string,
  variant: 'small' | 'large' = 'small',
  commanderId?: string,
): string => `
  <div class="commander-portrait ${variant} faction-${factionId}" aria-label="${escapeHtml(label)}">
    <span class="portrait-mark">${renderFactionEmblem(factionId)}</span>
    ${renderPrototypeCommanderPortrait(commanderId ?? forceId, factionId, label)}
  </div>`;

const renderFactionContext = (
  view: HumanPlayView,
  scenario: (typeof HUMAN_SCENARIOS)[HumanScenarioId],
): string => {
  const faction = FACTION_PRESENTATION_CONTENT[view.playerFactionId];
  return `
    <section class="panel-block faction-context faction-${view.playerFactionId}">
      <div class="faction-context-heading">
        <div class="faction-emblem">${renderFactionEmblem(view.playerFactionId)}</div>
        <div><p class="eyebrow">${escapeHtml(scenario.title)}</p><h2>${escapeHtml(faction.name)}</h2></div>
      </div>
      <p class="faction-subtitle">${escapeHtml(faction.subtitle)}</p>
      <p>${escapeHtml(scenario.factionBriefs[view.playerFactionId])}</p>
      <div class="context-hint">영지 또는 지휘관을 선택하면 이 패널이 해당 대상 정보와 명령으로 전환됩니다.</div>
    </section>`;
};

const renderCommanderContext = (
  view: HumanPlayView,
  forceId: string,
  selectedTargetId: TerritoryId | null,
): string => {
  const force = view.ownForces.find(candidate => candidate.id === forceId);
  if (!force) return '';
  const commander = FACTION_PRESENTATION_CONTENT[view.playerFactionId].commanders[force.commanderId];
  const location = territoryName(view, force.territoryId);
  const ownReadyBlocker = force.status === 'routed' ? view.ownForces.find(candidate =>
    candidate.id !== force.id && candidate.territoryId === force.territoryId && candidate.status === 'ready') : undefined;
  const routedHint = force.status === 'routed'
    ? `<div class="commander-condition"><b>R${force.routedAtRound} 패주 · 직접 명령 불가</b><p>${ownReadyBlocker
      ? `같은 영지의 ${escapeHtml(commanderDisplayName(view.playerFactionId, ownReadyBlocker.commanderId))} 전투 가능 부대가 현재 재편을 막고 있습니다.`
      : '패주한 Round 이후, 자기 영지에 전투 가능 아군이 없으면 다음 아군 차례에 재편할 수 있습니다.'}</p></div>`
    : '';
  const targetLine = selectedTargetId && selectedTargetId !== force.territoryId
    ? `<div class="commander-target"><span>선택 목표</span><b>${escapeHtml(territoryName(view, selectedTargetId))}</b></div>`
    : '';
  return `
    <section class="panel-block commander-context faction-${view.playerFactionId}">
      <div class="commander-hero">
        ${renderPortrait(view.playerFactionId, force.id, commander?.name ?? forceRole(force.id), 'large')}
        <div class="commander-copy">
          <p class="eyebrow">${forceRoleIcon(force.id)}${escapeHtml(commander?.role ?? forceRole(force.id))}</p>
          <h2>${escapeHtml(commander?.name ?? forceRole(force.id))}</h2>
          <p>${escapeHtml(commander?.oneLine ?? '')}</p>
          ${commander?.identityStatus ? `<small class="commander-prototype-status">${escapeHtml(commander.identityStatus)}</small>` : ''}
        </div>
      </div>
      <div class="commander-stats">
        <span><small>현재 위치</small><b>${escapeHtml(location)}</b></span>
        <span><small>병력</small><b>${force.strength.toLocaleString()}</b></span>
        <span><small>상태</small><b>${forceStatusIcon(force)}${ownForceContextLabel(view, force)}</b></span>
      </div>
      ${targetLine}
      ${routedHint}
    </section>`;
};

// Only own forces and public front ownership are used here. A defender remains
// selectable even when committed/routed; command legality comes from Core.
const ownForceContextLabel = (view: HumanPlayView, force: HumanPlayView['ownForces'][number]): string => {
  if (force.status === 'routed' || force.actedThisRound) return forceStatusLabel(force);
  const territory = view.territories.find(item => item.id === force.territoryId);
  if (territory?.activeFront) {
    if (territory.ownerFactionId === view.playerFactionId && territory.activeFront.attackerFactionId !== view.playerFactionId) return '수비고정';
    if (territory.activeFront.attackerFactionId === view.playerFactionId) return '전선투입';
  }
  return '전투 가능';
};

const renderOwnCommandColumn = (view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  const roster = view.ownForces.map(force => {
    const name = commanderDisplayName(view.playerFactionId, force.commanderId);
    const actionable = legal.some(command => command.forceId === force.id);
    return `<button class="command-roster-item ${selectedForceId === force.id ? 'selected' : ''}" data-force-id="${escapeHtml(force.id)}" data-force-territory-id="${force.territoryId}" aria-pressed="${selectedForceId === force.id}">
      ${renderPortrait(view.playerFactionId, force.id, name)}
      <span><b>${escapeHtml(name)}</b><small>${forceRole(force.id)} · ${ownForceContextLabel(view, force)}</small><small>${escapeHtml(territoryName(view, force.territoryId))}</small></span>
      <strong>${force.strength.toLocaleString()}<small>${actionable ? '명령 가능' : '대기'}</small></strong>
    </button>`;
  }).join('');
  return `<aside class="commander-column" aria-label="아군 지휘관과 부대">
    <div class="section-heading"><span>지휘관</span><small>COMMANDER</small></div>
    ${selectedForceId ? renderCommanderContext(view, selectedForceId, null) : view.ownForces.length===0 && scenarioId==='western_campaign' ? '<div class="commander-empty"><h2>군세를 다시<br />일으킵니다</h2><p>국가 군세 패널에서 역할과 재창설 영지를 선택하세요.</p></div>' : '<div class="commander-empty"><h2>다음 명령을<br />기다립니다</h2><p>아래 아군 부대나 지도에서 지휘할 부대를 고르세요.</p></div>'}
    <div class="section-heading roster-heading"><span>아군 부대</span><small>${view.ownForces.length}개 부대</small></div>
    <div class="command-roster">${roster || '<p class="muted">남아 있는 부대가 없습니다.</p>'}</div>
    ${renderWesternRecruitment(view,legal)}
    <p class="command-column-note">적 병력은 마지막 관측 보고를 기준으로 표시됩니다. 영지의 소유권과 전선은 공개 정보입니다.</p>
  </aside>`;
};

const renderWesternRecruitment = (view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  if (scenarioId!=='western_campaign' || view.winnerFactionId || view.defeatReason) return '';
  const missing = (['vanguard','guard'] as const).filter(role=>!view.ownForces.some(f=>f.id===`${view.playerFactionId}_${role}`));
  if (!missing.length) return '';
  const candidates = legal.filter(c=>c.kind==='RECRUIT'&&c.recruitmentMode==='recreate');
  const selected = candidates.filter(c=>c.forceId===recruitingForceId);
  if (!selected.length) { recruitingForceId=null; recruitingTargetTerritoryId=null; }
  else if (recruitingTargetTerritoryId!==null && !selected.some(c=>c.targetTerritoryId===recruitingTargetTerritoryId)) { recruitingForceId=null; recruitingTargetTerritoryId=null; selected.length=0; }
  return `<section class="western-recruitment"><h3>국가 군세 · 재창설</h3><p>명령력 2 · 잃은 부대를 최대 병력의 25%로 재창설합니다. 생성한 라운드에는 행동할 수 없습니다.</p>
    ${missing.map(role=>{const id=`${view.playerFactionId}_${role}`,available=candidates.some(c=>c.forceId===id);return `<button data-recruit-role="${role}" data-recruit-force="${id}" ${available?'':'disabled'}>${role==='vanguard'?'선봉 1,250':'수비 1,125'} · 재창설</button>`;}).join('')}
    ${selected.length?`<label for="recruit-territory-select">재창설할 영지를 선택</label><select id="recruit-territory-select">${selected.map(c=>`<option value="${c.targetTerritoryId}" ${c.targetTerritoryId===recruitingTargetTerritoryId?'selected':''}>${escapeHtml(territoryName(view,c.targetTerritoryId))}</option>`).join('')}</select><div><button id="recruit-cancel-button">취소</button><button id="recruit-confirm-button">재창설 확정 · 명령력 2</button></div>`:
      `<small>${candidates.length?'역할을 고른 뒤 안전한 자기 영지를 선택하세요.':session?.pendingBattleContact?'접촉 전투 해결 후 모집할 수 있습니다.':view.commandBudget<2?'명령력 2가 필요합니다. 턴을 종료해 다음 차례에 모집하세요.':'안전한 자기 영지와 빈 ready 부대 자리가 필요합니다.'}</small>`}</section>`;
};

const startTacticalBattle = async (command: HumanLegalCommand): Promise<void> => {
  if (!session) return;
  const view = buildHumanPlayView(session);
  try {
    const contact = beginHumanBattleContact(session, command);
    if (contact.kind === 'unopposed') {
      executeCommand(command);
      return;
    }

    pendingAttackCommand = null;
    tacticalBattleSession = {
      command,
      beforeView: view,
      opponentFactionId: contact.defenderFactionId,
      opponentForceId: contact.defenderForceId,
      opponentCommanderId: contact.defenderCommanderId,
      opponentContactEstimatedStrength: contact.estimatedStrength,
      playbackClash: null,
      encounterAcknowledged: true,
    };
    await persistBattleCommitment();
    render();
  } catch (error) {
    bannerMessage = `전투 접촉 실패: ${error instanceof Error ? error.message : String(error)}`;
    render();
  }
};

const chooseGrandStrategy = async (strategy: GrandStrategy): Promise<void> => {
  const tactical = tacticalBattleSession;
  if (!tactical || !session) return;
  tactical.state = resolveHumanBattleTactics(session, tactical.command, strategy, []);
  tactical.attackerStrategy = strategy;
  tactical.defenderStrategyCue = tactical.state.defenderStrategyCue;
  tactical.playbackClash = null;
  tactical.encounterAcknowledged = true;
  await persistBattleCommitment();
  render();
};

const chooseClashTactic = async (tactic: ClashTactic): Promise<void> => {
  const tactical = tacticalBattleSession;
  if (!session || !tactical?.state || tactical.state.clashes.length >= 3) return;
  const clash = (tactical.state.clashes.length + 1) as 1 | 2 | 3;
  const beforeEncounter = tactical.state.encounter;
  tactical.state = resolveHumanBattleTactics(
    session,
    tactical.command,
    tactical.state.spec.attacker.strategy,
    [...tactical.state.clashes.map(record => record.attackerTactic), tactic],
  );
  tactical.playbackClash = clash;
  if (!beforeEncounter && tactical.state.encounter) tactical.encounterAcknowledged = false;
  await persistBattleCommitment();
  render();
};

const resolveTacticalBattleToCore = (): void => {
  const tactical = tacticalBattleSession;
  if (!tactical?.state || tactical.state.clashes.length !== 3) return;
  const strategy = tactical.attackerStrategy;
  if (!strategy) return;
  const [first, second, third] = tactical.state.clashes;
  const command: HumanLegalCommand = {
    ...tactical.command,
    battleTactics: {
      strategy,
      clashes: [first.attackerTactic, second.attackerTactic, third.attackerTactic],
    },
  };
  executeCommand(command);
};

const strategyIntelLine = (tactical: GraphicalTacticalSession): string => {
  if (!tactical.defenderStrategyCue) return '적 작전은 아직 판독되지 않았습니다.';
  if (tactical.defenderStrategyCue === 'forward_activity') {
    return '적 전열이 전방에서 활발히 움직입니다. 정면 집중인지 우회 준비인지는 아직 확정할 수 없습니다.';
  }
  return '적 전열이 평소보다 깊게 자리를 잡고 있습니다. 의도적인 유인인지 단순 수비인지는 아직 불명확합니다.';
};

const clashNarration = (key: TacticalBattlePresentationState['clashes'][number]['narrationKey']): string => {
  if (key === 'central_breakthrough') return '중앙에서 큰 충돌이 일어나며 한쪽 전열이 밀려납니다.';
  if (key === 'flank_attack') return '측면 부대가 돌아 들어가며 전열의 방향이 흔들립니다.';
  if (key === 'formation_hold') return '밀집 방진이 충격을 받아내고 전열을 다시 세웁니다.';
  if (key === 'countercharge') return '첫 충격 뒤 즉시 반격이 이어져 전선이 크게 요동칩니다.';
  return '양쪽 군세가 뒤엉킨 채 어느 쪽도 확실히 밀어내지 못합니다.';
};

type BattleHudMode = 'council' | 'command' | 'playback' | 'encounter' | 'result';

const renderBattleHud = (
  view: HumanPlayView,
  tactical: GraphicalTacticalSession,
  mode: BattleHudMode,
  activeClash?: 1 | 2 | 3,
): string => {
  const state = tactical.state;
  const ownForce = tactical.beforeView.ownForces.find(force => force.id === tactical.command.forceId)!;
  const ownCommanderName = commanderDisplayName(view.playerFactionId, ownForce.commanderId);
  const enemyCommanderName = commanderDisplayName(tactical.opponentFactionId, tactical.opponentCommanderId);
  const target = territoryName(view, tactical.command.targetTerritoryId);
  const targetRole = TERRITORY_PRESENTATION_CONTENT[tactical.command.targetTerritoryId].shortRole;
  const momentum = state?.momentum ?? 0;
  const momentumPercent = Math.round(((momentum + 36) / 72) * 100);
  const completedClashes = state?.clashes.length ?? 0;
  const strategyName = tactical.attackerStrategy
    ? GRAND_STRATEGY_COPY[tactical.attackerStrategy].name
    : '작전 선택 전';
  const enemyIntel = state
    ? strategyIntelLine(tactical)
    : `접촉 완료 · 적 병력 약 ${tactical.opponentContactEstimatedStrength.toLocaleString()}`;
  const modeLabel = mode === 'council'
    ? '작전 회의'
    : mode === 'playback'
      ? `${activeClash ?? completedClashes}차 접전 진행`
      : mode === 'encounter'
        ? '전장 조우'
        : mode === 'result'
          ? '접전 종료'
          : `${Math.min(completedClashes + 1, 3)}차 접전 지휘`;
  const clashPips = ([1, 2, 3] as const).map(clash => {
    const done = clash <= completedClashes;
    const current = activeClash === clash || (mode === 'command' && !done && clash === completedClashes + 1);
    return `<span class="battle-hud-clash ${done ? 'done' : ''} ${current ? 'current' : ''}"><b>${clash}</b><small>접전</small></span>`;
  }).join('');

  return `
    <div class="battle-hud mode-${mode}">
      <section class="battle-hud-commander own faction-${view.playerFactionId}">
        ${renderPortrait(view.playerFactionId, ownForce.id, ownCommanderName, 'large', ownForce.commanderId)}
        <div class="battle-hud-copy">
          <span>${escapeHtml(factionName(view.playerFactionId))} · ${escapeHtml(forceRole(ownForce.id))}</span>
          <strong>${escapeHtml(ownCommanderName)}</strong>
          <small>${escapeHtml(strategyName)}</small>
        </div>
      </section>
      <section class="battle-hud-center">
        <div class="battle-hud-title"><span>${escapeHtml(targetRole)}</span><strong>${escapeHtml(target)}</strong><em>${escapeHtml(modeLabel)}</em></div>
        <div class="battle-hud-clashes">${clashPips}</div>
        <div class="battle-hud-momentum">
          <span>아군</span>
          <div><i style="left:${momentumPercent}%"></i><b style="width:${momentumPercent}%"></b></div>
          <span>적군</span>
        </div>
        <p>${escapeHtml(enemyIntel)}</p>
      </section>
      <section class="battle-hud-commander enemy faction-${tactical.opponentFactionId}">
        ${renderPortrait(tactical.opponentFactionId, tactical.opponentForceId, enemyCommanderName, 'large', tactical.opponentCommanderId)}
        <div class="battle-hud-copy">
          <span>${escapeHtml(factionName(tactical.opponentFactionId))} · 적 지휘관</span>
          <strong>${escapeHtml(enemyCommanderName)}</strong>
          <small>접촉 추정 ${tactical.opponentContactEstimatedStrength.toLocaleString()} · 현재 확인</small>
        </div>
      </section>
    </div>`;
};

const renderClashPlaybackScreen = (
  view: HumanPlayView,
  tactical: GraphicalTacticalSession,
  clash: 1 | 2 | 3,
): string => {
  const record = tactical.state?.clashes.find(item => item.clash === clash);
  if (!record) return '';
  const ownForce = tactical.beforeView.ownForces.find(force => force.id === tactical.command.forceId)!;
  const ownCommanderName = commanderDisplayName(view.playerFactionId, ownForce.commanderId);
  const enemyCommanderName = commanderDisplayName(tactical.opponentFactionId, tactical.opponentCommanderId);
  const resultText = record.result === 'attacker_edge'
    ? `${ownCommanderName}의 군세가 전선을 밀어냅니다.`
    : record.result === 'defender_edge'
      ? `${enemyCommanderName}의 대응에 아군 전열이 뒤로 밀립니다.`
      : '양군이 정면에서 맞물리며 전선이 거의 움직이지 않습니다.';
  const resultClass = record.result.replace('_', '-');
  const attackerTacticName = CLASH_TACTIC_COPY[record.attackerTactic].name;
  const defenderTacticName = CLASH_TACTIC_COPY[record.defenderTactic].name;
  const pressureText = Math.abs(record.momentumDelta) >= 10
    ? record.result === 'attacker_edge' ? '적 전열 붕괴 징후' : record.result === 'defender_edge' ? '아군 전열 붕괴 징후' : '격렬한 백중세'
    : Math.abs(record.momentumDelta) >= 5
      ? record.result === 'attacker_edge' ? '적 전열 크게 흔들림' : record.result === 'defender_edge' ? '아군 전열 크게 흔들림' : '전선 교착'
      : '전선 교착';

  return `
    <div class="tactical-overlay clash-playback-overlay">
      <section class="clash-playback-screen result-${resultClass} scene-${record.narrationKey} own-${record.attackerTactic} enemy-${record.defenderTactic}">
        ${renderBattleHud(view, tactical, 'playback', record.clash)}
        <header class="playback-heading">
          <p class="eyebrow">TACTICAL EXCHANGE · 접전 전술</p>
          <h2>${escapeHtml(attackerTacticName)} <span>VS</span> ${escapeHtml(defenderTacticName)}</h2>
          <p>${escapeHtml(clashNarration(record.narrationKey))}</p>
        </header>
        <div class="clash-playback-field">
          <canvas id="clash-playback-canvas" class="clash-playback-canvas" aria-label="${record.clash}차 접전 군세 전투 재생"></canvas>
          <div class="playback-side-label own"><b>${escapeHtml(ownCommanderName)}</b><span>${escapeHtml(attackerTacticName)}</span></div>
          <div class="playback-side-label enemy"><b>${escapeHtml(enemyCommanderName)}</b><span>${escapeHtml(defenderTacticName)}</span></div>
          <div class="playback-battle-callout">${escapeHtml(pressureText)}</div>
          <span class="playback-renderer-badge">도트 전열 교전 · 병사 표시는 연출</span>
        </div>
        <div class="playback-result-line">
          <strong>${escapeHtml(resultText)}</strong>
          <span>전황 ${record.momentumDelta >= 0 ? '+' : ''}${record.momentumDelta} → 누적 ${record.momentumAfter >= 0 ? '+' : ''}${record.momentumAfter}</span>
        </div>
        <div class="playback-auto-progress">접전 재생 종료 후 자동 진행</div>
      </section>
    </div>`;
};

const continueAfterClashPlayback = (
  tactical: GraphicalTacticalSession,
  clash: 1 | 2 | 3,
): void => {
  if (tacticalBattleSession !== tactical || tactical.playbackClash !== clash) return;
  tactical.playbackClash = null;

  if (tactical.state?.encounter && !tactical.encounterAcknowledged) {
    render();
    return;
  }

  if (tactical.state?.clashes.length === 3) {
    resolveTacticalBattleToCore();
    return;
  }

  render();
};

const mountBattleCanvasPlayback = (): void => {
  const tactical = tacticalBattleSession;
  const clash = tactical?.playbackClash;
  if (!tactical?.state || !clash) return;
  const canvas = document.querySelector<HTMLCanvasElement>('#clash-playback-canvas');
  const record = tactical.state.clashes.find(item => item.clash === clash);
  if (!canvas || !record) return;
  const attackerCommanderId = tactical.state.spec.attacker.commanderId;
  const defenderCommanderId = tactical.state.spec.defender.commanderId;
  activeBattleCanvasPlayback = startBattleCanvasPlayback({
    canvas,
    attackerFactionId: tactical.beforeView.playerFactionId,
    defenderFactionId: tactical.opponentFactionId,
    attackerCommanderId,
    defenderCommanderId,
    attackerCommanderName: commanderDisplayName(
      tactical.beforeView.playerFactionId,
      tactical.state.spec.attacker.commanderId,
    ),
    defenderCommanderName: commanderDisplayName(tactical.opponentFactionId, tactical.opponentCommanderId),
    attackerTacticName: CLASH_TACTIC_COPY[record.attackerTactic].name,
    defenderTacticName: CLASH_TACTIC_COPY[record.defenderTactic].name,
    attackerSignatureSkill: tactical.state.spec.attacker.commander.signatureSkill,
    defenderSignatureSkill: tactical.state.spec.defender.commander.signatureSkill,
    attackerSignatureEffect: signatureEffectForCommander(attackerCommanderId),
    defenderSignatureEffect: signatureEffectForCommander(defenderCommanderId),
    battlefieldTheme: battlefieldThemeForTerritory(tactical.command.targetTerritoryId),
    record,
    onComplete: () => {
      continueAfterClashPlayback(tactical, clash);
    },
  });
};

const renderTacticalBattleScreen = (view: HumanPlayView, tactical: GraphicalTacticalSession): string => {
  const ownForce = tactical.beforeView.ownForces.find(force => force.id === tactical.command.forceId)!;
  const ownCommanderName = commanderDisplayName(view.playerFactionId, ownForce.commanderId);
  const enemyCommanderName = commanderDisplayName(tactical.opponentFactionId, tactical.opponentCommanderId);
  const target = territoryName(view, tactical.command.targetTerritoryId);

  if (!tactical.state) {
    const strategist = factionStrategistProfile(session!.world,view.playerFactionId);
    const strategyButtons = (Object.keys(GRAND_STRATEGY_COPY) as GrandStrategy[]).map(strategy => `
      <button class="strategy-choice" data-grand-strategy="${strategy}">
        <b>${escapeHtml(GRAND_STRATEGY_COPY[strategy].name)}</b>
        <span>${escapeHtml(GRAND_STRATEGY_COPY[strategy].description)}</span>
      </button>`).join('');
    return `
      <div class="tactical-overlay">
        <section class="tactical-screen strategy-council">
          ${renderBattleHud(view, tactical, 'council')}
          <header class="tactical-heading">
            <p class="eyebrow">WAR COUNCIL · 작전 회의</p>
            <h2>${escapeHtml(target)} 전투 작전</h2>
            <p>전략가가 전투 전체의 흐름을 정합니다. 이후 ${escapeHtml(ownCommanderName)}이 세 차례 접전을 지휘합니다.</p>
          </header>
          <div class="strategist-brief">
            <div class="strategist-portrait"><span>策</span><b>${escapeHtml(strategist.name.slice(0, 1))}</b></div>
            <div><span>STRATEGIST · 전략가</span><h3>${escapeHtml(strategist.name)}</h3><p>지략 ${strategist.intellect} · 간파 ${strategist.insight}</p></div>
          </div>
          <div class="strategy-choice-grid">${strategyButtons}</div>
          <div class="battle-contact-commit">접촉 완료 · 공격은 개시되었습니다. 작전을 선택해 전투를 해결해야 합니다.</div>
        </section>
      </div>`;
  }

  const state = tactical.state;
  if (tactical.playbackClash) {
    return renderClashPlaybackScreen(view, tactical, tactical.playbackClash);
  }
  const latest = state.clashes.at(-1);
  const encounter = state.encounter;
  if (encounter && !tactical.encounterAcknowledged) {
    const attackerEncounterClass = encounter.winner === 'attacker' ? 'winner' : encounter.winner === 'defender' ? 'loser' : 'draw';
    const defenderEncounterClass = encounter.winner === 'defender' ? 'winner' : encounter.winner === 'attacker' ? 'loser' : 'draw';
    const winnerLine = encounter.winner === 'attacker'
      ? `${ownCommanderName}의 일격이 전황을 끌어옵니다.`
      : encounter.winner === 'defender'
        ? `${enemyCommanderName}의 반격으로 아군 전열이 흔들립니다.`
        : '두 무장의 공격이 충돌하고 양쪽 모두 물러섭니다.';
    return `
      <div class="tactical-overlay encounter-overlay">
        <section class="encounter-screen">
          ${renderBattleHud(view, tactical, 'encounter', encounter.clash)}
          <div class="encounter-skill-flare attacker-flare"></div>
          <div class="encounter-skill-flare defender-flare"></div>
          <p class="eyebrow">BATTLE ENCOUNTER · 전장 조우</p>
          <h2>뒤엉킨 전선에서 두 지휘관이 마주쳤습니다</h2>
          <div class="encounter-stage">
            <div class="encounter-character ${attackerEncounterClass} faction-${view.playerFactionId}">
              ${renderPortrait(view.playerFactionId, ownForce.id, ownCommanderName, 'large')}
              <h3>${escapeHtml(ownCommanderName)}</h3>
              <p>“여기서 길을 연다.”</p>
              <strong class="encounter-skill-name">「${escapeHtml(encounter.attackerSkill)}」</strong>
            </div>
            <div class="encounter-slash"><span>⚔</span><i></i><b></b></div>
            <div class="encounter-character ${defenderEncounterClass} faction-${tactical.opponentFactionId}">
              ${renderPortrait(tactical.opponentFactionId, tactical.opponentForceId, enemyCommanderName, 'large', tactical.opponentCommanderId)}
              <h3>${escapeHtml(enemyCommanderName)}</h3>
              <p>“네 돌파는 여기까지다.”</p>
              <strong class="encounter-skill-name">「${escapeHtml(encounter.defenderSkill)}」</strong>
            </div>
          </div>
          <div class="encounter-result">${escapeHtml(winnerLine)} · 전황 ${encounter.momentumDelta >= 0 ? '+' : ''}${encounter.momentumDelta}</div>
          <button class="primary" id="encounter-continue-button">전선으로 복귀</button>
        </section>
      </div>`;
  }

  const clashNumber = state.clashes.length + 1;
  const complete = state.clashes.length === 3;
  const outcome = complete ? finalizeTacticalBattle(state) : null;
  const history = state.clashes.map(record => `
    <li class="clash-history-item ${record.result}">
      <b>${record.clash}차</b>
      <span>${CLASH_TACTIC_COPY[record.attackerTactic].name} vs ${CLASH_TACTIC_COPY[record.defenderTactic].name}</span>
      <em>${record.momentumDelta >= 0 ? '+' : ''}${record.momentumDelta}</em>
    </li>`).join('');
  const tacticButtons = (Object.keys(CLASH_TACTIC_COPY) as ClashTactic[]).map(tactic => `
    <button class="clash-choice tactic-${tactic}" data-clash-tactic="${tactic}">
      <b>${escapeHtml(CLASH_TACTIC_COPY[tactic].name)}</b>
      <span>${escapeHtml(CLASH_TACTIC_COPY[tactic].description)}</span>
    </button>`).join('');
  const tacticalBand = outcome?.tacticalBand === 'attacker_advantage'
    ? '아군 전술 우세'
    : outcome?.tacticalBand === 'defender_advantage'
      ? '적 전술 우세'
      : '전술 백중';

  return `
    <div class="tactical-overlay">
      <section class="tactical-screen clash-screen ${latest ? `scene-${latest.narrationKey}` : ''}">
        ${renderBattleHud(view, tactical, complete ? 'result' : 'command')}
        <header class="tactical-heading compact">
          <p class="eyebrow">${complete ? 'TACTICAL RESULT · 접전 종료' : `CLASH ${clashNumber}/3 · ${clashNumber}차 접전`}</p>
          <h2>${complete ? tacticalBand : `${escapeHtml(ownCommanderName)}의 다음 명령`}</h2>
          <p>${complete ? '세 차례 접전의 누적 전황을 실제 전투 정산에 반영합니다.' : escapeHtml(strategyIntelLine(tactical))}</p>
        </header>
        ${latest ? `<div class="clash-narration"><b>${latest.clash}차 접전</b><span>${escapeHtml(clashNarration(latest.narrationKey))}</span></div>` : ''}
        <div class="tactical-columns">
          <div class="tactical-log"><h3>접전 기록</h3><ol>${history || '<li class="muted">아직 충돌하지 않았습니다.</li>'}</ol></div>
          <div class="tactical-choice-panel">
            ${complete
              ? `<h3>${escapeHtml(tacticalBand)}</h3><p>전술 전황 ${state.momentum >= 0 ? '+' : ''}${state.momentum}. 이 보정은 기존 병력·지역 방어 전투식에 제한적으로 적용됩니다.</p><button class="primary tactical-resolve" id="tactical-resolve-button">최종 충돌 · 전투 판정</button>`
              : `<h3>${clashNumber}차 접전 전술</h3><div class="clash-choice-grid">${tacticButtons}</div>`}
          </div>
        </div>
      </section>
    </div>`;
};

const renderPreBattleScreen = (view: HumanPlayView, command: HumanLegalCommand): string => {
  const force = view.ownForces.find(candidate => candidate.id === command.forceId);
  const target = view.territories.find(candidate => candidate.id === command.targetTerritoryId);
  if (!force || !target) return '';

  const targetPresentation = TERRITORY_PRESENTATION_CONTENT[target.id];
  const opponentFactionId = target.ownerFactionId !== view.playerFactionId
    ? target.ownerFactionId
    : target.activeFront?.attackerFactionId ?? target.ownerFactionId;
  const report = opponentReportAt(view, target.id, opponentFactionId);
  const nextControlPointIndex = target.activeFront?.depth ?? 0;
  const nextControlPoint = target.controlPoints[Math.min(nextControlPointIndex, target.controlPoints.length - 1)];
  const targetDefensePercent = Math.round(target.defense * 100);
  const enemyInfo = report
    ? `약 ${report.estimatedStrength.toLocaleString()} · ${report.freshness} · ${report.believedStatus === 'routed' ? '패주 보고' : '전투 가능 보고'}`
    : '확인된 적 병력 정보 없음';
  const enemyCommander = report ? commanderName(opponentFactionId, report.forceId) : null;

  return `
    <div class="prebattle-overlay">
      <section class="prebattle-screen">
        <header class="prebattle-heading">
          <p class="eyebrow">BATTLE PREPARATION · 공격 준비</p>
          <h2>${escapeHtml(target.name)} 공세</h2>
          <p>${escapeHtml(targetPresentation.geography)}</p>
          ${targetPresentation.contentStatus ? `<small class="territory-content-status">${escapeHtml(targetPresentation.contentStatus)}</small>` : ''}
        </header>
        <div class="prebattle-matchup">
          <section class="prebattle-side faction-${view.playerFactionId}">
            ${renderPortrait(view.playerFactionId, force.id, commanderDisplayName(view.playerFactionId, force.commanderId), 'large', force.commanderId)}
            <div><span class="side-kicker">${renderFactionEmblem(view.playerFactionId)}ATTACKER</span><h3>${escapeHtml(commanderDisplayName(view.playerFactionId, force.commanderId))}</h3><p>${forceRoleIcon(force.id)}${forceRole(force.id)}</p><strong>${force.strength.toLocaleString()} 병력</strong></div>
          </section>
          <div class="prebattle-arrow">→</div>
          <section class="prebattle-side faction-${opponentFactionId}">
            ${report
              ? renderPortrait(opponentFactionId, report.forceId, enemyCommander ?? '적 지휘관', 'large')
              : `<div class="commander-portrait large unknown faction-${opponentFactionId}"><span class="portrait-mark">${renderFactionEmblem(opponentFactionId)}</span>${renderVisualIcon('unknown_intel', '적 지휘관 정보 불명')}</div>`}
            <div><span class="side-kicker">${renderFactionEmblem(opponentFactionId)}DEFENDER</span><h3>${escapeHtml(enemyCommander ?? factionName(opponentFactionId))}</h3><p>${escapeHtml(enemyInfo)}</p><strong>${report ? factionName(opponentFactionId) : '정보 불명'}</strong></div>
          </section>
        </div>
        <div class="prebattle-intel-grid">
          <div><span>공격 목표</span><b>${nextControlPoint ? renderControlPointIcon(nextControlPoint.kind) : ''}${escapeHtml(nextControlPoint?.name ?? target.name)}</b><small>${nextControlPoint?.kind === 'castle' ? '성채 공략' : '전초 돌파'}</small></div>
          <div><span>점령 진행</span><b>${target.activeFront?.depth ?? 0}/${target.controlPoints.length}</b><small>${target.activeFront ? '기존 전선 계속 공략' : `${target.controlPoints.length}개 거점을 모두 돌파해야 점령`}</small></div>
          <div><span>지역 방어</span><b>${targetDefensePercent > 0 ? `+${targetDefensePercent}%` : '추가 없음'}</b><small>${nextControlPoint?.kind === 'castle' ? '성채는 추가 방어 보정 존재' : '현재 거점은 성채 아님'}</small></div>
          <div><span>전략 가치</span><b>${escapeHtml(targetPresentation.shortRole)}</b><small>${escapeHtml(targetPresentation.stakes)}</small></div>
        </div>
        <div class="prebattle-commit-note">${renderVisualIcon('warning')}공격을 확정하면 실제 방어군과 접촉하며, 이후에는 전투를 해결할 때까지 지도 복귀·턴 종료·저장이 제한됩니다.</div>
        <div class="prebattle-actions">
          <button id="prebattle-cancel-button">취소 · 지도 복귀</button>
          <button id="prebattle-confirm-button" class="primary">${commandIcon(command)} 공격 개시</button>
        </div>
      </section>
    </div>`;
};

const renderTerritoryDetail = (view: HumanPlayView, territoryId: TerritoryId): string => {
  const territory = view.territories.find(candidate => candidate.id === territoryId)!;
  const presentation = TERRITORY_PRESENTATION_CONTENT[territoryId];
  const reports = view.enemyReports.filter(report => report.believedTerritoryId === territoryId);
  const empty = view.emptyTerritoryObservations.find(observation => observation.territoryId === territoryId);
  const ownForces = view.ownForces.filter(force => force.territoryId === territoryId);
  const progress = territory.activeFront?.depth ?? 0;
  const checkpoints = territory.controlPoints.map((point, index) => {
    const state = territory.activeFront ? (index < progress ? 'breached' : index === progress ? 'next' : '') : '';
    return `<li class="${state}"><span>${index + 1}</span><b>${renderControlPointIcon(point.kind)}${escapeHtml(point.name)}</b><small>${point.kind === 'castle' ? '성채' : '전초'}</small></li>`;
  }).join('');
  const reportsHtml = reports.length > 0
    ? reports.map(report => `<li><b>${forceRoleIcon(report.forceId)}${factionName(view.factionOrder.find(id=>report.forceId.startsWith(`${id}_`))??view.playerFactionId)} ${forceRole(report.forceId)}</b><span>약 ${report.estimatedStrength.toLocaleString()} · ${renderVisualIcon(report.believedStatus === 'routed' ? 'routed' : 'ready')}${report.believedStatus === 'routed' ? '패주' : '정상'} · ${report.freshness}</span><small>R${report.observedAtRound} 관측 · ${report.ageRounds} Round 경과</small></li>`).join('')
    : empty
      ? `<li><b>마지막 관측</b><span>적 부대 미발견 · ${empty.freshness}</span><small>R${empty.observedAtRound} 관측 · ${empty.ageRounds} Round 경과</small></li>`
      : '<li class="muted">보유한 적 부대 보고가 없습니다.</li>';
  const ownHtml = ownForces.length > 0
    ? ownForces.map(force => `<li><b>${forceRoleIcon(force.id)}${escapeHtml(commanderDisplayName(view.playerFactionId, force.commanderId))}</b><span>${forceRole(force.id)} · ${force.strength.toLocaleString()} · ${renderVisualIcon(force.status === 'routed' ? 'routed' : 'ready')}${force.status === 'routed' ? '패주' : '정상'}</span></li>`).join('')
    : '<li class="muted">현재 이 영지에 내 부대가 없습니다.</li>';

  return `
    <section class="panel-block territory-detail">
      <p class="eyebrow">${escapeHtml(presentation.shortRole)}</p>
      ${presentation.contentStatus ? `<small class="territory-content-status">${escapeHtml(presentation.contentStatus)}</small>` : ''}
      <h2>${escapeHtml(territory.name)}</h2>
      <p>${escapeHtml(presentation.geography)}</p>
      <p class="stakes">${escapeHtml(presentation.stakes)}</p>
      <div class="owner-line"><span>지배</span><b>${renderFactionEmblem(territory.ownerFactionId)}${factionName(territory.ownerFactionId)}</b></div>
      <div class="owner-line"><span>지역 방어</span><b>${Math.round(territory.defense * 100) > 0 ? `+${Math.round(territory.defense * 100)}%` : '추가 없음'}</b></div>
      <div class="owner-line"><span>점령 진행</span><b>${territory.activeFront?.depth ?? 0}/${territory.controlPoints.length}</b></div>
      ${territory.activeFront ? `<div class="front-line"><span>공세 세력</span><b>${factionName(territory.activeFront.attackerFactionId)} · 전선 ${territory.activeFront.depth}/${territory.activeFront.totalControlPoints}</b></div>` : ''}
      <ol class="control-points">${checkpoints}</ol>
      <h3>내 부대</h3><ul class="intel-list">${ownHtml}</ul>
      <h3>마지막 적 정보</h3><ul class="intel-list">${reportsHtml}</ul>
    </section>`;
};

const renderStrategicReaction = (
  view: HumanPlayView,
  reaction: StrategicReaction,
): string => {
  const faction = FACTION_PRESENTATION_CONTENT[reaction.factionId];
  const speaker = faction.commanders[reaction.speakerId];
  const speakerName = speaker?.name ?? faction.name;
  const speakerRole = speaker?.role ?? faction.subtitle;
  const forceId = reaction.speakerId.endsWith('_commander')
    ? reaction.speakerId.slice(0, -'_commander'.length)
    : reaction.speakerId;
  const territory = reaction.territoryId
    ? view.territories.find(candidate => candidate.id === reaction.territoryId)
    : undefined;
  const locationLine = territory
    ? `${territory.name} · ${TERRITORY_PRESENTATION_CONTENT[territory.id].shortRole}`
    : `${faction.name} 전황`;

  return `
    <div class="strategic-reaction-overlay">
      <section class="strategic-reaction-card faction-${reaction.factionId}">
        <div class="strategic-reaction-portrait">
          ${renderPortrait(reaction.factionId, forceId, speakerName, 'large', reaction.speakerId)}
        </div>
        <div class="strategic-reaction-copy">
          <p class="eyebrow">WORLD SHIFT · 판도 변화</p>
          <span class="strategic-reaction-location">${escapeHtml(locationLine)}</span>
          <h2>${escapeHtml(reaction.headline)}</h2>
          <div class="strategic-reaction-speaker"><b>${escapeHtml(speakerName)}</b><span>${escapeHtml(speakerRole)}</span></div>
          <blockquote>“${escapeHtml(reaction.line)}”</blockquote>
          <small>Round ${reaction.round} · 실제 공개 전황에서 발생한 반응</small>
          <button class="primary" id="strategic-reaction-continue-button">전황으로 돌아가기</button>
        </div>
      </section>
    </div>`;
};

const renderActions = (
  view: HumanPlayView,
  legal: HumanLegalCommand[],
  forceId: string | null,
  territoryId: TerritoryId | null,
): string => {
  if (!forceId) {
    return `<section class="panel-block actions command-help"><div class="section-heading"><span>지휘 안내</span></div><p class="muted">영지를 눌러 해당 지역의 주둔부대를 확인하거나 지도 안의 부대를 선택하세요. 부대를 고르면 가능한 영지에 직접 명령 버튼이 나타납니다.</p></section>`;
  }
  const force = view.ownForces.find(candidate => candidate.id === forceId);
  if (!force) return '';
  const commandsForForce = legal.filter(command => command.forceId === forceId);
  const recruitmentCandidates = session && scenarioId==='western_campaign'
    ? listWesternRecruitmentCandidates(buildWesternRecruitmentView(session.world,view.playerFactionId)) : [];
  const recruitmentGain = (command: HumanLegalCommand): string => {
    const candidate=recruitmentCandidates.find(c=>c.forceId===command.forceId&&c.targetTerritoryId===command.targetTerritoryId&&c.mode===command.recruitmentMode);
    return candidate?` · 증가 +${(candidate.strengthAfter-candidate.strengthBefore).toLocaleString()} · ${candidate.strengthBefore.toLocaleString()} → ${candidate.strengthAfter.toLocaleString()}`:'';
  };
  const commandsAtTarget = territoryId
    ? commandsForForce.filter(command => command.targetTerritoryId === territoryId)
    : [];
  const commander = commanderDisplayName(view.playerFactionId, force.commanderId);
  const actionKinds: HumanLegalCommand['kind'][] = ['ATTACK', 'SCOUT', 'REDEPLOY', 'WITHDRAW','REST','RECRUIT'];
  const summary = actionKinds.map(kind => {
    const count = commandsForForce.filter(command => command.kind === kind).length;
    if (count === 0) return '';
    const sample = commandsForForce.find(command => command.kind === kind)!;
    return `<span class="command-summary-chip kind-${kind.toLowerCase()}"><i>${commandIcon(sample)}</i><b>${commandName(sample)}</b><small>${count}</small></span>`;
  }).join('');
  const targetHint = commandsAtTarget.length > 0
    ? `<div class="command-target-hint"><span>선택 영지</span><b>${escapeHtml(territoryName(view, territoryId!))}</b><small>${commandsAtTarget.map(commandName).join(' · ')} 가능 · 지도 버튼으로 실행</small></div>`
    : territoryId
      ? `<div class="command-target-hint unavailable"><span>선택 영지</span><b>${escapeHtml(territoryName(view, territoryId))}</b><small>이 부대로 실행 가능한 명령 없음</small></div>`
      : '';
  const guidance = commandsForForce.length === 0
    ? '<p class="muted">이 부대는 이번 라운드에 더 이상 행동할 수 없습니다.</p>'
    : '<p class="map-command-primary-hint">공격·정찰·재배치·철수·재정비는 명령력 1, 충원·재창설은 명령력 2를 씁니다. 실행한 부대의 이번 라운드 행동이 끝납니다.</p>';

  return `
    <section class="panel-block actions command-help">
      <div class="section-heading"><span>${escapeHtml(commander)} 지휘</span><small>${forceRole(forceId)} · ${force.strength.toLocaleString()}</small></div>
      ${summary ? `<div class="command-summary">${summary}</div>` : ''}
      ${targetHint}
      ${guidance}
      ${scenarioId==='western_campaign'?`<div class="western-action-list">${(commandsAtTarget.length&&territoryId!==force.territoryId?commandsAtTarget:commandsForForce).map(c=>`<button data-map-command-index="${legal.indexOf(c)}">${commandIcon(c)} ${commandName(c)} · ${escapeHtml(territoryName(view,c.targetTerritoryId))}<small>명령력 ${c.kind==='RECRUIT'?2:1} · 부대 행동 1회${c.kind==='RECRUIT'?recruitmentGain(c):c.kind==='REST'?' · 최대 병력 10% 회복':''}</small></button>`).join('')}</div>`:''}
    </section>`;
};

const renderWinner = (
  view: HumanPlayView,
  winner: FactionId,
  summary: HumanFunSessionSummary,
): string => {
  const playerWon = winner === view.playerFactionId;
  const scenario = HUMAN_SCENARIOS[scenarioId];
  const budgetOneExperiment = scenarioId === 'three_banners_budget_one_experiment';
  const actionUsageLabel = budgetOneExperiment ? '명령 사용 라운드' : '2행동 사용 라운드';
  const actionUsageValue = budgetOneExperiment
    ? `${summary.playerActionRounds}`
    : `${summary.roundsWithTwoActions} / ${summary.playerActionRounds}`;
  const actionUsageDetail = budgetOneExperiment
    ? `총 기록 행동 ${summary.totalPlayerActions} · 세력당 지휘력 1`
    : `행동 기록이 있던 라운드 기준 · 총 행동 ${summary.totalPlayerActions}`;
  const playtestStageText = budgetOneExperiment
    ? '이번 기록은 Command Budget 2 vs 1 A/B에서 행동 선택 폭과 템포 변화를 확인하기 위한 자료입니다.'
    : '이 기록은 캠페인 길이와 판도 변화 밀도를 확인하기 위한 개발용 플레이테스트 자료입니다.';
  return `
    <div class="winner-overlay">
      <section class="winner-card faction-${winner}">
        <div class="winner-emblem">${renderFactionEmblem(winner)}</div>
        <p class="eyebrow">CAMPAIGN COMPLETE</p>
        <h2>${playerWon ? '승리' : '패배'}</h2>
        <h3>${factionName(winner)}이 캠페인 승리 조건을 달성했습니다.</h3>
        <p>${escapeHtml(playerWon ? scenario.victoryBriefs[view.playerFactionId] : scenario.defeatBriefs[view.playerFactionId])}</p>
        <p class="context-hint"><b>승리 조건</b> · ${escapeHtml(scenario.victoryRule.description)}</p>
        <section class="fun-session-summary" aria-label="이번 세션 자동 기록">
          <div class="section-heading"><span>이번 세션 자동 기록</span><small>좋고 나쁨을 판정하지 않는 사실 요약</small></div>
          <div class="fun-summary-grid">
            <div><span>공격</span><b>${summary.attacks}</b></div>
            <div><span>공격 영지</span><b>${summary.distinctAttackTerritories}</b><small>서로 다른 공격 대상</small></div>
            <div><span>정찰</span><b>${summary.scouts}</b></div>
            <div><span>재배치</span><b>${summary.redeploys}</b><small>본거지 복귀 ${summary.homeRedeploys}</small></div>
            <div><span>철수</span><b>${summary.withdrawals}</b></div>
            <div><span>반복 정찰</span><b>${summary.repeatedScoutActions}</b><small>${summary.repeatedScoutTerritories}개 영지에서 재정찰</small></div>
            <div><span>${actionUsageLabel}</span><b>${actionUsageValue}</b><small>${actionUsageDetail}</small></div>
            <div><span>내 점령</span><b>${summary.playerCaptures}</b></div>
            <div><span>내 영지 상실</span><b>${summary.playerTerritoriesLost}</b></div>
            <div><span>교전한 경쟁 세력</span><b>${summary.rivalFactionsEngaged} / ${view.factionOrder.length - 1}</b><small>실제 전투 발생 기준</small></div>
            <div><span>AI끼리 충돌</span><b>${summary.aiVsAiBattles}</b><small>AI끼리 점령 ${summary.aiVsAiCaptures}</small></div>
          </div>
          <div class="fun-reflection">
            <b>현재 단계</b>
            <span>${playtestStageText}</span>
            <span>아직 이 화면에서 재미 판정을 요구하지 않습니다.</span>
          </div>
        </section>
        <div class="winner-actions">
          <button id="winner-new-button" class="primary">새 전쟁 시작</button>
          <button id="winner-copy-summary-button">세션 기록 복사</button>
          <button id="winner-close-button">전황 돌아보기</button>
        </div>
      </section>
    </div>`;
};

const humanFunSummaryText = (
  currentSession: HumanPlaySession,
  view: HumanPlayView,
  summary: HumanFunSessionSummary,
): string => {
  const budgetOneExperiment = scenarioId === 'three_banners_budget_one_experiment';
  const result = currentSession.pendingBattleContact
    ? '전투 접촉 중 · 미정산'
    : view.winnerFactionId
      ? view.winnerFactionId === view.playerFactionId ? '승리' : `패배 (${factionName(view.winnerFactionId)} 승리)`
      : '진행 중';
  const actionUsageLine = budgetOneExperiment
    ? `명령 사용 라운드: ${summary.playerActionRounds}, 총 기록 행동: ${summary.totalPlayerActions} (세력당 지휘력 1)`
    : `2행동 사용 라운드: ${summary.roundsWithTwoActions}/${summary.playerActionRounds} (행동 기록이 있던 라운드 기준), 총 기록 행동: ${summary.totalPlayerActions}`;
  const stageLine = budgetOneExperiment
    ? '현재 단계: Command Budget 2 vs 1 A/B. 행동 선택 폭과 템포 변화를 확인하며 재미 평가는 아직 요구하지 않음.'
    : '현재 단계: 캠페인 길이/판도 변화 밀도 확인용. 재미 평가는 아직 요구하지 않음.';
  return [
  `[Campaign Playtest] ${HUMAN_SCENARIOS[scenarioId].title}`,
  `세력: ${factionName(view.playerFactionId)} / Seed: ${currentSession.world.seed} / Round: ${view.round} / 상태: ${result}`,
  `승리 조건: ${HUMAN_SCENARIOS[scenarioId].victoryRule.description}`,
  `행동: 공격 ${summary.attacks} (${summary.distinctAttackTerritories}개 영지), 정찰 ${summary.scouts}, 재배치 ${summary.redeploys} (본거지 복귀 ${summary.homeRedeploys}), 철수 ${summary.withdrawals}`,
  `반복 정찰: ${summary.repeatedScoutActions}회 (${summary.repeatedScoutTerritories}개 영지)` ,
  actionUsageLine,
  `판도: 내 점령 ${summary.playerCaptures}, 내 영지 상실 ${summary.playerTerritoriesLost}, 교전 경쟁 세력 ${summary.rivalFactionsEngaged}/${session!.world.factionOrder.length-1}`,
  `AI끼리 전투: ${summary.aiVsAiBattles}, AI끼리 점령: ${summary.aiVsAiCaptures}`,
  '',
  stageLine,
  ].join('\n');
};

const copyHumanFunSummary = async (button: HTMLButtonElement): Promise<void> => {
  if (!session) return;
  const view = buildHumanPlayView(session);
  try {
    await navigator.clipboard.writeText(
      humanFunSummaryText(session, view, buildHumanFunSessionSummary(session)),
    );
    button.textContent = '기록 복사됨';
  } catch {
    button.textContent = '복사 실패';
  }
};

const wireGameEvents = () => {
  document.querySelector<HTMLElement>('.western-campaign .scorebar[tabindex="0"]')?.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const scorebar = event.currentTarget as HTMLElement;
    scorebar.scrollLeft += event.key === 'ArrowRight' ? 120 : -120;
  });

  document.querySelectorAll<SVGPolygonElement>('[data-territory-region-id]').forEach(region => {
    region.addEventListener('click', () => {
      const id = region.dataset.territoryRegionId;
      if (!id || !isTerritoryId(id)) return;
      selectTerritoryFromMap(id as TerritoryId);
      render();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-territory-id]').forEach(node => {
    const selectTerritory = () => {
      const id = node.dataset.territoryId;
      if (!id || !isTerritoryId(id)) return;
      selectTerritoryFromMap(id as TerritoryId);
      render();
    };
    node.addEventListener('click', event => {
      if ((event.target as HTMLElement).closest('[data-force-id], [data-map-command-index]')) return;
      selectTerritory();
    });
    node.addEventListener('keydown', event => {
      if ((event.target as HTMLElement).closest('[data-force-id], [data-map-command-index]')) return;
      if (event.key === 'Enter' || event.key === ' ') selectTerritory();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-force-id]').forEach(node => {
    node.addEventListener('click', event => {
      event.stopPropagation();
      const nextForceId = node.dataset.forceId ?? null;
      selectedForceId = selectedForceId === nextForceId ? null : nextForceId;
      const forceTerritoryId = node.dataset.forceTerritoryId;
      selectedTerritoryId = forceTerritoryId && isTerritoryId(forceTerritoryId)
        ? forceTerritoryId as TerritoryId
        : selectedTerritoryId;
      render();
    });
  });

  const legal = session ? listHumanLegalCommands(session) : [];
  document.querySelectorAll<HTMLButtonElement>('[data-recruit-force]').forEach(button=>button.addEventListener('click',()=>{recruitingForceId=button.dataset.recruitForce!;recruitingTargetTerritoryId=null;render();}));
  document.querySelector<HTMLSelectElement>('#recruit-territory-select')?.addEventListener('change',event=>{recruitingTargetTerritoryId=(event.currentTarget as HTMLSelectElement).value;});
  document.querySelector('#recruit-cancel-button')?.addEventListener('click',()=>{recruitingForceId=null;recruitingTargetTerritoryId=null;render();});
  document.querySelector('#recruit-confirm-button')?.addEventListener('click',()=>{
    const target=(document.querySelector('#recruit-territory-select') as HTMLSelectElement)?.value;
    const command=legal.find(c=>c.kind==='RECRUIT'&&c.recruitmentMode==='recreate'&&c.forceId===recruitingForceId&&c.targetTerritoryId===target);
    if(command){recruitingForceId=null;recruitingTargetTerritoryId=null;executeCommand(command);}
  });
  document.querySelectorAll<HTMLButtonElement>('[data-map-command-index]').forEach(button => {
    button.addEventListener('click', event => {
      event.stopPropagation();
      const index = Number(button.dataset.mapCommandIndex);
      const command = legal[index];
      if (!command) return;
      selectedTerritoryId = command.targetTerritoryId;
      if (command.kind === 'ATTACK') {
        pendingAttackCommand = command;
        render();
        return;
      }
      executeCommand(command);
    });
  });

  document.querySelector<HTMLButtonElement>('#end-turn-button')?.addEventListener('click', endTurn);
  document.querySelector<HTMLButtonElement>('#session-copy-summary-button')?.addEventListener('click', event => {
    void copyHumanFunSummary(event.currentTarget as HTMLButtonElement);
  });
  document.querySelector<HTMLButtonElement>('#save-button')?.addEventListener('click', saveGame);
  document.querySelector<HTMLButtonElement>('#load-button')?.addEventListener('click', loadGame);
  document.querySelector<HTMLButtonElement>('#new-button')?.addEventListener('click', () => {
    if (session?.pendingBattleContact || localStorage.getItem(BATTLE_COMMITMENT_KEY)) return;
    clearBattleCommitment();
    clearMapFeedback();
    winnerDismissed = false;
    session = null;recruitingForceId=null;recruitingTargetTerritoryId=null;
    selectedForceId = null;
    selectedTerritoryId = null;
    lastDevelopments = [];
    battleScreenQueue = [];
    strategicReactionQueue = [];
    seenStrategicReactionIds = new Set<string>();
    pendingAttackCommand = null;
    tacticalBattleSession = null;
    bannerMessage = '지도를 보고 부대를 선택하세요.';
    render();
  });
  document.querySelector<HTMLButtonElement>('#winner-new-button')?.addEventListener('click', () => {
    winnerDismissed = false;
    strategicReactionQueue = [];
    seenStrategicReactionIds = new Set<string>();
    session = null;recruitingForceId=null;recruitingTargetTerritoryId=null;
    render();
  });
  document.querySelector<HTMLButtonElement>('#winner-close-button')?.addEventListener('click', () => {
    winnerDismissed = true;
    render();
  });
  document.querySelector<HTMLButtonElement>('#winner-copy-summary-button')?.addEventListener('click', async event => {
    await copyHumanFunSummary(event.currentTarget as HTMLButtonElement);
  });
  document.querySelector<HTMLButtonElement>('#battle-return-button')?.addEventListener('click', () => {
    battleScreenQueue = battleScreenQueue.slice(1);
    if (battleScreenQueue.length === 0 && strategicReactionQueue.length === 0 && pendingMapFeedback) {
      const feedback = pendingMapFeedback;
      pendingMapFeedback = null;
      activateMapFeedback(feedback);
    }
    render();
  });
  document.querySelector<HTMLButtonElement>('#strategic-reaction-continue-button')?.addEventListener('click', () => {
    strategicReactionQueue = strategicReactionQueue.slice(1);
    const next = strategicReactionQueue[0];
    if (next?.territoryId) {
      selectedTerritoryId = next.territoryId;
    } else {
      if (session && selectedForceId) {
        selectedTerritoryId = buildHumanPlayView(session).ownForces
          .find(force => force.id === selectedForceId)?.territoryId ?? selectedTerritoryId;
      }
      if (pendingMapFeedback) {
        const feedback = pendingMapFeedback;
        pendingMapFeedback = null;
        activateMapFeedback(feedback);
      }
    }
    render();
  });
  document.querySelector<HTMLButtonElement>('#prebattle-cancel-button')?.addEventListener('click', () => {
    pendingAttackCommand = null;
    render();
  });
  document.querySelector<HTMLButtonElement>('#prebattle-confirm-button')?.addEventListener('click', () => {
    const command = pendingAttackCommand;
    if (!command) return;
    pendingAttackCommand = null;
    startTacticalBattle(command);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-grand-strategy]').forEach(button => {
    button.addEventListener('click', () => {
      const value = button.dataset.grandStrategy;
      if (value === 'frontal_pressure' || value === 'flanking_maneuver' || value === 'feigned_counter') {
        void chooseGrandStrategy(value).catch(reportBattleStorageFailure);
      }
    });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-clash-tactic]').forEach(button => {
    button.addEventListener('click', () => {
      const value = button.dataset.clashTactic;
      if (value === 'assault' || value === 'maneuver' || value === 'formation') void chooseClashTactic(value).catch(reportBattleStorageFailure);
    });
  });
  document.querySelector<HTMLButtonElement>('#tactical-resolve-button')?.addEventListener('click', resolveTacticalBattleToCore);
  document.querySelector<HTMLButtonElement>('#encounter-continue-button')?.addEventListener('click', () => {
    void acknowledgeEncounter().catch(reportBattleStorageFailure);
  });
};

const reportBattleStorageFailure = (error: unknown): void => {
  bannerMessage = `접촉 전투 저장 실패: ${error instanceof Error ? error.message : String(error)}`;
  render();
};

const acknowledgeEncounter = async (): Promise<void> => {
    if (!tacticalBattleSession) return;
    tacticalBattleSession.encounterAcknowledged = true;
    await persistBattleCommitment();
    if (tacticalBattleSession.state?.clashes.length === 3) {
      resolveTacticalBattleToCore();
      return;
    }
    render();
};

void restoreBattleCommitment().then(() => render(), error => {
  bannerMessage = `접촉 전투 복원 실패: ${error instanceof Error ? error.message : String(error)}`;
  render();
});

