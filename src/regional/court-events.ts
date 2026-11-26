// Interactive Court & Frontline NPC Dilemma Events for the strategic simulation.
// Every 2 rounds (starting Round 2), an NPC (commander, advisor, envoy, captive,
// merchant, or maze explorer) presents a branching dilemma with real trade-offs.
// 100% deterministic from (world.seed, world.round) and fully save-serializable.
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';
import { CAMPAIGN_FACTION_CONTENT } from './campaign-content.ts';
import { observeTerritoryForFaction } from './knowledge.ts';
import { seasonOf } from './seasons.ts';
import {
  alliesOf,
  atPeace,
  MAX_DEVELOPED,
  MAX_FORTIFIED,
  MAX_GOODWILL,
  ownedTerritories,
  SABOTAGE_ROUNDS,
} from './economy.ts';
import { appendRegionalHistory } from './transitions.ts';

export type CourtSpeakerKind = 'commander' | 'guard' | 'envoy' | 'captive' | 'merchant' | 'explorer';

export interface CourtEventChoice {
  id: string;
  label: string;
  /** Short, concrete mechanical preview shown directly on the choice button. */
  effect: string;
  /** Minimum gold or food required to pick this option (if any). */
  requireGold?: number;
  requireFood?: number;
}

export interface PendingCourtEvent {
  id: string;
  round: number;
  category: '인물' | '외교' | '계절' | '전선' | '대마궁';
  title: string;
  speakerKind: CourtSpeakerKind;
  speakerName: string;
  speakerRole: string;
  speakerCommanderId?: string;
  speakerFactionId?: FactionId;
  dialogue: string;
  contextLine?: string;
  targetTerritoryId?: TerritoryId;
  targetFactionId?: FactionId;
  choices: CourtEventChoice[];
}

export interface CourtEventOutcome {
  eventTitle: string;
  speakerName: string;
  reactionLine: string;
  summary: string;
}

const hash01 = (world: RegionalWorldState, salt: string): number => {
  let h = (world.seed ^ (world.round * 2654435761)) >>> 0;
  for (const ch of salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

const shortPlace = (world: RegionalWorldState, tid?: TerritoryId): string => {
  if (!tid) return '변경';
  const name = world.territories[tid]?.name ?? tid;
  return name.split(' · ').at(-1) ?? name;
};

const factionTitle = (id: FactionId): string => CAMPAIGN_FACTION_CONTENT[id]?.name ?? id;

const myCommanders = (world: RegionalWorldState, factionId: FactionId) => {
  const forces = Object.values(world.forces).filter(f => f.factionId === factionId);
  const vanguard = forces.find(f => f.id.endsWith('_vanguard')) ?? forces[0];
  const guard = forces.find(f => f.id.endsWith('_guard')) ?? forces[1] ?? vanguard;
  const nameOf = (cid?: string, fallback = '지휘관') =>
    (cid && CAMPAIGN_FACTION_CONTENT[factionId]?.commanders[cid]?.name) || fallback;
  return {
    forces,
    vanguard,
    guard,
    vName: nameOf(vanguard?.commanderId, '선봉장'),
    gName: nameOf(guard?.commanderId, '수비장'),
  };
};

const borderEnemiesOf = (world: RegionalWorldState, factionId: FactionId): { territoryId: TerritoryId; factionId: FactionId }[] => {
  const mine = new Set(ownedTerritories(world, factionId));
  const out: { territoryId: TerritoryId; factionId: FactionId }[] = [];
  const seen = new Set<TerritoryId>();
  for (const tid of mine) {
    const t = world.territories[tid];
    for (const adj of t.adjacentTerritoryIds) {
      if (mine.has(adj) || seen.has(adj)) continue;
      const other = world.territories[adj];
      if (!other || other.ownerFactionId === factionId) continue;
      seen.add(adj);
      out.push({ territoryId: adj, factionId: other.ownerFactionId });
    }
  }
  return out;
};

const clampUnrest = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));

const addForceMen = (world: RegionalWorldState, forceId: string | undefined, delta: number): number => {
  if (!forceId) return 0;
  const f = world.forces[forceId];
  if (!f || f.status !== 'ready') return 0;
  const cap = f.maxStrength ?? Math.max(f.strength, 6000);
  const before = f.strength;
  f.strength = Math.max(400, Math.min(cap, Math.round(f.strength + delta)));
  return f.strength - before;
};

const grantRationsAll = (world: RegionalWorldState, factionId: FactionId): void => {
  const eco = world.economy;
  if (!eco) return;
  eco.rationedForces ??= [];
  for (const f of Object.values(world.forces)) {
    if (f.factionId === factionId && f.status === 'ready' && !eco.rationedForces.includes(f.id)) {
      eco.rationedForces.push(f.id);
    }
  }
};

const adjustAllUnrest = (world: RegionalWorldState, factionId: FactionId, delta: number): void => {
  const eco = world.economy;
  if (!eco) return;
  for (const tid of ownedTerritories(world, factionId)) {
    const h = eco.territories[tid];
    if (h) h.unrest = clampUnrest(h.unrest + delta);
  }
};

/**
 * Generates an eligible NPC dilemma event for the player at the start of their turn.
 * Triggers every 2 rounds starting Round 2 (R2, R4, R6...) unless an event is already pending.
 */
export const maybeTriggerCourtEvent = (
  world: RegionalWorldState,
  factionId: FactionId,
): PendingCourtEvent | null => {
  const eco = world.economy;
  if (!eco) return null;
  if (eco.pendingCourtEvent) return eco.pendingCourtEvent;
  if (world.round < 2 || world.round % 2 !== 0) return null;
  if (eco.lastCourtEventRound === world.round) return null;

  const mine = ownedTerritories(world, factionId);
  if (mine.length === 0) return null;

  const seen = new Set(eco.seenCourtEvents ?? []);
  const { vanguard, guard, vName, gName } = myCommanders(world, factionId);
  const season = seasonOf(world.round);
  const borders = borderEnemiesOf(world, factionId);
  const hostileBorders = borders.filter(b => !atPeace(world, factionId, b.factionId));
  const allies = alliesOf(world, factionId);
  const captives = eco.captives ?? [];
  const activeWarFront = Object.values(world.territories).find(
    t => (t.ownerFactionId !== factionId && t.activeFront?.attackerFactionId === factionId)
      || (t.ownerFactionId === factionId && t.activeFront && t.activeFront.attackerFactionId !== factionId),
  );

  // Pick candidate pool tailored to current campaign state
  const pool: (() => PendingCourtEvent)[] = [];

  // 1. Contextual: Captive officer offer
  if (captives.length > 0 && hostileBorders.length > 0 && !seen.has('captive_intel')) {
    const cap = captives[0];
    const target = hostileBorders.find(b => b.factionId === cap.originFactionId) ?? hostileBorders[0];
    pool.push(() => ({
      id: 'captive_intel',
      round: world.round,
      category: '인물',
      title: '포로 적장의 비밀 거래',
      speakerKind: 'captive',
      speakerName: cap.officer.name,
      speakerRole: `${factionTitle(cap.originFactionId)} 포로`,
      speakerFactionId: cap.originFactionId,
      targetTerritoryId: target.territoryId,
      targetFactionId: cap.originFactionId,
      dialogue: `“목숨만 살려 주시오. ${shortPlace(world, target.territoryId)}의 방어 허점과 보급창 위치를 알고 있소. 내 정보를 쓰시겠소?”`,
      contextLine: `${shortPlace(world, target.territoryId)} 방면에 첩보 공작을 무료로 심을 기회입니다.`,
      choices: [
        { id: 'use_intel', label: '정보를 사들여 공작 실행', effect: '금 -80 · 대상 영지 정찰 + 2R 방어 -12%', requireGold: 80 },
        { id: 'seize_gear', label: '믿을 수 없다, 군장만 압수', effect: '금 +160 확보' },
        { id: 'treat_honor', label: '예우를 갖춰 회유한다', effect: `${factionTitle(cap.originFactionId)} 호의 +1 · 낙인 -2` },
      ],
    }));
  }

  // 2. Contextual: Ally grain aid request
  if (allies.length > 0 && !seen.has('ally_grain_plea')) {
    const ally = allies[0];
    pool.push(() => ({
      id: 'ally_grain_plea',
      round: world.round,
      category: '외교',
      title: '동맹국의 긴급 군량 청원',
      speakerKind: 'envoy',
      speakerName: `${factionTitle(ally)} 특사`,
      speakerRole: '동맹 사절',
      speakerFactionId: ally,
      targetFactionId: ally,
      dialogue: `“전선이 길어지며 우리 군량고가 바닥을 드러냈습니다. 식량을 나눠 주시면 군자금으로 보답하고 전선에서 끝까지 함께하겠습니다.”`,
      choices: [
        { id: 'send_grain', label: '군량 160을 급송한다', effect: '식량 -160 · 금 +110 사례 · 동맹군 사기 보강', requireFood: 160 },
        { id: 'send_gold', label: '식량 대신 금 120을 보낸다', effect: '금 -120 · 동맹 결속 강화', requireGold: 120 },
        { id: 'decline', label: '우리도 여유가 없다며 거절', effect: '자원 보존 · 동맹 호의 -1' },
      ],
    }));
  }

  // 3. Contextual: Active war supply ambush
  if (activeWarFront && hostileBorders.length > 0 && !seen.has('enemy_supply_convoy')) {
    const target = activeWarFront.ownerFactionId !== factionId
      ? { territoryId: activeWarFront.id, factionId: activeWarFront.ownerFactionId }
      : hostileBorders[0];
    pool.push(() => ({
      id: 'enemy_supply_convoy',
      round: world.round,
      category: '전선',
      title: '적 보급대 포착 보고',
      speakerKind: 'commander',
      speakerName: vName,
      speakerRole: '선봉장',
      speakerCommanderId: vanguard?.commanderId,
      targetTerritoryId: target.territoryId,
      dialogue: `“척후가 ${shortPlace(world, target.territoryId)} 외곽에서 호위가 얇은 적 보급대를 발견했습니다! 약탈할까요, 불태워 방어선을 흔들까요?”`,
      choices: [
        { id: 'raid_loot', label: '기습 약탈로 물자 탈취', effect: '식량 +210 · 금 +110 · 선봉군 -150명' },
        { id: 'burn_supply', label: '보급로 방화 후 신속 철수', effect: '손실 없음 · 적 영지 방어 -12% & 민심 +20' },
        { id: 'scout_only', label: '매복 경계 · 정찰만 완료', effect: '안전하게 적 영지 정찰 + 선봉군 특식(+10%)' },
      ],
    }));
  }

  // 4. Seasonal events (high priority when matching the current season!)
  const seasonEventId = `season_${season.id}`;
  if (!seen.has(seasonEventId)) {
    if (season.id === 'spring') {
      const leastDev = [...mine].sort((a, b) => (eco.territories[a]?.developed ?? 0) - (eco.territories[b]?.developed ?? 0))[0];
      pool.push(() => ({
        id: 'season_spring',
        round: world.round,
        category: '계절',
        title: '봄 변경 개간 청원',
        speakerKind: 'guard',
        speakerName: gName,
        speakerRole: '내정 보고',
        speakerCommanderId: guard?.commanderId,
        targetTerritoryId: leastDev,
        dialogue: `“눈이 녹아 ${shortPlace(world, leastDev)} 농민들이 황무지 개간을 청원합니다. 종자 식량을 내어주면 영구히 세수가 늘어날 것입니다.”`,
        choices: [
          { id: 'fund_reclaim', label: '종자 식량 120 지원', effect: `식량 -120 · ${shortPlace(world, leastDev)} 개발 +1`, requireFood: 120 },
          { id: 'pre_tax', label: '개간 대신 봄 특별세 징수', effect: '금 +150 · 전 영지 민심 +9' },
          { id: 'self_farm', label: '자율 개간 장려', effect: '식량 +90 · 전 영지 민심 -5' },
        ],
      }));
    } else if (season.id === 'summer') {
      pool.push(() => ({
        id: 'season_summer',
        round: world.round,
        category: '계절',
        title: '여름 군영 열병 조짐',
        speakerKind: 'guard',
        speakerName: gName,
        speakerRole: '군영 보고',
        speakerCommanderId: guard?.commanderId,
        dialogue: `“무더위 속에 선봉 군영에 열병이 돌기 시작했습니다. 서둘러 약재를 구하지 않으면 병력 손실이 커질 것입니다.”`,
        choices: [
          { id: 'buy_medicine', label: '약재 긴급 조달', effect: '금 -130 · 열병 차단 + 선봉군 +120명', requireGold: 130 },
          { id: 'extra_rations', label: '보양 군량 대량 배급', effect: '식량 -140 · 병력 손실 차단 & 전 부대 특식(+10%)', requireFood: 140 },
          { id: 'endure_march', label: '예산 절감 · 강행군 유지', effect: '금 +60 절약 · 선봉군 -260명' },
        ],
      }));
    } else if (season.id === 'autumn') {
      pool.push(() => ({
        id: 'season_autumn',
        round: world.round,
        category: '계절',
        title: '가을 대풍년과 추수 처분',
        speakerKind: 'guard',
        speakerName: gName,
        speakerRole: '수확 보고',
        speakerCommanderId: guard?.commanderId,
        dialogue: `“올해 가을은 서부 전역이 풍년입니다! 다가올 겨울 군량으로 쌓아 둘까요, 백성들과 잔치를 벌일까요?”`,
        choices: [
          { id: 'stockpile', label: '겨울 군량창에 전량 비축', effect: '식량 +280 확보' },
          { id: 'festival', label: '추수 감사 축제 개최', effect: '식량 +90 · 전 영지 민심 -18' },
          { id: 'export_grain', label: '상단에 잉여 곡물 매각', effect: '금 +220 확보' },
        ],
      }));
    } else {
      pool.push(() => ({
        id: 'season_winter',
        round: world.round,
        category: '계절',
        title: '겨울 한파와 변경 난민',
        speakerKind: 'guard',
        speakerName: gName,
        speakerRole: '변경 보고',
        speakerCommanderId: guard?.commanderId,
        dialogue: `“혹한과 전란을 피해 국경 너머 난민 무리가 성문 앞에 몰려들었습니다. 식량을 나눠 받아들이면 장정들을 징병할 수 있습니다.”`,
        choices: [
          { id: 'welcome_refugees', label: '난민 수용 및 구호', effect: '식량 -150 · 선봉군 +420명 · 민심 -6', requireFood: 150 },
          { id: 'labor_levy', label: '노역 조건으로 제한 수용', effect: '금 +130 · 전 영지 민심 +10' },
          { id: 'close_gates', label: '겨울 군량 보존 · 성문 폐쇄', effect: '자원 손실 없음 · 소폭 민심 안정' },
        ],
      }));
    }
  }

  // 5. Ever-green NPC Drama, Diplomacy, Military & Great Maze Events
  const evergreen: (() => PendingCourtEvent)[] = [
    () => ({
      id: 'vanguard_reward',
      round: world.round,
      category: '인물',
      title: '선봉장의 군공 포상 청원',
      speakerKind: 'commander',
      speakerName: vName,
      speakerRole: '선봉장',
      speakerCommanderId: vanguard?.commanderId,
      dialogue: `“병사들이 흙먼지를 뒤집어쓰며 버티고 있습니다. 여기서 넉넉히 포상을 내려 주시면 사기가 하늘을 찌를 것입니다.”`,
      choices: [
        { id: 'generous_bonus', label: '군자금 포상 지급', effect: '금 -140 · 선봉군 +340명 & 특식(+10%)', requireGold: 140 },
        { id: 'honor_medal', label: '전공 훈장과 명예 수여', effect: '비용 없음 · 전 영지 민심 -8 · 선봉군 +100명' },
        { id: 'strict_discipline', label: '군율 강조 · 비용 절감', effect: '금 +70 · 선봉군 -120명' },
      ],
    }),
    () => ({
      id: 'commanders_dispute',
      round: world.round,
      category: '인물',
      title: '선봉장과 수비장의 작전 대립',
      speakerKind: 'commander',
      speakerName: vName,
      speakerRole: `${vName} vs ${gName}`,
      speakerCommanderId: vanguard?.commanderId,
      targetTerritoryId: mine[0],
      dialogue: `“${gName}은(는) 성벽만 높이려 합니다! 공격이 최선의 방어이니, 주력군에 정예 병력을 몰아 주십시오!”`,
      choices: [
        { id: 'back_vanguard', label: `${vName}의 공세안 채택`, effect: '선봉군 +320명 & 특식(+10%) · 민심 +8' },
        { id: 'back_guard', label: `${gName}의 수성안 채택`, effect: `금 -80 · ${shortPlace(world, mine[0])} 축성 +1`, requireGold: 80 },
        { id: 'banquet_mediate', label: '군영 회동으로 직접 중재', effect: '식량 -100 · 아군 전 부대 +160명', requireFood: 100 },
      ],
    }),
    () => ({
      id: 'western_merchant_caravan',
      round: world.round,
      category: '외교',
      title: '서부 거상단의 군수 물자 제안',
      speakerKind: 'merchant',
      speakerName: '대상인 로렌스',
      speakerRole: '서부 상단',
      dialogue: `“전쟁터에 좋은 말과 강철 창이 부족하시지요? 오늘만 특별가로 군마와 보급품을 넘겨 드리겠습니다.”`,
      choices: [
        { id: 'buy_arms', label: '정예 군마·무구 매입', effect: '금 -170 · 전 부대 특식(+10%) & +250명', requireGold: 170 },
        { id: 'buy_grain', label: '비상 식량 대량 매입', effect: '금 -120 · 식량 +260 확보', requireGold: 120 },
        { id: 'tax_caravan', label: '매입 거절 · 통행 관세 징수', effect: '금 +150 · 전 영지 민심 +6' },
      ],
    }),
    () => ({
      id: 'wandering_mercenaries',
      round: world.round,
      category: '전선',
      title: '떠돌이 정예 용병단 알현',
      speakerKind: 'merchant',
      speakerName: '검은 까마귀 용병대장',
      speakerRole: '자유 용병단',
      dialogue: `“동부 전선에서 막 넘어온 백전노장들이오. 금화만 넉넉히 얹어 주면 당장 귀하의 깃발 아래 서겠소.”`,
      choices: [
        { id: 'hire_elite', label: '용병단 본대 고용', effect: '금 -210 · 선봉군 +620명', requireGold: 210 },
        { id: 'hire_scouts', label: '척후병만 싸게 고용', effect: '금 -70 · 접경 적 영지 2곳 즉시 정찰', requireGold: 70 },
        { id: 'dismiss', label: '신뢰할 수 없다며 거절', effect: '자원 보존 · 본토 민심 -4' },
      ],
    }),
    () => ({
      id: 'maze_crack_expedition',
      round: world.round,
      category: '대마궁',
      title: '대마궁 균열 탐사대 보고',
      speakerKind: 'explorer',
      speakerName: '탐사대장 카밀',
      speakerRole: '대마궁 원정대',
      dialogue: `“대마궁 깊은 균열에서 고대 에르툼 광맥을 발견했습니다! 자금을 대주시면 대박을 노려 볼 수 있습니다… 물론 위험도 따릅니다.”`,
      choices: [
        { id: 'deep_delve', label: '심층 탐사 투자 (하이리스크)', effect: '금 -140 · 성공 시 금 +380 & 특식 / 실패 시 소폭 손실', requireGold: 140 },
        { id: 'safe_harvest', label: '외곽 안전 채굴만 허가', effect: '금 +130 · 식량 +60 안정 획득' },
        { id: 'seal_crack', label: '위험 균열 봉쇄 · 안전 확보', effect: '전 영지 민심 -12 · 방어 안정' },
      ],
    }),
    () => ({
      id: 'ertum_tactician',
      round: world.round,
      category: '대마궁',
      title: '에르툼 학자의 고대 전술서',
      speakerKind: 'explorer',
      speakerName: '유랑 학자 발렌틴',
      speakerRole: '마궁 학회',
      dialogue: `“대마궁 서고에서 옛 제국의 행군·진형 기록을 건져 올렸습니다. 귀국의 군제에 보탬이 된다면 기꺼이 넘기지요.”`,
      choices: [
        { id: 'buy_codex', label: '전술서 매입 및 즉시 배포', effect: '금 -150 · 접경 정찰 & 전 부대 +180명 · 특식(+10%)', requireGold: 150 },
        { id: 'barter_food', label: '식량과 유물 자금 교환', effect: '식량 -120 · 금 +190 확보', requireFood: 120 },
        { id: 'decline_scholar', label: '정중히 사양한다', effect: '비용 없음 · 전 영지 민심 -5' },
      ],
    }),
    () => ({
      id: 'siege_engineer',
      round: world.round,
      category: '전선',
      title: '공성 장인의 군비 건의',
      speakerKind: 'guard',
      speakerName: gName,
      speakerRole: '공병 보고',
      speakerCommanderId: guard?.commanderId,
      targetTerritoryId: mine[0],
      dialogue: `“유명한 축성 장인이 찾아왔습니다. 국경 성벽을 보강하거나, 이번 공세용 공성 병기를 제작할 수 있습니다.”`,
      choices: [
        { id: 'build_walls', label: '접경 성벽 보강', effect: `금 -120 · ${shortPlace(world, mine[0])} 축성 +1`, requireGold: 120 },
        { id: 'build_siege', label: '공성 병기 긴급 제작', effect: '금 -130 · 이번 라운드 아군 전 부대 전투력 +10%', requireGold: 130 },
        { id: 'save_budget', label: '국고 절약', effect: '금 +70 비축' },
      ],
    }),
    () => {
      const target = hostileBorders[0] ?? borders[0];
      const fId = target?.factionId ?? world.factionOrder.find(f => f !== factionId) ?? factionId;
      return {
        id: 'secret_envoy',
        round: world.round,
        category: '외교',
        title: `${factionTitle(fId)} 밀사의 은밀한 접촉`,
        speakerKind: 'envoy',
        speakerName: `${factionTitle(fId)} 밀사`,
        speakerRole: '비밀 사절',
        speakerFactionId: fId,
        targetFactionId: fId,
        targetTerritoryId: target?.territoryId,
        dialogue: `“우리 궁정에도 전쟁을 피하고 싶은 이들이 많소. 약소한 성의만 보여 주시면 호의를 다지고 국경 동향도 흘려 드리리다.”`,
        choices: [
          { id: 'accept_secret', label: '밀약 수락 · 선물 전달', effect: `금 -110 · ${factionTitle(fId)} 호의 +2 & 접경 정찰`, requireGold: 110 },
          { id: 'interrogate', label: '밀사 억류 · 군사 정보 캐냄', effect: `${factionTitle(fId)} 접경 영지 즉시 정찰 · 호의 -1` },
          { id: 'send_back', label: '외교 예절을 지켜 돌려보냄', effect: '금 +50 · 전 영지 민심 -4' },
        ],
      };
    },
  ];

  // Prioritize contextual / seasonal events first, then unseen evergreen events, then cycle all evergreen.
  const unseenEvergreen = evergreen.filter((_, idx) => !seen.has(`ev_${idx}`) && !seen.has(evergreen[idx]().id));
  const candidates = pool.length > 0 ? pool : unseenEvergreen.length > 0 ? unseenEvergreen : evergreen;
  const pickIdx = Math.floor(hash01(world, `court-event:${factionId}`) * candidates.length) % candidates.length;
  const event = candidates[pickIdx]();

  eco.pendingCourtEvent = event;
  eco.lastCourtEventRound = world.round;
  return event;
};

/**
 * Resolves the player's chosen option on the pending court event, mutating world state
 * deterministically and returning a crisp NPC reaction line + mechanical summary.
 */
export const resolveCourtEventChoice = (
  world: RegionalWorldState,
  factionId: FactionId,
  choiceId: string,
): CourtEventOutcome => {
  const eco = world.economy;
  const ev = eco?.pendingCourtEvent;
  if (!eco || !ev) throw new Error('처리할 궁정 사건이 없습니다.');
  const choice = ev.choices.find(c => c.id === choiceId);
  if (!choice) throw new Error('알 수 없는 선택지입니다.');

  const treasury = eco.factions[factionId];
  if (choice.requireGold && treasury.gold < choice.requireGold) {
    throw new Error('not enough gold');
  }
  if (choice.requireFood && treasury.food < choice.requireFood) {
    throw new Error('not enough food');
  }
  if (choice.requireGold) treasury.gold -= choice.requireGold;
  if (choice.requireFood) treasury.food -= choice.requireFood;

  const { forces, vanguard } = myCommanders(world, factionId);
  const mine = ownedTerritories(world, factionId);
  const borders = borderEnemiesOf(world, factionId);
  const hostileBorders = borders.filter(b => !atPeace(world, factionId, b.factionId));

  let reactionLine = '“분부대로 거행하겠습니다.”';
  let summary = choice.effect;

  const setGoodwill = (target: FactionId | undefined, delta: number) => {
    if (!target || target === factionId) return;
    eco.goodwill ??= {};
    const key = `${factionId}>${target}`;
    eco.goodwill[key] = Math.max(0, Math.min(MAX_GOODWILL, (eco.goodwill[key] ?? 0) + delta));
  };

  switch (`${ev.id}:${choice.id}`) {
    case 'captive_intel:use_intel': {
      const tid = ev.targetTerritoryId;
      if (tid && eco.territories[tid]) {
        observeTerritoryForFaction(world, factionId, tid);
        eco.territories[tid].sabotagedUntilRound = world.round + SABOTAGE_ROUNDS;
        eco.territories[tid].unrest = clampUnrest(eco.territories[tid].unrest + 20);
      }
      reactionLine = '“약속대로 성문 교대 시간과 식량고 지도를 넘기겠소. 잘 쓰시오.”';
      summary = `${shortPlace(world, tid)} 정찰 완료 및 2라운드 방어 -12% 약화!`;
      break;
    }
    case 'captive_intel:seize_gear':
      treasury.gold += 160;
      reactionLine = '“흥, 헛수고였군. 갑옷이나 챙겨 가시오.”';
      summary = '포로의 군장을 압수해 금 +160을 확보했습니다.';
      break;
    case 'captive_intel:treat_honor':
      setGoodwill(ev.targetFactionId, 1);
      if (eco.infamy?.[factionId]) eco.infamy[factionId] = Math.max(0, eco.infamy[factionId] - 2);
      reactionLine = '“뜻밖의 대우군요… 귀하의 아량은 잊지 않겠습니다.”';
      summary = `${factionTitle(ev.targetFactionId ?? factionId)} 호의 +1, 배신자 낙인 -2.`;
      break;

    case 'ally_grain_plea:send_grain':
      treasury.gold += 110;
      if (ev.targetFactionId && eco.factions[ev.targetFactionId]) {
        eco.factions[ev.targetFactionId].food += 160;
      }
      setGoodwill(ev.targetFactionId, 1);
      reactionLine = '“진정한 맹우이십니다! 감사의 뜻으로 군자금 110을 올려 드립니다.”';
      summary = '동맹국에 식량 160 지원 → 금 +110 사례, 동맹군 전력 보강.';
      break;
    case 'ally_grain_plea:send_gold':
      if (ev.targetFactionId && eco.factions[ev.targetFactionId]) {
        eco.factions[ev.targetFactionId].gold += 120;
      }
      setGoodwill(ev.targetFactionId, 1);
      reactionLine = '“귀한 군자금 감사드립니다. 동맹의 신의를 지키겠습니다.”';
      summary = '동맹국에 금 120 지원 → 동맹 결속 강화.';
      break;
    case 'ally_grain_plea:decline':
      setGoodwill(ev.targetFactionId, -1);
      reactionLine = '“알겠습니다… 우리 힘으로 버텨 보겠습니다.”';
      summary = '군량을 아꼈으나 동맹 호의가 1 하락했습니다.';
      break;

    case 'enemy_supply_convoy:raid_loot':
      treasury.food += 210;
      treasury.gold += 110;
      addForceMen(world, vanguard?.id, -150);
      reactionLine = '“약간의 피해는 있었지만 적의 식량과 군자금을 몽땅 챙겼습니다!”';
      summary = '식량 +210, 금 +110 탈취 (선봉군 -150명).';
      break;
    case 'enemy_supply_convoy:burn_supply':
      if (ev.targetTerritoryId && eco.territories[ev.targetTerritoryId]) {
        observeTerritoryForFaction(world, factionId, ev.targetTerritoryId);
        eco.territories[ev.targetTerritoryId].sabotagedUntilRound = world.round + SABOTAGE_ROUNDS;
        eco.territories[ev.targetTerritoryId].unrest = clampUnrest(eco.territories[ev.targetTerritoryId].unrest + 20);
      }
      reactionLine = '“불길이 밤하늘을 밝혔습니다! 적 수비대가 크게 동요하고 있습니다.”';
      summary = `${shortPlace(world, ev.targetTerritoryId)} 방어 -12%, 민심 +20 (아군 피해 없음).`;
      break;
    case 'enemy_supply_convoy:scout_only':
      if (ev.targetTerritoryId) observeTerritoryForFaction(world, factionId, ev.targetTerritoryId);
      grantRationsAll(world, factionId);
      reactionLine = '“적 배치를 빠짐없이 파악했습니다. 병사들도 기세를 올렸습니다!”';
      summary = `${shortPlace(world, ev.targetTerritoryId)} 정찰 완료 + 아군 전투력 +10% 특식 적용.`;
      break;

    case 'season_spring:fund_reclaim': {
      const tid = ev.targetTerritoryId ?? mine[0];
      if (tid && eco.territories[tid]) {
        eco.territories[tid].developed = Math.min(MAX_DEVELOPED, eco.territories[tid].developed + 1);
      }
      reactionLine = '“백성들이 기뻐하며 새 밭을 일구었습니다. 올해부터 세수가 크게 늘 것입니다!”';
      summary = `${shortPlace(world, tid)} 개발 단계 +1 달성!`;
      break;
    }
    case 'season_spring:pre_tax':
      treasury.gold += 150;
      adjustAllUnrest(world, factionId, 9);
      reactionLine = '“국고는 채웠으나 변경 농민들의 불만이 적지 않습니다.”';
      summary = '금 +150 확보, 전 영지 민심 +9.';
      break;
    case 'season_spring:self_farm':
      treasury.food += 90;
      adjustAllUnrest(world, factionId, -5);
      reactionLine = '“무리하지 않고 차분히 봄 농사를 시작했습니다.”';
      summary = '식량 +90, 전 영지 민심 안정(-5).';
      break;

    case 'season_summer:buy_medicine':
      addForceMen(world, vanguard?.id, 120);
      reactionLine = '“약재가 제때 도착해 열병이 금세 잡혔습니다! 병사들이 안도하고 있습니다.”';
      summary = '열병 피해 차단 + 선봉군 +120명 회복.';
      break;
    case 'season_summer:extra_rations':
      grantRationsAll(world, factionId);
      reactionLine = '“든든히 먹인 덕분에 병사들이 무더위를 이겨내고 기세를 올렸습니다!”';
      summary = '열병 차단 + 아군 전 부대 특식(+10% 전투력).';
      break;
    case 'season_summer:endure_march':
      treasury.gold += 60;
      addForceMen(world, vanguard?.id, -260);
      reactionLine = '“예산은 아꼈지만 군영에서 쓰러지는 병사가 적지 않습니다…”';
      summary = '금 +60 절약, 선봉군 -260명 손실.';
      break;

    case 'season_autumn:stockpile':
      treasury.food += 280;
      reactionLine = '“군량창이 천장까지 가득 찼습니다! 겨울 전쟁도 버틸 수 있습니다.”';
      summary = '식량 +280 비축 완료!';
      break;
    case 'season_autumn:festival':
      treasury.food += 90;
      adjustAllUnrest(world, factionId, -18);
      reactionLine = '“영지 곳곳에서 노랫소리가 울려 퍼집니다. 민심이 크게 안정되었습니다.”';
      summary = '식량 +90, 전 영지 민심 -18 대폭 안정!';
      break;
    case 'season_autumn:export_grain':
      treasury.gold += 220;
      reactionLine = '“이웃 상단에 좋은 값으로 넘겼습니다. 국고가 두둑합니다!”';
      summary = '잉여 곡물 매각으로 금 +220 확보!';
      break;

    case 'season_winter:welcome_refugees':
      addForceMen(world, vanguard?.id, 420);
      adjustAllUnrest(world, factionId, -6);
      reactionLine = '“은혜에 보답하겠다며 젊은 장정 420명이 자원 입대했습니다!”';
      summary = '식량 -150 → 선봉군 +420명 증원, 민심 -6 안정.';
      break;
    case 'season_winter:labor_levy':
      treasury.gold += 130;
      adjustAllUnrest(world, factionId, 10);
      reactionLine = '“노역으로 수익을 거뒀으나 원성이 자자합니다.”';
      summary = '금 +130 확보, 전 영지 민심 +10.';
      break;
    case 'season_winter:close_gates':
      adjustAllUnrest(world, factionId, -3);
      reactionLine = '“군량고를 지켰습니다. 냉정하지만 필요한 결단이었습니다.”';
      summary = '자원 손실 없이 겨울을 대비했습니다.';
      break;

    case 'vanguard_reward:generous_bonus':
      addForceMen(world, vanguard?.id, 340);
      grantRationsAll(world, factionId);
      reactionLine = '“주군의 은덕에 목숨으로 보답하겠습니다! 전군 사기 충천입니다!”';
      summary = '선봉군 +340명 증원 + 전 부대 특식(+10% 전투력)!';
      break;
    case 'vanguard_reward:honor_medal':
      addForceMen(world, vanguard?.id, 100);
      adjustAllUnrest(world, factionId, -8);
      reactionLine = '“명예를 중시하는 주군 아래서 싸우는 것이 자랑스럽습니다.”';
      summary = '선봉군 +100명, 전 영지 민심 -8 안정.';
      break;
    case 'vanguard_reward:strict_discipline':
      treasury.gold += 70;
      addForceMen(world, vanguard?.id, -120);
      reactionLine = '“명령대로 하겠습니다만… 병사들의 불만이 적지 않습니다.”';
      summary = '금 +70 절약, 선봉군 -120명.';
      break;

    case 'commanders_dispute:back_vanguard':
      addForceMen(world, vanguard?.id, 320);
      grantRationsAll(world, factionId);
      adjustAllUnrest(world, factionId, 8);
      reactionLine = '“탁월한 결단입니다! 이 기세로 적 전선을 단숨에 뚫어 보이겠습니다!”';
      summary = '선봉군 +320명 + 특식(+10%), 민심 +8.';
      break;
    case 'commanders_dispute:back_guard': {
      const tid = ev.targetTerritoryId ?? mine[0];
      if (tid && eco.territories[tid]) {
        eco.territories[tid].fortified = Math.min(MAX_FORTIFIED, (eco.territories[tid].fortified ?? 0) + 1);
      }
      reactionLine = '“현명하십니다. 성벽을 굳건히 다져 적의 침공을 꺾겠습니다.”';
      summary = `${shortPlace(world, tid)} 성벽 축성 +1 (+8% 방어력)!`;
      break;
    }
    case 'commanders_dispute:banquet_mediate':
      for (const f of forces) addForceMen(world, f.id, 160);
      reactionLine = '“두 장수가 잔을 부딪치며 화해했습니다. 군령이 하나로 모였습니다!”';
      summary = '아군 전 부대 +160명 보강.';
      break;

    case 'western_merchant_caravan:buy_arms':
      for (const f of forces) addForceMen(world, f.id, 250);
      grantRationsAll(world, factionId);
      reactionLine = '“최상품 강철과 군마만 골라 들였습니다. 다음 전투에서 진가를 보실 겁니다!”';
      summary = '아군 전 부대 +250명 & 특식(+10% 전투력)!';
      break;
    case 'western_merchant_caravan:buy_grain':
      treasury.food += 260;
      reactionLine = '“신속히 군량창으로 옮겨 두었습니다. 거래 감사합니다!”';
      summary = '식량 +260 확보!';
      break;
    case 'western_merchant_caravan:tax_caravan':
      treasury.gold += 150;
      adjustAllUnrest(world, factionId, 6);
      reactionLine = '“관세가 제법 매섭군요… 그래도 규칙대로 내겠습니다.”';
      summary = '금 +150 징수, 민심 +6.';
      break;

    case 'wandering_mercenaries:hire_elite':
      addForceMen(world, vanguard?.id, 620);
      reactionLine = '“좋아, 계약 성사다! 칼값은 전장에서 톡톡히 치러 주지!”';
      summary = '정예 용병단 합류 → 선봉군 +620명!';
      break;
    case 'wandering_mercenaries:hire_scouts': {
      const picks = (hostileBorders.length > 0 ? hostileBorders : borders).slice(0, 2);
      for (const p of picks) observeTerritoryForFaction(world, factionId, p.territoryId);
      reactionLine = '“적진 코앞까지 갔다 왔소. 병력 배치를 모두 지도에 적어 두었지.”';
      summary = picks.length
        ? `${picks.map(p => shortPlace(world, p.territoryId)).join(', ')} 즉시 정찰 완료!`
        : '인접 지역 정찰을 마쳤습니다.';
      break;
    }
    case 'wandering_mercenaries:dismiss':
      adjustAllUnrest(world, factionId, -4);
      reactionLine = '“아쉽군. 다른 주군을 찾아 떠나지.”';
      summary = '국고를 보존하고 민심이 소폭 안정되었습니다.';
      break;

    case 'maze_crack_expedition:deep_delve': {
      const success = hash01(world, `maze-delve:${factionId}`) < 0.65;
      if (success) {
        treasury.gold += 380;
        grantRationsAll(world, factionId);
        reactionLine = '“대성공입니다! 고대 에르툼 결정과 전술 유물을 무사히 끌어올렸습니다!”';
        summary = '탐사 대성공! 금 +380 & 아군 전 부대 특식(+10%)!';
      } else {
        treasury.gold += 90;
        addForceMen(world, vanguard?.id, -200);
        reactionLine = '“균열이 무너져 호위병 일부를 잃었습니다… 그래도 광석 일부는 챙겼습니다.”';
        summary = '탐사 난항: 금 +90 회수, 선봉군 -200명 손실.';
      }
      break;
    }
    case 'maze_crack_expedition:safe_harvest':
      treasury.gold += 130;
      treasury.food += 60;
      reactionLine = '“무리하지 않고 외곽 광맥만 안전하게 채굴해 돌아왔습니다.”';
      summary = '금 +130, 식량 +60 안정 획득.';
      break;
    case 'maze_crack_expedition:seal_crack':
      adjustAllUnrest(world, factionId, -12);
      reactionLine = '“불안하던 균열을 단단히 봉쇄해 백성들이 한시름 놓았습니다.”';
      summary = '전 영지 민심 -12 대폭 안정.';
      break;

    case 'ertum_tactician:buy_codex':
      for (const f of forces) addForceMen(world, f.id, 180);
      for (const b of borders.slice(0, 3)) observeTerritoryForFaction(world, factionId, b.territoryId);
      grantRationsAll(world, factionId);
      reactionLine = '“옛 제국의 진법이 귀하의 손에서 되살아나겠군요. 행운을 빕니다!”';
      summary = '접경 적 영지 정찰 + 아군 전 부대 +180명 & 특식(+10%)!';
      break;
    case 'ertum_tactician:barter_food':
      treasury.gold += 190;
      reactionLine = '“훌륭한 군량입니다. 약속대로 학회 금화를 건네드리지요.”';
      summary = '식량 -120 → 금 +190 확보.';
      break;
    case 'ertum_tactician:decline_scholar':
      adjustAllUnrest(world, factionId, -5);
      reactionLine = '“언젠가 제 기록이 필요해지실 겁니다. 이만 물러가겠습니다.”';
      summary = '비용 없이 민심이 소폭 안정되었습니다.';
      break;

    case 'siege_engineer:build_walls': {
      const tid = ev.targetTerritoryId ?? mine[0];
      if (tid && eco.territories[tid]) {
        eco.territories[tid].fortified = Math.min(MAX_FORTIFIED, (eco.territories[tid].fortified ?? 0) + 1);
      }
      reactionLine = '“돌성벽을 한 층 더 높였습니다. 웬만한 공세엔 끄떡없을 겁니다!”';
      summary = `${shortPlace(world, tid)} 성벽 축성 +1 (+8% 방어력)!`;
      break;
    }
    case 'siege_engineer:build_siege':
      grantRationsAll(world, factionId);
      reactionLine = '“공성 추와 방패 수레를 전군에 배치했습니다. 지금 바로 치고 들어가시죠!”';
      summary = '이번 라운드 아군 전 부대 전투력 +10% 강화!';
      break;
    case 'siege_engineer:save_budget':
      treasury.gold += 70;
      reactionLine = '“알겠습니다. 다음 기회에 다시 찾아뵙겠습니다.”';
      summary = '금 +70 비축.';
      break;

    case 'secret_envoy:accept_secret':
      setGoodwill(ev.targetFactionId, 2);
      if (ev.targetTerritoryId) observeTerritoryForFaction(world, factionId, ev.targetTerritoryId);
      reactionLine = '“현명한 거래였습니다. 우리 궁정에도 귀하의 뜻을 잘 전하겠습니다.”';
      summary = `${factionTitle(ev.targetFactionId ?? factionId)} 호의 +2 & 접경 영지 정찰 완료!`;
      break;
    case 'secret_envoy:interrogate':
      setGoodwill(ev.targetFactionId, -1);
      for (const b of borders.filter(x => x.factionId === ev.targetFactionId).slice(0, 2)) {
        observeTerritoryForFaction(world, factionId, b.territoryId);
      }
      reactionLine = '“이건 외교 결례요! 우리 주군이 가만있지 않을 것이오!”';
      summary = `${factionTitle(ev.targetFactionId ?? factionId)} 접경 정찰 확보 (호의 -1).`;
      break;
    case 'secret_envoy:send_back':
      treasury.gold += 50;
      adjustAllUnrest(world, factionId, -4);
      reactionLine = '“예의를 갖춰 주셔서 감사합니다. 평안하시길.”';
      summary = '금 +50, 민심 소폭 안정.';
      break;
  }

  eco.seenCourtEvents ??= [];
  if (!eco.seenCourtEvents.includes(ev.id)) eco.seenCourtEvents.push(ev.id);
  eco.pendingCourtEvent = undefined;

  appendRegionalHistory(world, 'court_event_resolved', {
    factionId,
    eventId: ev.id,
    choiceId: choice.id,
    title: ev.title,
  });

  return {
    eventTitle: ev.title,
    speakerName: ev.speakerName,
    reactionLine,
    summary,
  };
};
