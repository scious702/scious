// Scripted 4-Drill + Free-Finish Playable Combat Tutorial for Grand Battle.
// Teaches the 3-way counter triangle (🛡 > 🐎 > 🏹 > 🛡) and Command Momentum (Space hold)
// through live hands-on combat before handing full real-time control to the player.
import {
  DEPLOY_COST,
  type DeployCardId,
  type GrandBattle,
  type GrandPhase,
} from './grand-battle.ts';

export type CombatTutorialStepId =
  | 'standoff'
  | 'counter_cav'
  | 'pierce_shield'
  | 'overrun_archer'
  | 'hold_momentum'
  | 'free_finish'
  | 'complete';

export interface CombatTutorialGuide {
  stepIndex: number;
  totalDrills: number;
  kicker: string;
  title: string;
  line: string;
  hint: string;
  requiredAction?: DeployCardId | 'none' | 'start';
}

export interface CombatTutorialState {
  step: CombatTutorialStepId;
  coachName: string;
  coachRole: string;
  coachPortraitSrc?: string;
  fromCampaign: boolean;
  drillsCompleted: number;
}

export const COMBAT_TUTORIAL_GUIDES: Record<CombatTutorialStepId, CombatTutorialGuide> = {
  standoff: {
    stepIndex: 0,
    totalDrills: 4,
    kicker: '개전 프롤로그 · 내부 반란 진압',
    title: '즉위 직후 내부 반란 발생!',
    line: '주군, 변경의 불만 세력이 내부 반란을 일으켰습니다! 반란군을 직접 토벌하며 야전 지휘(3각 상성과 지휘 기세)를 익히십시오. 아래 「⚔ 전투 개시!」를 누르십시오.',
    hint: '단축키 Space 또는 버튼 클릭으로 진압전을 시작합니다.',
    requiredAction: 'start',
  },
  counter_cav: {
    stepIndex: 1,
    totalDrills: 4,
    kicker: '반란 진압 1 / 4 · 보병 > 기병',
    title: '방패벽으로 반란군 기병 돌격 격퇴',
    line: '반란군 기병대가 돌격해 옵니다! 지금 「🛡 보병 투입」으로 방패벽을 올리면 기병 돌격을 정면으로 박살 내고 반란군의 기세까지 꺾을 수 있습니다.',
    hint: '추천 행동: 🛡 보병 투입 (단축키 1)',
    requiredAction: 'infantry',
  },
  pierce_shield: {
    stepIndex: 2,
    totalDrills: 4,
    kicker: '반란 진압 2 / 4 · 궁병 > 보병',
    title: '관통 사격으로 반란군 방패벽 파쇄',
    line: '반란군이 보병 방패벽을 세우려 합니다! 여기에 기병을 넣으면 오히려 아군이 격퇴당합니다. 「🏹 궁병 투입」으로 밀집한 방패벽을 꿰뚫으십시오.',
    hint: '추천 행동: 🏹 궁병 투입 (단축키 2)',
    requiredAction: 'archer',
  },
  overrun_archer: {
    stepIndex: 3,
    totalDrills: 4,
    kicker: '반란 진압 3 / 4 · 기병 > 궁병',
    title: '기병 돌격으로 반란군 궁병 후열 유린',
    line: '반란군 방패벽이 무너지고 궁병대가 노출되었습니다! 지금 「🐎 기병 돌격」을 꽂아 후열을 짓밟고 반란군 전선을 크게 밀어붙이십시오.',
    hint: '추천 행동: 🐎 기병 돌격 (단축키 3)',
    requiredAction: 'cavalry',
  },
  hold_momentum: {
    stepIndex: 4,
    totalDrills: 4,
    kicker: '반란 진압 4 / 4 · 지휘 기세 관리',
    title: '전선 유지로 지휘 기세 비축',
    line: '지휘 기세가 바닥나면 반격에 무방비해집니다. 무작정 연타하지 말고 「⚔ 전선 유지」로 기세 +14를 모아 마무리 공세를 준비하십시오.',
    hint: '추천 행동: ⚔ 전선 유지 (단축키 Space)',
    requiredAction: 'none',
  },
  free_finish: {
    stepIndex: 4,
    totalDrills: 4,
    kicker: '반란 진압 마무리 · 자유 지휘',
    title: '선공으로 몰아치고, 경고 전조를 받아치십시오!',
    line: '4가지 핵심 전술을 모두 익혔습니다! 기세가 차면 먼저 선공해 초탄 이득을 챙기고, 적 돌격 경고가 뜰 때 카드로 받아쳐 반란군을 끝내십시오.',
    hint: '기세를 100으로 놀리면 주도권을 뺏깁니다 · 적 전조가 뜨면 상성 카드로 즉시 대응!',
  },
  complete: {
    stepIndex: 4,
    totalDrills: 4,
    kicker: '내부 반란 진압 완료',
    title: '군권 장악 · 서부 정복 개시',
    line: '내부 반란군을 완벽히 진압했습니다! 앞으로 점령지도 제대로 다스리지 않으면 이처럼 반란이 일어나니, 민심 관리(잔치·구호·주둔)를 잊지 마십시오.',
    hint: '이제 전략 시뮬레이션 지도로 이동해 서부 패권 전쟁을 시작합니다.',
  },
};

export const createCombatTutorialState = (opts: {
  coachName?: string;
  coachRole?: string;
  coachPortraitSrc?: string;
  fromCampaign?: boolean;
} = {}): CombatTutorialState => ({
  step: 'standoff',
  coachName: opts.coachName ?? '교관 카렌',
  coachRole: opts.coachRole ?? '선봉 지휘관',
  ...(opts.coachPortraitSrc ? { coachPortraitSrc: opts.coachPortraitSrc } : {}),
  fromCampaign: Boolean(opts.fromCampaign),
  drillsCompleted: 0,
});

export const isScriptedDrillStep = (step: CombatTutorialStepId): boolean =>
  step === 'counter_cav' || step === 'pierce_shield' || step === 'overrun_archer' || step === 'hold_momentum';

/** Sets initial pacing right when the player presses Start Charge in tutorial mode. */
export const onTutorialChargeStart = (b: GrandBattle, tut: CombatTutorialState): void => {
  tut.step = 'counter_cav';
  tut.drillsCompleted = 0;
  b.nextDecisionSec = 2.0;
  // Suppress random live enemy plays until the 4 guided drills finish.
  b.enemyNextLiveSec = 999;
};

/** Checks whether a player deploy/hold input is allowed during the current tutorial step. */
export const isTutorialActionAllowed = (
  tut: CombatTutorialState | null,
  phase: GrandPhase,
  action: DeployCardId | 'none',
): boolean => {
  if (!tut) return true;
  if (tut.step === 'free_finish' || tut.step === 'complete') return true;
  if (!isScriptedDrillStep(tut.step)) return false;
  // During the 4 scripted drills, wait for the guided decision pause so momentum isn't spent early.
  if (phase === 'clash') return false;
  if (phase !== 'decision') return false;
  return COMBAT_TUTORIAL_GUIDES[tut.step].requiredAction === action;
};

/** Stages deterministic enemy & momentum setup right as a scripted drill decision opens. */
export const prepareTutorialDecision = (b: GrandBattle, tut: CombatTutorialState): void => {
  if (!isScriptedDrillStep(tut.step)) return;

  const guide = COMBAT_TUTORIAL_GUIDES[tut.step];

  if (tut.step === 'counter_cav') {
    b.pendingEnemyDeploy = 'cavalry';
    b.enemyCmd = Math.max(b.enemyCmd, DEPLOY_COST.cavalry + 10);
    b.enemyRestockAt.cavalry = 0;
    b.enemyShieldUntil = -1;
    b.playerCmd = Math.max(b.playerCmd, DEPLOY_COST.infantry + 15);
    b.playerRestockAt.infantry = 0;
    b.playerShieldUntil = -1;
  } else if (tut.step === 'pierce_shield') {
    b.pendingEnemyDeploy = 'infantry';
    b.enemyCmd = Math.max(b.enemyCmd, DEPLOY_COST.infantry + 10);
    b.enemyRestockAt.infantry = 0;
    b.enemyShieldUntil = -1;
    b.playerCmd = Math.max(b.playerCmd, DEPLOY_COST.archer + 15);
    b.playerRestockAt.archer = 0;
  } else if (tut.step === 'overrun_archer') {
    b.pendingEnemyDeploy = 'archer';
    b.enemyCmd = Math.max(b.enemyCmd, DEPLOY_COST.archer + 10);
    b.enemyRestockAt.archer = 0;
    b.enemyShieldUntil = -1;
    b.playerCmd = Math.max(b.playerCmd, DEPLOY_COST.cavalry + 10);
    b.playerRestockAt.cavalry = 0;
  } else if (tut.step === 'hold_momentum') {
    b.pendingEnemyDeploy = 'none';
    b.playerCmd = 36; // Below minimum card cost (45) to show why holding matters
    b.enemyCmd = 40;
  }

  b.chatter = [
    {
      speaker: tut.coachName,
      role: guide.kicker,
      text: guide.line,
      tone: tut.step === 'hold_momentum' ? 'urgent' : 'warn',
    },
  ];
};

/** Advances the combat tutorial state right after the player commits a drill decision. */
export const advanceTutorialAfterDecision = (
  b: GrandBattle,
  tut: CombatTutorialState,
  action: DeployCardId | 'none',
): void => {
  if (!isScriptedDrillStep(tut.step)) return;
  const expected = COMBAT_TUTORIAL_GUIDES[tut.step].requiredAction;
  if (action !== expected) return;

  if (tut.step === 'counter_cav') {
    tut.step = 'pierce_shield';
    tut.drillsCompleted = 1;
    b.nextDecisionSec = b.clashSec + 4.4;
    b.enemyNextLiveSec = 999;
  } else if (tut.step === 'pierce_shield') {
    tut.step = 'overrun_archer';
    tut.drillsCompleted = 2;
    b.nextDecisionSec = b.clashSec + 4.4;
    b.enemyNextLiveSec = 999;
  } else if (tut.step === 'overrun_archer') {
    tut.step = 'hold_momentum';
    tut.drillsCompleted = 3;
    b.nextDecisionSec = b.clashSec + 4.2;
    b.enemyNextLiveSec = 999;
  } else if (tut.step === 'hold_momentum') {
    tut.step = 'free_finish';
    tut.drillsCompleted = 4;
    // Hand over real-time control with healthy momentum for a decisive, satisfying finish!
    b.playerCmd = Math.max(b.playerCmd, 62);
    b.playerRestockAt = { infantry: 0, archer: 0, cavalry: 0 };
    b.enemyCmd = Math.min(b.enemyCmd, 32);
    b.nextDecisionSec = b.clashSec + 7.5;
    b.enemyNextLiveSec = b.clashSec + 3.8;
  }
};

/**
 * Keeps the opening rebellion tutorial battle both educational and 100% winnable:
 * - During the 4 scripted drills, prevents premature battle end so every counter/momentum lesson plays out.
 * - Throughout the entire tutorial, prevents player defeat by rallying royal reinforcements and capping enemy push.
 */
export const guardTutorialGuaranteedWin = (b: GrandBattle, tut: CombatTutorialState | null): void => {
  if (!tut) return;
  const minPlayerMen = Math.ceil(b.playerMax * 0.36);
  if (b.playerMen < minPlayerMen) {
    b.playerMen = Math.ceil(b.playerMax * 0.42);
    b.playerCmd = Math.max(b.playerCmd, 60);
    b.front = Math.max(b.front, -12);
    b.liveBanner = '⚑ 근위 증원 합류! 반란군의 공세가 꺾였습니다!';
    b.liveBannerTone = 'good';
    b.liveBannerUntil = b.clashSec + 2.4;
  }
  if (b.front < -48) {
    b.front = -48;
  }

  if (isScriptedDrillStep(tut.step)) {
    // Keep rebels standing & pause stall/live telegraphs until all 4 tactical drills have been taught.
    b.playerStallSec = 0;
    b.enemyTelegraph = null;
    const minDrillEnemy = Math.ceil(b.enemyMax * 0.28);
    if (b.enemyMen < minDrillEnemy) b.enemyMen = minDrillEnemy;
    if (b.front > 68) b.front = 68;
  } else if (tut.step === 'free_finish') {
    // Rebelling irregulars steadily lose cohesion once their core tactics are broken.
    b.enemyCmd = Math.min(b.enemyCmd, 58);
  }
};
