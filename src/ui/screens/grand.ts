// Ultra-Simple Slay-the-Spire Floating Overlay HUD for 3-Unit Deployment & Staying Power.
import {
  DEPLOY_CARDS,
  DEPLOY_META,
  cardCooldownRemaining,
  enemyPreferenceText,
  isCardReady,
  type DeployCardId,
} from '../../arena/grand-battle.ts';
import { ENEMY_PRESETS, TAG_NAME } from '../../arena/roster.ts';
import type { GrandController } from '../grand-controller.ts';
import { drawGrandStage, grandStage } from '../grand-stage.ts';
import type { Frame } from '../layout.ts';
import { esc, num } from '../text.ts';

export const drawGrandView = (ctrl: GrandController): void => {
  drawGrandStage(ctrl.battle, ctrl.phase, ctrl.phaseStartedAt, ctrl.frozenTime);
};

const cardAxisClass = (id: DeployCardId): string =>
  id === 'infantry' ? 'axis-phalanx' : id === 'archer' ? 'axis-skirmish' : 'axis-assault';

export const grandFrame = (ctrl: GrandController): Frame => {
  const b = ctrl.battle;
  const camp = ctrl.campaign;
  const pPct = Math.round((b.playerMen / Math.max(1, b.playerMax)) * 100);
  const ePct = Math.round((b.enemyMen / Math.max(1, b.enemyMax)) * 100);
  const tugPct = Math.round(50 + b.front * 0.45);
  const intel = b.scouted
    ? `사전 정찰 완료 · ${enemyPreferenceText(b.presetId)} (참모 정확도 상승)`
    : '미정찰 · 적 지휘관 성향 미확인 (전략 맵에서 정찰 후 공격하면 유리합니다)';

  // Floating Top Tug-of-War Bar (1 crisp line!)
  const exitControl = camp
    ? `<span class="gh-exit">${camp.setup.role === 'attacker' ? '공격전' : '방어전'}</span>`
    : `<button class="gh-exit" data-act="grand-close">나가기</button>`;
  const topHud = `<div class="gh-top">
    <div class="gh-side ally">
      <b>${esc(b.playerName)}</b>
      <span class="gh-num">${num(b.playerMen)}</span>
    </div>
    <div class="gh-tug" title="전선 밀림 상태">
      <div class="gh-tug-track">
        <i class="gh-tug-ally" style="width:${tugPct}%"></i>
        <b class="gh-tug-pin" style="left:${tugPct}%">⚔</b>
      </div>
      <div class="gh-tug-sub">
        <span>아군 ${pPct}%</span>
        <span class="gh-rps-mini">🛡 보병(유지·방어) · 🏹 궁병(화살 소진 시 이탈) · 🐎 기병(막히면 패퇴)</span>
        <span>적 ${ePct}%</span>
      </div>
    </div>
    <div class="gh-side enemy">
      <span class="gh-num">${num(b.enemyMen)}</span>
      <b>${esc(b.enemyName)}</b>
    </div>
    ${exitControl}
  </div>`;

  let bottomHud = '';

  if (ctrl.phase === 'split_standoff') {
    const staffOptions = ctrl.availableStaff
      .map(c => `<option value="${c.id}" ${b.formation.staffId === c.id ? 'selected' : ''}>${esc(c.name)}(${c.tags.map(t => TAG_NAME[t]).join('·')})</option>`)
      .join('');
    const bonusTags: string[] = [];
    if (b.playerBonus > 0) bonusTags.push(`아군 지형/역전 +${Math.round(b.playerBonus * 100)}%`);
    if (b.enemyBonus > 0) bonusTags.push(`적 방어/역전 +${Math.round(b.enemyBonus * 100)}%`);
    const bonusText = bonusTags.length ? ` · ${bonusTags.join(' · ')}` : '';
    const delegateBtns = camp?.delegate
      ? `<button class="gh-pill-btn" data-act="grand-handover" data-id="limited" title="지휘관에게 전투를 맡기고 전령 보고를 받습니다">장군에게 위임</button>`
      : '';
    bottomHud = `<div class="gh-bottom gh-setup">
      <div class="gh-setup-bar">
        <label>참모 <select data-change="grand-staff">
          <option value="">없음</option>
          ${staffOptions}
        </select></label>
        ${camp
          ? `<span class="gh-pill-btn">${b.scouted ? '🔍 정찰 완료' : '🌫 미정찰'}</span>${delegateBtns}`
          : `<label>상대 <select data-change="grand-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === ctrl.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
             <button class="gh-pill-btn" data-act="grand-toggle-scout">${ctrl.scouted ? '사전조사 ON' : '미조사'}</button>`}
        <button class="primary gh-start-btn" data-act="grand-start">⚔ 전투 개시!</button>
      </div>
      <div class="gh-intel-line">${esc(intel)}${esc(bonusText)}</div>
    </div>`;
  } else if (ctrl.phase === 'decision') {
    const ch = b.chatter[ctrl.chatterIndex % Math.max(1, b.chatter.length)];
    const dots = b.chatter.map((_, i) => `<i class="${i === ctrl.chatterIndex ? 'on' : ''}"></i>`).join('');

    const cardsHtml = DEPLOY_CARDS.map(id => {
      const m = DEPLOY_META[id];
      const ready = isCardReady(b, 'player', id);
      const cd = cardCooldownRemaining(b, 'player', id);
      return `<button class="gh-card ${cardAxisClass(id)} ${ready ? '' : 'used'}" data-press="grand-card" data-id="${id}" ${ready ? '' : 'disabled'}>
        <span class="ghc-beats">${ready ? m.stamina : `재보충 ${cd}초`}</span>
        <span class="ghc-art">${m.glyph}</span>
        <strong class="ghc-name">${esc(m.name)}</strong>
        <small class="ghc-role">${esc(m.role)}</small>
      </button>`;
    }).join('');

    bottomHud = `<div class="gh-bottom gh-decision">
      <div class="gh-tent tone-${ch?.tone ?? 'info'}">
        <div class="gh-tent-avatar">⚑</div>
        <div class="gh-tent-body">
          <div class="gh-tent-head">
            <b>${esc(ch?.speaker ?? '지휘부')} <small>${esc(ch?.role ?? '')}</small></b>
            <span class="gh-dots">${dots}</span>
          </div>
          <p class="gh-tent-line">${esc(ch?.text ?? '투입할 병사를 골라 주십시오.')}</p>
        </div>
      </div>

      <div class="gh-hand">${cardsHtml}</div>

      <div class="gh-side-btns">
        <button class="gh-action-btn keep" data-press="grand-keep">
          <b>⚔ 전선 유지</b>
          <small>투입 없이 지켜보기</small>
        </button>
      </div>
    </div>`;
  } else if (ctrl.phase === 'clash' || ctrl.phase === 'charge') {
    const badges: string[] = [];
    if (b.clashSec < b.playerShieldUntil) badges.push('<span class="gh-buff" style="border-color:#4f92e0">🛡 아군 보병 방패벽!</span>');
    if (b.clashSec < b.playerArchersUntil) {
      const rem = Math.max(0, Math.ceil(b.playerArchersUntil - b.clashSec));
      badges.push(`<span class="gh-buff" style="border-color:#57b87a">🏹 궁병 사격 중 (화살 ${rem}초)</span>`);
    }
    if (b.playerCavalryState === 'charging') badges.push('<span class="gh-buff" style="border-color:#e05a4f">🐎 아군 기병 돌격!</span>');
    if (b.playerCavalryState === 'routed') badges.push('<span class="gh-buff" style="border-color:#e07a6a">💥 아군 기병 저지됨 · 패퇴!</span>');
    if (b.enemyCavalryState === 'routed') badges.push('<span class="gh-buff" style="border-color:#ffe066">🛡 적 기병 방패벽에 패퇴!</span>');

    const liveCards = ctrl.phase === 'clash'
      ? `<div class="gh-hand gh-live-hand">${DEPLOY_CARDS.map(id => {
          const m = DEPLOY_META[id];
          const ready = isCardReady(b, 'player', id);
          const cd = cardCooldownRemaining(b, 'player', id);
          return `<button class="gh-card gh-card-sm ${cardAxisClass(id)} ${ready ? '' : 'used'}" data-press="grand-card" data-id="${id}" ${ready ? '' : 'disabled'}>
            <span class="ghc-beats">${ready ? '선제 투입' : `${cd}초`}</span>
            <span class="ghc-art">${m.glyph}</span>
            <strong class="ghc-name">${esc(m.name)}</strong>
          </button>`;
        }).join('')}</div>`
      : '';

    bottomHud = `<div class="gh-bottom gh-live-wrap">
      ${badges.length ? `<div class="gh-live-badges">${badges.join('')}</div>` : ''}
      ${liveCards}
    </div>`;
  } else if (ctrl.phase === 'result') {
    const win = b.winner === 'player';
    bottomHud = `<div class="gh-result-modal">
      <h1 class="${win ? 'good' : 'bad'}">${win ? '승리!' : '패배'}</h1>
      <p>${esc(b.winReason)}</p>
      <div class="gh-result-btns">
        ${camp
          ? `<button class="primary big" data-act="grand-report">${esc(camp.doneLabel)}</button>`
          : `<button class="primary big" data-act="grand-rematch" data-id="next">새로운 전장으로 다시</button>
             <button data-act="grand-rematch" data-id="same">같은 조건 재도전</button>
             <button data-act="grand-standoff">대치 화면으로</button>`}
      </div>
    </div>`;
  }

  return {
    screen: 'grand-battle',
    top: null,
    stage: grandStage(() => drawGrandView(ctrl)),
    panel: { center: '' },
    overlay: `<div class="gh-overlay">${topHud}${bottomHud}</div>`,
  };
};
