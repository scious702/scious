// Campaign battle screens around a field battle: the pre-battle check and the
// result report, both rendered as unified floating cards over the full-screen map.
import {
  ALLY_FLANK_BONUS,
  FORTIFY_DEFENSE_BONUS,
  PINCER_ATTACK_BONUS,
  SABOTAGE_DEFENSE_PENALTY,
  allyFlankSupport,
  commanderPerkOf,
  effectiveTerritoryDefense,
  factionTraitOf,
  fortificationOf,
  isSabotaged,
  pincerSupport,
  terrainForTerritory,
  type HumanLegalCommand,
} from '../../regional/index.ts';
import { GRAND_TERRAIN_META } from '../../arena/grand-battle.ts';
import { portrait, unknownPortrait } from '../art.ts';
import type { BattleReport, Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { mapStage } from '../map.ts';
import {
  commanderName,
  esc,
  factionName,
  forceCommanderName,
  forceRole,
  freshnessName,
  num,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

// ---- pre-battle (map stays on stage) ----

export const preBattleFrame = (game: Game, command: HumanLegalCommand): Frame => {
  const view = game.view;
  const world = game.session?.world;
  const force = view.ownForces.find(f => f.id === command.forceId)!;
  const target = view.territories.find(t => t.id === command.targetTerritoryId)!;
  const opponent = target.ownerFactionId !== view.playerFactionId
    ? target.ownerFactionId
    : target.activeFront?.attackerFactionId ?? target.ownerFactionId;
  const report = view.enemyReports.find(r => r.believedTerritoryId === target.id && r.forceId.startsWith(`${opponent}_`));
  const depth = target.activeFront?.depth ?? 0;
  const next = target.controlPoints[Math.min(depth, target.controlPoints.length - 1)];
  const defense = Math.round((world ? effectiveTerritoryDefense(world, target.id) : target.defense) * 100);
  const fort = world ? fortificationOf(world, target.id) : 0;
  const sabotaged = world ? isSabotaged(world, target.id) : false;
  const pincer = world ? pincerSupport(world, force.id, target.id) : false;
  const allyFlank = world ? allyFlankSupport(world, view.playerFactionId, target.id) : false;
  const ownName = commanderName(view.playerFactionId, force.commanderId);
  const enemyName = report ? forceCommanderName(opponent, report.forceId) : null;
  const scouted = Boolean(report && report.freshness === 'CURRENT');
  const ter = GRAND_TERRAIN_META[terrainForTerritory(target.name, target.id)];
  const pTrait = factionTraitOf(view.playerFactionId);
  const eTrait = factionTraitOf(opponent);
  const pPerk = commanderPerkOf(force.commanderId, force.doctrine);
  const modNotes: string[] = [`${ter.glyph} ${ter.name}(${ter.effect})`, `${pPerk.glyph} 지휘 특기: ${pPerk.name}`];
  if (pTrait && (pTrait.attackBonus || pTrait.unitMods || (pincer && pTrait.pincerExtra) || (allyFlank && pTrait.allyFlankExtra))) {
    modNotes.push(`${pTrait.glyph} 아군 ${pTrait.name}`);
  }
  if (eTrait && (eTrait.defenseBonus || eTrait.unitMods)) {
    modNotes.push(`${eTrait.glyph} 적 ${eTrait.name}`);
  }
  if (pincer) modNotes.push(`⚡ 아군 협공 +${Math.round(PINCER_ATTACK_BONUS * 100)}%`);
  if (allyFlank) modNotes.push(`🤝 동맹 측면 지원 +${Math.round(ALLY_FLANK_BONUS * 100)}%`);
  if (sabotaged) modNotes.push(`🔥 첩보 공작 약화 (적 방어 -${Math.round(SABOTAGE_DEFENSE_PENALTY * 100)}%)`);
  if (fort > 0) modNotes.push(`🛡 적 축성 ${fort}단계 (+${Math.round(fort * FORTIFY_DEFENSE_BONUS * 100)}%)`);
  const modal = modalOverlay(game) ?? '';
  const hud = `<div class="sh-overlay">
    <header class="sh-top">${topBar(game)}</header>
    <div class="sh-prebattle-wrap">
      <section class="sh-prebattle">
        <div class="sh-pb-head">
          <div class="sh-pb-side">
            ${portrait(view.playerFactionId, force.commanderId, ownName, 'md')}
            <div>
              <small>${esc(factionName(view.playerFactionId))} · ${forceRole(force.id)}</small>
              <b>${esc(ownName)}</b>
              <strong>${num(force.strength)}명</strong>
            </div>
          </div>
          <div class="sh-pb-vs">⚔</div>
          <div class="sh-pb-side right">
            <div>
              <small>${esc(factionName(opponent))} · ${report ? freshnessName(report.freshness) : '미확인'}</small>
              <b>${esc(enemyName ?? '적 수비군')}</b>
              <strong>${report ? `약 ${num(report.estimatedStrength)}명` : '병력 모름'}</strong>
            </div>
            ${report ? portrait(opponent, report.forceId, enemyName ?? '', 'md') : unknownPortrait(opponent, 'md')}
          </div>
        </div>
        <div class="sh-pb-meta">
          <span><small>공격 목표 · 지형</small><b>${esc(target.name.split(' · ').at(-1)!)} · ${ter.glyph}${ter.name}</b></span>
          <span><small>다음 거점</small><b>${next ? `${next.kind === 'castle' ? '城 ' : ''}${esc(next.name)}` : '-'} (${depth}/${target.controlPoints.length})</b></span>
          <span><small>방어 보정</small><b>${defense > 0 ? `+${defense}%` : '보통'}${sabotaged ? ' 🔥' : ''}</b></span>
          <span><small>사전 정찰</small><b class="${scouted ? 'good-text' : 'warn-text'}">${scouted ? '🔍 정찰 완료' : '🌫 미정찰'}</b></span>
        </div>
        <p class="sh-pb-note">${modNotes.length > 0 ? `${modNotes.join(' · ')} — ` : ''}${scouted
          ? '사전 정찰이 완료되어 전투에서 적 장군 성향과 참모 정확도가 올라갑니다.'
          : '정찰하지 않은 영지입니다. 전략 맵에서 먼저 정찰하면 적 성향을 알고 싸울 수 있습니다.'}</p>
        <div class="sh-pb-btns">
          <button class="ghost" data-act="attack-cancel">취소</button>
          <button class="primary big" data-act="attack-confirm">⚔ 공격 개시!</button>
        </div>
      </section>
    </div>
  </div>`;
  return {
    screen: 'prebattle',
    top: null,
    stage: mapStage(game),
    panel: { center: '' },
    overlay: `${hud}${modal}`,
  };
};

// ---- battle result report ----

export const battleReportFrame = (game: Game, report: BattleReport): Frame => {
  const view = game.view;
  const attacking = report.perspective === 'attack';
  const won = report.result !== 'loss';
  const loss = Math.max(0, report.ownStrengthBefore - report.ownStrengthAfter);
  const lossPct = report.ownStrengthBefore ? Math.round((loss / report.ownStrengthBefore) * 100) : 0;
  const ownName = report.ownCommanderId ? commanderName(report.ownFactionId, report.ownCommanderId) : forceCommanderName(report.ownFactionId, report.ownForceId);
  const est = report.opponentEstimate;
  const after = report.opponentEstimateAfter;
  const enemyName = est ? (est.commanderId ? commanderName(report.opponentFactionId, est.commanderId) : forceCommanderName(report.opponentFactionId, est.forceId)) : null;
  const target = territoryName(view, report.territoryId);
  const shortTarget = target.split(' · ').at(-1)!;
  const modal = modalOverlay(game) ?? '';

  const ownCard = `<div class="sh-pb-side">
    ${portrait(report.ownFactionId, report.ownCommanderId ?? report.ownForceId, ownName, 'md')}
    <div>
      <small>${esc(factionName(report.ownFactionId))} · ${attacking ? '공격' : '방어'}</small>
      <b>${esc(ownName)}</b>
      <strong>${num(report.ownStrengthBefore)} → ${num(report.ownStrengthAfter)} <small class="bad-text">(-${lossPct}%)</small></strong>
    </div>
  </div>`;

  const enemyCard = report.result === 'unopposed'
    ? `<div class="sh-pb-side right">
        <div>
          <small>무수비 지역</small>
          <b>수비 부대 없음</b>
          <strong>-</strong>
        </div>
        ${unknownPortrait(report.opponentFactionId, 'md')}
      </div>`
    : `<div class="sh-pb-side right">
        <div>
          <small>${esc(factionName(report.opponentFactionId))} · ${attacking ? '방어' : '공격'}</small>
          <b>${esc(enemyName ?? '적 부대')}</b>
          <strong>${est ? `~${num(est.strength)}` : '?'} → ${after ? (after.status === 'destroyed' ? '전멸' : `~${num(after.strength)}`) : '?'}</strong>
        </div>
        ${est ? portrait(report.opponentFactionId, est.commanderId ?? est.forceId, enemyName ?? '', 'md') : unknownPortrait(report.opponentFactionId, 'md')}
      </div>`;

  const a = report.aftermath;
  const cap = report.capturedOfficer;
  const aftermathHtml = (a || cap)
    ? `<div class="sh-rep-aftermath">
        ${cap ? `<span class="good-text">⛓ 적장 생포: <b>${esc(cap.name)}</b> (${esc(factionName(cap.originFactionId))}) — 상단 '인물'에서 등용·몸값·석방 가능</span>` : ''}
        ${a?.merit.length ? `<span>🏅 공적: ${a.merit.map(m => `<b>${esc(m.name)}</b> +${m.points}`).join(' · ')}</span>` : ''}
        ${a?.leaderWounded ? `<span class="bad-text">⚠ ${esc(a.leaderWounded)} 부상</span>` : ''}
        ${a?.wounded.length ? `<span class="bad-text">⚠ 부상(3R 휴식): ${a.wounded.map(esc).join(', ')}</span>` : ''}
      </div>`
    : '';

  const statusText = report.territoryOwnerAfter && report.activeFrontDepthAfter === null
    ? `${factionName(report.territoryOwnerAfter)} 지배`
    : report.activeFrontDepthAfter != null
      ? `전선 깊이 ${report.activeFrontDepthAfter}`
      : '-';

  const hud = `<div class="sh-overlay">
    <header class="sh-top">${topBar(game)}</header>
    <div class="sh-report-backdrop">
      <section class="sh-report ${won ? 'won' : 'lost'}">
        <div class="sh-rep-banner">
          <span class="sh-rep-verdict ${won ? 'good' : 'bad'}">${won ? '승리' : '패배'}</span>
          <div class="sh-rep-title">
            <small>${attacking ? '공격전' : '방어전'} · ${esc(shortTarget)} · R${report.round}</small>
            <h2>${esc(report.headline)}</h2>
          </div>
        </div>
        <div class="sh-pb-head">
          ${attacking ? ownCard : enemyCard}
          <div class="sh-pb-vs">⚔</div>
          ${attacking ? enemyCard : ownCard}
        </div>
        <div class="sh-pb-meta">
          <span><small>전투 지역</small><b>${esc(shortTarget)}</b></span>
          <span><small>아군 손실</small><b>${num(loss)}명 (${lossPct}%)</b></span>
          <span><small>전황 결과</small><b>${esc(statusText)}</b></span>
          <span><small>${a ? '야전 시간' : '남은 명령력'}</small><b>${a ? `${Math.floor(a.seconds / 60)}분 ${a.seconds % 60}초` : (report.commandBudgetAfter ?? '-')}</b></span>
        </div>
        ${aftermathHtml}
        <div class="sh-pb-btns">
          <button class="primary big" data-act="report-ok">${game.battleReports.length > 1 ? '다음 전투 결과' : '전략 지도로 돌아가기'}</button>
        </div>
      </section>
    </div>
  </div>`;

  return {
    screen: 'battle-report',
    top: null,
    stage: mapStage(game),
    panel: { center: '' },
    overlay: `${hud}${modal}`,
  };
};
