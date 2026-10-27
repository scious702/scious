// World reactions (a dialogue box under the map) and the campaign end card.
import { VICTORY_NAME, statecraftVictory } from '../../regional/index.ts';
import { CAMPAIGN_FACTION_CONTENT } from '../../regional/campaign-content.ts';
import { HUMAN_SCENARIOS, buildHumanFunSessionSummary } from '../../regional/index.ts';
import type { StrategicReaction } from '../../graphics/strategic-reactions.ts';
import { emblem, portrait } from '../art.ts';
import type { Game } from '../game.ts';
import type { Frame } from '../layout.ts';
import { mapStage } from '../map.ts';
import { esc, factionName, territoryContent } from '../text.ts';
import { topBar } from './common.ts';

export const reactionFrame = (game: Game, reaction: StrategicReaction): Frame => {
  const view = game.view;
  const faction = CAMPAIGN_FACTION_CONTENT[reaction.factionId];
  const speaker = faction?.commanders[reaction.speakerId];
  const name = speaker?.name ?? faction?.name ?? factionName(reaction.factionId);
  const territory = reaction.territoryId ? view.territories.find(t => t.id === reaction.territoryId) : undefined;
  return {
    screen: 'reaction',
    top: topBar(game),
    stage: mapStage(game),
    panel: {
      left: `<div class="speaker">${portrait(reaction.factionId, reaction.speakerId, name, 'lg')}</div>`,
      center: `<p class="kicker">${emblem(reaction.factionId)}${esc(factionName(reaction.factionId))}${territory ? ` · ${esc(territory.name)}${territoryContent(territory.id)?.shortRole ? ` · ${esc(territoryContent(territory.id).shortRole)}` : ''}` : ''}</p>
        <h2>${esc(reaction.headline)}</h2>
        <p class="speech"><b>${esc(name)}</b>${speaker?.role ? ` <small>${esc(speaker.role)}</small>` : ''}<br>“${esc(reaction.line)}”</p>`,
      right: `<div class="orders"><button class="primary big" data-act="reaction-ok">계속</button><small class="muted">라운드 ${reaction.round} · 판도 변화 ${game.reactions.length > 1 ? `(남은 ${game.reactions.length - 1})` : ''}</small></div>`,
    },
  };
};

export const winnerOverlay = (game: Game): string | undefined => {
  if (!game.session) return undefined;
  const view = game.view;
  const winner = view.winnerFactionId;
  if (!winner || game.winnerDismissed) return undefined;
  const won = winner === view.playerFactionId;
  const how = statecraftVictory(game.session.world)?.kind;
  const scenario = HUMAN_SCENARIOS[game.scenarioId];
  const s = buildHumanFunSessionSummary(game.session);
  const stat = (label: string, value: string | number) => `<div><small>${label}</small><b>${value}</b></div>`;
  return `
    <div class="dialog-backdrop"></div>
    <section class="dialog end-card ${won ? 'won' : 'lost'}" role="dialog" aria-label="캠페인 종료">
      <div class="end-emblem">${emblem(winner)}</div>
      <h2>${won ? '승리' : '패배'}</h2>
      <p><b>${esc(factionName(winner))}</b>이(가) ${how ? `<b>${esc(VICTORY_NAME[how])}</b>(으)로 ` : ''}승리했습니다.</p>
      <p>${esc(won ? scenario.victoryBriefs[view.playerFactionId] ?? '' : scenario.defeatBriefs[view.playerFactionId] ?? '')}</p>
      <div class="stat-grid">
        ${stat('라운드', view.round)}${stat('공격', s.attacks)}${stat('정찰', s.scouts)}${stat('재배치', s.redeploys)}
        ${stat('내 점령', s.playerCaptures)}${stat('영지 상실', s.playerTerritoriesLost)}${stat('교전 세력', `${s.rivalFactionsEngaged}/${view.factionOrder.length - 1}`)}${stat('AI끼리 전투', s.aiVsAiBattles)}
      </div>
      <div class="row">
        <button class="primary" data-act="quit">새 전쟁</button>
        <button data-act="copy-summary">기록 복사</button>
        <button data-act="winner-close">지도 돌아보기</button>
      </div>
    </section>`;
};
