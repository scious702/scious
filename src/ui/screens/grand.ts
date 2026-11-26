// Ultra-Simple Slay-the-Spire Floating Overlay HUD for 3-Unit Deployment & Staying Power.
import {
  BATTLE_TIER_META,
  DEPLOY_CARDS,
  DEPLOY_COST,
  DEPLOY_META,
  GRAND_TERRAINS,
  GRAND_TERRAIN_META,
  HOLD_CMD_BONUS,
  MAX_CMD,
  STALL_TRIGGER_SEC,
  availableBattleFormations,
  canDeployCard,
  cardCooldownRemaining,
  enemyPreferenceText,
  formationMatchup,
  getBattleFormationMeta,
  isCardReady,
  type BattleDifficultyTier,
  type DeployCardId,
  type FormationShape,
} from '../../arena/grand-battle.ts';
import {
  COMBAT_TUTORIAL_GUIDES,
  isScriptedDrillStep,
  isTutorialActionAllowed,
} from '../../arena/combat-tutorial.ts';
import { ABILITIES, ENEMY_PRESETS, TAG_NAME, type AbilityId } from '../../arena/roster.ts';
import { battleBanterFor } from '../../regional/story-cast.ts';
import type { GrandController } from '../grand-controller.ts';
import { drawGrandStage, grandStage } from '../grand-stage.ts';
import type { Frame } from '../layout.ts';
import { isSfxMuted } from '../sfx.ts';
import { esc, num } from '../text.ts';

const CARD_KEY: Record<DeployCardId, string> = { infantry: '1', archer: '2', cavalry: '3' };

const STAFF_PERK_TEXT: Partial<Record<AbilityId, string>> = {
  shield_wall: '🛡 보병 방패벽 +1.2초',
  intercept: '🏹 궁병 사격 +1.2초',
  frontal_push: '🐎 기병 돌파 피해 +18%',
  predict: '🔍 참모 적중률 +8%',
  orderly_retreat: '↩ 아군 피해 -15%',
};

const STAFF_BOOST_CARD: Partial<Record<AbilityId, DeployCardId>> = {
  shield_wall: 'infantry',
  intercept: 'archer',
  frontal_push: 'cavalry',
};

export const drawGrandView = (ctrl: GrandController): void => {
  drawGrandStage(ctrl.battle, ctrl.phase, ctrl.phaseStartedAt, ctrl.frozenTime);
};

const cardAxisClass = (id: DeployCardId): string =>
  id === 'infantry' ? 'axis-phalanx' : id === 'archer' ? 'axis-skirmish' : 'axis-assault';

/** Minimal Spectral Force-style dot-matrix SVG showing the formation geometry (facing right; flip for enemy). */
const formationDiagramSvg = (shape: FormationShape, accent: string, mini = false, flip = false): string => {
  const dots: Array<[number, number, boolean?]> = shape === 'wedge'
    ? [[5, 4], [5, 18], [11, 7], [11, 15], [17, 9], [17, 13], [23, 11, true]]
    : shape === 'wings'
      ? [[22, 4], [22, 18], [16, 7], [16, 15], [10, 9], [10, 13], [6, 11, true]]
      : shape === 'ring'
        ? [[14, 3], [21, 6], [23, 11], [21, 16], [14, 19], [7, 16], [5, 11], [7, 6], [14, 11, true]]
        : [[9, 4], [9, 11], [9, 18], [19, 4], [19, 11, true], [19, 18]];
  const circles = dots
    .map(([cx, cy, hi]) => `<circle cx="${cx}" cy="${cy}" r="${hi ? 2.5 : 1.9}" fill="${hi ? '#ffe066' : accent}"/>`)
    .join('');
  const w = mini ? 18 : 28;
  const h = mini ? 14 : 22;
  const cls = `gh-form-svg${mini ? ' mini' : ''}${flip ? ' flip' : ''}`;
  return `<svg class="${cls}" viewBox="0 0 28 22" width="${w}" height="${h}" aria-hidden="true">${circles}</svg>`;
};

export const grandFrame = (ctrl: GrandController): Frame => {
  const b = ctrl.battle;
  const camp = ctrl.campaign;
  const reb = ctrl.rebellion;
  const pPct = Math.round((b.playerMen / Math.max(1, b.playerMax)) * 100);
  const ePct = Math.round((b.enemyMen / Math.max(1, b.enemyMax)) * 100);
  const tugPct = Math.round(50 + b.front * 0.45);
  const intel = b.scouted
    ? `사전 정찰 완료 · ${enemyPreferenceText(b.presetId)} (참모 정확도 상승)`
    : '미정찰 · 적 지휘관 성향 미확인 (전략 맵에서 정찰 후 공격하면 유리합니다)';
  const selectedStaff = ctrl.availableStaff.find(c => c.id === b.formation.staffId);
  const staffPerk = selectedStaff ? STAFF_PERK_TEXT[selectedStaff.ability] : undefined;
  const boostedCard = selectedStaff ? STAFF_BOOST_CARD[selectedStaff.ability] : undefined;

  const tut = ctrl.tutorial;
  const tutGuide = tut ? COMBAT_TUTORIAL_GUIDES[tut.step] : null;
  const tutDrillLocked = Boolean(tut && isScriptedDrillStep(tut.step));

  const pFormMeta = getBattleFormationMeta(b.playerFormationId);
  const eFormMeta = getBattleFormationMeta(b.enemyFormationId);
  const showEnemyForm = b.scouted || ctrl.phase !== 'split_standoff';
  const allyFormTag = `<span class="gh-top-form ally ${showEnemyForm && b.formationMatchup === 'advantage' ? 'is-good' : showEnemyForm && b.formationMatchup === 'disadvantage' ? 'is-bad' : ''}" title="아군 진형: ${esc(pFormMeta.name)} (${esc(pFormMeta.hanja)}) — ${esc(pFormMeta.summary)}">
    ${formationDiagramSvg(pFormMeta.shape, pFormMeta.accentColor, true)}
    <span>${esc(pFormMeta.name)}</span>
    ${showEnemyForm && b.formationMatchup === 'advantage' ? '<em class="mu good">우세</em>' : showEnemyForm && b.formationMatchup === 'disadvantage' ? '<em class="mu bad">불리</em>' : ''}
  </span>`;
  const enemyFormTag = showEnemyForm
    ? `<span class="gh-top-form enemy ${b.formationMatchup === 'disadvantage' ? 'is-good' : b.formationMatchup === 'advantage' ? 'is-bad' : ''}" title="적 진형: ${esc(eFormMeta.name)} (${esc(eFormMeta.hanja)}) — ${esc(eFormMeta.summary)}">
        <span>${esc(eFormMeta.name)}</span>
        ${formationDiagramSvg(eFormMeta.shape, eFormMeta.accentColor, true, true)}
      </span>`
    : `<span class="gh-top-form enemy is-hidden" title="미정찰 상태 — 개전 후 적 진형이 드러납니다"><span>? 미확인</span></span>`;

  // Floating Top Tug-of-War Bar (1 crisp line!)
  const exitControl = camp
    ? `<span class="gh-exit">${camp.setup.role === 'attacker' ? '공격전' : '방어전'}</span>`
    : reb
      ? `<span class="gh-exit">🔥 반란 진압전</span>`
      : tut
        ? `<button class="gh-exit" data-act="grand-close">${tut.fromCampaign ? '건너뛰고 지도로' : '훈련 나가기'}</button>`
        : `<button class="gh-exit" data-act="grand-close">나가기</button>`;
  const topHud = `<div class="gh-top">
    <div class="gh-side ally">
      <b>${esc(b.playerName)}</b>
      ${allyFormTag}
      <span class="gh-num">${num(b.playerMen)}</span>
    </div>
    <div class="gh-tug" title="전선 밀림 상태">
      <div class="gh-tug-track">
        <i class="gh-tug-ally" style="width:${tugPct}%"></i>
        <b class="gh-tug-pin" style="left:${tugPct}%">⚔</b>
      </div>
      <div class="gh-tug-sub">
        <span>아군 ${pPct}%</span>
        <span class="gh-rps-mini">${GRAND_TERRAIN_META[b.terrainId].glyph} ${esc(GRAND_TERRAIN_META[b.terrainId].name)} (${esc(GRAND_TERRAIN_META[b.terrainId].effect)})</span>
        <span>적 ${ePct}%</span>
      </div>
    </div>
    <div class="gh-side enemy">
      <span class="gh-num">${num(b.enemyMen)}</span>
      ${enemyFormTag}
      <b>${esc(b.enemyName)}</b>
    </div>
    <button class="gh-exit sfx-btn" data-act="toggle-sfx" title="효과음 켜기/끄기" aria-label="효과음 켜기/끄기">${isSfxMuted() ? '🔇' : '🔊'}</button>
    ${exitControl}
  </div>`;

  // Unobtrusive top-center Combat Tutorial Coach Strip (never blocks center battlefield or bottom hand)
  const tutBanner = tut && tutGuide && ctrl.phase !== 'result'
    ? `<div class="gh-tut-strip ${ctrl.phase === 'decision' && tutDrillLocked ? 'is-action' : ''}" role="status">
        ${tut.coachPortraitSrc ? `<img class="gh-tut-pic" src="${tut.coachPortraitSrc}" alt="${esc(tut.coachName)}" referrerPolicy="no-referrer"/>` : ''}
        <div class="gh-tut-copy">
          <div class="gh-tut-meta"><span>${esc(tutGuide.kicker)}</span> · <b>${esc(tut.coachName)}</b></div>
          <p class="gh-tut-line">${esc(
            ctrl.phase === 'clash' && tutDrillLocked
              ? `잠시 뒤 ${tutGuide.kicker} 결단이 열립니다 — 전선과 적의 움직임을 지켜보십시오.`
              : tutGuide.line,
          )}</p>
          <small class="gh-tut-hint">${esc(
            ctrl.phase === 'clash' && tutDrillLocked
              ? '훈련 결단이 열리면 추천 카드를 눌러 상성을 체험합니다.'
              : tutGuide.hint,
          )}</small>
        </div>
      </div>`
    : '';

  let bottomHud = '';

  if (ctrl.phase === 'split_standoff') {
    const staffOptions = ctrl.availableStaff
      .map(c => `<option value="${c.id}" ${b.formation.staffId === c.id ? 'selected' : ''}>${esc(c.name)}(${c.tags.map(t => TAG_NAME[t]).join('·')})</option>`)
      .join('');
    const pTags = [
      camp?.setup.playerPincerSupport ? '협공' : '',
      camp?.setup.playerAllySupport ? '동맹지원' : '',
      camp?.setup.playerTraitBonusLabel ?? '',
      camp?.setup.playerCommanderPerkLabel ?? '',
    ].filter(Boolean);
    const eTags = [
      camp?.setup.enemyPincerSupport ? '협공' : '',
      camp?.setup.enemyAllySupport ? '동맹지원' : '',
      camp?.setup.enemyTraitBonusLabel ?? '',
      camp?.setup.enemyCommanderPerkLabel ?? '',
    ].filter(Boolean);
    const bonusTags: string[] = [];
    if (b.playerBonus > 0) bonusTags.push(`아군 보정 +${Math.round(b.playerBonus * 100)}%${pTags.length ? `(${pTags.join('·')})` : ''}`);
    else if (camp?.setup.playerTraitBonusLabel) bonusTags.push(`아군 특성 ${camp.setup.playerTraitBonusLabel}`);
    if (b.enemyBonus > 0) bonusTags.push(`적 보정 +${Math.round(b.enemyBonus * 100)}%${eTags.length ? `(${eTags.join('·')})` : ''}`);
    else if (camp?.setup.enemyTraitBonusLabel) bonusTags.push(`적 특성 ${camp.setup.enemyTraitBonusLabel}`);
    if (camp?.setup.territorySabotaged) bonusTags.push('🔥 첩보 공작 약화');
    if (camp?.setup.territoryDeveloped) bonusTags.push(`🏛 영지 발전 ${camp.setup.territoryDeveloped}단계`);
    if (camp?.setup.territoryFortified) bonusTags.push(`🛡 성벽 축성 ${camp.setup.territoryFortified}단계`);
    const tierMeta = BATTLE_TIER_META[b.enemyTier];
    const tierReasonsText = b.enemyTierReasons.length ? ` (${b.enemyTierReasons.join(' · ')})` : '';
    const tierTooltip = `${tierMeta.label}${tierReasonsText} — ${tierMeta.summary}`;
    const tierBadge = `<span class="gh-tier-badge tier-${b.enemyTier}" title="${esc(tierTooltip)}">${esc(tierMeta.shortLabel)}</span>`;
    const bonusText = bonusTags.length ? ` · ${bonusTags.join(' · ')}` : '';
    const terMeta = GRAND_TERRAIN_META[b.terrainId];
    const delegateBtns = camp?.delegate
      ? `<button class="gh-pill-btn" data-act="grand-handover" data-id="limited" title="지휘관에게 전투를 맡기고 전령 보고를 받습니다">장군에게 위임</button>`
      : '';
    const perkBadge = selectedStaff && staffPerk
      ? `<span class="gh-syn-pill" title="${esc(ABILITIES[selectedStaff.ability].name)}">${esc(staffPerk)}</span>`
      : '';
    const pFormMeta = getBattleFormationMeta(b.playerFormationId);
    const eFormMeta = getBattleFormationMeta(b.enemyFormationId);
    const banter = camp && !tut
      ? battleBanterFor(
          camp.setup.playerFactionId,
          b.forceCommanderName,
          camp.setup.enemyFactionId,
          b.enemyCommanderName || b.enemyName,
          b.seed,
        )
      : null;
    const banterHtml = banter
      ? `<div class="gh-banter">
          ${banter.tag ? `<span class="gh-banter-tag">🔥 ${esc(banter.tag)}</span>` : ''}
          <div class="gh-banter-row">
            <div class="gh-banter-side ally">
              ${b.playerPortraitSrc ? `<img class="gh-banter-pic" src="${b.playerPortraitSrc}" alt="${esc(banter.allySpeaker)}"/>` : ''}
              <div><b>${esc(banter.allySpeaker)}</b><p>“${esc(banter.allyLine)}”</p></div>
            </div>
            <div class="gh-banter-side enemy">
              <div><b>${esc(banter.enemySpeaker)}</b><p>“${esc(banter.enemyLine)}”</p></div>
              ${b.enemyPortraitSrc ? `<img class="gh-banter-pic" src="${b.enemyPortraitSrc}" alt="${esc(banter.enemySpeaker)}"/>` : ''}
            </div>
          </div>
        </div>`
      : '';
    const formations = availableBattleFormations(b.forceCommanderId, b.playerFactionId);
    const formationPicker = !tut
      ? `<div class="gh-form-panel">
          <div class="gh-form-head">
            <span class="gh-form-title">⚔ 개전 진형 지정 <small>선택 시 대치 대형이 즉시 바뀝니다</small></span>
            <span class="gh-form-enemy">${b.scouted
              ? `적 진형: <b>${esc(eFormMeta.name)}</b> (${esc(eFormMeta.roleTag)})`
              : '적 진형: <b>미확인</b> (전략 지도 정찰 시 공개)'}</span>
          </div>
          <div class="gh-form-grid">
            ${formations.map(f => {
              const active = f.id === b.playerFormationId;
              const mu = b.scouted ? formationMatchup(f.id, b.enemyFormationId) : 'neutral';
              const muTag = b.scouted
                ? (mu === 'advantage'
                  ? '<span class="gh-form-mu good">우세</span>'
                  : mu === 'disadvantage'
                    ? '<span class="gh-form-mu bad">불리</span>'
                    : '<span class="gh-form-mu even">호각</span>')
                : '';
              const specTag = f.specialty ? `<span class="gh-form-spec">★ ${esc(f.specialty.label)}</span>` : '';
              return `<button class="gh-form-btn ${active ? 'active' : ''}" data-act="grand-formation" data-id="${esc(f.id)}" title="${esc(f.summary)}" style="--form-accent:${f.accentColor}">
                ${formationDiagramSvg(f.shape, f.accentColor)}
                <span class="gh-form-copy">
                  <b>${esc(f.name)} <small>${esc(f.hanja)}</small>${specTag}</b>
                  <em>${esc(f.roleTag)}</em>
                </span>
                ${muTag}
              </button>`;
            }).join('')}
          </div>
          <div class="gh-form-foot">${esc(pFormMeta.name)} · ${esc(pFormMeta.summary)}</div>
        </div>`
      : '';
    bottomHud = `<div class="gh-bottom gh-setup">
      ${banterHtml}
      ${formationPicker}
      <div class="gh-setup-bar">
        <label>참모 <select data-change="grand-staff">
          <option value="">없음</option>
          ${staffOptions}
        </select></label>
        ${perkBadge}
        ${camp
          ? `${tierBadge}<span class="gh-pill-btn" title="${esc(terMeta.effect)}">${terMeta.glyph} ${esc(terMeta.name)}</span><span class="gh-pill-btn">${b.scouted ? '🔍 정찰 완료' : '🌫 미정찰'}</span>${delegateBtns}`
          : reb
            ? `${tierBadge}<span class="gh-pill-btn" title="${esc(terMeta.effect)}">${terMeta.glyph} ${esc(terMeta.name)} (${esc(terMeta.effect)})</span><span class="gh-pill-btn">🔥 ${esc(reb.territoryName)} 반란 진압</span>`
            : tut
              ? `<span class="gh-pill-btn" title="${esc(terMeta.effect)}">${terMeta.glyph} ${esc(terMeta.name)} (${esc(terMeta.effect)})</span><span class="gh-pill-btn">🔥 개전 프롤로그 · 내부 반란 진압</span>`
              : `<label>난이도 <select data-change="grand-tier">${([1, 2, 3] as BattleDifficultyTier[]).map(t => `<option value="${t}" ${t === ctrl.enemyTier ? 'selected' : ''}>${esc(BATTLE_TIER_META[t].label)}</option>`).join('')}</select></label>
                 <label>지형 <select data-change="grand-terrain">${GRAND_TERRAINS.map(id => `<option value="${id}" ${id === ctrl.terrainId ? 'selected' : ''}>${GRAND_TERRAIN_META[id].glyph} ${esc(GRAND_TERRAIN_META[id].name)}</option>`).join('')}</select></label>
                 <label>상대 <select data-change="grand-preset">${ENEMY_PRESETS.map(p => `<option value="${p.id}" ${p.id === ctrl.presetId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
                 <button class="gh-pill-btn" data-act="grand-toggle-scout">${ctrl.scouted ? '사전조사 ON' : '미조사'}</button>`}
        <button class="primary gh-start-btn ${tut?.step === 'standoff' ? 'tut-target' : ''}" data-act="grand-start" title="단축키: Space">⚔ 전투 개시! <kbd class="gh-key">Space</kbd></button>
      </div>
      <div class="gh-intel-line">${esc(intel)}${esc(bonusText)}${!tut ? ` · ${esc(tierMeta.summary)}` : ''}</div>
    </div>`;
  } else if (ctrl.phase === 'decision') {
    const ch = b.chatter[ctrl.chatterIndex % Math.max(1, b.chatter.length)];
    const dots = b.chatter.map((_, i) => `<i class="${i === ctrl.chatterIndex ? 'on' : ''}"></i>`).join('');
    const pCmd = Math.floor(b.playerCmd);
    const eCmd = Math.floor(b.enemyCmd);

    const cardsHtml = DEPLOY_CARDS.map(id => {
      const m = DEPLOY_META[id];
      const cost = DEPLOY_COST[id];
      const readyCd = isCardReady(b, 'player', id);
      const allowedByTut = isTutorialActionAllowed(tut, 'decision', id);
      const canUse = canDeployCard(b, 'player', id) && allowedByTut;
      const isTutTarget = Boolean(tutDrillLocked && tutGuide?.requiredAction === id);
      const cd = cardCooldownRemaining(b, 'player', id);
      const upgraded = boostedCard === id;
      const badge = isTutTarget
        ? `★ 추천 · ⚡${cost}`
        : !allowedByTut
          ? '훈련 대기'
          : !readyCd ? `재보충 ${cd}초` : pCmd < cost ? `기세 ${cost} 필요` : (upgraded ? `⚡${cost} +` : `⚡${cost}`);
      return `<button class="gh-card ${cardAxisClass(id)} ${upgraded ? 'upgraded' : ''} ${isTutTarget ? 'tut-target' : ''} ${canUse ? '' : 'used'}" data-press="grand-card" data-id="${id}" title="${esc(m.name)} — ${esc(m.role)} (단축키 ${CARD_KEY[id]})" ${canUse ? '' : 'disabled'}>
        <kbd class="gh-key corner">${CARD_KEY[id]}</kbd>
        <span class="ghc-beats">${badge}</span>
        <span class="ghc-art">${m.glyph}</span>
        <strong class="ghc-name">${esc(m.name)}${upgraded ? '+' : ''}</strong>
        <small class="ghc-role">${esc(m.role)}</small>
      </button>`;
    }).join('');

    const cmdBar = `<div class="gh-cmd-bar" title="지휘 기세는 시간이 지나거나 전선을 유지하면 차오릅니다. 적의 기세도 확인해 반격을 예측하세요.">
      <span class="gh-cmd-side ally">⚡ 아군 기세 <b>${pCmd}</b>/${MAX_CMD}<i class="gh-cmd-track"><em style="width:${Math.round(pCmd)}%"></i></i></span>
      <span class="gh-cmd-rps">🛡&gt;🐎&gt;🏹&gt;🛡</span>
      <span class="gh-cmd-side enemy"><i class="gh-cmd-track"><em style="width:${Math.round(eCmd)}%"></i></i><b>${eCmd}</b> 적 기세</span>
    </div>`;

    const keepAllowed = isTutorialActionAllowed(tut, 'decision', 'none');
    const keepTarget = Boolean(tutDrillLocked && tutGuide?.requiredAction === 'none');

    bottomHud = `<div class="gh-bottom gh-decision-wrap">
      ${cmdBar}
      <div class="gh-decision">
        <div class="gh-tent tone-${ch?.tone ?? 'info'}">
          <div class="gh-tent-avatar">⚑</div>
          <div class="gh-tent-body">
            <div class="gh-tent-head">
              <b>${esc(ch?.speaker ?? '지휘부')} <small>${esc(ch?.role ?? '')}</small></b>
              <span class="gh-dots">${dots}</span>
            </div>
            <p class="gh-tent-line">${esc(ch?.text ?? '투입할 병사를 골라 주십시오.')}</p>
          </div>
        </div>

        <div class="gh-hand">${cardsHtml}</div>

        <div class="gh-side-btns">
          <button class="gh-action-btn keep ${keepTarget ? 'tut-target' : ''}" data-press="grand-keep" title="단축키: Space" ${keepAllowed ? '' : 'disabled'}>
            <b>${keepTarget ? '★ ' : ''}⚔ 전선 유지 <kbd class="gh-key">Space</kbd></b>
            <small>기세 +${HOLD_CMD_BONUS} 확보 · 반격 대기</small>
          </button>
        </div>
      </div>
    </div>`;
  } else if (ctrl.phase === 'clash' || ctrl.phase === 'charge') {
    const badges: string[] = [];
    if (b.clashSec < b.playerShieldUntil) badges.push('<span class="gh-buff" style="border-color:#4f92e0">🛡 아군 방패벽</span>');
    if (b.clashSec < b.playerArchersUntil) {
      const rem = Math.max(0, Math.ceil(b.playerArchersUntil - b.clashSec));
      badges.push(`<span class="gh-buff" style="border-color:#57b87a">🏹 아군 궁병 (${rem}초)</span>`);
    }
    if (b.playerCavalryState === 'charging') badges.push('<span class="gh-buff" style="border-color:#e05a4f">🐎 아군 기병 돌격!</span>');
    if (b.playerCavalryState === 'routed') badges.push('<span class="gh-buff" style="border-color:#e07a6a">💥 아군 기병 격퇴!</span>');
    if (b.clashSec < b.enemyShieldUntil) badges.push('<span class="gh-buff enemy-buff" style="border-color:#f07e75">🛡 적 방패벽 (궁병 유효!)</span>');
    if (b.clashSec < b.enemyArchersUntil) badges.push('<span class="gh-buff enemy-buff" style="border-color:#ffca28">🏹 적 궁병 사격 (기병 유효!)</span>');
    if (b.enemyCavalryState === 'charging') badges.push('<span class="gh-buff enemy-buff" style="border-color:#ff5252">🐎 적 기병 돌격! (보병으로 막아라!)</span>');
    if (b.enemyCavalryState === 'routed') badges.push('<span class="gh-buff" style="border-color:#ffe066">🛡 적 기병 패퇴!</span>');
    if (b.enemyLastStand) badges.push('<span class="gh-buff enemy-buff" style="border-color:#ff7b47">🔥 적 결사 항전 (기세 가속)</span>');

    let telegraphHtml = '';
    if (ctrl.phase === 'clash' && b.enemyTelegraph) {
      const tg = b.enemyTelegraph;
      const total = Math.max(0.1, tg.resolvesAt - tg.startedAt);
      const rem = Math.max(0, tg.resolvesAt - b.clashSec);
      const pct = Math.max(0, Math.min(100, Math.round((rem / total) * 100)));
      const counterHint = tg.shownCard === 'cavalry'
        ? '지금 🛡 보병(1)!'
        : tg.shownCard === 'infantry'
          ? '🏹 궁병(2) 관통!'
          : '🐎 기병(3) 돌격!';
      const label = tg.masked
        ? `🌫 미정찰 적 기습 준비! (${rem.toFixed(1)}초 · 전략 지도 정찰 시 병종 확인)`
        : tg.isFeint && tg.feintDetected
          ? `👁 양동 기색! ${DEPLOY_META[tg.shownCard].glyph} ${DEPLOY_META[tg.shownCard].name} 위장 중 — 실제 기습 주의! (${rem.toFixed(1)}초)`
          : `${DEPLOY_META[tg.shownCard].glyph} 적 ${DEPLOY_META[tg.shownCard].name} 투입 임박! (${rem.toFixed(1)}초 · ${counterHint})`;
      const cls = tg.masked ? 'is-masked' : tg.isFeint && tg.feintDetected ? 'is-feint' : '';
      telegraphHtml = `<div class="gh-telegraph ${cls}" role="status">
        <div class="gh-telegraph-text">${esc(label)}</div>
        <div class="gh-telegraph-bar"><i style="width:${pct}%"></i></div>
      </div>`;
    }

    const stallHtml = ctrl.phase === 'clash' && !tutDrillLocked && b.playerStallSec >= STALL_TRIGGER_SEC * 0.72
      ? `<div class="gh-stall-warn" role="status">⚠ 기세 포화 · 기다리면 전선이 밀리고 적 기세가 빨라집니다! 선공을 거십시오.</div>`
      : '';

    const banner = b.clashSec < b.liveBannerUntil && b.liveBanner
      ? `<div class="gh-live-banner tone-${b.liveBannerTone}">${esc(b.liveBanner)}</div>`
      : '';

    const pCmd = Math.floor(b.playerCmd);
    const eCmd = Math.floor(b.enemyCmd);
    const pFormName = getBattleFormationMeta(b.playerFormationId).name;
    const eFormName = getBattleFormationMeta(b.enemyFormationId).name;
    const muLabel = b.formationMatchup === 'advantage' ? '우세' : b.formationMatchup === 'disadvantage' ? '불리' : '호각';
    const formChip = !tut ? `${pFormName} vs ${eFormName}(${muLabel}) · ` : '';
    const cmdBar = ctrl.phase === 'clash'
      ? `<div class="gh-cmd-bar">
          <span class="gh-cmd-side ally">⚡ 기세 <b>${pCmd}</b>/${MAX_CMD}<i class="gh-cmd-track"><em style="width:${Math.round(pCmd)}%"></i></i></span>
          <span class="gh-cmd-rps">${esc(formChip)}${BATTLE_TIER_META[b.enemyTier].shortLabel} · 🛡&gt;🐎&gt;🏹&gt;🛡</span>
          <span class="gh-cmd-side enemy"><i class="gh-cmd-track"><em style="width:${Math.round(eCmd)}%"></i></i><b>${eCmd}</b> 적 기세</span>
        </div>`
      : '';

    const liveCards = ctrl.phase === 'clash'
      ? `<div class="gh-hand gh-live-hand">${DEPLOY_CARDS.map(id => {
          const m = DEPLOY_META[id];
          const cost = DEPLOY_COST[id];
          const readyCd = isCardReady(b, 'player', id);
          const allowedByTut = isTutorialActionAllowed(tut, 'clash', id);
          const canUse = canDeployCard(b, 'player', id) && allowedByTut;
          const cd = cardCooldownRemaining(b, 'player', id);
          const upgraded = boostedCard === id;
          const badge = !allowedByTut ? '결단 대기' : !readyCd ? `${cd}초` : pCmd < cost ? `⚡${cost}` : (upgraded ? `⚡${cost} +` : `⚡${cost}`);
          return `<button class="gh-card gh-card-sm ${cardAxisClass(id)} ${upgraded ? 'upgraded' : ''} ${canUse ? '' : 'used'}" data-press="grand-card" data-id="${id}" title="${esc(m.name)} — ${esc(m.role)} (단축키 ${CARD_KEY[id]})" ${canUse ? '' : 'disabled'}>
            <kbd class="gh-key corner">${CARD_KEY[id]}</kbd>
            <span class="ghc-beats">${badge}</span>
            <span class="ghc-art">${m.glyph}</span>
            <strong class="ghc-name">${esc(m.name)}${upgraded ? '+' : ''}</strong>
          </button>`;
        }).join('')}</div>`
      : '';

    bottomHud = `<div class="gh-bottom gh-live-wrap">
      ${telegraphHtml}
      ${stallHtml}
      ${banner}
      ${badges.length ? `<div class="gh-live-badges">${badges.join('')}</div>` : ''}
      ${cmdBar}
      ${liveCards}
    </div>`;
  } else if (ctrl.phase === 'result') {
    const win = b.winner === 'player';
    if (tut) {
      bottomHud = `<div class="gh-result-modal">
        <div class="gh-tut-recap-kicker">개전 프롤로그 · 내부 반란 진압 완료 (${tut.drillsCompleted}/4 훈련 수료)</div>
        <h1 class="good">내부 반란 진압 성공!</h1>
        <p>${esc('내부 반란군을 격파하고 야전 지휘의 핵심을 익혔습니다. 이제 전략 시뮬레이션 지도로 이동해 영지를 다스리고 서부를 정복하십시오!')}</p>
        <ul class="gh-tut-recap">
          <li><b>🛡 보병 &gt; 🐎 기병</b> · 방패벽으로 돌격 격퇴 및 적 기세 붕괴</li>
          <li><b>🏹 궁병 &gt; 🛡 보병</b> · 관통 화살비로 밀집 방패벽 파쇄</li>
          <li><b>🐎 기병 &gt; 🏹 궁병</b> · 후열 유린 및 대폭 전선 돌파</li>
          <li><b>⚔ 전선 유지 (Space)</b> · 지휘 기세 +${HOLD_CMD_BONUS} 비축으로 반격 준비</li>
        </ul>
        <div class="gh-result-btns">
          <button class="primary big" data-act="grand-close">${tut.fromCampaign ? '전략 시뮬레이션으로 이동 →' : '캠페인 준비로 돌아가기'}</button>
          <button data-act="grand-rematch" data-id="same">반란 진압 다시 하기</button>
        </div>
      </div>`;
    } else if (reb) {
      bottomHud = `<div class="gh-result-modal">
        <div class="gh-tut-recap-kicker">${esc(reb.territoryName)} 반란 진압전</div>
        <h1 class="${win ? 'good' : 'bad'}">${win ? '반란 진압 성공!' : '진압 실패'}</h1>
        <p>${esc(win ? '반란군을 격파했습니다! 영지 치안이 안정되고 반란군 군자금을 노획합니다.' : `${b.winReason} — 점령지의 지배력이 흔들립니다.`)}</p>
        <div class="gh-result-btns">
          <button class="primary big" data-act="grand-rebellion-report">진압 결과를 전략 지도에 반영</button>
        </div>
      </div>`;
    } else {
      bottomHud = `<div class="gh-result-modal">
        <h1 class="${win ? 'good' : 'bad'}">${win ? '승리!' : '패배'}</h1>
        <p>${esc(b.winReason)}</p>
        <div class="gh-result-btns">
          ${camp
            ? `<button class="primary big" data-act="grand-report">${esc(camp.doneLabel)}</button>`
            : `<button class="primary big" data-act="grand-rematch" data-id="next">새로운 전장으로 다시</button>
               <button data-act="grand-rematch" data-id="same">같은 조건 재도전</button>
               <button data-act="grand-standoff">대치 화면으로</button>`}
        </div>
      </div>`;
    }
  }

  return {
    screen: 'grand-battle',
    top: null,
    stage: grandStage(() => drawGrandView(ctrl)),
    panel: { center: '' },
    overlay: `<div class="gh-overlay"><div class="gh-top-stack">${topHud}${tutBanner}</div>${bottomHud}</div>`,
  };
};
