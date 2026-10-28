// Strategy screen: map on the stage; the panel holds the roster (left), what is
// selected (center) and the orders for it (right).
import { HUMAN_SCENARIOS, officerDossier, mercenaries, reinforcement, buildWesternRecruitmentView, listWesternRecruitmentCandidates } from '../../regional/index.ts';
import type { HumanLegalCommand, HumanPlayView, TerritoryId } from '../../regional/index.ts';
import { emblem, pips, portrait } from '../art.ts';
import type { Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { STANCE_COLOR, STANCE_NAME, mapStage, stancesOf, type Stance } from '../map.ts';
import {
  commandCost,
  commandName,
  commanderName,
  commanderOf,
  esc,
  factionName,
  factionOfForce,
  factionSubtitle,
  forceRole,
  freshnessName,
  josa,
  knownTerritories,
  num,
  territoryContent,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

/** Where a force stands and what threatens it, in a few words. */
const forceSituation = (view: HumanPlayView, force: HumanPlayView['ownForces'][number], stances: Record<string, Stance>): { text: string; cls: string } => {
  const here = view.territories.find(t => t.id === force.territoryId);
  if (!here) return { text: '', cls: '' };
  if (here.activeFront && here.activeFront.attackerFactionId !== view.playerFactionId) {
    return { text: `${factionName(here.activeFront.attackerFactionId)}의 공격을 받는 중`, cls: 'danger' };
  }
  if (here.activeFront && here.activeFront.attackerFactionId === view.playerFactionId) {
    return { text: `${factionName(here.ownerFactionId)} 땅을 공략 중 ${here.activeFront.depth}/${here.activeFront.totalControlPoints}`, cls: 'attack' };
  }
  const enemyNext = here.adjacentTerritoryIds.map(id => view.territories.find(t => t.id === id)).find(t => t && stances[t.ownerFactionId] === 'war');
  if (enemyNext) return { text: `${factionName(enemyNext.ownerFactionId)}과(와) 맞닿음`, cls: 'warn' };
  return { text: '후방', cls: 'calm' };
};

const roster = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], stances: Record<string, Stance>): string => {
  const items = view.ownForces.map(force => {
    const name = commanderName(view.playerFactionId, force.commanderId);
    const ready = legal.some(c => c.forceId === force.id);
    const state = force.status === 'routed' ? 'routed' : ready ? 'ready' : 'done';
    const pill = state === 'routed' ? '패주' : ready ? '명령 가능' : '행동 끝';
    const max = force.maxStrength ?? force.strength;
    const pct = Math.max(4, Math.min(100, Math.round((force.strength / Math.max(1, max)) * 100)));
    const where = forceSituation(view, force, stances);
    const commanderPost = game.session?.world.appointments?.[force.id];
    return `<button class="roster-item ${state} ${game.selectedForceId === force.id ? 'selected' : ''}" data-act="force" data-id="${force.id}">
      ${portrait(view.playerFactionId, force.commanderId, name, 'sm')}
      <span class="roster-copy">
        <span class="roster-name"><b>${esc(name)}</b><small class="role">${forceRole(force.id)}</small>${commanderPost ? '<small class="badge">사령관</small>' : ''}</span>
        <small class="roster-where">${esc(territoryName(view, force.territoryId).split(' · ').at(-1)!)} · <em class="${where.cls}">${esc(josa(where.text))}</em></small>
        <span class="strength-bar ${pct < 50 ? 'low' : ''}"><i style="width:${pct}%"></i></span>
      </span>
      <span class="roster-num"><b>${num(force.strength)}</b><small class="pill ${state}">${pill}</small></span>
    </button>`;
  }).join('');
  const readyCount = view.ownForces.filter(f => legal.some(c => c.forceId === f.id)).length;
  return `<h3 class="slot-title">아군 부대 <small>${view.ownForces.length} · 명령 가능 ${readyCount}</small></h3>
    <div class="roster">${items || '<p class="muted">남은 부대가 없습니다.</p>'}</div>
    ${recruitment(game, view, legal)}`;
};

/** Western campaign only: recreate a lost vanguard or guard. */
const recruitment = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  if (game.scenarioId !== 'western_campaign' || view.winnerFactionId || view.defeatReason) return '';
  const missing = (['vanguard', 'guard'] as const).filter(role => !view.ownForces.some(f => f.id === `${view.playerFactionId}_${role}`));
  if (missing.length === 0) return '';
  const candidates = legal.filter(c => c.kind === 'RECRUIT' && c.recruitmentMode === 'recreate');
  const buttons = missing.map(role => {
    const id = `${view.playerFactionId}_${role}`;
    const available = candidates.some(c => c.forceId === id);
    return `<button data-act="recruit" data-id="${id}" ${available ? '' : 'disabled'} class="${game.recruitingForceId === id ? 'selected' : ''}">${role === 'vanguard' ? '선봉군' : '수비군'} 재창설</button>`;
  }).join('');
  const hint = candidates.length > 0
    ? '역할을 고르면 오른쪽에 재창설할 영지가 나옵니다. 명령력 2.'
    : view.commandBudget < 2 ? '명령력 2가 필요합니다.' : '안전한 자기 영지가 필요합니다.';
  return `<div class="recruit-box"><h3 class="slot-title">군세 재창설</h3><div class="row">${buttons}</div><p class="muted">${hint}</p></div>`;
};

const territoryDetail = (view: HumanPlayView, territoryId: TerritoryId, stances: Record<string, Stance>): string => {
  const t = view.territories.find(x => x.id === territoryId)!;
  const content = territoryContent(territoryId);
  const reports = view.enemyReports.filter(r => r.believedTerritoryId === territoryId);
  const empty = view.emptyTerritoryObservations.find(o => o.territoryId === territoryId);
  const own = view.ownForces.filter(f => f.territoryId === territoryId);
  const depth = t.activeFront?.depth ?? 0;
  const points = t.controlPoints.map((p, i) => {
    const state = t.activeFront ? (i < depth ? 'breached' : i === depth ? 'next' : '') : '';
    return `<li class="${state}" title="${esc(p.name)}">${p.kind === 'castle' ? '城' : '◆'}<span>${esc(p.name)}</span></li>`;
  }).join('');
  const intel = reports.length > 0
    ? reports.map(r => {
      const owner = factionOfForce(view, r.forceId);
      return `<li>${owner ? esc(factionName(owner)) : '적'} ${forceRole(r.forceId)} 약 <b>${num(r.estimatedStrength)}</b> · ${r.believedStatus === 'routed' ? '패주' : '정상'} <small>R${r.observedAtRound} · ${freshnessName(r.freshness)}</small></li>`;
    }).join('')
    : empty
      ? `<li>적 부대 미발견 <small>R${empty.observedAtRound} · ${freshnessName(empty.freshness)}</small></li>`
      : t.ownerFactionId === view.playerFactionId ? '' : '<li class="muted">적 정보 없음 · 정찰 필요</li>';
  const defense = Math.round(t.defense * 100);
  return `
    <div class="detail-head">
      ${emblem(t.ownerFactionId)}
      <div><h2>${esc(t.name.split(' · ').at(-1)!)} <span class="stance-chip" style="--c:${STANCE_COLOR[stances[t.ownerFactionId] ?? 'neutral']}">${STANCE_NAME[stances[t.ownerFactionId] ?? 'neutral']}</span></h2><small>${esc(factionName(t.ownerFactionId))}${knownTerritories(view).has(t.id) ? '' : ' · 시야 밖 (적 병력 모름)'}${content?.shortRole ? ` · ${esc(content.shortRole)}` : ''}</small></div>
    </div>
    <div class="facts">
      <span><small>방어</small><b>${defense > 0 ? `+${defense}%` : '보통'}</b></span>
      <span><small>점령 진행</small><b>${depth}/${t.controlPoints.length}</b></span>
      ${t.activeFront ? `<span class="warn"><small>공세</small><b>${esc(factionName(t.activeFront.attackerFactionId))}</b></span>` : ''}
      ${own.length ? `<span><small>아군 주둔</small><b>${own.map(f => esc(commanderName(view.playerFactionId, f.commanderId))).join(', ')}</b></span>` : ''}
    </div>
    <ol class="control-points">${points}</ol>
    ${intel ? `<ul class="intel">${intel}</ul>` : ''}
    ${content?.geography ? `<p class="flavor">${esc(content.geography)}</p>` : ''}`;
};

const factionBrief = (game: Game, view: HumanPlayView): string => {
  const scenario = HUMAN_SCENARIOS[game.scenarioId];
  return `
    <div class="detail-head">${emblem(view.playerFactionId)}<div><h2>${esc(factionName(view.playerFactionId))}</h2><small>${esc(factionSubtitle(view.playerFactionId))}</small></div></div>
    <p>${esc(scenario.factionBriefs[view.playerFactionId] ?? '')}</p>
    <p class="muted">부대를 고르고 지도에서 목표 영지를 누르세요.</p>`;
};

const KIND_GROUP: Record<string, { title: string; order: number }> = {
  ATTACK: { title: '공격', order: 0 },
  SCOUT: { title: '정찰', order: 1 },
  REDEPLOY: { title: '이동', order: 2 },
  WITHDRAW: { title: '이동', order: 2 },
  REST: { title: '정비', order: 3 },
  RECRUIT: { title: '정비', order: 3 },
};

const endTurnButton = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  const idle = view.ownForces.filter(f => legal.some(c => c.forceId === f.id)).length;
  const done = legal.length === 0;
  return `<button class="end-turn ${done ? 'primary' : ''}" data-act="end-turn" ${view.winnerFactionId || view.defeatReason || game.battleLocked ? 'disabled' : ''}>
      턴 종료 <small>${done ? '할 수 있는 명령을 모두 썼습니다' : `명령력 ${view.commandBudget} 남음 · 아직 움직일 부대 ${idle}`}</small></button>`;
};

const orders = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], stances: Record<string, Stance>): string => {
  const endTurn = endTurnButton(game, view, legal);
  const budget = `<span class="budget">${pips(view.commandBudget, view.maxCommandBudget)} 명령력 ${view.commandBudget}</span>`;

  if (game.recruitingForceId) {
    const options = legal.filter(c => c.kind === 'RECRUIT' && c.recruitmentMode === 'recreate' && c.forceId === game.recruitingForceId);
    return `<h3 class="slot-title">${forceRole(game.recruitingForceId)} 재창설 영지 ${budget}</h3>
      <div class="orders">${options.map(c => orderButton(game, view, legal, c, stances)).join('')}
      <button class="ghost" data-act="recruit" data-id="">취소</button></div>`;
  }

  const force = view.ownForces.find(f => f.id === game.selectedForceId);
  if (!force) {
    return `${endTurn}<h3 class="slot-title">명령 ${budget}</h3><p class="muted">왼쪽에서 부대를 고르거나 지도에서 아군 깃발(⚑)을 누르세요.</p>`;
  }
  const mine = legal.filter(c => c.forceId === force.id);
  const name = commanderName(view.playerFactionId, force.commanderId);
  const gold = game.session?.world.economy?.factions[view.playerFactionId]?.gold ?? 0;
  const offer = game.session?.world.economy ? reinforcement(game.session.world, force.id) : null;
  const merc = game.session?.world.economy ? mercenaries(game.session.world, force.id) : null;
  const upkeep = [
    offer ? `<button class="order order-rest" data-act="reinforce" data-id="${force.id}" ${gold < offer.cost ? 'disabled' : ''}><b>보충</b><span>+${num(offer.men)}명</span><small>금 ${offer.cost} · 명령력 없음</small></button>` : '',
    merc ? `<button class="order order-rest" data-act="hire" data-id="${force.id}" ${gold < merc.cost ? 'disabled' : ''}><b>용병</b><span>+${num(merc.men)}명</span><small>금 ${merc.cost} · 라운드당 1회</small></button>` : '',
  ].join('');
  if (mine.length === 0) {
    return `${endTurn}<h3 class="slot-title">${esc(name)} ${budget}</h3>
      <p class="muted">${force.status === 'routed' ? '패주 중이라 명령할 수 없습니다.' : '이번 라운드 행동을 마쳤습니다.'}</p>
      ${upkeep ? `<div class="order-group"><h4>정비</h4><div class="orders">${upkeep}</div></div>` : ''}`;
  }
  const target = game.selectedTerritoryId;
  const atTarget = target && target !== force.territoryId ? mine.filter(c => c.targetTerritoryId === target) : [];
  const head = atTarget.length > 0
    ? `<div class="order-group focus"><h4>${esc(territoryName(view, target!).split(' · ').at(-1)!)}에</h4><div class="orders">${atTarget.map(c => orderButton(game, view, legal, c, stances)).join('')}</div></div>`
    : target && target !== force.territoryId
      ? '<p class="muted small">지도에서 고른 영지로는 이 부대가 명령을 내릴 수 없습니다.</p>'
      : '';
  const groups = new Map<string, HumanLegalCommand[]>();
  for (const c of mine) {
    if (atTarget.includes(c)) continue;
    const g = KIND_GROUP[c.kind]?.title ?? '기타';
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  const ordered = [...groups].sort((a, b) => (KIND_GROUP[a[1][0].kind]?.order ?? 9) - (KIND_GROUP[b[1][0].kind]?.order ?? 9));
  const body = ordered.map(([title, list]) => `<div class="order-group"><h4>${title} <small>${list.length}</small></h4><div class="orders">${list.map(c => orderButton(game, view, legal, c, stances)).join('')}${title === '정비' ? upkeep : ''}</div></div>`).join('');
  const upkeepAlone = !groups.has('정비') && upkeep ? `<div class="order-group"><h4>정비</h4><div class="orders">${upkeep}</div></div>` : '';
  return `${endTurn}<h3 class="slot-title">${esc(name)}의 명령 ${budget}</h3>${head}${body}${upkeepAlone}`;
};

const orderButton = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], c: HumanLegalCommand, stances: Record<string, Stance>): string => {
  let extra = '';
  if (c.kind === 'RECRUIT' && game.session && game.scenarioId === 'western_campaign') {
    const candidate = listWesternRecruitmentCandidates(buildWesternRecruitmentView(game.session.world, view.playerFactionId))
      .find(x => x.forceId === c.forceId && x.targetTerritoryId === c.targetTerritoryId && x.mode === c.recruitmentMode);
    if (candidate) extra = ` · ${num(candidate.strengthBefore)} → ${num(candidate.strengthAfter)}`;
  }
  if (c.kind === 'REST') extra = ' · 병력 10% 회복';
  const t = view.territories.find(x => x.id === c.targetTerritoryId);
  const stance = t ? stances[t.ownerFactionId] ?? 'neutral' : 'neutral';
  const foe = view.enemyReports.filter(r => r.believedTerritoryId === c.targetTerritoryId).reduce((a, r) => a + r.estimatedStrength, 0);
  const owner = t && t.ownerFactionId !== view.playerFactionId ? `<em class="owner" style="--c:${STANCE_COLOR[stance]}">${esc(factionName(t.ownerFactionId))}</em>` : '';
  const intel = c.kind === 'ATTACK' ? (foe ? ` · 적 ~${num(foe)}` : ' · 적 병력 모름') : '';
  return `<button class="order order-${c.kind.toLowerCase()}" data-act="order" data-index="${legal.indexOf(c)}" data-hover-territory="${c.targetTerritoryId}">
    <b>${commandName(c)}</b><span>${esc(territoryName(view, c.targetTerritoryId).split(' · ').at(-1)!)} ${owner}</span><small>명령력 ${commandCost(c)}${extra}${intel}</small></button>`;
};

/** Appoint the selected force's commander as front commander, or call them back. */
const appointBox = (game: Game, forceId: string): string => {
  const world = game.session?.world;
  if (!world?.lives) return '';
  const post = world.appointments?.[forceId];
  return post
    ? `<div class="appoint"><b>전선 사령관</b> · ${post.autonomy === 'full' ? '전권 위임' : '제한적 재량'} · R${post.sinceRound}부터
        <p class="muted">턴을 마칠 때 남은 명령력으로 스스로 공격·정찰·휴식을 정합니다. 전투도 직접 치르고, 보고는 전령으로 옵니다.</p>
        <button class="ghost" data-act="appoint" data-force="${forceId}" data-id="">임명 거두기</button></div>`
    : `<div class="appoint"><b>전선 사령관으로 임명</b>
        <p class="muted">이 부대를 장군의 판단에 맡깁니다. 무엇을 할지는 그 사람의 성향이 정합니다.</p>
        <div class="row"><button data-act="appoint" data-force="${forceId}" data-id="limited">제한적 재량</button><button data-act="appoint" data-force="${forceId}" data-id="full">전권 위임</button></div></div>`;
};

const KIND_NAME = { record: '기록', reputation: '평판', rumor: '소문', observed: '직접 확인' } as const;

/** What the player knows of the selected force's commander: records, reputation, rumors, and what they saw. */
const dossierHtml = (game: Game, commanderId: string): string => {
  const view = game.view;
  const items = officerDossier(game.session!.world, view.playerFactionId, commanderId);
  if (items.length === 0) return '';
  return `<details class="dossier" open><summary>${esc(commanderName(view.playerFactionId, commanderId))} · 인물 기록 ${items.length}</summary>
    <ul class="intel">${[...items].reverse().map(i => `<li><small>${KIND_NAME[i.kind]}${i.learnedAt ? ` · R${i.learnedAt}` : ''}</small> ${esc(i.text)}</li>`).join('')}</ul>
    <p class="muted">소문은 틀릴 수 있습니다. 전투를 맡겨 보면 "직접 확인"이 쌓입니다.</p></details>`;
};

/** The commander of the selected force: who they are, what is known of them, and their post. */
const officerTab = (game: Game, view: HumanPlayView, force: HumanPlayView['ownForces'][number]): string => {
  const commander = commanderOf(view.playerFactionId, force.commanderId);
  const name = commanderName(view.playerFactionId, force.commanderId);
  return `
    <div class="officer-head">${portrait(view.playerFactionId, force.commanderId, name, 'md')}
      <div><h2>${esc(name)}</h2><small>${forceRole(force.id)} · 병력 ${num(force.strength)}${force.maxStrength ? ` / ${num(force.maxStrength)}` : ''}</small>
      ${commander?.oneLine ? `<p class="flavor">${esc(commander.oneLine)}</p>` : ''}</div></div>
    ${game.session ? appointBox(game, force.id) + dossierHtml(game, force.commanderId) : ''}`;
};

export const strategyFrame = (game: Game): Frame => {
  const view = game.view;
  const legal = game.legal;
  const stances = stancesOf(game, view);
  const selected = game.selectedTerritoryId;
  const force = view.ownForces.find(f => f.id === game.selectedForceId);
  const tab = force && game.centerTab === 'officer' ? 'officer' : 'territory';
  const tabs = force
    ? `<div class="tabs"><button class="${tab === 'territory' ? 'on' : ''}" data-act="center-tab" data-id="territory">영지</button><button class="${tab === 'officer' ? 'on' : ''}" data-act="center-tab" data-id="officer">지휘관 · ${esc(commanderName(view.playerFactionId, force.commanderId))}</button></div>`
    : '';
  const body = tab === 'officer' && force
    ? officerTab(game, view, force)
    : selected ? territoryDetail(view, selected, stances) : factionBrief(game, view);
  const center = `
    <p class="message" role="status">${esc(game.message)}</p>
    ${view.defeatReason ? `<p class="message bad">캠페인 종료 · ${view.defeatReason === 'no_forces' ? '지휘할 부대를 잃었습니다.' : '영지와 전선을 모두 잃었습니다.'}</p>` : ''}
    ${tabs}${body}`;
  return {
    screen: 'strategy',
    top: topBar(game),
    stage: mapStage(game),
    panel: { left: roster(game, view, legal, stances), center, right: orders(game, view, legal, stances) },
    overlay: modalOverlay(game),
  };
};
