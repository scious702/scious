// Unified Full-Screen Strategy HUD: 100% live map stage with sleek floating glass
// controls layered directly on top — matching the Grand Battle HUD aesthetic.
import {
  FEAST_COST,
  MAX_DEVELOPED,
  MAX_FORTIFIED,
  OCCUPIED_UNREST_DRIFT,
  PACIFY_UNREST_AT,
  PINCER_ATTACK_BONUS,
  RELIEF_FOOD_COST,
  SABOTAGE_DEFENSE_PENALTY,
  SABOTAGE_UNREST,
  TERRITORY_FOCUSES,
  TERRITORY_FOCUS_IDS,
  atPeace,
  buildWesternRecruitmentView,
  commanderPerkOf,
  commanderWhisper,
  developCostFor,
  effectiveTerritoryDefense,
  fortificationOf,
  fortifyCostFor,
  isSabotaged,
  listWesternRecruitmentCandidates,
  mercenaries,
  officerDossier,
  pincerSupport,
  rationCostFor,
  reinforcement,
  sabotageCostFor,
  terrainForTerritory,
  territoryYield,
} from '../../regional/index.ts';
import { GRAND_TERRAIN_META } from '../../arena/grand-battle.ts';
import type { HumanLegalCommand, HumanPlayView, TerritoryId } from '../../regional/index.ts';
import { emblem, pips, portrait } from '../art.ts';
import type { Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { STANCE_COLOR, STANCE_NAME, mapStage, stancesOf, type Stance } from '../map.ts';
import { tutorialOverlayHtml } from '../tutorial.ts';
import {
  commandCost,
  commandName,
  commanderName,
  commanderOf,
  esc,
  factionName,
  factionOfForce,
  forceRole,
  freshnessName,
  josa,
  knownTerritories,
  num,
  territoryContent,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

const unrestWord = (u: number): string => u >= 70 ? '봉기 직전' : u >= 50 ? '들끓음' : u >= 30 ? '불만' : '평온';

const KIND_GLYPH: Record<string, string> = {
  ATTACK: '⚔',
  SCOUT: '🔍',
  REDEPLOY: '🚩',
  WITHDRAW: '↩',
  REST: '🏕',
  RECRUIT: '🛡',
};

const KIND_ORDER: Record<string, number> = {
  ATTACK: 0,
  SCOUT: 1,
  REDEPLOY: 2,
  WITHDRAW: 3,
  REST: 4,
  RECRUIT: 5,
};

/** Short status text for a force pill on the left dock. */
const forceSituation = (view: HumanPlayView, force: HumanPlayView['ownForces'][number], stances: Record<string, Stance>): { text: string; cls: string } => {
  const here = view.territories.find(t => t.id === force.territoryId);
  if (!here) return { text: '', cls: '' };
  if (here.activeFront && here.activeFront.attackerFactionId !== view.playerFactionId) {
    return { text: '방어전', cls: 'danger' };
  }
  if (here.activeFront && here.activeFront.attackerFactionId === view.playerFactionId) {
    return { text: `공세 ${here.activeFront.depth}/${here.activeFront.totalControlPoints}`, cls: 'attack' };
  }
  const enemyNext = here.adjacentTerritoryIds.map(id => view.territories.find(t => t.id === id)).find(t => t && stances[t.ownerFactionId] === 'war');
  if (enemyNext) return { text: '접경', cls: 'warn' };
  return { text: '후방', cls: 'calm' };
};

/** Floating left dock: shown only when the player opens "부대" or selects a force. */
const floatingForces = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], stances: Record<string, Stance>): string => {
  if (!game.showForcesDock && !game.recruitingForceId) return '';
  const items = view.ownForces.map(force => {
    const name = commanderName(view.playerFactionId, force.commanderId);
    const ready = legal.some(c => c.forceId === force.id);
    const state = force.status === 'routed' ? 'routed' : ready ? 'ready' : 'done';
    const max = force.maxStrength ?? force.strength;
    const pct = Math.max(4, Math.min(100, Math.round((force.strength / Math.max(1, max)) * 100)));
    const where = forceSituation(view, force, stances);
    const post = game.session?.world.appointments?.[force.id];
    const selected = game.selectedForceId === force.id;
    const pillText = state === 'routed' ? '패주' : post && ready ? '위임' : ready ? '대기' : '완료';
    const place = territoryName(view, force.territoryId).split(' · ').at(-1)!;
    const perk = commanderPerkOf(force.commanderId, force.doctrine);
    return `<button class="sh-force ${state} ${selected ? 'selected' : ''}" data-act="force" data-id="${force.id}" title="${esc(`${perk.glyph} ${perk.name}: ${perk.summary}`)}">
      ${portrait(view.playerFactionId, force.commanderId, name, 'sm')}
      <span class="sh-force-body">
        <span class="sh-force-head"><b>${esc(name)}</b><small>${forceRole(force.id)} · ${perk.glyph}${esc(perk.name)}</small></span>
        <span class="sh-force-sub">${esc(place)} · <em class="${where.cls}">${esc(where.text)}</em>${post ? ' · <em class="auto">자동</em>' : ''}</span>
        <span class="strength-bar ${pct < 50 ? 'low' : ''}"><i style="width:${pct}%"></i></span>
      </span>
      <span class="sh-force-num"><b>${num(force.strength)}</b><small class="pill ${state}">${pillText}</small></span>
    </button>`;
  }).join('');

  // Western campaign: recreate lost vanguard or guard right from the left dock
  let recreateHtml = '';
  if (game.scenarioId === 'western_campaign' && !view.winnerFactionId && !view.defeatReason) {
    const missing = (['vanguard', 'guard'] as const).filter(role => !view.ownForces.some(f => f.id === `${view.playerFactionId}_${role}`));
    if (missing.length > 0) {
      const candidates = legal.filter(c => c.kind === 'RECRUIT' && c.recruitmentMode === 'recreate');
      recreateHtml = `<div class="sh-recreate">${missing.map(role => {
        const id = `${view.playerFactionId}_${role}`;
        const available = candidates.some(c => c.forceId === id);
        return `<button class="sh-mini-pill ${game.recruitingForceId === id ? 'selected' : ''}" data-act="recruit" data-id="${id}" ${available ? '' : 'disabled'}>🛡 ${role === 'vanguard' ? '선봉군' : '수비군'} 재창설 (명령 2)</button>`;
      }).join('')}</div>`;
    }
  }

  return `<aside class="sh-forces">${items || '<div class="sh-empty">남은 부대 없음</div>'}${recreateHtml}</aside>`;
};

/** Compact inline domestic actions for an owned territory. */
const inlineDomestic = (game: Game, territoryId: TerritoryId): string => {
  const world = game.session?.world;
  const eco = world?.economy;
  if (!world || !eco) return '';
  const me = game.view.playerFactionId;
  if (world.territories[territoryId]?.ownerFactionId !== me) return '';
  const h = eco.territories[territoryId];
  const f = eco.factions[me];
  if (!h || !f) return '';
  const y = territoryYield(world, territoryId);
  const cost = h.developed < MAX_DEVELOPED ? developCostFor(me, h.developed, world.round, world) : 0;
  const canDev = cost > 0 && f.gold >= cost && h.unrest < 60 && !eco.developedThisRound.includes(territoryId);
  const fort = fortificationOf(world, territoryId);
  const fortCost = fort < MAX_FORTIFIED ? fortifyCostFor(me, fort) : 0;
  const hasFront = Boolean(world.territories[territoryId]?.activeFront);
  const canFort = fortCost > 0 && !hasFront && f.gold >= fortCost && !eco.fortifiedThisRound?.includes(territoryId);
  const canFeast = f.gold >= FEAST_COST && h.unrest >= 15 && !eco.feastedThisRound?.includes(territoryId);
  const canRelief = f.food >= RELIEF_FOOD_COST && h.unrest >= 15 && !eco.relievedThisRound?.includes(territoryId);
  const focusBar = h.developed >= 1
    ? `<div class="sh-focus-row"><small class="muted">영지 특화</small><span class="focus-pills">${TERRITORY_FOCUS_IDS.map(fid => {
        const fm = TERRITORY_FOCUSES[fid];
        const active = h.focus === fid;
        return `<button class="focus-pill ${active ? 'selected' : ''}" data-act="territory-focus" data-id="${territoryId}" data-focus="${active ? '' : fid}" title="${esc(fm.summary)}">${fm.glyph} ${esc(fm.name)}</button>`;
      }).join('')}</span></div>`
    : '';
  const occWarning = h.occupied
    ? `<div class="sh-occupied-note">⚠ 점령지 미안정 · 주둔 없을 시 매턴 민심 +${OCCUPIED_UNREST_DRIFT} · 민심 ${PACIFY_UNREST_AT} 이하(주둔·구호·잔치) 시 통치 안정화</div>`
    : '';
  return `<div class="sh-domestic">
    <span>금 +${y.gold} · 식량 +${y.food} · <em class="${h.unrest >= 50 || h.occupied ? 'hot' : ''}">${unrestWord(h.unrest)} (${h.unrest})</em> · ${'◆'.repeat(h.developed)}${'◇'.repeat(MAX_DEVELOPED - h.developed)} · ${'▲'.repeat(fort)}${'△'.repeat(MAX_FORTIFIED - fort)}</span>
    <span class="sh-domestic-btns">
      ${cost ? `<button class="sh-mini-pill" data-act="develop" data-id="${territoryId}" ${canDev ? '' : 'disabled'}>투자 ${cost}</button>` : '<small class="muted">개발 완성</small>'}
      ${fortCost ? `<button class="sh-mini-pill" data-act="fortify" data-id="${territoryId}" ${canFort ? '' : 'disabled'} title="성벽 축성 (방어력 +8%)">🛡 축성 ${fortCost}</button>` : '<small class="muted">축성 완성</small>'}
      ${h.unrest >= 15 ? `<button class="sh-mini-pill" data-act="relief" data-id="${territoryId}" ${canRelief ? '' : 'disabled'} title="식량으로 민심 안정">구호 ${RELIEF_FOOD_COST}</button><button class="sh-mini-pill" data-act="feast" data-id="${territoryId}" ${canFeast ? '' : 'disabled'}>잔치 ${FEAST_COST}</button>` : ''}
    </span>
  </div>${focusBar}${occWarning}`;
};

/** Compact floating context card: either selected territory OR selected force's commander/delegation. */
const floatingContext = (game: Game, view: HumanPlayView, stances: Record<string, Stance>): string => {
  const force = view.ownForces.find(f => f.id === game.selectedForceId);
  const selected = game.selectedTerritoryId;
  const tab = force && game.centerTab === 'officer' ? 'officer' : 'territory';

  const tabToggle = force
    ? `<div class="sh-ctx-tabs">
        <button class="sh-tab ${tab === 'territory' ? 'on' : ''}" data-act="center-tab" data-id="territory">영지</button>
        <button class="sh-tab ${tab === 'officer' ? 'on' : ''}" data-act="center-tab" data-id="officer">👤 ${esc(commanderName(view.playerFactionId, force.commanderId))}</button>
      </div>`
    : '';

  if (tab === 'officer' && force) {
    const world = game.session?.world;
    const commander = commanderOf(view.playerFactionId, force.commanderId);
    const name = commanderName(view.playerFactionId, force.commanderId);
    const post = world?.appointments?.[force.id];
    const items = world ? officerDossier(world, view.playerFactionId, force.commanderId) : [];
    const appointHtml = world?.lives
      ? post
        ? `<div class="sh-appoint"><span><b>전선 사령관</b> · ${post.autonomy === 'full' ? '전권 위임' : '제한적 재량'} (R${post.sinceRound}~)</span>
            <button class="sh-mini-pill" data-act="appoint" data-force="${force.id}" data-id="">임명 거두기</button></div>`
        : `<div class="sh-appoint"><span>전선 사령관 위임</span>
            <span class="sh-domestic-btns">
              <button class="sh-mini-pill" data-act="appoint" data-force="${force.id}" data-id="limited">제한적 재량</button>
              <button class="sh-mini-pill" data-act="appoint" data-force="${force.id}" data-id="full">전권 위임</button>
            </span></div>`
      : '';
    const dossier = items.length > 0
      ? `<details class="sh-dossier"><summary>인물 기록 (${items.length})</summary><ul>${[...items].reverse().slice(0, 4).map(i => `<li>${esc(i.text)}</li>`).join('')}</ul></details>`
      : '';
    const perk = commanderPerkOf(force.commanderId, force.doctrine);
    return `<div class="sh-context">
      <div class="sh-ctx-head">
        <div class="sh-ctx-title">${portrait(view.playerFactionId, force.commanderId, name, 'sm')}
          <div><b>${esc(name)}</b> <small>${forceRole(force.id)} · ${num(force.strength)}명 · ${perk.glyph} ${esc(perk.name)}</small>
          <div class="sh-flavor">${esc(perk.summary)}${commander?.oneLine ? ` · “${esc(commander.oneLine)}”` : ''}</div></div>
        </div>
        <div class="sh-ctx-right">${tabToggle}<button class="sh-ctx-close" data-act="clear-selection" aria-label="닫기" title="지도로 돌아가기 (ESC)">✕</button></div>
      </div>
      ${appointHtml}
      ${dossier}
    </div>`;
  }

  if (!selected) return '';
  const t = view.territories.find(x => x.id === selected);
  if (!t) return '';
  const content = territoryContent(selected);
  const reports = view.enemyReports.filter(r => r.believedTerritoryId === selected);
  const empty = view.emptyTerritoryObservations.find(o => o.territoryId === selected);
  const world = game.session?.world;
  const depth = t.activeFront?.depth ?? 0;
  const effDefense = Math.round((world ? effectiveTerritoryDefense(world, selected) : t.defense) * 100);
  const fortLvl = world ? fortificationOf(world, selected) : 0;
  const sabotaged = world ? isSabotaged(world, selected) : false;
  const cpDots = t.controlPoints.map((p, i) => {
    const cls = t.activeFront ? (i < depth ? 'breached' : i === depth ? 'next' : '') : '';
    return `<span class="sh-cp ${cls}" title="${esc(p.name)}">${p.kind === 'castle' ? '城' : '◆'}</span>`;
  }).join('');
  const intel = reports.length > 0
    ? reports.map(r => {
      const owner = factionOfForce(view, r.forceId);
      return `${owner ? esc(factionName(owner)) : '적'} 약 <b>${num(r.estimatedStrength)}</b> (${freshnessName(r.freshness)})`;
    }).join(' · ')
    : empty
      ? `적 부대 미발견 (${freshnessName(empty.freshness)})`
      : t.ownerFactionId === view.playerFactionId
        ? ''
        : '적 정보 없음 · 정찰 시 전투 유리';

  let sabotageRow = '';
  if (world?.economy && t.ownerFactionId !== view.playerFactionId && !atPeace(world, view.playerFactionId, t.ownerFactionId)) {
    const borders = t.adjacentTerritoryIds.some(adj => world.territories[adj]?.ownerFactionId === view.playerFactionId);
    if (borders) {
      const gold = world.economy.factions[view.playerFactionId]?.gold ?? 0;
      const used = Boolean(world.economy.sabotagedThisRound?.includes(view.playerFactionId));
      const enemyUnrest = world.economy.territories[selected]?.unrest ?? 0;
      const pen = Math.round(SABOTAGE_DEFENSE_PENALTY * 100);
      const sabCost = sabotageCostFor(view.playerFactionId);
      sabotageRow = `<div class="sh-domestic">
        <span>${sabotaged ? `<em class="hot">🔥 공작 약화 중 (방어 -${pen}%)</em>` : '접경 적 영지'} · 민심 ${unrestWord(enemyUnrest)}</span>
        <span class="sh-domestic-btns">
          <button class="sh-mini-pill" data-act="sabotage" data-id="${selected}" ${used || gold < sabCost ? 'disabled' : ''} title="적 후방 민심 +${SABOTAGE_UNREST}, 2라운드 방어 -${pen}%, 병력 정찰">🕵 첩보 공작 ${sabCost}</button>
        </span>
      </div>`;
    }
  }

  const terMeta = GRAND_TERRAIN_META[terrainForTerritory(t.name, selected)];

  return `<div class="sh-context">
    <div class="sh-ctx-head">
      <div class="sh-ctx-title">
        ${emblem(t.ownerFactionId)}
        <div>
          <b>${esc(t.name.split(' · ').at(-1)!)}</b>
          <span class="stance-chip" style="--c:${STANCE_COLOR[stances[t.ownerFactionId] ?? 'neutral']}">${STANCE_NAME[stances[t.ownerFactionId] ?? 'neutral']}</span>
          <small>${esc(factionName(t.ownerFactionId))} · <span title="${esc(terMeta.effect)}">${terMeta.glyph}${terMeta.name}</span>${effDefense > 0 ? ` · 방어 +${effDefense}%` : ''}${fortLvl > 0 ? ` (축성 ${'▲'.repeat(fortLvl)})` : ''}${sabotaged ? ' · 🔥공작 약화' : ''}${content?.shortRole ? ` · ${esc(content.shortRole)}` : ''}</small>
        </div>
      </div>
      <div class="sh-ctx-right">
        <span class="sh-cps" title="거점 점령 진행 ${depth}/${t.controlPoints.length}">${cpDots}</span>
        ${tabToggle}
        <button class="sh-ctx-close" data-act="clear-selection" aria-label="닫기" title="지도로 돌아가기 (ESC)">✕</button>
      </div>
    </div>
    ${inlineDomestic(game, selected)}
    ${sabotageRow}
    ${intel ? `<div class="sh-intel">${intel}</div>` : ''}
  </div>`;
};

/** Single tactile floating action button (matching the Grand Battle card palette). */
const floatingOrderBtn = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], c: HumanLegalCommand): string => {
  const shortPlace = territoryName(view, c.targetTerritoryId).split(' · ').at(-1)!;
  const foe = view.enemyReports.filter(r => r.believedTerritoryId === c.targetTerritoryId).reduce((a, r) => a + r.estimatedStrength, 0);
  let sub = `명령 ${commandCost(c)}`;
  if (c.kind === 'ATTACK') {
    const pincer = game.session ? pincerSupport(game.session.world, c.forceId, c.targetTerritoryId) : false;
    const pincerTag = pincer ? ` · ⚡협공 +${Math.round(PINCER_ATTACK_BONUS * 100)}%` : '';
    sub = `${foe ? `적 ~${num(foe)}` : '미정찰'}${pincerTag} · 명령 ${commandCost(c)}`;
  }
  else if (c.kind === 'REST') sub = `병력 +10% · 명령 ${commandCost(c)}`;
  else if (c.kind === 'RECRUIT' && game.session && game.scenarioId === 'western_campaign') {
    const cand = listWesternRecruitmentCandidates(buildWesternRecruitmentView(game.session.world, view.playerFactionId))
      .find(x => x.forceId === c.forceId && x.targetTerritoryId === c.targetTerritoryId && x.mode === c.recruitmentMode);
    if (cand) sub = `${num(cand.strengthBefore)}→${num(cand.strengthAfter)} · 명령 ${commandCost(c)}`;
  }
  const glyph = KIND_GLYPH[c.kind] ?? '•';
  return `<button class="sh-act kind-${c.kind.toLowerCase()}" data-act="order" data-index="${legal.indexOf(c)}" data-hover-territory="${c.targetTerritoryId}">
    <span class="sha-top"><i class="sha-glyph">${glyph}</i><b>${commandName(c)}</b></span>
    <span class="sha-place">${esc(shortPlace)}</span>
    <small>${sub}</small>
  </button>`;
};

/** Floating bottom-center dock: appears ONLY when a territory/force/recruitment is active! */
const floatingBottom = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[], stances: Record<string, Stance>): string => {
  if (view.defeatReason) {
    return `<div class="sh-bottom"><div class="sh-whisper bad">캠페인 종료 · ${view.defeatReason === 'no_forces' ? '지휘할 부대를 잃었습니다.' : '영지와 전선을 모두 잃었습니다.'}</div></div>`;
  }
  if (!game.selectedTerritoryId && !game.selectedForceId && !game.recruitingForceId) {
    return '';
  }

  // Recreate mode
  if (game.recruitingForceId) {
    const options = legal.filter(c => c.kind === 'RECRUIT' && c.recruitmentMode === 'recreate' && c.forceId === game.recruitingForceId);
    return `<div class="sh-bottom">
      <div class="sh-actions">
        ${options.map(c => floatingOrderBtn(game, view, legal, c)).join('')}
        <button class="sh-act kind-neutral" data-act="recruit" data-id=""><span class="sha-top"><b>취소</b></span><small>돌아가기</small></button>
      </div>
    </div>`;
  }

  const contextHtml = floatingContext(game, view, stances);
  const force = view.ownForces.find(f => f.id === game.selectedForceId);

  if (!force) {
    return `<div class="sh-bottom">${contextHtml}</div>`;
  }

  const mine = legal.filter(c => c.forceId === force.id).sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9));
  const eco = game.session?.world.economy;
  const gold = eco?.factions[view.playerFactionId]?.gold ?? 0;
  const food = eco?.factions[view.playerFactionId]?.food ?? 0;
  const rationed = Boolean(eco?.rationedForces?.includes(force.id));
  const offer = eco ? reinforcement(game.session!.world, force.id) : null;
  const merc = eco ? mercenaries(game.session!.world, force.id) : null;

  const rationCost = game.session ? rationCostFor(view.playerFactionId, game.session.world) : 150;
  const upkeepBtns = [
    offer ? `<button class="sh-act kind-upkeep" data-act="reinforce" data-id="${force.id}" ${gold < offer.cost ? 'disabled' : ''}><span class="sha-top"><i class="sha-glyph">➕</i><b>보충</b></span><span class="sha-place">+${num(offer.men)}명</span><small>금 ${offer.cost}</small></button>` : '',
    eco && force.status === 'ready'
      ? rationed
        ? `<button class="sh-act kind-upkeep" disabled><span class="sha-top"><i class="sha-glyph">🍖</i><b>특식 완료</b></span><span class="sha-place">전투력 +10%</span><small>적용 중</small></button>`
        : `<button class="sh-act kind-upkeep" data-act="ration" data-id="${force.id}" ${food < rationCost ? 'disabled' : ''}><span class="sha-top"><i class="sha-glyph">🍖</i><b>특식</b></span><span class="sha-place">전투력 +10%</span><small>식량 ${rationCost}</small></button>`
      : '',
    merc ? `<button class="sh-act kind-upkeep" data-act="hire" data-id="${force.id}" ${gold < merc.cost ? 'disabled' : ''}><span class="sha-top"><i class="sha-glyph">💰</i><b>용병</b></span><span class="sha-place">+${num(merc.men)}명</span><small>금 ${merc.cost}</small></button>` : '',
  ].filter(Boolean);

  const target = game.selectedTerritoryId;
  const viewingTerritory = game.centerTab !== 'officer' && Boolean(target);
  const standingHere = Boolean(target && force.territoryId === target);
  const atTarget = target ? mine.filter(c => c.targetTerritoryId === target) : [];
  const marchAndRetreat = mine.filter(c => c.kind === 'ATTACK' || c.kind === 'REDEPLOY' || c.kind === 'WITHDRAW');
  const scoutAndRest = mine.filter(c => c.kind === 'SCOUT' || c.kind === 'REST' || c.kind === 'RECRUIT');

  // Build ordered list of buttons (march/retreat first, then scout/rest/upkeep).
  // Show everything upfront unless there are more than MAX_VISIBLE buttons!
  const MAX_VISIBLE = 6;
  let allBtns: string[] = [];

  if (viewingTerritory && !standingHere) {
    if (atTarget.length > 0) {
      allBtns = atTarget.map(c => floatingOrderBtn(game, view, legal, c));
    }
  } else {
    allBtns = [
      ...marchAndRetreat.map(c => floatingOrderBtn(game, view, legal, c)),
      ...scoutAndRest.map(c => floatingOrderBtn(game, view, legal, c)),
      ...upkeepBtns,
    ];
  }

  const visibleBtns = allBtns.slice(0, MAX_VISIBLE);
  const overflowBtns = allBtns.slice(MAX_VISIBLE);

  const post = game.session?.world.appointments?.[force.id];
  const delegatedPill = post
    ? `<div class="sh-delegated-pill">🤖 전선 사령관 위임 중 (${post.autonomy === 'full' ? '전권' : '재량'}) · 턴 종료 시 자동 행동</div>`
    : '';

  const overflowHtml = overflowBtns.length > 0
    ? `<details class="sh-more"><summary>더 보기 (+${overflowBtns.length})</summary><div class="sh-actions sh-actions-sub">${overflowBtns.join('')}</div></details>`
    : '';

  const actionRow = visibleBtns.length > 0
    ? `<div class="sh-actions">${visibleBtns.join('')}</div>`
    : '';

  return `<div class="sh-bottom">
    ${delegatedPill}
    ${contextHtml}
    ${actionRow}
    ${overflowHtml}
  </div>`;
};

/** Floating bottom-right primary End Turn button. */
const floatingEndTurn = (game: Game, view: HumanPlayView, legal: HumanLegalCommand[]): string => {
  const idle = view.ownForces.filter(f => legal.some(c => c.forceId === f.id)).length;
  const done = legal.length === 0;
  return `<div class="sh-end-turn-wrap">
    <button class="sh-end-turn ${done ? 'ready-end' : ''}" data-act="end-turn" ${view.winnerFactionId || view.defeatReason || game.battleLocked ? 'disabled' : ''}>
      <b>턴 종료</b>
      <small>${done ? '모든 명령 완료' : `명령 ${view.commandBudget} · 대기 ${idle}`}</small>
      <span class="sh-end-pips">${pips(view.commandBudget, view.maxCommandBudget)}</span>
    </button>
  </div>`;
};

/** Subtle bottom-left NPC commander whisper (only shown when tutorial & selection docks are idle). */
const commanderWhisperHtml = (game: Game, view: HumanPlayView): string => {
  if (!game.session || game.tutorialStep !== null || game.modal) return '';
  if (game.showForcesDock || game.selectedTerritoryId || game.selectedForceId || game.recruitingForceId) return '';
  if (game.whisperDismissedRound === view.round) return '';
  const w = commanderWhisper(game.session.world, view.playerFactionId);
  if (!w) return '';
  const pic = w.commanderId ? portrait(view.playerFactionId, w.commanderId, w.speakerName, 'sm') : '';
  return `<aside class="sh-whisper-card tone-${w.tone}" aria-label="지휘관 조언">
    ${pic ? `<div class="sh-whisper-pic">${pic}</div>` : ''}
    <div class="sh-whisper-body">
      <div class="sh-whisper-meta"><b>${esc(w.speakerName)}</b> · <span>${esc(w.speakerRole)}</span></div>
      <p class="sh-whisper-text">“${esc(w.text)}”</p>
    </div>
    <button class="sh-whisper-close" data-act="whisper-dismiss" aria-label="조언 닫기" title="이번 라운드 조언 숨기기">✕</button>
  </aside>`;
};

export const strategyFrame = (game: Game): Frame => {
  const view = game.view;
  const legal = game.legal;
  const stances = stancesOf(game, view);
  const tutHtml = tutorialOverlayHtml(game);
  const whisperHtml = tutHtml ? '' : commanderWhisperHtml(game, view);
  const hud = `<div class="sh-overlay">
    <header class="sh-top">${topBar(game)}</header>
    ${floatingForces(game, view, legal, stances)}
    ${tutHtml}
    ${whisperHtml}
    ${floatingBottom(game, view, legal, stances)}
    ${floatingEndTurn(game, view, legal)}
  </div>`;
  const modal = modalOverlay(game) ?? '';
  return {
    screen: 'strategy',
    top: null,
    stage: mapStage(game),
    panel: { center: '' },
    overlay: `${hud}${modal}`,
  };
};
