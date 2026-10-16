import {
  FACTION_PRESENTATION_CONTENT,
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  HUMAN_SCENARIOS,
  PROTOTYPE_COMMANDER_DOCTRINES,
  PROTOTYPE_COMMANDER_TACTICS,
  PROTOTYPE_STRATEGISTS,
  TERRITORY_PRESENTATION_CONTENT,
  advanceToPlayerPhase,
  buildHumanFunSessionSummary,
  buildHumanPlayView,
  createHumanScenarioWorld,
  deserializeRegionalWorldState,
  endHumanPlayerPhase,
  executeHumanCommand,
  listHumanLegalCommands,
  previewNextPlayerPhases,
  serializeRegionalWorldState,
} from '../src/regional/index.ts';
import type {
  FactionId,
  HumanPlaySession,
  HumanScenarioId,
  TerritoryId,
} from '../src/regional/index.ts';
import {
  GRAPHICS_TERRITORY_ORDER,
  GRAPHICS_TERRITORY_POLYGONS,
  GRAPHICS_TERRITORY_POSITIONS,
} from '../src/graphics/map-layout.ts';
import {
  PROTOTYPE_PORTRAIT_IDS,
  battlefieldThemeForTerritory,
  renderPrototypeCommanderPortrait,
  signatureEffectForCommander,
} from '../src/graphics/prototype-visual-assets.ts';
import { readFileSync } from 'node:fs';

let passed = 0;

function assert(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${label}`);
  passed += 1;
  console.log(`PASS ${passed}: ${label}`);
}

const factions: FactionId[] = ['kingdom', 'empire', 'league'];
// This suite protects the original 3-country layout/profile contract; the
// western layout and all 15 factions have their own native/browser suites.
const scenarios: HumanScenarioId[] = ['three_banners_border_war', 'three_banners_budget_one_experiment', 'broken_balance'];

const territoryIds = GRAPHICS_TERRITORY_ORDER;
const graphicsMainSource = readFileSync('src/graphics/main.ts', 'utf8');
const graphicsStyleSource = readFileSync('src/graphics/styles.css', 'utf8');
const strategicReactionSource = readFileSync('src/graphics/strategic-reactions.ts', 'utf8');
const graphicsSaveInterfaceSource = graphicsMainSource.slice(
  graphicsMainSource.indexOf('interface GraphicalSaveFile'),
  graphicsMainSource.indexOf('interface GraphicalBattleScreen'),
);
assert(territoryIds.length === 9, 'graphics map contains nine territory nodes for the standard campaign');
assert(new Set(territoryIds).size === territoryIds.length, 'graphics map territory ids are unique');
assert(
  graphicsMainSource.includes('visibleTerritoryOrder') &&
    graphicsMainSource.includes("view.territories.some(territory => territory.id === territoryId)"),
  'graphics renderer supports scenario-specific territory subsets on the shared nine-territory layout',
);
assert(
  graphicsMainSource.includes('map-density-nine') && graphicsStyleSource.includes('.map-board.map-density-nine .territory-node'),
  'nine-territory standard campaign uses denser map cards without changing six-territory stress layout',
);
assert(
  graphicsMainSource.includes('data-map-command-index'),
  'selected force exposes direct map command buttons',
);
assert(
  graphicsMainSource.includes("map-command-${command.kind.toLowerCase()}"),
  'direct map commands preserve command kind for visual differentiation',
);
assert(
  graphicsMainSource.includes("selectedForceId === nextForceId ? null : nextForceId"),
  'clicking selected force again clears force selection',
);
assert(
  graphicsMainSource.includes("if (forcesHere.length === 1) selectedForceId = forcesHere[0].id"),
  'clicking a territory with exactly one own force selects that force automatically',
);
assert(
  graphicsMainSource.includes('selectTerritoryFromMap') && graphicsMainSource.includes('actionableHere.length === 1'),
  'territory card and polygon share one selection rule and prefer a single actionable force',
);
assert(
  graphicsMainSource.includes('다음 명령 가능') && graphicsMainSource.includes("'actionable'"),
  'available force cards clearly expose the next actionable unit',
);
assert(
  graphicsMainSource.includes('이번 지휘 완료 → 다른 세력 진행') && graphicsMainSource.includes('남은 명령력 ${view.commandBudget}'),
  'end-turn CTA becomes primary only when no legal command remains and otherwise shows remaining command budget',
);
assert(
  graphicsMainSource.includes('budget-pips') && graphicsMainSource.includes("index < view.commandBudget ? 'available' : 'spent'"),
  'topbar exposes command budget as both number and visual pips',
);
assert(
  graphicsMainSource.includes('front-attacker-${front.attackerFactionId}') && graphicsMainSource.includes('공세 세력'),
  'map and territory detail identify which faction is advancing an active front',
);
assert(
  graphicsMainSource.includes('territory-defense') && graphicsMainSource.includes('지역 방어') && graphicsMainSource.includes('성채는 추가 방어 보정 존재'),
  'public territory defense is visible on map, detail, and pre-battle scene without exposing win probability',
);
assert(
  graphicsMainSource.includes('territory-depth') && graphicsMainSource.includes('점령 진행') && graphicsMainSource.includes('개 거점을 모두 돌파해야 점령'),
  'map and pre-battle scene expose multi-control-point capture depth',
);
assert(
  graphicsMainSource.includes('selectedTerritoryOwnForces') &&
    graphicsMainSource.includes('선택한 지역의 부대만 표시됩니다.') &&
    graphicsMainSource.includes('data-force-territory-id'),
  'bottom force roster is contextual to the selected territory instead of always listing every own force',
);
assert(
  graphicsMainSource.includes('opponentEstimateAfter') &&
    graphicsMainSource.includes('전투 후 추정') &&
    graphicsMainSource.includes('500 단위'),
  'battle result exposes rounded post-battle enemy strength instead of an unexplained unknown value',
);
assert(
  graphicsStyleSource.includes('.territory-node[data-territory-id="kingdom_home"]') &&
    graphicsStyleSource.includes('translate(-50%,0)') &&
    graphicsStyleSource.includes('.territory-node[data-territory-id="empire_frontier"]') &&
    graphicsStyleSource.includes('translate(-50%,-100%)'),
  'top and bottom edge territory cards expand inward so contested forces do not clip outside the map board',
);
assert(
  graphicsMainSource.includes('buildStrategicReactions') &&
    graphicsMainSource.includes('strategicReactionQueue') &&
    graphicsMainSource.includes('WORLD SHIFT · 판도 변화'),
  'public developments can open a short strategic character reaction before returning to the map',
);
assert(
  graphicsMainSource.includes('!battleScreenQueue[0] && strategicReactionQueue[0]') &&
    graphicsMainSource.includes('strategic-reaction-continue-button') &&
    graphicsMainSource.includes('strategicReactionQueue.length === 0 && pendingMapFeedback'),
  'battle results resolve before strategic reactions and reactions return directly to campaign flow',
);
assert(
  !graphicsSaveInterfaceSource.includes('StrategicReaction') &&
    !graphicsSaveInterfaceSource.includes('strategicReaction'),
  'strategic reactions remain presentation-only and do not extend the graphical save format',
);
assert(
  !strategicReactionSource.includes('RegionalWorldState') &&
    !strategicReactionSource.includes('executeHumanCommand') &&
    !strategicReactionSource.includes('attackForce(') &&
    !strategicReactionSource.includes('world.'),
  'strategic reaction builder consumes public presentation data without mutating or reading hidden world state',
);
assert(
  graphicsMainSource.includes('buildHumanFunSessionSummary(session)') &&
    graphicsMainSource.includes('이번 세션 자동 기록') &&
    graphicsMainSource.includes('아직 이 화면에서 재미 판정을 요구하지 않습니다.'),
  'campaign completion exposes factual playtest evidence without prematurely asking for a fun verdict',
);
assert(
  graphicsMainSource.includes("scenarioId === 'three_banners_budget_one_experiment'") &&
    graphicsMainSource.includes("'명령 사용 라운드'") &&
    graphicsMainSource.includes('세력당 지휘력 1'),
  'budget-one experiment replaces meaningless two-action summary with one-command usage context',
);
assert(
  graphicsMainSource.includes('Command Budget 2 vs 1 A/B') &&
    graphicsMainSource.includes('행동 선택 폭과 템포 변화를 확인'),
  'budget-one copied evidence is framed as action-choice and pacing A/B rather than campaign-depth evidence',
);
assert(
  graphicsMainSource.includes('campaignGoalProgress') &&
    graphicsMainSource.includes('victory-progress') &&
    graphicsMainSource.includes('scenario.victoryRule.description'),
  'campaign UI keeps scenario-specific victory condition and progress visible during play',
);
assert(
  graphicsMainSource.includes('[Campaign Playtest]') &&
    !graphicsMainSource.includes('[Human Fun Session]'),
  'copied session evidence is framed as campaign playtest data until the meaningful-fun gate reopens',
);
assert(
  graphicsMainSource.includes('winner-copy-summary-button') &&
    graphicsMainSource.includes('copyHumanFunSummary'),
  'campaign completion can copy the session evidence without manual transcription',
);
assert(
  graphicsMainSource.includes('session-copy-summary-button') &&
    graphicsMainSource.includes('Seed: ${currentSession.world.seed}') &&
    graphicsMainSource.includes("'진행 중'") &&
    graphicsMainSource.includes('전투 접촉 중 · 미정산'),
  'human-fun evidence can be copied before campaign completion with reproducibility metadata',
);
assert(
  graphicsMainSource.includes('summary.distinctAttackTerritories') &&
    graphicsMainSource.includes('summary.homeRedeploys') &&
    graphicsMainSource.includes('summary.playerTerritoriesLost') &&
    graphicsMainSource.includes('summary.rivalFactionsEngaged'),
  'campaign playtest evidence exposes attack spread, home redeploys, territory losses, and rival engagements without adding a fun score',
);
assert(
  graphicsMainSource.includes('force-token-copy') && graphicsMainSource.includes('클릭해 지휘'),
  'map force token exposes clear unit role and interaction hint',
);
assert(
  graphicsMainSource.includes('map-command-guide') && graphicsMainSource.includes('지도에서 공격·정찰·재배치·철수'),
  'map exposes a persistent two-step guide for attack, scout, redeploy, and withdraw',
);
assert(
  !graphicsMainSource.includes('data-command-index="${legal.indexOf(command)}"'),
  'right-side panel no longer duplicates executable command buttons',
);
assert(
  graphicsMainSource.includes('command-summary-chip') && graphicsMainSource.includes('지도 버튼으로 실행'),
  'right-side command panel is informational while map remains primary action surface',
);
assert(
  graphicsMainSource.includes('◉ 정찰 결과') && graphicsMainSource.includes('estimatedStrength.toLocaleString()'),
  'scout action immediately reports estimated strength and status in the main banner',
);
assert(
  graphicsMainSource.includes('intel-card freshness-') && graphicsMainSource.includes('정찰 필요'),
  'map shows enemy intelligence detail and clearly marks enemy territories with no report',
);
assert(
  graphicsMainSource.includes('-1 명령력') && graphicsMainSource.includes('행동 1회 · 명령력 1 소모'),
  'direct map commands expose command-budget cost and one-action-per-force consequence',
);
assert(
  graphicsMainSource.includes('mapFeedbackForResult') && graphicsMainSource.includes('map-feedback-badge'),
  'player command results generate direct map feedback badges',
);
assert(
  graphicsMainSource.includes('battleScreenQueue.length === 0 && strategicReactionQueue.length === 0 && pendingMapFeedback') &&
    graphicsMainSource.includes("document.querySelector<HTMLButtonElement>('#strategic-reaction-continue-button')") &&
    graphicsMainSource.includes('if (pendingMapFeedback)'),
  'attack map feedback waits for both battle result and any strategic reaction before returning to map feedback',
);
assert(
  graphicsMainSource.includes('developmentMapLabel') && graphicsMainSource.includes('recent-change-stack'),
  'public AI developments are connected back to their map territories',
);

for (const territoryId of territoryIds) {
  const position = GRAPHICS_TERRITORY_POSITIONS[territoryId];
  assert(
    Number.isFinite(position.x) && Number.isFinite(position.y) &&
      position.x >= 0 && position.x <= 100 && position.y >= 0 && position.y <= 100,
    `graphics map position is valid: ${territoryId}`,
  );
  assert(Boolean(TERRITORY_PRESENTATION_CONTENT[territoryId]), `territory presentation exists: ${territoryId}`);
  assert(
    typeof GRAPHICS_TERRITORY_POLYGONS[territoryId] === 'string' &&
      GRAPHICS_TERRITORY_POLYGONS[territoryId].trim().split(' ').length >= 4,
    `graphics territory polygon exists: ${territoryId}`,
  );
  assert(
    typeof battlefieldThemeForTerritory(territoryId) === 'string',
    `graphics battlefield theme exists: ${territoryId}`,
  );
}

for (const factionId of factions) {
  const faction = FACTION_PRESENTATION_CONTENT[factionId];
  assert(Boolean(faction?.name && faction?.subtitle), `faction presentation exists: ${factionId}`);
}

const summarySession: HumanPlaySession = {
  world: createHumanScenarioWorld('three_banners_border_war', 42),
  playerFactionId: 'kingdom',
  rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  scenarioId: 'three_banners_border_war',
};
summarySession.world.history = [
  { id: 'hf-1', round: 1, kind: 'scout_resolved', data: { factionId: 'kingdom', territoryId: 'empire_home' } },
  { id: 'hf-2', round: 1, kind: 'force_redeployed', data: { factionId: 'kingdom', toTerritoryId: 'kingdom_home' } },
  { id: 'hf-3', round: 2, kind: 'battle_resolved', data: { attackerFactionId: 'kingdom', defenderFactionId: 'empire', territoryId: 'empire_kingdom_frontier' } },
  { id: 'hf-4', round: 2, kind: 'scout_resolved', data: { factionId: 'kingdom', territoryId: 'empire_home' } },
  { id: 'hf-5', round: 2, kind: 'territory_captured', data: { previousOwnerFactionId: 'empire', newOwnerFactionId: 'kingdom' } },
  { id: 'hf-6', round: 3, kind: 'front_withdrawn', data: { factionId: 'kingdom' } },
  { id: 'hf-7', round: 3, kind: 'front_advanced_unopposed', data: { attackerFactionId: 'kingdom', territoryId: 'league_frontier' } },
  { id: 'hf-8', round: 3, kind: 'battle_resolved', data: { attackerFactionId: 'empire', defenderFactionId: 'league' } },
  { id: 'hf-9', round: 3, kind: 'territory_captured', data: { previousOwnerFactionId: 'league', newOwnerFactionId: 'empire' } },
  { id: 'hf-10', round: 3, kind: 'battle_resolved', data: { attackerFactionId: 'league', defenderFactionId: 'kingdom', territoryId: 'kingdom_league_frontier' } },
  { id: 'hf-11', round: 3, kind: 'territory_captured', data: { territoryId: 'kingdom_league_frontier', previousOwnerFactionId: 'kingdom', newOwnerFactionId: 'league' } },
];
const funSummary = buildHumanFunSessionSummary(summarySession);
assert(funSummary.totalPlayerActions === 6, 'human-fun summary counts total player actions');
assert(funSummary.playerActionRounds === 3, 'human-fun summary reports only rounds with recorded player actions as its denominator');
assert(funSummary.attacks === 2 && funSummary.scouts === 2, 'human-fun summary separates attack and scout actions');
assert(funSummary.distinctAttackTerritories === 2, 'human-fun summary counts distinct attack territories for multi-front evidence');
assert(funSummary.redeploys === 1 && funSummary.withdrawals === 1, 'human-fun summary counts movement choices');
assert(funSummary.homeRedeploys === 1, 'human-fun summary counts redeployments back to the player home territory');
assert(
  funSummary.repeatedScoutActions === 1 && funSummary.repeatedScoutTerritories === 1,
  'human-fun summary identifies repeated scouting without judging it',
);
assert(funSummary.roundsWithTwoActions === 3, 'human-fun summary counts rounds that used two actions');
assert(funSummary.playerCaptures === 1, 'human-fun summary counts player captures');
assert(funSummary.playerTerritoriesLost === 1, 'human-fun summary counts player territory losses');
assert(funSummary.rivalFactionsEngaged === 2, 'human-fun summary counts distinct rival factions actually fought');
assert(
  funSummary.aiVsAiBattles === 1 && funSummary.aiVsAiCaptures === 1,
  'human-fun summary counts non-player faction conflict without exposing hidden battle values',
);

const runNineTerritoryOpeningBranch = (forceId: string) => {
  const session: HumanPlaySession = {
    world: createHumanScenarioWorld('three_banners_border_war', 73),
    playerFactionId: 'kingdom',
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'three_banners_border_war',
  };
  advanceToPlayerPhase(session);
  const command = listHumanLegalCommands(session).find(candidate =>
    candidate.kind === 'REDEPLOY' &&
    candidate.forceId === forceId &&
    candidate.targetTerritoryId === 'kingdom_home'
  );
  if (!command) throw new Error(`missing opening home redeploy for ${forceId}`);
  executeHumanCommand(session, command);
  const advanced = endHumanPlayerPhase(session);
  const view = buildHumanPlayView(session);
  const territories = view.territories.map(territory => ({
    id: territory.id,
    owner: territory.ownerFactionId,
    front: territory.activeFront
      ? `${territory.activeFront.attackerFactionId}:${territory.activeFront.depth}`
      : null,
  }));
  const forces = Object.values(session.world.forces)
    .map(force => ({
      id: force.id,
      factionId: force.factionId,
      territoryId: force.territoryId,
      status: force.status,
      strength: force.strength,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const externalForces = forces.filter(force => force.factionId !== 'kingdom');
  return {
    serialized: serializeRegionalWorldState(session.world),
    placementSignature: JSON.stringify(
      forces.filter(force => force.factionId === 'kingdom').map(force => ({
        id: force.id,
        territoryId: force.territoryId,
        status: force.status,
        strength: force.strength,
      })),
    ),
    externalStateSignature: JSON.stringify({
      round: session.world.round,
      winnerFactionId: advanced.winnerFactionId ?? view.winnerFactionId ?? null,
      territories,
      forces: externalForces,
    }),
    diagnostic: {
      forceId,
      round: session.world.round,
      winnerFactionId: advanced.winnerFactionId ?? view.winnerFactionId ?? null,
      territories,
      ownForces: view.ownForces.map(force => ({
        id: force.id,
        territoryId: force.territoryId,
        status: force.status,
        strength: force.strength,
      })),
      publicDevelopments: advanced.publicDevelopments.map(development => ({
        kind: development.kind,
        territoryId: 'territoryId' in development ? development.territoryId : null,
      })),
    },
  };
};

const vacateEmpireBorder = runNineTerritoryOpeningBranch('kingdom_vanguard');
const vacateEmpireBorderReplay = runNineTerritoryOpeningBranch('kingdom_vanguard');
const vacateLeagueBorder = runNineTerritoryOpeningBranch('kingdom_guard');
assert(
  vacateEmpireBorder.serialized === vacateEmpireBorderReplay.serialized,
  'nine-territory opening border-vacate branch is deterministic through the next player phase',
);
assert(
  vacateEmpireBorder.placementSignature !== vacateLeagueBorder.placementSignature,
  'the two legal opening branches preserve distinct kingdom force placements through the next player phase',
);
const openingExternalDivergence = vacateEmpireBorder.externalStateSignature !== vacateLeagueBorder.externalStateSignature;
console.log(
  `DIAGNOSTIC OPENING_BRANCH externalDivergence=${openingExternalDivergence} ` +
  `vacate_empire_border ${JSON.stringify(vacateEmpireBorder.diagnostic)}`,
);
console.log(
  `DIAGNOSTIC OPENING_BRANCH externalDivergence=${openingExternalDivergence} ` +
  `vacate_league_border ${JSON.stringify(vacateLeagueBorder.diagnostic)}`,
);

for (const scenarioId of scenarios) {
  for (const playerFactionId of factions) {
    const session: HumanPlaySession = {
      world: createHumanScenarioWorld(scenarioId, 42),
      playerFactionId,
      rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
      scenarioId,
    };

    const opening = advanceToPlayerPhase(session);
    const view = buildHumanPlayView(session);
    assert(
      Boolean(opening.winnerFactionId) || view.activeFactionId === playerFactionId,
      `${scenarioId}/${playerFactionId} opens on player phase or resolved victory`,
    );

    const viewIds = view.territories.map(territory => territory.id).sort();
    assert(
      viewIds.every(territoryId => territoryIds.includes(territoryId)),
      `${scenarioId}/${playerFactionId} world territories are all supported by graphical layout`,
    );
    assert(
      viewIds.length === (scenarioId === 'broken_balance' ? 6 : 9),
      `${scenarioId}/${playerFactionId} uses expected graphical territory count`,
    );

    const nextPhases = view.winnerFactionId ? [] : previewNextPlayerPhases(session);
    assert(
      nextPhases.every(factionId => factions.includes(factionId) && factionId !== playerFactionId),
      `${scenarioId}/${playerFactionId} next-phase preview contains only rival factions`,
    );

  for (const force of view.ownForces) {
    assert(
      Boolean(FACTION_PRESENTATION_CONTENT[playerFactionId].commanders[force.commanderId]),
      `${scenarioId}/${playerFactionId} commander presentation exists: ${force.commanderId}`,
    );
    assert(
      Boolean(PROTOTYPE_COMMANDER_TACTICS[force.commanderId]),
      `${scenarioId}/${playerFactionId} commander tactical profile exists: ${force.commanderId}`,
    );
    assert(
      Boolean(PROTOTYPE_COMMANDER_DOCTRINES[force.commanderId]),
      `${scenarioId}/${playerFactionId} commander tactical doctrine exists: ${force.commanderId}`,
    );
    assert(
      PROTOTYPE_PORTRAIT_IDS.includes(force.commanderId),
      `${scenarioId}/${playerFactionId} commander prototype portrait exists: ${force.commanderId}`,
    );
    assert(
      renderPrototypeCommanderPortrait(
        force.commanderId,
        playerFactionId,
        FACTION_PRESENTATION_CONTENT[playerFactionId].commanders[force.commanderId].name,
      ).startsWith('<img '),
      `${scenarioId}/${playerFactionId} commander prototype portrait renders: ${force.commanderId}`,
    );
    assert(
      typeof signatureEffectForCommander(force.commanderId) === 'string',
      `${scenarioId}/${playerFactionId} commander signature visual exists: ${force.commanderId}`,
    );
  }
  assert(
    Boolean(PROTOTYPE_STRATEGISTS[playerFactionId]),
    `${scenarioId}/${playerFactionId} prototype strategist exists`,
  );

    if (view.winnerFactionId) continue;
    const legal = listHumanLegalCommands(session);
    assert(legal.length > 0, `${scenarioId}/${playerFactionId} has at least one graphical legal command`);
    for (const command of legal) {
      assert(
        territoryIds.includes(command.targetTerritoryId as TerritoryId),
        `${scenarioId}/${playerFactionId} legal target is present on graphical map: ${command.targetTerritoryId}`,
      );
      if (command.kind === 'ATTACK') {
        const target = view.territories.find(territory => territory.id === command.targetTerritoryId);
        assert(
          Boolean(target && target.controlPoints.length > 0 && TERRITORY_PRESENTATION_CONTENT[command.targetTerritoryId]),
          `${scenarioId}/${playerFactionId} attack target has pre-battle presentation data: ${command.targetTerritoryId}`,
        );
      }
    }

    const first = legal[0];
    executeHumanCommand(session, first);
    const after = buildHumanPlayView(session);
    assert(
      after.commandBudget <= view.commandBudget,
      `${scenarioId}/${playerFactionId} graphical command uses core state transition`,
    );

    const serialized = serializeRegionalWorldState(session.world);
    const restored = deserializeRegionalWorldState(serialized);
    assert(
      serializeRegionalWorldState(restored) === serialized,
      `${scenarioId}/${playerFactionId} graphical save world round-trips canonically`,
    );
  }
}

for (const scenarioId of scenarios) {
  for (const playerFactionId of factions) {
    const session: HumanPlaySession = {
      world: createHumanScenarioWorld(scenarioId, 73),
      playerFactionId,
      rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
      scenarioId,
    };

    advanceToPlayerPhase(session);
    let winner = buildHumanPlayView(session).winnerFactionId;
    const strategicStates = new Set<string>();
    const recordStrategicState = () => {
      strategicStates.add(JSON.stringify({
        territories: Object.values(session.world.territories)
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(territory => ({
            id: territory.id,
            ownerFactionId: territory.ownerFactionId,
            activeFront: territory.activeFront
              ? {
                  attackerFactionId: territory.activeFront.attackerFactionId,
                  depth: territory.activeFront.depth,
                }
              : null,
          })),
        forces: Object.values(session.world.forces)
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(force => ({
            id: force.id,
            territoryId: force.territoryId,
            strength: force.strength,
            status: force.status,
          })),
      }));
    };
    recordStrategicState();

    for (let phase = 0; phase < 80 && !winner; phase += 1) {
      while (!winner) {
        const legal = listHumanLegalCommands(session);
        if (legal.length === 0) break;

        let command = legal.find(candidate => candidate.kind === 'ATTACK');
        if (!command) command = legal.find(candidate => candidate.kind === 'REDEPLOY');
        if (!command) command = legal.find(candidate => candidate.kind === 'WITHDRAW');
        if (!command) command = legal.find(candidate => candidate.kind === 'SCOUT');
        if (!command) break;

        executeHumanCommand(session, command);
        winner = buildHumanPlayView(session).winnerFactionId;
      }

      if (winner) break;
      const advanced = endHumanPlayerPhase(session);
      winner = advanced.winnerFactionId ?? buildHumanPlayView(session).winnerFactionId;
      recordStrategicState();
    }

    if (scenarioId === 'three_banners_budget_one_experiment') {
      assert(
        Boolean(winner) || strategicStates.size > 1,
        `${scenarioId}/${playerFactionId} bounded autoplay changes strategic state or reaches a winner`,
      );
      console.log(
        `DIAGNOSTIC BUDGET_ONE_PACING ${scenarioId}/${playerFactionId} ` +
        `noWinnerWithin80=${winner ? 'false' : 'true'} endRound=${session.world.round} strategicStates=${strategicStates.size}`,
      );
    } else {
      assert(
        Boolean(winner),
        `${scenarioId}/${playerFactionId} graphical campaign path reaches a winner within 80 player phases`,
      );
    }
    const depthSummary = buildHumanFunSessionSummary(session);
    console.log(
      `DIAGNOSTIC CAMPAIGN_DEPTH ${scenarioId}/${playerFactionId} seed=73 endRound=${session.world.round} ` +
      `actions=${depthSummary.totalPlayerActions} attackTerritories=${depthSummary.distinctAttackTerritories} ` +
      `homeRedeploys=${depthSummary.homeRedeploys} playerCaptures=${depthSummary.playerCaptures} ` +
      `playerLosses=${depthSummary.playerTerritoriesLost} rivalsEngaged=${depthSummary.rivalFactionsEngaged} ` +
      `aiBattles=${depthSummary.aiVsAiBattles} aiCaptures=${depthSummary.aiVsAiCaptures}`,
    );
  }
}

console.log(`\nGraphics contract validation PASS: ${passed} checks.`);
