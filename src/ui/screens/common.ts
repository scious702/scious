// Pieces every in-game screen shares: the top bar and the menu dialogs.
import {
  DEVELOP_COST, HUMAN_SCENARIOS, ALLIANCE_GOODWILL, alliesOf, CONQUEST_TERRITORIES, LAST_ROUND, OVERLORD_FOLLOWERS, PROSPERITY_DEVELOPMENT, PROSPERITY_GOLD, PROSPERITY_ROUNDS, PROSPERITY_TERRITORIES, victoryProgress, FEAST_COST, GIFT_COST, TRIBUTE_AMOUNT, TRIBUTE_FORCE_RATIO, TRIBUTE_ROUNDS, allianceBetween, tributesOf, MAX_DEVELOPED, MAX_GOODWILL, TAX_NAME, TRUCE_COST, TRUCE_ROUNDS, buildHumanPublicDevelopments, couriersOnTheRoad, eventLine, ledger,
  territoryYield, truceBetween, type TaxLevel,
} from '../../regional/index.ts';
import { AUTONOMY_NAME } from '../../delegation/campaign.ts';
import { emblem, pips } from '../art.ts';
import type { Game } from '../game.ts';
import {
  describeDevelopment,
  esc,
  commanderName,
  factionCounts,
  knownTerritories,
  factionName,
  goalLabel,
  goalProgress,
} from '../text.ts';

const treasuryStats = (game: Game): string => {
  const world = game.session?.world;
  const t = world?.economy?.factions[game.view.playerFactionId];
  if (!world || !t) return '';
  const l = ledger(world, game.view.playerFactionId);
  return `<div class="top-stat treasury"><small>금 · 세율 ${TAX_NAME[t.tax]}</small><b>${t.gold}</b><small class="${l.netGold < 0 ? 'hungry' : ''}">${l.netGold >= 0 ? '+' : ''}${l.netGold}</small></div>
    <div class="top-stat"><small>식량</small><b>${t.food}</b><small class="${l.net < 0 ? 'hungry' : ''}">${l.net >= 0 ? '+' : ''}${l.net}</small></div>`;
};

const roadStat = (game: Game): string => {
  if (!game.session) return '';
  const road = couriersOnTheRoad(game.session);
  return road.length ? `<div class="top-stat" title="맡긴 전투의 보고를 가져오는 전령"><small>오는 전령</small><b>${road.length}</b><small>R${Math.min(...road.map(c => c.arriveRound))}</small></div>` : '';
};

/** The goal the player is closest to, for the top bar. */
const bestGoal = (game: Game): string => {
  const p = victoryProgress(game.session!.world, game.view.playerFactionId);
  return `${p[0].detail.split(' · ')[0]} · R${game.view.round}/${LAST_ROUND}`;
};

/** Each way to win, the player's progress, and what the player can see of rivals (land on the map only). */
const victoryPanel = (game: Game): string => {
  const view = game.view;
  const world = game.session!.world;
  const mine = victoryProgress(world, view.playerFactionId);
  const DESC: Record<string, string> = {
    conquest: `서부 영지 ${CONQUEST_TERRITORIES}곳 이상을 차지한다.`,
    prosperity: `영지 ${PROSPERITY_TERRITORIES}곳 이상을 갖고, 개발 단계 합 ${PROSPERITY_DEVELOPMENT} 이상, 금 ${PROSPERITY_GOLD} 이상을 모은 채로 ${PROSPERITY_ROUNDS}라운드를 버틴다. 조건을 채우는 순간 소문이 퍼져 이웃들이 연합을 맺는다.`,
    overlord: `동맹국과 조공국을 합해 ${OVERLORD_FOLLOWERS}곳 이상 거느린다.`,
    chronicle: `R${LAST_ROUND}이 끝날 때 기록(영지×10 + 개발×5 + 금/100 + 동맹·조공국×15)이 가장 높은 나라가 이긴다.`,
  };
  const counts = factionCounts(view);
  const rivals = view.factionOrder.filter(f => f !== view.playerFactionId && counts[f] > 0).sort((a, b) => counts[b] - counts[a]).slice(0, 4)
    .map(f => `<li>${emblem(f)}${esc(factionName(f))} · 보이는 영지 ${counts[f]}</li>`).join('');
  return `
    <p class="muted">아무 조건이나 먼저 이룬 나라가 이깁니다. 다른 나라도 같은 조건으로 이길 수 있습니다. 서부 49곳을 모두 차지하면 곧바로 통일입니다.</p>
    ${mine.map(p => `<div class="goal ${p.done ? 'done' : ''}"><b>${esc(p.label)}</b> <small>${esc(DESC[p.kind])}</small><div>${esc(p.detail)}</div></div>`).join('')}
    <h3 class="slot-title">앞서 보이는 나라 <small>지도에 보이는 영지만</small></h3>
    <ol class="state-log">${rivals}</ol>
    <p class="muted">다른 나라의 금고와 개발 정도는 알 수 없습니다.</p>`;
};

const unrestWord = (u: number): string => u >= 70 ? '봉기 직전' : u >= 50 ? '들끓음' : u >= 30 ? '불만' : '평온';

/** Tax, investment, truces, and what happened in the realm lately. */
const statecraft = (game: Game): string => {
  const world = game.session!.world;
  const eco = world.economy!;
  const me = game.view.playerFactionId;
  const t = eco.factions[me];
  const l = ledger(world, me);
  const taxes = (['low', 'normal', 'high'] as TaxLevel[]).map(level =>
    `<button data-act="tax" data-id="${level}" class="${t.tax === level ? 'selected' : ''}">${TAX_NAME[level]}</button>`).join('');
  const rows = Object.values(world.territories).filter(x => x.ownerFactionId === me).map(x => {
    const h = eco.territories[x.id];
    const y = territoryYield(world, x.id);
    const cost = h.developed < MAX_DEVELOPED ? DEVELOP_COST[h.developed] : 0;
    const can = cost > 0 && t.gold >= cost && h.unrest < 60 && !eco.developedThisRound.includes(x.id);
    return `<tr><td>${esc(x.name.split(' · ').at(-1)!)}</td><td class="num">${y.gold}</td><td class="num">${y.food}</td>
      <td class="${h.unrest >= 50 ? 'hot' : ''}">${unrestWord(h.unrest)}</td><td>${'◆'.repeat(h.developed)}${'◇'.repeat(MAX_DEVELOPED - h.developed)}</td>
      <td>${cost ? `<button data-act="develop" data-id="${x.id}" ${can ? '' : 'disabled'}>투자 ${cost}</button>` : '완성'}</td>
      <td><button data-act="feast" data-id="${x.id}" ${t.gold < FEAST_COST || h.unrest < 15 || eco.feastedThisRound?.includes(x.id) ? 'disabled' : ''}>잔치 ${FEAST_COST}</button></td></tr>`;
  }).join('');
  const known = new Set(game.view.territories.filter(x => knownTerritories(game.view).has(x.id)).map(x => x.ownerFactionId));
  const partners = game.view.factionOrder.filter(f => f !== me && known.has(f)).map(f => {
    const truce = truceBetween(world, me, f);
    const ally = allianceBetween(world, me, f);
    const tribute = tributesOf(world, me).find(x => x.payer === f || x.receiver === f);
    const good = eco.goodwill?.[`${me}>${f}`] ?? 0;
    const status = ally ? `동맹 · R${ally.sinceRound}부터`
      : tribute ? `${tribute.payer === me ? '조공을 바침' : '조공을 받음'} · R${tribute.untilRound}까지`
        : truce ? `휴전 · R${truce.untilRound}까지` : '';
    const peace = Boolean(ally || truce);
    const theirAllies = alliesOf(world, f).filter(x => x !== me);
    const btn = (kind: string, label: string, off: boolean) => `<button class="ghost" data-act="diplo" data-kind="${kind}" data-id="${f}" ${off ? 'disabled' : ''}>${label}</button>`;
    return `<div class="diplo-card">
      <div class="diplo-head">${emblem(f)}<b>${esc(factionName(f))}</b> <small>호의 ${'●'.repeat(good)}${'○'.repeat(MAX_GOODWILL - good)}</small>${status ? ` <small class="badge">${status}</small>` : ''}${theirAllies.length ? ` <small>동맹: ${theirAllies.map(x => esc(factionName(x))).join(', ')}</small>` : ''}</div>
      <div class="row diplo-row">
        <button class="ghost" data-act="gift" data-id="${f}" ${ally || good >= MAX_GOODWILL || t.gold < GIFT_COST ? 'disabled' : ''}>선물 ${GIFT_COST}</button>
        <button class="ghost" data-act="truce" data-id="${f}" ${peace || t.gold < TRUCE_COST ? 'disabled' : ''}>휴전 ${TRUCE_COST}</button>
        ${ally ? btn('break', '동맹 파기', false) : btn('ally', '동맹 제안', good < ALLIANCE_GOODWILL)}
        ${btn('demand', '조공 요구', peace || Boolean(eco.demandedThisRound?.includes(f)))}
        ${btn('pay', `조공 바치기 ${TRIBUTE_AMOUNT}/R`, peace || t.gold < TRIBUTE_AMOUNT)}
      </div></div>`;
  }).join('');
  const log = world.history.filter(h => h.kind === 'economy_event' && h.data?.factionId === me).slice(-6).reverse().map(h => {
    const id = h.data!.territoryId as string | undefined;
    const name = id ? world.territories[id].name.split(' · ').at(-1)! : '';
    const d = h.data as { partner?: string; against?: string };
    return `<li><small>R${h.round}</small> ${esc(eventLine(String(h.data!.kind), name, h.round + (id?.length ?? 0), { partner: d.partner ? factionName(d.partner) : '', against: d.against ? factionName(d.against) : '' }))}</li>`;
  }).join('');
  return `
    <p class="muted">라운드마다 영지에서 금과 식량이 들어오고, 군대가 식량을 먹습니다. 이번 라운드 예상: 금 +${l.gold} − 군대 급료 ${l.pay}, 식량 +${l.food} − 군량 ${l.upkeep}.${l.net < 0 ? ' <b class="hot">식량이 모자라면 병사들이 흩어집니다.</b>' : ''}</p>
    <h3 class="slot-title">세율</h3>
    <div class="tax-row">${taxes}</div>
    <p class="muted">높으면 금이 40% 더 들어오지만 민심이 나빠지고, 낮으면 민심이 가라앉습니다. 주둔군이 있는 영지는 민심이 덜 흔들립니다.</p>
    <h3 class="slot-title">영지 <small>금 · 식량 · 민심 · 개발</small></h3>
    <table class="state-table"><tbody>${rows}</tbody></table>
    <h3 class="slot-title">외교</h3>
    ${game.tributeDemands.length ? `<p class="message warn">${game.tributeDemands.map(f => esc(factionName(f))).join(', ')}이(가) 조공을 요구하고 있습니다. <button data-act="modal" data-modal="tribute">답하기</button></p>` : ''}
    <p class="muted">받아들이면 ${TRUCE_ROUNDS}라운드 동안 서로 공격하지 않습니다. 상대는 자기 사정을 보고 정합니다. 거절당하면 금은 들지 않습니다. 선물로 호의를 쌓으면 휴전을 받아들이기 쉬워지고, 호의가 가득하면 반드시 받아들입니다. 동맹은 호의 ${ALLIANCE_GOODWILL} 이상이 필요하고, 상대가 다른 전쟁에 시달리거나 땅이 적을 때 잘 맺어집니다. 동맹을 깨면 모든 나라의 호의가 줄어듭니다. 조공 요구는 우리 군세가 상대 눈에 ${TRIBUTE_FORCE_RATIO}배 이상일 때 통하고, 거절당하면 그 나라의 호의를 잃습니다.</p>
    <div class="dialog-list">${partners || '<p class="muted">소식이 닿는 세력이 없습니다.</p>'}</div>
    ${log ? `<h3 class="slot-title">최근 나라 소식</h3><ol class="state-log">${log}</ol>` : ''}
    <p class="message" role="status">${esc(game.message)}</p>`;
};

export const topBar = (game: Game): string => {
  const view = game.view;
  return `
    <div class="top-faction">${emblem(view.playerFactionId)}<b>${esc(factionName(view.playerFactionId))}</b></div>
    <div class="top-stat"><small>라운드</small><b>${view.round}</b></div>
    <div class="top-stat"><small>명령력</small><b>${view.commandBudget}/${view.maxCommandBudget}</b>${pips(view.commandBudget, view.maxCommandBudget)}</div>
    ${treasuryStats(game)}
    ${roadStat(game)}
    ${game.session?.world.economy
      ? `<button class="top-stat ghost" data-act="modal" data-modal="victory"><small>승리 조건</small><b>${esc(bestGoal(game))}</b></button>`
      : `<div class="top-stat"><small>목표 · ${esc(goalLabel(game.scenarioId))}</small><b>${esc(goalProgress(view, game.scenarioId))}</b></div>`}
    <div class="top-spacer"></div>
    ${game.session?.world.economy ? '<button class="ghost" data-act="modal" data-modal="statecraft">국정</button>' : ''}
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
      <p class="muted">${esc(HUMAN_SCENARIOS[game.scenarioId].title)} · 소식이 닿는 영지 ${knownTerritories(view).size}/${view.territories.length}곳 · 행동 순서 ${view.factionOrder.map(factionName).map(esc).join(' → ')}</p>
      <table class="faction-table"><thead><tr><th>세력</th><th>영지</th><th></th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (game.modal === 'statecraft' && game.session.world.economy) return dialog('국정', statecraft(game));
  if (game.modal === 'tribute' && game.tributeDemands.length > 0) {
    const gold = game.session.world.economy!.factions[view.playerFactionId].gold;
    return dialog('조공 요구', `${game.tributeDemands.map(f => `
      <div class="diplo-card"><div class="diplo-head">${emblem(f)}<b>${esc(factionName(f))}</b></div>
      <p>${esc(factionName(f))}의 사신이 왔습니다. ${TRIBUTE_ROUNDS}라운드 동안 매 라운드 금 ${TRIBUTE_AMOUNT}을(를) 바치라고 합니다. 바치면 그동안 서로 공격하지 않습니다.</p>
      <div class="row diplo-row"><button data-act="answer-demand" data-id="${f}" data-pay="1" ${gold < TRIBUTE_AMOUNT ? 'disabled' : ''}>바친다</button>
      <button class="ghost" data-act="answer-demand" data-id="${f}" data-pay="0">거절한다</button></div></div>`).join('')}
      <p class="muted">답하지 않고 닫으면 이번 라운드가 끝날 때 거절한 것으로 칩니다. 국정 창에서 다시 볼 수 있습니다.</p>`);
  }
  if (game.modal === 'victory' && game.session.world.economy) return dialog('승리 조건', victoryPanel(game));
  if (game.modal === 'general-report' && game.generalReport) {
    const { commanderId, report: r } = game.generalReport;
    const name = commanderName(view.playerFactionId, commanderId);
    const late = game.generalReport.late ?? 0;
    return dialog(`${name}의 보고`, `
      ${late > 0 ? `<p class="muted">전령이 ${late}라운드 걸려 도착했습니다. 그동안 전선은 이미 바뀌었을 수 있습니다.</p>` : ''}
      <p class="message">${esc(r.summary)}</p>
      <h3 class="slot-title">공식 보고 <small>${esc(AUTONOMY_NAME[r.autonomy])}(으)로 맡김</small></h3>
      <ul class="intel">${r.official.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      <h3 class="slot-title">증언</h3>
      <ul class="intel">${r.testimonies.map(t => `<li><b>${esc(t.who)}</b> ${esc(t.text)}</li>`).join('')}</ul>
      <h3 class="slot-title">${esc(name)}의 기록에 남은 것</h3>
      <ul class="intel">${r.observed.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      <p class="muted">공식 보고와 증언이 다르면, 누가 맞는지는 직접 판단해야 합니다.</p>
      <div class="orders"><button class="primary" data-act="modal-close">확인</button></div>`);
  }
  if (game.modal === 'chronicle') {
    const all = buildHumanPublicDevelopments(game.session, 0);
    return dialog(`전황 기록 · ${all.length}건`, all.length === 0
      ? '<p class="muted">아직 공개된 전황이 없습니다.</p>'
      : `<ol class="chronicle">${[...all].reverse().map(d => `<li><small>R${d.round}</small>${esc(describeDevelopment(view, d))}</li>`).join('')}</ol>`);
  }
  return undefined;
};
