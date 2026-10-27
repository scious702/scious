// Battle screens: plan (pre-battle build), battle (watch and step in at
// crises), result. The field is on the stage; choices are in the panel. The
// same screens serve the free-standing battle arena and campaign field battles.
import {
  ABILITIES,
  COMBOS,
  ENEMY_PRESETS,
  KIND_NAME,
  SLOT_NAME,
  STANCE_NAME,
  TAG_NAME,
  UNIT_KINDS,
  centerCombos,
  type Commander,
  type Slot,
} from '../../arena/roster.ts';
import {
  COMRADE_BOND, LANE_NAME, START_ENVOYS, TERRAINS, bondKey, armyName, brokenShare, centerTeam, crisisOptions, freeOrderCost, planBehaviour, playerArmies, terrainById, time, type Lane,
} from '../../arena/sim.ts';
import { SLOT_SEATS, SPEEDS, type Arena } from '../arena.ts';
import { arenaStage, drawArena, drawPlan } from '../arena-stage.ts';
import type { Frame } from '../layout.ts';
import { esc, num } from '../text.ts';

const SEAT_NAMES: Record<Slot, string[]> = { center: ['주장', '부장', '참모'], left: ['지휘관'], right: ['지휘관'], free1: [], free2: [] };
const ROLE_NOTE = ['군대의 행동 성향 (전진·추격·버티기)', '고유 능력으로 위기에 대응', '시야와 위험 경고 (통찰·신중이면 넓어짐)'];

const tagText = (c: Commander | undefined): string => (c?.tags ?? []).map(t => TAG_NAME[t]).join('·');
const diamonds = (n: number, max = START_ENVOYS): string => `<span class="envoys" aria-label="전령 ${n}/${max}">${'◆'.repeat(n)}<i>${'◇'.repeat(Math.max(0, max - n))}</i></span>`;
const rosterMap = (arena: Arena): Record<string, Commander> => Object.fromEntries(arena.roster.map(c => [c.id, c]));

export const drawArenaStage = (arena: Arena): void => {
  if (arena.battle) drawArena(arena.battle);
  else drawPlan(arena.plan, terrainById(arena.terrainId), rosterMap(arena));
};

const title = (arena: Arena): string => !arena.campaign ? '전투 시험장' : arena.campaign.setup.role === 'defender' ? '방어전' : '야전';
const closeButton = (arena: Arena): string => arena.campaign ? '' : '<button class="ghost" data-act="arena-close">캠페인 화면으로</button>';

// ---- plan ----

const scoutReport = (arena: Arena): string => {
  const setup = arena.campaign?.setup;
  const enemy = arena.enemy;
  if (setup && !setup.scouted) {
    return `<p class="scout-report"><b>정찰 보고</b> 병력 약 ${num(setup.enemyEstimate)}<br><small>최근 정찰하지 않아 병종 구성은 모릅니다. 배치는 전투가 시작되어야 보입니다.</small></p>`;
  }
  const mix = UNIT_KINDS.map(k => {
    const men = enemy.armies.filter(a => a.kind === k).reduce((sum, a) => sum + a.men, 0);
    return men ? `${KIND_NAME[k]} 약 ${num(Math.round(men / 100) * 100)}` : '';
  }).filter(Boolean).join(' · ');
  return `<p class="scout-report"><b>정찰 보고</b> ${mix}<br><small>배치는 전투가 시작되어야 보입니다.</small></p>`;
};

const planFrame = (arena: Arena): Frame => {
  const roster = arena.roster;
  const seated = new Map<string, string>();
  for (const p of arena.plan) p.commanders.forEach((id, i) => { if (id) seated.set(id, `${SLOT_NAME[p.slot]} ${SEAT_NAMES[p.slot][i]}`); });
  const pool = roster.map(c => `<li class="${seated.has(c.id) ? 'seated' : ''} ${arena.isUnavailable(c.id) ? 'wounded' : ''}">
      <b>${esc(c.name)}</b> <small>${tagText(c)}</small>
      <span>「${esc(ABILITIES[c.ability].name)}」 ${esc(ABILITIES[c.ability].summary)}</span>
      <em>${arena.isUnavailable(c.id) ? '부상 중' : seated.get(c.id) ?? '대기'}</em></li>`).join('');

  const forceId = arena.campaign?.setup.forceCommanderId;
  const rows = arena.plan.map(p => {
    const seats = Array.from({ length: SLOT_SEATS[p.slot] }, (_, i) => {
      const fixed = Boolean(forceId) && p.slot === 'center' && i === 0;
      return `
      <label class="seat">${SEAT_NAMES[p.slot][i]}
        <select data-change="arena-seat" data-slot="${p.slot}" data-seat="${i}" ${fixed ? 'disabled' : ''}>
          <option value="">— 비움 —</option>
          ${roster.filter(c => fixed || c.id !== forceId).map(c => `<option value="${c.id}" ${p.commanders[i] === c.id ? 'selected' : ''} ${arena.isUnavailable(c.id) ? 'disabled' : ''}>${esc(c.name)} (${tagText(c)})${arena.isUnavailable(c.id) ? ' · 부상' : ''}</option>`).join('')}
        </select></label>`;
    }).join('');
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
      <small class="plan-behaviour">→ ${esc(planBehaviour(p, rosterMap(arena)))}</small>
    </div>`;
  }).join('');

  const combos = centerCombos(centerTeam(arena.plan, rosterMap(arena)));
  const center = arena.plan.find(p => p.slot === 'center')!;
  // Commanders who have fought together in the center before.
  const bonds = arena.campaign?.setup.bonds ?? {};
  const centerIds = center.commanders.filter(Boolean);
  const pairs = centerIds.flatMap((x, i) => centerIds.slice(i + 1).map(y => ({ x, y, n: bonds[bondKey(x, y)] ?? 0 }))).filter(p => p.n > 0);
  if (pairs.some(p => p.n >= COMRADE_BOND)) combos.push('comrades');
  const bondLine = pairs.length
    ? `<p class="muted">함께 싸운 횟수: ${pairs.map(p => `${esc(arena.commander(p.x)?.name ?? '')}·${esc(arena.commander(p.y)?.name ?? '')} ${p.n}회`).join(' · ')} (${COMRADE_BOND}회부터 「전우의 호흡」)</p>`
    : '';
  const terrain = terrainById(arena.terrainId);
  const setup = arena.campaign?.setup;
  const right = setup
    ? `<p><b>전장</b> ${esc(terrain.name)}${setup.enemyBonus ? ` · 적이 땅을 지킴 (사기 +${Math.round(setup.enemyBonus * 40)})` : ''}${setup.playerBonus ? ` · 아군 땅 (사기 +${Math.round(setup.playerBonus * 40)})` : ''}</p>
       ${scoutReport(arena)}
       <p class="muted">${setup.role === 'defender' ? '적이 공격해 옵니다. 지키는' : '공격하는'} 부대 병력 ${num(Object.values(setup.men).reduce((a, b) => a + b, 0))}을(를) 다섯 군대로 나눴습니다. 전령 ${START_ENVOYS}개로 시작합니다.</p>
       <div class="orders"><button class="primary big" data-act="arena-start">직접 지휘 · 전투 개시</button></div>
       ${arena.campaign?.delegate ? `<h3 class="slot-title">${esc(arena.roster.find(c => c.id === setup.forceCommanderId)?.name ?? '')}에게 맡기기</h3>
       <p class="muted">위 편성 그대로 맡깁니다. 싸움은 장군의 판단대로 흘러가고, 결과는 장군의 보고로 받습니다.</p>
       <div class="orders">
         <button data-act="arena-handover" data-id="strict"><b>명령 엄수</b><small>계획대로만. 위기에 대응하지 않는다</small></button>
         <button data-act="arena-handover" data-id="limited"><b>제한적 재량</b><small>장군이 자기 성향대로 판단한다</small></button>
         <button data-act="arena-handover" data-id="full"><b>전권 위임</b><small>예비대까지 맡긴다</small></button>
       </div>` : ''}`
    : `<label>상대
          <select data-change="arena-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === arena.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <p class="muted">${esc(arena.enemy.summary)}</p>
        ${scoutReport(arena)}
        <label>전장
          <select data-change="arena-terrain">${TERRAINS.map(t => `<option value="${t.id}" ${t.id === arena.terrainId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
        <label>전투 시드 <input data-change="arena-seed" type="number" step="1" value="${arena.seed}"></label>
        <p class="muted">전령 ${START_ENVOYS}개로 시작합니다. 빈 군대 투입·방향 전환에 1개, 중앙 후퇴에 2개. 지휘관 능력은 전령 없이 한 번씩.</p>
        <div class="orders"><button class="primary big" data-act="arena-start">전투 개시</button></div>`;
  return {
    screen: 'arena-plan',
    top: `<div class="top-faction"><b>${title(arena)}</b></div><div class="top-stat"><small>단계</small><b>편성</b></div>${setup ? `<div class="top-stat"><small>상대</small><b>${esc(arena.enemy.name)}</b></div>` : ''}<div class="top-spacer"></div>${closeButton(arena)}`,
    stage: arenaStage(() => drawArenaStage(arena)),
    panel: {
      left: `<h3 class="slot-title">지휘관 <small>${roster.length}명</small></h3><ul class="pool">${pool}</ul>`,
      center: `<h3 class="slot-title">편성 <button class="ghost tiny" data-act="arena-reset">기본 편성으로</button></h3>
        <div class="plan">${rows}</div>
        <div class="combos">
          <h3 class="slot-title">중앙군 조합</h3>
          ${combos.length ? combos.map(id => `<p><b>「${esc(COMBOS[id].name)}」</b> ${esc(COMBOS[id].effect)}</p>`).join('') : '<p class="muted">눈에 띄는 조합 효과 없음.</p>'}
          <p class="muted">${center.commanders.map((id, i) => {
            const c = arena.commander(id);
            return c ? `${SEAT_NAMES.center[i]} ${esc(c.name)}(${tagText(c)}): ${ROLE_NOTE[i]}` : '';
          }).filter(Boolean).join(' · ')}</p>
          ${bondLine}
          ${arena.warnings.map(w => `<p class="message warn">${esc(w)}</p>`).join('')}
        </div>`,
      right,
    },
  };
};

// ---- battle ----

const armyRows = (arena: Arena): string => {
  const b = arena.battle!;
  const canOrder = !b.crisis && !b.result && b.envoys >= freeOrderCost;
  return playerArmies(b).map(a => {
    const cmds = a.commanders.filter(Boolean).map(id => {
      const c = b.roster[id];
      if (!c) return '';
      const used = b.usedAbilities.includes(id);
      const hurt = b.wounded.includes(id);
      return `<span class="cmd ${used ? 'used' : ''} ${hurt ? 'hurt' : ''}" title="「${esc(ABILITIES[c.ability].name)}」${used ? ' 사용함' : ''}${hurt ? ' · 부상' : ''}">${esc(c.name)}${hurt ? '✚' : ''}</span>`;
    }).join('');
    const free = a.slot.startsWith('free');
    const busy = Boolean(a.order);
    const sendButtons = free && a.status === 'ready' && !busy
      ? `<div class="send">${(['left', 'center', 'right'] as Lane[]).map(l => `<button class="tiny" data-press="arena-send" data-id="${a.id}" data-lane="${l}" ${canOrder ? '' : 'disabled'}>${LANE_NAME[l]}</button>`).join('')}</div>`
      : free && busy && a.status === 'ready' ? '<small class="muted">출동 중</small>' : '';
    return `<div class="army-row ${a.status}">
      <div class="army-head"><b>${SLOT_NAME[a.slot]}</b><small>${KIND_NAME[a.kind]}${a.status === 'routing' ? ' · 패주' : a.status === 'gone' ? ' · 이탈' : ''}</small>${cmds}</div>
      <div class="bars">
        <span class="bar men" title="병력"><i style="width:${Math.round(a.men / a.maxMen * 100)}%"></i></span><small>${num(Math.round(a.men))}</small>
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
  const center = crisis
    ? `<h2 class="crisis-title">${esc(crisis.title)}</h2><p>${esc(crisis.text)}</p><p class="muted">전투가 멈췄습니다. 오른쪽에서 대응을 고르세요.</p>`
    : `<ol class="battle-log">${recent.map(l => `<li class="${l.tone ?? ''}"><small>${time(l.tick)}</small>${esc(l.text)}</li>`).join('')}</ol>`;
  const right = crisis
    ? `<div class="orders">${crisisOptions(b).map(o => `<button class="choice ${o.commanderId ? 'by-commander' : ''}" data-act="arena-choose" data-id="${o.id}" ${o.envoys > b.envoys ? 'disabled' : ''}>
          <b>${esc(o.label)} ${o.envoys ? `<span class="cost">${'◆'.repeat(o.envoys)}</span>` : ''}</b><small>${esc(o.detail)}</small></button>`).join('')}</div>`
    : `<div class="clock"><b>${time(b.tick)}</b>${diamonds(b.envoys)}</div>
       <div class="speed">${SPEEDS.map(s => `<button class="${arena.speed === s ? 'selected' : ''}" data-press="arena-speed" data-id="${s}">${s === 0 ? '❚❚' : `${s}×`}</button>`).join('')}</div>
       <p class="muted">빈 군대(제4·5군)는 왼쪽에서 전령 1개로 언제든 보낼 수 있습니다. 스페이스로 일시정지.</p>
       ${arena.campaign ? '' : '<button class="ghost" data-press="arena-plan">편성으로 돌아가기</button>'}`;
  return {
    screen: crisis ? 'arena-crisis' : 'arena-battle',
    top: `<div class="top-faction"><b>${title(arena)}</b></div>
      <div class="top-stat"><small>상대</small><b>${esc(b.enemyName)}</b></div>
      <div class="top-stat"><small>전장</small><b>${esc(b.terrain.name)}</b></div>
      <div class="top-stat"><small>시간</small><b>${time(b.tick)}</b></div>
      <div class="top-stat"><small>전령</small><b>${diamonds(b.envoys)}</b></div>
      <div class="top-stat"><small>아군 붕괴</small><b>${Math.round(brokenShare(b, 'player') * 100)}% / 60%</b></div>
      <div class="top-spacer"></div>${closeButton(arena)}`,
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
  const decisions = b.log.filter(l => !l.text.startsWith('중앙군 조합') && (l.tone === 'warn' || /「|출동|보냈다|맡겼다|허가|제자리|방향 전환|후퇴해|부상|이어받/.test(l.text)));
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
          <button data-act="arena-plan">편성 바꾸기</button>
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
