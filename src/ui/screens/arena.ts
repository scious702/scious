// Battle arena screens: plan (pre-battle build), battle (watch and step in at
// crises), result. The field is on the stage; choices are in the panel.
import {
  ABILITIES,
  COMBOS,
  COMMANDERS,
  ENEMY_PRESETS,
  KIND_NAME,
  SLOT_NAME,
  STANCE_NAME,
  TAG_NAME,
  UNIT_KINDS,
  centerCombos,
  commanderById,
  type Slot,
} from '../../arena/roster.ts';
import { LANE_NAME, START_ENVOYS, armyName, planBehaviour, brokenShare, centerTeam, crisisOptions, freeOrderCost, playerArmies, time, type Lane } from '../../arena/sim.ts';
import { SLOT_SEATS, SPEEDS, type Arena } from '../arena.ts';
import { arenaStage, drawArena, drawPlan } from '../arena-stage.ts';
import type { Frame } from '../layout.ts';
import { esc, num } from '../text.ts';

const SEAT_NAMES: Record<Slot, string[]> = { center: ['주장', '부장', '참모'], left: ['지휘관'], right: ['지휘관'], free1: [], free2: [] };
const ROLE_NOTE = ['군대의 행동 성향 (전진·추격·버티기)', '고유 능력으로 위기에 대응', '시야와 위험 경고 (통찰·신중이면 넓어짐)'];

const tags = (id: string): string => (commanderById(id)?.tags ?? []).map(t => TAG_NAME[t]).join('·');
const diamonds = (n: number, max = START_ENVOYS): string => `<span class="envoys" aria-label="전령 ${n}/${max}">${'◆'.repeat(n)}<i>${'◇'.repeat(Math.max(0, max - n))}</i></span>`;

export const drawArenaStage = (arena: Arena): void => {
  if (arena.battle) drawArena(arena.battle);
  else drawPlan(arena.plan);
};

// ---- plan ----

const planFrame = (arena: Arena): Frame => {
  const seated = new Map<string, string>();
  for (const p of arena.plan) p.commanders.forEach((id, i) => { if (id) seated.set(id, `${SLOT_NAME[p.slot]} ${SEAT_NAMES[p.slot][i]}`); });
  const pool = COMMANDERS.map(c => `<li class="${seated.has(c.id) ? 'seated' : ''}">
      <b>${esc(c.name)}</b> <small>${c.tags.map(t => TAG_NAME[t]).join('·')}</small>
      <span>「${esc(ABILITIES[c.ability].name)}」 ${esc(ABILITIES[c.ability].summary)}</span>
      <em>${seated.get(c.id) ?? '대기'}</em></li>`).join('');

  const rows = arena.plan.map(p => {
    const seats = Array.from({ length: SLOT_SEATS[p.slot] }, (_, i) => `
      <label class="seat">${SEAT_NAMES[p.slot][i]}
        <select data-change="arena-seat" data-slot="${p.slot}" data-seat="${i}">
          <option value="">— 비움 —</option>
          ${COMMANDERS.map(c => `<option value="${c.id}" ${p.commanders[i] === c.id ? 'selected' : ''}>${esc(c.name)} (${c.tags.map(t => TAG_NAME[t]).join('·')})</option>`).join('')}
        </select></label>`).join('');
    const commanded = SLOT_SEATS[p.slot] > 0;
    return `<div class="plan-row">
      <b class="plan-slot">${SLOT_NAME[p.slot]}</b>
      <label class="seat">병종
        <select data-change="arena-kind" data-slot="${p.slot}">
          ${UNIT_KINDS.map(k => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${KIND_NAME[k]} ${num(p.men)}${p.veteran ? ' (베테랑)' : ''}</option>`).join('')}
        </select></label>
      ${commanded ? `<label class="seat">방침
        <select data-change="arena-stance" data-slot="${p.slot}">
          ${(['attack', 'hold'] as const).map(st => `<option value="${st}" ${p.stance === st ? 'selected' : ''}>${STANCE_NAME[st]}</option>`).join('')}
        </select></label>` : '<span class="seat muted">지휘관 없음 · 내 명령으로만 움직임</span>'}
      ${seats}
      <small class="plan-behaviour">→ ${esc(planBehaviour(p))}</small>
    </div>`;
  }).join('');

  const combos = centerCombos(centerTeam(arena.plan));
  const center = arena.plan.find(p => p.slot === 'center')!;
  const preset = ENEMY_PRESETS.find(p => p.id === arena.presetId)!;
  return {
    screen: 'arena-plan',
    top: `<div class="top-faction"><b>전투 시험장</b></div><div class="top-stat"><small>단계</small><b>편성</b></div><div class="top-spacer"></div><button class="ghost" data-act="arena-close">캠페인 화면으로</button>`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: {
      left: `<h3 class="slot-title">지휘관 <small>${COMMANDERS.length}명</small></h3><ul class="pool">${pool}</ul>`,
      center: `<h3 class="slot-title">편성 <button class="ghost tiny" data-act="arena-reset">기본 편성으로</button></h3>
        <div class="plan">${rows}</div>
        <div class="combos">
          <h3 class="slot-title">중앙군 조합</h3>
          ${combos.length ? combos.map(id => `<p><b>「${esc(COMBOS[id].name)}」</b> ${esc(COMBOS[id].effect)}</p>`).join('') : '<p class="muted">눈에 띄는 조합 효과 없음.</p>'}
          <p class="muted">${center.commanders.map((id, i) => id ? `${SEAT_NAMES.center[i]} ${esc(commanderById(id)!.name)}(${tags(id)}): ${ROLE_NOTE[i]}` : '').filter(Boolean).join(' · ')}</p>
          ${arena.warnings.map(w => `<p class="message warn">${esc(w)}</p>`).join('')}
        </div>`,
      right: `<label>상대
          <select data-change="arena-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === arena.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <p class="muted">${esc(preset.summary)}</p>
        <p class="scout-report"><b>정찰 보고</b> ${UNIT_KINDS.map(k => {
          const men = preset.armies.filter(a => a.kind === k).reduce((sum, a) => sum + a.men, 0);
          return men ? `${KIND_NAME[k]} 약 ${num(Math.round(men / 100) * 100)}` : '';
        }).filter(Boolean).join(' · ')}<br><small>배치는 전투가 시작되어야 보입니다.</small></p>
        <label>전투 시드 <input data-change="arena-seed" type="number" step="1" value="${arena.seed}"></label>
        <p class="muted">전령 ${START_ENVOYS}개로 시작합니다. 빈 군대 투입·방향 전환에 1개, 중앙 후퇴에 2개. 지휘관 능력은 전령 없이 한 번씩.</p>
        <div class="orders"><button class="primary big" data-act="arena-start">전투 개시</button></div>`,
    },
  };
};

// ---- battle ----

const armyRows = (arena: Arena): string => {
  const b = arena.battle!;
  const canOrder = !b.crisis && !b.result && b.envoys >= freeOrderCost;
  return playerArmies(b).map(a => {
    const cmds = a.commanders.filter(Boolean).map(id => {
      const c = commanderById(id)!;
      const used = b.usedAbilities.includes(id);
      return `<span class="cmd ${used ? 'used' : ''}" title="「${esc(ABILITIES[c.ability].name)}」${used ? ' 사용함' : ''}">${esc(c.name)}</span>`;
    }).join('');
    const free = a.slot.startsWith('free');
    const busy = Boolean(a.order);
    const sendButtons = free && a.status === 'ready' && !busy
      ? `<div class="send">${(['left', 'center', 'right'] as Lane[]).map(l => `<button class="tiny" data-press="arena-send" data-id="${a.id}" data-lane="${l}" ${canOrder ? '' : 'disabled'}>${LANE_NAME[l]}</button>`).join('')}</div>`
      : free && busy && a.status === 'ready' ? '<small class="muted">출동 중</small>' : '';
    return `<div class="army-row ${a.status}">
      <div class="army-head"><b>${SLOT_NAME[a.slot]}</b><small>${KIND_NAME[a.kind]}${a.status === 'routing' ? ' · 패주' : a.status === 'gone' ? ' · 이탈' : ''}</small>${cmds}</div>
      <div class="bars">
        <span class="bar men" title="병력"><i style="width:${Math.round(a.men / a.maxMen * 100)}%"></i></span><small>${Math.round(a.men)}</small>
        <span class="bar morale" title="사기"><i style="width:${Math.round(a.morale)}%"></i></span><small>사기 ${Math.round(a.morale)}</small>
        ${a.kind === 'archer' ? `<span class="bar arrows" title="화살"><i style="width:${Math.round(a.arrows / 9)}%"></i></span><small>화살 ${Math.round(a.arrows / 9)}%</small>` : ''}
      </div>
      ${sendButtons}
    </div>`;
  }).join('');
};

const battleFrame = (arena: Arena): Frame => {
  const b = arena.battle!;
  const crisis = b.crisis;
  const recent = [...b.log].reverse().slice(0, 8);
  const preset = ENEMY_PRESETS.find(p => p.id === b.presetId)!;
  const center = crisis
    ? `<h2 class="crisis-title">${esc(crisis.title)}</h2><p>${esc(crisis.text)}</p><p class="muted">전투가 멈췄습니다. 오른쪽에서 대응을 고르세요.</p>`
    : `<ol class="battle-log">${recent.map(l => `<li class="${l.tone ?? ''}"><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('')}</ol>`;
  const right = crisis
    ? `<div class="orders">${crisisOptions(b).map(o => `<button class="choice ${o.commanderId ? 'by-commander' : ''}" data-act="arena-choose" data-id="${o.id}" ${o.envoys > b.envoys ? 'disabled' : ''}>
          <b>${esc(o.label)} ${o.envoys ? `<span class="cost">${'◆'.repeat(o.envoys)}</span>` : ''}</b><small>${esc(o.detail)}</small></button>`).join('')}</div>`
    : `<div class="clock"><b>${time(b.tick)}</b>${diamonds(b.envoys)}</div>
       <div class="speed">${SPEEDS.map(s => `<button class="${arena.speed === s ? 'selected' : ''}" data-press="arena-speed" data-id="${s}">${s === 0 ? '❚❚' : `${s}×`}</button>`).join('')}</div>
       <p class="muted">빈 군대(제4·5군)는 왼쪽에서 전령 1개로 언제든 보낼 수 있습니다.</p>
       <button class="ghost" data-press="arena-plan">편성으로 돌아가기</button>`;
  return {
    screen: crisis ? 'arena-crisis' : 'arena-battle',
    top: `<div class="top-faction"><b>전투 시험장</b></div>
      <div class="top-stat"><small>상대</small><b>${esc(preset.name)}</b></div>
      <div class="top-stat"><small>시간</small><b>${time(b.tick)}</b></div>
      <div class="top-stat"><small>전령</small><b>${diamonds(b.envoys)}</b></div>
      <div class="top-stat"><small>아군 붕괴</small><b>${Math.round(brokenShare(b, 'player') * 100)}% / 60%</b></div>
      <div class="top-spacer"></div><button class="ghost" data-act="arena-close">캠페인 화면으로</button>`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: { left: armyRows(arena), center, right },
  };
};

// ---- result ----

const resultFrame = (arena: Arena): Frame => {
  const b = arena.battle!;
  const r = b.result!;
  const verdict = r.winner === 'player' ? '승리' : r.winner === 'enemy' ? '패배' : '무승부';
  const lossRows = (side: 'player' | 'enemy') => b.armies.filter(a => a.side === side).map(a =>
    `<tr><td>${esc(side === 'player' ? armyName(a) : `적 ${SLOT_NAME[a.slot]} (${KIND_NAME[a.kind]})`)}</td><td class="num">${num(a.maxMen)} → ${num(Math.round(a.men))}</td><td>${a.status === 'ready' ? '건재' : a.status === 'routing' ? '패주' : '이탈'}</td></tr>`).join('');
  const decisions = b.log.filter(l => !l.text.startsWith('중앙군 조합') && (l.tone === 'warn' || /「|출동|보냈다|맡겼다|허가|제자리|방향 전환|후퇴해/.test(l.text)));
  return {
    screen: 'arena-result',
    top: `<div class="top-faction"><b>전투 시험장</b></div><div class="top-stat"><small>결과</small><b>${verdict}</b></div><div class="top-stat"><small>시간</small><b>${time(r.tick)}</b></div><div class="top-spacer"></div><button class="ghost" data-act="arena-close">캠페인 화면으로</button>`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: {
      left: `<h3 class="slot-title">나의 판단</h3><ol class="battle-log">${decisions.map(l => `<li class="${l.tone ?? ''}"><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('') || '<li class="muted">개입하지 않았습니다.</li>'}</ol>`,
      center: `<h2 class="verdict-line ${r.winner === 'player' ? 'good' : 'bad'}">${verdict}</h2><p class="muted">${esc(r.reason)}</p>
        <table class="loss-table"><tbody>${lossRows('player')}</tbody></table>
        <h3 class="slot-title">적의 움직임 (전투 후 공개)</h3>
        <ol class="battle-log">${b.enemyLog.map(l => `<li><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('') || '<li class="muted">예비대를 움직이지 않았다.</li>'}</ol>
        <table class="loss-table"><tbody>${lossRows('enemy')}</tbody></table>`,
      right: `<div class="orders">
          <button class="primary big" data-act="arena-rematch" data-id="same">같은 조건으로 다시</button>
          <button data-act="arena-rematch" data-id="next">다른 시드로 다시</button>
          <button data-act="arena-plan">편성 바꾸기</button>
        </div>`,
    },
  };
};

export const arenaFrame = (arena: Arena): Frame =>
  arena.phase === 'setup' || !arena.battle ? planFrame(arena)
    : arena.phase === 'result' ? resultFrame(arena)
      : battleFrame(arena);
