import { statecraftVictory } from './victory.ts';
import {
  createHumanPlayCandidateWorld,
  createNineTerritoryHumanPlayCandidateWorld,
} from './human-candidate.ts';
import { FACTION_OBJECTIVES, type FactionAiContext } from './ai.ts';
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import { validateRegionalWorldState } from './validation.ts';
import { createWesternCampaignWorld } from './western-campaign.ts';
import { WESTERN_SPACE } from './western-space.ts';
import { westernWinner } from './campaign-rules.ts';

export type HumanScenarioId =
  | 'three_banners_border_war'
  | 'three_banners_budget_one_experiment'
  | 'broken_balance'
  | 'western_campaign';

export const PROTOTYPE_HOME_TERRITORIES: Record<FactionId, TerritoryId> = {
  kingdom: 'kingdom_home',
  empire: 'empire_home',
  league: 'league_home',
};

const STANDARD_PATH_OBJECTIVES: Record<FactionId, TerritoryId[]> = {
  kingdom: ['empire_kingdom_frontier'],
  empire: ['league_empire_frontier'],
  league: ['kingdom_league_frontier'],
};

export type HumanScenarioVictoryRule =
  | {
      kind: 'capture_rival_homes';
      homeTerritories: Record<FactionId, TerritoryId>;
      description: string;
    }
  | {
      kind: 'territory_count';
      count: number;
      description: string;
    };

export interface HumanScenarioDefinition {
  id: HumanScenarioId;
  title: string;
  subtitle: string;
  premise: string[];
  startingTerritoryCounts: Record<FactionId, number>;
  victoryRule: HumanScenarioVictoryRule;
  factionBriefs: Record<FactionId, string>;
  victoryBriefs: Record<FactionId, string>;
  defeatBriefs: Record<FactionId, string>;
  createWorld: (seed?: number) => RegionalWorldState;
}

const territoryCounts = (world: RegionalWorldState): Record<FactionId, number> => {
  const counts: Record<FactionId, number> = Object.fromEntries(world.factionOrder.map(id => [id,0]));
  for (const territory of Object.values(world.territories)) counts[territory.ownerFactionId] += 1;
  return counts;
};

export function createBrokenBalanceWorld(seed = 42): RegionalWorldState {
  const world = createHumanPlayCandidateWorld(seed);

  // Authored mid-campaign state. No new mechanics: only existing owner/Force/Routed state.
  world.round = 3;
  world.factionOrder = ['league', 'kingdom', 'empire'];
  world.activeFactionIndex = 0;

  world.territories.empire_home.ownerFactionId = 'kingdom';

  Object.assign(world.forces.kingdom_vanguard, {
    territoryId: 'empire_home',
    strength: 4200,
    status: 'ready' as const,
    routedAtRound: null,
    actedThisRound: false,
  });
  Object.assign(world.forces.kingdom_guard, {
    territoryId: 'kingdom_home',
    strength: 3600,
    status: 'ready' as const,
    routedAtRound: null,
    actedThisRound: false,
  });

  Object.assign(world.forces.empire_vanguard, {
    territoryId: 'empire_frontier',
    strength: 4300,
    status: 'ready' as const,
    routedAtRound: null,
    actedThisRound: false,
  });
  Object.assign(world.forces.empire_guard, {
    territoryId: 'empire_frontier',
    strength: 3100,
    status: 'routed' as const,
    routedAtRound: 2,
    actedThisRound: false,
  });

  Object.assign(world.forces.league_vanguard, {
    territoryId: 'kingdom_home',
    strength: 4700,
    status: 'ready' as const,
    routedAtRound: null,
    actedThisRound: false,
  });
  Object.assign(world.forces.league_guard, {
    territoryId: 'league_home',
    strength: 4400,
    status: 'ready' as const,
    routedAtRound: null,
    actedThisRound: false,
  });

  for (const faction of Object.values(world.factions)) {
    faction.commandBudget = faction.maxCommandBudget;
  }
  for (const territory of Object.values(world.territories)) territory.activeFront = null;
  world.territories.kingdom_home.activeFront = {
    attackerFactionId: 'league',
    attackerForceId: 'league_vanguard',
    depth: 1,
    entryTerritoryId: 'league_frontier',
  };

  // Initial reports remain observedAtRound 0 on purpose. At Round 3 they are STALE,
  // so the scenario begins with a changed public map and imperfect old military reports.
  validateRegionalWorldState(world);
  return world;
}

const createBorderWarWorld = (seed = 42): RegionalWorldState => {
  const world = createNineTerritoryHumanPlayCandidateWorld(seed);
  validateRegionalWorldState(world);
  return world;
};

const createBudgetOneBorderWarWorld = (seed = 42): RegionalWorldState => {
  const world = createBorderWarWorld(seed);
  for (const faction of Object.values(world.factions)) {
    faction.commandBudget = 1;
    faction.maxCommandBudget = 1;
  }
  validateRegionalWorldState(world);
  return world;
};

export const HUMAN_SCENARIOS: Record<HumanScenarioId, HumanScenarioDefinition> = {
  western_campaign: {
    id:'western_campaign',title:'《서부 군웅전》',subtitle:'열다섯 나라, 마흔아홉 영지의 전선',
    premise:['서부의 열다섯 나라가 각자의 영지와 두 부대로 전쟁을 시작한다.',
      '공세로 넓힌 전선과 비워 둔 후방을 살피고, 안전한 자기 영지에서 소모된 부대를 재정비할 수 있다.',
      '서부의 모든 영지를 제압하고 적의 침공 전선까지 물리치면 승리한다.'],
    startingTerritoryCounts:Object.fromEntries(WESTERN_SPACE.countries.map(c=>[c.id,WESTERN_SPACE.territories.filter(t=>t.initialFactionId===c.id).length])),
    victoryRule:{kind:'territory_count',count:49,description:'서부 49영지를 모두 확보하고 적의 침공 전선이 남지 않으면 승리한다.'},
    factionBriefs:Object.fromEntries(WESTERN_SPACE.countries.map(c=>[c.id,`${c.name}의 선봉군과 수비군을 지휘한다. 이웃의 움직임은 정찰과 국경 첩보로 확인하라.`])),
    victoryBriefs:Object.fromEntries(WESTERN_SPACE.countries.map(c=>[c.id,`${c.name}의 깃발 아래 서부의 모든 영지가 모였고 침공 전선은 사라졌다.`])),
    defeatBriefs:Object.fromEntries(WESTERN_SPACE.countries.map(c=>[c.id,`${c.name}의 원정은 여기서 멈췄다. 이번 전쟁의 판도와 자기 부대의 행적을 돌아볼 수 있다.`])),
    createWorld:createWesternCampaignWorld,
  },
  three_banners_border_war: {
    id: 'three_banners_border_war',
    title: '세 깃발의 변경전',
    subtitle: '왕국·제국·연맹이 아홉 영지의 전선을 두고 동시에 움직인다.',
    premise: [
      '세 세력은 각각 세 영지와 두 부대를 가진 채 같은 출발선에 선다.',
      '각 세력은 두 국경과 하나의 본거지를 가진다. 두 부대로 세 영지를 모두 지킬 수 없으므로 어느 국경을 비울지 계속 선택해야 한다.',
      '승리하려면 두 경쟁 세력의 본거지를 모두 장악해야 한다.',
    ],
    startingTerritoryCounts: { kingdom: 3, empire: 3, league: 3 },
    victoryRule: {
      kind: 'capture_rival_homes',
      homeTerritories: PROTOTYPE_HOME_TERRITORIES,
      description: '두 경쟁 세력의 본거지를 모두 장악하면 승리한다.',
    },
    factionBriefs: {
      kingdom: '왕국은 제국 쪽 브란 변경과 연맹 쪽 서문 변경을 동시에 가진다. 두 부대로 왕도령과 두 국경을 모두 지킬 수 없다.',
      empire: '제국은 왕국 쪽 철문 변경과 연맹 쪽 북부 변경을 동시에 가진다. 공세를 시작하는 순간 반대쪽 국경이 비기 쉽다.',
      league: '연맹은 왕국 쪽 서부 변경과 제국 쪽 풍혈 변경을 동시에 가진다. 다른 두 세력의 싸움이 곧 자신의 빈 국경으로 이어질 수 있다.',
    },
    victoryBriefs: {
      kingdom: '왕국은 두 국경을 끝까지 밀어 제국과 연맹의 본거지를 모두 장악하며 전쟁의 주도권을 확정했다.',
      empire: '제국은 왕국과 연맹의 중심 거점을 모두 꺾어 두 전선을 하나의 승리로 묶었다.',
      league: '연맹은 두 강국 사이의 틈을 끝까지 확장해 왕국과 제국의 본거지를 모두 손에 넣었다.',
    },
    defeatBriefs: {
      kingdom: '왕국이 두 국경을 동시에 지키는 동안 다른 세력이 경쟁국 본거지들을 먼저 장악했다.',
      empire: '제국이 두 전선을 잇기 전에 다른 세력이 핵심 본거지들을 먼저 무너뜨렸다.',
      league: '연맹이 양쪽 기회를 모두 보던 사이 다른 세력이 두 경쟁 세력의 중심을 먼저 장악했다.',
    },
    createWorld: createBorderWarWorld,
  },
  three_banners_budget_one_experiment: {
    id: 'three_banners_budget_one_experiment',
    title: '세 깃발의 변경전 — 지휘력 1 실험',
    subtitle: '같은 아홉 영지·같은 두 부대에서 세력당 한 번의 명령만 허용하는 A/B 실험.',
    premise: [
      '기본 세 깃발의 변경전과 지도·부대·병력·승리 조건은 같다.',
      '차이는 세 세력 모두 매 지휘 차례 Command Budget이 1이라는 것뿐이다.',
      '두 부대 중 누구에게 이번 명령을 쓸지 선택해야 하므로 공격·정찰·재배치·철수가 같은 세력 자원을 놓고 직접 경쟁한다.',
    ],
    startingTerritoryCounts: { kingdom: 3, empire: 3, league: 3 },
    victoryRule: {
      kind: 'capture_rival_homes',
      homeTerritories: PROTOTYPE_HOME_TERRITORIES,
      description: 'A/B 실험: 두 경쟁 세력의 본거지를 모두 장악하면 승리한다.',
    },
    factionBriefs: {
      kingdom: '지휘력 1 실험. 제국 쪽 공세와 연맹 쪽 대응을 같은 차례에 모두 할 수 없다.',
      empire: '지휘력 1 실험. 한 국경에 명령을 쓰면 반대쪽 부대는 이번 차례 행동하지 못한다.',
      league: '지휘력 1 실험. 두 강국 사이에서 어느 전선에 이번 한 번의 명령을 쓸지 선택해야 한다.',
    },
    victoryBriefs: {
      kingdom: '한정된 지휘 명령을 두 전선에 배분해 두 경쟁국 본거지를 모두 장악했다.',
      empire: '한 번의 명령마다 전선을 골라 집중한 끝에 왕국과 연맹의 중심을 모두 무너뜨렸다.',
      league: '두 강국 사이에서 명령 우선순위를 바꾸며 두 경쟁국 본거지를 모두 장악했다.',
    },
    defeatBriefs: {
      kingdom: '한정된 지휘 명령을 배분하는 동안 다른 세력이 두 전선의 주도권을 먼저 잡았다.',
      empire: '어느 국경에 명령을 쓸지 선택하는 동안 다른 세력이 핵심 본거지들을 먼저 장악했다.',
      league: '두 전선의 명령 우선순위를 정하는 사이 다른 세력이 승리 조건을 먼저 달성했다.',
    },
    createWorld: createBudgetOneBorderWarWorld,
  },
  broken_balance: {
    id: 'broken_balance',
    title: '무너진 균형',
    subtitle: '왕국이 세 번째 영지를 쥐었고, 제국은 마지막 영지에서 패주군을 수습해야 한다.',
    premise: [
      'Round 3. 북부령은 이미 왕국에 넘어갔고, 제국은 북부 변경 하나만 남았다.',
      '연맹 선봉군은 왕도령 첫 방어선을 이미 돌파해 왕실 성채 앞에 서 있다. 왕국은 한 영지만 더 얻으면 즉시 승리한다.',
      '군사 보고는 전황이 바뀌기 전 Round 0 관측이라 모두 STALE이다.',
    ],
    startingTerritoryCounts: { kingdom: 3, empire: 1, league: 2 },
    victoryRule: {
      kind: 'territory_count',
      count: 4,
      description: '개발자 스트레스 시나리오: 4개 영지를 확보하면 즉시 종료한다.',
    },
    factionBriefs: {
      kingdom: '왕국은 이미 3/6이지만 왕도령 첫 방어선이 뚫렸다. 한 영지 추가 확보와 본거지 반격 중 무엇을 먼저 할지 선택해야 한다.',
      empire: '제국은 북부 변경 하나만 남았고 수비군 하나가 패주 상태다. 선봉군이 움직이면 다음 Round에 패주군이 재편될 공간이 생길 수 있다.',
      league: '연맹은 왕도령 성채 앞까지 들어왔다. 계속 공략해 왕국 승리권을 흔들지, 전선을 접고 다른 약점을 볼지 선택할 수 있다.',
    },
    victoryBriefs: {
      kingdom: '본거지 압박을 견디면서도 네 번째 영지를 확보해, 기울어진 우위를 실제 승리로 바꿨다.',
      empire: '마지막 영지와 패주군에서 출발한 제국이 전선을 되살려 끝내 네 영지를 회복했다.',
      league: '왕국의 승리 직전 판도를 끊어내고 네 번째 영지를 먼저 확보하며 균형을 뒤집었다.',
    },
    defeatBriefs: {
      kingdom: '세 영지의 선두를 잡고도 본거지 압박과 다른 전선을 동시에 끝내지 못했다.',
      empire: '마지막 영지에서 버텼지만 재편과 반격이 네 영지의 판도로 이어지기 전에 전쟁이 끝났다.',
      league: '왕도 성채 앞까지 들어갔지만 그 압박을 네 번째 영지 확보로 연결하지 못했다.',
    },
    createWorld: createBrokenBalanceWorld,
  },
};

export function scenarioWinner(
  scenarioId: HumanScenarioId,
  world: RegionalWorldState,
): FactionId | undefined {
  if (scenarioId === 'western_campaign') return westernWinner(world) ?? statecraftVictory(world)?.factionId;
  const scenario = HUMAN_SCENARIOS[scenarioId];
  const rule = scenario.victoryRule;
  if (rule.kind === 'territory_count') {
    const counts = territoryCounts(world);
    return world.factionOrder.find(factionId => counts[factionId] >= rule.count);
  }

  return world.factionOrder.find(factionId =>
    world.factionOrder
      .filter(rivalFactionId => rivalFactionId !== factionId)
      .every(rivalFactionId =>
        world.territories[rule.homeTerritories[rivalFactionId]].ownerFactionId === factionId,
      ),
  );
}

export function scenarioAiContext(
  scenarioId: HumanScenarioId,
  world: RegionalWorldState,
  factionId: FactionId,
): FactionAiContext {
  if(scenarioId==='western_campaign')return {objectiveTerritoryIds:[],victoryTerritoryThreshold:49};
  const rule = HUMAN_SCENARIOS[scenarioId].victoryRule;
  if (rule.kind === 'territory_count') {
    return { victoryTerritoryThreshold: rule.count };
  }
  return {
    victoryTerritoryThreshold: null,
    objectiveTerritoryIds: [...new Set([
      ...FACTION_OBJECTIVES[factionId],
      ...STANDARD_PATH_OBJECTIVES[factionId].filter(territoryId => Boolean(world.territories[territoryId])),
      ...world.factionOrder
        .filter(rivalFactionId => rivalFactionId !== factionId)
        .map(rivalFactionId => rule.homeTerritories[rivalFactionId]),
    ])],
  };
}

export function createHumanScenarioWorld(
  scenarioId: HumanScenarioId,
  seed = 42,
): RegionalWorldState {
  return HUMAN_SCENARIOS[scenarioId].createWorld(seed);
}

export function scenarioTerritoryCounts(
  scenarioId: HumanScenarioId,
  seed = 42,
): Record<FactionId, number> {
  return territoryCounts(createHumanScenarioWorld(scenarioId, seed));
}
