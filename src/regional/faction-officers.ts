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
  valen: [
    { id: 'valen_alric', name: '알릭', tags: ['perceptive'], ability: 'predict', line: '깃발이 흔들리는 방향을 먼저 보십시오.' },
    { id: 'valen_bram', name: '브람', tags: ['steadfast'], ability: 'shield_wall', line: '왕국군 전열은 쉽게 무너지지 않습니다.' },
    { id: 'valen_corin', name: '코린', tags: ['aggressive'], ability: 'frontal_push', line: '기세를 잡았을 때 밀어붙여야 합니다.' },
    { id: 'valen_mira', name: '미라', tags: ['cautious'], ability: 'orderly_retreat', line: '무리한 추격은 화를 부릅니다.' },
  ],
  garena: [
    { id: 'garena_darian', name: '다리안', tags: ['perceptive'], ability: 'predict', line: '적의 빈틈은 늘 측면에서 열립니다.' },
    { id: 'garena_helga', name: '헬가', tags: ['steadfast'], ability: 'shield_wall', line: '공국의 방패는 물러서지 않는다.' },
    { id: 'garena_viktor', name: '빅토르', tags: ['aggressive'], ability: 'frontal_push', line: '정면에서 꺾어야 다음이 편합니다.' },
    { id: 'garena_clara', name: '클라라', tags: ['cautious'], ability: 'orderly_retreat', line: '보급선부터 지키며 싸웁시다.' },
  ],
  mesa: [
    { id: 'mesa_fabio', name: '파비오', tags: ['perceptive'], ability: 'predict', line: '장사든 전쟁이든 수지를 먼저 따져야지요.' },
    { id: 'mesa_lorenzo', name: '로렌초', tags: ['cautious', 'steadfast'], ability: 'shield_wall', line: '손해 보지 않는 전선부터 세웁시다.' },
    { id: 'mesa_tomas', name: '토마스', tags: ['aggressive'], ability: 'frontal_push', line: '비싼 용병을 샀으면 써먹어야죠!' },
    { id: 'mesa_elena', name: '엘레나', tags: ['perceptive'], ability: 'orderly_retreat', line: '적의 허장성세가 보입니다.' },
  ],
  ortan: [
    { id: 'ortan_kael', name: '카엘', tags: ['aggressive'], ability: 'frontal_push', line: '제국의 기병 앞에 버틸 적은 없습니다.' },
    { id: 'ortan_magnus', name: '마그누스', tags: ['steadfast'], ability: 'shield_wall', line: '규율대로 움직이면 승리는 따라옵니다.' },
    { id: 'ortan_seraph', name: '세라프', tags: ['perceptive'], ability: 'predict', line: '적 지휘관의 버릇이 읽힙니다.' },
    { id: 'ortan_otto', name: '오토', tags: ['cautious'], ability: 'orderly_retreat', line: '제국군이라도 무모한 돌격은 금물입니다.' },
  ],
  selma: [
    { id: 'selma_nadia', name: '나디아', tags: ['perceptive'], ability: 'predict', line: '바다 바람처럼 적의 움직임을 읽겠습니다.' },
    { id: 'selma_tarik', name: '타리크', tags: ['aggressive'], ability: 'frontal_push', line: '먼저 치고 빠지는 게 상책입니다.' },
    { id: 'selma_farid', name: '파리드', tags: ['steadfast'], ability: 'shield_wall', line: '항구의 성벽처럼 단단히 버팁시다.' },
    { id: 'selma_leila', name: '레일라', tags: ['cautious'], ability: 'orderly_retreat', line: '불리한 싸움은 피하는 것이 지혜입니다.' },
  ],
  doran: [
    { id: 'doran_garrick', name: '개릭', tags: ['steadfast'], ability: 'shield_wall', line: '산악의 바위처럼 자리를 지키겠습니다.' },
    { id: 'doran_torin', name: '토린', tags: ['aggressive'], ability: 'frontal_push', line: '고지에서 내리꽂으면 끝납니다!' },
    { id: 'doran_bren', name: '브렌', tags: ['perceptive'], ability: 'predict', line: '협곡 지형에선 적의 수가 뻔합니다.' },
    { id: 'doran_fiona', name: '피오나', tags: ['cautious'], ability: 'orderly_retreat', line: '병력 한 명이 아쉽습니다. 아껴 쓰십시오.' },
  ],
  kalis: [
    { id: 'kalis_julian', name: '줄리안', tags: ['perceptive'], ability: 'predict', line: '기록과 정찰은 거짓말을 하지 않습니다.' },
    { id: 'kalis_cedric', name: '세드릭', tags: ['steadfast'], ability: 'shield_wall', line: '성도의 방패는 흔들리지 않습니다.' },
    { id: 'kalis_gideon', name: '기드온', tags: ['aggressive'], ability: 'frontal_push', line: '주저하면 기회만 넘겨줄 뿐입니다.' },
    { id: 'kalis_agnes', name: '아그네스', tags: ['cautious'], ability: 'orderly_retreat', line: '피해를 줄이는 편이 길게 갑니다.' },
  ],
  brenda: [
    { id: 'brenda_rowan', name: '로완', tags: ['perceptive'], ability: 'predict', line: '적의 보급과 발걸음이 무겁습니다.' },
    { id: 'brenda_garth', name: '가스', tags: ['steadfast'], ability: 'shield_wall', line: '전선만 안 뚫리면 우리가 이깁니다.' },
    { id: 'brenda_olaf', name: '올라프', tags: ['aggressive'], ability: 'frontal_push', line: '방패벽이고 뭐고 깨부수고 갑시다!' },
    { id: 'brenda_sylvia', name: '실비아', tags: ['cautious'], ability: 'orderly_retreat', line: '적의 반격을 먼저 염두에 두십시오.' },
  ],
  loren: [
    { id: 'loren_henrik', name: '헨릭', tags: ['perceptive'], ability: 'predict', line: '강줄기 너머 적 진형이 보입니다.' },
    { id: 'loren_artur', name: '아르투르', tags: ['steadfast'], ability: 'shield_wall', line: '흔들림 없이 버티면 적은 지칩니다.' },
    { id: 'loren_dante', name: '단테', tags: ['aggressive'], ability: 'frontal_push', line: '선수를 쳐야 주도권을 잡습니다.' },
    { id: 'loren_iris', name: '이리스', tags: ['cautious'], ability: 'orderly_retreat', line: '지금은 방비를 굳힐 때입니다.' },
  ],
  verna: [
    { id: 'verna_marcus', name: '마르쿠스', tags: ['perceptive'], ability: 'predict', line: '평야전에선 기동 타이밍이 전부입니다.' },
    { id: 'verna_lucas', name: '루카스', tags: ['steadfast'], ability: 'shield_wall', line: '보병들이 중심을 잡아주겠습니다.' },
    { id: 'verna_felix', name: '펠릭스', tags: ['aggressive'], ability: 'frontal_push', line: '빈틈이 보이면 바로 찌르십시오!' },
    { id: 'verna_nora', name: '노라', tags: ['cautious'], ability: 'orderly_retreat', line: '서두르다 역습당하면 큰일입니다.' },
  ],
  talia: [
    { id: 'talia_emil', name: '에밀', tags: ['perceptive'], ability: 'predict', line: '숲 너머 활시위 소리가 들립니다.' },
    { id: 'talia_hugo', name: '휴고', tags: ['steadfast'], ability: 'shield_wall', line: '진형만 유지하면 밀리지 않습니다.' },
    { id: 'talia_leo', name: '레오', tags: ['aggressive'], ability: 'frontal_push', line: '적의 숨통을 단번에 끊읍시다.' },
    { id: 'talia_vera', name: '베라', tags: ['cautious'], ability: 'orderly_retreat', line: '안전하게 우세를 굳히는 게 낫습니다.' },
  ],
  soren: [
    { id: 'soren_erik', name: '에릭', tags: ['aggressive'], ability: 'frontal_push', line: '겨울 바람처럼 몰아치겠습니다!' },
    { id: 'soren_sven', name: '스벤', tags: ['steadfast'], ability: 'shield_wall', line: '북부의 방패는 쉽게 깨지지 않지.' },
    { id: 'soren_astrid', name: '아스트리드', tags: ['perceptive'], ability: 'predict', line: '적의 노림수가 훤히 보입니다.' },
    { id: 'soren_jonas', name: '요나스', tags: ['cautious'], ability: 'orderly_retreat', line: '무리하지 말고 때를 기다립시다.' },
  ],
  mira: [
    { id: 'mira_rafael', name: '라파엘', tags: ['perceptive'], ability: 'predict', line: '적의 호흡이 흐트러진 순간을 노립시다.' },
    { id: 'mira_mateo', name: '마테오', tags: ['steadfast'], ability: 'shield_wall', line: '단단히 버티고 반격을 노립니다.' },
    { id: 'mira_diego', name: '디에고', tags: ['aggressive'], ability: 'frontal_push', line: '기병 한 번이면 전선이 갈라집니다!' },
    { id: 'mira_sofia', name: '소피아', tags: ['cautious'], ability: 'orderly_retreat', line: '우선 아군 피해를 줄여야 합니다.' },
  ],
  kors: [
    { id: 'kors_boris', name: '보리스', tags: ['steadfast'], ability: 'shield_wall', line: '철벽처럼 막아내겠습니다.' },
    { id: 'kors_ivan', name: '이반', tags: ['aggressive'], ability: 'frontal_push', line: '주저할 틈이 없습니다. 돌격!' },
    { id: 'kors_anya', name: '아냐', tags: ['perceptive'], ability: 'predict', line: '적 후방 움직임이 심상치 않습니다.' },
    { id: 'kors_petr', name: '페트르', tags: ['cautious'], ability: 'orderly_retreat', line: '돌격은 방패가 뚫린 뒤에 해도 늦지 않습니다.' },
  ],
  alden: [
    { id: 'alden_oskar', name: '오스카', tags: ['perceptive'], ability: 'predict', line: '전장의 흐름이 우리 쪽으로 기웁니다.' },
    { id: 'alden_walter', name: '발터', tags: ['steadfast'], ability: 'shield_wall', line: '한 걸음도 내주지 않겠습니다.' },
    { id: 'alden_karl', name: '카를', tags: ['aggressive'], ability: 'frontal_push', line: '지금 몰아붙여 끝장을 냅시다!' },
    { id: 'alden_greta', name: '그레타', tags: ['cautious'], ability: 'orderly_retreat', line: '적의 반격에 대비해 예비대를 아낍시다.' },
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
