import { CAMPAIGN_FACTION_CONTENT as FACTION_PRESENTATION_CONTENT, CAMPAIGN_TERRITORY_CONTENT as TERRITORY_PRESENTATION_CONTENT } from '../src/regional/campaign-content.ts';
import { WESTERN_FACTION_IDS } from '../src/regional/western-space.ts';
import { westernForceName } from '../src/regional/western-content.ts';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { encodeHumanSessionSave, decodeHumanSessionSave } from '../src/regional/play-session-save.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import {
  CAMPAIGN_MOMENT_CONTENT,
  CAMPAIGN_COPY,
  CONTROL_POINT_KIND_COPY,
  STRATEGIC_EVENT_PRESENTATION_CONTENT,
} from '../src/regional/human-content.ts';
import {
  advanceToPlayerPhase,
  buildHumanPublicDevelopments,
  buildHumanPlayView,
  createHumanScenarioWorld,
  deserializeRegionalWorldState,
  endHumanPlayerPhase,
  executeHumanCommand,
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  HUMAN_SCENARIOS,
  listHumanLegalCommands,
  previewNextPlayerPhases,
  serializeRegionalWorldState,
} from '../src/regional/index.ts';
import type {
  HumanScenarioId,
  HumanCommand,
  HumanLegalCommand,
  HumanPlayView,
  HumanPlaySession,
  HumanPublicDevelopment,
  FactionId,
  TerritoryId,
} from '../src/regional/index.ts';

const factionLabel: Record<FactionId,string> = Object.fromEntries(Object.entries(FACTION_PRESENTATION_CONTENT).map(([id,c])=>[id,c.name]));

const commanderLabel = (view: HumanPlayView, commanderId: string) =>
  FACTION_PRESENTATION_CONTENT[view.playerFactionId].commanders[commanderId]?.name ?? commanderId;

const commanderPresentationForForce = (view: HumanPlayView, forceId: string) =>
  FACTION_PRESENTATION_CONTENT[view.playerFactionId].commanders[`${forceId}_commander`];

const forceLabel = (forceId: string) => {
  if (westernForceName(forceId)!==forceId) return westernForceName(forceId);
  const [factionId, role] = forceId.split('_');
  const faction = factionId === 'kingdom'
    ? '왕국'
    : factionId === 'empire'
      ? '제국'
      : factionId === 'league'
        ? '연맹'
        : forceId;
  const roleLabel = role === 'vanguard' ? '선봉군' : role === 'guard' ? '수비군' : '';
  return roleLabel ? `${faction} ${roleLabel}` : forceId;
};

const controlPointKindLabel = (kind: 'fort' | 'castle') =>
  CONTROL_POINT_KIND_COPY[kind].label;

const DEFAULT_SAVE_PATH = 'human-play-save.json';

const serializeHumanCliSave = (
  session: HumanPlaySession,
  seenMomentIds: Set<string>,
  scenarioId: HumanScenarioId,
): string =>
  encodeHumanSessionSave({...session,scenarioId},[...seenMomentIds]);

const loadHumanCliSave = (
  serialized: string,
  fallbackSession: HumanPlaySession,
  fallbackSeenMomentIds: Set<string>,
  fallbackScenarioId: HumanScenarioId,
): { session: HumanPlaySession; seenMomentIds: Set<string>; scenarioId: HumanScenarioId } => {
  const decoded=decodeHumanSessionSave(serialized,{...fallbackSession,scenarioId:fallbackScenarioId});
  if('selectionRequired'in decoded)throw new Error('저장된 캠페인의 플레이어 세력을 먼저 선택해야 합니다.');
  if(decoded.session.pendingBattleContact)throw new Error('미해결 접촉 전투는 그래픽 화면에서 마친 뒤 CLI로 불러오십시오. 현재 판은 유지됩니다.');
  const raw=JSON.parse(serialized).format===undefined;
  return {session:decoded.session,scenarioId:decoded.session.scenarioId!,seenMomentIds:new Set(raw?fallbackSeenMomentIds:decoded.seenMomentIds)};
};

const parseFactionId = (value:string|undefined, western=false):FactionId => {
  const ids=western ? WESTERN_FACTION_IDS : ['kingdom','empire','league'];
  const selected=value ? ids.find((id,index)=>value===id || value===String(index+1) || value===factionLabel[id] || (!western && value===['왕국','제국','연맹'][index])) : ids[0];
  if(!selected)throw new Error(`faction must be ${ids.join('/')}`);return selected;
};
const chooseFactionInteractively = async (rl:ReturnType<typeof createInterface>,western=false):Promise<FactionId> => {
  const ids=western ? WESTERN_FACTION_IDS : ['kingdom','empire','league'];
  console.log('\n[세력 선택]');ids.forEach((id,index)=>console.log(`  [${index+1}] ${factionLabel[id]} — ${FACTION_PRESENTATION_CONTENT[id].subtitle}`));
  return parseFactionId((await rl.question(`세력 선택 (Enter = ${factionLabel[ids[0]]}): `)).trim(),western);
};

const parseScenarioId = (value: string | undefined): HumanScenarioId => {
  if(value==='western'||value==='western_campaign')return 'western_campaign';
  if (
    !value ||
    value === 'standard' ||
    value === 'border' ||
    value === 'three_banners_border_war' ||
    value === '1'
  ) {
    return 'three_banners_border_war';
  }
  if (
    value === 'budget1' ||
    value === 'budget-one' ||
    value === 'three_banners_budget_one_experiment' ||
    value === '3'
  ) {
    return 'three_banners_budget_one_experiment';
  }
  if (
    value === 'broken' ||
    value === 'broken_balance' ||
    value === '2'
  ) {
    return 'broken_balance';
  }
  throw new Error('scenario must be standard/broken/budget1 또는 1/2/3');
};

const chooseScenarioInteractively = async (
  rl: ReturnType<typeof createInterface>,
): Promise<HumanScenarioId> => {
  console.log('\n[시나리오 선택]');
  console.log('  [1] 세 깃발의 변경전 — 2/2/2 대칭 출발');
  console.log('  [2] 무너진 균형 — 왕국 3 / 제국 1 / 연맹 2 중반 출발');
  const answer = (await rl.question('시나리오 선택 (Enter = 1): ')).trim();
  return parseScenarioId(answer || '1');
};

const territoryById = (view: HumanPlayView, territoryId: TerritoryId) =>
  view.territories.find(territory => territory.id === territoryId);

const territoryLabel = (view: HumanPlayView, territoryId: TerritoryId) => {
  const territory = territoryById(view, territoryId);
  return territory ? `${territory.name}(${territory.id})` : territoryId;
};

const homeTerritoryByFaction: Record<FactionId, TerritoryId> = {
  kingdom: 'kingdom_home',
  empire: 'empire_home',
  league: 'league_home',
};

interface CampaignMoment {
  id: string;
  title: string;
  line: string;
}

const campaignMomentsNow = (session: HumanPlaySession): CampaignMoment[] => {
  const view = buildHumanPlayView(session);
  if(session.world.campaignId==='western_campaign_v0_1')return [];
  const counts: Record<FactionId, number> = Object.fromEntries(view.factionOrder.map(id=>[id,0]));
  for (const territory of view.territories) counts[territory.ownerFactionId] += 1;

  const moments: CampaignMoment[] = [];
  if (counts[view.playerFactionId] === 3) {
    moments.push({ id: 'player-at-three', ...CAMPAIGN_MOMENT_CONTENT.playerAtThree });
  }

  for (const factionId of view.factionOrder) {
    if (factionId === view.playerFactionId || counts[factionId] !== 3) continue;
    moments.push({
      id: `rival-at-three:${factionId}`,
      title: `${factionLabel[factionId]} — ${CAMPAIGN_MOMENT_CONTENT.rivalAtThree.title}`,
      line: CAMPAIGN_MOMENT_CONTENT.rivalAtThree.line,
    });
  }

  const home = territoryById(view, homeTerritoryByFaction[view.playerFactionId]);
  if (home && home.ownerFactionId !== view.playerFactionId) {
    moments.push({ id: 'home-lost', ...CAMPAIGN_MOMENT_CONTENT.homeLost });
  } else if (
    home?.activeFront &&
    home.activeFront.attackerFactionId !== view.playerFactionId &&
    home.activeFront.depth > 0
  ) {
    moments.push({ id: 'home-breached', ...CAMPAIGN_MOMENT_CONTENT.homeBreached });
  }

  const enemyFrontCount = view.territories.filter(
    territory =>
      territory.ownerFactionId === view.playerFactionId &&
      territory.activeFront &&
      territory.activeFront.attackerFactionId !== view.playerFactionId,
  ).length;
  if (enemyFrontCount >= 2) {
    moments.push({ id: 'two-front-pressure', ...CAMPAIGN_MOMENT_CONTENT.twoFrontPressure });
  }

  if (counts[view.playerFactionId] === 1) {
    moments.push({ id: 'one-territory-left', ...CAMPAIGN_MOMENT_CONTENT.oneTerritoryLeft });
  }

  return moments;
};

const printNewCampaignMoments = (
  session: HumanPlaySession,
  seenMomentIds: Set<string>,
) => {
  const moments = campaignMomentsNow(session).filter(moment => !seenMomentIds.has(moment.id));
  if (moments.length === 0) return;
  console.log('\n[전황 국면]');
  for (const moment of moments) {
    console.log(`- ${moment.title}`);
    console.log(`  ${moment.line}`);
    seenMomentIds.add(moment.id);
  }
};

const printTurnContext = (session: HumanPlaySession, view: HumanPlayView) => {
  console.log(`\n=== Seed ${session.world.seed} | Round ${view.round} | ${factionLabel[view.playerFactionId]} 지휘 ===`);
  const activeIndex = view.factionOrder.indexOf(view.activeFactionId);
  const markedOrder = view.factionOrder.map((id, index) => {
    if (id === view.activeFactionId) return `> ${factionLabel[id]} [현재]`;
    if (index < activeIndex) return `${factionLabel[id]} [완료]`;
    return `${factionLabel[id]} [예정]`;
  });
  console.log(`이번 Round: ${markedOrder.join(' → ')}`);
  const beforeNextTurn = previewNextPlayerPhases(session).map(factionId => factionLabel[factionId]);
  console.log(
    beforeNextTurn.length > 0
      ? `END 후 다음 내 차례 전: ${beforeNextTurn.join(' → ')} (${beforeNextTurn.length} AI phase)`
      : 'END 후 다음 내 차례 전: AI phase 없음',
  );
  const territoryCounts=Object.fromEntries(view.factionOrder.map(id=>[id,view.territories.filter(t=>t.ownerFactionId===id).length]));
  console.log(`판도: ${view.factionOrder.map(id=>`${factionLabel[id]} ${territoryCounts[id]}/${view.territories.length}`).join(' | ')}`);
  const scenario = HUMAN_SCENARIOS[session.scenarioId ?? 'three_banners_border_war'];
  const victoryRule = scenario.victoryRule;
  if (victoryRule.kind === 'territory_count') {
    const nearWinners = (Object.entries(territoryCounts) as [FactionId, number][])
      .filter(([, count]) => count === victoryRule.count - 1)
      .map(([factionId]) => factionLabel[factionId]);
    if (nearWinners.length > 0) {
      console.log(`승리 임박: ${nearWinners.join(', ')} — 다음 영지 확보 시 승리 조건 달성`);
    }
  } else {
    const rivals = view.factionOrder.filter(factionId => factionId !== view.playerFactionId);
    const progress = rivals.map(factionId => {
      const home = victoryRule.homeTerritories[factionId];
      const captured = view.territories.find(territory => territory.id === home)?.ownerFactionId === view.playerFactionId;
      return `${factionLabel[factionId]} 본거지 ${captured ? '확보' : '미확보'}`;
    });
    console.log(`승리 목표: ${progress.join(' | ')}`);
  }
  console.log(`Command Budget: ${view.commandBudget}/${view.maxCommandBudget}`);
};

const printFactionBrief = (
  session: HumanPlaySession,
  scenarioId?: HumanScenarioId,
) => {
  const view = buildHumanPlayView(session);
  const presentation = FACTION_PRESENTATION_CONTENT[view.playerFactionId];
  const owned = view.territories.filter(territory => territory.ownerFactionId === view.playerFactionId);
  console.log(`\n=== ${factionLabel[view.playerFactionId]} | ${presentation.subtitle} ===`);
  console.log(presentation.opening);
  console.log(`\n${presentation.strategicIdentity}`);
  if (scenarioId) {
    console.log(`\n[이번 시나리오] ${HUMAN_SCENARIOS[scenarioId].factionBriefs[view.playerFactionId]}`);
  }

  console.log('\n[지휘부]');
  for (const force of view.ownForces) {
    const commander = presentation.commanders[force.commanderId];
    console.log(
      `- ${commanderLabel(view, force.commanderId)} | ${forceLabel(force.id)} | ${territoryLabel(view, force.territoryId)} | 병력 ${force.strength}`,
    );
    if (commander) console.log(`  ${commander.oneLine}`);
  }

  console.log('\n[현재 영토]');
  for (const territory of owned) {
    const content = TERRITORY_PRESENTATION_CONTENT[territory.id];
    const borders = territory.adjacentTerritoryIds
      .map(id => territoryById(view, id)!)
      .filter(adjacent => adjacent.ownerFactionId !== view.playerFactionId)
      .map(adjacent => `${adjacent.name}/${factionLabel[adjacent.ownerFactionId]}`);
    console.log(
      `- ${territory.name} — ${content.shortRole}${borders.length > 0 ? ` | 적 접경: ${borders.join(', ')}` : ''}`,
    );
    console.log(`  ${content.geography}`);
  }

  console.log('\n[초기 정보 요약]');
  const relevantReports = view.enemyReports
    .filter(report =>
      owned.some(territory => territory.adjacentTerritoryIds.includes(report.believedTerritoryId)),
    );
  if (relevantReports.length === 0) {
    console.log('- 접경 적 부대에 대한 직접 보고 없음');
  } else {
    for (const report of relevantReports) {
      console.log(
        `- ${forceLabel(report.forceId)} | ${territoryLabel(view, report.believedTerritoryId)} | 약 ${report.estimatedStrength} | ${report.freshness}`,
      );
    }
  }
};

const printScenarioBrief = (
  session: HumanPlaySession,
  scenarioId: HumanScenarioId,
) => {
  const scenario = HUMAN_SCENARIOS[scenarioId];
  const view = buildHumanPlayView(session);
  console.log(`\n=== ${scenario.title} ===`);
  console.log(scenario.subtitle);
  for (const sentence of scenario.premise) console.log(sentence);
  const totalTerritories = Object.values(scenario.startingTerritoryCounts).reduce((sum, count) => sum + count, 0);
  console.log(
    `시작 판도: 왕국 ${scenario.startingTerritoryCounts.kingdom}/${totalTerritories} | 제국 ${scenario.startingTerritoryCounts.empire}/${totalTerritories} | 연맹 ${scenario.startingTerritoryCounts.league}/${totalTerritories}`,
  );
  console.log(`현재 플레이 세력: ${factionLabel[view.playerFactionId]}`);
  console.log(`[이번 시나리오 역할] ${scenario.factionBriefs[view.playerFactionId]}`);
};

const printFrontline = (view: HumanPlayView) => {
  const fronts = view.territories.filter(territory => territory.activeFront);
  console.log('\n[전선]');
  if (fronts.length === 0) {
    console.log('- 현재 activeFront 없음');
  }
  for (const territory of fronts) {
    const front = territory.activeFront!;
    const nextPoint = territory.controlPoints[front.depth];
    const nextText = nextPoint
      ? `${nextPoint.name} [${controlPointKindLabel(nextPoint.kind)}]`
      : '완전 점령 직전';
    console.log(
      `- ${territory.name}(${territory.id}) | owner=${factionLabel[territory.ownerFactionId]} | ${factionLabel[front.attackerFactionId]} ${front.depth}/${front.totalControlPoints} | 다음 거점: ${nextText}`,
    );
  }

  const exposed = view.territories.filter(territory =>
    territory.ownerFactionId === view.playerFactionId &&
    !view.ownForces.some(force => force.status === 'ready' && force.territoryId === territory.id),
  );
  if (exposed.length > 0) {
    console.log(`[아군 ready 공백] ${exposed.map(territory => `${territory.name}(${territory.id})`).join(', ')}`);
  }
};

const printMap = (view: HumanPlayView) => {
  const shortFaction: Record<FactionId, string> = {
    kingdom: '왕국',
    empire: '제국',
    league: '연맹',
  } as const;
  const node = (territoryId: TerritoryId) => {
    const territory = territoryById(view, territoryId)!;
    const front = territory.activeFront ? '*' : '';
    return `[${territory.name}${front}/${shortFaction[territory.ownerFactionId]}]`;
  };

  console.log('\n[판도 개요]  * = activeFront');
  if (view.territories.some(territory => territory.id === 'kingdom_league_frontier')) {
    console.log(`${node('kingdom_home')} -- ${node('kingdom_frontier')} -- ${node('empire_kingdom_frontier')} -- ${node('empire_home')}`);
    console.log('        |                                                                          |');
    console.log(`${node('kingdom_league_frontier')} -- ${node('league_frontier')} -- ${node('league_home')} -- ${node('league_empire_frontier')} -- ${node('empire_frontier')}`);
  } else if (view.territories.some(territory=>territory.id==='kingdom_home')) {
    console.log(`${node('kingdom_home')} -- ${node('kingdom_frontier')} -- ${node('empire_home')}`);
    console.log('        |                                      |');
    console.log(`${node('league_frontier')} -- ${node('league_home')} -- ${node('empire_frontier')}`);
  } else {
    console.log('서부 15국 · 49영지 · 통로는 아래 인접 목록을 따릅니다.');
  }

  console.log('\n[전체 영지]');
  for (const territory of view.territories) {
    const front = territory.activeFront
      ? ` | 전선 ${factionLabel[territory.activeFront.attackerFactionId]} ${territory.activeFront.depth}/${territory.activeFront.totalControlPoints}`
      : '';
    const adjacent = territory.adjacentTerritoryIds
      .map(id => territoryById(view, id)?.name ?? id)
      .join(', ');
    const points = territory.controlPoints
      .map(point => `${point.name}[${controlPointKindLabel(point.kind)}]`)
      .join(' → ');
    console.log(
      `${territory.name}(${territory.id}) | ${TERRITORY_PRESENTATION_CONTENT[territory.id].shortRole} | owner=${factionLabel[territory.ownerFactionId]}${front}`,
    );
    console.log(`  인접: ${adjacent} | 거점: ${points}`);
  }
};

const printTerritoryDetail = (
  session: HumanPlaySession,
  territoryId: TerritoryId,
) => {
  const view = buildHumanPlayView(session);
  const territory = territoryById(view, territoryId);
  if (!territory) return;
  const content = TERRITORY_PRESENTATION_CONTENT[territory.id];

  console.log(`\n=== ${territory.name}(${territory.id}) — ${content.shortRole} ===`);
  console.log(content.geography);
  console.log(`의미: ${content.stakes}`);
  console.log(`현재 소유: ${factionLabel[territory.ownerFactionId]}`);
  console.log(`인접: ${territory.adjacentTerritoryIds.map(id => territoryLabel(view, id)).join(', ')}`);
  console.log(
    `거점: ${territory.controlPoints.map(point => `${point.name}[${controlPointKindLabel(point.kind)}]`).join(' → ')}`,
  );

  if (territory.activeFront) {
    const front = territory.activeFront;
    const nextPoint = territory.controlPoints[front.depth];
    console.log(
      `전선: ${factionLabel[front.attackerFactionId]} ${front.depth}/${front.totalControlPoints}${nextPoint ? ` | 다음 ${nextPoint.name}[${controlPointKindLabel(nextPoint.kind)}]` : ''}`,
    );
  } else {
    console.log('전선: 없음');
  }

  const ownHere = view.ownForces.filter(force => force.territoryId === territory.id);
  if (ownHere.length > 0) {
    console.log('아군:');
    for (const force of ownHere) {
      console.log(`- ${forceLabel(force.id)} | 병력 ${force.strength} | ${force.status}`);
    }
  }

  const reports = view.enemyReports.filter(report => report.believedTerritoryId === territory.id);
  const empty = view.emptyTerritoryObservations.find(observation => observation.territoryId === territory.id);
  console.log('정보:');
  if (reports.length > 0) {
    for (const report of reports) {
      console.log(
        `- ${forceLabel(report.forceId)} 약 ${report.estimatedStrength} ${report.believedStatus.toUpperCase()} | ${report.freshness} | 관측 R${report.observedAtRound}`,
      );
    }
  } else if (empty) {
    console.log(`- 적 부대 미발견 | ${empty.freshness} | 관측 R${empty.observedAtRound}`);
  } else {
    console.log('- 이 영지의 적 부대 정보 없음');
  }
};

const printHelp = () => {
  console.log('\n[도움말]');
  console.log(`목표: ${CAMPAIGN_COPY.victory}`);
  console.log('전초 영지는 거점 1개, Home 영지는 전초 → 성채의 거점 2개입니다.');
  console.log(CAMPAIGN_COPY.frontCommitment);
  console.log('ready 부대는 이번 턴에 행동했더라도 자기 위치에서 자동 방어합니다.');
  console.log('enemy activeFront가 있는 자기 영지의 ready defender는 전선이 해소되기 전 다른 영지 ATTACK/REDEPLOY를 할 수 없습니다.');
  console.log(CAMPAIGN_COPY.incompleteIntel);
  console.log(CAMPAIGN_COPY.threeFactionPressure);
  console.log('Command Budget과 행동 가능한 부대를 남긴 채 end하는 것도 합법입니다.');
  console.log('\n명령:');
  console.log('  번호              현재 legal 목록의 해당 명령 실행');
  console.log('  status            현재 턴/전선/아군/정보 브리핑');
  console.log('  scenario          현재 시나리오 전제/시작 판도/세력 역할');
  console.log('  brief             현재 세력 브리핑 다시 보기');
  console.log('  map               전체 영지, 인접 관계, 거점 구조');
  console.log('  inspect T         영지 T의 지리/거점/공개 전선/보유 정보 상세');
  console.log('  intel             적 마지막 보고');
  console.log('  log               최근 공개 전황 기록');
  console.log('  legal             현재 실행 가능한 명령');
  console.log('  save [FILE]       현재 캠페인 저장');
  console.log('  load [FILE]       저장된 캠페인 불러오기');
  console.log('  attack F T        부대 F로 영지 T 공격');
  console.log('  withdraw F T      activeFront 공격군을 진입 영지 T로 철수');
  console.log('  scout F T         부대 F로 영지 T 정찰');
  console.log('  redeploy F T      부대 F를 아군 인접 영지 T로 재배치');
  console.log('  rest F T          서부 재정비 · Budget 1 · 최대 병력 10% 회복');
  console.log('  recruit F T       서부 충원/재창설 · Budget 2 · 최대 병력 25%');
  console.log('  end               남은 행동을 포기하고 턴 종료');
  console.log('  help / rules      이 도움말 다시 보기');
  console.log('  quit              세션 종료');
  console.log('\n시작 예시:');
  console.log('  pnpm play:human 42 kingdom');
  console.log('  pnpm play:human 42 empire');
  console.log('  pnpm play:human 42 league');
  console.log('  pnpm play:human 42 kingdom broken');
};

const printOwnForces = (view: HumanPlayView) => {
  console.log('\n[아군]');
  for (const force of view.ownForces) {
    const territory = territoryById(view, force.territoryId);
    const committed =
      territory?.activeFront?.attackerFactionId === view.playerFactionId &&
      territory.ownerFactionId !== view.playerFactionId;
    const defendingFront =
      territory?.ownerFactionId === view.playerFactionId &&
      !!territory.activeFront &&
      territory.activeFront.attackerFactionId !== view.playerFactionId;
    const availability = force.status === 'routed'
      ? '[패주]'
      : force.actedThisRound
        ? '[행동완료]'
        : '[행동가능]';
    console.log(
      `${forceLabel(force.id)}(${force.id}) | 지휘 ${commanderLabel(view, force.commanderId)} | ${territoryLabel(view, force.territoryId)} | 병력 ${String(force.strength).padStart(4)} | ${availability}${committed ? ' [전선투입]' : ''}${defendingFront ? ' [수비고정]' : ''}`,
    );
    if (force.status === 'routed') {
      const blockingReady = view.ownForces.find(
        other =>
          other.id !== force.id &&
          other.status === 'ready' &&
          other.territoryId === force.territoryId,
      );
      if (territory?.ownerFactionId !== view.playerFactionId) {
        console.log('  ↳ 재편 불가: 현재 영지가 더 이상 아군 소유가 아님');
      } else if (force.routedAtRound !== null && view.round <= force.routedAtRound) {
        console.log(`  ↳ 재편 대기: R${force.routedAtRound + 1} 이후 자기 faction phase 시작부터 가능`);
      } else if (blockingReady) {
        console.log(`  ↳ 재편 대기: 같은 영지의 ${forceLabel(blockingReady.id)} ready 배치가 공간을 차지함`);
      } else {
        console.log('  ↳ 재편 대기: 다음 자기 faction phase 시작에 조건을 다시 확인');
      }
    }
  }
};

const printIntel = (view: HumanPlayView) => {
  console.log('\n[적 마지막 보고]');
  if (view.enemyReports.length === 0) {
    console.log('- 보유한 적 부대 보고 없음');
  }
  for (const report of view.enemyReports) {
    const age = report.ageRounds === 0 ? '이번 Round' : `${report.ageRounds}R 전`;
    console.log(
      `${forceLabel(report.forceId)}(${report.forceId}) | ${territoryLabel(view, report.believedTerritoryId)} | 약 ${String(report.estimatedStrength).padStart(4)} | ${report.believedStatus.toUpperCase()} | ${report.freshness} (${age}, 관측 R${report.observedAtRound})`,
    );
  }

  if (view.emptyTerritoryObservations.length > 0) {
    console.log('\n[최근 빈 영지 확인]');
    for (const observation of view.emptyTerritoryObservations) {
      const age = observation.ageRounds === 0 ? '이번 Round' : `${observation.ageRounds}R 전`;
      console.log(
        `${territoryLabel(view, observation.territoryId)} | 적 부대 미발견 | ${observation.freshness} (${age}, 관측 R${observation.observedAtRound})`,
      );
    }
  }
};

const printStatus = (session: HumanPlaySession) => {
  const view = buildHumanPlayView(session);
  printTurnContext(session, view);
  printFrontline(view);
  printOwnForces(view);
  printIntel(view);

  if (view.winnerFactionId) {
    console.log(`\n*** ${factionLabel[view.winnerFactionId]} 캠페인 승리 조건 달성 ***`);
  }
};

const printCampaignEnd = (
  session: HumanPlaySession,
  scenarioId?: HumanScenarioId,
) => {
  const view = buildHumanPlayView(session);
  if (!view.winnerFactionId && !view.defeatReason) return;
  const developments = buildHumanPublicDevelopments(session, 0);
  const scenario = scenarioId ? HUMAN_SCENARIOS[scenarioId] : undefined;
  const counts = {
    kingdom: view.territories.filter(territory => territory.ownerFactionId === 'kingdom').length,
    empire: view.territories.filter(territory => territory.ownerFactionId === 'empire').length,
    league: view.territories.filter(territory => territory.ownerFactionId === 'league').length,
  };
  console.log(`\n=== 캠페인 종료 | ${view.defeatReason ? '플레이어 패배: '+view.defeatReason : factionLabel[view.winnerFactionId!]+' 승리'} ===`);
  if (scenario) console.log(`${scenario.title}`);
  console.log(
    view.winnerFactionId === view.playerFactionId
      ? scenario?.victoryBriefs[view.playerFactionId] ?? FACTION_PRESENTATION_CONTENT[view.playerFactionId].victoryLine
      : scenario?.defeatBriefs[view.playerFactionId] ?? FACTION_PRESENTATION_CONTENT[view.playerFactionId].defeatLine,
  );
  console.log(`종료 Round: ${view.round}`);
  console.log(`최종 판도: ${view.factionOrder.map(id=>`${factionLabel[id]} ${view.territories.filter(t=>t.ownerFactionId===id).length}/${view.territories.length}`).join(' | ')}`);

  const captures = developments.filter(item => item.kind === 'territory_captured');
  const ownBattles = developments.filter(item => item.kind === 'own_battle');
  const ownRouted = developments.filter(item => item.kind === 'own_force_routed').length;
  const ownRecovered = developments.filter(item => item.kind === 'own_force_recovered').length;
  const ownDestroyed = developments.filter(item => item.kind === 'own_force_destroyed').length;
  const playerEvents = developments.filter(item => item.kind === 'player_event').length;
  const battleResults = {
    won: ownBattles.filter(item => item.kind === 'own_battle' && item.result === 'won').length,
    held: ownBattles.filter(item => item.kind === 'own_battle' && item.result === 'held').length,
    lost: ownBattles.filter(item => item.kind === 'own_battle' && item.result === 'lost').length,
  };

  console.log('\n[전쟁 기록]');
  console.log(`- 영지 소유권 변경 ${captures.length}회`);
  console.log(
    `- 아군 전투 ${ownBattles.length}회 | 공격 승리 ${battleResults.won} | 방어 성공 ${battleResults.held} | 패배 ${battleResults.lost}`,
  );
  console.log(`- 아군 패주 ${ownRouted} | 재편 ${ownRecovered} | 소멸 ${ownDestroyed}`);
  console.log(`- 획득한 전략 정보 사건 ${playerEvents}`);

  if (captures.length > 0) {
    const firstCapture = captures[0];
    const lastCapture = captures[captures.length - 1];
    console.log('\n[판도를 바꾼 점령]');
    printDevelopmentItem(view, firstCapture);
    if (lastCapture !== firstCapture) printDevelopmentItem(view, lastCapture);
  }

  console.log(`\n[${factionLabel[view.playerFactionId]} 최종 전력]`);
  for (const force of view.ownForces) {
    console.log(
      `- ${forceLabel(force.id)} | ${territoryLabel(view, force.territoryId)} | 병력 ${force.strength} | ${force.status === 'ready' ? '전투가능' : '패주'}`,
    );
  }
  printMap(view);
};

const commandOrder: Record<HumanLegalCommand['kind'], number> = {
  ATTACK: 0,
  WITHDRAW: 1,
  REDEPLOY: 2,
  SCOUT: 3,
  REST: 4,
  RECRUIT: 5,
};

const orderedLegalCommands = (session: HumanPlaySession): HumanLegalCommand[] =>
  listHumanLegalCommands(session).sort((a, b) => {
    if (a.forceId !== b.forceId) return a.forceId < b.forceId ? -1 : 1;
    const kindDiff = commandOrder[a.kind] - commandOrder[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.targetTerritoryId < b.targetTerritoryId ? -1 : a.targetTerritoryId > b.targetTerritoryId ? 1 : 0;
  });

const freshnessRank = {
  CURRENT: 0,
  RECENT: 1,
  STALE: 2,
  UNKNOWN: 3,
} as const;

const territoryIntelLabel = (
  view: HumanPlayView,
  territoryId: TerritoryId,
): 'CURRENT' | 'RECENT' | 'STALE' | 'UNKNOWN' => {
  const labels: ('CURRENT' | 'RECENT' | 'STALE')[] = [];
  for (const report of view.enemyReports) {
    if (report.believedTerritoryId === territoryId) labels.push(report.freshness);
  }
  for (const observation of view.emptyTerritoryObservations) {
    if (observation.territoryId === territoryId) labels.push(observation.freshness);
  }
  if (labels.length === 0) return 'UNKNOWN';
  return [...labels].sort((a, b) => freshnessRank[a] - freshnessRank[b])[0];
};

const legalContext = (
  view: HumanPlayView,
  command: HumanLegalCommand,
): string => {
  const force = view.ownForces.find(candidate => candidate.id === command.forceId);
  const current = force ? territoryById(view, force.territoryId) : undefined;
  const target = territoryById(view, command.targetTerritoryId);
  if (command.kind === 'RECRUIT') {
    const max = force?.maxStrength ?? (command.forceId.endsWith('_vanguard') ? 5000 : 4500);
    const before = force?.strength ?? 0;
    return `${command.recruitmentMode==='recreate'?'재창설':'충원'} · Budget 2 | 병력 ${before} → ${Math.min(max,before+Math.ceil(max*0.25))}`;
  }
  if (!force || !current || !target) return '';

  if (command.kind === 'ATTACK') {
    if (
      current.id === target.id &&
      target.ownerFactionId === view.playerFactionId &&
      target.activeFront &&
      target.activeFront.attackerFactionId !== view.playerFactionId
    ) {
      return `반격 | 적 전선 ${target.activeFront.depth}/${target.activeFront.totalControlPoints}`;
    }
    if (
      current.id === target.id &&
      target.activeFront?.attackerFactionId === view.playerFactionId
    ) {
      const nextPoint = target.controlPoints[target.activeFront.depth];
      return nextPoint
        ? `전선 계속 | 다음 ${nextPoint.name}[${controlPointKindLabel(nextPoint.kind)}] | 정보 ${territoryIntelLabel(view, target.id)}`
        : `전선 계속 | 정보 ${territoryIntelLabel(view, target.id)}`;
    }
    const firstPoint = target.controlPoints[0];
    return `새 침공 | ${factionLabel[target.ownerFactionId]} 소유 | 첫 거점 ${firstPoint.name}[${controlPointKindLabel(firstPoint.kind)}] | 정보 ${territoryIntelLabel(view, target.id)}`;
  }

  if (command.kind === 'WITHDRAW') {
    const frontTerritory = current;
    const depth = frontTerritory.activeFront?.depth ?? 0;
    return `전선 ${depth}/${frontTerritory.controlPoints.length} 포기 | ${target.name}로 복귀`;
  }

  if (command.kind === 'REDEPLOY') {
    return `${current.name} 비움 → ${target.name} 배치`;
  }

  const reports = view.enemyReports.filter(report => report.believedTerritoryId === target.id);
  const knownForces = reports.length > 0
    ? reports.map(report => `${forceLabel(report.forceId)} 약${report.estimatedStrength}`).join(', ')
    : view.emptyTerritoryObservations.some(observation => observation.territoryId === target.id)
      ? '마지막 관측에서 적 미발견'
      : '적 부대 보고 없음';
  return `정보 ${territoryIntelLabel(view, target.id)} | ${knownForces}`;
};

const printLegal = (session: HumanPlaySession) => {
  const commands = orderedLegalCommands(session);
  if (commands.length === 0) {
    console.log('현재 실행 가능한 proactive command가 없습니다.');
    return;
  }
  console.log('\n[가능 명령]');
  const view = buildHumanPlayView(session);
  const forceIds = [...new Set(commands.map(command => command.forceId))].sort();
  let commandNumber = 1;
  for (const forceId of forceIds) {
    const force = view.ownForces.find(candidate => candidate.id === forceId);
    console.log(`\n${forceLabel(forceId)}(${forceId})${force ? ` @ ${territoryLabel(view, force.territoryId)}` : ''}`);
    const forceCommands = commands.filter(command => command.forceId === forceId);

    for (const command of forceCommands) {
      const verb =
        command.kind === 'ATTACK' ? '공격' :
        command.kind === 'WITHDRAW' ? '철수' :
        command.kind === 'REDEPLOY' ? '재배치' :
        command.kind === 'REST' ? '재정비' :
        command.kind === 'RECRUIT' ? command.recruitmentMode==='recreate'?'재창설':'충원' :
        '정찰';
      const cliVerb = command.kind.toLowerCase();
      console.log(
        `  [${commandNumber}] ${cliVerb} ${command.forceId} ${command.targetTerritoryId}`,
      );
      console.log(`    ↳ ${verb} → ${territoryLabel(view, command.targetTerritoryId)}`);
      console.log(`      ${legalContext(view, command)}`);
      commandNumber += 1;
    }
  }
  console.log('\n번호만 입력해도 실행됩니다. 행동을 남기고 턴을 끝내려면: end');
};

const printDevelopmentItem = (
  view: HumanPlayView,
  item: HumanPublicDevelopment,
  ownStrengthBefore?: number,
) => {
  if (item.kind === 'territory_captured') {
    console.log(
      `- R${item.round} ${territoryLabel(view, item.territoryId)}: ${factionLabel[item.previousOwnerFactionId]} → ${factionLabel[item.newOwnerFactionId]} 점령`,
    );
    console.log(`  ↳ ${TERRITORY_PRESENTATION_CONTENT[item.territoryId].captureLine}`);
    if (
      item.previousOwnerFactionId !== view.playerFactionId &&
      item.newOwnerFactionId !== view.playerFactionId
    ) {
      console.log('  ↳ 플레이어가 개입하지 않은 전선에서도 판도가 바뀌었다.');
    }
    return;
  }

  if (item.kind === 'front_changed') {
    const directionLabel =
      item.direction === 'advanced' ? '진전' :
      item.direction === 'withdrawn' ? '철수' :
      '후퇴';
    console.log(
      `- R${item.round} ${territoryLabel(view, item.territoryId)}: ${factionLabel[item.attackerFactionId]} 전선 ${directionLabel} → ${item.depth}단계`,
    );
    if (item.direction === 'advanced' && item.depth > 0) {
      console.log(`  ↳ ${TERRITORY_PRESENTATION_CONTENT[item.territoryId].frontAdvanceLine}`);
    } else if (item.direction === 'withdrawn') {
      console.log('  ↳ 공격군이 스스로 전선을 접고 진입로 쪽으로 물러났다.');
    } else if (item.depth === 0) {
      console.log('  ↳ 반격으로 침공 발판이 사라졌다.');
    }
    return;
  }

  if (item.kind === 'own_battle') {
    const resultLabel = item.result === 'won' ? '승리' : item.result === 'held' ? '방어 성공' : '패배';
    if (typeof ownStrengthBefore === 'number') {
      const loss = Math.max(0, ownStrengthBefore - item.ownStrengthAfter);
      const lossPercent = ownStrengthBefore > 0 ? Math.round((loss / ownStrengthBefore) * 100) : 0;
      console.log(
        `- R${item.round} ${territoryLabel(view, item.territoryId)}: ${forceLabel(item.ownForceId)} ${resultLabel} | 병력 ${ownStrengthBefore} → ${item.ownStrengthAfter} (-${loss}, -${lossPercent}%)`,
      );
    } else {
      console.log(
        `- R${item.round} ${territoryLabel(view, item.territoryId)}: ${forceLabel(item.ownForceId)} ${resultLabel}, 현재 병력 ${item.ownStrengthAfter}`,
      );
    }
    return;
  }

  if (item.kind === 'own_force_routed') {
    console.log(
      `- R${item.round} ${forceLabel(item.ownForceId)} 패주 → ${territoryLabel(view, item.toTerritoryId)}`,
    );
    const commander = commanderPresentationForForce(view, item.ownForceId);
    if (commander) console.log(`  ${commander.name}: “${commander.routedLine}”`);
    return;
  }

  if (item.kind === 'own_force_recovered') {
    console.log(
      `- R${item.round} ${forceLabel(item.ownForceId)} 재편 완료 → ${territoryLabel(view, item.territoryId)}`,
    );
    const commander = commanderPresentationForForce(view, item.ownForceId);
    if (commander) console.log(`  ${commander.name}: “${commander.recoveredLine}”`);
    return;
  }

  if (item.kind === 'own_force_destroyed') {
    console.log(
      `- R${item.round} ${forceLabel(item.ownForceId)} 퇴로 상실로 소멸 @ ${territoryLabel(view, item.fromTerritoryId)}`,
    );
    const commander = commanderPresentationForForce(view, item.ownForceId);
    if (commander) console.log(`  ${commander.name}: “${commander.destroyedLine}”`);
    return;
  }

  if(item.kind==='own_force_recruited') {
    console.log(`- R${item.round} ${forceLabel(item.ownForceId)} ${item.mode==='recreate'?'재창설':'충원'}: ${item.ownStrengthBefore} → ${item.ownStrengthAfter}`);
    return;
  }
  if(item.kind==='own_force_rested') {
    console.log(`- R${item.round} ${forceLabel(item.ownForceId)} 재정비: ${item.ownStrengthBefore} → ${item.ownStrengthAfter}`);
    return;
  }
  const event = Object.prototype.hasOwnProperty.call(
    STRATEGIC_EVENT_PRESENTATION_CONTENT,
    item.eventId,
  )
    ? STRATEGIC_EVENT_PRESENTATION_CONTENT[
        item.eventId as keyof typeof STRATEGIC_EVENT_PRESENTATION_CONTENT
      ]
    : undefined;
  console.log(
    `- R${item.round} ${event?.title ?? `정보 이벤트 ${item.eventId}`} @ ${territoryLabel(view, item.territoryId)}`,
  );
  if (event) console.log(`  ↳ ${event.line}`);
};

const printDevelopments = (
  session: HumanPlaySession,
  developments: HumanPublicDevelopment[],
  ownStrengthBeforeByForce?: Map<string, number>,
) => {
  if (developments.length === 0) return;
  const view = buildHumanPlayView(session);
  console.log('\n[지난 사이의 주요 변화]');
  const ledger = ownStrengthBeforeByForce ? new Map(ownStrengthBeforeByForce) : undefined;
  for (const item of developments) {
    const strengthBefore = item.kind === 'own_battle' ? ledger?.get(item.ownForceId) : undefined;
    printDevelopmentItem(view, item, strengthBefore);
    if (item.kind === 'own_battle') ledger?.set(item.ownForceId, item.ownStrengthAfter);
    if (item.kind === 'own_force_destroyed') ledger?.delete(item.ownForceId);
  }
};

const printRecentLog = (session: HumanPlaySession, limit = 12) => {
  const developments = buildHumanPublicDevelopments(session, 0);
  if (developments.length === 0) {
    console.log('\n[공개 전황 기록] 아직 기록된 주요 변화가 없습니다.');
    return;
  }
  const recent = developments.slice(-limit);
  console.log(`\n[공개 전황 기록 | 최근 ${recent.length}건]`);
  const view = buildHumanPlayView(session);
  for (const item of recent) printDevelopmentItem(view, item);
};

const commandOutcomeLabel = {
  battle_win_or_advance: '공격 성공 / 전선 진전',
  battle_hold: '공격 저지됨',
  unopposed_advance: '무수비 진전',
  scout_resolved: '정찰 완료',
  redeployed: '재배치 완료',
  withdrawn: '전선 철수 완료',
  rested: '재정비 완료',
  recruited: '모집 완료',
} as const;

const executeAndPrintHumanCommand = (
  session: HumanPlaySession,
  command: HumanCommand,
  seenMomentIds: Set<string>,
  scenarioId?: HumanScenarioId,
) => {
  const beforeView = buildHumanPlayView(session);
  const beforeForce = beforeView.ownForces.find(force => force.id === command.forceId);
  const beforeTarget = territoryById(beforeView, command.targetTerritoryId);
  const commander = beforeForce
    ? FACTION_PRESENTATION_CONTENT[beforeView.playerFactionId].commanders[beforeForce.commanderId]
    : undefined;
  const result = executeHumanCommand(session, command);
  const resultView = buildHumanPlayView(session);
  if (command.kind === 'ATTACK' && beforeForce) {
    const loss = Math.max(0, beforeForce.strength - result.ownStrengthAfter);
    const lossPercent = beforeForce.strength > 0 ? Math.round((loss / beforeForce.strength) * 100) : 0;
    console.log(
      `${commandOutcomeLabel[result.outcome]}: ${forceLabel(result.forceId)} → ${territoryLabel(resultView, result.targetTerritoryId)} | 병력 ${beforeForce.strength} → ${result.ownStrengthAfter} (-${loss}, -${lossPercent}%) | Budget ${result.commandBudgetAfter}`,
    );
  } else {
    console.log(
      `${commandOutcomeLabel[result.outcome]}: ${forceLabel(result.forceId)} → ${territoryLabel(resultView, result.targetTerritoryId)} | 아군 병력 ${result.ownStrengthAfter} | Budget ${result.commandBudgetAfter}`,
    );
  }

  const resultTerritory = territoryById(resultView, result.targetTerritoryId);
  if (resultTerritory?.activeFront) {
    const front = resultTerritory.activeFront;
    const nextPoint = resultTerritory.controlPoints[front.depth];
    if (nextPoint) {
      console.log(
        `전선 ${front.depth}/${front.totalControlPoints} | 다음 거점: ${nextPoint.name} [${controlPointKindLabel(nextPoint.kind)}]`,
      );
    }
  }

  if (result.scoutObservation) {
    const observation = result.scoutObservation;
    console.log('\n[정찰 결과]');
    if (observation.observedForces.length === 0) {
      console.log(`${territoryLabel(resultView, observation.territoryId)}에서 적 부대를 발견하지 못함`);
    }
    for (const force of observation.observedForces) {
      console.log(`관측: ${forceLabel(force.forceId)}(${force.forceId}) 약 ${force.estimatedStrength} ${force.believedStatus.toUpperCase()}`);
    }
    for (const forceId of observation.clearedForceIds) {
      console.log(`기존 ${forceId} 위치 보고 제거`);
    }
  }

  if (commander) {
    const afterTarget = territoryById(resultView, command.targetTerritoryId);
    if (command.kind === 'WITHDRAW' && result.outcome === 'withdrawn') {
      console.log(`\n${commander.name}: “${commander.withdrawLine}”`);
    } else if (
      command.kind === 'ATTACK' &&
      beforeTarget &&
      afterTarget &&
      beforeTarget.ownerFactionId !== beforeView.playerFactionId &&
      afterTarget.ownerFactionId === beforeView.playerFactionId
    ) {
      console.log(`\n${commander.name}: “${commander.captureLine}”`);
    } else if (
      command.kind === 'ATTACK' &&
      beforeTarget &&
      afterTarget?.activeFront?.attackerFactionId === beforeView.playerFactionId &&
      !beforeTarget.activeFront
    ) {
      console.log(`\n${commander.name}: “${commander.breakthroughLine}”`);
    }
  }

  printNewCampaignMoments(session, seenMomentIds);

  if (!resultView.winnerFactionId && !resultView.defeatReason) printLegal(session);
};

const isTerritoryId = (session: HumanPlaySession, value: string): value is TerritoryId =>
  Object.prototype.hasOwnProperty.call(session.world.territories, value);

const main = async () => {
  const westernFlag=process.argv.includes('--western');
  const arguments_=process.argv.slice(2).filter(arg=>arg!=='--western');
  const seedText = arguments_[0];
  const seed = seedText ? Number(seedText) : 42;
  if (!Number.isFinite(seed)) throw new Error('seed must be a finite number');
  const rl = createInterface({ input, output });

  const scenarioId = westernFlag ? 'western_campaign' : arguments_[2]
    ? parseScenarioId(arguments_[2])
    : arguments_[1]
      ? 'three_banners_border_war'
      : await chooseScenarioInteractively(rl);
  const scenario = HUMAN_SCENARIOS[scenarioId];

  console.log(`\n=== ${scenario.title} ===`);
  console.log(scenario.subtitle);
  for (const sentence of scenario.premise) console.log(sentence);

  const playerFactionId = arguments_[1]
    ? parseFactionId(arguments_[1],scenarioId==='western_campaign')
    : await chooseFactionInteractively(rl,scenarioId==='western_campaign');

  const session: HumanPlaySession = {
    world: createHumanScenarioWorld(scenarioId, seed),
    playerFactionId,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId,
  };
  let seenMomentIds = new Set<string>();
  let currentScenarioId = scenarioId;
  let campaignEndAnnounced=false;
  const preOpeningView = buildHumanPlayView(session);
  const openingOwnStrength = new Map(
    preOpeningView.ownForces.map(force => [force.id, force.strength] as const),
  );
  const opening = advanceToPlayerPhase(session);

  console.log('지역제압형 전략시뮬 Human Play v0.3');
  console.log(`시나리오: ${scenario.title} | 플레이 세력: ${factionLabel[playerFactionId]} | 목표: ${scenario.victoryRule.description}`);
  if (opening.publicDevelopments.length > 0) {
    console.log(`첫 지휘 차례 전 AI phase ${opening.aiPhasesResolved}개가 진행되었습니다.`);
    printDevelopments(session, opening.publicDevelopments, openingOwnStrength);
  }
  printNewCampaignMoments(session, seenMomentIds);
  printFactionBrief(session, currentScenarioId);
  printStatus(session);
  printMap(buildHumanPlayView(session));
  printLegal(session);

  try {
    while (true) {
      const view = buildHumanPlayView(session);
      const campaignEnded=Boolean(view.winnerFactionId||view.defeatReason);
      if(campaignEnded&&!campaignEndAnnounced){
        printCampaignEnd(session,currentScenarioId);campaignEndAnnounced=true;
        console.log('종료된 캠페인입니다. 조회·save·load·quit을 사용할 수 있습니다. 새 판은 quit 후 play 명령으로 시작하세요.');
      }

      const line = (await rl.question('\n> ')).trim();
      if (!line) continue;

      if (/^\d+$/.test(line)) {
        if(campaignEnded){console.log('종료된 캠페인에서는 게임 명령을 실행할 수 없습니다.');continue;}
        const index = Number(line) - 1;
        const commands = orderedLegalCommands(session);
        const selected = commands[index];
        if (!selected) {
          console.log(`명령 번호 ${line}는 현재 목록에 없습니다. legal을 확인하세요.`);
          continue;
        }
        try {
          executeAndPrintHumanCommand(session, selected, seenMomentIds, currentScenarioId);
        } catch (error) {
          console.log(`명령 실패: ${error instanceof Error ? error.message : String(error)}`);
        }
        continue;
      }

      const [verbRaw, ...args] = line.split(/\s+/);
      const [forceId, targetRaw] = args;
      const verb = verbRaw.toLowerCase();
      if(campaignEnded&&!['quit','q','status','scenario','brief','map','inspect','where','intel','log','legal','help','rules','?','save','load'].includes(verb)){
        console.log('종료된 캠페인에서는 게임 명령을 실행할 수 없습니다.');continue;
      }

      try {
        if (verb === 'quit' || verb === 'q') break;
        if (verb === 'status') {
          printStatus(session);
          continue;
        }
        if (verb === 'scenario') {
          printScenarioBrief(session, currentScenarioId);
          continue;
        }
        if (verb === 'brief') {
          printFactionBrief(session, currentScenarioId);
          continue;
        }
        if (verb === 'map') {
          printMap(buildHumanPlayView(session));
          continue;
        }
        if (verb === 'inspect' || verb === 'where') {
          const territoryId = args[0];
          if (!territoryId || !isTerritoryId(session, territoryId)) {
            console.log('inspect TERRITORY_ID 형식으로 입력하세요. map에서 ID를 확인할 수 있습니다.');
            continue;
          }
          printTerritoryDetail(session, territoryId);
          continue;
        }
        if (verb === 'intel') {
          printIntel(buildHumanPlayView(session));
          continue;
        }
        if (verb === 'log') {
          printRecentLog(session);
          continue;
        }
        if (verb === 'legal') {
          printLegal(session);
          continue;
        }
        if (verb === 'help' || verb === 'rules' || verb === '?') {
          printHelp();
          continue;
        }
        if (verb === 'save') {
          const path = args[0] ?? DEFAULT_SAVE_PATH;
          writeFileSync(path, serializeHumanCliSave(session, seenMomentIds, currentScenarioId), 'utf8');
          console.log(`저장 완료: ${path}`);
          continue;
        }
        if (verb === 'load') {
          const path = args[0] ?? DEFAULT_SAVE_PATH;
          const text=readFileSync(path,'utf8');
          const selection=decodeHumanSessionSave(text,session);
          let fallback=session;
          if('selectionRequired'in selection){
            const playerFactionId=await chooseFactionInteractively(rl,selection.world.campaignId==='western_campaign_v0_1');
            fallback={world:selection.world,scenarioId:selection.scenarioId,playerFactionId,rotateFactionOrderEachRound:true};
          }
          const loaded = loadHumanCliSave(
            text,
            fallback,
            seenMomentIds,
            fallback.scenarioId??currentScenarioId,
          );
          const loadedSession = loaded.session;
          const loadedView = buildHumanPlayView(loadedSession);
          if (!loadedView.winnerFactionId && !loadedView.defeatReason && loadedView.activeFactionId !== loadedSession.playerFactionId) {
            advanceToPlayerPhase(loadedSession);
          }
          session.scenarioId=loadedSession.scenarioId;
          session.pendingBattleContact=loadedSession.pendingBattleContact;
          session.world = loadedSession.world;
          session.playerFactionId = loadedSession.playerFactionId;
          session.rotateFactionOrderEachRound = loadedSession.rotateFactionOrderEachRound;
          seenMomentIds = loaded.seenMomentIds;
          currentScenarioId = loaded.scenarioId;
          campaignEndAnnounced=false;
          console.log(
            `불러오기 완료: ${path} | ${HUMAN_SCENARIOS[currentScenarioId].title} | 플레이 세력 ${factionLabel[session.playerFactionId]}`,
          );
          printNewCampaignMoments(session, seenMomentIds);
          printStatus(session);
          printMap(buildHumanPlayView(session));
          printLegal(session);
          continue;
        }
        if (verb === 'end') {
          const beforeEndView = buildHumanPlayView(session);
          const ownStrengthBeforeAi = new Map(
            beforeEndView.ownForces.map(force => [force.id, force.strength] as const),
          );
          const remainingCommands = orderedLegalCommands(session);
          if (beforeEndView.commandBudget > 0 && remainingCommands.length > 0) {
            const unusedForceCount = new Set(remainingCommands.map(command => command.forceId)).size;
            console.log(
              `남은 Budget ${beforeEndView.commandBudget}, 행동 가능한 부대 ${unusedForceCount}개를 사용하지 않고 턴을 종료합니다.`,
            );
          }
          const advanced = endHumanPlayerPhase(session);
          printDevelopments(session, advanced.publicDevelopments, ownStrengthBeforeAi);
          if (advanced.winnerFactionId || buildHumanPlayView(session).defeatReason) continue;
          printNewCampaignMoments(session, seenMomentIds);
          console.log(`AI phase ${advanced.aiPhasesResolved}개 해결 후 플레이어 차례.`);
          printStatus(session);
          printLegal(session);
          continue;
        }

        const kind =
          verb === 'recruit' ? 'RECRUIT' :
          verb === 'rest' ? 'REST' :
          verb === 'attack' ? 'ATTACK' :
          verb === 'withdraw' ? 'WITHDRAW' :
          verb === 'scout' ? 'SCOUT' :
          verb === 'redeploy' ? 'REDEPLOY' :
          null;
        if (!kind) {
          console.log('알 수 없는 명령입니다. legal을 입력해 가능한 명령을 확인하세요.');
          continue;
        }
        if (!forceId || !targetRaw || !isTerritoryId(session, targetRaw)) {
          console.log(`${verb} FORCE_ID TERRITORY_ID 형식으로 입력하세요.`);
          continue;
        }

        const recruitment = kind === 'RECRUIT' ? listHumanLegalCommands(session).find(c=>c.kind===kind&&c.forceId===forceId&&c.targetTerritoryId===targetRaw) : undefined;
        if (kind === 'RECRUIT' && !recruitment) throw new Error('현재 합법적인 모집 후보가 아닙니다. Budget 2·안전한 자기 영지·부대 상태를 확인하세요.');
        executeAndPrintHumanCommand(session, recruitment ?? {
          kind,
          forceId,
          targetTerritoryId: targetRaw,
        }, seenMomentIds, currentScenarioId);
      } catch (error) {
        console.log(`명령 실패: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    rl.close();
  }
};

await main();
