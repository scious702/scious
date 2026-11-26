// Pieces every in-game screen shares: the top bar and the menu dialogs.
import {
  ACT2_ROUND, ACT2_TERRITORIES, ACT3_ROUND, ACT3_TERRITORIES, ALLY_AID_FOOD, ALLY_AID_GOLD, ALLY_SEND_AMOUNT, BETRAYAL_INFAMY, CAPTIVE_RELEASE_INFAMY, COURT_OFFICES, COURT_OFFICE_IDS, EDICT_IDS, HERO_SCOUT_COST, NATIONAL_EDICTS, OCCUPIED_UNREST_DRIFT, PACIFY_UNREST_AT, REBELLION_APPEASE_FOOD, REBELLION_APPEASE_GOLD, TERRITORY_FOCUSES, TERRITORY_FOCUS_IDS, WANDERING_HEROES, activeEdictOf, appointedOfficerOf, captiveRecruitCostFor, commanderPerkOf, courtCandidatesFor, courtOfficeEffectFor, developCostFor, factionOfficers, factionPrologueOf, factionStoryArcOf, factionStoryChapterOf, fortifyCostFor, giftCostFor, factionTraitOf, storyCommanderOf, visitingWanderingHeroes, wanderingHeroById, HUMAN_SCENARIOS, ALLIANCE_GOODWILL, alliesOf, atPeace, CONQUEST_TERRITORIES, empireTierFor, fortificationOf, infamyOf, isVeteranForce, isWounded, JOINT_WAR_COST, LAST_ROUND, MAX_FORTIFIED, officerState, OVERLORD_FOLLOWERS, ownedTerritories, PROSPERITY_DEVELOPMENT, PROSPERITY_GOLD, PROSPERITY_ROUNDS, PROSPERITY_TERRITORIES, seasonOf, sharedEnemyOf, victoryProgress, FEAST_COST, RELIEF_FOOD_COST, SELL_FOOD_AMOUNT, SELL_FOOD_GOLD, TRIBUTE_AMOUNT, TRIBUTE_FORCE_RATIO, TRIBUTE_ROUNDS, allianceBetween, tributesOf, MAX_DEVELOPED, MAX_GOODWILL, TAX_NAME, TRUCE_COST, TRUCE_ROUNDS, buildHumanPublicDevelopments, couriersOnTheRoad, eventLine, ledger,
  territoryYield, truceBetween, type TaxLevel,
} from '../../regional/index.ts';
import { ABILITIES, TAG_NAME } from '../../arena/roster.ts';
import { AUTONOMY_NAME } from '../../delegation/campaign.ts';
import { emblem, pips, portrait } from '../art.ts';
import type { Game } from '../game.ts';
import { isSfxMuted } from '../sfx.ts';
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
  const envoyCount = game.envoyCount;
  const captiveCount = game.captives.length;
  const demandBadge = envoyCount ? ` <span class="badge">${envoyCount}</span>` : '';
  const captiveBadge = captiveCount ? ` <span class="badge">${captiveCount}</span>` : '';
  const tabs = `<div class="tab-row">
    <button class="${tab === 'domestic' ? 'selected' : 'ghost'}" data-act="statecraft-tab" data-id="domestic">내정 · 세금·영지</button>
    <button class="${tab === 'diplomacy' ? 'selected' : 'ghost'}" data-act="statecraft-tab" data-id="diplomacy">외교 · 동맹·사신${demandBadge}</button>
    <button class="${tab === 'officers' ? 'selected' : 'ghost'}" data-act="statecraft-tab" data-id="officers">인물 · 장군·포로${captiveBadge}</button>
  </div>`;

  if (tab === 'domestic') {
    const curEdict = activeEdictOf(world, me);
    const edictCards = EDICT_IDS.map(id => {
      const m = NATIONAL_EDICTS[id];
      const on = curEdict?.id === id;
      const rem = on && curEdict ? curEdict.untilRound - world.round + 1 : 0;
      return `<button class="edict-card ${on ? 'selected' : ''}" data-act="edict" data-id="${id}" ${on ? 'disabled' : ''}>
        <span class="ec-head"><b>${m.glyph} ${esc(m.name)}</b><small>${on ? `시행 중 · ${rem}R` : esc(m.tagline)}</small></span>
        <span class="ec-desc">${esc(m.summary)}</span>
      </button>`;
    }).join('');

    const candidates = courtCandidatesFor(world, me);
    const officeCards = COURT_OFFICE_IDS.map(oid => {
      const meta = COURT_OFFICES[oid];
      const appointed = appointedOfficerOf(world, me, oid);
      const eff = courtOfficeEffectFor(oid, appointed);
      const opts = candidates.map(c =>
        `<option value="${c.id}" ${appointed?.id === c.id ? 'selected' : ''}>${esc(c.name)} (${c.tags.map(tg => TAG_NAME[tg]).join('·')})</option>`,
      ).join('');
      return `<div class="court-card ${appointed ? 'filled' : ''}">
        <div class="cc-head"><b>${meta.glyph} ${esc(meta.name)}</b><small>${esc(meta.role)}</small></div>
        <select data-change="court-office" data-office="${oid}">
          <option value="">— 공석 —</option>
          ${opts}
        </select>
        <div class="cc-eff">${esc(eff.summary)}</div>
        ${eff.quote ? `<div class="cc-quote">“${esc(eff.quote)}”</div>` : ''}
      </div>`;
    }).join('');

    const taxes = (['low', 'normal', 'high'] as TaxLevel[]).map(level =>
      `<button class="ui-pill ${t.tax === level ? 'selected' : ''}" data-act="tax" data-id="${level}">${TAX_NAME[level]}</button>`).join('');

    const terrCards = Object.values(world.territories).filter(x => x.ownerFactionId === me).map(x => {
      const h = eco.territories[x.id];
      const y = territoryYield(world, x.id);
      const cost = h.developed < MAX_DEVELOPED ? developCostFor(me, h.developed, world.round, world) : 0;
      const can = cost > 0 && t.gold >= cost && h.unrest < 60 && !eco.developedThisRound.includes(x.id);
      const fort = fortificationOf(world, x.id);
      const fortCost = fort < MAX_FORTIFIED ? fortifyCostFor(me, fort) : 0;
      const canFort = fortCost > 0 && !x.activeFront && t.gold >= fortCost && !eco.fortifiedThisRound?.includes(x.id);
      const canFeast = t.gold >= FEAST_COST && h.unrest >= 15 && !eco.feastedThisRound?.includes(x.id);
      const canRelief = t.food >= RELIEF_FOOD_COST && h.unrest >= 15 && !eco.relievedThisRound?.includes(x.id);
      const calm = h.unrest < 15 && !h.occupied;
      const statusBadge = h.occupied
        ? `<span class="ui-chip bad" title="주둔 부대가 없으면 매 라운드 민심 +${OCCUPIED_UNREST_DRIFT}. 민심 ${PACIFY_UNREST_AT} 이하 시 안정">점령지 ${h.unrest}</span>`
        : `<span class="ui-chip ${h.unrest >= 50 ? 'bad' : h.unrest >= 30 ? 'warn' : 'good'}">${unrestWord(h.unrest)} ${h.unrest}</span>`;
      const focusHtml = h.developed >= 1
        ? `<div class="focus-pills">${TERRITORY_FOCUS_IDS.map(fid => {
            const fm = TERRITORY_FOCUSES[fid];
            const active = h.focus === fid;
            return `<button class="focus-pill ${active ? 'selected' : ''}" data-act="territory-focus" data-id="${x.id}" data-focus="${active ? '' : fid}" title="${esc(fm.summary)}">${fm.glyph} ${esc(fm.name.slice(0, 2))}</button>`;
          }).join('')}</div>`
        : '<span class="muted small">개발 1단계 시 특화 해금</span>';
      return `<div class="ui-card terr-card ${h.occupied || h.unrest >= 50 ? 'is-alert' : ''}">
        <div class="uc-head">
          <b>${esc(x.name.split(' · ').at(-1)!)}</b>
          <div class="uc-chips">
            <span class="ui-chip gold">💰 +${y.gold}</span>
            <span class="ui-chip food">🌾 +${y.food}</span>
            ${statusBadge}
          </div>
        </div>
        <div class="uc-mid">
          <span class="uc-pips" title="개발 단계 / 성벽 축성">개발 ${'◆'.repeat(h.developed)}${'◇'.repeat(MAX_DEVELOPED - h.developed)} · 축성 ${'▲'.repeat(fort)}${'△'.repeat(MAX_FORTIFIED - fort)}</span>
          ${focusHtml}
        </div>
        <div class="uc-actions">
          ${cost ? `<button class="ui-btn" data-act="develop" data-id="${x.id}" ${can ? '' : 'disabled'}>⚒ 투자 ${cost}</button>` : '<span class="ui-done">개발 완성</span>'}
          ${fortCost ? `<button class="ui-btn" data-act="fortify" data-id="${x.id}" ${canFort ? '' : 'disabled'}>🛡 축성 ${fortCost}</button>` : '<span class="ui-done">축성 완성</span>'}
          ${!calm ? `<button class="ui-btn" data-act="relief" data-id="${x.id}" ${canRelief ? '' : 'disabled'}>🌾 구호 ${RELIEF_FOOD_COST}</button><button class="ui-btn" data-act="feast" data-id="${x.id}" ${canFeast ? '' : 'disabled'}>🎉 잔치 ${FEAST_COST}</button>` : ''}
        </div>
      </div>`;
    }).join('');

    const canSellFood = t.food >= SELL_FOOD_AMOUNT && !eco.soldFoodThisRound?.includes(me);
    const recentEvents = world.history.filter(h => h.kind === 'economy_event' && h.data?.factionId === me).slice(-6);
    const log = recentEvents.reverse().map(h => {
      const id = h.data!.territoryId as string | undefined;
      const name = id ? world.territories[id].name.split(' · ').at(-1)! : '';
      const d = h.data as { partner?: string; against?: string; officer?: string };
      return `<li><small>R${h.round}</small> ${esc(eventLine(String(h.data!.kind), name, h.round + (id?.length ?? 0), { partner: d.partner ? factionName(d.partner) : '', against: d.against ? factionName(d.against) : '', officer: d.officer ?? '' }))}</li>`;
    }).join('');

    return `${tabs}
      <div class="kpi-strip">
        <div class="kpi-box"><small>예상 금 수지</small><b class="${l.netGold < 0 ? 'hot' : ''}">${l.netGold >= 0 ? '+' : ''}${l.netGold}</b><small>수입 ${l.gold} − 급료 ${l.pay}</small></div>
        <div class="kpi-box"><small>예상 식량 수지</small><b class="${l.net < 0 ? 'hot' : ''}">${l.net >= 0 ? '+' : ''}${l.net}</b><small>수입 ${l.food} − 군량 ${l.upkeep}</small></div>
        <div class="kpi-box kpi-controls">
          <div class="kpi-row"><small>세율</small><div class="pill-group">${taxes}</div></div>
          <button class="ui-pill" data-act="sell-food" ${canSellFood ? '' : 'disabled'}>🌾 식량 ${SELL_FOOD_AMOUNT} → 💰 +${SELL_FOOD_GOLD}</button>
        </div>
      </div>
      <h3 class="slot-title">분기 국책 <small>4라운드(1년) 국가 방침</small></h3>
      <div class="edict-grid">${edictCards}</div>
      <h3 class="slot-title">궁정 3직책 <small>참모·귀순 장수 임명</small></h3>
      <div class="court-grid">${officeCards}</div>
      <h3 class="slot-title">영지 관리 <small>${Object.values(world.territories).filter(x => x.ownerFactionId === me).length}곳</small></h3>
      <div class="terr-grid">${terrCards}</div>
      ${log ? `<details class="other-orders"><summary>최근 나라 소식 (${recentEvents.length})</summary><ol class="state-log">${log}</ol></details>` : ''}
      <p class="message" role="status">${esc(game.message)}</p>`;
  }

  if (tab === 'officers') {
    const captives = game.captives;
    const captiveCards = captives.map(c => {
      const recruitCost = captiveRecruitCostFor(world, me, c);
      const ab = ABILITIES[c.officer.ability];
      const place = world.territories[c.sourceTerritoryId]?.name.split(' · ').at(-1) ?? '';
      return `<div class="ui-card is-accent">
        <div class="uc-head">
          <span class="uc-title">${emblem(c.originFactionId)}<b>${esc(c.officer.name)}</b> <span class="ui-chip warn">${esc(factionName(c.originFactionId))} 포로</span></span>
          <small>R${c.capturedRound} ${esc(place)} · ${esc(ab?.name ?? c.officer.ability)} (${c.officer.tags.map(tg => TAG_NAME[tg]).join('·')})</small>
        </div>
        ${c.officer.line ? `<p class="uc-quote">“${esc(c.officer.line)}”</p>` : ''}
        <div class="uc-actions">
          <button class="ui-btn primary" data-act="captive" data-kind="recruit" data-id="${c.id}" ${t.gold < recruitCost ? 'disabled' : ''}>등용 (금 ${recruitCost})</button>
          <button class="ui-btn" data-act="captive" data-kind="ransom" data-id="${c.id}">몸값 (+${c.ransomGold}금)</button>
          <button class="ui-btn" data-act="captive" data-kind="release" data-id="${c.id}">석방 (호의+1 · 낙인-${CAPTIVE_RELEASE_INFAMY})</button>
        </div>
      </div>`;
    }).join('');

    const cmdCards = game.view.ownForces.map(f => {
      const perk = commanderPerkOf(f.commanderId, f.doctrine);
      const st = officerState(world, me, f.commanderId);
      const vet = isVeteranForce(world, f.id);
      const name = commanderName(me, f.commanderId);
      const story = storyCommanderOf(f.commanderId);
      const place = world.territories[f.territoryId]?.name.split(' · ').at(-1) ?? '';
      return `<div class="ui-card hero-card">
        ${portrait(me, f.commanderId, name, 'sm')}
        <div class="hc-body">
          <div class="uc-head">
            <b>${esc(name)} ${story ? `<small class="hero-ep">${esc(story.epithet)}</small>` : ''}</b>
            <div class="uc-chips">
              <span class="ui-chip gold">${perk.glyph} ${esc(perk.name)}</span>
              ${vet ? '<span class="ui-chip good">★ 정예</span>' : ''}
            </div>
          </div>
          <small>${esc(place)} · 병력 ${f.strength.toLocaleString()} · 공적 ${st.merit}</small>
          <p class="uc-sub">${esc(perk.summary)}</p>
        </div>
      </div>`;
    }).join('');

    const visiting = visitingWanderingHeroes(world, me);
    const canScoutHeroes = visiting.length > 0 && t.gold >= HERO_SCOUT_COST && !eco.scoutedHeroThisRound?.includes(me);
    const collectedCount = (eco.recruitedWanderers ?? []).length;
    const wandererCards = visiting.map(h => {
      const ab = ABILITIES[h.ability];
      return `<div class="ui-card is-accent wanderer-card">
        <div class="uc-head">
          <span class="uc-title"><span class="wander-glyph">${h.glyph}</span><b>${esc(h.name)}</b> <small class="hero-ep">${esc(h.epithet)}</small></span>
          <div class="uc-chips">
            <span class="ui-chip">${esc(h.origin)}</span>
            <span class="ui-chip gold">${h.tags.map(tg => TAG_NAME[tg]).join('·')}</span>
          </div>
        </div>
        <p class="uc-sub">${esc(h.bio)}</p>
        <p class="uc-quote">“${esc(h.line)}”</p>
        <div class="uc-mid">
          <small>전투 특기: <b>${esc(ab?.name ?? h.ability)}</b> · 궁정 3직책 임명 가능</small>
          <button class="ui-btn primary" data-act="recruit-wanderer" data-id="${h.id}" ${t.gold < h.recruitGold ? 'disabled' : ''}>★ 영입 (금 ${h.recruitGold})</button>
        </div>
      </div>`;
    }).join('');

    const nativeAdvisors = factionOfficers(me);
    const recruited = eco.recruitedOfficers?.[me] ?? [];
    const advisorCards = [
      ...nativeAdvisors.map(o => ({ o, defector: false, unique: undefined as ReturnType<typeof wanderingHeroById> })),
      ...recruited.map(o => ({ o, defector: !wanderingHeroById(o.id), unique: wanderingHeroById(o.id) })),
    ].map(({ o, defector, unique }) => {
      const ab = ABILITIES[o.ability];
      const wounded = isWounded(world, me, o.id);
      const st = officerState(world, me, o.id);
      return `<div class="ui-card advisor-card ${wounded ? 'is-alert' : unique ? 'is-accent' : ''}">
        <div class="uc-head">
          <b>${unique ? `${unique.glyph} ` : ''}${esc(o.name)} ${unique ? '<span class="ui-chip gold">★ 유니크</span>' : defector ? '<span class="ui-chip warn">귀순</span>' : ''}</b>
          <span class="ui-chip">${o.tags.map(tg => TAG_NAME[tg]).join('·')}</span>
        </div>
        <small>${unique ? `${esc(unique.epithet)} · ` : ''}${esc(ab?.name ?? o.ability)} · 공적 ${st.merit}${wounded ? ' · <em class="hot">부상 휴식</em>' : ''}</small>
      </div>`;
    }).join('');

    return `${tabs}
      ${captives.length ? `<h3 class="slot-title">억류 포로 <small>${captives.length}명</small></h3><div class="ui-stack">${captiveCards}</div>` : ''}
      <div class="section-head">
        <h3 class="slot-title">재야 · 대미궁 유니크 영웅 <small>발견 ${collectedCount}/${WANDERING_HEROES.length} · 3라운드마다 방문 갱신</small></h3>
        <button class="ui-pill" data-act="scout-wanderers" ${canScoutHeroes ? '' : 'disabled'} title="라운드당 1회 새로운 재야 영웅 소식을 탐색합니다">🔍 새 인재 탐색 (금 ${HERO_SCOUT_COST})</button>
      </div>
      <div class="ui-stack">${wandererCards || '<p class="muted">모든 재야 유니크 영웅이 이미 세력에 합류했습니다.</p>'}</div>
      <h3 class="slot-title">아군 지휘관 & 특기</h3>
      <div class="terr-grid">${cmdCards || '<p class="muted">활동 중인 지휘관이 없습니다.</p>'}</div>
      <h3 class="slot-title">야전 참모 · 궁정 인재 (${nativeAdvisors.length + recruited.length}명)</h3>
      <div class="advisor-grid">${advisorCards}</div>
      <p class="message" role="status">${esc(game.message)}</p>`;
  }

  const infamy = infamyOf(world, me);
  const repBanner = infamy > 0
    ? `<div class="kpi-strip"><div class="kpi-box is-warn"><small>외교 평판</small><b class="hot">⚠ 배신자 낙인 (${infamy}R)</b><small>낙인이 사라질 때까지 새 동맹 불가 · 휴전 난이도 상승</small></div></div>`
    : `<div class="kpi-strip"><div class="kpi-box"><small>외교 평판</small><b class="good-text">🛡 신뢰</b><small>동맹 시 측면 지원(+8%) · 공동 공세 · 군자금/식량 원조 가능</small></div></div>`;

  const aliveFactions = game.view.factionOrder.filter(x => x !== me && ownedTerritories(world, x).length > 0);
  const known = new Set(game.view.territories.filter(x => knownTerritories(game.view).has(x.id)).map(x => x.ownerFactionId));
  const myGiftCost = giftCostFor(me, world);
  const partners = game.view.factionOrder.filter(f => f !== me && known.has(f)).map(f => {
    const truce = truceBetween(world, me, f);
    const ally = allianceBetween(world, me, f);
    const tribute = tributesOf(world, me).find(x => x.payer === f || x.receiver === f);
    const good = eco.goodwill?.[`${me}>${f}`] ?? 0;
    const commonFoe = sharedEnemyOf(world, me, f);
    const activeJoint = (eco.jointWars ?? []).find(j => j.requester === me && j.ally === f && j.untilRound >= world.round);
    const statusChip = ally ? `<span class="ui-chip good">🤝 동맹</span>`
      : tribute ? `<span class="ui-chip warn">${tribute.payer === me ? '조공 바침' : '조공 받음'} ~R${tribute.untilRound}</span>`
        : truce ? `<span class="ui-chip peace">🕊 휴전 ~R${truce.untilRound}</span>` : '';
    const peace = Boolean(ally || truce);
    const theirAllies = alliesOf(world, f).filter(x => x !== me);
    const toneCls = ally ? 'tone-ally' : truce || tribute ? 'tone-peace' : commonFoe ? 'tone-warm' : '';

    let actionBlock = '';
    if (ally) {
      const jointTargets = aliveFactions.filter(e => e !== f && !atPeace(world, f, e));
      const picked = jointTargets.includes(game.jointWarTargets[f]) ? game.jointWarTargets[f] : jointTargets[0];
      const aidCd = Math.max(0, (eco.aidCooldown?.[`${me}>${f}`] ?? 0) - world.round);
      const jointBar = jointTargets.length
        ? `<div class="uc-inline"><select class="diplo-select" data-change="joint-war-target" data-ally="${f}">${jointTargets.map(e => `<option value="${e}" ${e === picked ? 'selected' : ''}>${esc(factionName(e))}</option>`).join('')}</select><button class="ui-btn" data-act="joint-war" data-id="${f}" data-target="${picked}" ${t.gold < JOINT_WAR_COST ? 'disabled' : ''}>⚔ 공동 공세 ${JOINT_WAR_COST}</button></div>`
        : '';
      actionBlock = `${jointBar}
        <div class="uc-actions">
          <button class="ui-btn" data-act="ally-aid" data-id="${f}" data-res="gold" ${aidCd > 0 ? 'disabled' : ''}>${aidCd > 0 ? `원조 대기(${aidCd}R)` : `💰 금 요청 +${ALLY_AID_GOLD}`}</button>
          <button class="ui-btn" data-act="ally-aid" data-id="${f}" data-res="food" ${aidCd > 0 ? 'disabled' : ''}>${aidCd > 0 ? `대기(${aidCd}R)` : `🌾 식량 요청 +${ALLY_AID_FOOD}`}</button>
          <button class="ui-btn" data-act="send-aid" data-id="${f}" data-res="food" ${t.food < ALLY_SEND_AMOUNT ? 'disabled' : ''}>식량 보내기 ${ALLY_SEND_AMOUNT}</button>
          <button class="ui-btn danger" data-act="diplo" data-kind="break" data-id="${f}" title="동맹 파기 시 ${BETRAYAL_INFAMY}라운드 배신자 낙인">파기</button>
        </div>`;
    } else {
      actionBlock = `<div class="uc-actions">
        <button class="ui-btn" data-act="gift" data-id="${f}" ${good >= MAX_GOODWILL || t.gold < myGiftCost ? 'disabled' : ''}>🎁 선물 ${myGiftCost}</button>
        <button class="ui-btn" data-act="truce" data-id="${f}" ${peace || t.gold < TRUCE_COST ? 'disabled' : ''}>🕊 휴전 ${TRUCE_COST}</button>
        <button class="ui-btn primary" data-act="diplo" data-kind="ally" data-id="${f}" ${infamy > 0 || good < ALLIANCE_GOODWILL ? 'disabled' : ''} title="${infamy > 0 ? '배신자 낙인으로 동맹 불가' : `호의 ${ALLIANCE_GOODWILL} 이상 필요`}">🤝 동맹</button>
        <button class="ui-btn" data-act="diplo" data-kind="demand" data-id="${f}" ${peace || Boolean(eco.demandedThisRound?.includes(f)) ? 'disabled' : ''} title="군세 ${TRIBUTE_FORCE_RATIO}배 우위 시 성사">조공 요구</button>
        <button class="ui-btn" data-act="diplo" data-kind="pay" data-id="${f}" ${peace || t.gold < TRIBUTE_AMOUNT ? 'disabled' : ''}>조공 ${TRIBUTE_AMOUNT}/R</button>
      </div>`;
    }

    return `<div class="ui-card diplo-tile ${toneCls}">
      <div class="uc-head">
        <span class="uc-title">${emblem(f)}<b>${esc(factionName(f))}</b></span>
        <div class="uc-chips">
          <span class="ui-chip" title="호의 ${good}/${MAX_GOODWILL}">${'●'.repeat(good)}${'○'.repeat(MAX_GOODWILL - good)}</span>
          ${statusChip}
        </div>
      </div>
      ${(commonFoe && !ally) || activeJoint || theirAllies.length ? `<div class="uc-meta">${commonFoe && !ally ? `<span>공동의 적: <b>${esc(factionName(commonFoe))}</b></span>` : ''}${activeJoint ? `<span>⚔ ${esc(factionName(activeJoint.target))} 공세 (~R${activeJoint.untilRound})</span>` : ''}${theirAllies.length ? `<span>동맹: ${theirAllies.map(x => esc(factionName(x))).join(', ')}</span>` : ''}</div>` : ''}
      ${actionBlock}
    </div>`;
  }).join('');

  return `${tabs}
    ${envoyCount > 0 ? `<p class="message warn">도착한 외교 사신이 <b>${envoyCount}건</b> 있습니다. <button class="ui-btn primary" data-act="modal" data-modal="tribute">외교 사신함 열기</button></p>` : ''}
    ${repBanner}
    <div class="terr-grid">${partners || '<p class="muted">소식이 닿는 세력이 없습니다.</p>'}</div>
    <p class="message" role="status">${esc(game.message)}</p>`;
};

export const topBar = (game: Game): string => {
  const view = game.view;
  const demandDot = game.envoyCount ? ` (${game.envoyCount})` : '';
  const readyForces = view.ownForces.filter(f => game.legal.some(c => c.forceId === f.id)).length;
  const land = game.session ? ownedTerritories(game.session.world, view.playerFactionId).length : 0;
  const tier = empireTierFor(land);
  const tierTip = tier.nextAt
    ? `${tier.label} (영지 ${land}곳) · 영지 ${tier.nextAt}곳 달성 시 최대 명령력 +1 · 부대 정원 +500`
    : `${tier.label} (영지 ${land}곳) · 최대 명령력 ${tier.maxCommandBudget} · 부대 정원 +${tier.strengthBonus}`;
  const myTrait = factionTraitOf(view.playerFactionId);
  const season = seasonOf(view.round);
  const hasCourtEvent = Boolean(game.pendingCourtEvent);
  const pendingStory = game.pendingStoryAct;
  const rebCount = game.pendingRebellions.length;
  return `
    <div class="top-faction" ${myTrait ? `title="${esc(`${myTrait.glyph} ${myTrait.name}: ${myTrait.summary}`)}"` : ''}>${emblem(view.playerFactionId)}<b>${esc(factionName(view.playerFactionId))}${myTrait ? ` <small class="muted">${myTrait.glyph}${esc(myTrait.name)}</small>` : ''}</b></div>
    <div class="top-stat" title="${esc(`${season.title} · ${season.summary}`)}"><small>R${view.round} · ${esc(season.title)}</small><b>${season.glyph} ${esc(season.name)}</b></div>
    <div class="top-stat" title="${esc(tierTip)}"><small>명령력 · ${esc(tier.label)}</small><b>${view.commandBudget}/${view.maxCommandBudget}</b>${pips(view.commandBudget, view.maxCommandBudget)}</div>
    ${treasuryStats(game)}
    ${roadStat(game)}
    ${game.session?.world.economy
      ? `<button class="top-stat ghost" data-act="modal" data-modal="victory"><small>승리 조건</small><b>${esc(bestGoal(game))}</b></button>`
      : `<div class="top-stat"><small>목표 · ${esc(goalLabel(game.scenarioId))}</small><b>${esc(goalProgress(view, game.scenarioId))}</b></div>`}
    <div class="top-spacer"></div>
    ${rebCount > 0 ? `<button class="top-reb-btn" data-act="modal" data-modal="rebellion" title="일어난 반란을 직접 진압하거나 회유합니다">🔥 반란 진압 (${rebCount})</button>` : ''}
    ${pendingStory ? `<button class="primary" data-act="modal" data-modal="story-chapter" title="새로운 세력 스토리 장이 열렸습니다">📖 제${pendingStory.act}막</button>` : ''}
    ${hasCourtEvent ? '<button class="primary" data-act="modal" data-modal="court-event" title="도착한 궁정·전선 보고를 확인합니다">궁정 사건</button>' : ''}
    <button class="ghost ${game.showForcesDock ? 'selected' : ''}" data-act="toggle-forces" title="아군 부대 목록 열기/닫기">부대${readyForces ? ` (${readyForces})` : ''}</button>
    ${game.session?.world.economy ? `<button class="ghost" data-act="modal" data-modal="statecraft" data-tab="domestic">내정</button><button class="ghost" data-act="modal" data-modal="statecraft" data-tab="diplomacy">외교${demandDot}</button><button class="ghost" data-act="modal" data-modal="statecraft" data-tab="officers">인물${game.captives.length ? ` (${game.captives.length})` : ''}</button>` : ''}
    <button class="ghost" data-act="modal" data-modal="factions">세력</button>
    <button class="ghost" data-act="modal" data-modal="chronicle">기록</button>
    <button class="ghost sfx-btn" data-act="toggle-sfx" title="효과음 켜기/끄기" aria-label="효과음 켜기/끄기">${isSfxMuted() ? '🔇' : '🔊'}</button>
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
        <button data-act="modal" data-modal="prologue">📖 세력 스토리 연대기 (1~3막)</button>
        <button data-act="tutorial-start">전술 브리핑(튜토리얼) 다시 보기</button>
        <button data-act="combat-tutorial-open">⚔ 내부 반란 진압 (전투 튜토리얼)</button>
        <button data-act="copy-summary">세션 기록 복사</button>
        <button data-act="quit" ${locked ? 'disabled' : ''}>새 전쟁</button>
        <button data-act="arena-open">전투 시험장</button>
      </div>
      ${locked ? '<p class="muted">전투 중에는 저장·불러오기·새 전쟁을 할 수 없습니다.</p>' : ''}`);
  }
  if (game.modal === 'factions') {
    const counts = factionCounts(view);
    const rows = [...view.factionOrder].sort((a, b) => counts[b] - counts[a]).map(id => {
      const tr = factionTraitOf(id);
      return `<tr class="${id === view.playerFactionId ? 'me' : ''} ${id === view.activeFactionId ? 'active' : ''}">
        <td>${emblem(id)}${esc(factionName(id))}${tr ? `<br><small class="muted">${tr.glyph} ${esc(tr.name)} · ${esc(tr.summary)}</small>` : ''}</td>
        <td class="num">${counts[id]}</td>
        <td><span class="bar"><i style="width:${Math.round(counts[id] / view.territories.length * 100)}%"></i></span></td>
      </tr>`;
    }).join('');
    return dialog('세력 현황', `
      <p class="muted">${esc(HUMAN_SCENARIOS[game.scenarioId].title)} · 영지 ${view.territories.length}곳 · 시야 안 ${knownTerritories(view).size}곳 · 행동 순서 ${view.factionOrder.map(factionName).map(esc).join(' → ')}</p>
      <table class="faction-table"><thead><tr><th>세력 · 고유 특성</th><th>영지</th><th></th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (game.modal === 'statecraft' && game.session.world.economy) return dialog('국정', statecraft(game));
  if (game.modal === 'tribute' && game.envoyCount > 0) {
    const gold = game.session.world.economy!.factions[view.playerFactionId].gold;
    const demandCards = game.tributeDemands.map(f => `
      <div class="diplo-card"><div class="diplo-head">${emblem(f)}<b>${esc(factionName(f))}</b> <small class="badge">조공 요구</small></div>
      <p>${esc(factionName(f))}의 사신이 왔습니다. ${TRIBUTE_ROUNDS}라운드 동안 매 라운드 금 ${TRIBUTE_AMOUNT}을(를) 바치라고 합니다. 바치면 그동안 서로 공격하지 않습니다.</p>
      <div class="row diplo-row"><button data-act="answer-demand" data-id="${f}" data-pay="1" ${gold < TRIBUTE_AMOUNT ? 'disabled' : ''}>바친다</button>
      <button class="ghost" data-act="answer-demand" data-id="${f}" data-pay="0">거절한다</button></div></div>`).join('');
    const offerCards = game.diplomaticOffers.map(o => {
      const fromName = esc(factionName(o.from));
      const tag = o.kind === 'peace_offer' ? '강화 제의' : o.kind === 'alliance_offer' ? '동맹 제안' : '공동 참전 요청';
      const body = o.kind === 'peace_offer'
        ? `${fromName}이(가) 배상금 <b>금 ${o.gold ?? 0}</b>을(를) 바치며 ${TRUCE_ROUNDS}라운드 휴전을 청해 왔습니다.`
        : o.kind === 'alliance_offer'
          ? `${fromName}이(가) ${o.target ? `공동의 적 <b>${esc(factionName(o.target))}</b>에 맞서 ` : ''}동맹을 맺자고 제안해 왔습니다.`
          : `동맹 ${fromName}이(가) 군자금 <b>금 ${o.gold ?? 0}</b>을(를) 보내며 <b>${o.target ? esc(factionName(o.target)) : '적국'}</b>과의 공동 공세를 요청했습니다.`;
      const acceptLabel = o.kind === 'peace_offer' ? `배상금 받고 휴전 (+${o.gold ?? 0}금)` : o.kind === 'alliance_offer' ? '동맹 수락' : `군자금 받고 참전 (+${o.gold ?? 0}금)`;
      return `<div class="diplo-card"><div class="diplo-head">${emblem(o.from)}<b>${fromName}</b> <small class="badge">${tag}</small></div>
        <p>${body}</p>
        <div class="row diplo-row"><button class="primary" data-act="answer-offer" data-id="${o.id}" data-accept="1">${acceptLabel}</button>
        <button class="ghost" data-act="answer-offer" data-id="${o.id}" data-accept="0">거절한다</button></div></div>`;
    }).join('');
    return dialog('외교 사신함', `${offerCards}${demandCards}
      <p class="muted">답하지 않고 라운드를 넘기면 거절한 것으로 처리됩니다. 외교 탭에서도 다시 열 수 있습니다.</p>`);
  }
  if (game.modal === 'court-event') {
    const outcome = game.courtEventOutcome;
    if (outcome) {
      return dialog(outcome.eventTitle, `
        <div class="court-modal">
          <div class="court-outcome">
            <p class="court-speaker-meta"><b>${esc(outcome.speakerName)}</b> · 응답</p>
            <blockquote class="court-quote">${esc(outcome.reactionLine)}</blockquote>
            <p class="court-result">${esc(outcome.summary)}</p>
            <div class="court-footer">
              <button class="primary" data-act="court-outcome-ok">확인</button>
            </div>
          </div>
        </div>`);
    }
    const ev = game.pendingCourtEvent;
    if (ev && game.session.world.economy) {
      const treasury = game.session.world.economy.factions[view.playerFactionId];
      const season = seasonOf(ev.round);
      const avatar = ev.speakerCommanderId
        ? portrait(view.playerFactionId, ev.speakerCommanderId, ev.speakerName, 'sm')
        : ev.speakerFactionId
          ? `<div class="court-emblem-box">${emblem(ev.speakerFactionId)}</div>`
          : `<div class="court-glyph-box">${ev.speakerKind === 'merchant' ? '⚖' : '❖'}</div>`;
      const choicesHtml = ev.choices.map(c => {
        const lackGold = Boolean(c.requireGold && treasury.gold < c.requireGold);
        const lackFood = Boolean(c.requireFood && treasury.food < c.requireFood);
        const disabled = lackGold || lackFood;
        const lackNote = lackGold ? ` · 금 ${c.requireGold} 필요` : lackFood ? ` · 식량 ${c.requireFood} 필요` : '';
        return `<button class="court-choice-btn" data-act="court-choice" data-id="${c.id}" ${disabled ? 'disabled' : ''}>
          <span class="court-choice-label">${esc(c.label)}</span>
          <span class="court-choice-effect">${esc(c.effect)}${esc(lackNote)}</span>
        </button>`;
      }).join('');
      return dialog(ev.title, `
        <div class="court-modal">
          <div class="court-kicker">${esc(ev.category)} · ${esc(season.title)} · R${ev.round}</div>
          <div class="court-speaker">
            ${avatar}
            <div class="court-speaker-info">
              <p class="court-speaker-meta"><b>${esc(ev.speakerName)}</b> · <span>${esc(ev.speakerRole)}</span></p>
              <blockquote class="court-quote">${esc(ev.dialogue)}</blockquote>
              ${ev.contextLine ? `<p class="muted">${esc(ev.contextLine)}</p>` : ''}
            </div>
          </div>
          <div class="court-choices">${choicesHtml}</div>
          <div class="court-footer">
            <span class="muted">현재 보유: 금 ${treasury.gold} · 식량 ${treasury.food}</span>
            <button class="ghost" data-act="modal-close">지도 먼저 보기</button>
          </div>
        </div>`);
    }
  }
  if (game.modal === 'rebellion' && game.session.world.economy) {
    const rebs = game.pendingRebellions;
    const treasury = game.session.world.economy.factions[view.playerFactionId];
    const canAppease = treasury.gold >= REBELLION_APPEASE_GOLD && treasury.food >= REBELLION_APPEASE_FOOD;
    const cards = rebs.map(r => {
      const place = game.session!.world.territories[r.territoryId]?.name.split(' · ').at(-1) ?? r.territoryId;
      const defectWarn = r.formerOwner && r.formerOwner !== view.playerFactionId
        ? `진압에 실패하거나 포기하면 점령지가 <b>${esc(factionName(r.formerOwner))}</b> 측으로 이탈할 수 있습니다.`
        : '진압에 실패하거나 포기하면 영지 개발이 파괴되고 치안이 무너집니다.';
      return `<div class="reb-card">
        <div class="reb-head">
          <div>
            <b>🔥 ${esc(r.rebelName)}</b>
            <small>R${r.round} · ${esc(place)} · 반란군 병력 약 ${r.rebelStrength.toLocaleString()}명</small>
          </div>
          <span class="reb-kind">${r.formerOwner ? '점령지 봉기' : '민란 봉기'}</span>
        </div>
        <p class="reb-desc">${defectWarn}</p>
        <div class="reb-actions">
          <button class="primary" data-act="rebellion-fight" data-id="${r.id}">⚔ 친정 진압 (직접 전투)</button>
          <button data-act="rebellion-appease" data-id="${r.id}" ${canAppease ? '' : 'disabled'} title="금 ${REBELLION_APPEASE_GOLD}과 식량 ${REBELLION_APPEASE_FOOD}을 풀어 반란군을 해산합니다">💰 회유 (금 ${REBELLION_APPEASE_GOLD} · 식량 ${REBELLION_APPEASE_FOOD})</button>
          <button class="ghost" data-act="rebellion-abandon" data-id="${r.id}">🏳 진압 포기</button>
        </div>
      </div>`;
    }).join('');
    return dialog(`🔥 영지 반란 경보 (${rebs.length}건)`, `
      <div class="reb-modal">
        <p class="muted">점령지 치안이 들끓거나 주둔군이 없어 반란이 일어났습니다. 직접 진압해 승리하면 통치가 완전히 안정되고 군자금을 노획합니다.</p>
        ${cards || '<p class="muted">현재 진압할 반란이 없습니다.</p>'}
        <div class="court-footer">
          <span class="muted">보유 자원: 금 ${treasury.gold} · 식량 ${treasury.food}</span>
          <button class="ghost" data-act="modal-close">지도 먼저 보기</button>
        </div>
      </div>`);
  }
  if (game.modal === 'story-chapter') {
    const fid = view.playerFactionId;
    const vId = `${fid}_vanguard_commander`;
    const gId = `${fid}_guard_commander`;
    const v = storyCommanderOf(vId);
    const g = storyCommanderOf(gId);
    if (!v || !g) return undefined;
    const out = game.storyOutcome;
    if (out) {
      const isV = out.reactionSpeaker === 'vanguard';
      const who = isV ? v : g;
      const cid = isV ? vId : gId;
      return dialog(`${factionName(fid)} · ${out.chapterTitle}`, `
        <div class="prologue-card">
          <div class="pro-beat left">
            ${portrait(fid, cid, who.name, 'sm')}
            <div class="pro-bubble">
              <div class="pro-who"><b>${esc(who.name)}</b> <small>${esc(who.epithet)}</small></div>
              <p>“${esc(out.reactionLine)}”</p>
            </div>
          </div>
          <p class="message"><b>선택: ${esc(out.choiceLabel)}</b> — ${esc(out.summary)}</p>
          <div class="orders"><button class="primary big" data-act="modal-close">지도로 돌아가기</button></div>
        </div>`);
    }
    const pending = game.pendingStoryAct;
    const ch = pending ? factionStoryChapterOf(fid, pending.act) : undefined;
    if (!ch) return undefined;
    const beatsHtml = ch.beats.map(beat => {
      const isV = beat.speaker === 'vanguard';
      const who = isV ? v : g;
      const cid = isV ? vId : gId;
      return `<div class="pro-beat ${isV ? 'left' : 'right'}">
        ${portrait(fid, cid, who.name, 'sm')}
        <div class="pro-bubble">
          <div class="pro-who"><b>${esc(who.name)}</b> <small>${esc(who.epithet)} · ${isV ? '선봉장' : '수비장'}</small></div>
          <p>“${esc(beat.line)}”</p>
        </div>
      </div>`;
    }).join('');
    const choicesHtml = ch.choices.map(c => `
      <button class="edict-card" data-act="story-choice" data-id="${c.id}">
        <span class="ec-head"><b>${esc(c.label)}</b><small>결단</small></span>
        <span class="ec-desc">${esc(c.effect)}</span>
      </button>`).join('');
    return dialog(`${factionName(fid)} · ${ch.chapterTitle}`, `
      <div class="prologue-card">
        <div class="pro-banner">
          ${emblem(fid)}
          <div>
            <small class="pro-duo-tag">📖 세력 스토리 · 제${ch.act}막 해금</small>
            <p class="pro-narration">${esc(ch.narration)}</p>
          </div>
        </div>
        <div class="pro-beats">${beatsHtml}</div>
        <div class="edict-grid">${choicesHtml}</div>
      </div>`);
  }
  if (game.modal === 'prologue') {
    const fid = view.playerFactionId;
    const pro = factionPrologueOf(fid);
    const arc = factionStoryArcOf(fid);
    const doneActs = game.session.world.economy?.completedStoryActs?.[fid] ?? [];
    const vId = `${fid}_vanguard_commander`;
    const gId = `${fid}_guard_commander`;
    const v = storyCommanderOf(vId);
    const g = storyCommanderOf(gId);
    if (!pro || !v || !g) return undefined;
    const renderBeats = (beats: { speaker: 'vanguard' | 'guard'; line: string }[]) => beats.map(beat => {
      const isV = beat.speaker === 'vanguard';
      const who = isV ? v : g;
      const cid = isV ? vId : gId;
      return `<div class="pro-beat ${isV ? 'left' : 'right'}">
        ${portrait(fid, cid, who.name, 'sm')}
        <div class="pro-bubble">
          <div class="pro-who"><b>${esc(who.name)}</b> <small>${esc(who.epithet)} · ${isV ? '선봉장' : '수비장'}</small></div>
          <p>“${esc(beat.line)}”</p>
        </div>
      </div>`;
    }).join('');
    const act2Block = arc
      ? doneActs.includes(2)
        ? `<details class="other-orders"><summary>📖 ${esc(arc.act2.chapterTitle)} (완료)</summary><p class="pro-narration" style="margin:6px 0">${esc(arc.act2.narration)}</p><div class="pro-beats">${renderBeats(arc.act2.beats)}</div></details>`
        : `<div class="ui-card"><small class="muted">🔒 ${esc(arc.act2.chapterTitle)} — 영지 ${ACT2_TERRITORIES}곳 달성 또는 ${ACT2_ROUND}라운드 도달 시 해금</small></div>`
      : '';
    const act3Block = arc
      ? doneActs.includes(3)
        ? `<details class="other-orders"><summary>📖 ${esc(arc.act3.chapterTitle)} (완료)</summary><p class="pro-narration" style="margin:6px 0">${esc(arc.act3.narration)}</p><div class="pro-beats">${renderBeats(arc.act3.beats)}</div></details>`
        : `<div class="ui-card"><small class="muted">🔒 ${esc(arc.act3.chapterTitle)} — 제2막 완료 후 영지 ${ACT3_TERRITORIES}곳 달성 또는 ${ACT3_ROUND}라운드 도달 시 해금</small></div>`
      : '';
    return dialog(`${factionName(fid)} · ${pro.chapterTitle}`, `
      <div class="prologue-card">
        <div class="pro-banner">
          ${emblem(fid)}
          <div>
            <small class="pro-duo-tag">${esc(pro.duoTag)}</small>
            <p class="pro-narration">${esc(pro.narration)}</p>
          </div>
        </div>
        <div class="pro-beats">${renderBeats(pro.beats)}</div>
        ${act2Block}
        ${act3Block}
        <div class="orders"><button class="primary big" data-act="modal-close">⚔ 출정 준비 — 서부 지도로</button></div>
      </div>`);
  }
  if (game.modal === 'help') {
    return dialog('도움말', `
      <div class="help-top-action">
        <button class="primary" data-act="combat-tutorial-open">⚔ 내부 반란 진압 (전투 튜토리얼)</button>
        <button data-act="tutorial-start">전술 브리핑(튜토리얼) 실행</button>
      </div>
      ${HELP}`);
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
