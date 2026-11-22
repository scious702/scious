// Battle screens: Unicorn-Overlord pre-battle gambit setup, full-width
// Slay-the-Spire tactical card duel during battle, and post-battle debrief.
import {
  ABILITIES,
  COMBOS,
  ENEMY_PRESETS,
  GAMBITS,
  GAMBIT_IDS,
  KIND_NAME,
  SLOT_NAME,
  TAG_NAME,
  UNIT_KINDS,
  centerCombos,
  defaultGambitFor,
  type Commander,
  type Slot,
} from '../../arena/roster.ts';
import {
  ALL_CARD_IDS,
  AXIS_ICON,
  AXIS_NAME,
  MAX_CARD_PLAYS,
  TACTIC_CARDS,
  TELEGRAPH_TICKS,
  analyzeCardChoice,
  enemyHabitOf,
} from '../../arena/cards.ts';
import {
  COMRADE_BOND,
  START_ENVOYS,
  TERRAINS,
  armyName,
  bondKey,
  brokenShare,
  centerTeam,
  crisisOptions,
  playerArmies,
  terrainById,
  time,
} from '../../arena/sim.ts';
import { SLOT_SEATS, SPEEDS, type Arena } from '../arena.ts';
import { arenaStage, drawArena, drawPlan } from '../arena-stage.ts';
import type { Frame } from '../layout.ts';
import { esc, num } from '../text.ts';

const SEAT_NAMES: Record<Slot, string[]> = { center: ['주장', '부장', '참모'], left: ['지휘관'], right: ['지휘관'], free1: [], free2: [] };
const tagText = (c: Commander | undefined): string => (c?.tags ?? []).map(t => TAG_NAME[t]).join('·');
const diamonds = (n: number, max = START_ENVOYS): string => `<span class="envoys" aria-label="전령 ${n}/${max}">${'◆'.repeat(n)}<i>${'◇'.repeat(Math.max(0, max - n))}</i></span>`;
const rosterMap = (arena: Arena): Record<string, Commander> => Object.fromEntries(arena.roster.map(c => [c.id, c]));

export const drawArenaStage = (arena: Arena): void => {
  if (arena.battle) drawArena(arena.battle, arena.selectedTarget);
  else drawPlan(arena.plan, terrainById(arena.terrainId), rosterMap(arena));
};

const title = (arena: Arena): string => !arena.campaign ? '전투 시험장' : arena.campaign.setup.role === 'defender' ? '방어전' : '야전';
const closeButton = (arena: Arena): string => arena.campaign ? '' : '<button class="ghost tiny" data-act="arena-close">캠페인 화면으로</button>';

// ---- 1. Pre-Battle: Unicorn-Overlord Gambit Board ----

const scoutReport = (arena: Arena): string => {
  const setup = arena.campaign?.setup;
  const enemy = arena.enemy;
  const habit = enemyHabitOf(enemy.id);
  if (setup && !setup.scouted) {
    return `<p class="scout-report"><b>정찰 보고</b> 병력 약 ${num(setup.enemyEstimate)}<br><small>최근 정찰하지 않아 병종 구성과 적 지휘관의 전술 성향은 미확인입니다.</small></p>`;
  }
  const mix = UNIT_KINDS.map(k => {
    const men = enemy.armies.filter(a => a.kind === k).reduce((sum, a) => sum + a.men, 0);
    return men ? `${KIND_NAME[k]} 약 ${num(Math.round(men / 100) * 100)}` : '';
  }).filter(Boolean).join(' · ');
  return `<p class="scout-report"><b>정찰 보고</b> ${mix}<br><b>적 지휘관 성향</b> ${esc(habit.scoutSummary)}</p>`;
};

const planFrame = (arena: Arena): Frame => {
  const roster = arena.roster;
  const forceId = arena.campaign?.setup.forceCommanderId;

  const unitCards = arena.plan.map(p => {
    const gambit = p.gambit ?? defaultGambitFor(p.slot, p.kind);
    const seats = Array.from({ length: SLOT_SEATS[p.slot] }, (_, i) => {
      const fixed = Boolean(forceId) && p.slot === 'center' && i === 0;
      return `<label class="gb-field"><span>${SEAT_NAMES[p.slot][i]}</span>
        <select data-change="arena-seat" data-slot="${p.slot}" data-seat="${i}" ${fixed ? 'disabled' : ''}>
          <option value="">— 비움 —</option>
          ${roster.filter(c => fixed || c.id !== forceId).map(c => `<option value="${c.id}" ${p.commanders[i] === c.id ? 'selected' : ''} ${arena.isUnavailable(c.id) ? 'disabled' : ''}>${esc(c.name)} (${tagText(c)})${arena.isUnavailable(c.id) ? '·부상' : ''}</option>`).join('')}
        </select></label>`;
    }).join('');
    return `<div class="gambit-card">
      <div class="gb-head"><b>${SLOT_NAME[p.slot]}</b><small>${num(p.men)}${p.veteran ? ' ★' : ''}</small></div>
      <label class="gb-field"><span>병종</span>
        <select data-change="arena-kind" data-slot="${p.slot}">
          ${UNIT_KINDS.map(k => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${KIND_NAME[k]}</option>`).join('')}
        </select></label>
      <label class="gb-field"><span>전투 작전</span>
        <select data-change="arena-gambit" data-slot="${p.slot}">
          ${GAMBIT_IDS.map(g => `<option value="${g}" ${gambit === g ? 'selected' : ''}>${GAMBITS[g].icon} ${GAMBITS[g].name}</option>`).join('')}
        </select></label>
      <small class="gb-hint">${esc(GAMBITS[gambit].summary)}</small>
      ${seats || '<small class="muted gb-free">전투 중 자동 작전 수행</small>'}
    </div>`;
  }).join('');

  const combos = centerCombos(centerTeam(arena.plan, rosterMap(arena)));
  const center = arena.plan.find(p => p.slot === 'center')!;
  const bonds = arena.campaign?.setup.bonds ?? {};
  const centerIds = center.commanders.filter(Boolean);
  if (centerIds.some((x, i) => centerIds.slice(i + 1).some(y => (bonds[bondKey(x, y)] ?? 0) >= COMRADE_BOND))) {
    combos.push('comrades');
  }
  const comboStrip = combos.length
    ? `<div class="gb-combos">${combos.map(id => `<span title="${esc(COMBOS[id].effect)}">★ ${esc(COMBOS[id].name)}</span>`).join('')}</div>`
    : '';

  const terrain = terrainById(arena.terrainId);
  const setup = arena.campaign?.setup;
  const right = setup
    ? `<p><b>전장</b> ${esc(terrain.name)}${setup.enemyBonus ? ` · 적 방어 보너스` : ''}${setup.playerBonus ? ` · 아군 방어 보너스` : ''}</p>
       ${scoutReport(arena)}
       <div class="orders"><button class="primary big" data-act="arena-start">작전 확정 · 전투 개시</button></div>
       ${arena.campaign?.delegate ? `<div class="orders" style="margin-top:6px">
         <button class="tiny" data-act="arena-handover" data-id="limited">장군에게 맡기기 (재량)</button>
         <button class="tiny" data-act="arena-handover" data-id="full">전권 위임</button>
       </div>` : ''}`
    : `<div class="gb-setup-row">
         <label>상대 <select data-change="arena-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === arena.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
         <label>전장 <select data-change="arena-terrain">${TERRAINS.map(t => `<option value="${t.id}" ${t.id === arena.terrainId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
       </div>
       ${scoutReport(arena)}
       <div class="orders"><button class="primary big" data-act="arena-start">작전 확정 · 전투 개시</button></div>`;

  return {
    screen: 'arena-plan',
    top: `<div class="top-faction"><b>${title(arena)}</b> <small class="muted">· 전투 전 작전 설계</small></div>
      <div class="top-stat"><small>기본 상성</small><b>검 &gt; 창 &gt; 기병 &gt; 검·궁병</b></div>
      <div class="top-stat"><small>카드 수싸움</small><b>🔴 돌격 ▶ 🟢 기동 ▶ 🔵 방진 ▶ 🔴</b></div>
      <div class="top-spacer"></div>
      <button class="ghost tiny" data-act="arena-reset">기본 작전</button>
      ${closeButton(arena)}`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: {
      center: `<div class="gambit-header"><h3 class="slot-title">5군 작전 배치 <small>전투가 시작되면 각 군이 정해진 작전대로 스스로 움직입니다</small></h3>${comboStrip}</div>
        <div class="gambit-grid">${unitCards}</div>
        ${arena.warnings.map(w => `<p class="message warn">${esc(w)}</p>`).join('')}`,
      right,
    },
  };
};

// ---- 2. Live Battle: Full-Width Zero-Sidebar Card Duel HUD ----

const CARD_ICONS: Record<string, { glyph: string; beats: string; short: string }> = {
  wedge_charge: { glyph: '⚔', beats: '🟢 기동 격파', short: '돌진·공격 강화' },
  iron_phalanx: { glyph: '🛡', beats: '🔴 돌격 역살', short: '기병 저지·반격' },
  feint_volley: { glyph: '🏹', beats: '🔵 방진 붕괴', short: '창벽 해제·교란' },
  rally_cry: { glyph: '⚑', beats: '상성 무관', short: '사기·대형 회복' },
};

const horizontalArmyStrip = (arena: Arena): string => {
  const b = arena.battle!;
  const pills = playerArmies(b).map(a => {
    const activeTarget = arena.selectedTarget === a.id;
    const activeCard = b.tactics.activeCards[a.id];
    const cardDot = activeCard && activeCard.until > b.tick
      ? `<span class="pill-card" style="background:${TACTIC_CARDS[activeCard.cardId].color}">${TACTIC_CARDS[activeCard.cardId].badge}</span>`
      : '';
    const label = a.leadName ? `${SLOT_NAME[a.slot].replace('군', '')}·${a.leadName}` : SLOT_NAME[a.slot];
    return `<button class="unit-tab ${a.status} ${activeTarget ? 'is-target' : ''}" data-press="arena-card-target" data-id="${a.id}" ${a.status === 'gone' ? 'disabled' : ''}>
      <span class="ut-top"><b>${esc(label)}</b><small>${num(Math.round(a.men))}</small>${cardDot}</span>
      <span class="ut-bars">
        <span class="bar men"><i style="width:${Math.round(a.men / a.maxMen * 100)}%"></i></span>
        <span class="bar morale"><i style="width:${Math.round(a.morale)}%"></i></span>
      </span>
    </button>`;
  }).join('');

  return `<div class="unit-strip-row">
    <div class="unit-tabs">${pills}</div>
    <div class="rps-inline" title="전술 카드 가위바위보 상성">
      <span class="r-assault">🔴돌격</span><i>▶</i><span class="r-skirmish">🟢기동</span><i>▶</i><span class="r-phalanx">🔵방진</span><i>▶</i><span class="r-assault">🔴</span>
    </div>
  </div>`;
};

const cardDeckArea = (arena: Arena): string => {
  const b = arena.battle!;
  const t = b.tactics;
  const tg = t.telegraph;
  const habit = enemyHabitOf(b.presetId);
  const intelBadge = t.scouted
    ? habit.scoutSummary
    : t.revealedEnemyAxes.length
      ? `확인됨: ${t.revealedEnemyAxes.map(ax => `${AXIS_ICON[ax]} ${AXIS_NAME[ax]}`).join(' · ')}`
      : '적 성향 미확인 (교전 중 파악)';

  let mindStrip = '';
  if (arena.selectedCard) {
    const card = TACTIC_CARDS[arena.selectedCard];
    const analysis = analyzeCardChoice(b, arena.selectedCard, arena.selectedTarget);
    const targetArmy = b.armies.find(a => a.id === arena.selectedTarget);
    const targetLabel = targetArmy ? `${SLOT_NAME[targetArmy.slot]}${targetArmy.leadName ? `·${targetArmy.leadName}` : ''}` : '부대';
    mindStrip = `<div class="mind-strip tone-${analysis.tone}">
      <div class="mind-text">
        <b>${esc(analysis.speaker)}</b>
        <span>${esc(analysis.text)}</span>
      </div>
      <div class="mind-cta">
        <button class="primary fire-btn" data-press="arena-card-play">${esc(targetLabel)}에 「${esc(card.name)}」 발동!</button>
        <button class="ghost tiny" data-press="arena-card-cancel">취소</button>
      </div>
    </div>`;
  } else if (tg) {
    const remain = Math.max(0, tg.firesAt - b.tick);
    const pct = Math.round((remain / TELEGRAPH_TICKS) * 100);
    mindStrip = `<div class="mind-strip is-telegraph">
      <div class="mind-text">
        <b>⚠ 적 전술 전조! (${(remain / 15).toFixed(1)}초) · ${esc(tg.advisorName)}(${esc(tg.advisorRole)})</b>
        <span>${esc(tg.warningText)}</span>
        <span class="telegraph-bar"><i style="width:${pct}%"></i></span>
      </div>
    </div>`;
  } else {
    const latest = b.log[b.log.length - 1];
    mindStrip = `<div class="mind-strip is-idle">
      <div class="mind-text">
        <b>적 성향 · ${esc(intelBadge)}</b>
        <span class="muted">${latest ? `${time(latest.tick)} · ${esc(latest.text)}` : '전장 위 부대를 클릭하거나 위 탭에서 대상을 골라 카드를 쓰세요. (스페이스: 일시정지)'}</span>
      </div>
      <div class="mind-counts">
        <span class="seal-pill">내 패 <b>${t.playerPlaysLeft}/${MAX_CARD_PLAYS}</b></span>
        <span class="seal-pill enemy">적 패 <b>${t.enemyPlaysLeft}/${MAX_CARD_PLAYS}</b></span>
      </div>
    </div>`;
  }

  const cards = ALL_CARD_IDS.map(id => {
    const def = TACTIC_CARDS[id];
    const meta = CARD_ICONS[id];
    const used = t.playerUsed.includes(id);
    const disabled = used || t.playerPlaysLeft <= 0 || Boolean(b.crisis) || Boolean(b.result);
    const selected = arena.selectedCard === id;
    return `<button class="sts-card axis-${def.axis} ${selected ? 'selected' : ''} ${used ? 'used' : ''}" data-press="arena-card-select" data-id="${id}" ${disabled ? 'disabled' : ''}>
      <span class="sts-head">
        <span class="sts-type">${def.badge}</span>
        <span class="sts-beats">${meta.beats}</span>
      </span>
      <span class="sts-art">${meta.glyph}</span>
      <strong class="sts-name">${esc(def.name)}</strong>
      <small class="sts-short">${used ? '사용 완료' : meta.short}</small>
    </button>`;
  }).join('');

  return `<div class="sts-deck">
    ${horizontalArmyStrip(arena)}
    ${mindStrip}
    <div class="sts-hand">${cards}</div>
  </div>`;
};

const battleFrame = (arena: Arena): Frame => {
  const b = arena.battle!;
  const crisis = b.crisis;

  const speedBar = `<div class="top-speed">${SPEEDS.map(s => `<button class="tiny ${arena.speed === s ? 'selected' : ''}" data-press="arena-speed" data-id="${s}">${s === 0 ? '❚❚' : `${s}×`}</button>`).join('')}</div>`;
  const allyHealth = Math.max(0, Math.round((1 - brokenShare(b, 'player') / 0.6) * 100));
  const enemyHealth = Math.max(0, Math.round((1 - brokenShare(b, 'enemy') / 0.6) * 100));

  const top = `<div class="top-faction"><b>${title(arena)}</b> <small class="muted">· ${esc(b.terrain.name)}</small></div>
    <div class="clash-meter" title="전선 유지력 (0%가 되면 패배)">
      <span class="cm-side ally">아군 ${allyHealth}%</span>
      <span class="cm-bar"><i class="cm-ally" style="width:${allyHealth}%"></i></span>
      <b class="cm-vs">${time(b.tick)}</b>
      <span class="cm-bar"><i class="cm-enemy" style="width:${enemyHealth}%"></i></span>
      <span class="cm-side enemy">${esc(b.enemyName)} ${enemyHealth}%</span>
    </div>
    ${crisis ? '' : speedBar}
    <div class="top-stat"><small>전령</small><b>${diamonds(b.envoys)}</b></div>
    <div class="top-spacer"></div>
    ${arena.campaign || crisis ? '' : '<button class="ghost tiny" data-press="arena-plan">작전 다시 짜기</button>'}
    ${closeButton(arena)}`;

  const stage = arenaStage(
    () => drawArenaStage(arena),
    (fx, fy) => arena.pickArmyAt(fx, fy),
  );

  if (crisis) {
    return {
      screen: 'arena-crisis',
      top,
      stage,
      panel: {
        center: `<h2 class="crisis-title">${esc(crisis.title)}</h2><p>${esc(crisis.text)}</p><p class="muted">전투가 멈췄습니다. 오른쪽에서 대응을 고르세요.</p>`,
        right: `<div class="orders">${crisisOptions(b).map(o => `<button class="choice ${o.commanderId ? 'by-commander' : ''}" data-act="arena-choose" data-id="${o.id}" ${o.envoys > b.envoys ? 'disabled' : ''}>
          <b>${esc(o.label)} ${o.envoys ? `<span class="cost">${'◆'.repeat(o.envoys)}</span>` : ''}</b><small>${esc(o.detail)}</small></button>`).join('')}</div>`,
      },
    };
  }

  // Full-width zero-sidebar deck!
  return {
    screen: 'arena-battle',
    top,
    stage,
    panel: { center: cardDeckArea(arena) },
  };
};

// ---- 3. Result ----

const resultFrame = (arena: Arena): Frame => {
  const b = arena.battle!;
  const r = b.result!;
  const verdict = r.winner === 'player' ? '승리' : r.winner === 'enemy' ? '패배' : '무승부';
  const lossRows = (side: 'player' | 'enemy') => b.armies.filter(a => a.side === side).map(a =>
    `<tr><td>${esc(side === 'player' ? armyName(a) : `적 ${SLOT_NAME[a.slot]} (${KIND_NAME[a.kind]})`)}</td><td class="num">${num(a.maxMen)} → ${num(Math.round(a.men))}</td><td>${a.status === 'ready' ? '건재' : a.status === 'routing' ? '패주' : '이탈'}</td></tr>`).join('');
  const decisions = b.log.filter(l => !l.text.startsWith('중앙군 조합') && (l.tone === 'warn' || /「|출동|보냈다|맡겼다|허가|제자리|방향 전환|후퇴해|부상|이어받|상성 역전|역카운터/.test(l.text)));
  const merit = Object.entries(b.merit).sort((p, q) => q[1] - p[1]).map(([id, pts]) => `${esc(b.roster[id]?.name ?? id)} +${pts}`).join(' · ');
  const wounded = b.wounded.map(id => esc(b.roster[id]?.name ?? id)).join(', ');
  const right = arena.campaign
    ? `<div class="orders"><button class="primary big" data-act="arena-report">${esc(arena.campaign.doneLabel)}</button></div>
       <p class="muted">${arena.campaign.setup.role === 'defender'
         ? (r.winner === 'enemy' ? '방어선이 뚫려 적이 한 걸음 나아갑니다.' : '땅을 지켰습니다.')
         : (r.winner === 'player' ? '이겼으므로 영지 공략이 한 걸음 나아갑니다.' : '이기지 못했으므로 적이 땅을 지킵니다.')} 병력 손실은 이 전투 그대로 반영됩니다.</p>`
    : `<div class="orders">
          <button class="primary big" data-act="arena-rematch" data-id="same">같은 조건으로 다시</button>
          <button data-act="arena-rematch" data-id="next">다른 시드로 다시</button>
          <button data-act="arena-plan">작전 바꾸기</button>
        </div>`;
  return {
    screen: 'arena-result',
    top: `<div class="top-faction"><b>${title(arena)}</b></div><div class="top-stat"><small>결과</small><b>${verdict}</b></div><div class="top-stat"><small>시간</small><b>${time(r.tick)}</b></div><div class="top-spacer"></div>${closeButton(arena)}`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: {
      left: `<h3 class="slot-title">나의 판단</h3><ol class="battle-log">${decisions.map(l => `<li class="${l.tone ?? ''}"><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('') || '<li class="muted">개입하지 않았습니다.</li>'}</ol>`,
      center: `<h2 class="verdict-line ${r.winner === 'player' ? 'good' : 'bad'}">${verdict}</h2><p class="muted">${esc(r.reason)}</p>
        ${merit ? `<p>공적: ${merit}</p>` : ''}${wounded ? `<p class="bad-text">부상: ${wounded}</p>` : ''}
        <table class="loss-table"><tbody>${lossRows('player')}</tbody></table>
        <h3 class="slot-title">적의 움직임 (전투 후 공개)</h3>
        <ol class="battle-log">${b.enemyLog.map(l => `<li><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('') || '<li class="muted">예비대를 움직이지 않았다.</li>'}</ol>
        <table class="loss-table"><tbody>${lossRows('enemy')}</tbody></table>`,
      right,
    },
  };
};

export const arenaFrame = (arena: Arena): Frame =>
  arena.phase === 'setup' || !arena.battle ? planFrame(arena)
    : arena.phase === 'result' ? resultFrame(arena)
      : battleFrame(arena);
