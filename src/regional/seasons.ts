// 4-Season Strategic Calendar (1 year = 4 rounds) & Contextual NPC Commander Whispers.
// Gives the campaign a living yearly rhythm: Spring development discounts, Autumn bumper
// harvests, and Winter logistics crunches — plus reactive NPC commentary on the strategy map.
import type { FactionId, RegionalWorldState } from './types.ts';
import { CAMPAIGN_FACTION_CONTENT } from './campaign-content.ts';
import { factionTraitOf } from './faction-traits.ts';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonInfo {
  id: SeasonId;
  year: number;
  name: string;
  glyph: string;
  title: string;
  summary: string;
  foodMul: number;
  upkeepMul: number;
  devCostMul: number;
}

const SEASON_TABLE: Record<SeasonId, Omit<SeasonInfo, 'year' | 'title'>> = {
  spring: {
    id: 'spring',
    name: '봄',
    glyph: '🌸',
    summary: '개간기 · 영지 투자 비용 -15%',
    foodMul: 1.0,
    upkeepMul: 1.0,
    devCostMul: 0.85,
  },
  summer: {
    id: 'summer',
    name: '여름',
    glyph: '☀',
    summary: '원정기 · 식량 생산 +5% · 공세 적기',
    foodMul: 1.05,
    upkeepMul: 1.0,
    devCostMul: 1.0,
  },
  autumn: {
    id: 'autumn',
    name: '가을',
    glyph: '🍂',
    summary: '수확기 · 식량 생산 +25% · 겨울 대비 비축',
    foodMul: 1.25,
    upkeepMul: 1.0,
    devCostMul: 1.0,
  },
  winter: {
    id: 'winter',
    name: '겨울',
    glyph: '❄',
    summary: '동절기 · 식량 -15%, 군량 소모 +35%',
    foodMul: 0.85,
    upkeepMul: 1.35,
    devCostMul: 1.0,
  },
};

const ORDER: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const seasonOf = (round: number): SeasonInfo => {
  const r = Math.max(1, Math.floor(round));
  const id = ORDER[(r - 1) % 4];
  const year = Math.floor((r - 1) / 4) + 1;
  const base = SEASON_TABLE[id];
  return {
    ...base,
    year,
    title: `${year}년차 ${base.name}`,
  };
};

export interface CommanderWhisper {
  speakerName: string;
  speakerRole: string;
  commanderId?: string;
  text: string;
  tone: 'info' | 'warn' | 'urgent';
}

/**
 * Picks a contextual 1-line NPC remark from the player's own vanguard/guard commander
 * reacting to the current season, war fronts, supplies, captives, or diplomacy.
 */
export const commanderWhisper = (world: RegionalWorldState, factionId: FactionId): CommanderWhisper | null => {
  const myForces = Object.values(world.forces).filter(f => f.factionId === factionId);
  const vanguard = myForces.find(f => f.id.endsWith('_vanguard')) ?? myForces[0];
  const guard = myForces.find(f => f.id.endsWith('_guard')) ?? vanguard;
  const cmdName = (cid?: string) =>
    (cid && CAMPAIGN_FACTION_CONTENT[factionId]?.commanders[cid]?.name) || '선봉장';

  const season = seasonOf(world.round);
  const eco = world.economy;
  const treasury = eco?.factions[factionId];

  // 1. Urgent: homeland under attack!
  const defending = Object.values(world.territories).find(
    t => t.ownerFactionId === factionId && t.activeFront && t.activeFront.attackerFactionId !== factionId,
  );
  if (defending) {
    const place = defending.name.split(' · ').at(-1) ?? defending.name;
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '수비장',
      commanderId: guard?.commanderId,
      text: `적군이 ${place} 방어선 안쪽까지 파고들었습니다! 반격으로 밀어내지 않으면 영지가 넘어갑니다.`,
      tone: 'urgent',
    };
  }

  // 2. Urgent: food crisis or harsh winter shortage
  if (treasury && treasury.food < 180) {
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '군량 보고',
      commanderId: guard?.commanderId,
      text: season.id === 'winter'
        ? '한겨울 군량 소모가 매섭습니다. 식량이 바닥나면 병사들이 흩어지니 보급과 내정을 살펴야 합니다.'
        : '군량고가 아슬아슬합니다. 곡창 지대에 투자하거나 당장 무리한 징병은 피하는 편이 좋겠습니다.',
      tone: 'urgent',
    };
  }

  // 3. Active offensive partial front — push the advantage!
  const pushing = Object.values(world.territories).find(
    t => t.ownerFactionId !== factionId && t.activeFront?.attackerFactionId === factionId,
  );
  if (pushing && pushing.activeFront) {
    const place = pushing.name.split(' · ').at(-1) ?? pushing.name;
    return {
      speakerName: cmdName(vanguard?.commanderId),
      speakerRole: '선봉장',
      commanderId: vanguard?.commanderId,
      text: `${place}의 ${pushing.activeFront.depth}/${pushing.controlPoints.length} 지점을 확보했습니다. 적이 전열을 추스르기 전에 마저 밀어붙입시다!`,
      tone: 'warn',
    };
  }

  // 4. Unprocessed captive officer
  const captives = eco?.captives ?? [];
  if (captives.length > 0) {
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '포로 보고',
      commanderId: guard?.commanderId,
      text: `생포한 적장 ${captives[0].officer.name}이(가) 처분을 기다립니다. 상단 '인물'에서 등용·몸값·석방을 정해 주십시오.`,
      tone: 'info',
    };
  }

  // 1b. Urgent: active rebellion uprising!
  const activeReb = (eco?.pendingRebellions ?? []).find(
    r => r.factionId === factionId && world.territories[r.territoryId]?.ownerFactionId === factionId,
  );
  if (activeReb) {
    const place = world.territories[activeReb.territoryId]?.name.split(' · ').at(-1) ?? activeReb.territoryId;
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '반란 경보',
      commanderId: guard?.commanderId,
      text: `${place}에서 ${activeReb.rebelName}이(가) 봉기했습니다! 상단 '반란 진압'에서 직접 토벌하거나 회유하십시오!`,
      tone: 'urgent',
    };
  }

  // 5. High unrest or unpacified conquered territory
  if (eco) {
    const hotOccupied = Object.values(world.territories).find(
      t => t.ownerFactionId === factionId && eco.territories[t.id]?.occupied && (eco.territories[t.id]?.unrest ?? 0) >= 50,
    );
    if (hotOccupied) {
      const place = hotOccupied.name.split(' · ').at(-1) ?? hotOccupied.name;
      return {
        speakerName: cmdName(guard?.commanderId),
        speakerRole: '점령지 치안',
        commanderId: guard?.commanderId,
        text: `새로 점령한 ${place}이(가) 불안합니다! 잔치·구호·부대 주둔으로 민심을 25 이하로 낮추지 않으면 반란이 일어납니다.`,
        tone: 'warn',
      };
    }
    const hot = Object.values(world.territories).find(
      t => t.ownerFactionId === factionId && (eco.territories[t.id]?.unrest ?? 0) >= 55,
    );
    if (hot) {
      const place = hot.name.split(' · ').at(-1) ?? hot.name;
      return {
        speakerName: cmdName(guard?.commanderId),
        speakerRole: '치안 보고',
        commanderId: guard?.commanderId,
        text: `${place}의 민심이 들끓고 있습니다. 반란이 터지기 전에 구호나 잔치로 가라앉혀야 합니다.`,
        tone: 'warn',
      };
    }
  }

  // 6. Seasonal & opening briefings
  if (world.round === 1) {
    const trait = factionTraitOf(factionId);
    return {
      speakerName: cmdName(vanguard?.commanderId),
      speakerRole: '선봉장',
      commanderId: vanguard?.commanderId,
      text: trait
        ? `우리의 강점인 「${trait.name}」을(를) 살려 서부의 패권을 노립시다. 초반 3라운드는 이웃들이 먼저 치지 않습니다.`
        : '전군의 출진 준비가 끝났습니다. 인접 영지를 정찰하고 국력을 다진 뒤 진격합시다.',
      tone: 'info',
    };
  }
  if (season.id === 'winter') {
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '동절기 보고',
      commanderId: guard?.commanderId,
      text: '겨울바람이 거셉니다. 이번 라운드는 군량 소모가 늘어나니 전선을 점검하고 무리한 원정은 신중히 결정하십시오.',
      tone: 'warn',
    };
  }
  if (season.id === 'autumn') {
    return {
      speakerName: cmdName(guard?.commanderId),
      speakerRole: '수확기 보고',
      commanderId: guard?.commanderId,
      text: '가을 수확철이라 식량이 넉넉히 들어옵니다. 다가올 겨울을 대비해 군량을 비축하거나 공세를 준비할 적기입니다.',
      tone: 'info',
    };
  }
  if (season.id === 'spring') {
    return {
      speakerName: cmdName(vanguard?.commanderId),
      speakerRole: '개간기 보고',
      commanderId: vanguard?.commanderId,
      text: '봄 개간기를 맞아 영지 투자 비용이 15% 줄었습니다. 지금 국고를 키워 두면 중반 전쟁이 훨씬 수월해집니다.',
      tone: 'info',
    };
  }

  return {
    speakerName: cmdName(vanguard?.commanderId),
    speakerRole: '선봉장',
    commanderId: vanguard?.commanderId,
    text: '여름 원정기입니다. 접경 적 영지에 첩보 공작을 걸거나 두 부대로 협공(+12%)을 노려 보십시오.',
    tone: 'info',
  };
};
