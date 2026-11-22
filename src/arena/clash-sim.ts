// 3-Lane Round-Based Mass-Battle Engine (Spectral Force + Unicorn Overlord + Slay the Spire).
// Pure and deterministic: no DOM access. Each battle plays out over up to 5
// decisive rounds ("합"): simultaneous RPS card reveal -> pixel cut-in ->
// mass army-vs-army frontline collision across Top (좌익), Mid (중앙), Bot (우익).
import {
  ALL_CARD_IDS,
  AXIS_ICON,
  AXIS_NAME,
  COUNTER_AXIS,
  MAX_CARD_PLAYS,
  TACTIC_CARDS,
  beatsAxis,
  enemyHabitOf,
  type CardId,
  type TacticAxis,
} from './cards.ts';
import {
  COMMANDERS,
  ENEMY_PRESETS,
  KIND_NAME,
  type Commander,
  type Tag,
  type UnitKind,
} from './roster.ts';
import { MATCHUP, TERRAINS, terrainById, type Terrain } from './sim.ts';

export type LaneKey = 'top' | 'mid' | 'bot';
export const LANE_KEYS: LaneKey[] = ['top', 'mid', 'bot'];
export const LANE_LABEL: Record<LaneKey, string> = { top: '좌익 (상단)', mid: '중앙 (중단)', bot: '우익 (하단)' };
export const LANE_SHORT: Record<LaneKey, string> = { top: '좌익', mid: '중앙', bot: '우익' };

export type ReserveRule = 'weakest' | 'center' | 'counter';
export const RESERVE_RULES: Record<ReserveRule, { name: string; desc: string }> = {
  weakest: { name: '위기 전선 자동 증원', desc: '가장 밀리는 전선에 예비대가 자동으로 합류' },
  center: { name: '중앙 돌파 집중 지원', desc: '2합 시작 시 중앙 전선에 예비대 전원 투입' },
  counter: { name: '상성 우위 쐐기 투입', desc: '아군이 유리한 전선에 합류해 빠르게 돌파' },
};

export type RoundCardChoice = CardId | 'none';

export interface LaneUnit {
  lane: LaneKey;
  kind: UnitKind;
  maxMen: number;
  men: number;
  morale: number;
  veteran: boolean;
  commanderId: string | null;
  commanderName: string | null;
  tags: Tag[];
}

export interface LaneSetup {
  lane: LaneKey;
  kind: UnitKind;
  men: number;
  veteran: boolean;
  commanderId: string;
}

export interface ClashPlan {
  lanes: LaneSetup[];
  staffId: string;
  reserveKind: UnitKind;
  reserveMen: number;
  reserveRule: ReserveRule;
}

export const defaultClashPlan = (): ClashPlan => ({
  lanes: [
    { lane: 'top', kind: 'infantry', men: 750, veteran: false, commanderId: 'brita' },
    { lane: 'mid', kind: 'infantry', men: 1000, veteran: true, commanderId: 'karen' },
    { lane: 'bot', kind: 'spear', men: 750, veteran: false, commanderId: 'mira' },
  ],
  staffId: 'erin',
  reserveKind: 'cavalry',
  reserveMen: 500,
  reserveRule: 'weakest',
});

export interface AdvisorBriefing {
  speaker: string;
  predictedAxis: TacticAxis | null;
  predictedLane: LaneKey;
  text: string;
}

export interface LaneClashOutcome {
  lane: LaneKey;
  playerLoss: number;
  enemyLoss: number;
  pushDelta: number; // positive = player pushed right, negative = enemy pushed left
  newFront: number; // -100 (enemy broke through) .. +100 (player broke through)
  winner: 'player' | 'enemy' | 'draw';
  note: string;
  reserveJoined?: 'player' | 'enemy';
}

export interface RoundOutcome {
  round: number;
  playerCard: RoundCardChoice;
  playerLane: LaneKey;
  enemyCard: RoundCardChoice;
  enemyLane: LaneKey;
  rpsResult: 'player_break' | 'enemy_break' | 'even' | 'player_only' | 'enemy_only' | 'none';
  cutinCard: CardId | null;
  cutinSide: 'player' | 'enemy' | null;
  cutinSpeaker: string;
  cutinLine: string;
  lanes: Record<LaneKey, LaneClashOutcome>;
  headline: string;
}

export interface ClashBattle {
  seed: number;
  rng: number;
  presetId: string;
  enemyName: string;
  terrain: Terrain;
  scouted: boolean;
  round: number;
  maxRounds: number;
  roster: Record<string, Commander>;
  staffId: string;
  player: Record<LaneKey, LaneUnit>;
  enemy: Record<LaneKey, LaneUnit>;
  /** Frontline position per lane: -100 (enemy breakthrough) .. 0 (center) .. +100 (player breakthrough). */
  front: Record<LaneKey, number>;
  playerReserve: { kind: UnitKind; men: number; rule: ReserveRule; deployed: boolean };
  enemyReserve: { kind: UnitKind; men: number; deployed: boolean };
  playerUsed: CardId[];
  playerPlaysLeft: number;
  enemyHand: CardId[];
  enemyUsed: CardId[];
  enemyPlaysLeft: number;
  revealedEnemyAxes: TacticAxis[];
  /** Hidden enemy plan for the current round (never exposed to UI before reveal). */
  pendingEnemy: { card: RoundCardChoice; lane: LaneKey };
  /** Fallible advisor briefing for the current round. */
  briefing: AdvisorBriefing;
  lastOutcome: RoundOutcome | null;
  history: RoundOutcome[];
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

export const matchupLabel = (mine: UnitKind, theirs: UnitKind): { text: string; tone: 'good' | 'bad' | 'even' } => {
  const ratio = MATCHUP[mine][theirs] / MATCHUP[theirs][mine];
  if (ratio >= 1.2) return { text: '상성 유리 ▲', tone: 'good' };
  if (ratio <= 0.82) return { text: '상성 불리 ▼', tone: 'bad' };
  return { text: '호각 ―', tone: 'even' };
};

const chooseEnemyRoundMove = (b: ClashBattle): { card: RoundCardChoice; lane: LaneKey } => {
  const liveLanes = LANE_KEYS.filter(l => b.enemy[l].men > 0 && b.player[l].men > 0 && Math.abs(b.front[l]) < 100);
  const lanePool = liveLanes.length ? liveLanes : LANE_KEYS;

  // Pick a contested or threatened lane
  const lane = lanePool
    .map(l => ({ l, score: (b.front[l] > 20 ? 3 : 1) + (b.enemy[l].men / Math.max(1, b.player[l].men)) + nextRand(b) }))
    .sort((p, q) => q.score - p.score)[0].l;

  const avail = b.enemyHand.filter(c => !b.enemyUsed.includes(c));
  if (avail.length === 0 || b.enemyPlaysLeft <= 0) return { card: 'none', lane };

  // Save a card sometimes in early rounds for mind-games (35% save on round 1-2 if plenty of rounds left).
  const roundsLeft = b.maxRounds - b.round + 1;
  if (roundsLeft > b.enemyPlaysLeft && nextRand(b) < 0.3) {
    return { card: 'none', lane };
  }

  // Prefer enemy general's habit (75%) or surprise feint (25%)
  const habit = enemyHabitOf(b.presetId);
  if (nextRand(b) < 0.75) {
    for (const ax of habit.preferred) {
      const c = avail.find(id => TACTIC_CARDS[id].axis === ax);
      if (c) return { card: c, lane };
    }
  }
  const pick = avail[Math.floor(nextRand(b) * avail.length) % avail.length];
  return { card: pick, lane };
};

const buildAdvisorBriefing = (b: ClashBattle): AdvisorBriefing => {
  const staff = b.roster[b.staffId] ?? b.roster[b.player.mid.commanderId ?? ''];
  const trueCard = b.pendingEnemy.card;
  const trueLane = b.pendingEnemy.lane;

  if (!staff) {
    return {
      speaker: '전령 보고',
      predictedAxis: null,
      predictedLane: trueLane,
      text: `${LANE_SHORT[trueLane]} 전선 쪽 적 병력이 움직입니다만, 참모가 없어 의도를 읽지 못했습니다. 판단은 사령관님의 몫입니다.`,
    };
  }

  const perceptive = staff.tags.includes('perceptive');
  const cautious = staff.tags.includes('cautious') || staff.tags.includes('steadfast');
  const aggressive = staff.tags.includes('aggressive') || staff.tags.includes('mobile');

  let accuracy = perceptive ? 0.8 : cautious ? 0.64 : aggressive ? 0.54 : 0.6;
  if (b.scouted) accuracy = Math.min(0.88, accuracy + 0.08);

  const roll = nextRand(b);
  const axes: TacticAxis[] = ['assault', 'phalanx', 'skirmish'];
  const laneGuess: LaneKey = nextRand(b) < accuracy ? trueLane : LANE_KEYS[Math.floor(nextRand(b) * 3) % 3];

  if (trueCard === 'none') {
    if (roll < accuracy) {
      return {
        speaker: `${staff.name}(참모)`,
        predictedAxis: null,
        predictedLane: laneGuess,
        text: `이번 합에는 적 지휘관이 패를 아끼고 일반 교전으로 나올 기색이 짙습니다. 물론 속임수일 수도 있으니, 패를 쓰실지 아끼실지는 사령관님께서 결정해 주십시오.`,
      };
    }
    // False alarm!
    const fakeAx = axes[Math.floor(nextRand(b) * 3) % 3];
    return {
      speaker: `${staff.name}(참모)`,
      predictedAxis: fakeAx,
      predictedLane: laneGuess,
      text: `${LANE_SHORT[laneGuess]} 쪽 적 진영이 들썩입니다. 제 눈에는 ${AXIS_ICON[fakeAx]} ${AXIS_NAME[fakeAx]} 전조처럼 보입니다만 장담은 어렵습니다. 판단은 사령관님께 맡깁니다.`,
    };
  }

  const actualAxis = (TACTIC_CARDS[trueCard].axis === 'rally' ? 'phalanx' : TACTIC_CARDS[trueCard].axis) as TacticAxis;
  let guessedAxis: TacticAxis;
  if (roll < accuracy) {
    guessedAxis = actualAxis;
  } else {
    const others = axes.filter(x => x !== actualAxis);
    guessedAxis = others[Math.floor(nextRand(b) * others.length) % others.length];
  }

  const counter = COUNTER_AXIS[guessedAxis];
  const gText = `${AXIS_ICON[guessedAxis]} ${AXIS_NAME[guessedAxis]}`;
  const cText = `${AXIS_ICON[counter]} ${AXIS_NAME[counter]}`;

  const text = perceptive
    ? `${LANE_SHORT[laneGuess]} 쪽 적 대열이 심상치 않습니다. 제 짐작엔 ${gText}을 준비하는 듯합니다만, 빗나갈 수도 있습니다. ${cText}로 맞받아치실지 결정은 사령관님의 몫입니다.`
    : cautious
      ? `${LANE_SHORT[laneGuess]} 전선에서 불온한 기운이 감지됩니다. ${gText}일 가능성이 있어 보입니다만 확신은 어렵습니다. 대비 여부는 직접 정해 주십시오.`
      : `${LANE_SHORT[laneGuess]} 쪽 적이 움직입니다! ${gText} 같은데… 틀릴 수도 있겠지요. ${cText}로 꺾을지, 그냥 정면으로 밀지 명령만 내리십시오!`;

  return {
    speaker: `${staff.name}(참모)`,
    predictedAxis: guessedAxis,
    predictedLane: laneGuess,
    text,
  };
};

export const analyzeClashCard = (
  b: ClashBattle,
  choice: RoundCardChoice,
  lane: LaneKey,
): { speaker: string; text: string; tone: 'good' | 'warn' | 'neutral' } => {
  const speaker = b.briefing.speaker;
  const p = b.player[lane];
  const e = b.enemy[lane];

  if (choice === 'none') {
    return {
      speaker,
      text: `패를 아끼고 기본 병종 상성(${KIND_NAME[p.kind]} vs ${KIND_NAME[e.kind]})으로 붙습니다. 적이 큰 패를 꺼내면 밀릴 수 있으나, 다음 합에 패 우위를 쥐게 됩니다.`,
      tone: 'neutral',
    };
  }

  const card = TACTIC_CARDS[choice];
  if (choice === 'rally_cry') {
    return {
      speaker,
      text: `${LANE_SHORT[lane]} 전선의 사기를 끌어올리고 피해를 크게 줄입니다. 상성 싸움을 피하고 전선을 버티는 안전한 수입니다만, 결정은 사령관님의 몫입니다.`,
      tone: 'good',
    };
  }

  const myAxis = card.axis as TacticAxis;
  const pred = b.briefing.predictedAxis;
  if (pred) {
    if (beatsAxis(myAxis, pred)) {
      return {
        speaker,
        text: `제 예측(${AXIS_ICON[pred]} ${AXIS_NAME[pred]})이 적중한다면 「${card.name}」으로 적의 전술을 산산조각(상성 역전!)낼 수 있습니다. 물론 예측이 빗나갈 여지도 염두에 두십시오.`,
        tone: 'good',
      };
    }
    if (beatsAxis(pred, myAxis)) {
      return {
        speaker,
        text: `주의하십시오. 적이 정말 ${AXIS_ICON[pred]} ${AXIS_NAME[pred]}을 꺼낸다면 「${card.name}」은 역카운터를 맞을 위험이 큽니다. 다만 제 짐작이 틀렸다면 오히려 허를 찌를 수도 있습니다.`,
        tone: 'warn',
      };
    }
  }

  return {
    speaker,
    text: `${LANE_SHORT[lane]} 전선(${KIND_NAME[p.kind]} vs ${KIND_NAME[e.kind]})에 「${card.name}」을 투입합니다. 적 패와 어떻게 맞물릴지는 열어 봐야 압니다. 선택은 사령관님께 맡깁니다.`,
    tone: 'neutral',
  };
};

export const createClashBattle = (
  seed: number,
  plan: ClashPlan,
  presetId: string,
  terrainId: string,
  scouted = true,
): ClashBattle => {
  const preset = ENEMY_PRESETS.find(p => p.id === presetId) ?? ENEMY_PRESETS[0];
  const terrain = terrainById(terrainId);
  const roster = Object.fromEntries(COMMANDERS.map(c => [c.id, c]));

  const makePlayerLane = (s: LaneSetup): LaneUnit => {
    const cmd = roster[s.commanderId];
    return {
      lane: s.lane,
      kind: s.kind,
      maxMen: s.men,
      men: s.men,
      morale: 85,
      veteran: s.veteran,
      commanderId: cmd?.id ?? null,
      commanderName: cmd?.name ?? null,
      tags: cmd?.tags ?? [],
    };
  };

  const enemySlotMap: Record<LaneKey, 'left' | 'center' | 'right'> = { top: 'left', mid: 'center', bot: 'right' };
  const makeEnemyLane = (lane: LaneKey): LaneUnit => {
    const ep = preset.armies.find(a => a.slot === enemySlotMap[lane]) ?? preset.armies[0];
    return {
      lane,
      kind: ep.kind,
      maxMen: ep.men,
      men: ep.men,
      morale: 85,
      veteran: ep.veteran,
      commanderId: null,
      commanderName: null,
      tags: ep.tags,
    };
  };

  const pTop = plan.lanes.find(l => l.lane === 'top')!;
  const pMid = plan.lanes.find(l => l.lane === 'mid')!;
  const pBot = plan.lanes.find(l => l.lane === 'bot')!;

  const enemyFree = preset.armies.find(a => a.slot === 'free1') ?? preset.armies[3];

  const b: ClashBattle = {
    seed,
    rng: (seed * 7919 + 13) | 0,
    presetId: preset.id,
    enemyName: preset.name,
    terrain,
    scouted,
    round: 1,
    maxRounds: 5,
    roster,
    staffId: plan.staffId,
    player: {
      top: makePlayerLane(pTop),
      mid: makePlayerLane(pMid),
      bot: makePlayerLane(pBot),
    },
    enemy: {
      top: makeEnemyLane('top'),
      mid: makeEnemyLane('mid'),
      bot: makeEnemyLane('bot'),
    },
    front: { top: 0, mid: 0, bot: 0 },
    playerReserve: { kind: plan.reserveKind, men: plan.reserveMen, rule: plan.reserveRule, deployed: false },
    enemyReserve: { kind: enemyFree?.kind ?? 'cavalry', men: enemyFree?.men ?? 500, deployed: false },
    playerUsed: [],
    playerPlaysLeft: MAX_CARD_PLAYS,
    enemyHand: [...enemyHabitOf(preset.id).hand],
    enemyUsed: [],
    enemyPlaysLeft: MAX_CARD_PLAYS,
    revealedEnemyAxes: [],
    pendingEnemy: { card: 'none', lane: 'mid' },
    briefing: { speaker: '', predictedAxis: null, predictedLane: 'mid', text: '' },
    lastOutcome: null,
    history: [],
    winner: null,
    winReason: '',
  };

  b.pendingEnemy = chooseEnemyRoundMove(b);
  b.briefing = buildAdvisorBriefing(b);
  return b;
};

/** Resolves one decisive clash round (simultaneous card reveal + 3-lane mass collision). */
export const resolveClashRound = (
  b: ClashBattle,
  playerCard: RoundCardChoice,
  playerLane: LaneKey,
): RoundOutcome => {
  const validPlayerCard: RoundCardChoice =
    playerCard !== 'none' && b.playerPlaysLeft > 0 && !b.playerUsed.includes(playerCard)
      ? playerCard
      : 'none';

  const enemyCard = b.pendingEnemy.card;
  const enemyLane = b.pendingEnemy.lane;

  if (validPlayerCard !== 'none') {
    b.playerUsed.push(validPlayerCard);
    b.playerPlaysLeft -= 1;
  }
  if (enemyCard !== 'none') {
    b.enemyUsed.push(enemyCard);
    b.enemyPlaysLeft -= 1;
    const ax = TACTIC_CARDS[enemyCard].axis;
    if (ax !== 'rally' && !b.revealedEnemyAxes.includes(ax)) b.revealedEnemyAxes.push(ax);
  }

  // 1. Simultaneous RPS Card Clash Verdict
  let rpsResult: RoundOutcome['rpsResult'] = 'none';
  if (validPlayerCard !== 'none' && enemyCard !== 'none') {
    const pAx = TACTIC_CARDS[validPlayerCard].axis;
    const eAx = TACTIC_CARDS[enemyCard].axis;
    if (beatsAxis(pAx, eAx)) rpsResult = 'player_break';
    else if (beatsAxis(eAx, pAx)) rpsResult = 'enemy_break';
    else rpsResult = 'even';
  } else if (validPlayerCard !== 'none') {
    rpsResult = 'player_only';
  } else if (enemyCard !== 'none') {
    rpsResult = 'enemy_only';
  }

  // Pick which cut-in plays (Counter-Break winner wins the spotlight!)
  let cutinCard: CardId | null = null;
  let cutinSide: 'player' | 'enemy' | null = null;
  if (rpsResult === 'player_break' || rpsResult === 'player_only' || rpsResult === 'even') {
    cutinCard = validPlayerCard !== 'none' ? validPlayerCard : null;
    cutinSide = cutinCard ? 'player' : null;
  } else if (rpsResult === 'enemy_break' || rpsResult === 'enemy_only') {
    cutinCard = enemyCard !== 'none' ? enemyCard : null;
    cutinSide = cutinCard ? 'enemy' : null;
  }

  const cutinSpeaker = cutinSide === 'player'
    ? (b.player[playerLane].commanderName ?? LANE_SHORT[playerLane])
    : cutinSide === 'enemy'
      ? `${b.enemyName} 지휘관`
      : '';
  const cutinLine = cutinCard ? TACTIC_CARDS[cutinCard].cutinLine : '';

  // 2. Check Unicorn-Overlord Auto Reserve Deployment!
  let playerReserveLane: LaneKey | null = null;
  if (!b.playerReserve.deployed && b.round >= 2) {
    const rule = b.playerReserve.rule;
    if (rule === 'center') {
      playerReserveLane = 'mid';
    } else if (rule === 'weakest') {
      playerReserveLane = [...LANE_KEYS].sort((x, y) => b.front[x] - b.front[y])[0];
    } else {
      playerReserveLane = [...LANE_KEYS].sort(
        (x, y) => MATCHUP[b.player[y].kind][b.enemy[y].kind] - MATCHUP[b.player[x].kind][b.enemy[x].kind],
      )[0];
    }
    b.playerReserve.deployed = true;
    b.player[playerReserveLane].men += b.playerReserve.men;
    b.player[playerReserveLane].maxMen += b.playerReserve.men;
    b.player[playerReserveLane].morale = Math.min(100, b.player[playerReserveLane].morale + 12);
  }

  let enemyReserveLane: LaneKey | null = null;
  if (!b.enemyReserve.deployed && b.round >= 2) {
    enemyReserveLane = [...LANE_KEYS].sort((x, y) => b.front[y] - b.front[x])[0];
    b.enemyReserve.deployed = true;
    b.enemy[enemyReserveLane].men += b.enemyReserve.men;
    b.enemy[enemyReserveLane].maxMen += b.enemyReserve.men;
  }

  // 3. Resolve All 3 Lanes (Base Soldier RPS + Card Reversal + Terrain + Morale)
  const laneOutcomes = {} as Record<LaneKey, LaneClashOutcome>;

  for (const lane of LANE_KEYS) {
    const p = b.player[lane];
    const e = b.enemy[lane];
    if (p.men <= 0 || e.men <= 0) {
      laneOutcomes[lane] = {
        lane,
        playerLoss: 0,
        enemyLoss: 0,
        pushDelta: 0,
        newFront: b.front[lane],
        winner: p.men > e.men ? 'player' : e.men > p.men ? 'enemy' : 'draw',
        note: p.men <= 0 ? '아군 전선 붕괴' : '적 전선 돌파 완료',
      };
      continue;
    }

    let pPower = p.men * MATCHUP[p.kind][e.kind] * (p.veteran ? 1.15 : 1) * (0.65 + p.morale / 250);
    let ePower = e.men * MATCHUP[e.kind][p.kind] * (e.veteran ? 1.15 : 1) * (0.65 + e.morale / 250);

    // Apply player's active card (unless shattered by enemy_break!)
    let note = matchupLabel(p.kind, e.kind).text;
    const playerCardActive = validPlayerCard !== 'none' && rpsResult !== 'enemy_break';
    const enemyCardActive = enemyCard !== 'none' && rpsResult !== 'player_break';

    if (playerCardActive && lane === playerLane) {
      if (validPlayerCard === 'iron_phalanx') {
        // Reverses cavalry charge & heavy assault!
        if (e.kind === 'cavalry') ePower *= 0.65;
        pPower *= 1.38;
        note = '🔵 철벽 방진 발동!';
      } else if (validPlayerCard === 'wedge_charge') {
        pPower *= 1.42;
        note = '🔴 쐐기 돌파 발동!';
      } else if (validPlayerCard === 'feint_volley') {
        if (e.kind === 'spear') ePower *= 0.65;
        pPower *= 1.38;
        note = '🟢 교란·화살비 발동!';
      } else if (validPlayerCard === 'rally_cry') {
        p.morale = Math.min(100, p.morale + 25);
        pPower *= 1.25;
        ePower *= 0.85;
        note = '★ 전군 분전!';
      }
    }

    if (enemyCardActive && lane === enemyLane) {
      if (enemyCard === 'iron_phalanx') {
        if (p.kind === 'cavalry') pPower *= 0.68;
        ePower *= 1.32;
      } else if (enemyCard === 'wedge_charge') {
        ePower *= 1.36;
      } else if (enemyCard === 'feint_volley') {
        if (p.kind === 'spear') pPower *= 0.68;
        ePower *= 1.32;
      }
    }

    // Counter-Break global momentum shock on the contested focus lane!
    if (rpsResult === 'player_break' && (lane === playerLane || lane === enemyLane)) {
      pPower *= 1.35;
      ePower *= 0.72;
      e.morale = Math.max(10, e.morale - 18);
      note = '⚡ 상성 역전! 적 전술 파괴!';
    } else if (rpsResult === 'enemy_break' && (lane === playerLane || lane === enemyLane)) {
      ePower *= 1.32;
      pPower *= 0.74;
      p.morale = Math.max(10, p.morale - 18);
      note = '💥 역카운터! 아군 전술 파괴!';
    }

    const noise = 0.92 + nextRand(b) * 0.16;
    const ratio = (pPower * noise) / Math.max(1, ePower);

    const enemyLoss = Math.min(e.men, Math.round(e.men * clamp(0.18 * ratio, 0.08, 0.48)));
    const playerLoss = Math.min(p.men, Math.round(p.men * clamp(0.18 / Math.max(0.3, ratio), 0.08, 0.48)));

    e.men = Math.max(0, e.men - enemyLoss);
    p.men = Math.max(0, p.men - playerLoss);

    const pushDelta = Math.round(clamp((ratio - 1) * 48, -42, 42));
    b.front[lane] = clamp(b.front[lane] + pushDelta, -100, 100);

    if (pushDelta >= 6) {
      p.morale = clamp(p.morale + 5, 10, 100);
      e.morale = clamp(e.morale - 10, 10, 100);
    } else if (pushDelta <= -6) {
      e.morale = clamp(e.morale + 5, 10, 100);
      p.morale = clamp(p.morale - 10, 10, 100);
    }

    laneOutcomes[lane] = {
      lane,
      playerLoss,
      enemyLoss,
      pushDelta,
      newFront: b.front[lane],
      winner: pushDelta >= 5 ? 'player' : pushDelta <= -5 ? 'enemy' : 'draw',
      note,
      reserveJoined: playerReserveLane === lane ? 'player' : enemyReserveLane === lane ? 'enemy' : undefined,
    };
  }

  const headline =
    rpsResult === 'player_break'
      ? `⚡ 상성 역전! ${TACTIC_CARDS[validPlayerCard as CardId].name}이(가) 적의 ${TACTIC_CARDS[enemyCard as CardId].name}을(를) 산산조각냈다!`
      : rpsResult === 'enemy_break'
        ? `💥 역카운터! 적의 ${TACTIC_CARDS[enemyCard as CardId].name}에 아군의 ${TACTIC_CARDS[validPlayerCard as CardId].name}이(가) 막혔다!`
        : rpsResult === 'player_only'
          ? `${LANE_SHORT[playerLane]}에 「${TACTIC_CARDS[validPlayerCard as CardId].name}」 투입 — 적은 패를 아꼈다!`
          : rpsResult === 'enemy_only'
            ? `적 지휘관이 ${LANE_SHORT[enemyLane]}에 「${TACTIC_CARDS[enemyCard as CardId].name}」을(를) 기습 발동!`
            : rpsResult === 'even'
              ? `양측 전술 카드가 정면으로 맞부딪혔다!`
              : `양측 모두 패를 아낀 채 순수 병력 정면 격돌!`;

  const outcome: RoundOutcome = {
    round: b.round,
    playerCard: validPlayerCard,
    playerLane,
    enemyCard,
    enemyLane,
    rpsResult,
    cutinCard,
    cutinSide,
    cutinSpeaker,
    cutinLine,
    lanes: laneOutcomes,
    headline,
  };

  b.lastOutcome = outcome;
  b.history.push(outcome);

  // 4. Victory Check
  const pBrokenLanes = LANE_KEYS.filter(l => b.front[l] <= -95 || b.player[l].men <= 0).length;
  const eBrokenLanes = LANE_KEYS.filter(l => b.front[l] >= 95 || b.enemy[l].men <= 0).length;
  const pMen = LANE_KEYS.reduce((s, l) => s + b.player[l].men, 0);
  const eMen = LANE_KEYS.reduce((s, l) => s + b.enemy[l].men, 0);
  const pMax = LANE_KEYS.reduce((s, l) => s + b.player[l].maxMen, 0);
  const eMax = LANE_KEYS.reduce((s, l) => s + b.enemy[l].maxMen, 0);

  if (eBrokenLanes >= 2 || eMen <= eMax * 0.35) {
    b.winner = 'player';
    b.winReason = eBrokenLanes >= 2 ? '적 2개 전선을 완전히 돌파했습니다!' : '적 주력 병력의 65% 이상을 격파했습니다!';
  } else if (pBrokenLanes >= 2 || pMen <= pMax * 0.35) {
    b.winner = 'enemy';
    b.winReason = pBrokenLanes >= 2 ? '아군 2개 전선이 무너졌습니다.' : '아군 주력 병력이 크게 손실되었습니다.';
  } else if (b.round >= b.maxRounds) {
    const pScore = LANE_KEYS.reduce((s, l) => s + b.front[l], 0) + (pMen / pMax - eMen / eMax) * 100;
    b.winner = pScore >= 12 ? 'player' : pScore <= -12 ? 'enemy' : 'draw';
    b.winReason = `${b.maxRounds}합 종료 · 최종 전선 우세 판정`;
  } else {
    b.round += 1;
    b.pendingEnemy = chooseEnemyRoundMove(b);
    b.briefing = buildAdvisorBriefing(b);
  }

  return outcome;
};

export { TERRAINS };
