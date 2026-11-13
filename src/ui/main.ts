// Entry point: picks the screen for the current game state, draws it into the
// frame, and routes clicks. Every clickable element carries data-act; the
// ACTIONS table below is the one place that maps those to game calls.
import { HUMAN_SCENARIOS, buildHumanFunSessionSummary } from '../regional/index.ts';
import type { FactionId, HumanScenarioId, TerritoryId } from '../regional/index.ts';
import type { Slot, Stance, UnitKind } from '../arena/roster.ts';
import type { Lane } from '../arena/sim.ts';
import { Arena, type Speed } from './arena.ts';
import { Delegation, type ReportDepth } from './delegation.ts';
import type { Autonomy, Objective } from '../delegation/campaign.ts';
import { Game } from './game.ts';
import { renderFrame, type Frame } from './layout.ts';
import { mapFit, mapFocus, mapZoom, resetMapCamera, setMapMode, type MapMode } from './map.ts';
import { arenaFrame, drawArenaStage } from './screens/arena.ts';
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
// A committed campaign attack is fought on the battle screen; its result goes back to the game.
game.onField = field => arena.openCampaign(field.setup, orders => game.finishField(orders), undefined, game.canDelegate(field.setup) ? (plan, autonomy) => game.delegateOrders(field.setup, plan, autonomy) : undefined);
const delegation = new Delegation(requestRender, (setup, finish, label) => arena.openCampaign(setup, finish, label));

/** Which screen to show. Order matters: an active battle wins over queued reports, and so on. */
const currentFrame = (): Frame => {
  if (arena.active) return arenaFrame(arena);
  if (delegation.active) return delegationFrame(delegation);
  if (!game.session) return setupFrame(game);
  if (game.battleReports[0]) return battleReportFrame(game, game.battleReports[0]);
  if (game.reactions[0]) return reactionFrame(game, game.reactions[0]);
  if (game.pendingAttack) return preBattleFrame(game, game.pendingAttack);
  const frame = strategyFrame(game);
  return { ...frame, overlay: winnerOverlay(game) ?? frame.overlay };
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
  order: el => { const c = game.legal[Number(el.dataset.index)]; if (c) game.issue(c); },
  recruit: el => game.startRecruit(el.dataset.id || null),
  'end-turn': () => game.endTurn(),
  'center-tab': el => { game.centerTab = el.dataset.id === 'officer' ? 'officer' : 'territory'; requestRender(); },
  tax: el => game.setTax(el.dataset.id as 'low' | 'normal' | 'high'),
  reinforce: el => game.reinforce(el.dataset.id!),
  hire: el => game.hire(el.dataset.id!),
  gift: el => game.gift(el.dataset.id as FactionId),
  feast: el => game.feast(el.dataset.id as TerritoryId),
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
  modal: el => game.setModal(el.dataset.modal as 'menu' | 'factions' | 'chronicle' | 'statecraft' | 'victory' | 'help'),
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
  // battle arena
  'arena-open': () => { game.setModal(null); arena.open(); },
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
};

const CHANGES: Record<string, (el: HTMLInputElement | HTMLSelectElement) => void> = {
  'setup-scenario': el => { setupForm.scenarioId = el.value as HumanScenarioId; render(); },
  'setup-faction': el => { setupForm.factionId = el.value as FactionId; render(); },
  'setup-seed': el => { const n = Number(el.value); if (Number.isFinite(n)) setupForm.seed = Math.trunc(n); },
  'arena-seat': el => arena.seat(el.dataset.slot as Slot, Number(el.dataset.seat), el.value),
  'arena-kind': el => arena.setKind(el.dataset.slot as Slot, el.value as UnitKind),
  'arena-stance': el => arena.setStance(el.dataset.slot as Slot, el.value as Stance),
  'arena-preset': el => arena.setPreset(el.value),
  'arena-seed': el => arena.setSeed(Number(el.value)),
  'arena-terrain': el => arena.setTerrain(el.value),
};

app.addEventListener('click', event => {
  const el = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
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
  if (event.key === 'Escape' && game.modal) game.setModal(null);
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
