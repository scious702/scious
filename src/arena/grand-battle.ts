// Simple, Intuitive 3-Unit Deployment & Staying-Power Battle Engine
// Designed for a grand strategy campaign: zero spreadsheet clutter, fast pace.
// - Basic Infantry (보병): high staying power; deploying reinforces the line & raises a brief Shield Wall that repels Cavalry!
// - Archers (궁병): low staying power (limited arrows); rains arrows from the rear, then quickly retreats to restock when out of ammo!
// - Cavalry (기병): high-risk charge across the battlefield; massive damage if unblocked, but breaks & routs immediately if stopped by Infantry Shield Wall!
import { COMMANDERS, ENEMY_PRESETS, type Commander } from './roster.ts';

export type GrandPhase = 'split_standoff' | 'charge' | 'clash' | 'decision' | 'reveal' | 'cutin' | 'result';
export type DeployCardId = 'infantry' | 'archer' | 'cavalry';
export const DEPLOY_CARDS: DeployCardId[] = ['infantry', 'archer', 'cavalry'];

export interface DeployCardMeta {
  id: DeployCardId;
  name: string;
  glyph: string;
  role: string;
  stamina: string;
  cutinLine: string;
  color: string;
}

export const DEPLOY_META: Record<DeployCardId, DeployCardMeta> = {
  infantry: {
    id: 'infantry',
    name: '보병 투입',
    glyph: '🛡',
    role: '전선 유지 · 기병 저지',
    stamina: '유지력 높음',
    cutinLine: '방패를 올려라! 한 걸음도 물러서지 마라!',
    color: '#4f92e0',
  },
  archer: {
    id: 'archer',
    name: '궁병 투입',
    glyph: '🏹',
    role: '화살 지원 · 소진 시 이탈',
    stamina: '유지력 낮음',
    cutinLine: '화살을 쏟아부어라! 떨어지면 즉시 빠져라!',
    color: '#57b87a',
  },
  cavalry: {
    id: 'cavalry',
    name: '기병 돌격',
    glyph: '🐎',
    role: '전장 돌파 · 막히면 패퇴',
    stamina: '돌격 기세',
    cutinLine: '전군 돌격! 적진을 단숨에 가로지른다!',
    color: '#e05a4f',
  },
};

export interface GrandFormation {
  staffId: string;
}

export const defaultGrandFormation = (): GrandFormation => ({
  staffId: 'erin',
});

export interface AdvisorChatter {
  speaker: string;
  role: string;
  text: string;
  tone: 'info' | 'warn' | 'urgent';
}

export interface DecisionOutcome {
  playerDeploy: DeployCardId | 'none';
  enemyDeploy: DeployCardId | 'none';
  cavalryBlocked: 'player' | 'enemy' | null;
  cutinType: DeployCardId | null;
  cutinSide: 'player' | 'enemy' | null;
  cutinSpeaker: string;
  cutinLine: string;
  headline: string;
}

export interface GrandBattleOptions {
  playerName?: string;
  enemyName?: string;
  playerMen?: number;
  enemyMen?: number;
  /** Holding-ground / veteran staying-power bonus (e.g. 0.15 = +15% effective combat power). */
  playerBonus?: number;
  enemyBonus?: number;
  roster?: Commander[];
  forceCommanderName?: string;
}

export interface GrandBattle {
  seed: number;
  rng: number;
  presetId: string;
  playerName: string;
  enemyName: string;
  forceCommanderName: string;
  scouted: boolean;
  formation: GrandFormation;
  roster: Record<string, Commander>;

  /** Tug-of-war frontline: -100 (enemy wins) .. 0 (center) .. +100 (player wins). */
  front: number;
  initialPlayerMen: number;
  initialEnemyMen: number;
  playerBonus: number;
  enemyBonus: number;
  playerMax: number;
  playerMen: number;
  enemyMax: number;
  enemyMen: number;

  clashSec: number;
  nextDecisionSec: number;
  decisionCount: number;

  /** Staying-power timers (seconds of clashSec until each active support fades/retreats). */
  playerShieldUntil: number;
  enemyShieldUntil: number;
  playerArchersUntil: number;
  enemyArchersUntil: number;
  playerCavalryState: 'none' | 'charging' | 'routed';
  playerCavalryUntil: number;
  enemyCavalryState: 'none' | 'charging' | 'routed';
  enemyCavalryUntil: number;

  /** Simple restock cooldown: decisionCount when a card becomes available again (0 = ready). */
  playerRestockAt: Record<DeployCardId, number>;
  enemyRestockAt: Record<DeployCardId, number>;

  pendingEnemyDeploy: DeployCardId | 'none';
  chatter: AdvisorChatter[];
  lastOutcome: DecisionOutcome | null;
  winner: 'player' | 'enemy' | 'draw' | null;
  winReason: string;
}

const nextRand = (b: { rng: number }): number => {
  b.rng = (b.rng + 0x6d2b79f5) | 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const enemyPreferenceText = (presetId: string): string => {
  if (presetId === 'steadfast') return '보병 방패벽 위주 · 기병을 받아치는 수비형';
  if (presetId === 'aggressive') return '기병 돌격 선호 · 공격적으로 밀어붙임';
  return '궁병 견제 후 기병 돌격 노리는 기동형';
};

export const createGrandBattle = (
  seed: number,
  formation: GrandFormation,
  presetId: string,
  scouted = true,
  options: GrandBattleOptions = {},
): GrandBattle => {
  const preset = ENEMY_PRESETS.find(p => p.id === presetId) ?? ENEMY_PRESETS[0];
  const rosterList = options.roster && options.roster.length > 0 ? options.roster : COMMANDERS;
  const roster = Object.fromEntries(rosterList.map(c => [c.id, c]));
  const pMen = Math.max(100, Math.round(options.playerMen ?? 2000));
  const eMen = Math.max(100, Math.round(options.enemyMen ?? 2050));
  return {
    seed,
    rng: (seed * 6151 + 29) | 0,
    presetId: preset.id,
    playerName: options.playerName ?? '아군',
    enemyName: options.enemyName ?? preset.name,
    forceCommanderName: options.forceCommanderName ?? '카렌',
    scouted,
    formation: { ...formation },
    roster,
    front: 0,
    initialPlayerMen: pMen,
    initialEnemyMen: eMen,
    playerBonus: options.playerBonus ?? 0,
    enemyBonus: options.enemyBonus ?? 0,
    playerMax: pMen,
    playerMen: pMen,
    enemyMax: eMen,
    enemyMen: eMen,
    clashSec: 0,
    nextDecisionSec: 5.5,
    decisionCount: 0,
    playerShieldUntil: -1,
    enemyShieldUntil: -1,
    playerArchersUntil: -1,
    enemyArchersUntil: -1,
    playerCavalryState: 'none',
    playerCavalryUntil: -1,
    enemyCavalryState: 'none',
    enemyCavalryUntil: -1,
    playerRestockAt: { infantry: 0, archer: 0, cavalry: 0 },
    enemyRestockAt: { infantry: 0, archer: 0, cavalry: 0 },
    pendingEnemyDeploy: 'none',
    chatter: [],
    lastOutcome: null,
    winner: null,
    winReason: '',
  };
};

/** Scale card impact proportionally to battle size (1.0 at ~2000 men). */
const scaleOf = (men: number): number => clamp(men / 2000, 0.35, 2.2);

/** Computes realistic campaign casualty rates (0.05..0.55) from a finished GrandBattle. */
export const grandBattleLossRates = (b: GrandBattle): { playerLossRate: number; enemyLossRate: number } => {
  const pLost = Math.max(0, b.playerMax - b.playerMen);
  const eLost = Math.max(0, b.enemyMax - b.enemyMen);
  const pRoutPenalty = b.winner === 'enemy' ? 0.1 : 0;
  const eRoutPenalty = b.winner === 'player' ? 0.1 : 0;
  const playerLossRate = Math.round(clamp(pLost / Math.max(1, b.playerMax) * 0.6 + pRoutPenalty, 0.05, 0.55) * 1000) / 1000;
  const enemyLossRate = Math.round(clamp(eLost / Math.max(1, b.enemyMax) * 0.6 + eRoutPenalty, 0.05, 0.55) * 1000) / 1000;
  return { playerLossRate, enemyLossRate };
};

export const isCardReady = (b: GrandBattle, side: 'player' | 'enemy', id: DeployCardId): boolean => {
  const map = side === 'player' ? b.playerRestockAt : b.enemyRestockAt;
  return b.clashSec >= map[id];
};

export const cardCooldownRemaining = (b: GrandBattle, side: 'player' | 'enemy', id: DeployCardId): number => {
  const map = side === 'player' ? b.playerRestockAt : b.enemyRestockAt;
  return Math.max(0, Math.ceil(map[id] - b.clashSec));
};

const COOLDOWN_SEC: Record<DeployCardId, number> = {
  infantry: 8.5,
  archer: 9.5,
  cavalry: 11.0,
};

/** Player strikes FIRST anytime during live clash without waiting for the enemy! */
export const deployPlayerNow = (b: GrandBattle, cardId: DeployCardId): DecisionOutcome | null => {
  if (!isCardReady(b, 'player', cardId)) return null;
  b.playerRestockAt[cardId] = b.clashSec + COOLDOWN_SEC[cardId];

  const pScale = scaleOf(b.initialPlayerMen);
  const eScale = scaleOf(b.initialEnemyMen);
  const eShieldUp = b.clashSec < b.enemyShieldUntil;
  let cavalryBlocked: 'player' | 'enemy' | null = null;

  if (cardId === 'infantry') {
    const add = Math.round(360 * pScale);
    b.playerMen += add;
    b.playerMax += add;
    b.playerShieldUntil = b.clashSec + 6.0;
    b.front = clamp(b.front + 4, -100, 100);
  } else if (cardId === 'archer') {
    b.playerArchersUntil = b.clashSec + 5.8;
  } else if (cardId === 'cavalry') {
    if (eShieldUp) {
      cavalryBlocked = 'player';
      b.playerCavalryState = 'routed';
      b.playerCavalryUntil = b.clashSec + 4.5;
      b.playerMen = Math.max(0, b.playerMen - Math.round(120 * pScale));
      b.front = clamp(b.front - 5, -100, 100);
    } else {
      b.playerCavalryState = 'charging';
      b.playerCavalryUntil = b.clashSec + 5.5;
      b.enemyMen = Math.max(0, b.enemyMen - Math.round(320 * eScale));
      b.enemyArchersUntil = -1;
      b.front = clamp(b.front + 11, -100, 100);
    }
  }

  const cutinType: DeployCardId | null = cardId === 'cavalry' ? null : cardId;
  const out: DecisionOutcome = {
    playerDeploy: cardId,
    enemyDeploy: 'none',
    cavalryBlocked,
    cutinType,
    cutinSide: cutinType ? 'player' : null,
    cutinSpeaker: cutinType ? b.forceCommanderName : '',
    cutinLine: cutinType ? DEPLOY_META[cutinType].cutinLine : '',
    headline:
      cavalryBlocked === 'player'
        ? '💥 적의 보병 방패벽에 아군 기병 돌격이 막혔다! 패퇴!'
        : cardId === 'cavalry'
          ? '🐎 아군 기병 선제 돌격! 적진을 가로지른다!'
          : cardId === 'archer'
            ? '🏹 아군 궁병 선제 투입! 화살 지원 개시!'
            : '🛡 아군 보병 증원 및 방패벽 전개!',
  };
  b.lastOutcome = out;
  return out;
};

/** Opens a Command Decision moment: enemy secretly picks a unit to deploy & advisors speak up! */
export const openDecisionMoment = (b: GrandBattle): void => {
  b.decisionCount += 1;

  const avail = DEPLOY_CARDS.filter(id => isCardReady(b, 'enemy', id));
  let enemyPick: DeployCardId | 'none' = 'none';
  if (avail.length > 0 && nextRand(b) < 0.82) {
    // Personality-based enemy deployment preference
    const order: DeployCardId[] =
      b.presetId === 'steadfast' ? ['infantry', 'archer', 'cavalry']
        : b.presetId === 'aggressive' ? ['cavalry', 'infantry', 'archer']
          : ['archer', 'cavalry', 'infantry'];
    if (nextRand(b) < 0.72) {
      enemyPick = order.find(id => avail.includes(id)) ?? avail[0];
    } else {
      enemyPick = avail[Math.floor(nextRand(b) * avail.length) % avail.length];
    }
  }
  b.pendingEnemyDeploy = enemyPick;

  const staff = b.roster[b.formation.staffId];
  const lines: AdvisorChatter[] = [];

  if (staff) {
    const perceptive = staff.tags.includes('perceptive');
    const aggressive = staff.tags.includes('aggressive');
    const cautious = staff.tags.includes('cautious') || staff.tags.includes('steadfast');
    let acc = perceptive ? 0.78 : cautious ? 0.66 : 0.54;
    if (b.scouted) acc = Math.min(0.92, acc + 0.14);

    const roll = nextRand(b);
    let guessed: DeployCardId | 'none' = enemyPick;
    if (roll >= acc) {
      const others = DEPLOY_CARDS.filter(c => c !== enemyPick);
      guessed = others[Math.floor(nextRand(b) * others.length) % others.length];
    }

    const traitRole = perceptive ? '참모 · 통찰' : aggressive ? '참모 · 맹공' : cautious ? '참모 · 신중' : '참모';

    if (guessed === 'cavalry') {
      const text = aggressive
        ? '적이 기병을 빼려는 모양입니다! 보병 방패벽으로 받아친 뒤 바로 맞돌격으로 밟아 버립시다!'
        : cautious
          ? '적 후방에서 말발굽 소리가 들립니다. 무리하지 말고 보병 방패벽부터 세워 돌격을 막는 편이 안전합니다.'
          : '적 기병대가 측면을 노리는 기색입니다. 지금 보병 방패벽을 올리면 기세를 단번에 꺾을 수 있습니다.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'warn' });
    } else if (guessed === 'infantry') {
      const text = aggressive
        ? '적이 보병 방패벽을 세우려 합니다! 기병은 막히니 궁병으로 깎아놓고 빈틈에 박살냅시다!'
        : cautious
          ? '적이 보병을 보강하며 방패벽을 굳히려 합니다. 지금 기병을 넣으면 패퇴할 위험이 크니 궁병 견제가 낫겠습니다.'
          : '적 보병 증원 기색입니다. 기병 돌격은 피하시고 궁병이나 보병 맞대응을 고려해 보십시오.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'warn' });
    } else if (guessed === 'archer') {
      const text = aggressive
        ? '적 궁병대가 고개를 내밀었습니다! 지금 당장 기병으로 덮쳐서 활 쏠 틈도 없이 쓸어버립시다!'
        : cautious
          ? '적 궁병대가 뒤편에 자리 잡으려 합니다. 기병으로 끊을 기회이긴 합니다만, 적 방패벽 함정일 수도 있으니 살피십시오.'
          : '적 궁병대 전개 조짐입니다. 방패벽이 비어 있다면 기병 돌격으로 단숨에 흩뜨릴 좋은 타이밍입니다.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'info' });
    } else {
      const text = aggressive
        ? '적이 눈치만 보고 있습니다! 기다릴 필요 있습니까? 지금 원하는 병사를 밀어 넣어 판을 흔듭시다!'
        : cautious
          ? '적의 큰 움직임은 아직 보이지 않습니다. 아군 보병 유지력을 보며 천천히 다음 수를 고르셔도 됩니다.'
          : '적이 별다른 증원 없이 전선만 유지하려는 듯합니다. 지금 선제 투입으로 주도권을 쥘 수 있습니다.';
      lines.push({ speaker: staff.name, role: traitRole, text, tone: 'info' });
    }
  } else {
    lines.push({
      speaker: '전령',
      role: '보고',
      text: '적 진영이 움직이고 있습니다! 참모가 없어 어느 병사를 투입할지는 알 수 없습니다. 명령을 내려주십시오.',
      tone: 'warn',
    });
  }

  // Living vanguard status chatter
  if (b.front < -15) {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열',
      text: '보병들이 밀리고 있습니다! 보병을 더 밀어 넣어 전선을 굳히든가, 한 방으로 흐름을 끊어야 합니다!',
      tone: 'urgent',
    });
  } else if (b.front > 15) {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열',
      text: '우리 보병이 잘 버티고 있습니다! 지금 궁병이나 기병을 투입하면 적 전선을 무너뜨릴 수 있습니다!',
      tone: 'info',
    });
  } else {
    lines.push({
      speaker: b.forceCommanderName,
      role: '전열',
      text: '기본 보병들이 중앙에서 팽팽하게 버티는 중입니다. 궁병은 화살이 금방 떨어지고 기병은 막히면 패퇴하니 타이밍을 잘 보십시오.',
      tone: 'info',
    });
  }

  b.chatter = lines;
};

/** Commits the player's unit deployment against the enemy's hidden deployment! */
export const commitGrandDecision = (
  b: GrandBattle,
  playerDeploy: DeployCardId | 'none',
): DecisionOutcome => {
  const pPick: DeployCardId | 'none' =
    playerDeploy !== 'none' && isCardReady(b, 'player', playerDeploy) ? playerDeploy : 'none';
  const ePick = b.pendingEnemyDeploy;

  // Put used cards on time-based restock cooldown
  if (pPick !== 'none') b.playerRestockAt[pPick] = b.clashSec + COOLDOWN_SEC[pPick];
  if (ePick !== 'none') b.enemyRestockAt[ePick] = b.clashSec + COOLDOWN_SEC[ePick];

  const pScale = scaleOf(b.initialPlayerMen);
  const eScale = scaleOf(b.initialEnemyMen);

  // Check if either side raised Infantry Shield Wall!
  const pShieldUp = pPick === 'infantry' || b.clashSec < b.playerShieldUntil;
  const eShieldUp = ePick === 'infantry' || b.clashSec < b.enemyShieldUntil;

  // Apply Infantry deployments (High staying power + 6s Shield Wall!)
  if (pPick === 'infantry') {
    const add = Math.round(360 * pScale);
    b.playerMen += add;
    b.playerMax += add;
    b.playerShieldUntil = b.clashSec + 6.0;
    b.front = clamp(b.front + 4, -100, 100);
  }
  if (ePick === 'infantry') {
    const add = Math.round(360 * eScale);
    b.enemyMen += add;
    b.enemyMax += add;
    b.enemyShieldUntil = b.clashSec + 6.0;
    b.front = clamp(b.front - 4, -100, 100);
  }

  // Apply Archer deployments (Low staying power: 5.8s arrow volley, then retreats!)
  if (pPick === 'archer') {
    b.playerArchersUntil = b.clashSec + 5.8;
  }
  if (ePick === 'archer') {
    b.enemyArchersUntil = b.clashSec + 5.8;
  }

  // Apply Cavalry deployments (Succeeds for massive damage OR gets blocked & routs!)
  let cavalryBlocked: 'player' | 'enemy' | null = null;

  if (pPick === 'cavalry') {
    if (eShieldUp) {
      // Blocked by enemy infantry shield wall -> momentum shatters & cavalry routs!
      cavalryBlocked = 'player';
      b.playerCavalryState = 'routed';
      b.playerCavalryUntil = b.clashSec + 4.5;
      b.playerMen = Math.max(0, b.playerMen - Math.round(120 * pScale));
      b.front = clamp(b.front - 5, -100, 100);
    } else {
      // Successful charge across the battlefield! Massive damage & wipes enemy archers!
      b.playerCavalryState = 'charging';
      b.playerCavalryUntil = b.clashSec + 5.5;
      b.enemyMen = Math.max(0, b.enemyMen - Math.round(320 * eScale));
      b.enemyArchersUntil = -1; // scatters enemy archers!
      b.front = clamp(b.front + 11, -100, 100);
    }
  }

  if (ePick === 'cavalry') {
    if (pShieldUp) {
      cavalryBlocked = 'enemy';
      b.enemyCavalryState = 'routed';
      b.enemyCavalryUntil = b.clashSec + 4.5;
      b.enemyMen = Math.max(0, b.enemyMen - Math.round(120 * eScale));
      b.front = clamp(b.front + 5, -100, 100);
    } else {
      b.enemyCavalryState = 'charging';
      b.enemyCavalryUntil = b.clashSec + 5.5;
      b.playerMen = Math.max(0, b.playerMen - Math.round(300 * pScale));
      b.playerArchersUntil = -1;
      b.front = clamp(b.front - 10, -100, 100);
    }
  }

  // Pick spotlight cut-in (skip cut-in if player deployed cavalry so camera immediately tracks cavalry charge from edge!)
  let cutinType: DeployCardId | null = null;
  let cutinSide: 'player' | 'enemy' | null = null;
  if (pPick === 'infantry' || pPick === 'archer') {
    cutinType = pPick;
    cutinSide = 'player';
  } else if (pPick === 'none' && ePick !== 'none') {
    cutinType = ePick;
    cutinSide = 'enemy';
  }

  const cutinSpeaker = cutinSide === 'player' ? b.forceCommanderName : cutinSide === 'enemy' ? `${b.enemyName} 지휘관` : '';
  const cutinLine = cutinType ? DEPLOY_META[cutinType].cutinLine : '';

  const headline =
    cavalryBlocked === 'enemy'
      ? '🛡 보병 방패벽이 적 기병 돌격을 정면으로 막아냈다! 적 기병 패퇴!'
      : cavalryBlocked === 'player'
        ? '💥 적의 보병 방패벽에 아군 기병 돌격이 막혔다! 기세가 꺾여 패퇴!'
        : pPick === 'cavalry'
          ? '🐎 아군 기병 돌격 성공! 전장을 가로지르며 적진을 박살낸다!'
          : pPick === 'archer'
            ? '🏹 궁병대 투입! 화살이 떨어지기 전에 적 전열을 쏟아부어라!'
            : pPick === 'infantry'
              ? '🛡 보병 증원 투입! 전열 유지력이 높아지고 방패벽을 세운다!'
              : ePick !== 'none'
                ? `적이 「${DEPLOY_META[ePick].name}」을(를) 투입했다!`
                : '추가 투입 없이 기본 보병들이 전선을 유지하며 싸운다!';

  b.nextDecisionSec = b.clashSec + 8.5;

  const out: DecisionOutcome = {
    playerDeploy: pPick,
    enemyDeploy: ePick,
    cavalryBlocked,
    cutinType,
    cutinSide,
    cutinSpeaker,
    cutinLine,
    headline,
  };
  b.lastOutcome = out;
  return out;
};

/** Continuous melee step: basic infantry holds the line while active archers shoot & expire. */
export const stepGrandClash = (b: GrandBattle, dt: number): 'continue' | 'decision' | 'ended' => {
  b.clashSec += dt;

  if (b.clashSec >= b.playerCavalryUntil) b.playerCavalryState = 'none';
  if (b.clashSec >= b.enemyCavalryUntil) b.enemyCavalryState = 'none';

  let pPow = b.playerMen * (1 + b.playerBonus);
  let ePow = b.enemyMen * (1 + b.enemyBonus);

  if (b.clashSec < b.playerShieldUntil) pPow *= 1.18;
  if (b.clashSec < b.enemyShieldUntil) ePow *= 1.18;
  if (b.clashSec < b.playerArchersUntil) pPow *= 1.24;
  if (b.clashSec < b.enemyArchersUntil) ePow *= 1.22;
  if (b.playerCavalryState === 'charging') pPow *= 1.3;
  if (b.enemyCavalryState === 'charging') ePow *= 1.28;

  const ratio = pPow / Math.max(1, ePow);
  const pScale = scaleOf(b.initialPlayerMen);
  const eScale = scaleOf(b.initialEnemyMen);
  const pArrowChip = b.clashSec < b.playerArchersUntil ? 26 * eScale : 0;
  const eArrowChip = b.clashSec < b.enemyArchersUntil ? 24 * pScale : 0;

  b.enemyMen = Math.max(0, b.enemyMen - Math.round(((26 + 18 * ratio) * eScale + pArrowChip) * dt));
  b.playerMen = Math.max(0, b.playerMen - Math.round(((26 + 18 / Math.max(0.35, ratio)) * pScale + eArrowChip) * dt));

  const push = clamp((ratio - 1) * 6.5, -4, 4) * dt;
  b.front = clamp(b.front + push, -100, 100);

  if (b.front >= 98 || b.enemyMen <= b.enemyMax * 0.16) {
    b.winner = 'player';
    b.winReason = '적 전선을 완전히 무너뜨리고 승리했습니다!';
    return 'ended';
  }
  if (b.front <= -98 || b.playerMen <= b.playerMax * 0.16) {
    b.winner = 'enemy';
    b.winReason = '아군 보병 전선이 무너져 후퇴했습니다.';
    return 'ended';
  }

  if (b.clashSec >= b.nextDecisionSec) {
    openDecisionMoment(b);
    return 'decision';
  }
  return 'continue';
};
