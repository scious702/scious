// Battle screens. All share the frame: the fight plays on the stage, choices sit
// in the panel. Order: pre-battle → war council → 3 clashes (each: choose →
// playback → maybe encounter) → result report.
import { startBattleCanvasPlayback, type BattleCanvasPlaybackHandle } from '../../graphics/battle-canvas-renderer.ts';
import { battlefieldThemeForTerritory, signatureEffectForCommander } from '../../graphics/prototype-visual-assets.ts';
import {
  CLASH_TACTIC_COPY,
  GRAND_STRATEGY_COPY,
  finalizeTacticalBattle,
} from '../../regional/index.ts';
import { factionStrategistProfile } from '../../regional/battle-tactics.ts';
import type { ClashTactic, GrandStrategy, HumanLegalCommand, HumanPlayView, TacticalBattlePresentationState } from '../../regional/index.ts';
import { emblem, factionColor, portrait, unknownPortrait } from '../art.ts';
import type { BattleReport, Game, TacticalBattle } from '../game.ts';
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
  signed,
  territoryContent,
  territoryName,
} from '../text.ts';
import { modalOverlay, topBar } from './common.ts';

const staticStage = (key: string, html: string): Stage => ({ key, html });

// ---- shared stage pieces ----

/** Two sides facing each other, with whatever goes between them. */
const faceOff = (left: string, middle: string, right: string, extraClass = ''): string =>
  `<div class="faceoff ${extraClass}"><div class="side side-left">${left}</div><div class="faceoff-mid">${middle}</div><div class="side side-right">${right}</div></div>`;

const sideCard = (portraitHtml: string, title: string, sub: string, value: string): string =>
  `${portraitHtml}<div class="side-copy"><small>${sub}</small><b>${title}</b><strong>${value}</strong></div>`;

const momentumBar = (momentum: number): string => {
  const pct = Math.round(((momentum + 36) / 72) * 100);
  return `<div class="momentum" aria-label="전황 ${signed(momentum)}"><span>아군</span><div><b style="width:${pct}%"></b><i style="left:${pct}%"></i></div><span>적군</span></div>`;
};

const clashPips = (done: number, current?: number): string =>
  `<div class="clash-pips">${[1, 2, 3].map(n => `<span class="${n <= done ? 'done' : ''} ${n === current ? 'current' : ''}">${n}차</span>`).join('')}</div>`;

/** Commander-vs-commander stage used for council, clash orders and results. */
const commandersStage = (view: HumanPlayView, battle: TacticalBattle, middle: string): string => {
  const own = battle.beforeView.ownForces.find(f => f.id === battle.command.forceId)!;
  const ownName = commanderName(view.playerFactionId, own.commanderId);
  const enemyName = commanderName(battle.opponentFactionId, battle.opponentCommanderId);
  const target = territoryName(view, battle.command.targetTerritoryId);
  return `<div class="battle-backdrop theme-${battlefieldThemeForTerritory(battle.command.targetTerritoryId)}" style="--left:${factionColor(view.playerFactionId)};--right:${factionColor(battle.opponentFactionId)}">
    <div class="battle-title"><small>${esc(territoryContent(battle.command.targetTerritoryId)?.shortRole ?? '')}</small><h2>${esc(target)}</h2></div>
    ${faceOff(
      sideCard(portrait(view.playerFactionId, own.commanderId, ownName, 'lg'), esc(ownName), `${esc(factionName(view.playerFactionId))} · ${forceRole(own.id)}`, num(own.strength)),
      middle,
      sideCard(portrait(battle.opponentFactionId, battle.opponentCommanderId, enemyName, 'lg'), esc(enemyName), `${esc(factionName(battle.opponentFactionId))} · 적 지휘관`, `~${num(battle.opponentEstimatedStrength)}`),
    )}
  </div>`;
};

const enemyIntelLine = (battle: TacticalBattle): string => {
  const cue = battle.state?.defenderStrategyCue;
  if (!cue) return `적 병력 약 ${num(battle.opponentEstimatedStrength)} · 적 작전은 아직 읽히지 않았습니다.`;
  return cue === 'forward_activity'
    ? '적 전열이 앞쪽에서 활발히 움직입니다. 정면 집중인지 우회 준비인지는 아직 모릅니다.'
    : '적 전열이 평소보다 깊게 자리 잡았습니다. 유인인지 단순 수비인지는 아직 모릅니다.';
};

const narration = (key: TacticalBattlePresentationState['clashes'][number]['narrationKey']): string => {
  switch (key) {
    case 'central_breakthrough': return '중앙에서 큰 충돌이 일어나며 한쪽 전열이 밀려납니다.';
    case 'flank_attack': return '측면 부대가 돌아 들어가며 전열의 방향이 흔들립니다.';
    case 'formation_hold': return '밀집 방진이 충격을 받아내고 전열을 다시 세웁니다.';
    case 'countercharge': return '첫 충격 뒤 곧바로 반격이 이어져 전선이 크게 요동칩니다.';
    default: return '양쪽 군세가 뒤엉킨 채 어느 쪽도 확실히 밀어내지 못합니다.';
  }
};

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
        <p class="message warn">공격을 확정하면 적과 접촉합니다. 전투가 끝날 때까지 턴 종료·저장을 할 수 없습니다.</p>`,
      right: `<div class="orders">
          <button class="primary big" data-act="attack-confirm">공격 개시</button>
          <button data-act="attack-cancel">취소</button>
        </div>`,
    },
    overlay: modalOverlay(game),
  };
};

// ---- council ----

const councilFrame = (game: Game, battle: TacticalBattle): Frame => {
  const view = game.view;
  const strategist = factionStrategistProfile(game.session!.world, view.playerFactionId);
  const own = battle.beforeView.ownForces.find(f => f.id === battle.command.forceId)!;
  return {
    screen: 'battle-council',
    top: topBar(game),
    stage: staticStage(`council:${battle.command.targetTerritoryId}`, commandersStage(view, battle,
      `<div class="mid-label">작전 회의</div>${momentumBar(0)}${clashPips(0)}`)),
    panel: {
      left: `<h3 class="slot-title">전략가</h3>
        <div class="strategist"><span class="seal">策</span><div><b>${esc(strategist.name)}</b><small>지략 ${strategist.intellect} · 간파 ${strategist.insight}</small></div></div>`,
      center: `<h2>전투 작전을 고르세요</h2>
        <p>작전이 전투 전체의 흐름을 정합니다. 이어서 ${esc(commanderName(view.playerFactionId, own.commanderId))}이(가) 세 차례 접전을 지휘합니다.</p>
        <p class="muted">${esc(enemyIntelLine(battle))}</p>`,
      right: `<div class="orders">${(Object.keys(GRAND_STRATEGY_COPY) as GrandStrategy[]).map(s => `
          <button class="choice" data-act="strategy" data-id="${s}"><b>${esc(GRAND_STRATEGY_COPY[s].name)}</b><small>${esc(GRAND_STRATEGY_COPY[s].description)}</small></button>`).join('')}</div>`,
    },
    overlay: modalOverlay(game),
  };
};

// ---- clash orders / tactical result ----

const clashFrame = (game: Game, battle: TacticalBattle, state: TacticalBattlePresentationState): Frame => {
  const view = game.view;
  const done = state.clashes.length;
  const complete = done === 3;
  const latest = state.clashes.at(-1);
  const outcome = complete ? finalizeTacticalBattle(state) : null;
  const band = outcome?.tacticalBand === 'attacker_advantage' ? '아군 전술 우세'
    : outcome?.tacticalBand === 'defender_advantage' ? '적 전술 우세' : '전술 백중';
  const own = battle.beforeView.ownForces.find(f => f.id === battle.command.forceId)!;
  const log = state.clashes.map(c => `<li class="${c.result}"><b>${c.clash}차</b> ${esc(CLASH_TACTIC_COPY[c.attackerTactic].name)} vs ${esc(CLASH_TACTIC_COPY[c.defenderTactic].name)} <em>${signed(c.momentumDelta)}</em></li>`).join('');
  return {
    screen: 'battle-clash',
    top: topBar(game),
    stage: staticStage(`clash:${battle.command.targetTerritoryId}:${done}`, commandersStage(view, battle,
      `<div class="mid-label">${complete ? '접전 종료' : `${done + 1}차 접전`}</div>${momentumBar(state.momentum)}${clashPips(done, complete ? undefined : done + 1)}
       ${battle.strategy ? `<small class="mid-note">작전 · ${esc(GRAND_STRATEGY_COPY[battle.strategy].name)}</small>` : ''}`)),
    panel: {
      left: `<h3 class="slot-title">접전 기록</h3><ol class="clash-log">${log || '<li class="muted">아직 맞붙지 않았습니다.</li>'}</ol>`,
      center: complete
        ? `<h2>${band}</h2><p>세 차례 접전의 전황 ${signed(state.momentum)}을(를) 실제 전투 판정에 반영합니다.</p>`
        : `<h2>${esc(commanderName(view.playerFactionId, own.commanderId))}의 ${done + 1}차 접전 명령</h2>
           ${latest ? `<p>${esc(narration(latest.narrationKey))}</p>` : ''}
           <p class="muted">${esc(enemyIntelLine(battle))}</p>`,
      right: complete
        ? `<div class="orders"><button class="primary big" data-act="battle-resolve">전투 판정</button></div>`
        : `<div class="orders">${(Object.keys(CLASH_TACTIC_COPY) as ClashTactic[]).map(t => `
            <button class="choice" data-act="tactic" data-id="${t}"><b>${esc(CLASH_TACTIC_COPY[t].name)}</b><small>${esc(CLASH_TACTIC_COPY[t].description)}</small></button>`).join('')}</div>`,
    },
    overlay: modalOverlay(game),
  };
};

// ---- clash playback (canvas on stage) ----

let playback: BattleCanvasPlaybackHandle | null = null;

const playbackFrame = (game: Game, battle: TacticalBattle, state: TacticalBattlePresentationState, clash: 1 | 2 | 3): Frame => {
  const view = game.view;
  const record = state.clashes.find(c => c.clash === clash)!;
  const ownName = commanderName(view.playerFactionId, state.spec.attacker.commanderId);
  const enemyName = commanderName(battle.opponentFactionId, battle.opponentCommanderId);
  const result = record.result === 'attacker_edge' ? `${ownName}의 군세가 전선을 밀어냅니다.`
    : record.result === 'defender_edge' ? `${enemyName}의 대응에 아군 전열이 밀립니다.`
      : '양군이 정면에서 맞물려 전선이 거의 움직이지 않습니다.';
  return {
    screen: 'battle-playback',
    top: topBar(game),
    stage: {
      key: `playback:${battle.command.targetTerritoryId}:${clash}`,
      html: `<canvas class="battle-canvas" aria-label="${clash}차 접전 재생"></canvas>`,
      mount(el) {
        const canvas = el.querySelector<HTMLCanvasElement>('canvas')!;
        playback = startBattleCanvasPlayback({
          canvas,
          attackerFactionId: view.playerFactionId,
          defenderFactionId: battle.opponentFactionId,
          attackerCommanderId: state.spec.attacker.commanderId,
          defenderCommanderId: state.spec.defender.commanderId,
          attackerCommanderName: ownName,
          defenderCommanderName: enemyName,
          attackerTacticName: CLASH_TACTIC_COPY[record.attackerTactic].name,
          defenderTacticName: CLASH_TACTIC_COPY[record.defenderTactic].name,
          attackerSignatureSkill: state.spec.attacker.commander.signatureSkill,
          defenderSignatureSkill: state.spec.defender.commander.signatureSkill,
          attackerSignatureEffect: signatureEffectForCommander(state.spec.attacker.commanderId),
          defenderSignatureEffect: signatureEffectForCommander(state.spec.defender.commanderId),
          battlefieldTheme: battlefieldThemeForTerritory(battle.command.targetTerritoryId),
          record,
          onComplete: () => game.finishPlayback(clash),
        });
      },
      unmount() {
        playback?.stop();
        playback = null;
      },
    },
    panel: {
      left: `<h3 class="slot-title">${clash}차 접전</h3>${clashPips(clash - 1, clash)}`,
      center: `<h2>${esc(CLASH_TACTIC_COPY[record.attackerTactic].name)} <span class="muted">vs</span> ${esc(CLASH_TACTIC_COPY[record.defenderTactic].name)}</h2>
        <p>${esc(narration(record.narrationKey))}</p>
        <p><b>${esc(result)}</b> <span class="muted">전황 ${signed(record.momentumDelta)} → 누적 ${signed(record.momentumAfter)}</span></p>`,
      right: `<div class="orders"><button data-act="playback-skip" data-id="${clash}">건너뛰기</button></div>`,
    },
  };
};

// ---- commander encounter ----

const encounterFrame = (game: Game, battle: TacticalBattle, encounter: NonNullable<TacticalBattlePresentationState['encounter']>): Frame => {
  const view = game.view;
  const own = battle.beforeView.ownForces.find(f => f.id === battle.command.forceId)!;
  const ownName = commanderName(view.playerFactionId, own.commanderId);
  const enemyName = commanderName(battle.opponentFactionId, battle.opponentCommanderId);
  const cls = (side: 'attacker' | 'defender') => encounter.winner === side ? 'win' : encounter.winner === 'draw' ? 'draw' : 'lose';
  const line = encounter.winner === 'attacker' ? `${ownName}의 일격이 전황을 끌어옵니다.`
    : encounter.winner === 'defender' ? `${enemyName}의 반격에 아군 전열이 흔들립니다.`
      : '두 지휘관의 공격이 부딪치고 양쪽 모두 물러섭니다.';
  return {
    screen: 'battle-encounter',
    top: topBar(game),
    stage: staticStage(`encounter:${encounter.clash}`, `<div class="battle-backdrop encounter" style="--left:${factionColor(view.playerFactionId)};--right:${factionColor(battle.opponentFactionId)}">
      <div class="battle-title"><small>전장 조우</small><h2>두 지휘관이 마주쳤습니다</h2></div>
      ${faceOff(
        `<div class="enc ${cls('attacker')}">${portrait(view.playerFactionId, own.commanderId, ownName, 'lg')}<b>${esc(ownName)}</b><strong>「${esc(encounter.attackerSkill)}」</strong></div>`,
        '<div class="slash">⚔</div>',
        `<div class="enc ${cls('defender')}">${portrait(battle.opponentFactionId, battle.opponentCommanderId, enemyName, 'lg')}<b>${esc(enemyName)}</b><strong>「${esc(encounter.defenderSkill)}」</strong></div>`,
      )}
    </div>`),
    panel: {
      center: `<h2>${esc(line)}</h2><p class="muted">전황 ${signed(encounter.momentumDelta)}</p>`,
      right: `<div class="orders"><button class="primary big" data-act="encounter-ok">전선으로 복귀</button></div>`,
    },
  };
};

export const tacticalFrame = (game: Game, battle: TacticalBattle): Frame => {
  const state = battle.state;
  if (!state) return councilFrame(game, battle);
  if (battle.playbackClash) return playbackFrame(game, battle, state, battle.playbackClash);
  if (state.encounter && !battle.encounterAcknowledged) return encounterFrame(game, battle, state.encounter);
  return clashFrame(game, battle, state);
};

// ---- battle result report ----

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
        <p class="muted">적 병력은 관측 추정치입니다.</p>`,
      right: `<div class="orders"><button class="primary big" data-act="report-ok">${game.battleReports.length > 1 ? '다음 전투' : '지도로'}</button></div>`,
    },
    overlay: modalOverlay(game),
  };
};
