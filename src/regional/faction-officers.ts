// Faction-specific officers and staff advisors so each realm has its own cast
// instead of sharing the same eight generic adjutants across all 15 nations.
import type { Commander, Tag } from '../arena/roster.ts';
import type { FactionId } from './types.ts';

interface OfficerSeed {
  id: string;
  name: string;
  tags: Tag[];
  ability: Commander['ability'];
  line: string;
}

const WESTERN_ROSTER: Record<string, OfficerSeed[]> = {
  cardora: [
    { id: 'cardora_bren', name: '브렌', tags: ['perceptive'], ability: 'predict', line: '갱도 울림처럼 적 기병 발소리가 먼저 들립니다.' },
    { id: 'cardora_garrick', name: '개릭', tags: ['steadfast'], ability: 'shield_wall', line: '광산연방의 철벽은 쉽게 뚫리지 않습니다.' },
    { id: 'cardora_torin', name: '토린', tags: ['aggressive'], ability: 'frontal_push', line: '곡괭이 쥐던 힘으로 정면을 뚫어 버립시다!' },
    { id: 'cardora_fiona', name: '피오나', tags: ['cautious'], ability: 'orderly_retreat', line: '돌아갈 길을 남겨 두어야 조합이 버팁니다.' },
  ],
  varken: [
    { id: 'varken_alric', name: '알릭', tags: ['perceptive'], ability: 'predict', line: '협곡 바람 방향을 보면 적의 노림수가 보입니다.' },
    { id: 'varken_bram', name: '브람', tags: ['steadfast'], ability: 'shield_wall', line: '바르켄 왕국군 군율대로 전열을 굳히겠습니다.' },
    { id: 'varken_corin', name: '코린', tags: ['aggressive'], ability: 'frontal_push', line: '기세를 잡았을 때 밀어붙여야 끝이 납니다!' },
    { id: 'varken_mira', name: '미라', tags: ['cautious'], ability: 'orderly_retreat', line: '무리한 추격은 병사만 잃을 뿐입니다.' },
  ],
  erbaine: [
    { id: 'erbaine_darian', name: '다리안', tags: ['perceptive'], ability: 'predict', line: '선거왕국 의회보다 전장 속내가 읽기 쉽군요.' },
    { id: 'erbaine_cedric', name: '세드릭', tags: ['steadfast'], ability: 'shield_wall', line: '가문들의 명예를 걸고 중앙을 지키겠습니다.' },
    { id: 'erbaine_viktor', name: '빅토르', tags: ['aggressive'], ability: 'frontal_push', line: '화려한 돌파로 표결장까지 울리게 합시다!' },
    { id: 'erbaine_clara', name: '클라라', tags: ['cautious'], ability: 'orderly_retreat', line: '병력을 보존해야 다음 선거에서도 발언권이 남습니다.' },
  ],
  kassel: [
    { id: 'kassel_rowan', name: '로완', tags: ['perceptive'], ability: 'predict', line: '제후들이 제각각 움직여도 적의 약점은 하나입니다.' },
    { id: 'kassel_walter', name: '발터', tags: ['steadfast'], ability: 'shield_wall', line: '자유제후연맹의 방패는 한 치도 밀리지 않습니다.' },
    { id: 'kassel_olaf', name: '올라프', tags: ['aggressive'], ability: 'frontal_push', line: '회의는 끝났습니다, 지금 바로 짓밟읍시다!' },
    { id: 'kassel_sylvia', name: '실비아', tags: ['cautious'], ability: 'orderly_retreat', line: '제후 병력은 아껴 써야 연맹이 유지됩니다.' },
  ],
  rovain: [
    { id: 'rovain_henrik', name: '헨릭', tags: ['perceptive'], ability: 'predict', line: '사방에서 모이는 길목이라 적 동선이 훤합니다.' },
    { id: 'rovain_artur', name: '아르투르', tags: ['steadfast'], ability: 'shield_wall', line: '관문을 지키는 마음으로 단단히 막아내겠습니다.' },
    { id: 'rovain_dante', name: '단테', tags: ['aggressive'], ability: 'frontal_push', line: '교차로에선 먼저 치는 쪽이 길을 차지합니다!' },
    { id: 'rovain_iris', name: '이리스', tags: ['cautious'], ability: 'orderly_retreat', line: '문은 지키되 무리하게 내달리진 마십시오.' },
  ],
  scholeria: [
    { id: 'scholeria_julian', name: '줄리안', tags: ['perceptive'], ability: 'predict', line: '정찰 기록과 수치는 거짓말을 하지 않습니다.' },
    { id: 'scholeria_magnus', name: '마그누스', tags: ['steadfast'], ability: 'shield_wall', line: '교범대로 방패벽을 유지하면 적은 지칩니다.' },
    { id: 'scholeria_gideon', name: '기드온', tags: ['aggressive'], ability: 'frontal_push', line: '계산이 끝났다면 망설이지 말고 돌격합시다!' },
    { id: 'scholeria_otto', name: '오토', tags: ['cautious'], ability: 'orderly_retreat', line: '손실 비율이 한계를 넘기 전에 물러서야 합니다.' },
  ],
  harzen: [
    { id: 'harzen_oskar', name: '오스카', tags: ['perceptive'], ability: 'predict', line: '백작 가문들의 기병 운용은 손바닥 보듯 압니다.' },
    { id: 'harzen_boris', name: '보리스', tags: ['steadfast'], ability: 'shield_wall', line: '오래된 가문의 방패는 결코 꺾이지 않습니다.' },
    { id: 'harzen_karl', name: '카를', tags: ['aggressive'], ability: 'frontal_push', line: '귀족 기병대의 위세를 정면으로 보여줍시다!' },
    { id: 'harzen_veronika', name: '베로니카', tags: ['cautious'], ability: 'orderly_retreat', line: '체면보다 전선 유지가 먼저입니다.' },
  ],
  rosen_dual_crown: [
    { id: 'rosen_seraph', name: '세라프', tags: ['perceptive'], ability: 'predict', line: '양쪽 전선의 호흡 차이를 읽고 있습니다.' },
    { id: 'rosen_hugo', name: '휴고', tags: ['steadfast'], ability: 'shield_wall', line: '쌍왕관의 규율로 전열을 흔들림 없이 세웁시다.' },
    { id: 'rosen_kael', name: '카엘', tags: ['aggressive'], ability: 'frontal_push', line: '두 왕관의 창끝이 적진을 갈라 놓을 것입니다!' },
    { id: 'rosen_nora', name: '노라', tags: ['cautious'], ability: 'orderly_retreat', line: '한쪽이 무너지면 양쪽 다 흔들립니다. 신중히 갑시다.' },
  ],
  westwind_march: [
    { id: 'westwind_astrid', name: '아스트리드', tags: ['perceptive'], ability: 'predict', line: '변경 초원의 먼지 기둥만 봐도 기병 수가 읽힙니다.' },
    { id: 'westwind_sven', name: '스벤', tags: ['steadfast'], ability: 'shield_wall', line: '서풍 변경의 수비선은 바람보다 질깁니다.' },
    { id: 'westwind_erik', name: '에릭', tags: ['aggressive'], ability: 'frontal_push', line: '서풍처럼 몰아쳐 적 궁병부터 쓸어 버립시다!' },
    { id: 'westwind_jonas', name: '요나스', tags: ['cautious'], ability: 'orderly_retreat', line: '변경은 원군이 늦습니다. 병력을 아껴야 합니다.' },
  ],
  arkel_holy_city: [
    { id: 'arkel_emil', name: '에밀', tags: ['perceptive'], ability: 'predict', line: '성도 서고의 전례와 똑같은 포진이군요.' },
    { id: 'arkel_theodor', name: '테오도르', tags: ['steadfast'], ability: 'shield_wall', line: '성도의 방패 아래 전열을 단단히 지키겠습니다.' },
    { id: 'arkel_leo', name: '레오', tags: ['aggressive'], ability: 'frontal_push', line: '주저하면 기회만 넘겨줄 뿐, 밀어붙입시다!' },
    { id: 'arkel_vera', name: '베라', tags: ['cautious'], ability: 'orderly_retreat', line: '불필요한 유혈을 줄이는 편이 길게 갑니다.' },
  ],
  nerva: [
    { id: 'nerva_marcus', name: '마르쿠스', tags: ['perceptive'], ability: 'predict', line: '넓은 곡창 평야에선 기동 타이밍이 전부입니다.' },
    { id: 'nerva_lucas', name: '루카스', tags: ['steadfast'], ability: 'shield_wall', line: '보병들이 들판 한가운데서 중심을 잡아주겠습니다.' },
    { id: 'nerva_felix', name: '펠릭스', tags: ['aggressive'], ability: 'frontal_push', line: '보급이 넉넉합니다! 지칠 때까지 몰아붙입시다!' },
    { id: 'nerva_helena', name: '헬레나', tags: ['cautious'], ability: 'orderly_retreat', line: '수확철 인력을 함부로 소모해선 안 됩니다.' },
  ],
  landed_principality: [
    { id: 'landed_anya', name: '아냐', tags: ['perceptive'], ability: 'predict', line: '적 후방 움직임이 심상치 않습니다. 곧 나옵니다.' },
    { id: 'landed_mateo', name: '마테오', tags: ['steadfast'], ability: 'shield_wall', line: '대영지의 보병 방진은 정면에서 무너지지 않습니다.' },
    { id: 'landed_ivan', name: '이반', tags: ['aggressive'], ability: 'frontal_push', line: '압도적인 기세로 전선을 한 번에 밀어냅시다!' },
    { id: 'landed_petr', name: '페트르', tags: ['cautious'], ability: 'orderly_retreat', line: '돌격은 적 방패벽이 빠진 뒤에 해도 늦지 않습니다.' },
  ],
  serat: [
    { id: 'serat_rafael', name: '라파엘', tags: ['perceptive'], ability: 'predict', line: '강을 따라온 소문대로 적 지휘관 버릇이 보입니다.' },
    { id: 'serat_lorenzo', name: '로렌초', tags: ['steadfast'], ability: 'shield_wall', line: '일곱 도시의 보병대가 단단히 버티고 있습니다.' },
    { id: 'serat_diego', name: '디에고', tags: ['aggressive'], ability: 'frontal_push', line: '기병 한 번이면 강변 전선이 단숨에 갈라집니다!' },
    { id: 'serat_sofia', name: '소피아', tags: ['cautious'], ability: 'orderly_retreat', line: '도시별 피해가 치우치지 않게 전선을 조절합시다.' },
  ],
  seven_houses: [
    { id: 'seven_fabio', name: '파비오', tags: ['perceptive'], ability: 'predict', line: '장사든 전쟁이든 수지와 빈틈을 먼저 읽어야지요.' },
    { id: 'seven_paolo', name: '파올로', tags: ['cautious', 'steadfast'], ability: 'shield_wall', line: '손해 보지 않는 견고한 방패벽부터 세웁시다.' },
    { id: 'seven_tomas', name: '토마스', tags: ['aggressive'], ability: 'frontal_push', line: '비싼 용병을 샀으면 화끈하게 써먹어야죠!' },
    { id: 'seven_elena', name: '엘레나', tags: ['perceptive'], ability: 'orderly_retreat', line: '적의 허장성세가 훤히 보입니다. 침착히 받으십시오.' },
  ],
  velasie: [
    { id: 'velasie_nadia', name: '나디아', tags: ['perceptive'], ability: 'predict', line: '바다 바람처럼 적의 움직임을 한발 먼저 읽겠습니다.' },
    { id: 'velasie_farid', name: '파리드', tags: ['steadfast'], ability: 'shield_wall', line: '항구의 방파제처럼 거센 돌격도 받아내겠습니다.' },
    { id: 'velasie_tarik', name: '타리크', tags: ['aggressive'], ability: 'frontal_push', line: '해양공화국답게 빠르고 거세게 치고 들어갑시다!' },
    { id: 'velasie_leila', name: '레일라', tags: ['cautious'], ability: 'orderly_retreat', line: '불리한 파도는 피하고 다음 바람을 타는 게 지혜입니다.' },
  ],
};

/** Fallback generator for any faction ID not in the handcrafted western table. */
const fallbackOfficers = (factionId: FactionId): Commander[] => {
  const pool: [string, string, Tag[], Commander['ability'], string][] = [
    ['scout', '참모관', ['perceptive'], 'predict', '적의 움직임을 살피겠습니다.'],
    ['warden', '수비관', ['steadfast'], 'shield_wall', '전선을 단단히 지키겠습니다.'],
    ['lancer', '돌격관', ['aggressive'], 'frontal_push', '지금이 몰아붙일 때입니다.'],
    ['quarter', '군수관', ['cautious'], 'orderly_retreat', '무리한 소모를 피하십시오.'],
  ];
  return pool.map(([suffix, name, tags, ability, line]) => ({
    id: `${factionId}_${suffix}`,
    name,
    tags,
    ability,
    line,
  }));
};

/** Returns the faction's unique officers/advisors (4 distinct characters per realm). */
export const factionOfficers = (factionId: FactionId): Commander[] => {
  const list = WESTERN_ROSTER[factionId];
  if (list) return list.map(o => ({ ...o, tags: [...o.tags] }));
  return fallbackOfficers(factionId);
};
