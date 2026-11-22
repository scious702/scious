// Screens for the 3-Lane Round-Based Mass-Battle (Spectral Force + Unicorn Overlord + Slay the Spire).
import {
  ALL_CARD_IDS,
  AXIS_ICON,
  AXIS_NAME,
  MAX_CARD_PLAYS,
  TACTIC_CARDS,
  enemyHabitOf,
} from '../../arena/cards.ts';
import {
  LANE_KEYS,
  LANE_LABEL,
  LANE_SHORT,
  RESERVE_RULES,
  TERRAINS,
  analyzeClashCard,
  createClashBattle,
  matchupLabel,
  type ClashBattle,
  type LaneKey,
  type ReserveRule,
  type RoundCardChoice,
} from '../../arena/clash-sim.ts';
import { COMMANDERS, ENEMY_PRESETS, KIND_NAME, TAG_NAME, UNIT_KINDS } from '../../arena/roster.ts';
import type { ClashController } from '../clash-controller.ts';
import { clashStage, drawClashStage } from '../clash-stage.ts';
import type { Frame } from '../layout.ts';
import { esc, num } from '../text.ts';

const CARD_UI: Record<string, { glyph: string; beats: string; short: string }> = {
  wedge_charge: { glyph: '⚔', beats: '🟢 기동 격파', short: '돌진·공격 강화' },
  iron_phalanx: { glyph: '🛡', beats: '🔴 돌격 역살', short: '기병 저지·반격' },
  feint_volley: { glyph: '🏹', beats: '🔵 방진 붕괴', short: '창벽 해제·교란' },
  rally_cry: { glyph: '⚑', beats: '상성 무관', short: '사기·방어 강화' },
};

const tagSummary = (id: string): string => {
  const c = COMMANDERS.find(x => x.id === id);
  return c ? `${c.name} (${c.tags.map(t => TAG_NAME[t]).join('·')})` : '— 비움 —';
};

export const drawClashView = (ctrl: ClashController): void => {
  const b = ctrl.battle ?? createClashBattle(ctrl.seed, ctrl.plan, ctrl.presetId, ctrl.terrainId, ctrl.scouted);
  drawClashStage(b, ctrl.selectedLane, ctrl.anim);
};

// ---- 1. Pre-Battle Setup (Unicorn Overlord style 3-lane & reserve deployment) ----

const setupFrame = (ctrl: ClashController): Frame => {
  const enemy = ENEMY_PRESETS.find(p => p.id === ctrl.presetId) ?? ENEMY_PRESETS[0];
  const habit = enemyHabitOf(enemy.id);

  const laneCards = ctrl.plan.lanes.map(l => `
    <div class="gambit-card">
      <div class="gb-head"><b>${LANE_LABEL[l.lane]}</b><small>${num(l.men)}${l.veteran ? ' ★' : ''}</small></div>
      <label class="gb-field"><span>병종</span>
        <select data-change="clash-kind" data-lane="${l.lane}">
          ${UNIT_KINDS.map(k => `<option value="${k}" ${l.kind === k ? 'selected' : ''}>${KIND_NAME[k]}</option>`).join('')}
        </select></label>
      <label class="gb-field"><span>전선 지휘관</span>
        <select data-change="clash-cmd" data-lane="${l.lane}">
          ${COMMANDERS.map(c => `<option value="${c.id}" ${l.commanderId === c.id ? 'selected' : ''}>${esc(tagSummary(c.id))}</option>`).join('')}
        </select></label>
    </div>
  `).join('');

  const staffReserveCard = `
    <div class="gambit-card gb-special">
      <div class="gb-head"><b>참모 · 예비대</b><small>${num(ctrl.plan.reserveMen)}</small></div>
      <label class="gb-field"><span>예측 참모 (성향별 정확도 차이)</span>
        <select data-change="clash-staff">
          <option value="">— 참모 없음 —</option>
          ${COMMANDERS.map(c => `<option value="${c.id}" ${ctrl.plan.staffId === c.id ? 'selected' : ''}>${esc(tagSummary(c.id))}</option>`).join('')}
        </select></label>
      <label class="gb-field"><span>예비대 병종</span>
        <select data-change="clash-res-kind">
          ${UNIT_KINDS.map(k => `<option value="${k}" ${ctrl.plan.reserveKind === k ? 'selected' : ''}>${KIND_NAME[k]}</option>`).join('')}
        </select></label>
      <label class="gb-field"><span>예비대 자동 투입 작전</span>
        <select data-change="clash-res-rule">
          ${(Object.keys(RESERVE_RULES) as ReserveRule[]).map(r => `<option value="${r}" ${ctrl.plan.reserveRule === r ? 'selected' : ''}>${RESERVE_RULES[r].name}</option>`).join('')}
        </select></label>
    </div>
  `;

  const right = `
    <div class="gb-setup-row">
      <label>상대 <select data-change="clash-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === ctrl.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label>전장 <select data-change="clash-terrain">${TERRAINS.map(t => `<option value="${t.id}" ${t.id === ctrl.terrainId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    </div>
    <p class="scout-report">
      <b>사전 조사 상태</b> <button class="tiny" data-act="clash-toggle-scout">${ctrl.scouted ? '조사 완료 (클릭해 미조사 체험)' : '미조사 상태 (클릭해 조사)'}</button><br>
      ${ctrl.scouted
        ? `<b>적 지휘관 성향</b> ${esc(habit.scoutSummary)}`
        : '<small>사전 조사가 없어 적의 선호 전술은 교전하며 파악해야 합니다.</small>'}
    </p>
    <div class="orders"><button class="primary big" data-act="clash-start">작전 확정 · 3전선 출격!</button></div>
  `;

  return {
    screen: 'arena-plan',
    top: `<div class="top-faction"><b>3전선 결전</b> <small class="muted">· 작전 배치</small></div>
      <div class="top-stat"><small>병종 상성</small><b>검 &gt; 창 &gt; 기병 &gt; 검·궁병</b></div>
      <div class="top-stat"><small>카드 수싸움</small><b>🔴 돌격 ▶ 🟢 기동 ▶ 🔵 방진 ▶ 🔴</b></div>
      <div class="top-spacer"></div>
      <button class="ghost tiny" data-act="clash-close">타이틀로</button>`,
    stage: clashStage(() => drawClashView(ctrl)),
    panel: {
      center: `<div class="gambit-header"><h3 class="slot-title">3전선 배치 & 예비대 자동 작전 <small>좌익·중앙·우익에 병종을 배치하고, 5합 동안 카드로 승부를 뒤집으세요</small></h3></div>
        <div class="clash-setup-grid">${laneCards}${staffReserveCard}</div>`,
      right,
    },
  };
};

// ---- 2. Live 3-Lane Round Battle (Full-Width Zero-Sidebar HUD) ----

const battleFrame = (ctrl: ClashController): Frame => {
  const b: ClashBattle = ctrl.battle!;
  const pTotal = LANE_KEYS.reduce((s, l) => s + b.player[l].men, 0);
  const eTotal = LANE_KEYS.reduce((s, l) => s + b.enemy[l].men, 0);
  const pMax = LANE_KEYS.reduce((s, l) => s + b.player[l].maxMen, 0);
  const eMax = LANE_KEYS.reduce((s, l) => s + b.enemy[l].maxMen, 0);
  const pPct = Math.round((pTotal / Math.max(1, pMax)) * 100);
  const ePct = Math.round((eTotal / Math.max(1, eMax)) * 100);

  const habit = enemyHabitOf(b.presetId);
  const intelText = b.scouted
    ? habit.scoutSummary
    : b.revealedEnemyAxes.length
      ? `확인됨: ${b.revealedEnemyAxes.map(ax => `${AXIS_ICON[ax]} ${AXIS_NAME[ax]}`).join(' · ')}`
      : '적 성향 미확인';

  const displayRound = ctrl.anim.phase !== 'standoff' && ctrl.anim.outcome ? ctrl.anim.outcome.round : b.round;
  const top = `<div class="top-faction"><b>제 ${displayRound} / ${b.maxRounds} 합</b> <small class="muted">· ${esc(b.terrain.name)}</small></div>
    <div class="clash-meter">
      <span class="cm-side ally">아군 ${num(pTotal)}</span>
      <span class="cm-bar"><i class="cm-ally" style="width:${pPct}%"></i></span>
      <b class="cm-vs">VS</b>
      <span class="cm-bar"><i class="cm-enemy" style="width:${ePct}%"></i></span>
      <span class="cm-side enemy">${esc(b.enemyName)} ${num(eTotal)}</span>
    </div>
    <span class="seal-pill">내 패 <b>${b.playerPlaysLeft}/${MAX_CARD_PLAYS}</b></span>
    <span class="seal-pill enemy">적 패 <b>${b.enemyPlaysLeft}/${MAX_CARD_PLAYS}</b></span>
    <div class="top-spacer"></div>
    <button class="ghost tiny" data-act="clash-setup">작전 다시</button>
    <button class="ghost tiny" data-act="clash-close">나가기</button>`;

  const stage = clashStage(
    () => drawClashView(ctrl),
    lane => ctrl.selectLane(lane),
  );

  // During Reveal / Cut-in / Mass Clash animation: show clean cinematic status bar
  if (ctrl.anim.phase !== 'standoff' && ctrl.anim.outcome) {
    const out = ctrl.anim.outcome;
    const phaseLabel = ctrl.anim.phase === 'reveal' ? '전술 동시 공개!' : ctrl.anim.phase === 'cutin' ? '필살 전술 발동!' : '병력 vs 병력 정면 격돌 중!';
    const lanePills = LANE_KEYS.map(l => {
      const lo = out.lanes[l];
      return `<div class="clash-live-pill tone-${lo.winner === 'player' ? 'good' : lo.winner === 'enemy' ? 'bad' : 'even'}">
        <b>${LANE_SHORT[l]}</b>
        <span>${esc(lo.note)}</span>
        ${lo.reserveJoined ? `<small>★ ${lo.reserveJoined === 'player' ? '아군' : '적'} 예비대 합류!</small>` : ''}
      </div>`;
    }).join('');
    return {
      screen: 'arena-battle',
      top,
      stage,
      panel: {
        center: `<div class="clash-cinematic-bar">
          <div class="ccb-head"><span class="ccb-badge">${phaseLabel}</span><strong>${esc(out.headline)}</strong></div>
          <div class="ccb-lanes">${lanePills}</div>
        </div>`,
      },
    };
  }

  // Standoff phase: Player reads advisor briefing, picks Focus Lane & Card, and clicks Commit!
  const laneTabs = LANE_KEYS.map(l => {
    const p = b.player[l];
    const e = b.enemy[l];
    const mu = matchupLabel(p.kind, e.kind);
    const sel = ctrl.selectedLane === l;
    const frontTxt = b.front[l] > 10 ? `우세 +${b.front[l]}` : b.front[l] < -10 ? `열세 ${b.front[l]}` : '대치 중';
    return `<button class="lane-tab ${sel ? 'is-target' : ''}" data-press="clash-lane" data-lane="${l}">
      <span class="lt-head"><b>${LANE_SHORT[l]}</b><small class="mu-${mu.tone}">${mu.text}</small></span>
      <span class="lt-body">${KIND_NAME[p.kind]} ${num(p.men)} vs 적 ${KIND_NAME[e.kind]} ${num(e.men)} · <em>${frontTxt}</em></span>
    </button>`;
  }).join('');

  const showAnalysis = ctrl.selectedCard !== 'none';
  const analysis = analyzeClashCard(b, ctrl.selectedCard, ctrl.selectedLane);
  const advisorSpeaker = showAnalysis ? analysis.speaker : b.briefing.speaker;
  const advisorText = showAnalysis ? analysis.text : b.briefing.text;
  const advisorTone = showAnalysis ? `tone-${analysis.tone}` : 'is-briefing';
  const cardLabel = ctrl.selectedCard === 'none' ? '일반 교전' : TACTIC_CARDS[ctrl.selectedCard].name;

  const cards = [
    ...ALL_CARD_IDS.map(id => {
      const def = TACTIC_CARDS[id];
      const ui = CARD_UI[id];
      const used = b.playerUsed.includes(id);
      const disabled = used || b.playerPlaysLeft <= 0;
      const sel = ctrl.selectedCard === id;
      return `<button class="sts-card axis-${def.axis} ${sel ? 'selected' : ''} ${used ? 'used' : ''}" data-press="clash-card" data-id="${id}" ${disabled ? 'disabled' : ''}>
        <span class="sts-head"><span class="sts-type">${def.badge}</span><span class="sts-beats">${ui.beats}</span></span>
        <span class="sts-art">${ui.glyph}</span>
        <strong class="sts-name">${esc(def.name)}</strong>
        <small class="sts-short">${used ? '사용 완료' : ui.short}</small>
      </button>`;
    }),
    `<button class="sts-card axis-save ${ctrl.selectedCard === 'none' ? 'selected' : ''}" data-press="clash-card" data-id="none">
      <span class="sts-head"><span class="sts-type">절약</span><span class="sts-beats">패 보존</span></span>
      <span class="sts-art">⚔</span>
      <strong class="sts-name">일반 교전</strong>
      <small class="sts-short">카드 아끼고 정면 승부</small>
    </button>`,
  ].join('');

  return {
    screen: 'arena-battle',
    top,
    stage,
    panel: {
      center: `<div class="sts-deck">
        <div class="unit-strip-row">
          <div class="lane-tabs">${laneTabs}</div>
          <div class="rps-inline"><span class="r-assault">🔴돌격</span><i>▶</i><span class="r-skirmish">🟢기동</span><i>▶</i><span class="r-phalanx">🔵방진</span><i>▶</i><span class="r-assault">🔴</span></div>
        </div>
        <div class="mind-strip ${advisorTone}">
          <div class="mind-text">
            <b>${esc(advisorSpeaker)} <small class="muted">· 적 성향: ${esc(intelText)}</small></b>
            <span>${esc(advisorText)}</span>
          </div>
          <div class="mind-cta">
            <button class="primary fire-btn" data-press="clash-commit">${LANE_SHORT[ctrl.selectedLane]} · 「${esc(cardLabel)}」 개시!</button>
          </div>
        </div>
        <div class="sts-hand five-cards">${cards}</div>
      </div>`,
    },
  };
};

// ---- 3. Result Screen ----

const resultFrame = (ctrl: ClashController): Frame => {
  const b = ctrl.battle!;
  const verdict = b.winner === 'player' ? '승리!' : b.winner === 'enemy' ? '패배' : '무승부';
  const rows = b.history.map(h => `<li><small>제${h.round}합</small> ${esc(h.headline)}</li>`).join('');
  return {
    screen: 'arena-result',
    top: `<div class="top-faction"><b>3전선 결전 결과</b></div><div class="top-stat"><small>판정</small><b>${verdict}</b></div><div class="top-spacer"></div><button class="ghost tiny" data-act="clash-close">타이틀로</button>`,
    stage: clashStage(() => drawClashView(ctrl)),
    panel: {
      center: `<h2 class="verdict-line ${b.winner === 'player' ? 'good' : 'bad'}">${verdict}</h2>
        <p class="muted">${esc(b.winReason)}</p>
        <ol class="battle-log">${rows}</ol>`,
      right: `<div class="orders">
        <button class="primary big" data-act="clash-rematch" data-id="next">새로운 시드로 다시</button>
        <button data-act="clash-rematch" data-id="same">같은 조건으로 다시</button>
        <button data-act="clash-setup">작전 바꾸기</button>
      </div>`,
    },
  };
};

export const clashFrame = (ctrl: ClashController): Frame =>
  ctrl.phase === 'setup' || !ctrl.battle ? setupFrame(ctrl)
    : ctrl.phase === 'result' ? resultFrame(ctrl)
      : battleFrame(ctrl);
