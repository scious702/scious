import type { FactionId, TerritoryId } from './types.ts';
import type { HumanScenarioId } from './human-scenarios.ts';

export interface CommanderPresentation {
  id: string;
  name: string;
  role: string;
  oneLine: string;
  identityStatus?: string;
  breakthroughLine: string;
  captureLine: string;
  withdrawLine: string;
  routedLine: string;
  recoveredLine: string;
  destroyedLine: string;
}

export interface FactionPresentationContent {
  id: FactionId;
  name: string;
  subtitle: string;
  opening: string;
  strategicIdentity: string;
  victoryLine: string;
  defeatLine: string;
  commanders: Record<string, CommanderPresentation>;
}

export interface TerritoryPresentationContent {
  id: TerritoryId;
  shortRole: string;
  geography: string;
  stakes: string;
  frontAdvanceLine: string;
  captureLine: string;
  contentStatus?: string;
}

export interface ScenarioPresentationContent {
  factions: Record<FactionId, FactionPresentationContent>;
  territories: Record<TerritoryId, TerritoryPresentationContent>;
}

export type ScenarioPresentationContentId =
  | HumanScenarioId
  | 'sunken_three_gates_candidate';

export const FACTION_PRESENTATION_CONTENT: Record<FactionId, FactionPresentationContent> = {
  kingdom: {
    id: 'kingdom',
    name: '왕국',
    subtitle: '두 국경 사이의 왕관',
    opening: '동쪽 브란 변경은 제국 철문 변경과, 서쪽 서문 변경은 연맹 서부 변경과 맞닿아 있다. 두 부대로 두 국경을 막으면 왕도령이 비고, 한쪽으로 깊게 들어가면 반대편이 곧 얇아진다.',
    strategicIdentity: '왕국은 중앙의 안전보다 두 국경 사이의 균형이 먼저 무너지는 세력이다. 공격을 시작할 때마다 무엇을 비우는지가 함께 결정된다.',
    victoryLine: '왕관은 두 국경을 버티며 판도의 중심을 차지했다.',
    defeatLine: '왕국의 전선은 갈라졌고, 다른 세력이 먼저 판도의 우위를 굳혔다.',
    commanders: {
      kingdom_vanguard_commander: {
        id: 'kingdom_vanguard_commander',
        name: '아르덴',
        role: '왕국 선봉군 지휘관',
        oneLine: '브란 변경에서 북부령을 바라보는 전선 지휘관.',
        breakthroughLine: '발판은 만들었습니다. 이제 다음 거점을 볼 차례입니다.',
        captureLine: '길을 열었습니다. 여기서부터 판도가 달라집니다.',
        withdrawLine: '진전은 버리겠습니다. 병력을 살려 다음 전선을 보죠.',
        routedLine: '대열이 무너졌습니다. 살아남은 병력을 먼저 추스르겠습니다.',
        recoveredLine: '다시 움직일 수 있습니다. 잃은 병력까지 돌아온 건 아닙니다.',
        destroyedLine: '퇴로가 끊겼습니다. 이 부대는 여기서 끝입니다.',
      },
      kingdom_guard_commander: {
        id: 'kingdom_guard_commander',
        name: '마레나',
        role: '왕국 수비군 지휘관',
        oneLine: '서문 변경과 왕도령 사이의 서부 방어를 책임지는 수비 지휘관.',
        breakthroughLine: '들어왔습니다. 뒤가 비지 않았는지 먼저 확인해야 합니다.',
        captureLine: '거점은 확보했습니다. 이제 방어선을 다시 세워야 합니다.',
        withdrawLine: '여기서 더 묶일 필요는 없습니다. 원래 선으로 돌아갑니다.',
        routedLine: '전열을 잃었습니다. 남은 인원을 데리고 뒤로 빠집니다.',
        recoveredLine: '대열은 다시 세웠습니다. 지금 병력으로 할 일을 정해야 합니다.',
        destroyedLine: '돌아갈 길이 없습니다. 이 전선은 더 버틸 수 없습니다.',
      },
    },
  },
  empire: {
    id: 'empire',
    name: '제국',
    subtitle: '북부 가도의 압력',
    opening: '남쪽 철문 변경은 왕국과, 서쪽 북부 변경은 연맹 풍혈 변경과 맞닿아 있다. 두 국경을 모두 막으면 북부령 본거지가 비게 된다.',
    strategicIdentity: '제국은 두 방향 모두에서 중요한 본거지와 전초가 맞물려 있다. 한쪽의 공세가 성공할수록 반대쪽 방어 배치가 더 중요해진다.',
    victoryLine: '북부의 두 전선이 경쟁국의 본거지까지 이어지며 제국이 전쟁의 중심을 장악했다.',
    defeatLine: '제국은 두 국경의 압력을 끝내 하나의 승리선으로 묶지 못했다.',
    commanders: {
      empire_vanguard_commander: {
        id: 'empire_vanguard_commander',
        name: '발테르',
        role: '제국 선봉군 지휘관',
        oneLine: '북부 변경에서 서부령으로 향하는 공세를 맡는 지휘관.',
        breakthroughLine: '전선이 열렸습니다. 멈출지 더 밀지는 지금 결정해야 합니다.',
        captureLine: '이제 이 길은 우리 것입니다. 다음 국경이 보입니다.',
        withdrawLine: '진격보다 병력을 남기는 편이 낫습니다. 철수합니다.',
        routedLine: '공세는 꺾였습니다. 병력을 건져 다음 기회를 보겠습니다.',
        recoveredLine: '다시 전진할 수는 있습니다. 같은 싸움을 반복할 필요는 없습니다.',
        destroyedLine: '퇴로가 막혔습니다. 선봉군은 더 이상 돌아오지 못합니다.',
      },
      empire_guard_commander: {
        id: 'empire_guard_commander',
        name: '이리나',
        role: '제국 수비군 지휘관',
        oneLine: '철문 변경과 북부령을 잇는 남부 방어와 반격을 책임지는 지휘관.',
        breakthroughLine: '첫 선은 넘었습니다. 성급하게 두 번째를 밟지는 않겠습니다.',
        captureLine: '거점은 넘어왔습니다. 이제 지켜낼 수 있어야 의미가 있습니다.',
        withdrawLine: '전선을 닫겠습니다. 돌아갈 길이 있을 때 빠져야 합니다.',
        routedLine: '방어선이 무너졌습니다. 생존 병력을 뒤로 빼겠습니다.',
        recoveredLine: '재편은 끝났습니다. 숫자는 줄었지만 선택지는 돌아왔습니다.',
        destroyedLine: '후퇴선까지 잃었습니다. 이 부대는 전장에서 사라집니다.',
      },
    },
  },
  league: {
    id: 'league',
    name: '연맹',
    subtitle: '두 전쟁 사이의 자유',
    opening: '동쪽 서부 변경은 왕국 서문 변경을, 북쪽 풍혈 변경은 제국 북부 변경을 바라본다. 두 전선을 모두 지키면 서부령 본거지가 비게 된다.',
    strategicIdentity: '연맹은 두 rival의 전선 변화를 가장 빠르게 기회로 바꿀 수 있지만, 한쪽에 힘을 실으면 다른 쪽이 곧바로 노출된다.',
    victoryLine: '두 전쟁 사이의 틈이 경쟁국 본거지까지 이어지며 연맹의 우위를 확정했다.',
    defeatLine: '연맹은 여러 틈을 보았지만 다른 세력이 먼저 두 경쟁국의 중심을 장악했다.',
    commanders: {
      league_vanguard_commander: {
        id: 'league_vanguard_commander',
        name: '카엘',
        role: '연맹 선봉군 지휘관',
        oneLine: '서부 변경에서 왕도령을 압박하는 기동 전선 지휘관.',
        breakthroughLine: '틈은 잡았습니다. 다른 두 세력이 움직이기 전에 판단해야 합니다.',
        captureLine: '기회가 영토가 됐습니다. 이제 다른 전선을 보죠.',
        withdrawLine: '여기에 묶이는 건 손해입니다. 길을 비우겠습니다.',
        routedLine: '잡은 틈이 닫혔습니다. 남은 병력부터 빼겠습니다.',
        recoveredLine: '다시 움직입니다. 이번에는 다른 틈을 볼 수도 있습니다.',
        destroyedLine: '빠져나갈 길이 없습니다. 이 기동군은 여기서 끝입니다.',
      },
      league_guard_commander: {
        id: 'league_guard_commander',
        name: '세라',
        role: '연맹 수비군 지휘관',
        oneLine: '풍혈 변경과 서부령을 잇는 북부 방어선을 맡는 지휘관.',
        breakthroughLine: '발판은 생겼지만 반대편도 움직입니다. 깊게 갈지는 따로 봐야 합니다.',
        captureLine: '영지는 얻었습니다. 이제 양쪽 국경을 다시 계산해야 합니다.',
        withdrawLine: '전선을 접겠습니다. 남은 병력이 다음 선택을 만듭니다.',
        routedLine: '한쪽 선이 무너졌습니다. 남은 병력은 지켜야 합니다.',
        recoveredLine: '대열을 다시 갖췄습니다. 이제 어느 국경에 쓸지 결정해야 합니다.',
        destroyedLine: '퇴로가 사라졌습니다. 이 부대는 더 이상 전선에 없습니다.',
      },
    },
  },
};

export const TERRITORY_PRESENTATION_CONTENT: Record<TerritoryId, TerritoryPresentationContent> = {
  kingdom_home: {
    id: 'kingdom_home',
    shortRole: '왕국 본거지',
    geography: '동쪽 브란 변경과 서쪽 서문 변경 사이에 놓인 왕국의 핵심 영지.',
    stakes: '왕실 성채까지 밀리면 왕국의 영토 절반이 한 전선에서 무너진다.',
    frontAdvanceLine: '버들여울을 넘은 군세가 왕실 성채를 바라본다.',
    captureLine: '왕실 성채의 깃발이 바뀌며 왕도령의 소유권이 넘어갔다.',
  },
  kingdom_frontier: {
    id: 'kingdom_frontier',
    shortRole: '왕국 동부 전초',
    geography: '왕도령과 북부령 사이를 잇는 브란의 변경 지대.',
    stakes: '북부령 공세의 출발점이면서 왕도령으로 이어지는 완충지다.',
    frontAdvanceLine: '브란 남부의 방어선이 흔들리며 왕도령으로 가는 길이 열린다.',
    captureLine: '브란 남부 전초가 넘어가며 변경의 주인이 바뀌었다.',
  },
  kingdom_league_frontier: {
    id: 'kingdom_league_frontier',
    shortRole: '왕국 서부 전초',
    geography: '왕도령과 연맹 서부 변경 사이의 산길과 서문 보루를 묶은 국경 지대.',
    stakes: '이곳을 비우면 연맹이 왕도령까지 한 번의 전진으로 압박할 수 있다.',
    frontAdvanceLine: '서문 보루가 흔들리며 왕도령 서쪽 접근로가 열렸다.',
    captureLine: '서문 변경의 깃발이 바뀌며 왕국 서부 국경이 무너졌다.',
  },
  empire_home: {
    id: 'empire_home',
    shortRole: '제국 본거지',
    geography: '남쪽 철문 변경과 서쪽 북부 변경을 잇는 제국의 핵심 북부 거점.',
    stakes: '두 단계 방어선이 무너지면 왕국이 제국 중심부에 발판을 만든다.',
    frontAdvanceLine: '북부 가도가 뚫리고 제국 전진기지가 다음 방어선으로 남는다.',
    captureLine: '제국 전진기지가 함락되며 북부령의 소유권이 넘어갔다.',
  },
  empire_frontier: {
    id: 'empire_frontier',
    shortRole: '제국 서부 전초',
    geography: '북부령과 서부령을 잇는 나루와 가도의 전초 지대.',
    stakes: '연맹과의 전쟁이 시작되는 동시에 북부령 후방을 지탱한다.',
    frontAdvanceLine: '브란 나루의 전초가 밀리며 북부 변경의 통제선이 흔들린다.',
    captureLine: '브란 나루가 넘어가며 북부 변경의 소유권이 바뀌었다.',
  },
  empire_kingdom_frontier: {
    id: 'empire_kingdom_frontier',
    shortRole: '제국 남부 전초',
    geography: '브란 변경에서 제국 북부령으로 이어지는 철문 보루 중심의 국경 지대.',
    stakes: '왕국이 이곳을 장악하면 제국 본거지의 첫 방어선까지 직접 압박할 수 있다.',
    frontAdvanceLine: '철문 보루가 밀리며 북부령으로 이어지는 가도가 노출됐다.',
    captureLine: '철문 변경이 넘어가며 제국 남부 국경의 완충선이 사라졌다.',
  },
  league_home: {
    id: 'league_home',
    shortRole: '연맹 본거지',
    geography: '동쪽 서부 변경과 북쪽 풍혈 변경 사이에 놓인 자유연맹의 중심 영지.',
    stakes: '제국이 성채까지 밀어붙이면 연맹은 왕국 방향 전선까지 압박받는다.',
    frontAdvanceLine: '서부 여울이 뚫리고 자유연맹 성채가 마지막 방어선으로 남는다.',
    captureLine: '자유연맹 성채의 깃발이 바뀌며 서부령이 넘어갔다.',
  },
  league_frontier: {
    id: 'league_frontier',
    shortRole: '연맹 동부 전초',
    geography: '서부령과 왕도령을 연결하는 돌십자로 중심의 변경 지대.',
    stakes: '왕도령을 직접 압박할 수 있는 대신 연맹 본거지와의 연결도 얇다.',
    frontAdvanceLine: '돌십자로의 전초가 흔들리며 왕도령과 서부령 사이의 길이 열린다.',
    captureLine: '돌십자로가 넘어가며 서부 변경의 소유권이 바뀌었다.',
  },
  league_empire_frontier: {
    id: 'league_empire_frontier',
    shortRole: '연맹 북부 전초',
    geography: '북부 변경과 연맹 본거지를 잇는 풍혈 고개와 보루의 국경 지대.',
    stakes: '제국이 이 고개를 넘으면 연맹 본거지의 북쪽 방어선이 바로 노출된다.',
    frontAdvanceLine: '풍혈 보루가 흔들리며 연맹 본거지 북쪽 길이 열렸다.',
    captureLine: '풍혈 변경이 넘어가며 연맹 북부 국경의 주인이 바뀌었다.',
  },
};

export const THREE_BANNERS_PRESENTATION_CONTENT: ScenarioPresentationContent = {
  factions: FACTION_PRESENTATION_CONTENT,
  territories: TERRITORY_PRESENTATION_CONTENT,
};

export const SUNKEN_THREE_GATES_PRESENTATION_CONTENT: ScenarioPresentationContent = {
  factions: {
    kingdom: {
      id: 'kingdom',
      name: '백맥왕국',
      subtitle: '낮은 마력권을 지키는 피난로',
      opening: '회백문과 흑수문은 모두 백맥성으로 이어진다. 한 관문을 밀어도 다른 관문이 뚫리면 왕국의 피난로는 완성되지 않는다.',
      strategicIdentity: '백맥왕국은 두 지하 통로를 동시에 안전하게 확보해야 한다. 공세의 성공보다 반대편 관문을 비우는 대가가 더 중요하다.',
      victoryLine: '두 관문이 모두 백맥의 통제 아래 놓이며 피난로가 하나의 방어망으로 이어졌다.',
      defeatLine: '두 통로를 하나의 안전망으로 묶지 못한 채 다른 세력이 관문권을 먼저 장악했다.',
      commanders: {
        kingdom_vanguard_commander: {
          id: 'kingdom_vanguard_commander',
          name: '세린 바르카',
          role: '회백문 선봉 지휘관',
          oneLine: '회백 서벽에서 옛 조사 동료 이벨이 지키는 동벽을 바라보는 전선 지휘관.',
          breakthroughLine: '회백문 안쪽에 발판을 만들었습니다. 이제 밀지, 다른 문을 볼지 정해야 합니다.',
          captureLine: '회백의 맞은편 벽까지 확보했습니다. 아직 다른 관문이 남았습니다.',
          withdrawLine: '문턱을 버리고 돌아갑니다. 반대편 길까지 잃을 수는 없습니다.',
          routedLine: '회백 전열이 무너졌습니다. 서벽으로 돌아가 통로부터 지키겠습니다.',
          recoveredLine: '대열을 다시 세웠습니다. 어느 관문에 다시 쓸지는 별개 문제입니다.',
          destroyedLine: '회백문에서 퇴로를 잃었습니다. 이 선봉은 더 돌아오지 못합니다.',
        },
        kingdom_guard_commander: {
          id: 'kingdom_guard_commander',
          name: '로웬 하르트',
          role: '흑수문 수비 지휘관',
          oneLine: '흑수 남안과 백맥성 사이의 피난 통로를 책임지는 수비 지휘관.',
          breakthroughLine: '흑수 북안까지 들어왔습니다. 백맥성 뒤가 비지 않았는지 먼저 봐야 합니다.',
          captureLine: '흑수 통로는 열렸습니다. 이제 이 길을 지켜낼 병력이 필요합니다.',
          withdrawLine: '남안으로 돌아갑니다. 통로를 잃지 않는 것이 먼저입니다.',
          routedLine: '흑수 전열이 깨졌습니다. 남은 병력을 피난로 쪽으로 빼겠습니다.',
          recoveredLine: '다시 움직일 수 있습니다. 이번에는 통로 전체를 보고 결정하겠습니다.',
          destroyedLine: '흑수에서 퇴로가 끊겼습니다. 이 수비대는 여기서 끝입니다.',
        },
      },
    },
    empire: {
      id: 'empire',
      name: '심층복원령',
      subtitle: '기록성과 두 고대 접근로',
      opening: '회백문은 백맥과, 청동문은 자유연맹과 맞닿아 있다. 어느 쪽을 열어도 기록성으로 이어지는 다른 접근로가 동시에 약해진다.',
      strategicIdentity: '심층복원령은 고대 시설 접근권을 통제하려 하지만 두 관문을 동시에 봉쇄할 병력은 없다. 하나를 해석하는 동안 다른 하나가 전쟁로가 된다.',
      victoryLine: '회백문과 청동문이 모두 복원령의 관리 아래 놓이며 기록성의 두 접근로가 연결됐다.',
      defeatLine: '두 접근로의 통제권이 갈라지며 복원령은 관문권의 주도권을 잃었다.',
      commanders: {
        empire_vanguard_commander: {
          id: 'empire_vanguard_commander',
          name: '카시르 렌',
          role: '청동문 선봉 지휘관',
          oneLine: '청동 북단에서 공개된 조사기록의 책임을 타린에게 묻는 공세 지휘관.',
          breakthroughLine: '청동문 안에 들어왔습니다. 기록을 되찾으려면 한 번 더 밀어야 합니다.',
          captureLine: '남단까지 확보했습니다. 이 접근로는 이제 복원령이 관리합니다.',
          withdrawLine: '기록보다 병력을 잃는 쪽이 더 큰 손해입니다. 북단으로 돌아갑니다.',
          routedLine: '청동 공세가 꺾였습니다. 남은 인원을 기록성 쪽으로 돌리겠습니다.',
          recoveredLine: '다시 움직일 수 있습니다. 같은 길을 다시 고집할 필요는 없습니다.',
          destroyedLine: '청동문에서 퇴로를 잃었습니다. 조사대의 군세는 여기서 끝입니다.',
        },
        empire_guard_commander: {
          id: 'empire_guard_commander',
          name: '이벨 라우',
          role: '회백문 수비 지휘관',
          oneLine: '회백 동벽을 지키며 과거 조사대 동료 세린과 다시 마주한 수비 지휘관.',
          breakthroughLine: '서벽까지 진전했습니다. 과거의 판단과 지금의 전선은 따로 봐야 합니다.',
          captureLine: '회백문을 통제했습니다. 이제 기록성으로 이어지는 길을 닫을 수 있습니다.',
          withdrawLine: '동벽으로 물러납니다. 이 문을 완전히 잃지는 않겠습니다.',
          routedLine: '회백 방어선이 무너졌습니다. 기록성 앞에서 다시 막겠습니다.',
          recoveredLine: '대열을 정비했습니다. 다음 선택은 과거가 아니라 현재 판도로 결정합니다.',
          destroyedLine: '회백문에서 철수로를 잃었습니다. 이 수비대는 더 이상 없습니다.',
        },
      },
    },
    league: {
      id: 'league',
      name: '삼문자유연맹',
      subtitle: '자유항의 두 통행로',
      opening: '청동문과 흑수문은 자유항의 생존과 자치에 직결된다. 한 강국을 막기 위해 다른 강국에게 길을 넘겨주면 자유는 오래가지 않는다.',
      strategicIdentity: '삼문자유연맹은 두 관문의 통행권을 외부 직할에서 떼어내야 한다. 한쪽의 기회를 잡을수록 다른 쪽 독립이 위협받는다.',
      victoryLine: '청동문과 흑수문의 양 통행로가 연맹 통제 아래 놓이며 자유항의 자치권이 굳어졌다.',
      defeatLine: '한쪽 관문에 매달린 사이 다른 통행로의 주도권을 잃고 자유항의 선택지가 줄었다.',
      commanders: {
        league_vanguard_commander: {
          id: 'league_vanguard_commander',
          name: '타린 노아',
          role: '청동문 선봉 지휘관',
          oneLine: '청동 남단에서 조사기록 공개를 둘러싸고 카시르와 대립하는 기동 지휘관.',
          breakthroughLine: '북단에 발판을 잡았습니다. 복원령이 반응하기 전에 다음 수를 정해야 합니다.',
          captureLine: '청동문 통행권을 확보했습니다. 이제 흑수 쪽을 비워둔 대가를 봐야 합니다.',
          withdrawLine: '이 문에 묶이지 않겠습니다. 자유항의 다른 길이 더 중요할 수 있습니다.',
          routedLine: '청동 전선이 닫혔습니다. 살아남은 병력으로 다른 길을 보겠습니다.',
          recoveredLine: '다시 움직일 수 있습니다. 기회는 한 관문에만 있지 않습니다.',
          destroyedLine: '청동문에서 빠져나오지 못했습니다. 이 기동군은 여기서 끝입니다.',
        },
        league_guard_commander: {
          id: 'league_guard_commander',
          name: '메이라 셀',
          role: '흑수문 수비 지휘관',
          oneLine: '흑수 북안에서 과거 피난 행렬의 기억을 안고 남안을 지켜보는 수비 지휘관.',
          breakthroughLine: '남안까지 들어왔습니다. 자유항으로 돌아갈 길도 함께 계산해야 합니다.',
          captureLine: '흑수문을 확보했습니다. 통행권은 얻었지만 청동문은 여전히 열려 있습니다.',
          withdrawLine: '북안으로 돌아갑니다. 자유항과의 연결을 끊을 수는 없습니다.',
          routedLine: '흑수 방어선이 무너졌습니다. 남은 병력을 자유항으로 빼겠습니다.',
          recoveredLine: '대열을 다시 세웠습니다. 이번에는 두 관문을 함께 보겠습니다.',
          destroyedLine: '흑수에서 퇴로가 사라졌습니다. 이 수비대는 여기서 끝입니다.',
        },
      },
    },
  },
  territories: {
    kingdom_home: {
      id: 'kingdom_home',
      shortRole: '백맥 본거지',
      geography: '회백 서벽과 흑수 남안을 잇는 낮은 마력권의 피난 거점.',
      stakes: '두 관문 중 하나가 무너지면 피난민과 보급이 같은 길에 몰린다.',
      frontAdvanceLine: '외곽 피난선이 흔들리며 백맥성의 낮은 마력권 안쪽까지 전선이 들어왔다.',
      captureLine: '백맥성의 깃발이 바뀌며 왕국 피난망의 중심이 넘어갔다.',
    },
    kingdom_frontier: {
      id: 'kingdom_frontier',
      shortRole: '회백문 서측',
      geography: '붕괴한 암반벽과 보루가 회백문 서쪽 통로를 좁히는 국경 지대.',
      stakes: '동벽까지 잃으면 회백문 전체가 상대 통제 아래 놓인다.',
      frontAdvanceLine: '회백 서벽의 첫 방벽이 밀리며 문 안쪽에 적 발판이 생겼다.',
      captureLine: '회백 서벽의 통제권이 넘어가며 백맥 쪽 문턱이 열렸다.',
    },
    kingdom_league_frontier: {
      id: 'kingdom_league_frontier',
      shortRole: '흑수문 남측',
      geography: '침강수로와 남안 보루가 백맥성으로 향하는 물길을 막는 국경 지대.',
      stakes: '북안과 함께 빼앗기면 흑수문 통행로 전체가 상대에게 넘어간다.',
      frontAdvanceLine: '남안 보루가 밀리며 흑수문 안쪽에 적 전선이 생겼다.',
      captureLine: '흑수 남안이 넘어가며 백맥성 서쪽 통로의 주인이 바뀌었다.',
    },
    empire_home: {
      id: 'empire_home',
      shortRole: '복원령 본거지',
      geography: '회백 동벽과 청동 북단 사이에서 고대 기록과 복원 작업을 통제하는 기록성.',
      stakes: '두 접근로가 동시에 열리면 복원령의 조사·봉인 체계가 전선에 직접 노출된다.',
      frontAdvanceLine: '기록성 외곽 봉인선이 흔들리며 고대 시설 접근로가 전장으로 바뀌었다.',
      captureLine: '기록성이 함락되며 복원령의 조사 중심이 다른 세력 손에 넘어갔다.',
    },
    empire_frontier: {
      id: 'empire_frontier',
      shortRole: '청동문 북측',
      geography: '청동 방벽과 오래된 기록권문이 남단 통로를 내려다보는 북측 관문 지대.',
      stakes: '남단까지 잃으면 청동문 전체의 관리권이 연맹 쪽으로 기운다.',
      frontAdvanceLine: '청동 북단 첫 방벽이 밀리며 복원령의 접근로에 적 발판이 생겼다.',
      captureLine: '청동 북단이 넘어가며 기록성 남쪽 접근로의 주인이 바뀌었다.',
    },
    empire_kingdom_frontier: {
      id: 'empire_kingdom_frontier',
      shortRole: '회백문 동측',
      geography: '단층 감시소와 동문 보루가 회백문 깊은 통로를 통제하는 복원령 국경.',
      stakes: '서벽과 함께 장악되면 회백문 전체가 하나의 세력 통제로 묶인다.',
      frontAdvanceLine: '회백 동벽이 흔들리며 기록성으로 이어지는 길에 적 발판이 생겼다.',
      captureLine: '회백 동벽이 넘어가며 복원령의 서쪽 접근권이 끊겼다.',
    },
    league_home: {
      id: 'league_home',
      shortRole: '연맹 본거지',
      geography: '청동 남단과 흑수 북안을 잇는 지하 수운과 교역의 중심 자유항.',
      stakes: '두 통행로 중 하나라도 외부 직할로 굳어지면 자유항의 자치와 교역 선택지가 줄어든다.',
      frontAdvanceLine: '자유항 외곽 수문선이 흔들리며 항구 자체가 전선에 노출됐다.',
      captureLine: '자유항의 통제권이 넘어가며 연맹의 자치 중심이 무너졌다.',
    },
    league_frontier: {
      id: 'league_frontier',
      shortRole: '흑수문 북측',
      geography: '검은 나루와 북안 수문이 침강수로를 따라 남안과 마주 보는 국경.',
      stakes: '남안까지 한 세력이 차지하면 흑수문 전체 통행권이 그쪽으로 넘어간다.',
      frontAdvanceLine: '흑수 북안이 밀리며 자유항으로 향하는 수로에 적 발판이 생겼다.',
      captureLine: '흑수 북안의 통제권이 넘어가며 자유항 서쪽 길이 흔들렸다.',
    },
    league_empire_frontier: {
      id: 'league_empire_frontier',
      shortRole: '청동문 남측',
      geography: '남단 석교와 수문이 청동 북단의 방벽과 맞서는 연맹 국경.',
      stakes: '북단까지 확보하면 자유항과 기록성 사이의 청동문 통행권을 연맹이 쥔다.',
      frontAdvanceLine: '청동 남단의 첫 선이 밀리며 자유항 쪽 문턱에 적 발판이 생겼다.',
      captureLine: '청동 남단이 넘어가며 자유항 북쪽 통행로가 상대 통제 아래 놓였다.',
    },
  },
};

export function presentationContentForScenario(
  scenarioId: ScenarioPresentationContentId,
): ScenarioPresentationContent {
  switch (scenarioId) {
    case 'three_banners_border_war':
    case 'three_banners_budget_one_experiment':
    case 'broken_balance':
      return THREE_BANNERS_PRESENTATION_CONTENT;
    case 'sunken_three_gates_candidate':
      return SUNKEN_THREE_GATES_PRESENTATION_CONTENT;
  }
  throw new Error(`unknown ScenarioPresentationContentId: ${String(scenarioId)}`);
}

export const CONTROL_POINT_KIND_COPY = {
  fort: { label: '전초', attackVerb: '돌파', defenseVerb: '저지' },
  castle: { label: '성채', attackVerb: '공략', defenseVerb: '수성' },
} as const;

export const CAMPAIGN_COPY = {
  victory: '승리 조건은 시나리오마다 다르다. 대표전은 두 경쟁 세력의 본거지를 모두 장악해야 끝난다.',
  frontCommitment: 'Home 첫 돌파는 완전 점령이 아니다. 공격군은 적 영지 안에 전선을 만들고, 다음 행동에서 계속 공략하거나 철수할 수 있다.',
  incompleteIntel: '적 병력은 마지막 관측 정보다. CURRENT / RECENT / STALE은 관측 시점을 말할 뿐 현재 진실을 보장하지 않는다.',
  threeFactionPressure: '한 세력과 싸우는 동안 다른 세력도 독립적으로 움직인다. 한쪽 국경의 전진은 반대쪽 국경의 위험을 함께 바꾼다.',
} as const;

export const STRATEGIC_EVENT_PRESENTATION_CONTENT = {
  BORDER_INTEL: {
    title: '국경 첩보',
    line: '접경 지역의 보고가 들어와 그 영지의 적 배치를 다시 확인했다.',
  },
  FRONT_OPPORTUNITY: {
    title: '전선 기회 포착',
    line: '직전 전투의 흔적을 바탕으로 현재 전선의 적 배치를 다시 확인했다.',
  },
} as const;

export const CAMPAIGN_MOMENT_CONTENT = {
  playerAtThree: {
    title: '승리권 진입',
    line: '세 번째 영지를 확보했다. 이제 한 곳만 더 넘어오면 전쟁이 즉시 끝난다.',
  },
  rivalAtThree: {
    title: '상대 승리 임박',
    line: '상대 세력이 세 번째 영지를 확보했다. 다음 영지 하나가 넘어가면 즉시 승리한다.',
  },
  homeBreached: {
    title: '본거지 방어선 돌파',
    line: '본거지의 첫 방어선이 뚫렸다. 적 공격군이 영지 안에 발판을 만들었다.',
  },
  homeLost: {
    title: '본거지 상실',
    line: '본거지의 소유권을 잃었다. 남은 영토와 부대로 전선을 다시 만들어야 한다.',
  },
  twoFrontPressure: {
    title: '양면 침공',
    line: '서로 다른 두 영지에 적 activeFront가 동시에 서 있다. 두 전선이 같은 지휘 자원을 요구한다.',
  },
  oneTerritoryLeft: {
    title: '마지막 영지',
    line: '보유 영지가 하나만 남았다. 다음 영지 상실은 단순 후퇴가 아니라 캠페인의 끝으로 이어질 수 있다.',
  },
} as const;
