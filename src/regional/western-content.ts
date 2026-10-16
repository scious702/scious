import { WESTERN_SPACE } from './western-space.ts';

export interface WesternCommanderProfile {
  id: string;
  name: string;
  oneLine: string;
}

/** These runtime names and descriptions are editable prototypes, not setting canon. */
export const WESTERN_COMMANDER_IDENTITY_STATUS = '임시 시안 · 정본 미확정';
export const WESTERN_COMMANDER_IDENTITY_TAG = '인물 시안';

export const WESTERN_COMMANDER_PROFILES: Record<string, WesternCommanderProfile> = {
  cardora_vanguard_commander: {
    id: 'cardora_vanguard_commander', name: '헬가',
    oneLine: '광산조합의 말을 끝까지 듣고, 모두가 돌아갈 길을 남긴다.',
  },
  cardora_guard_commander: {
    id: 'cardora_guard_commander', name: '브리타',
    oneLine: '남의 말을 끊지 않지만 한번 한 약속은 끝까지 지키게 한다.',
  },
  varken_vanguard_commander: {
    id: 'varken_vanguard_commander', name: '에드릭',
    oneLine: '왕의 명령을 받들되 협곡의 바람까지 살핀 뒤 움직인다.',
  },
  varken_guard_commander: {
    id: 'varken_guard_commander', name: '마틸데',
    oneLine: '후퇴를 수치로 여기지 않고 병사를 집에 데려오는 일을 군율로 삼는다.',
  },
  erbaine_vanguard_commander: {
    id: 'erbaine_vanguard_commander', name: '발도',
    oneLine: '표결장의 침묵도 한 표로 읽고 다음 날의 지지를 헤아린다.',
  },
  erbaine_guard_commander: {
    id: 'erbaine_guard_commander', name: '엘로디',
    oneLine: '서로 다른 귀족 가문이 고개를 끄덕일 때까지 경계를 지킨다.',
  },
  kassel_vanguard_commander: {
    id: 'kassel_vanguard_commander', name: '루트비히',
    oneLine: '제후들의 이견을 지도 위에 펼쳐 함께 걸을 길을 찾는다.',
  },
  kassel_guard_commander: {
    id: 'kassel_guard_commander', name: '아델하이트',
    oneLine: '약속을 기록해 둔 뒤 가장 늦게 동의한 사람부터 설득한다.',
  },
  rovain_vanguard_commander: {
    id: 'rovain_vanguard_commander', name: '마티아스',
    oneLine: '누구나 지나가는 땅에서 먼저 길손의 사정을 묻는다.',
  },
  rovain_guard_commander: {
    id: 'rovain_guard_commander', name: '셀린',
    oneLine: '낯선 깃발을 경계하면서도 문을 먼저 닫지는 않는다.',
  },
  scholeria_vanguard_commander: {
    id: 'scholeria_vanguard_commander', name: '오스윈',
    oneLine: '정확한 보고를 기다리되 기다리는 이유도 장부에 남긴다.',
  },
  scholeria_guard_commander: {
    id: 'scholeria_guard_commander', name: '레오노라',
    oneLine: '맡긴 권한과 그에 따른 실수까지 빠짐없이 기록한다.',
  },
  harzen_vanguard_commander: {
    id: 'harzen_vanguard_commander', name: '가르트',
    oneLine: '오래된 가문들의 체면을 세워 주며 합의의 선을 지킨다.',
  },
  harzen_guard_commander: {
    id: 'harzen_guard_commander', name: '이졸데',
    oneLine: '가문 문장과 오래된 맹세를 잘 기억해 회의에 늦은 집안도 불러 세운다.',
  },
  rosen_dual_crown_vanguard_commander: {
    id: 'rosen_dual_crown_vanguard_commander', name: '리오넬',
    oneLine: '두 법전의 차이를 외우지만 어느 한쪽에만 기대지 않는다.',
  },
  rosen_dual_crown_guard_commander: {
    id: 'rosen_dual_crown_guard_commander', name: '마이라',
    oneLine: '한쪽 분지만 앞세우는 말이 나오면 두 법전을 다시 펼쳐 든다.',
  },
  westwind_march_vanguard_commander: {
    id: 'westwind_march_vanguard_commander', name: '타린',
    oneLine: '양쪽 귀족의 속내를 재빨리 알아채고 변경 사람들 앞에서는 숨기지 않는다.',
  },
  westwind_march_guard_commander: {
    id: 'westwind_march_guard_commander', name: '브리엘',
    oneLine: '어느 쪽 관습도 가볍게 여기지 않아 양편의 불평을 모두 듣는다.',
  },
  arkel_holy_city_vanguard_commander: {
    id: 'arkel_holy_city_vanguard_commander', name: '요한',
    oneLine: '먼지 묻은 족보와 오래된 문서도 사람 이름으로 읽는다.',
  },
  arkel_holy_city_guard_commander: {
    id: 'arkel_holy_city_guard_commander', name: '아그네스',
    oneLine: '기록을 내세우기 전 그 기록에서 빠진 사람이 없는지 살핀다.',
  },
  nerva_vanguard_commander: {
    id: 'nerva_vanguard_commander', name: '도미닉',
    oneLine: '창고 수치보다 그 곡식이 누구에게 갈지 먼저 묻는다.',
  },
  nerva_guard_commander: {
    id: 'nerva_guard_commander', name: '그레타',
    oneLine: '비축을 지키면서도 시장의 소란을 외면하지 않는다.',
  },
  landed_principality_vanguard_commander: {
    id: 'landed_principality_vanguard_commander', name: '베른하르트',
    oneLine: '넓은 토지를 지키는 일이 사람들의 삶도 지키는지 되묻는다.',
  },
  landed_principality_guard_commander: {
    id: 'landed_principality_guard_commander', name: '오데트',
    oneLine: '새 시장의 목소리를 오래된 귀족 회의장까지 들고 간다.',
  },
  serat_vanguard_commander: {
    id: 'serat_vanguard_commander', name: '니콜라',
    oneLine: '일곱 도시가 같은 말을 할 때까지 결론을 서두르지 않는다.',
  },
  serat_guard_commander: {
    id: 'serat_guard_commander', name: '피아',
    oneLine: '강을 따라온 소문을 도시마다 다른 말로 다시 듣는다.',
  },
  seven_houses_vanguard_commander: {
    id: 'seven_houses_vanguard_commander', name: '마르셀',
    oneLine: '가문의 경쟁을 한 도시가 지킬 약속으로 묶으려 한다.',
  },
  seven_houses_guard_commander: {
    id: 'seven_houses_guard_commander', name: '비올라',
    oneLine: '회의록의 주어를 고치며 어느 가문도 도시 전체를 독차지하지 못하게 한다.',
  },
  velasie_vanguard_commander: {
    id: 'velasie_vanguard_commander', name: '루카',
    oneLine: '항구에서 들은 이야기를 먼 내륙의 약속과 맞춰 본다.',
  },
  velasie_guard_commander: {
    id: 'velasie_guard_commander', name: '에스텔',
    oneLine: '장부의 숫자와 선원들의 얼굴을 함께 기억한다.',
  },
};

const factionNames: Record<string, string> = Object.fromEntries(WESTERN_SPACE.countries.map(country => [country.id, country.name]));
const forceNames: Record<string, string> = {};
const commanderNames: Record<string, string> = {};
for (const country of WESTERN_SPACE.countries) {
  for (const role of ['vanguard', 'guard'] as const) {
    forceNames[`${country.id}_${role}`] = `${country.name} ${role === 'vanguard' ? '선봉군' : '수비군'}`;
    const id = `${country.id}_${role}_commander`;
    commanderNames[id] = WESTERN_COMMANDER_PROFILES[id]?.name ?? `${country.name} ${role === 'vanguard' ? '선봉장' : '수비장'}`;
  }
}

export const westernFactionName = (id: string): string => factionNames[id] ?? id;
export const westernForceName = (id: string): string => forceNames[id] ?? id;
export const westernCommanderProfile = (id: string): WesternCommanderProfile | undefined => WESTERN_COMMANDER_PROFILES[id];
export const westernCommanderName = (id: string): string => commanderNames[id] ?? id;
