// Strategy screen: map on the stage; the panel holds the roster (left), what is
// selected (center) and the orders for it (right).
import { HUMAN_SCENARIOS, officerDossier, mercenaries, reinforcement, buildWesternRecruitmentView, listWesternRecruitmentCandidates } from '../../regional/index.ts';
import type { HumanLegalCommand, HumanPlayView, TerritoryId } from '../../regional/index.ts';
import { emblem, portrait } from '../art.ts';
import type { Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { mapStage } from '../map.ts';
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
  forceStatusName,
  freshnessName,
  knownTerritories,
  num,
  territoryContent,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

const roster = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  const items = view.ownForces.map(force => {
    const name = commanderName(view.playerFactionId, force.commanderId);
    const ready = legal.some(c => c.forceId === force.id);
    const state = force.status === 'routed' ? 'routed' : ready ? 'ready' : 'done';
    return `<button class="roster-item ${state} ${game.selectedForceId === force.id ? 'selected' : ''}" data-act="force" data-id="${force.id}">
      ${portrait(view.playerFactionId, force.commanderId, name, 'sm')}
      <span class="roster-copy"><b>${esc(name)}${game.session?.world.appointments?.[force.id] ? ' <small class="badge">사령관</small>' : ''}</b><small>${forceRole(force.id)} · ${esc(territoryName(view, force.territoryId).split(' · ').at(-1)!)}</small></span>
      <span class="roster-num"><b>${num(force.strength)}</b><small>${ready ? '명령 가능' : forceStatusName(force)}</small></span>
    </button>`;
  }).join('');
  return `<h3 class="slot-title">아군 부대 <small>${view.ownForces.length}</small></h3>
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

const territoryDetail = (view: HumanPlayView, territoryId: TerritoryId): string => {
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
      <div><h2>${esc(t.name)}</h2><small>${knownTerritories(view).has(t.id) ? esc(factionName(t.ownerFactionId)) : "소식 끊김 · 마지막으로 들은 주인 " + esc(factionName(t.ownerFactionId))}${content?.shortRole ? ` · ${esc(content.shortRole)}` : ''}</small></div>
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

const orders = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  const endTurn = `<button class="end-turn ${legal.length === 0 ? 'primary' : ''}" data-act="end-turn" ${view.winnerFactionId || view.defeatReason || game.battleLocked ? 'disabled' : ''}>
      턴 종료 <small>${legal.length === 0 ? '더 할 수 있는 명령 없음' : `명령력 ${view.commandBudget} 남음`}</small></button>`;

  if (game.recruitingForceId) {
    const options = legal.filter(c => c.kind === 'RECRUIT' && c.recruitmentMode === 'recreate' && c.forceId === game.recruitingForceId);
    return `<h3 class="slot-title">${forceRole(game.recruitingForceId)} 재창설 영지</h3>
      <div class="orders">${options.map(c => orderButton(game, view, legal, c)).join('')}
      <button class="ghost" data-act="recruit" data-id="">취소</button></div>${endTurn}`;
  }

  const force = view.ownForces.find(f => f.id === game.selectedForceId);
  if (!force) {
    return `<h3 class="slot-title">명령</h3><p class="muted">왼쪽에서 부대를 고르세요.</p>${endTurn}`;
  }
  const mine = legal.filter(c => c.forceId === force.id);
  const name = commanderName(view.playerFactionId, force.commanderId);
  const offer = game.session?.world.economy ? reinforcement(game.session.world, force.id) : null;
  const reinforce = offer
    ? `<button class="order" data-act="reinforce" data-id="${force.id}" ${game.session!.world.economy!.factions[view.playerFactionId].gold < offer.cost ? 'disabled' : ''}><b>보충</b><span>+${num(offer.men)}명</span><small>금 ${offer.cost} · 명령력 없음</small></button>`
    : '';
  const merc = game.session?.world.economy ? mercenaries(game.session.world, force.id) : null;
  const hire = merc
    ? `<button class="order" data-act="hire" data-id="${force.id}" ${game.session!.world.economy!.factions[view.playerFactionId].gold < merc.cost ? 'disabled' : ''}><b>용병</b><span>+${num(merc.men)}명</span><small>금 ${merc.cost} · 라운드당 1회</small></button>`
    : '';
  if (mine.length === 0) {
    return `<h3 class="slot-title">${esc(name)}</h3>${reinforce || hire ? `<div class="orders">${reinforce}${hire}</div>` : ''}<p class="muted">${force.status === 'routed' ? '패주 중이라 명령할 수 없습니다.' : '이번 라운드 행동을 마쳤습니다.'}</p>${endTurn}`;
  }
  const target = game.selectedTerritoryId;
  const atTarget = target && target !== force.territoryId ? mine.filter(c => c.targetTerritoryId === target) : [];
  const list = atTarget.length > 0 ? atTarget : mine;
  const heading = atTarget.length > 0
    ? `${esc(territoryName(view, target!).split(' · ').at(-1)!)}에 명령`
    : target && target !== force.territoryId
      ? '이 영지로는 명령 불가 · 가능한 명령'
      : '가능한 명령';
  return `<h3 class="slot-title">${esc(name)} · ${heading}</h3>
    <div class="orders">${list.map(c => orderButton(game, view, legal, c)).join('')}${reinforce}${hire}</div>${endTurn}`;
};

const orderButton = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], c: HumanLegalCommand): string => {
  let extra = '';
  if (c.kind === 'RECRUIT' && game.session && game.scenarioId === 'western_campaign') {
    const candidate = listWesternRecruitmentCandidates(buildWesternRecruitmentView(game.session.world, view.playerFactionId))
      .find(x => x.forceId === c.forceId && x.targetTerritoryId === c.targetTerritoryId && x.mode === c.recruitmentMode);
    if (candidate) extra = ` · ${num(candidate.strengthBefore)} → ${num(candidate.strengthAfter)}`;
  }
  if (c.kind === 'REST') extra = ' · 병력 10% 회복';
  return `<button class="order order-${c.kind.toLowerCase()}" data-act="order" data-index="${legal.indexOf(c)}">
    <b>${commandName(c)}</b><span>${esc(territoryName(view, c.targetTerritoryId).split(' · ').at(-1)!)}</span><small>명령력 ${commandCost(c)}${extra}</small></button>`;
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

export const strategyFrame = (game: Game): Frame => {
  const view = game.view;
  const legal = game.legal;
  const selected = game.selectedTerritoryId;
  const force = view.ownForces.find(f => f.id === game.selectedForceId);
  const commander = force ? commanderOf(view.playerFactionId, force.commanderId) : undefined;
  const center = `
    <p class="message" role="status">${esc(game.message)}</p>
    ${selected ? territoryDetail(view, selected) : factionBrief(game, view)}
    ${force && commander?.oneLine && !selected ? `<p class="flavor">${esc(commander.oneLine)}</p>` : ''}
    ${force && game.session ? dossierHtml(game, force.commanderId) + appointBox(game, force.id) : ''}
    ${view.defeatReason ? `<p class="message bad">캠페인 종료 · ${view.defeatReason === 'no_forces' ? '지휘할 부대를 잃었습니다.' : '영지와 전선을 모두 잃었습니다.'}</p>` : ''}`;
  return {
    screen: 'strategy',
    top: topBar(game),
    stage: mapStage(game),
    panel: { left: roster(game, view, legal), center, right: orders(game, view, legal) },
    overlay: modalOverlay(game),
  };
};
