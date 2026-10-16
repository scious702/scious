import { CAMPAIGN_FACTION_CONTENT as FACTION_PRESENTATION_CONTENT, CAMPAIGN_TERRITORY_CONTENT as TERRITORY_PRESENTATION_CONTENT } from '../regional/campaign-content.ts';
import {
  CAMPAIGN_MOMENT_CONTENT,
  HUMAN_SCENARIOS,
  PROTOTYPE_HOME_TERRITORIES,
} from '../regional/index.ts';
import type {
  FactionId,
  HumanScenarioId,
  HumanPlayView,
  HumanPublicDevelopment,
  TerritoryId,
} from '../regional/index.ts';

export type StrategicReactionKind =
  | 'territory_captured'
  | 'commander_routed'
  | 'commander_destroyed'
  | 'home_breached'
  | 'home_lost'
  | 'two_front_pressure'
  | 'one_territory_left'
  | 'rival_home_captured'
  | 'near_victory';

export interface StrategicReaction {
  id: string;
  round: number;
  factionId: FactionId;
  speakerId: string;
  territoryId?: TerritoryId;
  kind: StrategicReactionKind;
  headline: string;
  line: string;
}

const commanderIdForForce = (forceId: string): string => `${forceId}_commander`;
const guardCommanderId = (factionId: FactionId): string => `${factionId}_guard_commander`;

const PUBLIC_CAPTURE_REACTION: Record<FactionId, string> = {
  kingdom: '국경의 깃발이 바뀌었습니다. 새 영지를 얻은 만큼 반대쪽 전선도 다시 봐야 합니다.',
  empire: '판도가 움직였습니다. 새 영지는 지켜낼 때 비로소 제국의 전선이 됩니다.',
  league: '기회가 영토로 바뀌었습니다. 다른 두 세력이 다음에 어디로 움직일지 바로 봐야 합니다.',
};

const territoryCounts = (view: HumanPlayView): Record<FactionId, number> => {
  const result: Record<FactionId, number> = Object.fromEntries(view.factionOrder.map(id=>[id,0]));
  for (const territory of view.territories) result[territory.ownerFactionId] += 1;
  return result;
};

const commanderLine = (
  factionId: FactionId,
  speakerId: string,
  field: 'captureLine' | 'routedLine' | 'destroyedLine',
): string => FACTION_PRESENTATION_CONTENT[factionId].commanders[speakerId]?.[field]
  ?? FACTION_PRESENTATION_CONTENT[factionId].strategicIdentity;

const reactionPriority: Record<StrategicReactionKind, number> = {
  one_territory_left: 0,
  near_victory: 1,
  home_lost: 2,
  rival_home_captured: 3,
  two_front_pressure: 4,
  home_breached: 5,
  territory_captured: 6,
  commander_destroyed: 7,
  commander_routed: 8,
};

const homeFactionForTerritory = (territoryId: TerritoryId): FactionId | undefined =>
  (Object.entries(PROTOTYPE_HOME_TERRITORIES) as [FactionId, TerritoryId][])
    .find(([, homeTerritoryId]) => homeTerritoryId === territoryId)?.[0];

export function buildStrategicReactions(
  developments: readonly HumanPublicDevelopment[],
  view: HumanPlayView,
  scenarioId: HumanScenarioId = 'three_banners_border_war',
): StrategicReaction[] {
  const result: StrategicReaction[] = [];
  const counts = territoryCounts(view);
  const nearVictoryFactions = new Set<FactionId>();
  const captureAffectedFactions = new Set<FactionId>();
  const scenario = HUMAN_SCENARIOS[scenarioId];
  const victoryRule = scenario.victoryRule;

  for (const item of developments) {
    if (item.kind === 'front_changed' && item.direction === 'advanced') {
      const homeFactionId = homeFactionForTerritory(item.territoryId);
      if (homeFactionId && homeFactionId !== item.attackerFactionId && item.depth >= 1) {
        const speakerId = guardCommanderId(homeFactionId);
        result.push({
          id: `home-breached:${homeFactionId}`,
          round: item.round,
          factionId: homeFactionId,
          speakerId,
          territoryId: item.territoryId,
          kind: 'home_breached',
          headline: CAMPAIGN_MOMENT_CONTENT.homeBreached.title,
          line: CAMPAIGN_MOMENT_CONTENT.homeBreached.line,
        });
      }
      continue;
    }

    if (item.kind === 'territory_captured') {
      captureAffectedFactions.add(item.previousOwnerFactionId);
      captureAffectedFactions.add(item.newOwnerFactionId);
      const speakerId = item.capturingForceId
        ? commanderIdForForce(item.capturingForceId)
        : guardCommanderId(item.newOwnerFactionId);
      const rivalHomeCaptured = victoryRule.kind === 'capture_rival_homes' &&
        victoryRule.homeTerritories[item.newOwnerFactionId] !== item.territoryId &&
        Object.entries(victoryRule.homeTerritories).some(([factionId, territoryId]) =>
          factionId !== item.newOwnerFactionId && territoryId === item.territoryId
        );
      result.push({
        id: `capture:${item.round}:${item.territoryId}:${item.newOwnerFactionId}`,
        round: item.round,
        factionId: item.newOwnerFactionId,
        speakerId,
        territoryId: item.territoryId,
        kind: rivalHomeCaptured ? 'rival_home_captured' : 'territory_captured',
        headline: rivalHomeCaptured
          ? `${TERRITORY_PRESENTATION_CONTENT[item.territoryId].shortRole} 함락`
          : `${TERRITORY_PRESENTATION_CONTENT[item.territoryId].shortRole} 점령`,
        line: rivalHomeCaptured
          ? '경쟁 세력의 중심을 하나 무너뜨렸습니다. 이제 남은 경쟁국 본거지까지 전선을 이어야 전쟁이 끝납니다.'
          : item.capturingForceId
            ? commanderLine(item.newOwnerFactionId, speakerId, 'captureLine')
            : PUBLIC_CAPTURE_REACTION[item.newOwnerFactionId]??' 영지의 소유권이 바뀌었습니다. 새 전선을 확인하십시오.',
      });
      const homeFactionId = homeFactionForTerritory(item.territoryId);
      if (homeFactionId === item.previousOwnerFactionId) {
        result.push({
          id: `home-lost:${homeFactionId}`,
          round: item.round,
          factionId: homeFactionId,
          speakerId: guardCommanderId(homeFactionId),
          territoryId: item.territoryId,
          kind: 'home_lost',
          headline: CAMPAIGN_MOMENT_CONTENT.homeLost.title,
          line: CAMPAIGN_MOMENT_CONTENT.homeLost.line,
        });
      }
      if (
        victoryRule.kind === 'territory_count' &&
        counts[item.newOwnerFactionId] === victoryRule.count - 1
      ) {
        nearVictoryFactions.add(item.newOwnerFactionId);
      }
      continue;
    }

    if (item.kind === 'own_force_routed') {
      const speakerId = commanderIdForForce(item.ownForceId);
      result.push({
        id: `route:${item.round}:${item.ownForceId}`,
        round: item.round,
        factionId: view.playerFactionId,
        speakerId,
        territoryId: item.toTerritoryId,
        kind: 'commander_routed',
        headline: '지휘관 패주',
        line: commanderLine(view.playerFactionId, speakerId, 'routedLine'),
      });
      continue;
    }

    if (item.kind === 'own_force_destroyed') {
      const speakerId = commanderIdForForce(item.ownForceId);
      result.push({
        id: `destroyed:${item.round}:${item.ownForceId}`,
        round: item.round,
        factionId: view.playerFactionId,
        speakerId,
        territoryId: item.fromTerritoryId,
        kind: 'commander_destroyed',
        headline: '부대 소멸',
        line: commanderLine(view.playerFactionId, speakerId, 'destroyedLine'),
      });
      continue;
    }

    if (item.kind === 'own_battle' && (item.opponentStatusAfter === 'routed' || item.opponentStatusAfter === 'destroyed')) {
      const speakerId = commanderIdForForce(item.opponentForceId);
      result.push({
        id: `${item.opponentStatusAfter}:${item.round}:${item.opponentForceId}`,
        round: item.round,
        factionId: item.opponentFactionId,
        speakerId,
        territoryId: item.territoryId,
        kind: item.opponentStatusAfter === 'destroyed' ? 'commander_destroyed' : 'commander_routed',
        headline: item.opponentStatusAfter === 'destroyed' ? '적 부대 소멸' : '적 지휘관 패주',
        line: commanderLine(
          item.opponentFactionId,
          speakerId,
          item.opponentStatusAfter === 'destroyed' ? 'destroyedLine' : 'routedLine',
        ),
      });
    }
  }

  for (const factionId of view.factionOrder) {
    if (captureAffectedFactions.has(factionId) && counts[factionId] === 1) {
      result.push({
        id: `one-territory-left:${factionId}`,
        round: view.round,
        factionId,
        speakerId: guardCommanderId(factionId),
        kind: 'one_territory_left',
        headline: CAMPAIGN_MOMENT_CONTENT.oneTerritoryLeft.title,
        line: CAMPAIGN_MOMENT_CONTENT.oneTerritoryLeft.line,
      });
    }

    const enemyFrontCount = view.territories.filter(territory =>
      territory.ownerFactionId === factionId &&
      territory.activeFront &&
      territory.activeFront.attackerFactionId !== factionId
    ).length;
    if (enemyFrontCount >= 2 && developments.length > 0) {
      result.push({
        id: `two-front-pressure:${factionId}`,
        round: view.round,
        factionId,
        speakerId: guardCommanderId(factionId),
        kind: 'two_front_pressure',
        headline: CAMPAIGN_MOMENT_CONTENT.twoFrontPressure.title,
        line: CAMPAIGN_MOMENT_CONTENT.twoFrontPressure.line,
      });
    }
  }

  for (const factionId of nearVictoryFactions) {
    const speakerId = guardCommanderId(factionId);
    const moment = factionId === view.playerFactionId
      ? CAMPAIGN_MOMENT_CONTENT.playerAtThree
      : CAMPAIGN_MOMENT_CONTENT.rivalAtThree;
    result.push({
      id: `near-victory:${factionId}`,
      round: view.round,
      factionId,
      speakerId,
      kind: 'near_victory',
      headline: scenarioId==='western_campaign'?'서부 제압 임박':moment.title,
      line: scenarioId==='western_campaign'?'49영지 제압과 적 전선 해소가 가까워졌습니다.':moment.line,
    });
  }

  const unique = new Map<string, StrategicReaction>();
  for (const reaction of result) unique.set(reaction.id, reaction);
  return [...unique.values()]
    .sort((a, b) => reactionPriority[a.kind] - reactionPriority[b.kind])
    .slice(0, 2);
}
