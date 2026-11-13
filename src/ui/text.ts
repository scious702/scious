// Player-facing names and sentences. Screens build their copy from these helpers
// so wording changes stay in one place.
import {
  CAMPAIGN_FACTION_CONTENT as FACTIONS,
  CAMPAIGN_TERRITORY_CONTENT as TERRITORIES,
} from '../regional/campaign-content.ts';
import { HUMAN_SCENARIOS } from '../regional/index.ts';
import type {
  FactionId,
  HumanCommandResult,
  HumanLegalCommand,
  HumanPlayView,
  HumanPublicDevelopment,
  HumanScenarioId,
  TerritoryId,
} from '../regional/index.ts';

export const esc = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

export const num = (value: number): string => value.toLocaleString('ko-KR');
export const signed = (value: number): string => `${value >= 0 ? '+' : ''}${value}`;

export const factionName = (factionId: FactionId): string => FACTIONS[factionId]?.name ?? factionId;
export const factionSubtitle = (factionId: FactionId): string => FACTIONS[factionId]?.subtitle ?? '';

export const forceRole = (forceId: string): string =>
  forceId.endsWith('_vanguard') ? '선봉군' : forceId.endsWith('_guard') ? '수비군' : '부대';

export const commanderName = (factionId: FactionId, commanderId: string): string =>
  FACTIONS[factionId]?.commanders[commanderId]?.name ?? forceRole(commanderId.replace(/_commander$/, ''));

export const commanderOf = (factionId: FactionId, commanderId: string) =>
  FACTIONS[factionId]?.commanders[commanderId];

/** Commander name for a force whose commander id is not known (e.g. an enemy report). */
export const forceCommanderName = (factionId: FactionId, forceId: string): string =>
  FACTIONS[factionId]?.commanders[`${forceId}_commander`]?.name ?? forceRole(forceId);

export const factionOfForce = (view: HumanPlayView, forceId: string): FactionId | undefined =>
  view.factionOrder.find(id => forceId.startsWith(`${id}_`));

export const territoryContent = (territoryId: TerritoryId) => TERRITORIES[territoryId];

export const territoryName = (view: HumanPlayView, territoryId: TerritoryId): string =>
  view.territories.find(territory => territory.id === territoryId)?.name ?? territoryId;

export const commandName = (command: Pick<HumanLegalCommand, 'kind' | 'recruitmentMode'>): string => {
  switch (command.kind) {
    case 'ATTACK': return '공격';
    case 'SCOUT': return '정찰';
    case 'REDEPLOY': return '재배치';
    case 'WITHDRAW': return '철수';
    case 'REST': return '재정비';
    case 'RECRUIT': return command.recruitmentMode === 'recreate' ? '재창설' : '충원';
  }
};

export const commandCost = (command: Pick<HumanLegalCommand, 'kind'>): number => command.kind === 'RECRUIT' ? 2 : 1;

export const freshnessName = (freshness: 'CURRENT' | 'RECENT' | 'STALE'): string =>
  freshness === 'CURRENT' ? '최신' : freshness === 'RECENT' ? '최근' : '오래됨';

export const forceStatusName = (force: HumanPlayView['ownForces'][number]): string => {
  if (force.status === 'routed') return '패주';
  if (force.actedThisRound) return '행동 완료';
  return '전투 가능';
};

/**
 * Territories the player can see into now: their own and allies', those next
 * to them, and those a scout or a battle has reported on. Elsewhere the owner
 * is known (captures are public) but not the armies.
 */
export const knownTerritories = (view: HumanPlayView): Set<TerritoryId> => {
  const known = new Set<TerritoryId>();
  const allies = new Set(view.allyFactionIds ?? []);
  for (const t of view.territories) {
    if (t.ownerFactionId !== view.playerFactionId && !allies.has(t.ownerFactionId)) continue;
    known.add(t.id);
    for (const id of t.adjacentTerritoryIds) known.add(id);
  }
  for (const f of view.ownForces) known.add(f.territoryId);
  for (const r of view.enemyReports) known.add(r.believedTerritoryId);
  for (const o of view.emptyTerritoryObservations) known.add(o.territoryId);
  return known;
};

/** Territory counts per faction. Who holds which land is public (every capture is announced). */
export const factionCounts = (view: HumanPlayView): Record<FactionId, number> => {
  const result: Record<FactionId, number> = Object.fromEntries(view.factionOrder.map(id => [id, 0]));
  for (const territory of view.territories) result[territory.ownerFactionId] += 1;
  return result;
};

export const goalLabel = (scenarioId: HumanScenarioId): string => {
  const rule = HUMAN_SCENARIOS[scenarioId].victoryRule;
  return rule.kind === 'territory_count' ? `${rule.count}영지 확보` : '경쟁국 본거지 장악';
};

export const goalProgress = (view: HumanPlayView, scenarioId: HumanScenarioId): string => {
  const rule = HUMAN_SCENARIOS[scenarioId].victoryRule;
  if (rule.kind === 'territory_count') return `${factionCounts(view)[view.playerFactionId]} / ${rule.count}`;
  const rivals = view.factionOrder.filter(id => id !== view.playerFactionId);
  const taken = rivals.filter(id =>
    view.territories.find(t => t.id === rule.homeTerritories[id])?.ownerFactionId === view.playerFactionId).length;
  return `본거지 ${taken} / ${rivals.length}`;
};

export const developmentTerritoryId = (development: HumanPublicDevelopment): TerritoryId => {
  switch (development.kind) {
    case 'own_force_routed': return development.toTerritoryId;
    case 'own_force_destroyed': return development.fromTerritoryId;
    default: return development.territoryId;
  }
};

export const describeDevelopment = (view: HumanPlayView, item: HumanPublicDevelopment): string => {
  switch (item.kind) {
    case 'own_force_rested':
    case 'own_force_recruited': {
      const action = item.kind === 'own_force_rested' ? '재정비' : item.mode === 'recreate' ? '재창설' : '충원';
      return `${forceRole(item.ownForceId)} ${action} · ${territoryName(view, item.territoryId)} · ${num(item.ownStrengthBefore)} → ${num(item.ownStrengthAfter)}`;
    }
    case 'territory_captured': {
      const content = territoryContent(item.territoryId);
      return content?.contentStatus
        ? `${territoryName(view, item.territoryId)} · ${factionName(item.previousOwnerFactionId)} → ${factionName(item.newOwnerFactionId)} · ${content.captureLine}`
        : `${territoryName(view, item.territoryId)}의 지배권이 ${factionName(item.previousOwnerFactionId)}에서 ${factionName(item.newOwnerFactionId)}(으)로 넘어갔습니다.`;
    }
    case 'front_changed': {
      const content = territoryContent(item.territoryId);
      if (item.direction === 'advanced' && content?.contentStatus) {
        return `${territoryName(view, item.territoryId)} · ${factionName(item.attackerFactionId)} ${content.frontAdvanceLine} · 전선 깊이 ${item.depth}.`;
      }
      const verb = item.direction === 'advanced' ? '전진' : item.direction === 'countered' ? '밀려남' : '철수';
      return `${territoryName(view, item.territoryId)} 전선: ${factionName(item.attackerFactionId)} ${verb} · 깊이 ${item.depth}.`;
    }
    case 'own_battle': {
      const enemyAfter = item.opponentStatusAfter === 'destroyed'
        ? '적 전멸'
        : `적 약 ${num(item.opponentEstimatedStrengthAfter)}${item.opponentStatusAfter === 'routed' ? ' · 패주' : ''}`;
      const result = item.result === 'won' ? '승리' : item.result === 'held' ? '방어 성공' : '패배';
      return `${forceRole(item.ownForceId)} 전투 ${result} · 아군 ${num(item.ownStrengthAfter)} · ${enemyAfter}.`;
    }
    case 'own_force_routed':
      return `${forceRole(item.ownForceId)}이(가) 패주해 ${territoryName(view, item.toTerritoryId)}(으)로 물러났습니다.`;
    case 'own_force_recovered':
      return `${forceRole(item.ownForceId)}이(가) ${territoryName(view, item.territoryId)}에서 재편을 마쳤습니다.`;
    case 'own_force_destroyed':
      return `${forceRole(item.ownForceId)}이(가) ${territoryName(view, item.fromTerritoryId)}에서 전멸했습니다.`;
    case 'player_event':
      return `${territoryName(view, item.territoryId)}에서 전략 사건이 발생했습니다.`;
  }
};

export const describeResult = (
  result: HumanCommandResult,
  beforeView: HumanPlayView,
  afterView: HumanPlayView,
  beforeStrength: number,
): string => {
  const target = territoryName(afterView, result.targetTerritoryId);
  const role = forceRole(result.forceId);
  const strength = beforeStrength === result.ownStrengthAfter
    ? `병력 ${num(result.ownStrengthAfter)}`
    : `병력 ${num(beforeStrength)} → ${num(result.ownStrengthAfter)}`;

  switch (result.kind) {
    case 'SCOUT': {
      const seen = result.scoutObservation?.observedForces ?? [];
      if (seen.length === 0) return `정찰 결과 · ${target}: 확인된 적 부대 없음.`;
      return `정찰 결과 · ${target}: ${seen.map(f =>
        `${forceRole(f.forceId)} 약 ${num(f.estimatedStrength)} · ${f.believedStatus === 'routed' ? '패주' : '전투 가능'}`).join(' / ')}.`;
    }
    case 'REDEPLOY': return `${role}을(를) ${target}(으)로 재배치했습니다.`;
    case 'WITHDRAW': return `${role}이(가) 전선을 접고 ${target}(으)로 철수했습니다.`;
    case 'REST':
    case 'RECRUIT':
      return `${role} ${result.kind === 'REST' ? '재정비' : '모집'} 완료 · ${strength} · 명령력 ${result.commandBudgetAfter}`;
  }
  if (result.outcome === 'battle_hold') return `${role}의 ${target} 공격이 저지되었습니다. ${strength}.`;
  const before = beforeView.territories.find(t => t.id === result.targetTerritoryId);
  const after = afterView.territories.find(t => t.id === result.targetTerritoryId);
  if (before && after && before.ownerFactionId !== after.ownerFactionId) return `${role}이(가) ${target}을(를) 점령했습니다. ${strength}.`;
  if (result.activeFrontDepthAfter !== null && after) {
    return `${role}이(가) ${target} 전선을 밀었습니다. ${strength} · 전선 ${result.activeFrontDepthAfter}/${after.controlPoints.length}.`;
  }
  return `${role}의 ${target} 공격이 해결되었습니다. ${strength}.`;
};

/** Final consonant of the last syllable as read aloud: 0 none, 8 ㄹ, other values any other. */
const finalOf = (ch: string): number => {
  if (/[가-힣]/.test(ch)) return (ch.charCodeAt(0) - 0xac00) % 28;
  // Digits read in Sino-Korean: 영 일 이 삼 사 오 육 칠 팔 구. A trailing 0 reads 십/백/천/만.
  return [21, 8, 0, 16, 0, 0, 1, 8, 8, 0][Number(ch)];
};

/** Fixes "이(가)", "을(를)", "은(는)", "과(와)", "(으)로" after Hangul or digits. */
export const josa = (text: string): string =>
  // Closing tags between the word and its particle (<b>name</b>이(가)) are kept and looked past.
  text.replace(/([가-힣]|\d+)((?:<\/[a-z]+>)*)(이\(가\)|을\(를\)|은\(는\)|과\(와\)|\(으\)로)/g, (_, word: string, tags: string, mark: string) => {
    const last = word.length > 1 && /^\d+$/.test(word) && word.endsWith('0') ? 1 : finalOf(word.at(-1)!);
    const has = last !== 0;
    switch (mark) {
      case '이(가)': return word + tags + (has ? '이' : '가');
      case '을(를)': return word + tags + (has ? '을' : '를');
      case '은(는)': return word + tags + (has ? '은' : '는');
      case '과(와)': return word + tags + (has ? '과' : '와');
      default: return word + tags + (has && last !== 8 ? '으로' : '로');
    }
  });
