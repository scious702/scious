// Campaign battle screens around a field battle: the pre-battle check (map on
// the stage) and the result report. The fight itself is the field battle
// screen (screens/arena.ts).
import type { HumanLegalCommand } from '../../regional/index.ts';
import { emblem, factionColor, portrait, unknownPortrait } from '../art.ts';
import type { BattleReport, Game } from '../game.ts';
import type { Frame, Stage } from '../layout.ts';
import { mapStage } from '../map.ts';
import {
  commanderName,
  esc,
  factionName,
  forceCommanderName,
  forceRole,
  freshnessName,
  num,
  territoryContent,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

const staticStage = (key: string, html: string): Stage => ({ key, html });

/** Two sides facing each other, with whatever goes between them. */
const faceOff = (left: string, middle: string, right: string, extraClass = ''): string =>
  `<div class="faceoff ${extraClass}"><div class="side side-left">${left}</div><div class="faceoff-mid">${middle}</div><div class="side side-right">${right}</div></div>`;

const sideCard = (portraitHtml: string, title: string, sub: string, value: string): string =>
  `${portraitHtml}<div class="side-copy"><small>${sub}</small><b>${title}</b><strong>${value}</strong></div>`;

// ---- pre-battle (map stays on stage) ----

export const preBattleFrame = (game: Game, command: HumanLegalCommand): Frame => {
  const view = game.view;
  const force = view.ownForces.find(f => f.id === command.forceId)!;
  const target = view.territories.find(t => t.id === command.targetTerritoryId)!;
  const content = territoryContent(target.id);
  const opponent = target.ownerFactionId !== view.playerFactionId
    ? target.ownerFactionId
    : target.activeFront?.attackerFactionId ?? target.ownerFactionId;
  const report = view.enemyReports.find(r => r.believedTerritoryId === target.id && r.forceId.startsWith(`${opponent}_`));
  const depth = target.activeFront?.depth ?? 0;
  const next = target.controlPoints[Math.min(depth, target.controlPoints.length - 1)];
  const defense = Math.round(target.defense * 100);
  const ownName = commanderName(view.playerFactionId, force.commanderId);
  const enemyName = report ? forceCommanderName(opponent, report.forceId) : null;
  return {
    screen: 'prebattle',
    top: topBar(game),
    stage: mapStage(game),
    panel: {
      left: `<div class="vs-mini">
          ${portrait(view.playerFactionId, force.commanderId, ownName, 'md')}<span>→</span>
          ${report ? portrait(opponent, report.forceId, enemyName ?? '', 'md') : unknownPortrait(opponent, 'md')}
        </div>
        <p><b>${esc(ownName)}</b> ${forceRole(force.id)} ${num(force.strength)}</p>
        <p>${emblem(opponent)}${report ? `${esc(enemyName ?? '')} 약 ${num(report.estimatedStrength)} · ${freshnessName(report.freshness)}` : '적 병력 정보 없음'}</p>`,
      center: `<h2>${esc(target.name)} 공격 준비</h2>
        <div class="facts">
          <span><small>다음 목표</small><b>${next ? `${next.kind === 'castle' ? '城 ' : ''}${esc(next.name)}` : '-'}</b></span>
          <span><small>점령 진행</small><b>${depth}/${target.controlPoints.length}</b></span>
          <span><small>지역 방어</small><b>${defense > 0 ? `+${defense}%` : '추가 없음'}</b></span>
          ${content?.shortRole ? `<span><small>가치</small><b>${esc(content.shortRole)}</b></span>` : ''}
        </div>
        ${content?.stakes ? `<p class="flavor">${esc(content.stakes)}</p>` : ''}
        <p class="message warn">공격을 확정하면 적과 접촉하고, 군대를 다섯으로 나누어 실시간 전투를 치릅니다. 전투가 끝날 때까지 턴 종료·저장을 할 수 없습니다.</p>`,
      right: `<div class="orders">
          <button class="primary big" data-act="attack-confirm">공격 개시</button>
          <button data-act="attack-cancel">취소</button>
        </div>`,
    },
    overlay: modalOverlay(game),
  };
};

// ---- battle result report ----

const aftermath = (report: BattleReport): string => {
  const a = report.aftermath;
  if (!a) return '';
  return `<div class="aftermath">
    <p class="muted">야전 ${Math.floor(a.seconds / 60)}분 ${a.seconds % 60}초${a.draw ? ' · 결판이 나지 않아 수비측이 땅을 지켰다' : ''}</p>
    ${a.leaderWounded ? `<p class="bad-text">${esc(a.leaderWounded)}이(가) 부상을 입은 채 부대를 이끕니다.</p>` : ''}
    ${a.wounded.length ? `<p class="bad-text">부상: ${a.wounded.map(esc).join(', ')} — 3라운드 동안 출전하지 못합니다.</p>` : ''}
    ${a.merit.length ? `<p>공적: ${a.merit.map(m => `${esc(m.name)} +${m.points}`).join(' · ')}</p>` : ''}
  </div>`;
};

export const battleReportFrame = (game: Game, report: BattleReport): Frame => {
  const view = game.view;
  const attacking = report.perspective === 'attack';
  const won = report.result !== 'loss';
  const loss = Math.max(0, report.ownStrengthBefore - report.ownStrengthAfter);
  const ownName = report.ownCommanderId ? commanderName(report.ownFactionId, report.ownCommanderId) : forceCommanderName(report.ownFactionId, report.ownForceId);
  const est = report.opponentEstimate;
  const after = report.opponentEstimateAfter;
  const enemyName = est ? (est.commanderId ? commanderName(report.opponentFactionId, est.commanderId) : forceCommanderName(report.opponentFactionId, est.forceId)) : null;
  const ownSide = sideCard(
    portrait(report.ownFactionId, report.ownCommanderId ?? report.ownForceId, ownName, 'lg'),
    esc(ownName), `${esc(factionName(report.ownFactionId))} · ${attacking ? '공격' : '방어'}`,
    `${num(report.ownStrengthBefore)} → ${num(report.ownStrengthAfter)}`);
  const enemySide = report.result === 'unopposed'
    ? sideCard(unknownPortrait(report.opponentFactionId, 'lg'), '수비 부대 없음', '무수비 지역', '-')
    : sideCard(
      est ? portrait(report.opponentFactionId, est.commanderId ?? est.forceId, enemyName ?? '', 'lg') : unknownPortrait(report.opponentFactionId, 'lg'),
      esc(enemyName ?? '적 부대'), `${esc(factionName(report.opponentFactionId))} · ${attacking ? '방어' : '공격'}`,
      `${est ? `~${num(est.strength)}` : '?'} → ${after ? (after.status === 'destroyed' ? '전멸' : `~${num(after.strength)}`) : '?'}`);
  const target = territoryName(view, report.territoryId);
  return {
    screen: 'battle-report',
    top: topBar(game),
    stage: staticStage(`report:${report.territoryId}:${report.round}:${report.ownForceId}`, `<div class="battle-backdrop ${won ? 'won' : 'lost'}" style="--left:${factionColor(attacking ? report.ownFactionId : report.opponentFactionId)};--right:${factionColor(attacking ? report.opponentFactionId : report.ownFactionId)}">
      <div class="battle-title"><small>${attacking ? '공격전' : '방어전'} · ${esc(target)}</small><h2>${esc(report.headline)}</h2></div>
      ${attacking ? faceOff(ownSide, `<div class="verdict ${won ? 'good' : 'bad'}">${won ? '승리' : '패배'}</div>`, enemySide)
        : faceOff(enemySide, `<div class="verdict ${won ? 'good' : 'bad'}">${won ? '승리' : '패배'}</div>`, ownSide)}
    </div>`),
    panel: {
      center: `<h2>${esc(report.headline)}</h2>
        <p>${won ? '아군이 이번 교전에서 목적을 이뤘습니다.' : '아군이 이번 교전에서 밀렸습니다.'} 아군 손실 ${num(loss)}${report.ownStrengthBefore ? ` (${Math.round(loss / report.ownStrengthBefore * 100)}%)` : ''}.</p>
        <div class="facts">
          <span><small>전투 지역</small><b>${esc(target)}</b></span>
          ${report.commandBudgetAfter !== undefined ? `<span><small>남은 명령력</small><b>${report.commandBudgetAfter}</b></span>` : `<span><small>라운드</small><b>${report.round}</b></span>`}
          ${report.activeFrontDepthAfter != null ? `<span><small>전선 깊이</small><b>${report.activeFrontDepthAfter}</b></span>` : ''}
          ${report.territoryOwnerAfter && report.activeFrontDepthAfter === null ? `<span><small>지배</small><b>${esc(factionName(report.territoryOwnerAfter))}</b></span>` : ''}
        </div>
        ${aftermath(report)}
        <p class="muted">적 병력은 관측 추정치입니다.</p>`,
      right: `<div class="orders"><button class="primary big" data-act="report-ok">${game.battleReports.length > 1 ? '다음 전투' : '지도로'}</button></div>`,
    },
    overlay: modalOverlay(game),
  };
};
