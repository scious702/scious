// 3-Act Faction Story Arcs (Act 2 Turning Point + Act 3 Climax) for all 15 Western Realms.
// Act 1 lives in story-cast.ts (FACTION_PROLOGUES). Act 2 unlocks mid-campaign (5+ territories or R8+),
// and Act 3 unlocks approaching hegemony (10+ territories or R18+), each with 2 real branching choices!
import type { FactionId, RegionalWorldState } from './types.ts';
import type { PrologueBeat } from './story-cast.ts';
import { ownedTerritories } from './economy.ts';
import { appendRegionalHistory } from './transitions.ts';

export type StoryActNumber = 2 | 3;

export type StoryRewardKind =
  | 'gold_and_unrest'
  | 'food_and_calm'
  | 'rations_and_men'
  | 'gold_and_men'
  | 'calm_and_gold';

export interface StoryChoice {
  id: 'a' | 'b';
  label: string;
  effect: string;
  reward: StoryRewardKind;
  reactionSpeaker: 'vanguard' | 'guard';
  reactionLine: string;
}

export interface FactionStoryChapter {
  act: StoryActNumber;
  chapterTitle: string;
  narration: string;
  beats: [PrologueBeat, PrologueBeat, PrologueBeat];
  choices: [StoryChoice, StoryChoice];
}

export interface FactionStoryArc {
  act2: FactionStoryChapter;
  act3: FactionStoryChapter;
}

export const ACT2_TERRITORIES = 5;
export const ACT2_ROUND = 8;
export const ACT3_TERRITORIES = 10;
export const ACT3_ROUND = 18;

export const FACTION_STORY_ARCS: Record<string, FactionStoryArc> = {
  cardora: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 조합 장로회의 청구서',
      narration: '카르도라의 세력이 산악을 넘어 확장되자, 광산조합 장로들이 전쟁 비용 정산과 배당을 요구하며 회의장을 점거했다.',
      beats: [
        { speaker: 'guard', line: '헬가, 장로들이 광맥 수익의 절반을 당장 배당하라고 버티고 있어. 안 주면 군자금 줄을 잠그겠대.' },
        { speaker: 'vanguard', line: '에이 진짜, 싸우는 건 우리인데 앉아서 금화만 세겠다는 거야?! 차라리 새 광산 수익으로 입을 막아 버릴까!' },
        { speaker: 'guard', line: '합의로 세운 연방이야. 배당을 풀어 민심을 잡을지, 전선 특수로 밀어붙일지 사령관님이 결정해.' },
      ],
      choices: [
        { id: 'a', label: '조합 배당금 지급 및 민심 화합', effect: '식량 +260 · 전 영지 민심 -12', reward: 'food_and_calm', reactionSpeaker: 'guard', reactionLine: '현명한 판단이야. 조합이 다시 우리 뒤를 든든히 받쳐 줄 거야.' },
        { id: 'b', label: '전선 우선 선언 · 광부 의용군 소집', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '하하! 역시 싸움은 기세지! 젊은 광부들이 망치 들고 몰려오고 있어!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 서북의 망치, 대륙을 두드리다',
      narration: '이제 서부 어느 나라도 카르도라를 변경의 광산 조합으로 얕보지 못한다. 마지막 패권을 향한 결전의 시간이 다가온다.',
      beats: [
        { speaker: 'vanguard', line: '브리타, 솔직히 처음엔 우리가 여기까지 올 줄 몰랐지? 대륙 한복판에 연방 깃발이 펄럭이잖아!' },
        { speaker: 'guard', line: '처음부터 계산 안에는 있었어, 헬가. 다만 마지막 관문에서 삐끗하면 모든 계약이 휴지조각이 돼.' },
        { speaker: 'vanguard', line: '좋아, 마지막까지 함께 가는 거다! 사령관님, 결전을 위한 최종 준비를 명해 줘!' },
      ],
      choices: [
        { id: 'a', label: '연방 총동원령 · 결전 특식 선포', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '전군 출격! 카르도라의 이름으로 서부를 평정하자!' },
        { id: 'b', label: '에르툼 특별 교역로 개방', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '황금과 안정을 모두 쥐었어. 이제 장기전이든 결전이든 우리 승리야.' },
      ],
    },
  },
  varken: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 왕명과 군율의 갈림길',
      narration: '바르켄의 진격이 이어지자 수도에서 무리한 강행군을 재촉하는 밀서가 도착했다. 병사들의 피로가 쌓여 가고 있다.',
      beats: [
        { speaker: 'vanguard', line: '폐하의 친서다, 마틸데. 이웃 나라들이 연합하기 전에 단숨에 밀어붙이라시는군.' },
        { speaker: 'guard', line: '병사들의 군화가 다 닳았습니다, 에드릭 경. 한 번 숨을 고르고 보급을 채워야 다음 겨울을 넘깁니다.' },
        { speaker: 'vanguard', line: '왕의 명과 병사의 목숨… 사령관님, 북방군의 방식을 선택해 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '마틸데의 건의 수용 · 보급 및 휴식 강화', effect: '식량 +260 · 전 영지 민심 -12', reward: 'food_and_calm', reactionSpeaker: 'guard', reactionLine: '감사합니다. 살아서 돌아갈 수 있다는 믿음이 병사들을 더 강하게 만듭니다.' },
        { id: 'b', label: '왕명 관철 · 정예 돌격대 편성', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '좋다! 설풍처럼 몰아쳐 적의 숨통을 끊어 놓겠다!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 북방의 검은 창, 서부를 가른다',
      narration: '협곡의 수호자였던 바르켄이 이제 대륙 최강의 군사 패권국으로 우뚝 섰다. 최후의 저항선만이 남아 있다.',
      beats: [
        { speaker: 'guard', line: '에드릭 경, 여기까지 오면서 잃은 전우들의 이름을 모두 기억하고 계시나요?' },
        { speaker: 'vanguard', line: '단 한 명도 잊지 않았다. 그러니 이 전쟁을 끝내고, 남은 자들을 전부 고향으로 돌려보내야지.' },
        { speaker: 'guard', line: '끝까지 함께하겠습니다. 사령관님, 마지막 진군의 호령을 내려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '최후의 왕국 총공세', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '바르켄의 창끝은 꺾이지 않는다! 전군 앞으로!' },
        { id: 'b', label: '점령지 군정 안정 및 전비 확보', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '흔들리지 않는 후방이 곧 승리의 보증수표입니다.' },
      ],
    },
  },
  erbaine: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 재신임 표결장의 그림자',
      narration: '전선이 넓어지자 수도의 대귀족들이 다시 술렁이기 시작했다. 표결장에서 왕권을 흔들려는 움직임이 포착되었다.',
      beats: [
        { speaker: 'vanguard', line: '엘로디, 대귀족 세 가문이 비밀리에 모여 표결을 다시 열려 한다는 첩보가 들어왔소.' },
        { speaker: 'guard', line: '전쟁의 성과가 백성과 가문 모두에게 돌아간다는 걸 보여 주면, 음모는 저절로 힘을 잃습니다.' },
        { speaker: 'vanguard', line: '자, 폐하. 귀족들의 입을 금화로 막으시겠습니까, 아니면 더 큰 승전보로 압도하시겠습니까?' },
      ],
      choices: [
        { id: 'a', label: '가문 회유 및 민심 안정 포고', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '백장미의 명예로 대귀족들의 서약을 다시 받아냈습니다.' },
        { id: 'b', label: '압도적 무훈으로 반대파 제압', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '탁월하십니다! 승리한 왕 앞에선 그 어떤 귀족도 반대표를 던지지 못하죠.' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 영원한 왕관의 대관식',
      narration: '더는 누구도 에르바인의 왕좌를 임시로 부르지 않는다. 서부 대륙 전체가 새 시대의 군주를 바라보고 있다.',
      beats: [
        { speaker: 'guard', line: '발도 경, 의회의 모든 가문이 만장일치로 출정을 지지했습니다. 처음 보는 광경이네요.' },
        { speaker: 'vanguard', line: '하하, 이제야 비로소 진짜 왕국이 되었군. 마지막 한 수만 완벽히 두면 끝이오.' },
        { speaker: 'guard', line: '폐하, 서부 평정의 마지막 칙령을 내려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '기사단 총출동 · 대륙 평정 선언', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '역사가 오늘의 승리를 기록할 것입니다!' },
        { id: 'b', label: '제국 재정 통합 및 대연회', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '백성과 귀족 모두 한마음으로 폐하의 치세를 찬양할 것입니다.' },
      ],
    },
  },
  kassel: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 자유제후 회의의 분열 위기',
      narration: '연맹의 영토가 커지자 새로 합류한 영지 분배를 놓고 제후들 사이에 언성이 높아졌다.',
      beats: [
        { speaker: 'vanguard', line: '아델하이트! 서쪽 제후들이 자기들 공이 제일 크다며 다음 출정을 보이콧하겠대!' },
        { speaker: 'guard', line: '이미 예상했습니다. 공적 분배표를 공개하고, 공동 금고에서 보상안을 제시하면 진정될 겁니다.' },
        { speaker: 'vanguard', line: '역시 자네밖에 없어. 자, 사령관님 — 제후들을 어떤 방식으로 묶어 세울까?' },
      ],
      choices: [
        { id: 'a', label: '공정 분배 서약 · 민심과 연맹 결속', effect: '식량 +260 · 전 영지 민심 -12', reward: 'food_and_calm', reactionSpeaker: 'guard', reactionLine: '모든 제후가 서명했습니다. 연맹의 결속이 한층 단단해졌어요.' },
        { id: 'b', label: '선봉 무훈 경쟁 선포 · 의용군 증원', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '크으! 서로 먼저 성벽을 넘겠다고 난리가 났어! 이 기세로 가자!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 구제국의 꿈을 넘어 자유의 깃발로',
      narration: '느슨하던 제후 연맹이 이제 서부에서 가장 강력한 연합체가 되었다. 옛 제국의 그림자를 넘어 새로운 질서가 열린다.',
      beats: [
        { speaker: 'guard', line: '루트비히 경, 제후들이 하나로 뭉쳐 여기까지 온 건 기적 같은 일입니다.' },
        { speaker: 'vanguard', line: '기적이 아니라 우리 둘이 발로 뛴 덕분이지! 자, 마지막 결전까지 멋지게 끝내 보자고!' },
        { speaker: 'guard', line: '모든 서약과 보급이 준비되었습니다. 마지막 결단을 내려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '자유연맹 총공세 개시', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '깃발을 올려라! 서부 전체에 자유제후의 이름을 새긴다!' },
        { id: 'b', label: '연맹 공동 금고 개방', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '풍족한 자금과 안정된 영지로 완벽한 승리를 마무리하겠습니다.' },
      ],
    },
  },
  rovain: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 십자로의 비밀 거래',
      narration: '작은 완충공국이었던 로바인이 살아남아 세력을 키우자, 오가는 상단과 망명 귀족들이 비밀 정보를 들고 찾아왔다.',
      beats: [
        { speaker: 'vanguard', line: '셀린, 망명 귀족들이 우리 공국에 정착하고 싶다며 금화 자루를 들고 줄을 섰어!' },
        { speaker: 'guard', line: '그중엔 대국들의 첩자도 섞여 있을 거예요, 마티아스. 하지만 잘만 골라 쓰면 큰 힘이 되죠.' },
        { speaker: 'vanguard', line: '자, 이 굴러들어 온 복을 금고에 채울까, 아니면 정예 용병과 병력으로 바꿀까?' },
      ],
      choices: [
        { id: 'a', label: '망명 상단 수용 · 관세 및 자금 확보', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '십자로의 주인이 누구인지 확실히 각인시켰네요. 금고가 넉넉해졌습니다.' },
        { id: 'b', label: '망명 기사단 편입 · 정예 보강', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '하하! 대국에서 쫓겨난 실력자들이 다 우리 편이 됐어! 한판 크게 붙어 보자!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 작은 길목, 대륙의 심장이 되다',
      narration: '남의 통과로였던 로바인이 이제 서부 모든 길이 모이는 중심 제국으로 변모했다.',
      beats: [
        { speaker: 'guard', line: '마티아스, 예전에 우리를 밟고 지나가려던 대국 사절들이 이제 고개를 숙이고 들어와요.' },
        { speaker: 'vanguard', line: '인생 모르는 거지! 자, 마지막까지 방심하지 말고 로바인의 기적을 완성하자고!' },
        { speaker: 'guard', line: '모든 길목이 열려 있습니다. 마지막 지시를 내려 주세요.' },
      ],
      choices: [
        { id: 'a', label: '십자로 연합군 총진격', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '작은 나라의 반란이 어떻게 끝나는지 똑똑히 보여주자!' },
        { id: 'b', label: '대륙 중앙 교역 허브 선포', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '모든 길이 로바인으로 통합니다. 승리는 이미 우리 손안에 있어요.' },
      ],
    },
  },
  scholeria: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 감찰국의 봉인 문서',
      narration: '확장된 영지의 장부를 감사하던 중, 전임 관료들이 숨겨 둔 거대한 비자금과 비상 군량 창고가 발견되었다.',
      beats: [
        { speaker: 'guard', line: '오스윈 경, 구 관료들이 빼돌려 둔 비밀 창고를 적발했습니다. 엄벌에 처해야 합니다.' },
        { speaker: 'vanguard', line: '흠, 장부에 없던 자원이 튀어나오다니… 계산이 조금 어긋났지만 나쁘지 않은 변수군.' },
        { speaker: 'guard', line: '압수한 자산을 백성에게 돌려 민심을 얻을지, 군비로 투입할지 폐하의 재가를 기다립니다.' },
      ],
      choices: [
        { id: 'a', label: '비자금 국고 환수 및 민심 구휼', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '법과 원칙을 세웠습니다. 관료들의 기강도 바로잡혔습니다.' },
        { id: 'b', label: '비상 군량 개방 · 정예군 증강', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '승률이 12% 상승했습니다. 이대로 전선을 압도합시다.' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 완벽한 장부, 통일된 질서',
      narration: '숄레리아의 행정과 군율이 서부 대륙의 새로운 표준이 되어 간다. 이제 마지막 백지를 채울 차례다.',
      beats: [
        { speaker: 'vanguard', line: '레오노라 감찰관, 드디어 서부 전체의 판도가 내 계산표 안에 들어왔소.' },
        { speaker: 'guard', line: '숫자 뒤에 있는 병사들과 백성들도 잊지 마세요, 오스윈 경. 마지막까지 빈틈없이 마무리합시다.' },
        { speaker: 'vanguard', line: '물론이오. 폐하, 최종 작전안을 재가해 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '왕실 표준군 총공세 집행', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '계산 완료. 승률 100%의 최종 결전을 개시합니다!' },
        { id: 'b', label: '대륙 행정 통합령 선포', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '모든 영지의 장부와 민심이 완벽히 안정되었습니다.' },
      ],
    },
  },
  harzen: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 백작 회의의 오래된 맹세',
      narration: '하르젠의 깃발이 멀리 뻗어 나가자, 한동안 중립을 지키던 원로 백작 가문들이 가문의 보검과 기사단을 이끌고 찾아왔다.',
      beats: [
        { speaker: 'guard', line: '가르트 경, 오래된 세 백작가가 연맹의 위엄을 인정하고 정식 참전을 청해 왔습니다.' },
        { speaker: 'vanguard', line: '하하! 진작 올 것이지, 이제야 눈을 떴군! 그들 기사단을 선봉에 세우면 볼만하겠어!' },
        { speaker: 'guard', line: '기사단을 바로 투입할 수도, 가문 헌납금으로 내실을 다질 수도 있습니다.' },
      ],
      choices: [
        { id: 'a', label: '백작 기사단 합류 · 전군 사기 고양', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '천 년 가문의 기사들이 모였다! 적들은 각오하는 게 좋을 거다!' },
        { id: 'b', label: '가문 헌납금 수령 · 연맹 안정화', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '품위와 실리를 모두 챙겼군요. 훌륭한 선택입니다.' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 고귀한 문장, 서부의 정점에 서다',
      narration: '수백 년을 이어 온 하르젠 귀족 연맹의 자존심이 마침내 서부 대륙 전체의 질서로 승화하려 한다.',
      beats: [
        { speaker: 'vanguard', line: '이졸데, 오늘이야말로 선조들께 바칠 최고의 승전보를 쓸 날이군.' },
        { speaker: 'guard', line: '네, 가르트 경. 마지막까지 하르젠다운 위엄으로 대륙을 품어 봅시다.' },
        { speaker: 'vanguard', line: '사령관님, 귀족 연맹의 최종 진군을 명해 주시오!' },
      ],
      choices: [
        { id: 'a', label: '귀족 연합 기사단 총돌격', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '철퇴를 들어라! 하르젠의 이름을 대륙 끝에 새긴다!' },
        { id: 'b', label: '대귀족 평화 조약 및 자금 통합', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '우아하고 완벽한 마무리가 될 것입니다.' },
      ],
    },
  },
  rosen_dual_crown: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 두 법전의 충돌',
      narration: '새로 편입된 영지에 어느 쪽 분지의 법을 적용할지를 놓고, 쌍왕국 궁정이 둘로 갈라져 팽팽히 맞섰다.',
      beats: [
        { speaker: 'vanguard', line: '마이라, 양쪽 법관들이 밤새 싸우는 통에 한숨도 못 잤어… 이러다 내부에서 먼저 터지겠어.' },
        { speaker: 'guard', line: '흔들리지 마세요, 리오넬 경. 두 법전의 장점만 합친 새 통합 칙령을 선포하면 됩니다.' },
        { speaker: 'vanguard', line: '맞아, 이제 눈치만 볼 때가 아니지! 사령관님, 쌍왕국의 새 방향을 정해 주세요.' },
      ],
      choices: [
        { id: 'a', label: '통합 법전 선포 · 민심과 보급 안정', effect: '식량 +260 · 전 영지 민심 -12', reward: 'food_and_calm', reactionSpeaker: 'guard', reactionLine: '두 분지가 비로소 하나의 법 아래 섰습니다. 이제 흔들리지 않아요.' },
        { id: 'b', label: '양 분지 합동 기사단 출정식', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '전장에서 어깨를 나란히 하면 다툼도 사라지는 법이지! 가자!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 두 개의 왕관이 하나 되어',
      narration: '갈등의 상징이었던 두 왕관은 이제 서부에서 가장 조화롭고 강력한 제국의 상징이 되었다.',
      beats: [
        { speaker: 'guard', line: '리오넬 경, 이제 어느 누구도 동쪽과 서쪽을 갈라 부르지 않습니다.' },
        { speaker: 'vanguard', line: '다 마이라 네가 옆에서 중심을 잡아 준 덕분이야. 자, 마지막 한 걸음만 남았다!' },
        { speaker: 'guard', line: '하나 된 쌍왕국의 이름으로, 최종 명령을 기다리겠습니다.' },
      ],
      choices: [
        { id: 'a', label: '통합 쌍왕국 총공세', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '두 왕관의 영광을 걸고, 최후의 승리를 거두자!' },
        { id: 'b', label: '대통합 축제 및 국고 확충', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '온 나라가 하나 되어 승리의 날을 맞이합니다.' },
      ],
    },
  },
  westwind_march: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 서풍의 선택 — 변경을 넘어',
      narration: '강대국 틈바구니에서 살아남은 서풍 변경공국이 이제 대미궁 외곽의 실력자로 떠올랐다. 대국들의 회유 사절이 몰려든다.',
      beats: [
        { speaker: 'vanguard', line: '브리엘, 옛날엔 우리를 하대하던 대국 놈들이 이제 와서 동맹이니 선물이니 아부를 떨어!' },
        { speaker: 'guard', line: '그만큼 우리가 강해졌다는 뜻이죠, 타린. 그들이 보낸 물자를 받아 변경민들을 위해 쓰는 것도 방법이에요.' },
        { speaker: 'vanguard', line: '흥, 받아먹을 건 챙기고 꺾을 놈은 꺾어야지! 사령관님, 어느 쪽으로 갈까요?' },
      ],
      choices: [
        { id: 'a', label: '변경 교역로 정비 · 자금과 민심 확보', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '변경 마을마다 웃음소리가 돌아왔어요. 든든한 기반이 생겼습니다.' },
        { id: 'b', label: '서풍 유격대 증원 · 공세 전환', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '좋았어! 이제 변경 바람이 대륙 한복판을 휩쓸 차례다!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 대륙을 휩쓰는 서풍',
      narration: '더 이상 변방의 완충국이 아니다. 자유로운 서풍의 깃발이 서부 대륙의 새 주인을 선언한다.',
      beats: [
        { speaker: 'guard', line: '타린, 변경의 아이들이 이제 대국을 두려워하지 않아요. 우리가 해냈어요.' },
        { speaker: 'vanguard', line: '아직 마지막 한 방이 남았잖아! 끝까지 바람처럼 몰아붙여서 마침표를 찍자고!' },
        { speaker: 'guard', line: '네, 끝까지 곁을 지키겠습니다. 최종 결단을 내려 주세요!' },
      ],
      choices: [
        { id: 'a', label: '서풍 총돌격 명령', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '거칠 것 없다! 서풍의 이름으로 대륙을 평정한다!' },
        { id: 'b', label: '대미궁 외곽 자유무역 선포', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '풍요롭고 자유로운 새 시대가 열렸습니다.' },
      ],
    },
  },
  arkel_holy_city: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 봉인된 구제국 서고의 발견',
      narration: '성도의 지하 문서고 깊숙한 곳에서 구제국 시대의 비상 군수 장부와 고대 전술 두루마리가 세상에 드러났다.',
      beats: [
        { speaker: 'vanguard', line: '아그네스, 이 고문서를 보게! 구제국이 숨겨 둔 비상 물자 창고 위치와 옛 전술이 적혀 있어!' },
        { speaker: 'guard', line: '전쟁을 끝내고 백성들을 구하는 데 쓸 수 있다면, 선조들도 기뻐하실 거예요, 요한 경.' },
        { speaker: 'vanguard', line: '고서의 지혜를 백성 구호에 쓸지, 성도 수호군 강화에 쓸지 결정해 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '구제국 비상 곡물 개방 · 백성 구호', effect: '식량 +260 · 전 영지 민심 -12', reward: 'food_and_calm', reactionSpeaker: 'guard', reactionLine: '성도의 자비가 온 서부에 퍼지고 있습니다. 백성들이 우리 편에 섰어요.' },
        { id: 'b', label: '고대 전술 복원 · 성도 기사단 강화', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '역사가 증명한 전술입니다. 이제 그 누구도 성도를 얕보지 못할 겁니다.' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 새로운 연대기의 첫 페이지',
      narration: '작은 문서도시였던 아르켈 성도가 이제 서부 대륙의 역사를 직접 써 내려가는 중심이 되었다.',
      beats: [
        { speaker: 'guard', line: '요한 경, 이제 전쟁의 기록이 아니라 평화의 기록을 남길 날이 머지않았네요.' },
        { speaker: 'vanguard', line: '그래, 아그네스. 이름 없는 백성들의 미소가 새 연대기의 첫 장을 채우게 될 거야.' },
        { speaker: 'guard', line: '마지막 시련을 넘어설 결정을 내려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '성도 수호군 최종 출정', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '정의로운 승리로 기나긴 전란에 종지부를 찍겠습니다!' },
        { id: 'b', label: '대서고 개방 및 성도 헌금 집결', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '서부 전역의 학자와 순례자들이 성도의 평화를 축복합니다.' },
      ],
    },
  },
  nerva: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 대풍년과 이웃의 굶주림',
      narration: '네르바의 들판에 유례없는 대풍년이 찾아왔다. 넘쳐나는 곡식을 두고 공국 안팎의 시선이 쏠린다.',
      beats: [
        { speaker: 'vanguard', line: '그레타! 창고가 터지려고 해! 이 곡식으로 전군 대잔치를 벌이고 한 번에 밀고 올라가자고!' },
        { speaker: 'guard', line: '도미닉, 잔치도 좋지만 비싼 값에 팔아서 금고를 채우면 용병이든 개발이든 다 할 수 있다고!' },
        { speaker: 'vanguard', line: '둘 다 솔깃하네! 사령관님, 올해 황금 이삭을 어디에 쓰시겠습니까?' },
      ],
      choices: [
        { id: 'a', label: '곡물 대수출 · 막대한 자금 확보', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '흥, 역시 내가 맞았지? 이 돈이면 어떤 대국도 부럽지 않아!' },
        { id: 'b', label: '전군 특식 잔치 · 의용군 대모집', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '하하하! 배부른 네르바 군을 막을 자는 대륙에 없다!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 대륙을 먹이는 황금의 패자',
      narration: '칼보다 강한 곡창의 힘이 서부 전역을 움직였다. 굶주림 없는 새 질서가 네르바의 깃발 아래 열린다.',
      beats: [
        { speaker: 'guard', line: '도미닉, 솔직히 인정할게. 네 말대로 병사들 잘 먹인 덕분에 여기까지 버텼어.' },
        { speaker: 'vanguard', line: '오호, 그레타한테 칭찬을 다 듣네! 오늘 저녁은 내가 직접 빵 구워 줄게!' },
        { speaker: 'guard', line: '승리하고 나서 구워! 사령관님, 마지막 결전을 명해 주십시오!' },
      ],
      choices: [
        { id: 'a', label: '황금 이삭군 최종 진격', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '배부르게 먹고 힘차게 끝내러 가자고! 전군 돌격!' },
        { id: 'b', label: '대곡창 개방 · 대륙 구휼 선언', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '곳간에서 인심과 패권이 함께 나오는 법이지!' },
      ],
    },
  },
  landed_principality: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 전통 영주와 신흥 시장의 타협',
      narration: '공국의 세력이 커지면서, 옛 토지 귀족들과 급성장한 도시 상인 길드가 세제와 군역을 두고 정면으로 부딪쳤다.',
      beats: [
        { speaker: 'guard', line: '베른하르트 경, 도시 상인들이 군자금을 대는 대신 자유 시장을 열어 달라고 요구하고 있어요.' },
        { speaker: 'vanguard', line: '땅을 지키는 건 농민과 기사의 피인데, 상인들이 너무 큰소리를 치는군… 하지만 자금도 필요해.' },
        { speaker: 'guard', line: '전통과 개혁을 어떻게 조화시킬지, 사령관님의 결단이 필요합니다.' },
      ],
      choices: [
        { id: 'a', label: '신흥 시장 개방 · 상업 자금 확보', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '잘 결정하셨어요! 도시와 농촌이 함께 번영할 겁니다.' },
        { id: 'b', label: '영주 기사단 결집 · 중기병 증강', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '대지의 기사들이 부름에 답했다! 묵직하게 전선을 밀어붙이겠다!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 대지와 시장이 하나 된 대공국',
      narration: '넓은 대지의 뚝심과 활기찬 시장의 역동성이 결합해, 남서부 최강의 대공국이 완성되었다.',
      beats: [
        { speaker: 'vanguard', line: '오데트, 자네의 개혁이 아니었다면 우리가 이 거대한 영토를 감당하지 못했을 걸세.' },
        { speaker: 'guard', line: '베른하르트 경의 중기병이 전선을 지켜 주신 덕분인걸요. 마지막까지 함께 갑시다!' },
        { speaker: 'vanguard', line: '좋네. 사령관님, 공국의 영광을 완성할 최종 명령을 내려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '대공국 중기병 총공세', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '대지의 무게로 최후의 적진을 짓누르겠다!' },
        { id: 'b', label: '대공국 박람회 · 국고 대확충', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '풍요와 질서 속에서 완벽한 승리를 맞이합시다!' },
      ],
    },
  },
  serat: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 일곱 도시의 비밀 경매',
      narration: '세라트의 정보망이 대륙 강대국들의 극비 약점을 손에 넣었다. 일곱 도시의 상인 의회가 이를 어떻게 활용할지 갑론을박 중이다.',
      beats: [
        { speaker: 'vanguard', line: '피아, 이번엔 진짜 대어가 걸렸어! 이웃 나라 왕실 비자금 장부를 통째로 빼돌렸다고!' },
        { speaker: 'guard', line: '비싸게 팔아 치우면 당장 금고가 넘치겠지만, 그 약점으로 용병단을 사들여 치는 것도 나쁘지 않아.' },
        { speaker: 'vanguard', line: '흐흐, 어느 쪽이 더 수지맞는 장사일까? 사령관님이 골라 보시지!' },
      ],
      choices: [
        { id: 'a', label: '비밀 정보 고가 매각 · 자금 횡재', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'vanguard', reactionLine: '크크, 칼 한 번 안 휘두르고 금화가 쏟아지네! 이게 세라트 방식이지!' },
        { id: 'b', label: '비밀 거래로 정예 용병대 포섭', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'guard', reactionLine: '적의 뒤통수를 치기 딱 좋은 패가 모였어. 바로 써먹어 보자.' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 금화와 소문이 왕좌를 사다',
      narration: '왕 없는 상업연맹 세라트가 이제 모든 왕국의 운명을 저울질하는 거대한 패권국이 되었다.',
      beats: [
        { speaker: 'guard', line: '니콜라, 이제 대륙에서 우리가 모르는 비밀은 하나도 남지 않았어.' },
        { speaker: 'vanguard', line: '그럼 마지막 거래를 마무리할 시간이군. 서부 전체를 우리 연맹 장부에 올려 보자고!' },
        { speaker: 'guard', line: '모든 패는 깔렸어. 마지막 한 수를 정해 줘.' },
      ],
      choices: [
        { id: 'a', label: '칠도시 총력 공세 투자', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '본전 뽑고도 남을 최후의 한 방이다! 밀어붙여!' },
        { id: 'b', label: '대륙 금융 독점 선언', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '금화 앞에서는 어떤 성벽도 스스로 열리는 법이지.' },
      ],
    },
  },
  seven_houses: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 원로원의 화려한 내기',
      narration: '칠가문 공화국의 팽창에 고무된 일곱 명문가 수장들이, 누가 가장 큰 공을 세울지 막대한 후원금을 걸고 내기를 시작했다.',
      beats: [
        { speaker: 'vanguard', line: '비올라! 일곱 가문 수장들이 서로 자기네 가문 이름으로 군자금을 대겠다고 난리야!' },
        { speaker: 'guard', line: '그 경쟁심을 잘만 조종하면 공화국 전체의 국력이 배로 뛰죠, 마르셀. 한쪽으로 치우치지만 않게 묶어야 해요.' },
        { speaker: 'vanguard', line: '좋아, 사령관님! 가문들의 후원금을 어디에 쏟아부어 볼까요?' },
      ],
      choices: [
        { id: 'a', label: '일곱 가문 공동 후원금 국고 편입', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '회의록에 깔끔하게 기록했습니다. 공화국 재정이 탄탄해졌네요.' },
        { id: 'b', label: '가문 정예 사병대 합동 편성', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '하하! 이 화려한 군세 좀 보라고! 적들이 기가 질리겠는걸?' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 일곱 깃발, 대륙의 주인이 되다',
      narration: '단일 도시국에서 출발한 칠가문 공화국이 이제 서부 전체를 아우르는 찬란한 대공화국으로 도약했다.',
      beats: [
        { speaker: 'guard', line: '마르셀, 원로원이 처음으로 한목소리로 승리의 축배를 준비하고 있어요.' },
        { speaker: 'vanguard', line: '당연하지! 내가 약속했잖아, 제일 화려한 승리를 가져다주겠다고!' },
        { speaker: 'guard', line: '마지막 무대의 막을 올려 주십시오.' },
      ],
      choices: [
        { id: 'a', label: '공화국 대군 최종 진격', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '화려하게 피날레를 장식해 주지! 전군 돌격!' },
        { id: 'b', label: '대공화국 번영 헌장 선포', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '공화국의 위엄과 부가 서부 전체에 빛납니다.' },
      ],
    },
  },
  velasie: {
    act2: {
      act: 2,
      chapterTitle: '제2막 · 남해 대선단의 귀항',
      narration: '먼 바다로 떠났던 벨라시에의 대무역선단이 희귀 물자와 숙련된 해병들을 가득 싣고 모항으로 돌아왔다.',
      beats: [
        { speaker: 'vanguard', line: '에스텔! 항구 좀 나가 봐! 대선단이 금은보화랑 펄펄 뛰는 선원들을 한가득 싣고 돌아왔어!' },
        { speaker: 'guard', line: '완벽한 타이밍이에요, 루카 선장. 무역 수익을 국고에 넣을 수도, 해병들을 육상 원정군에 합류시킬 수도 있어요.' },
        { speaker: 'vanguard', line: '순풍이 제대로 불었네! 제독님, 이 대선단의 보물을 어떻게 쓰시겠습니까?' },
      ],
      choices: [
        { id: 'a', label: '대선단 무역 수익 정산 · 국고 확충', effect: '금 +320 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '항구 시장이 들썩이고 있어요. 장부 숫자가 눈부시네요!' },
        { id: 'b', label: '정예 해병대 상륙 · 원정군 보강', effect: '전 부대 특식(+10%) · 병력 +350명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '바다 사나이들이 육지 놈들 코를 납작하게 만들어 줄 거다! 가자!' },
      ],
    },
    act3: {
      act: 3,
      chapterTitle: '제3막 · 바다에서 대륙 끝까지 순항하라',
      narration: '남서 반도의 항구에서 올린 돛이 이제 서부 대륙 전체의 하늘을 덮었다. 벨라시에의 대항해 시대가 완성된다.',
      beats: [
        { speaker: 'guard', line: '루카 선장, 이제 육지 지도에도 우리 항로가 전부 이어졌어요.' },
        { speaker: 'vanguard', line: '하하! 에스텔, 다음엔 대륙 너머 동쪽 바다까지 가 볼까? 일단 여기부터 끝내고!' },
        { speaker: 'guard', line: '제독님, 최후의 출항 명령을 내려 주세요.' },
      ],
      choices: [
        { id: 'a', label: '대함대·원정군 총공세', effect: '전 부대 특식(+10%) · 병력 +500명', reward: 'rations_and_men', reactionSpeaker: 'vanguard', reactionLine: '돛을 끝까지 올려라! 벨라시에의 이름으로 승리를 거머쥔다!' },
        { id: 'b', label: '대륙 해상 교역 동맹 완성', effect: '금 +450 · 전 영지 민심 -10', reward: 'calm_and_gold', reactionSpeaker: 'guard', reactionLine: '모든 항구와 내륙이 벨라시에의 황금 항로로 하나 됩니다.' },
      ],
    },
  },
};

export const factionStoryArcOf = (factionId: FactionId): FactionStoryArc | undefined =>
  FACTION_STORY_ARCS[factionId];

export const factionStoryChapterOf = (factionId: FactionId, act: StoryActNumber): FactionStoryChapter | undefined => {
  const arc = FACTION_STORY_ARCS[factionId];
  return arc ? (act === 2 ? arc.act2 : arc.act3) : undefined;
};

/** Checks if Act 2 or Act 3 has newly unlocked for the player faction and queues it. */
export const checkFactionStoryUnlock = (
  world: RegionalWorldState,
  factionId: FactionId,
): { factionId: FactionId; act: StoryActNumber } | null => {
  const eco = world.economy;
  if (!eco || !FACTION_STORY_ARCS[factionId]) return null;
  if (eco.pendingStoryAct) return eco.pendingStoryAct;
  const done = eco.completedStoryActs?.[factionId] ?? [];
  const land = ownedTerritories(world, factionId).length;

  if (!done.includes(2) && (land >= ACT2_TERRITORIES || world.round >= ACT2_ROUND)) {
    eco.pendingStoryAct = { factionId, act: 2 };
    return eco.pendingStoryAct;
  }
  if (done.includes(2) && !done.includes(3) && (land >= ACT3_TERRITORIES || world.round >= ACT3_ROUND)) {
    eco.pendingStoryAct = { factionId, act: 3 };
    return eco.pendingStoryAct;
  }
  return null;
};

export interface StoryChoiceOutcome {
  chapterTitle: string;
  choiceLabel: string;
  reactionSpeaker: 'vanguard' | 'guard';
  reactionLine: string;
  summary: string;
}

/** Resolves the player's choice on an unlocked Act 2 / Act 3 story chapter. */
export const resolveFactionStoryChoice = (
  world: RegionalWorldState,
  factionId: FactionId,
  act: StoryActNumber,
  choiceId: 'a' | 'b',
): StoryChoiceOutcome => {
  const eco = world.economy!;
  const chapter = factionStoryChapterOf(factionId, act);
  if (!chapter) throw new Error('story chapter not found');
  const choice = chapter.choices.find(c => c.id === choiceId) ?? chapter.choices[0];
  const t = eco.factions[factionId];
  const mine = ownedTerritories(world, factionId);
  const myForces = Object.values(world.forces).filter(f => f.factionId === factionId && f.status === 'ready');

  const calmAll = (delta: number) => {
    for (const tid of mine) {
      const h = eco.territories[tid];
      if (h) h.unrest = Math.max(0, h.unrest - delta);
    }
  };
  const grantRations = () => {
    eco.rationedForces ??= [];
    for (const f of myForces) {
      if (!eco.rationedForces.includes(f.id)) eco.rationedForces.push(f.id);
    }
  };
  const addMen = (amount: number) => {
    for (const f of myForces) {
      const cap = f.maxStrength ?? 6000;
      f.strength = Math.min(cap, f.strength + amount);
    }
  };

  if (choice.reward === 'food_and_calm') {
    t.food += 260;
    calmAll(12);
  } else if (choice.reward === 'calm_and_gold') {
    t.gold += act === 3 ? 450 : 320;
    calmAll(10);
  } else if (choice.reward === 'rations_and_men') {
    grantRations();
    addMen(act === 3 ? 500 : 350);
  } else if (choice.reward === 'gold_and_men') {
    t.gold += 250;
    addMen(300);
  } else if (choice.reward === 'gold_and_unrest') {
    t.gold += 400;
  }

  const done = ((eco.completedStoryActs ??= {})[factionId] ??= []);
  if (!done.includes(act)) done.push(act);
  if (eco.pendingStoryAct?.factionId === factionId && eco.pendingStoryAct.act === act) {
    delete eco.pendingStoryAct;
  }
  appendRegionalHistory(world, 'story_chapter_resolved', { factionId, act, choiceId });

  return {
    chapterTitle: chapter.chapterTitle,
    choiceLabel: choice.label,
    reactionSpeaker: choice.reactionSpeaker,
    reactionLine: choice.reactionLine,
    summary: choice.effect,
  };
};
