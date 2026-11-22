// Pieces every in-game screen shares: the top bar and the menu dialogs.
import {
  DEVELOP_COST, HUMAN_SCENARIOS, ALLIANCE_GOODWILL, alliesOf, CONQUEST_TERRITORIES, LAST_ROUND, OVERLORD_FOLLOWERS, PROSPERITY_DEVELOPMENT, PROSPERITY_GOLD, PROSPERITY_ROUNDS, PROSPERITY_TERRITORIES, victoryProgress, FEAST_COST, GIFT_COST, RELIEF_FOOD_COST, SELL_FOOD_AMOUNT, SELL_FOOD_GOLD, TRIBUTE_AMOUNT, TRIBUTE_FORCE_RATIO, TRIBUTE_ROUNDS, allianceBetween, tributesOf, MAX_DEVELOPED, MAX_GOODWILL, TAX_NAME, TRUCE_COST, TRUCE_ROUNDS, buildHumanPublicDevelopments, couriersOnTheRoad, eventLine, ledger,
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
    .map(f => `<li>${emblem(f)}${esc(factionName(f))} · 영지 ${counts[f]}</li>`).join('');
  return `
    <p class="muted">아무 조건이나 먼저 이룬 나라가 이깁니다. 다른 나라도 같은 조건으로 이길 수 있습니다. 서부 49곳을 모두 차지하면 곧바로 통일입니다.</p>
    ${mine.map(p => `<div class="goal ${p.done ? 'done' : ''}"><b>${esc(p.label)}</b> <small>${esc(DESC[p.kind])}</small><div>${esc(p.detail)}</div></div>`).join('')}
    <h3 class="slot-title">영지가 많은 나라</h3>
    <ol class="state-log">${rivals}</ol>
    <p class="muted">다른 나라의 금고와 개발 정도는 알 수 없습니다.</p>`;
};

/** One page for a first game: what is on the screen and what a turn is. */
const HELP = `
  <div class="help">
    <h3 class="slot-title">한 라운드</h3>
    <ol>
      <li><b>부대 고르기</b> — 아래 왼쪽 카드나 지도의 금색 ⚑ 말을 누릅니다.</li>
      <li><b>명령</b> — 오른쪽에서 공격·정찰·이동·정비를 고릅니다. 명령마다 명령력이 들고, 명령력은 라운드마다 다시 찹니다. 명령에 마우스를 올리면 지도에 대상이 밝아집니다.</li>
      <li><b>전투</b> — 공격하면 편성 화면이 열립니다. 직접 지휘하거나, 지휘관에게 맡깁니다(명령 엄수 · 제한적 재량 · 전권 위임).</li>
      <li><b>턴 종료</b> — 다른 나라들이 움직입니다. 공격받으면 방어전이 열립니다.</li>
    </ol>
    <h3 class="slot-title">지도 읽기</h3>
    <ul>
      <li><b>피아 보기</b>: 금색 우리 · 초록 동맹 · 빨강 교전 중 · 하늘색 휴전 · 옅은 색 중립. <b>세력 보기</b>는 나라마다 고유 색, <b>전선 보기</b>는 싸움만 보여 줍니다.</li>
      <li>명판 = 영지. 성·금관은 중요한 곳입니다. ⚔ 1/2는 공세가 거점 둘 중 하나를 넘었다는 뜻입니다. "적 ~3.5k"는 마지막 보고일 뿐 지금 그대로라는 보장은 없습니다.</li>
      <li>빗금 친 땅은 지금 적 병력을 볼 수 없는 곳입니다. 정찰하거나 동맹을 맺으면 보입니다.</li>
      <li>왼쪽 위 <b>전황판</b>에 누구와 싸우는지, 어디가 공격받는지 나옵니다. 줄을 누르면 그곳으로 갑니다.</li>
    </ul>
    <h3 class="slot-title">사람에게 맡기기</h3>
    <ul>
      <li>지휘관의 실력·정직함·야망은 숨어 있습니다. 보이는 것은 기록·평판·소문뿐이고, 소문은 틀릴 수 있습니다.</li>
      <li>맡긴 전투의 보고는 전령이 가져옵니다. 궁정에서 멀면 늦게 옵니다. 공식 보고와 병참 장교의 점호가 다르면 누군가 꾸민 것입니다.</li>
      <li><b>전선 사령관</b>으로 임명하면 턴을 마칠 때 그 부대가 알아서 움직입니다.</li>
    </ul>
    <h3 class="slot-title">국정과 외교 (상단 '국정')</h3>
    <ul>
      <li>영지는 금과 식량을 내고, 군대는 식량과 급료를 먹습니다. 식량이 떨어지면 병사들이 흩어집니다.</li>
      <li>세율을 올리면 금이 늘지만 민심이 나빠지고, 들끓으면 반란이 납니다. 잔치로 가라앉힐 수 있습니다.</li>
      <li>선물로 호의를 쌓으면 휴전·동맹이 쉬워집니다. 약한 이웃에게는 조공을 요구하고, 강한 이웃에게는 바쳐서 평화를 삽니다.</li>
    </ul>
    <h3 class="slot-title">대마궁과 승리</h3>
    <ul>
      <li>지도 가운데의 구멍이 대마궁입니다. 둘레 영지는 균열로 에르툼 거래를 해 금을 더 받습니다. 가장자리의 <b>대마궁 도시</b>는 물자가 모이는 곳이라 훨씬 큰 몫을 냅니다. 누구나 노리는 자리입니다.</li>
      <li>승리 조건은 상단 '승리 조건'에서 봅니다. 패권(영지 25곳) · 번영(8라운드 유지) · 맹주(동맹·조공국 4곳) · 연대기의 끝(R80 최고 점수) 중 하나입니다. 너무 커지면 이웃들이 연합해 덤빕니다.</li>
      <li>처음 몇 라운드는 이웃들이 먼저 치지 않습니다. 그동안 정찰하고 국정을 정비하세요.</li>
    </ul>
  </div>`;

const unrestWord = (u: number): string => u >= 70 ? '봉기 직전' : u >= 50 ? '들끓음' : u >= 30 ? '불만' : '평온';

/** Tax, investment, truces, and diplomacy split into two clean tabs. */
const statecraft = (game: Game): string => {
  const world = game.session!.world;
  const eco = world.economy!;
  const me = game.view.playerFactionId;
  const t = eco.factions[me];
  const l = ledger(world, me);
  const tab = game.statecraftTab;
  const demandBadge = game.tributeDemands.length ? ` <span class="badge">${game.tributeDemands.length}</span>` : '';
  const tabs = `<div class="tab-row">
    <button class="${tab === 'domestic' ? 'selected' : 'ghost'}" data-act="statecraft-tab" data-id="domestic">내정 · 세금·영지</button>
    <button class="${tab === 'diplomacy' ? 'selected' : 'ghost'}" data-act="statecraft-tab" data-id="diplomacy">외교 · 휴전·동맹${demandBadge}</button>
  </div>`;

  if (tab === 'domestic') {
    const taxes = (['low', 'normal', 'high'] as TaxLevel[]).map(level =>
      `<button data-act="tax" data-id="${level}" class="${t.tax === level ? 'selected' : ''}">${TAX_NAME[level]}</button>`).join('');
    const rows = Object.values(world.territories).filter(x => x.ownerFactionId === me).map(x => {
      const h = eco.territories[x.id];
      const y = territoryYield(world, x.id);
      const cost = h.developed < MAX_DEVELOPED ? DEVELOP_COST[h.developed] : 0;
      const can = cost > 0 && t.gold >= cost && h.unrest < 60 && !eco.developedThisRound.includes(x.id);
      const canRelief = t.food >= RELIEF_FOOD_COST && h.unrest >= 15 && !eco.relievedThisRound?.includes(x.id);
      return `<tr><td>${esc(x.name.split(' · ').at(-1)!)}</td><td class="num">${y.gold}</td><td class="num">${y.food}</td>
        <td class="${h.unrest >= 50 ? 'hot' : ''}">${unrestWord(h.unrest)}</td><td>${'◆'.repeat(h.developed)}${'◇'.repeat(MAX_DEVELOPED - h.developed)}</td>
        <td>${cost ? `<button data-act="develop" data-id="${x.id}" ${can ? '' : 'disabled'}>투자 ${cost}</button>` : '완성'}</td>
        <td><button data-act="feast" data-id="${x.id}" ${t.gold < FEAST_COST || h.unrest < 15 || eco.feastedThisRound?.includes(x.id) ? 'disabled' : ''}>잔치 ${FEAST_COST}</button></td>
        <td><button data-act="relief" data-id="${x.id}" ${canRelief ? '' : 'disabled'} title="식량으로 민심 안정">구호 ${RELIEF_FOOD_COST}</button></td></tr>`;
    }).join('');
    const canSellFood = t.food >= SELL_FOOD_AMOUNT && !eco.soldFoodThisRound?.includes(me);
    const log = world.history.filter(h => h.kind === 'economy_event' && h.data?.factionId === me).slice(-6).reverse().map(h => {
      const id = h.data!.territoryId as string | undefined;
      const name = id ? world.territories[id].name.split(' · ').at(-1)! : '';
      const d = h.data as { partner?: string; against?: string };
      return `<li><small>R${h.round}</small> ${esc(eventLine(String(h.data!.kind), name, h.round + (id?.length ?? 0), { partner: d.partner ? factionName(d.partner) : '', against: d.against ? factionName(d.against) : '' }))}</li>`;
    }).join('');
    return `${tabs}
      <p class="muted">예상 수지: 금 +${l.gold} − 급료 ${l.pay}, 식량 +${l.food} − 군량 ${l.upkeep}.${l.net < 0 ? ' <b class="hot">식량 부족 시 병력이 흩어집니다.</b>' : ''}</p>
      <div class="tax-row"><small class="muted">세율</small>${taxes}
        <button class="ghost" data-act="sell-food" ${canSellFood ? '' : 'disabled'} title="라운드당 1회 잉여 식량을 금으로 환전">잉여 식량 판매 (${SELL_FOOD_AMOUNT} → 금 +${SELL_FOOD_GOLD})</button>
      </div>
      <h3 class="slot-title">영지 관리 <small>금 · 식량 · 민심 · 개발</small></h3>
      <table class="state-table"><tbody>${rows}</tbody></table>
      ${log ? `<details class="other-orders"><summary>최근 나라 소식 (${world.history.filter(h => h.kind === 'economy_event' && h.data?.factionId === me).slice(-6).length})</summary><ol class="state-log">${log}</ol></details>` : ''}
      <p class="message" role="status">${esc(game.message)}</p>`;
  }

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
  return `${tabs}
    ${game.tributeDemands.length ? `<p class="message warn">${game.tributeDemands.map(f => esc(factionName(f))).join(', ')}이(가) 조공을 요구했습니다. <button data-act="modal" data-modal="tribute">답하기</button></p>` : ''}
    <p class="muted">선물로 호의를 쌓으면 휴전(${TRUCE_ROUNDS}R)·동맹(호의 ${ALLIANCE_GOODWILL}+)이 쉬워집니다. 조공 요구는 군세 ${TRIBUTE_FORCE_RATIO}배 우위 시 통합니다.</p>
    <div class="dialog-list">${partners || '<p class="muted">소식이 닿는 세력이 없습니다.</p>'}</div>
    <p class="message" role="status">${esc(game.message)}</p>`;
};

export const topBar = (game: Game): string => {
  const view = game.view;
  const demandDot = game.tributeDemands.length ? ` (${game.tributeDemands.length})` : '';
  const readyForces = view.ownForces.filter(f => game.legal.some(c => c.forceId === f.id)).length;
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
    <button class="ghost ${game.showForcesDock ? 'selected' : ''}" data-act="toggle-forces" title="아군 부대 목록 열기/닫기">부대${readyForces ? ` (${readyForces})` : ''}</button>
    ${game.session?.world.economy ? `<button class="ghost" data-act="modal" data-modal="statecraft" data-tab="domestic">내정</button><button class="ghost" data-act="modal" data-modal="statecraft" data-tab="diplomacy">외교${demandDot}</button>` : ''}
    <button class="ghost" data-act="modal" data-modal="factions">세력</button>
    <button class="ghost" data-act="modal" data-modal="chronicle">기록</button>
    <button class="ghost" data-act="modal" data-modal="help" title="도움말">?</button>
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
      <p class="muted">${esc(HUMAN_SCENARIOS[game.scenarioId].title)} · 영지 ${view.territories.length}곳 · 시야 안 ${knownTerritories(view).size}곳 · 행동 순서 ${view.factionOrder.map(factionName).map(esc).join(' → ')}</p>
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
  if (game.modal === 'help') return dialog('도움말', HELP);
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
