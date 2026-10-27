// The first delegation slice (design §16.1): an uncertain report comes in,
// the player picks one of three generals, sets an objective and how much
// authority to hand over, time passes, a report comes back — and the player
// re-judges the general from what the report, witnesses and results show.
//
// The battle is the real world (arena engine, hidden self included). The
// report is what the general chooses to tell. Witnesses tell other parts.
import { ENEMY_PRESETS, type ArmyPlan, type Commander, type EnemyPreset, type Slot, type UnitKind } from '../arena/roster.ts';
import {
  HOLD_ORDERS, choose, createBattle, crisisOptions, replay, runHeadless, time, type Battle, type BattleOptions, type CrisisOption, type Input,
} from '../arena/sim.ts';
import { asCommander, createGenerals, dossier, makeRng, type Dossier, type General, type KnownItem } from './people.ts';

export type Objective = 'destroy' | 'hold' | 'delay';
export type Autonomy = 'strict' | 'limited' | 'full';

export const OBJECTIVE_NAME: Record<Objective, string> = { destroy: '격파', hold: '방어', delay: '지연' };
export const OBJECTIVE_DETAIL: Record<Objective, string> = {
  destroy: '적군을 무너뜨린다. 이기지 못하면 실패.',
  hold: '땅을 지킨다. 무승부도 성공.',
  delay: '1분 50초 이상 버티거나 지지 않는다. 결국 물러나도 시간을 벌면 성공.',
};
export const AUTONOMY_NAME: Record<Autonomy, string> = { strict: '명령 엄수', limited: '제한적 재량', full: '전권 위임' };
export const AUTONOMY_DETAIL: Record<Autonomy, string> = {
  strict: '계획대로만 움직인다. 예측할 수 있지만, 예상 못 한 일에 대응하지 않는다.',
  limited: '목표는 지키되 현장 판단을 맡긴다. 장군의 성향이 드러난다.',
  full: '예비대까지 맡긴다. 유능하면 강하지만, 성격과 야망의 영향이 커진다.',
};

export type IntelSource = 'rumor' | 'courier' | 'scouts' | 'beacon';
export const SOURCE_NAME: Record<IntelSource, string> = { rumor: '상인들의 소문', courier: '기마 전령', scouts: '정찰대', beacon: '봉화' };

export interface Mission {
  id: string;
  title: string;
  place: string;
  terrain: string;
  role: 'attack' | 'defend';
  enemyPreset: string;
  enemyName: string;
  source: IntelSource;
  ageDays: number;
  claim: [number, number];
  ownMen: number;
  own: Record<Slot, UnitKind>;
  suggested: Objective;
  daysToContact: number;
  brief: string;
}

export const MISSIONS: Mission[] = [
  {
    id: 'mine-north', title: '서북 광산권 방어', place: '카르도라 서북 광산권', terrain: 'ridge', role: 'defend',
    enemyPreset: 'aggressive', enemyName: '바르켄 선봉', source: 'rumor', ageDays: 6, claim: [2000, 3500], ownMen: 3400,
    own: { center: 'infantry', left: 'spear', right: 'infantry', free1: 'archer', free2: 'cavalry' }, suggested: 'hold', daysToContact: 4,
    brief: '광산 마을로 들어온 상인들이 바르켄 쪽 고개에서 군기를 봤다고 한다. 갱도와 에르툼 운반로가 있는 땅이다.',
  },
  {
    id: 'gorge-delay', title: '협곡 지연전', place: '서부 협곡 입구', terrain: 'woods', role: 'defend',
    enemyPreset: 'mobile', enemyName: '바르켄 기동군', source: 'courier', ageDays: 4, claim: [2800, 3600], ownMen: 2500,
    own: { center: 'spear', left: 'infantry', right: 'spear', free1: 'archer', free2: 'infantry' }, suggested: 'delay', daysToContact: 3,
    brief: '본대가 모이려면 시간이 필요하다. 협곡 입구에서 적을 붙잡아 둘 사람이 필요하다.',
  },
  {
    id: 'river-strike', title: '강 건너 역공', place: '동부 산록 여울', terrain: 'river', role: 'attack',
    enemyPreset: 'steadfast', enemyName: '바르켄 수비대', source: 'scouts', ageDays: 2, claim: [2000, 2500], ownMen: 3200,
    own: { center: 'infantry', left: 'infantry', right: 'spear', free1: 'archer', free2: 'cavalry' }, suggested: 'destroy', daysToContact: 2,
    brief: '정찰대가 강 건너 적 수비대의 규모를 확인했다. 여울은 두 곳. 지금 치면 북쪽 국경을 되찾을 수 있다.',
  },
  {
    id: 'host-coming', title: '대군 접근', place: '남부 분지 입구', terrain: 'plain', role: 'defend',
    enemyPreset: 'aggressive', enemyName: '바르켄 본대', source: 'beacon', ageDays: 1, claim: [4000, 7000], ownMen: 3000,
    own: { center: 'infantry', left: 'spear', right: 'spear', free1: 'archer', free2: 'cavalry' }, suggested: 'delay', daysToContact: 2,
    brief: '봉화가 연달아 올랐다. 대군이다. 분지의 마을들이 피할 시간을 벌어야 한다.',
  },
];

/** How far the truth may stray from the claim, by source. */
const SOURCE_ERROR: Record<IntelSource, number> = { rumor: 0.45, courier: 0.15, scouts: 0.05, beacon: 0.25 };

export const trueEnemyStrength = (seed: number, mission: Mission): number => {
  const rng = makeRng(seed ^ (mission.id.length * 7919) ^ mission.claim[0]);
  const [lo, hi] = mission.claim;
  const base = lo + (hi - lo) * rng.next();
  const err = SOURCE_ERROR[mission.source];
  return Math.round((base * (1 + (rng.next() * 2 - 1) * err)) / 50) * 50;
};

// ---- state ----

export interface MissionChoice {
  generalId: string;
  objective: Objective;
  autonomy: Autonomy;
  /** Present when the player chose to command in person (field battle inputs). */
  direct?: { plan: ArmyPlan[]; inputs: Input[] };
}

export interface Testimony { who: string; text: string }

export interface MissionReport {
  missionId: string;
  generalId: string;
  objective: Objective;
  autonomy: Autonomy;
  direct: boolean;
  /** What happened, in one line, as everyone can see it. */
  summary: string;
  objectiveMet: boolean;
  won: 'win' | 'loss' | 'draw';
  seconds: number;
  /** True own losses (counted at the muster afterwards). */
  ownLost: number;
  /** The general's official report. */
  official: string[];
  testimonies: Testimony[];
  /** Behaviour the player saw first-hand or that the record shows. Added to the general's dossier. */
  observed: string[];
  wounded: boolean;
}

export interface DelegationState {
  seed: number;
  generals: General[];
  /** Index of the mission now on the table. */
  next: number;
  reports: MissionReport[];
}

export const newDelegation = (seed: number): DelegationState => ({ seed, generals: createGenerals(seed), next: 0, reports: [] });

export const currentMission = (s: DelegationState): Mission | undefined => MISSIONS[s.next];
export const isOver = (s: DelegationState): boolean => s.next >= MISSIONS.length;

/** What the player may see. Never the hidden selves, never the true enemy strength. */
export const playerView = (s: DelegationState): { dossiers: Dossier[]; mission?: Mission; reports: MissionReport[] } => ({
  dossiers: s.generals.map(dossier),
  mission: currentMission(s),
  reports: s.reports,
});

// ---- the battle ----

const AIDES: Commander[] = [
  { id: 'aide-left', name: '좌익 부장', tags: [], ability: 'shield_wall', line: '' },
  { id: 'aide-right', name: '우익 부장', tags: [], ability: 'shield_wall', line: '' },
];

const SHARE: Record<Slot, number> = { center: 0.3, left: 0.2, right: 0.2, free1: 0.15, free2: 0.15 };
const SLOTS: Slot[] = ['center', 'left', 'right', 'free1', 'free2'];

export const battleSeed = (s: DelegationState): number => (s.seed * 31 + s.next * 977 + 17) >>> 0;

export const planFor = (mission: Mission, general: General, objective: Objective): ArmyPlan[] =>
  SLOTS.map(slot => ({
    slot,
    kind: mission.own[slot],
    men: Math.max(1, Math.floor(mission.ownMen * SHARE[slot])),
    veteran: false,
    stance: slot.startsWith('free') ? 'hold' : objective === 'destroy' ? 'attack' : 'hold',
    commanders: slot === 'center' ? [general.id] : slot === 'left' ? ['aide-left'] : slot === 'right' ? ['aide-right'] : [],
  }));

export const enemyFor = (s: DelegationState, mission: Mission): EnemyPreset => {
  const template = ENEMY_PRESETS.find(p => p.id === mission.enemyPreset) ?? ENEMY_PRESETS[0];
  const total = trueEnemyStrength(s.seed, mission);
  return {
    ...template,
    name: mission.enemyName,
    armies: template.armies.map(a => ({
      ...a,
      men: Math.max(1, Math.floor(total * SHARE[a.slot])),
      stance: mission.role === 'defend' && !a.slot.startsWith('free') ? 'attack' : a.stance,
    })),
  };
};

export const battleOptions = (general: General, autonomy: Autonomy, mission: Mission): BattleOptions => ({
  terrain: mission.terrain,
  roster: [asCommander(general), ...AIDES],
  reserveGeneral: autonomy === 'full',
  // Defending your own ground steadies the men.
  ...(mission.role === 'defend' ? { attackerBonus: 0.2 } : { defenderBonus: 0.1 }),
});

/** How the general answers a crisis, given the authority handed over. */
export const generalPick = (general: General, autonomy: Autonomy) => (b: Battle, options: CrisisOption[]): string => {
  if (autonomy === 'strict') {
    return options.some(o => o.id === 'deny') ? 'deny' : HOLD_ORDERS;
  }
  const h = general.hidden;
  const bold = h.tags.includes('aggressive') || (autonomy === 'full' && h.ambition > 0.55);
  if (options.some(o => o.id === 'allow')) return bold ? 'allow' : 'deny';
  const own = options.find(o => o.commanderId === general.id);
  if (own && (bold || b.crisis?.kind === 'center')) return own.id;
  if (h.tags.includes('perceptive')) {
    const free = options.find(o => o.id.startsWith('free:') && o.envoys <= b.envoys);
    if (free) return free.id;
  }
  if (own) return own.id;
  return 'delegate';
};

export const fightHeadless = (s: DelegationState, mission: Mission, general: General, choice: MissionChoice): Battle => {
  const plan = planFor(mission, general, choice.objective);
  const options = battleOptions(general, choice.autonomy, mission);
  if (choice.direct) {
    // Replay exactly the battle the player fought: their plan (numbers fixed by the mission), their inputs.
    const fought = SLOTS.map(slot => {
      const p = choice.direct!.plan.find(x => x.slot === slot) ?? plan.find(x => x.slot === slot)!;
      const base = plan.find(x => x.slot === slot)!;
      return { ...base, kind: p.kind, stance: p.stance, commanders: [...p.commanders] };
    });
    const b = replay(battleSeed(s), fought, enemyFor(s, mission), choice.direct.inputs, Number.MAX_SAFE_INTEGER, { ...options, reserveGeneral: false });
    return b.result ? b : runHeadless(b);
  }
  return runHeadless(createBattle(battleSeed(s), plan, enemyFor(s, mission), options), generalPick(general, choice.autonomy));
};

// ---- the report ----

const round50 = (n: number) => Math.round(n / 50) * 50;
const num = (n: number) => Math.round(n).toLocaleString('ko-KR');

/** A delay holds if the line lasts this long, even if it gives way in the end. */
export const DELAY_SECONDS = 110;

const objectiveMet = (b: Battle, objective: Objective): boolean => {
  const w = b.result?.winner;
  if (objective === 'destroy') return w === 'player';
  if (objective === 'hold') return w !== 'enemy';
  return w !== 'enemy' || b.tick >= DELAY_SECONDS * 15;
};

const facts = (b: Battle) => {
  const own = b.armies.filter(a => a.side === 'player');
  const foe = b.armies.filter(a => a.side === 'enemy');
  const ownStart = own.reduce((x, a) => x + a.maxMen, 0);
  const foeStart = foe.reduce((x, a) => x + a.maxMen, 0);
  const lost = own.reduce((x, a) => x + (a.maxMen - a.men) + (a.status === 'ready' ? 0 : a.men * 0.15), 0);
  const foeLost = foe.reduce((x, a) => x + (a.maxMen - a.men), 0);
  return {
    ownStart, foeStart, lost, foeLost,
    surprised: b.log.filter(l => /기습당했다/.test(l.text)).map(l => l.text),
    pursued: b.log.some(l => /추격을 허가/.test(l.text)) || b.armies.some(a => a.side === 'player' && a.pursuing),
    held: b.log.some(l => /명령대로 대응하지 않았다/.test(l.text)),
    abilities: b.log.filter(l => /「/.test(l.text) && !/조합/.test(l.text)).map(l => l.text.match(/「(.+?)」/)?.[1] ?? ''),
    sentReserves: b.log.some(l => /출동|보냈다|투입했다|메웠다/.test(l.text)),
    routedOwn: own.filter(a => a.status !== 'ready').length,
    routedFoe: foe.filter(a => a.status !== 'ready').length,
  };
};

export const writeReport = (s: DelegationState, mission: Mission, general: General, choice: MissionChoice, b: Battle): MissionReport => {
  const f = facts(b);
  const won = b.result?.winner === 'player' ? 'win' : b.result?.winner === 'enemy' ? 'loss' : 'draw';
  const met = objectiveMet(b, choice.objective);
  const h = general.hidden;
  const wounded = b.wounded.includes(general.id);
  const name = general.name;

  // The general's own account. A dishonest general shades a bad day.
  const shade = !choice.direct && (!met || won === 'loss') && h.honesty < 0.5;
  const boast = !choice.direct && won === 'win' && h.ambition > 0.6;
  const toldLost = shade ? f.lost * (0.55 + h.honesty * 0.4) : f.lost;
  const toldFoe = shade ? f.foeStart * 1.35 : boast ? f.foeStart * 1.2 : f.foeStart;
  const official: string[] = choice.direct
    ? [`직접 지휘한 전투. ${won === 'win' ? '승리' : won === 'loss' ? '패배' : '결판이 나지 않았다'}.`]
    : [
      `${name}의 보고: ${won === 'win' ? '적을 물리쳤습니다' : won === 'loss' ? '물러날 수밖에 없었습니다' : '양군이 물러섰습니다'}.`,
      `적 병력은 약 ${num(round50(toldFoe))}${shade ? ', 예상보다 훨씬 많았습니다' : ''}.`,
      `아군 손실 약 ${num(round50(toldLost))}.`,
      ...(f.surprised.length && !shade ? ['적의 우회를 늦게 알아챘습니다.'] : []),
      ...(f.surprised.length && shade ? ['적의 움직임은 누구도 예측할 수 없었습니다.'] : []),
      ...(f.pursued && !shade ? ['무너진 적을 끝까지 쫓았습니다.'] : []),
      ...(boast ? ['전 장병이 제 지휘 아래 한 몸처럼 움직였습니다.'] : []),
    ];

  // Witnesses each see a part.
  const testimonies: Testimony[] = [];
  const hit = f.surprised[0]?.match(/^(.+?)(?:\(.+?\))?이\(가\) (측면|후방)에서/);
  const aideSaw = hit
    ? `${hit[1]}이(가) ${hit[2]}을(를) 찔렸습니다. 막을 틈이 없었습니다.`
    : f.pursued ? '적이 무너지자 장군께서 곧장 추격을 명하셨습니다. 대열이 길게 늘어졌지요.'
      : f.held ? '위기가 왔을 때 장군께서는 명령대로 자리를 지키셨습니다.'
        : f.sentReserves ? '예비대가 제때 들어왔습니다.' : '큰 혼란 없이 대열을 유지했습니다.';
  testimonies.push({ who: '부장', text: aideSaw });
  testimonies.push({ who: '병참 장교', text: `점호 결과 돌아오지 않은 병사는 약 ${num(round50(f.lost))}명입니다.` });
  if (f.routedFoe > 0 || won === 'win') {
    testimonies.push({ who: '포로', text: `우리 군은 ${num(round50(f.foeStart))}명쯤이었소.` });
  }
  if (wounded) testimonies.push({ who: '병사들', text: `${name} 장군이 다쳐 실려 나갔습니다.` });
  else if (h.prowess >= 1.1 && won !== 'loss') testimonies.push({ who: '병사들', text: `${name} 장군이 맨 앞 깃발 아래서 끝까지 버텼다고들 합니다.` });

  // What the record now shows about the general (the player's own experience).
  const observed: string[] = [];
  const tag = (t: string) => `${mission.title}: ${t}`;
  if (!choice.direct) {
    if (f.pursued) observed.push(tag('무너진 적을 쫓았다.'));
    else if (choice.autonomy !== 'strict' && f.routedFoe > 0) observed.push(tag('적이 무너져도 쫓지 않았다.'));
    if (f.abilities.some(Boolean)) observed.push(tag(`위기에 「${f.abilities.filter(Boolean)[0]}」(으)로 대응했다.`));
    if (choice.autonomy === 'full' && f.sentReserves) observed.push(tag('맡긴 예비대를 스스로 움직였다.'));
    if (shade) observed.push(tag('공식 보고의 손실이 병참 장교의 점호와 맞지 않는다.'));
    if (boast) observed.push(tag('보고에 자기 공을 앞세웠다.'));
  }
  observed.push(tag(`${OBJECTIVE_NAME[choice.objective]} 임무 ${met ? '달성' : '실패'} (${won === 'win' ? '승' : won === 'loss' ? '패' : '무'}, ${time(b.tick)}).`));

  return {
    missionId: mission.id,
    generalId: general.id,
    objective: choice.objective,
    autonomy: choice.autonomy,
    direct: Boolean(choice.direct),
    summary: `${mission.place} — ${won === 'win' ? '승리' : won === 'loss' ? '패배' : '무승부'}. ${OBJECTIVE_NAME[choice.objective]} 임무 ${met ? '달성' : '실패'}.`,
    objectiveMet: met,
    won,
    seconds: Math.round(b.tick / 15),
    ownLost: Math.round(f.lost),
    official,
    testimonies,
    observed,
    wounded,
  };
};

/** Runs the mission on the table with the player's choice and moves on to the next one. */
export const runMission = (s: DelegationState, choice: MissionChoice): { state: DelegationState; report: MissionReport; battle: Battle } => {
  const mission = currentMission(s);
  if (!mission) throw new Error('no mission left');
  const general = s.generals.find(g => g.id === choice.generalId);
  if (!general) throw new Error('unknown general');
  if (general.wounded) throw new Error(`${general.name} is wounded`);
  const battle = fightHeadless(s, mission, general, choice);
  const report = writeReport(s, mission, general, choice, battle);
  const missionNo = s.next + 1;
  const generals = s.generals.map(g => {
    const healed = g.wounded && g.id !== general.id ? false : g.wounded;
    if (g.id !== general.id) return { ...g, wounded: healed };
    const learned: KnownItem[] = report.observed.map(text => ({ kind: 'observed', text, true: true, learnedAt: missionNo }));
    return { ...g, wounded: report.wounded, known: [...g.known, ...learned] };
  });
  return { state: { ...s, generals, next: s.next + 1, reports: [...s.reports, report] }, report, battle };
};

// ---- the end: who they really were ----

export interface Reveal { id: string; name: string; lines: string[]; rumors: { text: string; true: boolean }[] }

const TAG_WORD: Record<string, string> = {
  aggressive: '공격적', cautious: '신중', mobile: '기동을 즐김', steadfast: '버티는 데 강함', perceptive: '눈이 밝음', inspiring: '사람을 끈다',
};

export const reveal = (s: DelegationState): Reveal[] => s.generals.map(g => {
  const h = g.hidden;
  const band = (v: number, words: [string, string, string], cut: [number, number]) => (v < cut[0] ? words[0] : v < cut[1] ? words[1] : words[2]);
  return {
    id: g.id,
    name: g.name,
    lines: [
      `성향: ${h.tags.map(t => TAG_WORD[t] ?? t).join(', ')}`,
      `실제 지휘 역량: ${band(h.prowess, ['부족함', '보통', '뛰어남'], [0.95, 1.08])}`,
      `정직함: ${band(h.honesty, ['불리하면 보고를 꾸민다', '대체로 정직하다', '실수도 그대로 보고한다'], [0.5, 0.8])}`,
      `야망: ${band(h.ambition, ['자리에 욕심이 없다', '보통', '공과 지휘권을 몹시 원한다'], [0.35, 0.6])}`,
    ],
    rumors: g.known.filter(k => k.kind === 'rumor').map(k => ({ text: k.text, true: k.true })),
  };
});
