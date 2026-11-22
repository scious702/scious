// Entry point: picks the screen for the current game state, draws it into the
// frame, and routes clicks. Every clickable element carries data-act; the
// ACTIONS table below is the one place that maps those to game calls.
import { HUMAN_SCENARIOS, buildHumanFunSessionSummary } from '../regional/index.ts';
import type { FactionId, HumanScenarioId, TerritoryId } from '../regional/index.ts';
import type { GambitId, Slot, Stance, UnitKind } from '../arena/roster.ts';
import type { CardId } from '../arena/cards.ts';
import type { LaneKey, ReserveRule, RoundCardChoice } from '../arena/clash-sim.ts';
import type { DeployCardId } from '../arena/grand-battle.ts';
import type { Lane } from '../arena/sim.ts';
import { Arena, type Speed } from './arena.ts';
import { ClashController } from './clash-controller.ts';
import { GrandController } from './grand-controller.ts';
import { Delegation, type ReportDepth } from './delegation.ts';
import type { Autonomy, Objective } from '../delegation/campaign.ts';
import { Game } from './game.ts';
import { renderFrame, type Frame } from './layout.ts';
import { mapFit, mapFocus, mapZoom, resetMapCamera, setMapMode, type MapMode } from './map.ts';
import { arenaFrame, drawArenaStage } from './screens/arena.ts';
import { clashFrame, drawClashView } from './screens/clash.ts';
import { grandFrame, drawGrandView } from './screens/grand.ts';
import { delegationFrame } from './screens/delegation.ts';
import { battleReportFrame, preBattleFrame } from './screens/battle.ts';
import { reactionFrame, winnerOverlay } from './screens/events.ts';
import { setupForm, setupFrame } from './screens/setup.ts';
import { strategyFrame } from './screens/strategy.ts';
import { factionName, josa } from './text.ts';
import './style.css';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('#app not found');

let scheduled = false;
const requestRender = (): void => {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; render(); });
};
const game = new Game(requestRender);
// Dev only: lets a browser session inspect and stage situations (never in a build).
if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
const arena = new Arena(requestRender, () => drawArenaStage(arena));
const clash = new ClashController(requestRender, () => drawClashView(clash));
const grand = new GrandController(requestRender, () => drawGrandView(grand));
// A committed campaign attack/defense is fought on the 3-unit deployment Grand Battle screen.
game.onField = field => grand.openCampaign(
  field.setup,
  orders => game.finishField(orders),
  undefined,
  game.canDelegate(field.setup) ? (plan, autonomy) => game.delegateOrders(field.setup, plan, autonomy) : undefined,
);
const delegation = new Delegation(requestRender, (setup, finish, label) => arena.openCampaign(setup, finish, label));

/** Which screen to show. Order matters: an active battle wins over queued reports, and so on. */
const currentFrame = (): Frame => {
  if (grand.active) return grandFrame(grand);
  if (clash.active) return clashFrame(clash);
  if (arena.active) return arenaFrame(arena);
  if (delegation.active) return delegationFrame(delegation);
  if (!game.session) return setupFrame(game);
  if (game.battleReports[0]) return battleReportFrame(game, game.battleReports[0]);
  if (game.reactions[0]) return reactionFrame(game, game.reactions[0]);
  if (game.pendingAttack) return preBattleFrame(game, game.pendingAttack);
  const frame = strategyFrame(game);
  const win = winnerOverlay(game);
  return { ...frame, overlay: [frame.overlay, win].filter(Boolean).join('') || undefined };
};

const render = (): void => {
  const frame = currentFrame();
  renderFrame(app, {
    ...frame,
    top: frame.top === null ? null : josa(frame.top),
    panel: {
      left: frame.panel.left && josa(frame.panel.left),
      center: josa(frame.panel.center),
      right: frame.panel.right && josa(frame.panel.right),
    },
    overlay: frame.overlay && josa(frame.overlay),
    // Static stages (papers, titles) carry player-facing text too.
    stage: frame.stage.html && !frame.stage.mount ? { ...frame.stage, html: josa(frame.stage.html) } : frame.stage,
  });
  app.inert = game.busy;
};

const summaryText = (): string => {
  const session = game.session!;
  const view = game.view;
  const s = buildHumanFunSessionSummary(session);
  const state = session.pendingBattleContact ? '전투 중'
    : view.winnerFactionId ? (view.winnerFactionId === view.playerFactionId ? '승리' : `패배 (${factionName(view.winnerFactionId)} 승리)`) : '진행 중';
  return [
    `[Campaign Playtest] ${HUMAN_SCENARIOS[game.scenarioId].title}`,
    `세력: ${factionName(view.playerFactionId)} / Seed: ${session.world.seed} / Round: ${view.round} / 상태: ${state}`,
    `행동: 공격 ${s.attacks} (${s.distinctAttackTerritories}개 영지), 정찰 ${s.scouts}, 재배치 ${s.redeploys}, 철수 ${s.withdrawals}`,
    `판도: 내 점령 ${s.playerCaptures}, 영지 상실 ${s.playerTerritoriesLost}, 교전 세력 ${s.rivalFactionsEngaged}/${view.factionOrder.length - 1}`,
    `AI끼리 전투 ${s.aiVsAiBattles}, AI끼리 점령 ${s.aiVsAiCaptures}`,
  ].join('\n');
};

type Action = (el: HTMLElement) => void | Promise<void>;

const ACTIONS: Record<string, Action> = {
  // setup
  start: () => { resetMapCamera(); game.begin(setupForm.scenarioId, setupForm.factionId, setupForm.seed); },
  load: () => game.load(),
  'load-as': el => game.load(el.dataset.id as FactionId),
  save: () => game.save(),
  quit: () => { game.quitToSetup(); },
  // strategy
  territory: el => game.selectTerritory(el.dataset.id as TerritoryId),
  force: el => game.selectForce(el.dataset.id!),
  'toggle-forces': () => game.toggleForcesDock(),
  'clear-selection': () => game.clearSelection(),
  order: el => { const c = game.legal[Number(el.dataset.index)]; if (c) game.issue(c); },
  recruit: el => game.startRecruit(el.dataset.id || null),
  'end-turn': () => game.endTurn(),
  'center-tab': el => { game.centerTab = el.dataset.id === 'officer' ? 'officer' : 'territory'; requestRender(); },
  tax: el => game.setTax(el.dataset.id as 'low' | 'normal' | 'high'),
  reinforce: el => game.reinforce(el.dataset.id!),
  hire: el => game.hire(el.dataset.id!),
  gift: el => game.gift(el.dataset.id as FactionId),
  feast: el => game.feast(el.dataset.id as TerritoryId),
  relief: el => game.relief(el.dataset.id as TerritoryId),
  ration: el => game.ration(el.dataset.id!),
  'sell-food': () => game.sellFood(),
  appoint: el => game.appoint(el.dataset.force!, (el.dataset.id || null) as 'limited' | 'full' | null),
  diplo: el => game.diplomacy(el.dataset.kind as 'ally' | 'break' | 'demand' | 'pay', el.dataset.id as FactionId),
  'answer-demand': el => game.answerDemand(el.dataset.id as FactionId, el.dataset.pay === '1'),
  develop: el => game.develop(el.dataset.id as TerritoryId),
  truce: el => game.proposeTruce(el.dataset.id as FactionId),
  'map-zoom': el => mapZoom(el.dataset.dir === 'out' ? 'out' : 'in'),
  'map-fit': () => mapFit(),
  'map-mode': el => { setMapMode(el.dataset.mode as MapMode); requestRender(); },
  'focus-territory': el => { mapFocus(el.dataset.id as TerritoryId); game.selectTerritory(el.dataset.id as TerritoryId); },
  'war-board-toggle': el => { el.closest('.war-board')?.classList.toggle('flip'); },
  // dialogs
  modal: el => game.setModal(
    el.dataset.modal as 'menu' | 'factions' | 'chronicle' | 'statecraft' | 'victory' | 'help',
    el.dataset.tab as 'domestic' | 'diplomacy' | undefined,
  ),
  'statecraft-tab': el => game.setStatecraftTab(el.dataset.id === 'diplomacy' ? 'diplomacy' : 'domestic'),
  'modal-close': () => game.closeModal(),
  'copy-summary': async el => {
    try { await navigator.clipboard.writeText(summaryText()); el.textContent = '복사됨'; } catch { el.textContent = '복사 실패'; }
  },
  'winner-close': () => game.dismissWinner(),
  // battle
  'attack-confirm': () => game.confirmAttack(),
  'attack-cancel': () => game.cancelAttack(),
  'report-ok': () => game.dismissBattleReport(),
  'reaction-ok': () => game.dismissReaction(),
  // battle arena (Full-Screen Grand Tug-of-War + Slay-the-Spire floating cards!)
  'arena-open': () => { game.setModal(null); grand.open(); },
  'grand-close': () => grand.close(),
  'grand-start': () => grand.startCharge(),
  'grand-standoff': () => grand.backToStandoff(),
  'grand-rematch': el => grand.rematch(el.dataset.id === 'same'),
  'grand-toggle-scout': () => grand.toggleScouted(),
  'grand-card': el => grand.decide(el.dataset.id as DeployCardId),
  'grand-keep': () => grand.decide('none'),
  'grand-report': () => grand.reportCampaign(),
  'grand-handover': el => grand.handOver(el.dataset.id as 'strict' | 'limited' | 'full'),
  'clash-close': () => clash.close(),
  'clash-start': () => clash.start(),
  'clash-setup': () => clash.backToSetup(),
  'clash-rematch': el => clash.rematch(el.dataset.id === 'same'),
  'clash-toggle-scout': () => clash.toggleScouted(),
  'clash-lane': el => clash.selectLane(el.dataset.lane as LaneKey),
  'clash-card': el => clash.selectCard(el.dataset.id as RoundCardChoice),
  'clash-commit': () => clash.commitRound(),
  'arena-close': () => arena.close(),
  'arena-report': () => arena.report(),
  'arena-handover': el => arena.handOver(el.dataset.id as 'strict' | 'limited' | 'full'),
  // first delegation
  'del-open': () => { game.setModal(null); delegation.open(); },
  'del-close': () => delegation.close(),
  'del-select': el => delegation.select(el.dataset.id!),
  'del-objective': el => delegation.setObjective(el.dataset.id as Objective),
  'del-autonomy': el => delegation.setAutonomy(el.dataset.id as Autonomy),
  'del-assign': () => delegation.assign(),
  'del-direct': () => delegation.commandInPerson(),
  'del-read': () => delegation.readReport(),
  'del-depth': el => delegation.setDepth(el.dataset.id as ReportDepth),
  'del-next': () => delegation.next(),
  'del-restart': () => delegation.restart(),
  'arena-reset': () => arena.resetPlan(),
  'arena-start': () => arena.start(),
  'arena-plan': () => arena.backToPlan(),
  'arena-rematch': el => arena.rematch(el.dataset.id === 'same'),
  'arena-speed': el => arena.setSpeed(Number(el.dataset.id) as Speed),
  'arena-choose': el => arena.choose(el.dataset.id!),
  'arena-send': el => arena.sendFree(el.dataset.id!, el.dataset.lane as Lane),
  'arena-card-select': el => arena.selectCard(el.dataset.id as CardId),
  'arena-card-target': el => arena.selectTarget(el.dataset.id!),
  'arena-card-play': () => arena.playCard(),
  'arena-card-cancel': () => arena.selectCard(null),
};

const CHANGES: Record<string, (el: HTMLInputElement | HTMLSelectElement) => void> = {
  'setup-scenario': el => { setupForm.scenarioId = el.value as HumanScenarioId; render(); },
  'setup-faction': el => { setupForm.factionId = el.value as FactionId; render(); },
  'setup-seed': el => { const n = Number(el.value); if (Number.isFinite(n)) setupForm.seed = Math.trunc(n); },
  'arena-seat': el => arena.seat(el.dataset.slot as Slot, Number(el.dataset.seat), el.value),
  'arena-kind': el => arena.setKind(el.dataset.slot as Slot, el.value as UnitKind),
  'arena-stance': el => arena.setStance(el.dataset.slot as Slot, el.value as Stance),
  'arena-gambit': el => arena.setGambit(el.dataset.slot as Slot, el.value as GambitId),
  'arena-preset': el => arena.setPreset(el.value),
  'arena-seed': el => arena.setSeed(Number(el.value)),
  'arena-terrain': el => arena.setTerrain(el.value),
  'clash-kind': el => clash.setLaneKind(el.dataset.lane as LaneKey, el.value as UnitKind),
  'clash-cmd': el => clash.setLaneCommander(el.dataset.lane as LaneKey, el.value),
  'clash-staff': el => clash.setStaff(el.value),
  'clash-res-kind': el => clash.setReserveKind(el.value as UnitKind),
  'clash-res-rule': el => clash.setReserveRule(el.value as ReserveRule),
  'clash-preset': el => clash.setPreset(el.value),
  'clash-terrain': el => clash.setTerrain(el.value),
  'grand-staff': el => grand.setStaff(el.value),
  'grand-preset': el => grand.setPreset(el.value),
};

app.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  const el = target.closest<HTMLElement>('[data-act]');
  if (!el) {
    if (target.closest('.map-viewport') && !target.closest('.sh-overlay, .dialog')
      && (game.selectedTerritoryId || game.selectedForceId || game.showForcesDock)) {
      game.clearSelection();
    }
    return;
  }
  if ((el as HTMLButtonElement).disabled) return;
  const action = ACTIONS[el.dataset.act!];
  if (!action) return;
  event.preventDefault();
  void Promise.resolve(action(el)).catch(error => console.error(error));
});

// Buttons inside panels that refresh while a battle runs fire on press, so a
// refresh between press and release cannot swallow the click.
app.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-press]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  event.preventDefault();
  void Promise.resolve(ACTIONS[el.dataset.press!]?.(el)).catch(error => console.error(error));
});

app.addEventListener('change', event => {
  const el = (event.target as HTMLElement).closest<HTMLInputElement | HTMLSelectElement>('[data-change]');
  if (el) CHANGES[el.dataset.change!]?.(el);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (game.modal) game.setModal(null);
    else if (game.selectedTerritoryId || game.selectedForceId || game.showForcesDock) game.clearSelection();
  }
  if (event.key === ' ' && arena.active && arena.phase === 'battle' && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) {
    event.preventDefault();
    arena.setSpeed(arena.speed === 0 ? 1 : 0);
  }
});

void game.restoreBattle().finally(render);

// Hovering an order lights up its target on the map.
app.addEventListener('pointerover', event => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-hover-territory]');
  app.querySelectorAll('.hover-target').forEach(n => n.classList.remove('hover-target'));
  if (!el) return;
  const id = el.dataset.hoverTerritory!;
  app.querySelectorAll(`.node[data-id="${CSS.escape(id)}"], .terr[data-id="${CSS.escape(id)}"]`).forEach(n => n.classList.add('hover-target'));
});
