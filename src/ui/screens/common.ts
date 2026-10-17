// Pieces every in-game screen shares: the top bar and the menu dialogs.
import { HUMAN_SCENARIOS, buildHumanPublicDevelopments } from '../../regional/index.ts';
import { emblem, pips } from '../art.ts';
import type { Game } from '../game.ts';
import {
  describeDevelopment,
  esc,
  factionCounts,
  factionName,
  goalLabel,
  goalProgress,
} from '../text.ts';

export const topBar = (game: Game): string => {
  const view = game.view;
  return `
    <div class="top-faction">${emblem(view.playerFactionId)}<b>${esc(factionName(view.playerFactionId))}</b></div>
    <div class="top-stat"><small>라운드</small><b>${view.round}</b></div>
    <div class="top-stat"><small>명령력</small><b>${view.commandBudget}/${view.maxCommandBudget}</b>${pips(view.commandBudget, view.maxCommandBudget)}</div>
    <div class="top-stat"><small>목표 · ${esc(goalLabel(game.scenarioId))}</small><b>${esc(goalProgress(view, game.scenarioId))}</b></div>
    <div class="top-spacer"></div>
    <button class="ghost" data-act="modal" data-modal="factions">세력 현황</button>
    <button class="ghost" data-act="modal" data-modal="chronicle">전황 기록</button>
    <button class="ghost" data-act="modal" data-modal="menu">메뉴</button>`;
};

const dialog = (title: string, body: string): string => `
  <div class="dialog-backdrop" data-act="modal-close"></div>
  <section class="dialog" role="dialog" aria-label="${esc(title)}">
    <header><h2>${esc(title)}</h2><button class="ghost" data-act="modal-close" aria-label="닫기">✕</button></header>
    <div class="dialog-body">${body}</div>
  </section>`;

export const modalOverlay = (game: Game): string | undefined => {
  if (!game.modal) return undefined;
  if (game.modal === 'pick-player' && game.pendingRawSave) {
    return dialog('플레이할 세력 선택', `
      <p>이 저장에는 플레이어 세력이 기록되어 있지 않습니다. 이어서 지휘할 세력을 고르세요.</p>
      <div class="dialog-list">${game.pendingRawSave.factionIds.map(id =>
        `<button data-act="load-as" data-id="${id}">${emblem(id)}${esc(factionName(id))}</button>`).join('')}</div>`);
  }
  if (!game.session) return undefined;
  const view = game.view;
  if (game.modal === 'menu') {
    const locked = game.battleLocked;
    return dialog('메뉴', `
      <div class="dialog-list">
        <button data-act="save" ${locked ? 'disabled' : ''}>저장</button>
        <button data-act="load" ${locked ? 'disabled' : ''}>불러오기</button>
        <button data-act="copy-summary">세션 기록 복사</button>
        <button data-act="quit" ${locked ? 'disabled' : ''}>새 전쟁</button>
        <button data-act="arena-open">전투 시험장</button>
      </div>
      ${locked ? '<p class="muted">전투 중에는 저장·불러오기·새 전쟁을 할 수 없습니다.</p>' : ''}`);
  }
  if (game.modal === 'factions') {
    const counts = factionCounts(view);
    const rows = [...view.factionOrder].sort((a, b) => counts[b] - counts[a]).map(id => `
      <tr class="${id === view.playerFactionId ? 'me' : ''} ${id === view.activeFactionId ? 'active' : ''}">
        <td>${emblem(id)}${esc(factionName(id))}</td>
        <td class="num">${counts[id]}</td>
        <td><span class="bar"><i style="width:${Math.round(counts[id] / view.territories.length * 100)}%"></i></span></td>
      </tr>`).join('');
    return dialog('세력 현황', `
      <p class="muted">${esc(HUMAN_SCENARIOS[game.scenarioId].title)} · 영지 ${view.territories.length}곳 · 행동 순서 ${view.factionOrder.map(factionName).map(esc).join(' → ')}</p>
      <table class="faction-table"><thead><tr><th>세력</th><th>영지</th><th></th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (game.modal === 'chronicle') {
    const all = buildHumanPublicDevelopments(game.session, 0);
    return dialog(`전황 기록 · ${all.length}건`, all.length === 0
      ? '<p class="muted">아직 공개된 전황이 없습니다.</p>'
      : `<ol class="chronicle">${[...all].reverse().map(d => `<li><small>R${d.round}</small>${esc(describeDevelopment(view, d))}</li>`).join('')}</ol>`);
  }
  return undefined;
};
