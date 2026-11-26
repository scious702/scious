// 12 Unique Wandering & Great Labyrinth Heroes — faction-free characters players
// can discover, scout, and recruit into both their Court 3 Offices and Battle Staff.
import type { Commander } from '../arena/roster.ts';
import type { FactionId, RegionalWorldState } from './types.ts';

export interface WanderingHero {
  id: string;
  name: string;
  epithet: string;
  origin: string;
  glyph: string;
  tags: Commander['tags'];
  ability: Commander['ability'];
  recruitGold: number;
  bio: string;
  line: string;
  recruitQuote: string;
}

export const HERO_SCOUT_COST = 100;

export const WANDERING_HEROES: WanderingHero[] = [
  {
    id: 'wander_kain',
    name: '카인',
    epithet: '대미궁의 검은 사냥꾼',
    origin: '대미궁 외곽',
    glyph: '🗡',
    tags: ['aggressive', 'perceptive'],
    ability: 'frontal_push',
    recruitGold: 260,
    bio: '에르툼 균열 밑바닥에서 괴물과 도적을 사냥하던 전설의 용병. 적진의 급소를 귀신같이 찾아낸다.',
    line: '대미궁 괴물에 비하면 인간 군대는 양반이지. 값만 쳐 주면 적장 목을 따다 주마.',
    recruitQuote: '계약 성립이다. 다음 전투엔 나를 기병 선두에 세워 줘.',
  },
  {
    id: 'wander_sylvie',
    name: '실비',
    epithet: '안개 시장의 정보상',
    origin: '서부 암시장',
    glyph: '🕯',
    tags: ['perceptive'],
    ability: 'predict',
    recruitGold: 240,
    bio: '열다섯 나라 궁정의 비밀 편지를 전부 복사해 두고 파는 수상한 정보상. 웃을 때가 제일 위험하다.',
    line: '비밀은 썩기 전에 팔아야 제값이죠. 당신네 적국 작전표, 하나 사시겠어요?',
    recruitQuote: '후후, 현명한 투자예요. 첩보관 자리가 비어 있다면 더 잘해 드릴 수 있는데?',
  },
  {
    id: 'wander_balthazar',
    name: '발타자르',
    epithet: '은퇴한 제국 공성 장인',
    origin: '구제국 유민',
    glyph: '🛡',
    tags: ['steadfast', 'cautious'],
    ability: 'shield_wall',
    recruitGold: 230,
    bio: '무너진 구제국 최후의 성벽을 설계했던 노장. 말투는 깐깐하지만 방패벽 하나는 대륙 최강이다.',
    line: '요즘 애송이들은 방패 각도도 못 맞추더군. 제대로 된 수성이 뭔지 가르쳐 줄까?',
    recruitQuote: '좋아, 내 뼈를 묻을 마지막 성벽을 네 나라에 세워 주지.',
  },
  {
    id: 'wander_linnea',
    name: '리네아',
    epithet: '떠돌이 약초 군의관',
    origin: '남부 삼림',
    glyph: '🌿',
    tags: ['cautious'],
    ability: 'orderly_retreat',
    recruitGold: 200,
    bio: '전장을 따라다니며 편 가리지 않고 부상병을 살리는 괴짜 약초사. 병사들 사이에선 성녀 취급을 받는다.',
    line: '다들 죽으려고 싸우나 봐요? 제가 따라가면 최소한 반은 살려서 데려올 텐데.',
    recruitQuote: '약초 바구니 챙겼어요! 무모한 돌격만 안 하시면 제가 끝까지 챙겨 드릴게요.',
  },
  {
    id: 'wander_renard',
    name: '르나르',
    epithet: '황금 저울의 방랑 상인',
    origin: '내해 교역선',
    glyph: '⚖',
    tags: ['perceptive', 'cautious'],
    ability: 'predict',
    recruitGold: 220,
    bio: '망해 가는 영지도 1년 만에 흑자로 돌려놓는다는 전설의 회계사. 단, 전쟁 비용엔 늘 잔소리가 심하다.',
    line: '나라 살림이 주먹구구시군요. 제게 재상 자리를 맡기시면 금고가 숨을 쉴 겁니다.',
    recruitQuote: '좋습니다! 오늘부터 불필요한 지출은 전부 제가 잘라내겠습니다.',
  },
  {
    id: 'wander_freya',
    name: '프레이야',
    epithet: '백야의 매사냥꾼',
    origin: '북방 설원',
    glyph: '🏹',
    tags: ['perceptive', 'mobile'],
    ability: 'intercept',
    recruitGold: 240,
    bio: '눈보라 속에서도 300보 밖 깃발을 꿰뚫는 북방의 명궁. 과묵하지만 매와 대화할 때만 웃는다.',
    line: '바람이 바뀌었어. 네 깃발 아래라면 활시위를 당겨 볼 가치가 있겠군.',
    recruitQuote: '내 화살은 빗나가지 않아. 궁병대 지휘는 내게 맡겨.',
  },
  {
    id: 'wander_gaston',
    name: '가스통',
    epithet: '대식가 군량 대장',
    origin: '남부 곡창 유랑단',
    glyph: '🍖',
    tags: ['steadfast'],
    ability: 'shield_wall',
    recruitGold: 190,
    bio: '전쟁터 한복판에서도 솥을 걸고 스튜를 끓이는 호걸. 그가 군수관을 맡으면 군량이 신기하게 남는다.',
    line: '빈속으로 싸우면 이길 싸움도 지는 법이지! 나랑 같이 대륙 최고의 밥차를 굴려 보자고!',
    recruitQuote: '하하! 오늘 저녁은 특식이다! 군량 창고 열쇠부터 넘겨 줘!',
  },
  {
    id: 'wander_isolde_m',
    name: '미레유',
    epithet: '유랑 가극단의 붉은 검희',
    origin: '서부 유랑극단',
    glyph: '🌹',
    tags: ['aggressive', 'inspiring'],
    ability: 'frontal_push',
    recruitGold: 250,
    bio: '낮에는 광장에서 검무를 추고 밤에는 귀족의 의뢰를 처리하는 미스터리한 검사. 화려한 승부를 사랑한다.',
    line: '지루한 소모전은 딱 질색이에요. 멋진 승부수를 던질 군주라면 기꺼이 검을 바치죠.',
    recruitQuote: '막이 올랐네요! 서부 전체가 숨죽이고 볼 무대를 만들어 봅시다!',
  },
  {
    id: 'wander_darius',
    name: '다리우스',
    epithet: '몰락 가문의 검은 기사',
    origin: '구 변경백령',
    glyph: '⚔',
    tags: ['aggressive'],
    ability: 'frontal_push',
    recruitGold: 230,
    bio: '음모로 영지를 잃고 떠도는 강직한 중기병 지휘관. 신의 있는 주군을 만나면 목숨을 아끼지 않는다.',
    line: '배신자들이 판치는 세상이지만, 아직 검의 명예를 믿는 군주가 남았는지 보러 왔소.',
    recruitQuote: '내 창과 충성을 바치겠소. 다만 부당한 배신만은 명하지 마시오.',
  },
  {
    id: 'wander_tessa',
    name: '테사',
    epithet: '대미궁 측량사',
    origin: '에르툼 탐사길드',
    glyph: '🧭',
    tags: ['perceptive'],
    ability: 'intercept',
    recruitGold: 210,
    bio: '서부 모든 협곡과 숨은 샛길을 지도에 그려 넣고 다니는 천재 측량사. 지형 활용과 궁병 지원에 능하다.',
    line: '당신네 지도, 샛길 세 개나 빠져 있는데요? 제가 고쳐 드릴 테니 연구비 좀 대주시죠!',
    recruitQuote: '계약 완료! 이제 어느 지형에서 싸워도 고지는 우리 차지예요!',
  },
  {
    id: 'wander_orlov',
    name: '오를로프',
    epithet: '철가면의 포로 중개인',
    origin: '국경 자유시',
    glyph: '🎭',
    tags: ['cautious', 'aggressive'],
    ability: 'orderly_retreat',
    recruitGold: 220,
    bio: '전장 뒤편에서 적 후방을 교란하고 포로를 빼돌리는 뒷세계의 해결사. 정체는 아무도 모른다.',
    line: '정정당당한 전쟁? 교과서에나 나오는 얘기지. 더러운 일은 내가 대신 해 주마.',
    recruitQuote: '현명하군. 적 후방에 불을 지르고 싶을 때 언제든 날 불러.',
  },
  {
    id: 'wander_celeste',
    name: '셀레스테',
    epithet: '별을 읽는 방랑 점성술사',
    origin: '동방 순례길',
    glyph: '✨',
    tags: ['perceptive', 'steadfast'],
    ability: 'predict',
    recruitGold: 270,
    bio: '별자리로 적장의 습관과 계절의 변덕을 꿰뚫어 본다는 신비로운 학자. 왕들이 서로 모시려 안달이다.',
    line: '별들이 서부의 새 주인을 가리키고 있어요. 잠시 당신의 곁에서 그 운명을 지켜봐도 될까요?',
    recruitQuote: '별빛이 당신의 깃발을 비추네요. 적의 다음 수는 제가 미리 읽어 드리겠습니다.',
  },
];

export const wanderingHeroById = (id: string): WanderingHero | undefined =>
  WANDERING_HEROES.find(h => h.id === id);

export const toCommander = (h: WanderingHero): Commander => ({
  id: h.id,
  name: h.name,
  tags: [...h.tags],
  ability: h.ability,
  line: h.line,
});

/** Deterministically picks up to 3 currently visiting wandering heroes for this faction. */
export const visitingWanderingHeroes = (world: RegionalWorldState, factionId: FactionId): WanderingHero[] => {
  const taken = new Set(world.economy?.recruitedWanderers ?? []);
  const pool = WANDERING_HEROES.filter(h => !taken.has(h.id));
  if (pool.length <= 3) return pool;

  const cycle = Math.floor((Math.max(1, world.round) - 1) / 3);
  const offset = world.economy?.scoutedHeroOffset?.[factionId] ?? 0;
  let h = (world.seed ^ ((cycle + offset * 7) * 2654435761)) >>> 0;
  for (const ch of factionId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;

  const picked: WanderingHero[] = [];
  const remaining = [...pool];
  for (let i = 0; i < 3 && remaining.length > 0; i++) {
    h = (Math.imul(h ^ (h >>> 15), 0x85ebca6b) + 0x9e3779b9) >>> 0;
    const idx = h % remaining.length;
    picked.push(remaining.splice(idx, 1)[0]);
  }
  return picked;
};
