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
    top: null,
    stage: mapStage(game),
    panel: { center: '' },
    overlay: `<div class="sh-overlay">
      <header class="sh-top">${topBar(game)}</header>
      <div class="sh-bottom">
        <section class="sh-reaction">
          <div class="sh-react-portrait">${portrait(reaction.factionId, reaction.speakerId, name, 'md')}</div>
          <div class="sh-react-body">
            <div class="kicker">${emblem(reaction.factionId)}${esc(factionName(reaction.factionId))}${territory ? ` · ${esc(territory.name.split(' · ').at(-1)!)}` : ''} · R${reaction.round}</div>
            <h3>${esc(reaction.headline)}</h3>
            <p class="speech"><b>${esc(name)}</b>${speaker?.role ? ` <small>${esc(speaker.role)}</small>` : ''} “${esc(reaction.line)}”</p>
          </div>
          <button class="primary big sh-react-ok" data-act="reaction-ok">계속${game.reactions.length > 1 ? ` (${game.reactions.length - 1})` : ''}</button>
        </section>
      </div>
    </div>`,
  };
};

/** What each way of winning means, said for the one who won (or to the one who lost to it). */
const VICTORY_BRIEF: Record<'conquest' | 'prosperity' | 'overlord' | 'chronicle', (name: string, won: boolean) => string> = {
  conquest: (n, won) => won ? '서부의 절반이 넘는 땅이 한 깃발 아래 섰다. 남은 나라들은 이제 그 뜻을 살펴야 한다.' : `${n}이(가) 서부의 절반을 넘게 차지했다. 우리의 전쟁은 그 그늘에서 끝났다.`,
  prosperity: (n, won) => won ? '곳간과 금고가 넘치는 나라를 칼로 꺾을 수 있는 이웃은 더 없었다.' : `${n}의 번영 앞에서 다른 나라들은 끝내 따라잡지 못했다.`,
  overlord: (n, won) => won ? '동맹과 조공국이 한 궁정을 바라보게 되었다. 서부의 일은 이제 그 자리에서 정해진다.' : `${n}이(가) 동맹과 조공국을 거느리고 서부의 맹주가 되었다.`,
  chronicle: (n, won) => won ? '긴 전쟁이 끝났을 때, 연대기는 이 나라의 이름을 가장 길게 적었다.' : `긴 전쟁이 끝났고, 연대기는 ${n}의 이름을 가장 길게 적었다.`,
};

export const winnerOverlay = (game: Game): string | undefined => {
  if (!game.session) return undefined;
  const view = game.view;
  const winner = view.winnerFactionId;
  if (game.winnerDismissed) return undefined;
  if (!winner && view.defeatReason) return defeatCard(game);
  if (!winner) return undefined;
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
      <p>${esc(how && how !== 'total' ? VICTORY_BRIEF[how](factionName(winner), won) : won ? scenario.victoryBriefs[view.playerFactionId] ?? '' : scenario.defeatBriefs[view.playerFactionId] ?? '')}</p>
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

/** The player's realm is gone: the war ends for them. */
const defeatCard = (game: Game): string => {
  const view = game.view;
  const s = buildHumanFunSessionSummary(game.session!);
  const scenario = HUMAN_SCENARIOS[game.scenarioId];
  const stat = (label: string, value: string | number) => `<div><small>${label}</small><b>${value}</b></div>`;
  const why = view.defeatReason === 'no_forces' ? '지휘할 부대를 모두 잃었습니다.' : '영지와 전선을 모두 잃었습니다.';
  return `
    <div class="dialog-backdrop"></div>
    <section class="dialog end-card lost" role="dialog" aria-label="캠페인 종료">
      <div class="end-emblem">${emblem(view.playerFactionId)}</div>
      <h2>패배</h2>
      <p><b>${esc(factionName(view.playerFactionId))}</b> · R${view.round} · ${why}</p>
      <p>${esc(scenario.defeatBriefs[view.playerFactionId] ?? '')}</p>
      <div class="stat-grid">
        ${stat('버틴 라운드', view.round)}${stat('공격', s.attacks)}${stat('정찰', s.scouts)}${stat('내 점령', s.playerCaptures)}
        ${stat('영지 상실', s.playerTerritoriesLost)}${stat('교전 세력', `${s.rivalFactionsEngaged}/${view.factionOrder.length - 1}`)}
      </div>
      <div class="row">
        <button class="primary" data-act="quit">새 전쟁</button>
        <button data-act="copy-summary">기록 복사</button>
        <button data-act="winner-close">지도 돌아보기</button>
      </div>
    </section>`;
};
