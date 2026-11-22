// Tactical card rules, rock-paper-scissors matchup reversals, enemy general
// habits, and fallible advisor warnings/analysis commentary. Pure and
// deterministic: no DOM access, no hidden-information leaks in commentary.
import { KIND_NAME, SLOT_NAME, type Commander, type Tag } from './roster.ts';
import type { Army, Battle, Side } from './sim.ts';

export type TacticAxis = 'assault' | 'phalanx' | 'skirmish';
export type CardId = 'wedge_charge' | 'iron_phalanx' | 'feint_volley' | 'rally_cry';

export interface TacticCardDef {
  id: CardId;
  name: string;
  axis: TacticAxis | 'rally';
  color: string;
  badge: string;
  durationTicks: number;
  summary: string;
  reversalHint: string;
  cutinLine: string;
}

export const CARD_DURATION_TICKS = 120; // 8 seconds at 15 ticks/sec
export const TELEGRAPH_TICKS = 45; // 3 seconds warning window
export const MAX_CARD_PLAYS = 3;

export const TACTIC_CARDS: Record<CardId, TacticCardDef> = {
  wedge_charge: {
    id: 'wedge_charge',
    name: '쐐기 돌파',
    axis: 'assault',
    color: '#e05a4f',
    badge: '돌격',
    durationTicks: CARD_DURATION_TICKS,
    summary: '8초간 공격·기동 +35%. 🟢 기동 카드를 깨뜨림',
    reversalHint: '적 🟢 교란·궁병/산개 진형을 정면 분쇄 (🔵 방진엔 역카운터 주의)',
    cutinLine: '전군, 쐐기 진형으로 돌파하라!',
  },
  iron_phalanx: {
    id: 'iron_phalanx',
    name: '철벽 방진',
    axis: 'phalanx',
    color: '#4f92e0',
    badge: '방진',
    durationTicks: CARD_DURATION_TICKS,
    summary: '8초간 기병 돌격 무효·피해 -35%·반격 +35%. 🔴 돌격을 깨뜨림',
    reversalHint: '적 기병 돌격과 🔴 돌파를 정면 역살 (🟢 교란엔 역카운터 주의)',
    cutinLine: '방패를 올려라! 한 걸음도 물러서지 마라!',
  },
  feint_volley: {
    id: 'feint_volley',
    name: '교란·화살비',
    axis: 'skirmish',
    color: '#57b87a',
    badge: '기동',
    durationTicks: CARD_DURATION_TICKS,
    summary: '8초간 적 창벽·대형 분쇄, 측면 피해 +35%. 🔵 방진을 깨뜨림',
    reversalHint: '적 창병 방진과 🔵 철벽을 흔들어 상성 무효화 (🔴 돌파엔 역카운터 주의)',
    cutinLine: '빈틈을 찔러라! 화살과 연막을 쏟아부어라!',
  },
  rally_cry: {
    id: 'rally_cry',
    name: '전군 분전',
    axis: 'rally',
    color: '#e6be5a',
    badge: '호령',
    durationTicks: 90,
    summary: '사기 +22·대형 +20 즉시 회복, 6초간 패주 저지',
    reversalHint: '상성 무관. 무너져 가는 전선을 붙잡는 최후의 버팀목',
    cutinLine: '깃발을 보라! 아직 싸움은 끝나지 않았다!',
  },
};

export const ALL_CARD_IDS: CardId[] = ['wedge_charge', 'iron_phalanx', 'feint_volley', 'rally_cry'];

export const AXIS_NAME: Record<TacticAxis, string> = {
  assault: '돌격',
  phalanx: '방진',
  skirmish: '기동',
};

export const AXIS_ICON: Record<TacticAxis, string> = {
  assault: '🔴',
  phalanx: '🔵',
  skirmish: '🟢',
};

export const AXIS_TO_CARD: Record<TacticAxis, CardId> = {
  assault: 'wedge_charge',
  phalanx: 'iron_phalanx',
  skirmish: 'feint_volley',
};

/** Axis that counters the given enemy axis: phalanx > assault > skirmish > phalanx. */
export const COUNTER_AXIS: Record<TacticAxis, TacticAxis> = {
  assault: 'phalanx',
  phalanx: 'skirmish',
  skirmish: 'assault',
};

export const beatsAxis = (mine: TacticAxis | 'rally', theirs: TacticAxis | 'rally'): boolean =>
  mine !== 'rally' && theirs !== 'rally' && COUNTER_AXIS[theirs] === mine;

export interface EnemyHabit {
  preferred: TacticAxis[];
  hand: CardId[];
  scoutSummary: string;
}

export const enemyHabitOf = (presetId: string): EnemyHabit => {
  if (presetId === 'steadfast') {
    return {
      preferred: ['phalanx', 'skirmish'],
      hand: ['iron_phalanx', 'feint_volley', 'wedge_charge'],
      scoutSummary: '🔵 방진 최우선 · 🟢 교란 병행 (돌격은 드묾)',
    };
  }
  if (presetId === 'aggressive') {
    return {
      preferred: ['assault', 'phalanx'],
      hand: ['wedge_charge', 'iron_phalanx', 'feint_volley'],
      scoutSummary: '🔴 돌파 선호 · 반격 시 🔵 방진 전환',
    };
  }
  return {
    preferred: ['skirmish', 'assault'],
    hand: ['feint_volley', 'wedge_charge', 'iron_phalanx'],
    scoutSummary: '🟢 교란·우회 선호 · 빈틈에 🔴 돌파 투입',
  };
};

// ---- Fallible advisor selection & commentary ----

export interface Advisor {
  name: string;
  role: string;
  tags: Tag[];
}

export const pickAdvisor = (b: Battle): Advisor | null => {
  const center = b.armies.find(a => a.side === 'player' && a.slot === 'center');
  const seats: { idx: number; role: string }[] = [
    { idx: 2, role: '참모' },
    { idx: 1, role: '부장' },
    { idx: 0, role: '주장' },
  ];
  if (center) {
    for (const s of seats) {
      const id = center.commanders[s.idx];
      if (!id || b.wounded.includes(id)) continue;
      const c: Commander | undefined = b.roster[id];
      if (c) return { name: c.name, role: s.role, tags: c.tags };
    }
  }
  for (const a of b.armies) {
    if (a.side !== 'player' || a.status === 'gone') continue;
    const id = a.commanders[0];
    if (!id || b.wounded.includes(id)) continue;
    const c = b.roster[id];
    if (c) return { name: c.name, role: SLOT_NAME[a.slot], tags: c.tags };
  }
  return null;
};

const hasTag = (advisor: Advisor | null, tag: Tag): boolean => Boolean(advisor?.tags.includes(tag));

const detRoll = (seed: number, salt: number): number => {
  let n = Math.imul(seed ^ salt, 2654435761) | 0;
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};

export interface TelegraphPrediction {
  advisorName: string;
  advisorRole: string;
  predictedAxis: TacticAxis | null;
  warningText: string;
}

/**
 * Generates a fallible advisor warning when the enemy begins preparing a card.
 * Even perceptive officers can misread a feint, and their phrasing leaves the
 * final call to the player.
 */
export const predictEnemyTelegraph = (
  b: Battle,
  enemyArmy: Army,
  trueCardId: CardId,
  scouted: boolean,
): TelegraphPrediction => {
  const advisor = pickAdvisor(b);
  const trueAxis = TACTIC_CARDS[trueCardId].axis;
  const enemyKind = KIND_NAME[enemyArmy.kind];

  if (!advisor) {
    return {
      advisorName: '전령',
      advisorRole: '보고',
      predictedAxis: null,
      warningText: `적 ${enemyKind} 쪽에서 불온한 움직임이 포착됩니다! 참모가 없어 의도는 알 수 없습니다. 판단을 내려주십시오.`,
    };
  }

  const perceptive = hasTag(advisor, 'perceptive');
  const cautious = hasTag(advisor, 'cautious') || hasTag(advisor, 'steadfast');
  const aggressive = hasTag(advisor, 'aggressive') || hasTag(advisor, 'mobile');

  // Accuracy depends on officer traits + pre-battle scouting, never 100% certain.
  let accuracy = perceptive ? 0.82 : cautious ? 0.64 : aggressive ? 0.54 : 0.6;
  if (scouted) accuracy = Math.min(0.9, accuracy + 0.1);

  const roll = detRoll(b.seed + b.tick * 17, enemyArmy.id.length * 97 + trueCardId.length * 31);
  const axes: TacticAxis[] = ['assault', 'phalanx', 'skirmish'];
  const actualAxis: TacticAxis = trueAxis === 'rally' ? 'phalanx' : trueAxis;

  let guessed: TacticAxis;
  if (roll < accuracy) {
    guessed = actualAxis;
  } else {
    // Biased misread based on personality!
    const others = axes.filter(x => x !== actualAxis);
    if (aggressive && others.includes('assault')) guessed = 'assault';
    else if (cautious && others.includes('phalanx')) guessed = 'phalanx';
    else guessed = others[Math.floor(detRoll(b.seed, b.tick + 7) * others.length) % others.length];
  }

  const counter = COUNTER_AXIS[guessed];
  const gLabel = `${AXIS_ICON[guessed]} ${AXIS_NAME[guessed]}`;
  const cLabel = `${AXIS_ICON[counter]} ${AXIS_NAME[counter]}`;

  let warningText: string;
  if (perceptive) {
    warningText = `적 ${enemyKind}의 대열이 수상합니다. 제 눈에는 ${gLabel} 전조로 보입니다만, 속임수일 수도 있습니다. ${cLabel}로 맞받아치실지 결정은 사령관님께 맡깁니다.`;
  } else if (cautious) {
    warningText = `적 ${enemyKind} 쪽 기운이 심상치 않습니다. 아무래도 ${gLabel} 쪽이 아닐까 짐작됩니다만 장담은 어렵습니다. 대비 여부는 직접 판단해 주십시오.`;
  } else if (aggressive) {
    warningText = `적 ${enemyKind}이(가) 뭔가 꾸미고 있습니다! ${gLabel} 같은데… 틀릴 수도 있겠지요. ${cLabel}로 꺾을지, 그냥 밀어붙일지 명령만 내리십시오.`;
  } else {
    warningText = `적 ${enemyKind}에서 불온한 움직임이 감지됩니다. ${gLabel}일 가능성이 있어 보입니다만 확신은 어렵습니다. 선택은 사령관님의 몫입니다.`;
  }

  return {
    advisorName: advisor.name,
    advisorRole: advisor.role,
    predictedAxis: guessed,
    warningText,
  };
};

/**
 * Live advisor commentary when the player hovers/selects a tactical card for a
 * target army. Reads only player-known information (never cheats with true
 * hidden enemy telegraph intent).
 */
export const analyzeCardChoice = (
  b: Battle,
  cardId: CardId,
  targetArmyId: string | null,
): { speaker: string; text: string; tone: 'good' | 'warn' | 'neutral' } => {
  const advisor = pickAdvisor(b);
  const speaker = advisor ? `${advisor.name}(${advisor.role})` : '전령';
  const card = TACTIC_CARDS[cardId];
  const target = targetArmyId ? b.armies.find(a => a.id === targetArmyId && a.side === 'player') : undefined;

  if (!target) {
    return {
      speaker,
      text: `「${card.name}」 카드를 어느 아군 부대에 내릴지 고르십시오. 선택은 사령관님의 몫입니다.`,
      tone: 'neutral',
    };
  }

  const targetName = `${SLOT_NAME[target.slot]}${target.leadName ? `(${target.leadName})` : ''}`;

  if (cardId === 'rally_cry') {
    if (target.morale < 45 || target.status === 'routing') {
      return {
        speaker,
        text: `${targetName}의 사기가 위태롭습니다. 지금 호령을 내리면 전선을 붙잡을 여지가 생기겠습니다만, 귀한 패 한 장을 쓰게 됩니다.`,
        tone: 'good',
      };
    }
    return {
      speaker,
      text: `${targetName}은(는) 아직 버틸 만해 보입니다. 지금 쓰셔도 나쁘진 않으나, 더 급한 순간을 위해 아끼는 것도 방법입니다.`,
      tone: 'neutral',
    };
  }

  const myAxis = card.axis as TacticAxis;

  // 1. Check active enemy telegraph (using ONLY the advisor's own fallible prediction!).
  if (b.tactics.telegraph && b.tactics.telegraph.predictedAxis) {
    const pred = b.tactics.telegraph.predictedAxis;
    if (beatsAxis(myAxis, pred)) {
      return {
        speaker,
        text: `제 예측(${AXIS_ICON[pred]} ${AXIS_NAME[pred]})이 맞다면 ${targetName}의 「${card.name}」으로 적의 수를 정면으로 깨뜨릴 수 있습니다! 다만 예측이 빗나가면 패를 잃으니 판단은 사령관님께 맡깁니다.`,
        tone: 'good',
      };
    }
    if (beatsAxis(pred, myAxis)) {
      return {
        speaker,
        text: `조심하십시오. 적이 정말 ${AXIS_ICON[pred]} ${AXIS_NAME[pred]}을 꺼낸다면 「${card.name}」은 오히려 역카운터를 맞을 수 있습니다. 물론 제 짐작이 틀릴 수도 있습니다.`,
        tone: 'warn',
      };
    }
  }

  // 2. Check visible active enemy card aura near or engaging this army.
  const visibleEnemy = b.armies.find(e => {
    if (e.side !== 'enemy' || e.status === 'gone') return false;
    if (!b.perception.player[e.id]?.visible) return false;
    const active = b.tactics.activeCards[e.id];
    if (!active || active.until <= b.tick) return false;
    return target.targetId === e.id || Math.hypot(e.x - target.x, e.y - target.y) < 28;
  });
  if (visibleEnemy) {
    const eBuff = b.tactics.activeCards[visibleEnemy.id];
    if (eBuff && beatsAxis(myAxis, eBuff.axis)) {
      return {
        speaker,
        text: `눈앞의 적이 ${AXIS_ICON[eBuff.axis as TacticAxis]} ${TACTIC_CARDS[eBuff.cardId].name}을 펼쳤습니다! 지금 「${card.name}」을 꽂으면 상성 역전(BREAK)을 노려볼 만합니다.`,
        tone: 'good',
      };
    }
    if (eBuff && beatsAxis(eBuff.axis, myAxis)) {
      return {
        speaker,
        text: `저 적의 ${TACTIC_CARDS[eBuff.cardId].name} 앞에 「${card.name}」을 내미는 건 위험해 보입니다. 그래도 밀어붙이실지 결정은 사령관님의 몫입니다.`,
        tone: 'warn',
      };
    }
  }

  // 3. Check soldier matchup reversal opportunity against engaged/nearby visible enemy.
  const foe = b.armies.find(e =>
    e.side === 'enemy' && e.status !== 'gone' && b.perception.player[e.id]?.visible &&
    (target.targetId === e.id || Math.hypot(e.x - target.x, e.y - target.y) < 22),
  );
  if (foe) {
    if (myAxis === 'phalanx' && foe.kind === 'cavalry') {
      return {
        speaker,
        text: `적 기병이 붙었습니다. ${targetName}에 「철벽 방진」을 내리면 돌격 충격을 받아내고 역전할 틈이 보입니다. 다만 적이 🟢 교란 패를 아끼고 있을 수도 있습니다.`,
        tone: 'good',
      };
    }
    if (myAxis === 'skirmish' && foe.kind === 'spear') {
      return {
        speaker,
        text: `적 창병의 대열이 단단합니다. 「교란·화살비」로 창벽을 흔들면 유리해지겠습니다만, 패가 한정되어 있으니 신중히 결정하십시오.`,
        tone: 'good',
      };
    }
    if (myAxis === 'assault' && foe.kind === 'archer') {
      return {
        speaker,
        text: `적 궁병을 덮치기에 「쐐기 돌파」가 잘 먹힐 듯합니다. 단, 주변 적이 🔵 방진으로 받아칠 여지가 없는지 살펴보십시오.`,
        tone: 'good',
      };
    }
  }

  // 4. General note reflecting enemy remaining cards.
  const enemyLeft = b.tactics.enemyPlaysLeft;
  if (enemyLeft > 0) {
    return {
      speaker,
      text: `${targetName}에 「${card.name}」을 쓰실 수 있습니다. 적 지휘관에게도 아직 패가 남아 있어 역카운터를 맞을 수 있으니, 타이밍은 사령관님께서 판단해 주십시오.`,
      tone: 'neutral',
    };
  }
  return {
    speaker,
    text: `적 지휘관은 이미 패를 다 쓴 듯합니다. ${targetName}에 「${card.name}」을 과감히 써볼 만합니다만, 최종 결정은 사령관님의 몫입니다.`,
    tone: 'good',
  };
};
