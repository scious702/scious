// Battle arena content: commanders, their tags and abilities, center-army tag
// combos, and enemy presets. Numbers here are first guesses for play-testing.

export type Tag = 'aggressive' | 'cautious' | 'mobile' | 'steadfast' | 'perceptive' | 'inspiring';

export const TAG_NAME: Record<Tag, string> = {
  aggressive: '공격적',
  cautious: '신중',
  mobile: '기동',
  steadfast: '견고',
  perceptive: '통찰',
  inspiring: '고무',
};

export type CrisisKind = 'flank' | 'center' | 'wing' | 'pursuit';

/** One-use crisis response a commander brings into battle. */
export interface Ability {
  id: AbilityId;
  name: string;
  /** Crisis kinds where this ability is offered. */
  crises: CrisisKind[];
  summary: string;
  cost: string;
}

export type AbilityId =
  | 'frontal_push'
  | 'intercept'
  | 'predict'
  | 'shield_wall'
  | 'counterattack'
  | 'orderly_retreat'
  | 'harass'
  | 'rally_all';

export const ABILITIES: Record<AbilityId, Ability> = {
  frontal_push: { id: 'frontal_push', name: '정면 압박', crises: ['flank', 'center'], summary: '자기 군대 공격력 크게 상승', cost: '대형이 흐트러짐' },
  intercept: { id: 'intercept', name: '요격', crises: ['flank', 'wing'], summary: '일부 병력을 이끌고 적을 직접 막아 세움', cost: '자기 군대 전투력 잠시 감소' },
  predict: { id: 'predict', name: '예측 배치', crises: ['flank', 'wing'], summary: '빈 군대를 전령 없이, 더 빨리 보냄', cost: '없음 (빈 군대가 있어야 함)' },
  shield_wall: { id: 'shield_wall', name: '방진', crises: ['flank', 'center', 'wing'], summary: '측면·후방 피해를 크게 줄임', cost: '그 자리에 멈춰 섬' },
  counterattack: { id: 'counterattack', name: '역습', crises: ['center'], summary: '사기와 공격력 회복', cost: '피로 증가' },
  orderly_retreat: { id: 'orderly_retreat', name: '질서 후퇴', crises: ['center', 'wing'], summary: '대형을 지키며 물러나 전열 재정비', cost: '전선을 내줌' },
  harass: { id: 'harass', name: '교란', crises: ['flank'], summary: '다가오는 적의 사기와 대형을 깎음', cost: '없음' },
  rally_all: { id: 'rally_all', name: '독전', crises: ['center', 'wing'], summary: '모든 아군 사기 상승', cost: '없음' },
};

export interface Commander {
  id: string;
  name: string;
  tags: Tag[];
  ability: AbilityId;
  line: string;
  /** Hidden real skill at the head of an army (1 = ordinary). Never shown to the player as a number. */
  prowess?: number;
}

export const COMMANDERS: Commander[] = [
  { id: 'karen', name: '카렌', tags: ['aggressive'], ability: 'frontal_push', line: '정면을 부수면 나머지는 따라온다.' },
  { id: 'leon', name: '레온', tags: ['aggressive', 'mobile'], ability: 'intercept', line: '제가 막겠습니다.' },
  { id: 'erin', name: '에린', tags: ['cautious', 'perceptive'], ability: 'predict', line: '저쪽 숲이 조용한 게 마음에 걸립니다.' },
  { id: 'brita', name: '테오', tags: ['steadfast'], ability: 'shield_wall', line: '한 발짝도 물러서지 마라.' },
  { id: 'helga', name: '이르마', tags: ['aggressive', 'inspiring'], ability: 'counterattack', line: '아직 끝나지 않았다!' },
  { id: 'oswald', name: '오스발트', tags: ['cautious', 'steadfast'], ability: 'orderly_retreat', line: '살아서 물러나는 것도 싸움이다.' },
  { id: 'mira', name: '미라', tags: ['perceptive', 'mobile'], ability: 'harass', line: '먼저 보는 쪽이 이깁니다.' },
  { id: 'darius', name: '다리우스', tags: ['inspiring'], ability: 'rally_all', line: '내 깃발을 보라!' },
];

export const commanderById = (id: string): Commander | undefined => COMMANDERS.find(c => c.id === id);

// ---- center-army combos (tag pairs, not person pairs) ----

export interface CenterTeam { chief?: Tag[]; deputy?: Tag[]; staff?: Tag[] }

export type ComboId = 'offensive_rhythm' | 'cautious_clash' | 'spear_shield' | 'iron_wall' | 'reins' | 'comrades';

export interface Combo { id: ComboId; name: string; effect: string }

export const COMBOS: Record<ComboId, Combo> = {
  offensive_rhythm: { id: 'offensive_rhythm', name: '공세 호흡', effect: '적이 흔들리면(사기 50 아래) 중앙군 공격력 +15%' },
  cautious_clash: { id: 'cautious_clash', name: '신중론과의 충돌', effect: '중앙군 전진 15% 느림 · 대신 참모가 무리한 추격을 제지' },
  spear_shield: { id: 'spear_shield', name: '창과 방패', effect: '중앙군 대형 손실 30% 감소' },
  iron_wall: { id: 'iron_wall', name: '철벽', effect: '중앙군 측면·후방 피해 감소' },
  reins: { id: 'reins', name: '고삐', effect: '중앙군 전진 10% 느림 · 공격력 +10%' },
  comrades: { id: 'comrades', name: '전우의 호흡', effect: '여러 번 함께 싸운 지휘관들: 중앙군 공격력 +10% · 대형 손실 15% 감소' },
};

const has = (tags: Tag[] | undefined, ...wanted: Tag[]): boolean => Boolean(tags?.some(t => wanted.includes(t)));

export const centerCombos = (team: CenterTeam): ComboId[] => {
  const result: ComboId[] = [];
  if (has(team.chief, 'aggressive') && has(team.deputy, 'aggressive', 'mobile')) result.push('offensive_rhythm');
  if (has(team.chief, 'aggressive') && has(team.staff, 'cautious')) result.push('cautious_clash');
  if (has(team.deputy, 'mobile', 'aggressive') && has(team.staff, 'cautious', 'steadfast')) result.push('spear_shield');
  if (has(team.chief, 'steadfast') && (has(team.deputy, 'steadfast') || has(team.staff, 'steadfast'))) result.push('iron_wall');
  if (has(team.chief, 'cautious') && has(team.deputy, 'aggressive')) result.push('reins');
  return result;
};

// ---- army slots ----

export type Slot = 'center' | 'left' | 'right' | 'free1' | 'free2';
export const SLOTS: Slot[] = ['center', 'left', 'right', 'free1', 'free2'];
export const SLOT_NAME: Record<Slot, string> = {
  center: '중앙군',
  left: '좌익군',
  right: '우익군',
  free1: '제4군',
  free2: '제5군',
};

/** 'infantry' is sword infantry (검병). */
export type UnitKind = 'infantry' | 'spear' | 'cavalry' | 'archer';
export const KIND_NAME: Record<UnitKind, string> = { infantry: '검병', spear: '창병', cavalry: '기병', archer: '궁병' };
export const UNIT_KINDS: UnitKind[] = ['infantry', 'spear', 'cavalry', 'archer'];

export type Stance = 'attack' | 'hold';
export const STANCE_NAME: Record<Stance, string> = { attack: '공세', hold: '수비' };

/** Pre-battle Unicorn-Overlord style standing order executed autonomously by the army. */
export type GambitId = 'push' | 'hold' | 'flank' | 'support' | 'hunt_archers';
export const GAMBIT_IDS: GambitId[] = ['push', 'hold', 'flank', 'support', 'hunt_archers'];
export const GAMBITS: Record<GambitId, { name: string; icon: string; summary: string }> = {
  push: { name: '정면 돌파', icon: '➡', summary: '앞선 적을 향해 전진해 정면 교전' },
  hold: { name: '철벽 수비', icon: '🛡', summary: '자리를 지키며 다가오는 적만 상대' },
  flank: { name: '측면 우회', icon: '⤴', summary: '가장자리로 크게 돌아 적 중앙 측면을 기습' },
  support: { name: '위기 지원', icon: '✚', summary: '중앙 뒤를 따르다 흔들리는 아군 전선에 자동 출동' },
  hunt_archers: { name: '궁병 사냥', icon: '◎', summary: '보이는 적 궁병을 최우선으로 추적해 격파' },
};

export const defaultGambitFor = (slot: Slot, kind: UnitKind): GambitId => {
  if (slot === 'free1') return 'support';
  if (slot === 'free2') return kind === 'cavalry' ? 'flank' : 'support';
  if (kind === 'archer') return 'hold';
  return 'push';
};

export interface ArmyPlan {
  slot: Slot;
  kind: UnitKind;
  men: number;
  veteran: boolean;
  stance: Stance;
  /** Optional Unicorn-Overlord style pre-battle gambit. */
  gambit?: GambitId;
  /** center: [chief, deputy, staff]; wings: [commander]; free armies: []. Commander ids. */
  commanders: string[];
}

export const DEFAULT_PLAYER_PLAN: ArmyPlan[] = [
  { slot: 'center', kind: 'infantry', men: 900, veteran: true, stance: 'attack', commanders: ['karen', 'leon', 'erin'] },
  { slot: 'left', kind: 'infantry', men: 600, veteran: false, stance: 'attack', commanders: ['brita'] },
  { slot: 'right', kind: 'spear', men: 600, veteran: false, stance: 'attack', commanders: ['mira'] },
  { slot: 'free1', kind: 'archer', men: 400, veteran: false, stance: 'hold', commanders: [] },
  { slot: 'free2', kind: 'cavalry', men: 400, veteran: false, stance: 'hold', commanders: [] },
];

// ---- enemy presets ----

/** Enemy commanders are tags only. Free armies are run by the enemy general. */
export interface EnemyArmyPlan {
  slot: Slot;
  kind: UnitKind;
  men: number;
  veteran: boolean;
  stance: Stance;
  tags: Tag[];
}

export interface EnemyPreset {
  id: string;
  name: string;
  summary: string;
  armies: EnemyArmyPlan[];
  /** How readily the enemy general sends free cavalry around a flank (0..1). */
  flankEagerness: number;
}

export const ENEMY_PRESETS: EnemyPreset[] = [
  {
    id: 'mobile',
    name: '기동형 적',
    summary: '예비 기병으로 측면 우회를 노린다.',
    flankEagerness: 0.9,
    armies: [
      { slot: 'center', kind: 'infantry', men: 1050, veteran: false, stance: 'attack', tags: ['mobile'] },
      { slot: 'left', kind: 'infantry', men: 700, veteran: false, stance: 'attack', tags: ['aggressive'] },
      { slot: 'right', kind: 'spear', men: 700, veteran: false, stance: 'attack', tags: ['cautious'] },
      { slot: 'free1', kind: 'cavalry', men: 600, veteran: true, stance: 'hold', tags: [] },
      { slot: 'free2', kind: 'archer', men: 450, veteran: false, stance: 'hold', tags: [] },
    ],
  },
  {
    id: 'steadfast',
    name: '견고한 적',
    summary: '진형을 지키며 버티고, 무너진 곳을 예비대로 메운다.',
    flankEagerness: 0.2,
    armies: [
      { slot: 'center', kind: 'spear', men: 1050, veteran: true, stance: 'hold', tags: ['steadfast'] },
      { slot: 'left', kind: 'infantry', men: 700, veteran: false, stance: 'hold', tags: ['steadfast'] },
      { slot: 'right', kind: 'spear', men: 700, veteran: false, stance: 'hold', tags: ['cautious'] },
      { slot: 'free1', kind: 'infantry', men: 450, veteran: false, stance: 'hold', tags: [] },
      { slot: 'free2', kind: 'archer', men: 450, veteran: false, stance: 'hold', tags: [] },
    ],
  },
  {
    id: 'aggressive',
    name: '공세형 적',
    summary: '전 전선에서 밀고 들어오고, 무너진 적을 끝까지 쫓는다.',
    flankEagerness: 0.6,
    armies: [
      { slot: 'center', kind: 'infantry', men: 1050, veteran: true, stance: 'attack', tags: ['aggressive'] },
      { slot: 'left', kind: 'cavalry', men: 450, veteran: false, stance: 'attack', tags: ['aggressive', 'mobile'] },
      { slot: 'right', kind: 'spear', men: 700, veteran: false, stance: 'attack', tags: ['aggressive'] },
      { slot: 'free1', kind: 'cavalry', men: 350, veteran: false, stance: 'hold', tags: [] },
      { slot: 'free2', kind: 'spear', men: 600, veteran: false, stance: 'hold', tags: [] },
    ],
  },
];
