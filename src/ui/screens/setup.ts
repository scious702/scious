// Start screen: title on the stage, campaign choices in the panel.
import { WESTERN_FACTION_IDS } from '../../regional/western-space.ts';
import { HUMAN_SCENARIOS, factionPrologueOf, factionTraitOf, storyCommanderOf } from '../../regional/index.ts';
import type { FactionId, HumanScenarioId } from '../../regional/index.ts';
import { emblem, factionColor, portrait } from '../art.ts';
import { createHumanScenarioWorld } from '../../regional/index.ts';
import { WESTERN_V2_POLYGONS as WESTERN_MAP_POLYGONS } from '../../graphics/western-layout-v2.ts';
import { BASE_DEFS, baseMapSvg } from '../map-base.ts';
import { SITE_SYMBOLS } from '../map-features.ts';
import type { Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { esc, factionName, factionSubtitle } from '../text.ts';
import { modalOverlay } from './common.ts';

let titleWorld: ReturnType<typeof createHumanScenarioWorld> | null = null;

/** The west as the war map draws it, each realm in its colour, the chosen one picked out in gold. */
const titleMap = (chosen: FactionId): string => {
  titleWorld ??= createHumanScenarioWorld('western_campaign', 42);
  const ts = Object.values(titleWorld.territories);
  const realms = ts.filter(t => WESTERN_MAP_POLYGONS[t.id]).map(t => {
    const mine = t.ownerFactionId === chosen;
    return `<polygon class="title-realm ${mine ? 'chosen' : ''}" points="${WESTERN_MAP_POLYGONS[t.id]}" style="--c:${mine ? '#f2c14e' : factionColor(t.ownerFactionId)}"/>`;
  }).join('');
  return `<svg class="title-map" viewBox="0 0 915 975" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>${SITE_SYMBOLS}${BASE_DEFS}</defs>${baseMapSvg(915, 975, WESTERN_MAP_POLYGONS, { territories: ts }, true)}${realms}</svg>`;
};

export const setupForm = {
  scenarioId: 'western_campaign' as HumanScenarioId,
  factionId: WESTERN_FACTION_IDS[0] as FactionId,
  seed: 42,
};

export const factionsFor = (scenarioId: HumanScenarioId): FactionId[] =>
  scenarioId === 'western_campaign' ? [...WESTERN_FACTION_IDS] : ['kingdom', 'empire', 'league'];

export const setupFrame = (game: Game): Frame => {
  const scenarios = Object.values(HUMAN_SCENARIOS)
    .sort((a, b) => Number(b.id === 'western_campaign') - Number(a.id === 'western_campaign'));
  const factions = factionsFor(setupForm.scenarioId);
  if (!factions.includes(setupForm.factionId)) setupForm.factionId = factions[0];
  const scenario = HUMAN_SCENARIOS[setupForm.scenarioId];
  const brief = scenario.factionBriefs[setupForm.factionId] ?? '';
  const showError = /실패/.test(game.message);
  return {
    screen: 'setup',
    top: null,
    stage: {
      key: 'setup',
      html: `<div class="title-stage">${titleMap(setupForm.factionId)}
        <div class="title-crests" aria-hidden="true">${factions.slice(0, 5).map(id => emblem(id)).join('')}</div>
        <h1>서부 군웅전</h1>
        <p>영지 전선을 읽고, 한정된 명령으로 판도를 바꾸십시오.</p>
      </div>`,
    },
    panel: {
      left: `<label>시나리오
          <select data-change="setup-scenario">${scenarios.map(s =>
            `<option value="${s.id}" ${s.id === setupForm.scenarioId ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select></label>
        <label>플레이 세력
          <select data-change="setup-faction">${factions.map(id =>
            `<option value="${id}" ${id === setupForm.factionId ? 'selected' : ''}>${esc(factionName(id))}</option>`).join('')}</select></label>`,
      center: `${showError ? `<p class="message bad" role="alert">${esc(game.message)}</p>` : ''}
        <div class="detail-head">${emblem(setupForm.factionId)}<div><h2>${esc(factionName(setupForm.factionId))}</h2><small>${esc(factionSubtitle(setupForm.factionId))}</small></div></div>
        ${(() => { const tr = factionTraitOf(setupForm.factionId); return tr ? `<p class="message"><b>${tr.glyph} 고유 특성 · ${esc(tr.name)}</b> — ${esc(tr.summary)}</p>` : ''; })()}
        ${(() => {
          const fid = setupForm.factionId;
          const vId = `${fid}_vanguard_commander`;
          const gId = `${fid}_guard_commander`;
          const v = storyCommanderOf(vId);
          const g = storyCommanderOf(gId);
          const pro = factionPrologueOf(fid);
          if (!v || !g) return `<p>${esc(brief)}</p>`;
          return `<div class="setup-duo">
            ${pro ? `<div class="setup-duo-head"><b>${esc(pro.chapterTitle)}</b><small>${esc(pro.duoTag)}</small></div>` : ''}
            <div class="setup-duo-grid">
              <div class="setup-hero">${portrait(fid, vId, v.name, 'sm')}<div><b>${esc(v.name)}</b> <small class="hero-ep">${esc(v.epithet)} · 선봉장</small><p>${esc(v.oneLine)}</p></div></div>
              <div class="setup-hero">${portrait(fid, gId, g.name, 'sm')}<div><b>${esc(g.name)}</b> <small class="hero-ep">${esc(g.epithet)} · 수비장</small><p>${esc(g.oneLine)}</p></div></div>
            </div>
          </div>`;
        })()}
        <p class="muted">${esc(scenario.subtitle)} · 승리 조건: ${esc(scenario.victoryRule.description)}</p>
        <p class="muted">⚔ 전쟁을 시작하면 즉위 직후 일어난 <b>내부 반란 진압전(전투 튜토리얼)</b>으로 바로 돌입하며, 승리 후 전략 시뮬레이션 지도로 이동합니다.</p>`,
      right: `<label>전쟁 시드 <input data-change="setup-seed" type="number" step="1" value="${setupForm.seed}"></label>
        <div class="orders">
          <button class="primary big" data-act="start">⚔ 전쟁 시작</button>
          <button data-act="load" ${game.hasSave ? '' : 'disabled'}>저장된 전황 불러오기</button>
          <button data-act="combat-tutorial-open">⚔ 내부 반란 진압 튜토리얼 (전투 연습)</button>
          <button data-act="del-open">첫 위임 — 장군에게 맡기고 보고를 기다린다</button>
          <button data-act="arena-open">전투 시험장 (자유 모의전)</button>
        </div>`,
    },
    overlay: modalOverlay(game),
  };
};
