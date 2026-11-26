// Story & Character Cast for all 15 Western Campaign Realms (30 named commanders).
// Gives every vanguard/guard duo distinct epithets, chemistry, opening prologues,
// personal cut-in shouts, and pre-battle rival banter — 100% deterministic & zero deps.
import type { DeployCardId } from '../arena/grand-battle.ts';
import type { FactionId } from './types.ts';

export interface CommanderStoryProfile {
  id: string;
  name: string;
  epithet: string;
  /** Vivid, characterful 1-line bio shown on officer cards & setup screen. */
  oneLine: string;
  /** Personal cut-in battle cries for Infantry / Archer / Cavalry deployments. */
  cutins: Record<DeployCardId, string>;
  /** Personal campaign reaction lines. */
  breakthroughLine: string;
  captureLine: string;
  routedLine: string;
}

export interface PrologueBeat {
  speaker: 'vanguard' | 'guard';
  line: string;
}

export interface FactionPrologue {
  chapterTitle: string;
  /** 2-sentence atmospheric world & realm setup. */
  narration: string;
  /** Short chemistry tag for the nation's vanguard+guard duo. */
  duoTag: string;
  /** 3-beat lively banter between vanguard and guard at campaign start. */
  beats: [PrologueBeat, PrologueBeat, PrologueBeat];
}

export interface BattleBanter {
  allySpeaker: string;
  allyLine: string;
  enemySpeaker: string;
  enemyLine: string;
  /** Optional rivalry badge (e.g. "북서 숙적"). */
  tag?: string;
}

export const STORY_COMMANDERS: Record<string, CommanderStoryProfile> = {
  // 1. 카르도라 광산연방
  cardora_vanguard_commander: {
    id: 'cardora_vanguard_commander',
    name: '헬가',
    epithet: '불굴의 갱도망치',
    oneLine: '호탕하게 웃으며 선두에 서지만, 부하 한 명도 갱도 밖에 버려두지 않는 연방의 큰언니.',
    cutins: {
      infantry: '광부 방패벽을 세워라! 바위처럼 버티면 적은 제풀에 꺾인다!',
      archer: '고지에서 쏟아부어라! 화살 떨어지면 미련 없이 빠지는 거다!',
      cavalry: '길 비켜라! 카르도라의 망치가 정면으로 뚫고 지나간다!',
    },
    breakthroughLine: '하하! 첫 관문은 뚫었다. 뒤쪽 방어선도 이 기세로 깨부수지!',
    captureLine: '이 땅의 깃발은 이제 연방 것이다. 광맥이든 보급로든 튼튼히 묶어 두자고.',
    routedLine: '젠장, 너무 깊게 들어갔나… 전원 퇴로 열어! 한 놈도 놓고 가지 마!',
  },
  cardora_guard_commander: {
    id: 'cardora_guard_commander',
    name: '브리타',
    epithet: '황금 장부의 철벽',
    oneLine: '말수는 적고 표정은 차갑지만, 한 번 맺은 계약과 아군의 등 뒤는 목숨 걸고 지킨다.',
    cutins: {
      infantry: '전열 고정. 계약된 방어선에서 단 한 치도 물러서지 않는다.',
      archer: '사격 개시. 화살 한 발도 낭비 없이 적 지휘부를 노려라.',
      cavalry: '틈이 열렸다. 기병대, 계산된 각도로 적진을 절단하라.',
    },
    breakthroughLine: '방어선 일부가 열렸습니다. 무리한 추격보다 다음 거점 확보가 우선입니다.',
    captureLine: '접수 완료. 조합 회계에 새 영지를 올리고 즉시 치안을 잡겠습니다.',
    routedLine: '손실이 임계치를 넘었습니다. 질서 있게 후퇴해 병력을 보전합니다.',
  },

  // 2. 바르켄 왕국
  varken_vanguard_commander: {
    id: 'varken_vanguard_commander',
    name: '에드릭',
    epithet: '설풍의 검은 창',
    oneLine: '왕의 칙령엔 군말 없이 검을 뽑되, 협곡의 바람 냄새로 매복을 먼저 읽는 백전노장.',
    cutins: {
      infantry: '왕국군, 방패를 맞대라! 북방의 강철이 무엇인지 보여줘라!',
      archer: '활시위를 당겨라! 눈보라처럼 적의 머리 위로 쏟아부어라!',
      cavalry: '창끝을 낮춰라! 바르켄의 돌격 앞에 설 자는 없다!',
    },
    breakthroughLine: '적 전열에 균열이 갔다. 숨 돌릴 틈 주지 말고 밀어붙여라.',
    captureLine: '왕의 깃발이 꽂혔다. 협곡의 요충지는 이제 우리 손안에 있다.',
    routedLine: '크윽… 전열이 흩어졌다! 마틸데에게 부끄럽지 않게 살아서 빠져나간다!',
  },
  varken_guard_commander: {
    id: 'varken_guard_commander',
    name: '마틸데',
    epithet: '귀환을 맹세하는 방패',
    oneLine: '명예보다 병사의 생환을 군율로 삼는 북방의 수호자. 후퇴마저 완벽한 진형으로 지휘한다.',
    cutins: {
      infantry: '모두 내 뒤로! 방패를 올려 아군이 숨 쉴 자리를 지켜낸다!',
      archer: '엄호 사격! 적의 발을 묶고 전열을 지켜라!',
      cavalry: '지금이다! 적의 측면을 끊어 아군 피해를 줄여라!',
    },
    breakthroughLine: '예상보다 적은 피해로 돌파했습니다. 부상병부터 챙기고 전진합시다.',
    captureLine: '성문이 열렸습니다. 병사들이 오늘 밤엔 따뜻한 국을 먹을 수 있겠군요.',
    routedLine: '후퇴 명령! 살아남아야 다음 싸움이 있습니다. 대열을 유지하세요!',
  },

  // 3. 에르바인 선기왕국
  erbaine_vanguard_commander: {
    id: 'erbaine_vanguard_commander',
    name: '발도',
    epithet: '침묵을 읽는 책사',
    oneLine: '표결장의 작은 한숨까지 계산에 넣는 선거왕국의 야심가. 승리만이 다음 왕관을 보장한다.',
    cutins: {
      infantry: '전선을 굳혀라. 귀족들이 지켜보고 있다, 흔들림은 곧 실각이다!',
      archer: '화살을 날려라! 적의 사기를 꺾어 표결의 명분을 만들겠다!',
      cavalry: '승부수다! 기병대 돌격, 단숨에 판을 뒤집어라!',
    },
    breakthroughLine: '훌륭하군. 이 승전보라면 의회의 반대파도 입을 다물겠지.',
    captureLine: '새 영지가 왕좌의 발판이 되었다. 다음 수를 준비하지.',
    routedLine: '이런… 여기서 밀리면 의회가 들끓겠군. 일단 병력부터 수습한다!',
  },
  erbaine_guard_commander: {
    id: 'erbaine_guard_commander',
    name: '엘로디',
    epithet: '백장미의 수호기사',
    oneLine: '파벌 싸움에 지친 대귀족들도 그녀의 검 앞에서는 고개를 끄덕이는 에르바인의 양심.',
    cutins: {
      infantry: '백장미의 이름으로! 방패를 세워 왕국의 경계를 수호하라!',
      archer: '일제 사격! 침략자들에게 한 발짝도 허락하지 마라!',
      cavalry: '기사단, 나를 따르라! 적의 예봉을 정면으로 꺾는다!',
    },
    breakthroughLine: '선봉이 길을 열었습니다. 백성들에게 피해가 가지 않도록 질서를 지키세요.',
    captureLine: '깃발을 세웠습니다. 모든 가문이 납득할 공정한 통치를 시작합시다.',
    routedLine: '제가 후미를 막겠습니다. 본대는 즉시 안전한 곳으로 물러나세요!',
  },

  // 4. 카셀 자유제후연맹
  kassel_vanguard_commander: {
    id: 'kassel_vanguard_commander',
    name: '루트비히',
    epithet: '자유제후의 기수',
    oneLine: '제멋대로인 제후들을 호탕한 카리스마로 한 깃발 아래 묶어 세우는 타고난 야전 지휘관.',
    cutins: {
      infantry: '제후 연합, 방패를 맞물려라! 우리가 뭉치면 그 누구도 못 뚫는다!',
      archer: '궁수대 앞으로! 각 영지의 명사수들, 실력을 보여줄 시간이다!',
      cavalry: '자유를 위해 돌격하라! 적의 진형을 산산조각 내주자!',
    },
    breakthroughLine: '보았나! 제후들이 한마음으로 움직이면 이렇게 강하다!',
    captureLine: '승리다! 공을 세운 제후들에게 약속한 보상을 잊지 말아야지.',
    routedLine: '어이, 각자 흩어지면 안 돼! 일단 집결지로 모여, 다시 판을 짜자!',
  },
  kassel_guard_commander: {
    id: 'kassel_guard_commander',
    name: '아델하이트',
    epithet: '서약의 철필',
    oneLine: '루트비히가 벌여 놓은 약속을 꼼꼼히 문서로 묶어 연맹이 깨지지 않게 붙드는 실무의 여왕.',
    cutins: {
      infantry: '전열 유지. 서약서에 적힌 대로 각자의 자리를 지켜 주십시오.',
      archer: '화살 지원 개시! 적의 기세를 꺾어 전선을 안정시키겠습니다.',
      cavalry: '적 방패가 비었습니다. 기병대, 지금 돌파하십시오!',
    },
    breakthroughLine: '계획표대로 첫 거점을 확보했습니다. 다음 단계로 이행합니다.',
    captureLine: '영지 편입을 기록했습니다. 제후 회의에 즉시 회람을 돌리겠습니다.',
    routedLine: '전선이 불리합니다. 무모한 희생을 멈추고 즉시 재정비합니다.',
  },

  // 5. 로바인 공국
  rovain_vanguard_commander: {
    id: 'rovain_vanguard_commander',
    name: '마티아스',
    epithet: '십자로의 방랑기사',
    oneLine: '망명객과 상인이 오가는 길목에서 산전수전을 다 겪은 유쾌한 현실주의자.',
    cutins: {
      infantry: '길목을 막아라! 통행료도 안 낸 손님은 못 지나간다!',
      archer: '화살 맛 좀 봐라! 로바인 길목이 만만한 줄 알았나!',
      cavalry: '기회는 딱 한 번! 기병대, 바람처럼 치고 빠져라!',
    },
    breakthroughLine: '이야, 제대로 먹혔는데? 작은 나라라고 얕본 대가다!',
    captureLine: '새로운 길목까지 우리 손에 들어왔어. 이제 숨통이 좀 트이겠군.',
    routedLine: '으악, 이쪽은 숫자가 너무 많잖아! 살아서 다음 판 노리자고!',
  },
  rovain_guard_commander: {
    id: 'rovain_guard_commander',
    name: '셀린',
    epithet: '성문의 은빛 열쇠',
    oneLine: '부드러운 미소로 사절을 맞지만, 칼을 품은 손님은 문턱에서 단번에 꿰뚫어 본다.',
    cutins: {
      infantry: '성문을 닫아라. 허락 없는 군대는 한 걸음도 들일 수 없습니다.',
      archer: '성벽 위의 활을 들어라! 적의 발걸음을 묶어 두세요!',
      cavalry: '기습 돌격! 적의 방심을 찔러 주도권을 빼앗습니다!',
    },
    breakthroughLine: '틈을 잘 찔렀습니다. 이웃 대국들이 눈치채기 전에 굳혀야 해요.',
    captureLine: '완충지대가 넓어졌습니다. 이제 조금은 협상 테이블에서 목소리를 낼 수 있겠네요.',
    routedLine: '무리할 필요 없어요. 길목만 지키면 기회는 다시 옵니다.',
  },

  // 6. 숄레리아 왕국
  scholeria_vanguard_commander: {
    id: 'scholeria_vanguard_commander',
    name: '오스윈',
    epithet: '왕실 장부의 전략가',
    oneLine: '전투조차 보고서와 통계로 풀어내는 완벽주의 수석관. 예상 밖 변수엔 살짝 당황한다.',
    cutins: {
      infantry: '표준 방어 교범 제3항 전개! 방패벽으로 적 기병을 봉쇄하라!',
      archer: '계산된 사거리 진입. 궁병대, 일제 사격으로 소모를 강요하라!',
      cavalry: '승률 84% 확인! 기병대, 적 중앙을 관통하라!',
    },
    breakthroughLine: '예측 범위 내의 돌파입니다. 보고서에 기록하고 다음 거점으로 이동하죠.',
    captureLine: '행정 편입 절차에 들어갑니다. 왕실 관료들을 호출해 두겠습니다.',
    routedLine: '이럴 수가… 보고서의 추정치와 다르잖아! 즉시 재계산하며 후퇴한다!',
  },
  scholeria_guard_commander: {
    id: 'scholeria_guard_commander',
    name: '레오노라',
    epithet: '감찰국의 냉검',
    oneLine: '누구의 실수도 눈감아 주지 않는 깐깐한 감찰관. 하지만 자기 부하의 공적만큼은 끝까지 챙긴다.',
    cutins: {
      infantry: '전열이 흐트러진 자는 감봉이다! 방패를 똑바로 세워라!',
      archer: '조준 철저! 적 지휘부의 허점을 정확히 꿰뚫어라!',
      cavalry: '기병대 출격! 규율 없는 오합지졸을 단숨에 정리하라!',
    },
    breakthroughLine: '만족스러운 결과군요. 공을 세운 병사들의 이름을 빠짐없이 적겠습니다.',
    captureLine: '점령 완료. 구 행정 문서를 압수하고 즉시 왕국 법령을 반포합니다.',
    routedLine: '이 패배의 원인은 철저히 감사하겠습니다. 우선 전군 철수!',
  },

  // 7. 하르젠 백작연맹
  harzen_vanguard_commander: {
    id: 'harzen_vanguard_commander',
    name: '가르트',
    epithet: '고귀족의 철퇴',
    oneLine: '유서 깊은 가문의 자존심을 어깨에 짊어진 호걸. 겉으론 거칠어도 예법 하나는 칼같이 지킨다.',
    cutins: {
      infantry: '천 년 가문의 방패다! 감히 누가 이 전열을 넘보느냐!',
      archer: '사냥 시간이다! 궁병대, 적진에 화살 비를 내려라!',
      cavalry: '가문의 명예를 걸고 돌격한다! 모두 내 뒤를 따르라!',
    },
    breakthroughLine: '흐음, 꽤 단단한 방어선이군. 그래야 부수는 맛이 있지!',
    captureLine: '연맹의 위엄을 세웠다. 오래된 가문들도 오늘만큼은 박수를 칠 거다.',
    routedLine: '체면이 말이 아니군… 하지만 병력을 다 잃으면 가문도 없다. 물러난다!',
  },
  harzen_guard_commander: {
    id: 'harzen_guard_commander',
    name: '이졸데',
    epithet: '문장의 수호자',
    oneLine: '서부 모든 귀족 가문의 족보와 약점을 꿰고 있는 우아한 여백작. 미소 뒤에 서늘한 결단을 품는다.',
    cutins: {
      infantry: '품위를 잃지 마세요. 단단한 방패벽으로 무례한 자들을 막아냅시다.',
      archer: '우아하게, 하지만 치명적으로. 궁병대, 사격하세요.',
      cavalry: '지금이 결정타입니다. 기병대, 적의 대열을 흐트러뜨리세요!',
    },
    breakthroughLine: '예상대로군요. 오래된 맹세의 힘은 쉽게 꺾이지 않습니다.',
    captureLine: '이 땅도 연맹의 보호 아래 들었군요. 가문 회의에 기쁜 소식을 전합시다.',
    routedLine: '오늘은 여기까지가 좋겠군요. 품위 있게 물러나 다음을 기약합시다.',
  },

  // 8. 로젠 쌍왕국
  rosen_dual_crown_vanguard_commander: {
    id: 'rosen_dual_crown_vanguard_commander',
    name: '리오넬',
    epithet: '쌍관의 조율사',
    oneLine: '두 나라의 법과 기사를 한 손에 쥔 젊은 영웅. 양쪽 눈치를 보느라 늘 피곤하지만 실력은 진짜다.',
    cutins: {
      infantry: '두 왕관의 이름으로! 보병대, 하나의 방패처럼 뭉쳐라!',
      archer: '양 분지의 궁수들이여, 호흡을 맞춰 화살을 쏟아라!',
      cavalry: '쌍왕국의 기세를 보여줄 때다! 전군 돌격!',
    },
    breakthroughLine: '양쪽 기사단이 호흡을 맞추니 못 뚫을 벽이 없군!',
    captureLine: '승리다. 어느 한쪽 공으로 치우치지 않게 공정하게 포상해야겠어.',
    routedLine: '여기서 무너지면 두 왕관이 갈라진다… 버텨, 질서 있게 물러나라!',
  },
  rosen_dual_crown_guard_commander: {
    id: 'rosen_dual_crown_guard_commander',
    name: '마이라',
    epithet: '쌍법전의 여장군',
    oneLine: '두 왕국의 법전을 통째로 외우고 다니는 강직한 원칙주의자. 리오넬의 가장 든든한 브레이크.',
    cutins: {
      infantry: '좌우 균형 유지! 방패를 들어 쌍왕국의 경계를 지켜라!',
      archer: '궁병대, 지정 구역에 일제 사격! 흔들리지 마라!',
      cavalry: '적의 균형이 무너졌다! 기병대, 지금 파고들어라!',
    },
    breakthroughLine: '전과가 확실합니다. 리오넬 경, 과욕은 금물입니다.',
    captureLine: '새 영지에 두 법전의 조화를 적용하겠습니다. 안정이 우선입니다.',
    routedLine: '전열 재편성! 패배보다 분열이 더 위험합니다, 대오를 유지하세요!',
  },

  // 9. 서풍 변경공국
  westwind_march_vanguard_commander: {
    id: 'westwind_march_vanguard_commander',
    name: '타린',
    epithet: '서풍의 척후대장',
    oneLine: '거짓말을 못 참는 직설가. 대국 귀족들의 속내를 꿰뚫고 변경민의 자유를 위해 칼을 든다.',
    cutins: {
      infantry: '서풍의 전사들, 방패 올려! 대국 놈들에게 변경의 매운맛을 보여주자!',
      archer: '바람을 읽어라! 화살에 서풍을 태워 적진에 꽂아 넣어!',
      cavalry: '바람보다 빠르게! 기병대, 적의 숨통을 단숨에 끊어라!',
    },
    breakthroughLine: '봤냐! 변경 촌놈들이라고 우습게 보더니 꼴 좋구나!',
    captureLine: '이 땅도 이제 우리 바람이 분다. 주민들부터 안심시키자고.',
    routedLine: '칫, 힘에서 좀 밀렸군! 숲으로 빠져서 다음 기회를 노린다!',
  },
  westwind_march_guard_commander: {
    id: 'westwind_march_guard_commander',
    name: '브리엘',
    epithet: '두 문화의 다리',
    oneLine: '양쪽 나라의 말과 관습을 모두 품는 따뜻한 중재자. 전장에서는 누구보다 끈질긴 수비 전문가.',
    cutins: {
      infantry: '서로 등을 맞대세요! 우리가 버티면 변경의 집들이 안전합니다!',
      archer: '지원 사격 부탁해요! 적의 발걸음을 여기서 멈춰 세웁시다!',
      cavalry: '지금이 반격할 틈이에요! 기병대, 앞으로!',
    },
    breakthroughLine: '다들 잘해 주셨어요. 타린, 너무 앞질러 가지 말고 호흡 맞춰요!',
    captureLine: '이곳 사람들도 양쪽 문화에 익숙할 거예요. 부드럽게 품어 줍시다.',
    routedLine: '괜찮아요, 사람은 살아있잖아요. 안전하게 물러나 다시 정비해요!',
  },

  // 10. 아르켈 성도
  arkel_holy_city_vanguard_commander: {
    id: 'arkel_holy_city_vanguard_commander',
    name: '요한',
    epithet: '성도의 고서지기',
    oneLine: '먼지 쌓인 고문서 속에서 전술을 꺼내 쓰는 학자 기사. 온화한 말투지만 싸울 땐 매섭다.',
    cutins: {
      infantry: '옛 성벽의 가르침대로! 방패를 들어 성도의 역사를 지켜라!',
      archer: '기록된 약점을 겨눠라! 궁병대, 일제 사격!',
      cavalry: '정의의 이름으로 돌격하라! 거짓된 패권을 깨뜨린다!',
    },
    breakthroughLine: '고서에 적힌 지형과 똑같군. 역사는 늘 준비된 자의 편이야.',
    captureLine: '이곳의 문서고부터 보호하라. 모든 기록은 백성의 기억이다.',
    routedLine: '불리한 전황이군… 기록을 남기기 위해서라도 살아남아야 해. 후퇴!',
  },
  arkel_holy_city_guard_commander: {
    id: 'arkel_holy_city_guard_commander',
    name: '아그네스',
    epithet: '잊힌 이름의 수녀기사',
    oneLine: '기록에 남지 않는 이름 없는 병사들을 위해 기도하고, 그들을 지키기 위해 가장 무거운 방패를 든다.',
    cutins: {
      infantry: '두려워하지 마세요! 제가 가장 앞에서 방패를 들겠습니다!',
      archer: '하늘의 비처럼 화살을 내려 아군을 지켜 주세요!',
      cavalry: '빛을 향해 돌격하세요! 이 싸움을 빨리 끝내야 희생이 줄어듭니다!',
    },
    breakthroughLine: '감사합니다… 부디 다친 이가 적기를.',
    captureLine: '싸움이 끝났습니다. 적군 부상병이라도 함부로 대하지 마세요.',
    routedLine: '제가 뒤를 지키겠습니다. 모두 성도로 무사히 돌아가세요!',
  },

  // 11. 네르바 곡창공국
  nerva_vanguard_commander: {
    id: 'nerva_vanguard_commander',
    name: '도미닉',
    epithet: '황금 이삭의 기사',
    oneLine: '배부른 군대가 최강이라 믿는 낙천적인 대식가 기사. 전투 전엔 꼭 병사들에게 따뜻한 빵을 돌린다.',
    cutins: {
      infantry: '든든하게 먹었지?! 방패 딱 붙이고 밀리지 마라!',
      archer: '들판의 메뚜기 떼처럼 화살을 퍼부어 줘라!',
      cavalry: '추수하듯 쓸어버린다! 네르바 기병대, 돌격!',
    },
    breakthroughLine: '역시 밥심이 최고지! 이 기세로 저녁 전에 끝내자고!',
    captureLine: '기름진 땅이 하나 더 늘었네! 올가을 수확이 기대되는걸?',
    routedLine: '으아, 배가 고파서 힘이 빠졌나… 일단 물러나서 밥부터 먹고 다시 붙자!',
  },
  nerva_guard_commander: {
    id: 'nerva_guard_commander',
    name: '그레타',
    epithet: '곡창의 철여걸',
    oneLine: '공국의 곡물 창고를 털려는 약탈자들에겐 공포 그 자체. 도미닉의 과소비를 매번 혼내는 실세.',
    cutins: {
      infantry: '우리 곡창에 손대려는 놈들은 한 놈도 살려 보내지 마라! 방패벽!',
      archer: '화살 아끼지 말고 쏴라! 밭을 짓밟는 놈들을 쫓아내!',
      cavalry: '약탈자 놈들, 말발굽 맛 좀 봐라! 기병 돌격!',
    },
    breakthroughLine: '흥, 보급이 탄탄하니 싸움이 쉽군. 창고 관리부터 점검해라!',
    captureLine: '점령 끝. 식량 창고 열쇠부터 나한테 가져와!',
    routedLine: '억울하지만 보급선이 먼저다. 창고 지키러 후퇴한다!',
  },

  // 12. 남부 토지귀족 공국
  landed_principality_vanguard_commander: {
    id: 'landed_principality_vanguard_commander',
    name: '베른하르트',
    epithet: '대지의 중장기사',
    oneLine: '선조가 물려준 넓은 영지와 농민들을 지키는 데 자부심을 느끼는 고지식하지만 따뜻한 영주.',
    cutins: {
      infantry: '대지에 뿌리내린 것처럼! 보병대, 단단히 버텨라!',
      archer: '궁병대 사격! 영지의 평화를 깨뜨리는 자들을 막아라!',
      cavalry: '중기병 돌격! 대지의 무게로 적진을 짓눌러라!',
    },
    breakthroughLine: '묵직하게 밀어붙이니 결국 열렸군. 선조들께 부끄럽지 않은 싸움이다.',
    captureLine: '새 영지의 경계를 확정했다. 농번기에 방해되지 않게 질서를 잡아라.',
    routedLine: '무리한 싸움이었다… 영지민들의 아들을 더 잃을 순 없다. 후퇴!',
  },
  landed_principality_guard_commander: {
    id: 'landed_principality_guard_commander',
    name: '오데트',
    epithet: '새 시장의 개혁가',
    oneLine: '구시대 귀족 회의장에 상인과 시민의 목소리를 당당히 들이미는 영민하고 당찬 여장부.',
    cutins: {
      infantry: '옛 방식만 고집할 순 없어요! 유연하게 방패벽을 전개하세요!',
      archer: '지금이에요, 궁병대! 적의 빈틈을 정확히 찔러 주세요!',
      cavalry: '시대가 변했어요! 기병대, 과감하게 돌파하세요!',
    },
    breakthroughLine: '보셨죠, 베른하르트 경? 새로운 전술이 훨씬 빠르다니까요!',
    captureLine: '상업로까지 함께 열렸어요. 이제 공국도 크게 성장할 겁니다!',
    routedLine: '계산이 조금 어긋났네요. 손실을 줄이고 다시 전략을 짜죠!',
  },

  // 13. 세라트 칠도시 연맹
  serat_vanguard_commander: {
    id: 'serat_vanguard_commander',
    name: '니콜라',
    epithet: '칠도시의 여우',
    oneLine: '웃으며 칼을 꽂고 적의 비밀까지 금화로 바꿔 먹는 상업연맹의 교활한 책사.',
    cutins: {
      infantry: '돈값은 해야지! 방패벽으로 적의 비싼 기병을 묶어둬!',
      archer: '화살 한 다발에 금화 몇 닢이더라… 본전 뽑게 제대로 쏴라!',
      cavalry: '적의 허점이 헐값에 나왔군! 기병대, 단숨에 쓸어 담아라!',
    },
    breakthroughLine: '흐흐, 아주 수지맞는 거래였어. 다음 관문도 싸게 먹히겠군.',
    captureLine: '칠도시의 상권이 또 넓어졌군. 관세부터 새로 매겨 볼까?',
    routedLine: '어이쿠, 이건 손절 타이밍이네! 손해 더 커지기 전에 뺀다!',
  },
  serat_guard_commander: {
    id: 'serat_guard_commander',
    name: '피아',
    epithet: '강바람의 밀사',
    oneLine: '강물처럼 흘러드는 일곱 도시의 소문을 한 귀로 듣고 진실만 골라내는 첩보의 달인.',
    cutins: {
      infantry: '적의 속임수는 이미 읽었어. 방패 올려, 그대로 받아쳐!',
      archer: '강바람이 우리 편이야. 궁병대, 일제 사격!',
      cavalry: '소문대로 뒤가 텅 비었네? 기병대, 지금 덮쳐!',
    },
    breakthroughLine: '정보전의 승리야. 적이 눈치채기 전에 발 빠르게 움직이자.',
    captureLine: '도시의 소문이 우리 편으로 돌아섰어. 뒷정리는 깔끔하게 끝났지.',
    routedLine: '예상 외의 변수가 있었네… 일단 빠져서 정보부터 다시 모으자.',
  },

  // 14. 칠가문 공화국
  seven_houses_vanguard_commander: {
    id: 'seven_houses_vanguard_commander',
    name: '마르셀',
    epithet: '일곱 검의 중재자',
    oneLine: '서로 잡아먹지 못해 안달인 일곱 거대가문을 화려한 언변과 검술로 휘어잡는 공화국의 스타.',
    cutins: {
      infantry: '일곱 가문이여, 오늘만큼은 한 방패 아래 서라!',
      archer: '공화국의 위용을 보여줘라! 궁병대, 화살을 쏟아라!',
      cavalry: '화려하게 끝내주지! 기병대, 적진을 가르고 지나가라!',
    },
    breakthroughLine: '하하! 이 멋진 승리를 어느 가문이 제일 먼저 축하하려나?',
    captureLine: '공화국의 깃발이 올랐다! 오늘 밤 연회는 내가 쏘지!',
    routedLine: '이런, 원로원 영감들이 잔소리할 모습이 선하군… 일단 철수다!',
  },
  seven_houses_guard_commander: {
    id: 'seven_houses_guard_commander',
    name: '비올라',
    epithet: '회의록의 여왕',
    oneLine: '화려한 마르셀 뒤에서 차가운 눈으로 공화국의 균형을 지키는 진짜 실권자.',
    cutins: {
      infantry: '가문의 사욕은 버리세요. 공화국의 방패벽을 유지합니다.',
      archer: '정확하고 냉정하게. 궁병대, 사격 개시.',
      cavalry: '독점할 기회입니다. 기병대, 적의 측면을 장악하세요.',
    },
    breakthroughLine: '적절한 전과군요. 마르셀, 들뜨지 말고 후방을 챙기세요.',
    captureLine: '어느 한 가문이 독식하지 못하도록 공화국 직할로 묶어 두겠습니다.',
    routedLine: '불필요한 출혈은 공화국의 손실입니다. 즉시 철수합니다.',
  },

  // 15. 벨라시에 해양공화국
  velasie_vanguard_commander: {
    id: 'velasie_vanguard_commander',
    name: '루카',
    epithet: '남해의 자유선장',
    oneLine: '육지 싸움도 항해하듯 대담하게 몰아붙이는 바다 사나이. 모험과 교역이라면 눈이 반짝인다.',
    cutins: {
      infantry: '파도가 덮쳐도 배는 안 뒤집힌다! 방패벽, 꽉 잡아!',
      archer: '갑판 사격하듯 퍼부어라! 적 놈들 정신 못 차리게!',
      cavalry: '순풍이 불었다! 기병대, 돛을 올리고 적진으로 돌격!',
    },
    breakthroughLine: '좋았어! 육지라고 못 달릴 거 없지, 순항 중이다!',
    captureLine: '새 항구… 아니, 새 영지 확보! 무역선이 줄을 서겠는걸?',
    routedLine: '풍랑이 너무 거세군! 돛을 접고 안전한 항구로 피항한다!',
  },
  velasie_guard_commander: {
    id: 'velasie_guard_commander',
    name: '에스텔',
    epithet: '항로의 산술가',
    oneLine: '수천 척 배의 항로와 선원들의 얼굴을 동시에 기억하는 벨라시에의 천재 항해관.',
    cutins: {
      infantry: '조류가 바뀔 때까지 버팁니다! 보병대, 방패를 굳히세요!',
      archer: '풍향과 거리 계산 완료! 궁병대, 일제 사격!',
      cavalry: '항로가 열렸습니다! 기병대, 최단 거리로 돌파하세요!',
    },
    breakthroughLine: '계산한 대로예요. 루카 선장, 보급선 거리 벗어나지 마세요!',
    captureLine: '해상과 내륙을 잇는 새 거점이 열렸어요. 장부가 풍성해지겠네요.',
    routedLine: '손익 분기점을 넘었어요. 선원들을 지켜야 하니 철수합시다!',
  },
};

/** Opening prologue & duo banter for every single one of the 15 Western realms. */
export const FACTION_PROLOGUES: Record<string, FactionPrologue> = {
  cardora: {
    chapterTitle: '제1막 · 산악의 망치, 협곡을 넘다',
    narration: '대미궁의 에르툼 교역이 서부를 흔들기 시작하자, 독립된 광산도시들이 뭉친 카르도라 연방에도 거친 바람이 불어온다. 누구도 강제할 수 없는 땅에서, 이제 생존을 위한 결단이 필요하다.',
    duoTag: '호탕한 큰언니 헬가 × 냉철한 계약관 브리타',
    beats: [
      { speaker: 'vanguard', line: '어이 브리타, 조합 장로들이 또 회의만 사흘째야. 바르켄 놈들이 협곡 너머에서 칼을 가는데!' },
      { speaker: 'guard', line: '불평할 시간에 보급 장부나 확인해, 헬가. 조합이 동의한 건 4라운드의 준비 기간뿐이야.' },
      { speaker: 'vanguard', line: '하하, 알았어 알았어! 먼저 치고 나갈지, 광맥을 키워 돈을 쌓을지 — 사령관님, 첫 망치질 방향을 정해 줘!' },
    ],
  },
  varken: {
    chapterTitle: '제1막 · 설풍의 협곡, 살아남는 군율',
    narration: '북방 변경의 군사왕국 바르켄은 강한 왕명과 혹독한 지형 사이에서 단련되어 왔다. 남쪽의 대국 숄레리아와 서쪽의 카르도라 사이, 북방의 검은 창이 다시 눈을 뜬다.',
    duoTag: '백전노장 에드릭 × 생환의 방패 마틸데',
    beats: [
      { speaker: 'vanguard', line: '왕명이 내려왔다, 마틸데. 북방의 칼날이 녹슬지 않았음을 서부 전체에 증명하라고 하시는군.' },
      { speaker: 'guard', line: '명령은 따릅니다, 에드릭 경. 다만 병사들을 무모하게 내몰지 않겠다고 약속하십시오.' },
      { speaker: 'vanguard', line: '물론이지. 이기는 싸움만 골라 칠 테니, 사령관님 — 북방군의 첫 출정지를 명해 주십시오.' },
    ],
  },
  erbaine: {
    chapterTitle: '제1막 · 왕관은 매일 다시 얻는다',
    narration: '선거왕국 에르바인의 왕좌는 피가 아니라 표결과 위신으로 유지된다. 사방이 귀족 연맹과 완충국으로 둘러싸인 내륙에서, 첫 승전보가 모든 것을 바꾼다.',
    duoTag: '야심가 책사 발도 × 백장미 기사 엘로디',
    beats: [
      { speaker: 'vanguard', line: '의회의 침묵이 길어지고 있소, 엘로디. 지금 필요한 건 설득이 아니라 눈에 보이는 승전보요.' },
      { speaker: 'guard', line: '명분 없는 전쟁은 가문들의 반발만 부를 뿐입니다, 발도 경. 먼저 국경과 민심부터 살펴야 해요.' },
      { speaker: 'vanguard', line: '둘 다 틀린 말은 아니지. 자, 폐하 — 에르바인의 새 시대를 어떤 수로 열어 보이시겠습니까?' },
    ],
  },
  kassel: {
    chapterTitle: '제1막 · 흩어진 깃발, 하나의 연맹으로',
    narration: '구제국의 그림자가 남은 카셀 자유제후연맹. 각자 자존심 센 제후들이 합의할 때만 비로소 하나의 거대한 힘이 된다. 대미궁 북쪽 외곽의 주도권이 눈앞에 있다.',
    duoTag: '자유기수 루트비히 × 서약의 철필 아델하이트',
    beats: [
      { speaker: 'vanguard', line: '아델하이트! 제후들이 또 각자 자기 영지 자랑만 늘어놓다가 회의장을 나갔어!' },
      { speaker: 'guard', line: '걱정 마세요, 루트비히 경. 공동 방위 서약서엔 다들 도장을 찍고 갔으니까요.' },
      { speaker: 'vanguard', line: '역시 자네가 최고야! 자, 지도 위에 첫 화살표를 그려 보자고. 제후들이 따를 만한 큰 판을 열어야지!' },
    ],
  },
  rovain: {
    chapterTitle: '제1막 · 십자로의 작은 공국, 판을 흔들다',
    narration: '망명객과 사절, 대국의 군대가 모두 지나가는 중앙의 완충지대 로바인. 남의 발판으로 남을 것인가, 아니면 모든 길목을 쥔 숨은 승자가 될 것인가.',
    duoTag: '방랑기사 마티아스 × 성문의 열쇠 셀린',
    beats: [
      { speaker: 'vanguard', line: '셀린, 사방이 전부 우리보다 덩치 큰 나라들이야. 가만히 있으면 길바닥 신세라고!' },
      { speaker: 'guard', line: '그래서 더 재밌는 거죠, 마티아스. 대국들이 서로 싸울 때 길목을 쥔 쪽이 진짜 주인이 되니까요.' },
      { speaker: 'vanguard', line: '크으, 그 배짱 마음에 들었어! 자, 어디랑 손을 잡고 어디를 먼저 찔러 볼까?' },
    ],
  },
  scholeria: {
    chapterTitle: '제1막 · 왕은 사람을 고르고, 장부는 나라를 움직인다',
    narration: '중앙 관료왕국 숄레리아는 방대한 보고와 행정력으로 서부의 중심을 지켜 왔다. 하지만 전장의 안개 너머, 보고서에 적히지 않은 야망들이 꿈틀대고 있다.',
    duoTag: '완벽주의 전략가 오스윈 × 냉철한 감찰관 레오노라',
    beats: [
      { speaker: 'vanguard', line: '레오노라 감찰관, 북쪽과 남쪽 접경의 정찰 보고가 아직 3건이나 누락되어 있소.' },
      { speaker: 'guard', line: '책상 위 숫자만 보지 마세요, 오스윈 경. 직접 정찰을 보내고 믿을 만한 장군에게 전선을 맡겨야 합니다.' },
      { speaker: 'vanguard', line: '알겠소. 완벽한 계획은 첫 정찰에서 시작되는 법이지. 폐하, 첫 칙령을 내려 주십시오.' },
    ],
  },
  harzen: {
    chapterTitle: '제1막 · 천 년 가문의 자존심',
    narration: '국가보다 오래된 귀족가들이 질서를 나누어 가진 하르젠 백작연맹. 에르바인의 팽창과 남부의 상업 자본 사이에서, 오래된 검이 다시 햇빛을 본다.',
    duoTag: '호걸 가르트 × 우아한 책사 이졸데',
    beats: [
      { speaker: 'vanguard', line: '이졸데, 에르바인 놈들이 또 표결 어쩌고 하며 우리 국경을 힐끗거리는군. 한 번 본때를 보여줄까?' },
      { speaker: 'guard', line: '서두르지 마세요, 가르트 경. 가문들의 체면과 이익을 먼저 챙긴 뒤 움직여도 늦지 않습니다.' },
      { speaker: 'vanguard', line: '하하, 자네 계략에 내 철퇴를 얹으면 천하무적이지! 자, 연맹의 첫 행보를 정해 주시오.' },
    ],
  },
  rosen_dual_crown: {
    chapterTitle: '제1막 · 두 개의 왕관, 하나의 운명',
    narration: '서로 다른 두 법전과 두 분지가 한 군주 아래 묶인 로젠 쌍왕국. 안으로는 균형을 지키고 밖으로는 서남 내륙의 패권을 노리는 험난한 항해가 시작된다.',
    duoTag: '젊은 영웅 리오넬 × 원칙주의 여장군 마이라',
    beats: [
      { speaker: 'vanguard', line: '마이라, 동쪽 분지 귀족들은 북진을 외치고 서쪽은 내정을 외치는데… 나 진짜 머리가 아프다.' },
      { speaker: 'guard', line: '불평은 나중에 하세요, 리오넬 경. 양쪽 모두를 납득시킬 승리를 가져오면 잡음은 멎습니다.' },
      { speaker: 'vanguard', line: '맞아, 결국 실력으로 보여주는 수밖에! 자, 두 왕관의 첫 출정을 함께 시작해 보자!' },
    ],
  },
  westwind_march: {
    chapterTitle: '제1막 · 서풍이 부는 변경, 누구의 땅도 아니다',
    narration: '숄레리아와 에르바인의 문화가 뒤섞인 대미궁 서쪽의 변경공국. 강대국들의 눈치를 보며 살아온 시대는 끝났다 — 이제 서풍이 대륙의 중심으로 불어 들어간다.',
    duoTag: '직설가 척후 타린 × 따뜻한 중재자 브리엘',
    beats: [
      { speaker: 'vanguard', line: '브리엘, 대미궁 쪽에서 황금 냄새가 진동해! 대국 놈들이 다 집어삼키기 전에 우리가 먼저 움직여야 해!' },
      { speaker: 'guard', line: '마음은 알지만 타린, 양쪽 국경이 다 열려 있어요. 외교로 한쪽을 묶어 두고 움직이는 편이 안전해요.' },
      { speaker: 'vanguard', line: '좋아, 네 말대로 머리도 좀 써 보지! 자, 서풍 변경의 첫 바람을 어디로 불어 넣을까?' },
    ],
  },
  arkel_holy_city: {
    chapterTitle: '제1막 · 기록을 지키는 자, 역사를 다시 쓰다',
    narration: '구제국의 문서와 족보를 보존해 온 작은 문서도시 아르켈 성도. 군사력은 작지만, 역사의 정통성과 기록의 무게를 쥔 성도의 선택이 서부의 질서를 바꾼다.',
    duoTag: '고서지기 요한 × 수녀기사 아그네스',
    beats: [
      { speaker: 'vanguard', line: '아그네스, 주변 왕국들이 성도의 문서고를 탐내기 시작했어. 이대로는 중립도 지키기 어렵겠군.' },
      { speaker: 'guard', line: '그렇다면 우리가 먼저 빛을 들어야 합니다, 요한 경. 이름 없는 백성들을 지키기 위한 검이라면 두렵지 않아요.' },
      { speaker: 'vanguard', line: '그래… 오래된 기록이 살아 숨 쉬는 힘임을 보여 주지. 성도의 첫걸음을 명해 주시오.' },
    ],
  },
  nerva: {
    chapterTitle: '제1막 · 황금 들판의 곳간이 대륙을 먹인다',
    narration: '남부 하곡의 거대한 곡창공국 네르바. 전쟁은 칼로 싸우지만 승패는 군량으로 갈린다. 넘치는 식량과 탄탄한 보급이 네르바의 가장 무서운 무기다.',
    duoTag: '대식가 기사 도미닉 × 곡창의 실세 그레타',
    beats: [
      { speaker: 'vanguard', line: '그레타! 창고에 곡식이 천장까지 쌓였는데, 병사들한테 특식 한 번 크게 쏘고 출정하면 어때?' },
      { speaker: 'guard', line: '겨울 군량 계산도 안 해 보고 또 큰소리네, 도미닉! 그래도 남는 식량으로 민심과 사기를 잡는 건 찬성이야.' },
      { speaker: 'vanguard', line: '하하, 역시 말이 통한다니까! 자, 배부른 네르바 군의 첫 행선지를 골라 줘!' },
    ],
  },
  landed_principality: {
    chapterTitle: '제1막 · 대지의 무게와 새 시장의 바람',
    narration: '광활한 토지귀족의 힘과 떠오르는 남부 상업 시장이 공존하는 공국. 전통의 중기병과 새로운 개혁의 바람이 만나 남서부의 패권을 겨눈다.',
    duoTag: '중장기사 베른하르트 × 개혁가 오데트',
    beats: [
      { speaker: 'vanguard', line: '오데트, 강 하류의 상인 도시들이 금화로 세상을 사려 드는군. 땅의 가치도 모르는 자들이야.' },
      { speaker: 'guard', line: '금화와 땅 둘 다 손에 넣으면 되죠, 베른하르트 경! 우리 중기병에 상업 자금까지 붙으면 누가 막겠어요?' },
      { speaker: 'vanguard', line: '허허, 자네 말엔 늘 기세가 넘치는군. 좋네, 공국의 새 장을 열어 보세!' },
    ],
  },
  serat: {
    chapterTitle: '제1막 · 모든 왕의 비밀에는 가격이 있다',
    narration: '왕은 없지만 일곱 상업도시의 정보와 금화가 모이는 세라트 연맹. 강을 따라 흐르는 소문과 공작, 그리고 날카로운 용병술이 서부를 뒤흔든다.',
    duoTag: '칠도시의 여우 니콜라 × 강바람 밀사 피아',
    beats: [
      { speaker: 'vanguard', line: '피아, 오늘 들어온 이웃 나라 비밀 중에 제일 비싸게 팔릴 만한 게 뭐야?' },
      { speaker: 'guard', line: '비밀을 팔 때가 아니야, 니콜라. 당장 남부 하류 주도권을 누가 잡느냐로 온 강가가 술렁이고 있어.' },
      { speaker: 'vanguard', line: '오호, 큰 장이 섰군! 자, 금화와 첩보로 서부를 요리할 첫 거래를 시작해 볼까?' },
    ],
  },
  seven_houses: {
    chapterTitle: '제1막 · 일곱 거대가문, 하나의 도시에서 세계로',
    narration: '일곱 명문가가 경쟁하며 키워 온 과두공화국. 좁은 도시의 권력 다툼은 이제 끝났다 — 대륙 전체가 일곱 가문의 새로운 무대가 된다.',
    duoTag: '공화국의 스타 마르셀 × 진짜 실권자 비올라',
    beats: [
      { speaker: 'vanguard', line: '비올라, 오늘 원로원에서 내 연설 어땠어? 일곱 가문 수장들이 다 기립박수를 쳤잖아!' },
      { speaker: 'guard', line: '박수보다 예산안 통과가 중요하죠, 마르셀. 이제 말로 세운 공약을 전장에서 증명할 차례입니다.' },
      { speaker: 'vanguard', line: '맡겨만 둬! 공화국의 일곱 깃발이 대륙에서 제일 화려하게 휘날리게 만들어 줄 테니까!' },
    ],
  },
  velasie: {
    chapterTitle: '제1막 · 순풍을 타고, 바다에서 대륙으로',
    narration: '남서 반도의 해양 상업공화국 벨라시에. 직접 지배하지 않고도 항로와 금융으로 먼 나라를 움직여 온 바다의 상인들이, 이제 대륙의 심장을 향해 닻을 올린다.',
    duoTag: '자유선장 루카 × 천재 항해관 에스텔',
    beats: [
      { speaker: 'vanguard', line: '에스텔, 항구에 순풍이 불어! 내륙 놈들이 서로 치고받는 동안 우리가 바다와 육지를 다 이어 버리자고!' },
      { speaker: 'guard', line: '항로 계산은 끝났어요, 루카 선장. 무리한 원정만 피하면 벨라시에의 금고가 서부를 제압할 겁니다.' },
      { speaker: 'vanguard', line: '하하, 좋다! 자, 제독님 — 첫 출항의 키를 어느 쪽으로 돌리시겠습니까?' },
    ],
  },
};

/** Special rival pre-battle banter pairs (keyed alphabetically as "a|b"). */
const RIVAL_BANTER: Record<string, { tag: string; lines: Record<string, string> }> = {
  'cardora|varken': {
    tag: '북서 협곡 숙적',
    lines: {
      cardora: '협곡 너머에서 눈치 보더니 결국 왔군! 광산 연방의 망치 맛 좀 봐라!',
      varken: '오합지졸 조합병 따위가 북방 왕국군의 창끝을 막을 수 있을 것 같으냐!',
    },
  },
  'erbaine|harzen': {
    tag: '서부 귀족 패권전',
    lines: {
      erbaine: '오래된 문장만 붙들고 있으면 시대에 뒤처질 뿐이오, 하르젠!',
      harzen: '표결로 얻은 왕관 따위가 천 년 가문의 질서를 얕보다니 가소롭군!',
    },
  },
  'erbaine|rovain': {
    tag: '중앙 길목 공방전',
    lines: {
      erbaine: '로바인의 길목을 열라. 에르바인의 진군을 막을 힘은 없을 텐데?',
      rovain: '지나가는 길손은 환영하지만, 칼 든 불청객은 통행료를 목숨으로 받는다!',
    },
  },
  'arkel_holy_city|scholeria': {
    tag: '관료왕국 vs 성도',
    lines: {
      scholeria: '성도의 기록도 왕실의 질서 아래 편입되는 편이 안전할 것이오.',
      arkel_holy_city: '권력의 장부로 역사를 덮으려 들지 마십시오! 성도는 굴복하지 않습니다!',
    },
  },
  'nerva|serat': {
    tag: '남부 곡창·상권전',
    lines: {
      nerva: '곡식을 돈으로만 보는 상인 놈들! 배부른 네르바 군의 힘을 보여주마!',
      serat: '곳간이 아무리 커도 시장을 쥔 쪽이 웃는 법이지. 비싸게 수업료 좀 내실까?',
    },
  },
  'serat|seven_houses': {
    tag: '남부 상업 패권전',
    lines: {
      serat: '한 도시 안에서 아웅다웅하는 칠가문이 감히 일곱 도시 연맹에 맞서다니!',
      seven_houses: '오합지졸 연맹 따위와 공화국의 품격을 비교하지 마라! 승부다!',
    },
  },
  'seven_houses|velasie': {
    tag: '해양 상업 라이벌',
    lines: {
      seven_houses: '항구 좀 끼고 있다고 바다의 주인 행세라니, 만의 패권은 공화국 것이다!',
      velasie: '좁은 성벽 안에 갇힌 귀족 나리들, 남해의 거친 파도 맛 좀 볼 텐가?',
    },
  },
  'scholeria|westwind_march': {
    tag: '중앙 vs 서풍 변경',
    lines: {
      scholeria: '변경의 무질서를 바로잡고 왕실의 법령을 다시 세우겠소.',
      westwind_march: '탁상공론이나 하는 관료 나리들! 서풍의 자유는 우리가 직접 지킨다!',
    },
  },
  'kassel|scholeria': {
    tag: '자유제후 vs 관료왕국',
    lines: {
      kassel: '제후들의 자유를 장부 속에 가두려는 자들과는 타협할 수 없다!',
      scholeria: '분열된 제후 연맹은 결국 통일된 질서 앞에 무릎 꿇게 되어 있소.',
    },
  },
};

const GENERIC_ALLY_OPENERS = [
  '적의 깃발이 보인다! 전군, 첫 충돌에서 기세를 꺾어 놓는다!',
  '망설일 시간은 없다. 우리가 준비한 병종과 타이밍으로 승부를 보자!',
  '이 싸움이 서부 판도의 분수령이다. 모두 각오를 다져라!',
];

const GENERIC_ENEMY_REPLIES = [
  '호오, 제법 기세가 좋군. 하지만 이 전선은 그리 쉽게 열리지 않을 거다!',
  '덤벼라! 우리의 방패와 창끝이 어떤 맛인지 똑똑히 보여주마!',
  '그 자신감이 전투 끝까지 이어질지 어디 지켜보도록 하지!',
];

/** Returns pre-battle banter between the player's commander and the enemy commander. */
export const battleBanterFor = (
  playerFactionId: FactionId | undefined,
  playerName: string,
  enemyFactionId: FactionId | undefined,
  enemyName: string,
  seed: number,
): BattleBanter => {
  if (playerFactionId && enemyFactionId) {
    const key = [playerFactionId, enemyFactionId].sort().join('|');
    const rival = RIVAL_BANTER[key];
    if (rival && rival.lines[playerFactionId] && rival.lines[enemyFactionId]) {
      return {
        allySpeaker: playerName,
        allyLine: rival.lines[playerFactionId],
        enemySpeaker: enemyName,
        enemyLine: rival.lines[enemyFactionId],
        tag: rival.tag,
      };
    }
  }
  const idx = Math.abs(seed) % GENERIC_ALLY_OPENERS.length;
  return {
    allySpeaker: playerName,
    allyLine: GENERIC_ALLY_OPENERS[idx],
    enemySpeaker: enemyName,
    enemyLine: GENERIC_ENEMY_REPLIES[(idx + 1) % GENERIC_ENEMY_REPLIES.length],
  };
};

export const storyCommanderOf = (commanderId?: string): CommanderStoryProfile | undefined =>
  commanderId ? STORY_COMMANDERS[commanderId] : undefined;

export const factionPrologueOf = (factionId: FactionId): FactionPrologue | undefined =>
  FACTION_PROLOGUES[factionId];
