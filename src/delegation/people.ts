// Generals for the delegation game. Each has a fixed identity (archetype) and
// a random life that decides who they really are this time: temperament,
// skill, honesty, ambition. The player never sees those; they see records,
// reputation and rumors that came out of that life (design §5).
import type { AbilityId, Commander, Tag } from '../arena/roster.ts';

export interface Rng { next: () => number }

export const makeRng = (seed: number): Rng => {
  let s = seed | 0;
  return {
    next: () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
};

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng.next() * list.length)];

/** Who a general really is. Hidden from the player. */
export interface HiddenSelf {
  tags: Tag[];
  ability: AbilityId;
  /** Real skill at the head of an army, about 0.8–1.25. */
  prowess: number;
  /** 0–1: how truthfully they report their own failures. */
  honesty: number;
  /** 0–1: how much they want glory and command (pursues, takes risks under full authority). */
  ambition: number;
}

/** What the player can learn about someone. `true` is hidden: only the player's own experience tells. */
export interface KnownItem {
  kind: 'record' | 'reputation' | 'rumor' | 'observed';
  text: string;
  /** Hidden: is this actually so? Never shown. */
  true: boolean;
  /** When the player learned it: 0 = known from the start, n = after mission n. */
  learnedAt: number;
}

export interface General {
  id: string;
  name: string;
  /** Public, fixed: how people introduce them. */
  title: string;
  age: number;
  hidden: HiddenSelf;
  known: KnownItem[];
  wounded: boolean;
}

interface LifeStep {
  /** Public trace this step leaves (if any). */
  item?: Omit<KnownItem, 'learnedAt'>;
  apply: (h: HiddenSelf) => void;
}

const addTag = (h: HiddenSelf, tag: Tag) => { if (!h.tags.includes(tag)) h.tags.push(tag); };
const dropTag = (h: HiddenSelf, tag: Tag) => { h.tags = h.tags.filter(t => t !== tag); };

/** Fixed identities. The life below each one varies from game to game. */
interface Archetype {
  id: string;
  name: string;
  title: string;
  age: [number, number];
  base: HiddenSelf;
  youth: LifeStep[];
  career: LifeStep[];
  turning: LifeStep[];
  rare: LifeStep[];
}

const ARCHETYPES: Archetype[] = [
  {
    id: 'harald',
    name: '하랄트',
    title: '광산 수비대 출신 노장',
    age: [48, 58],
    base: { tags: ['steadfast'], ability: 'shield_wall', prowess: 1, honesty: 0.8, ambition: 0.2 },
    youth: [
      { item: { kind: 'record', text: '광산 갱도 붕괴 때 열두 명을 끌어내고 마지막으로 나왔다는 기록이 있다.', true: true }, apply: h => { h.honesty += 0.1; } },
      { item: { kind: 'reputation', text: '젊어서는 다혈질이라 상관과 자주 부딪쳤다는 말이 있다.', true: true }, apply: h => { addTag(h, 'aggressive'); } },
    ],
    career: [
      { item: { kind: 'record', text: '북쪽 고개 수비를 열한 해 동안 맡아 한 번도 내주지 않았다.', true: true }, apply: h => { h.prowess += 0.08; } },
      { item: { kind: 'record', text: '수비대장 시절 보급 장부가 맞지 않아 한 차례 문책을 받았다.', true: true }, apply: h => { h.honesty -= 0.25; } },
      { item: { kind: 'reputation', text: '병사들이 "하랄트 밑에선 죽지 않는다"고 말한다고 한다.', true: true }, apply: h => { addTag(h, 'cautious'); } },
    ],
    turning: [
      { item: { kind: 'rumor', text: '아들을 전장에서 잃은 뒤로 무모한 공격을 극도로 꺼린다는 소문이 있다.', true: true }, apply: h => { addTag(h, 'cautious'); dropTag(h, 'aggressive'); h.ambition -= 0.1; } },
      { item: { kind: 'rumor', text: '아들을 전장에서 잃은 뒤로 무모한 공격을 극도로 꺼린다는 소문이 있다.', true: false }, apply: h => { addTag(h, 'aggressive'); h.ambition += 0.2; } },
      { apply: h => { h.prowess -= 0.12; } },
    ],
    rare: [
      { item: { kind: 'rumor', text: '젊을 때 대마궁 얕은 층에서 길드 분쟁을 막았다는 얘기가 돈다. 확인된 적은 없다.', true: true }, apply: h => { addTag(h, 'perceptive'); h.prowess += 0.1; } },
    ],
  },
  {
    id: 'seren',
    name: '세렌',
    title: '기병대를 이끄는 젊은 귀족',
    age: [24, 31],
    base: { tags: ['mobile'], ability: 'intercept', prowess: 1, honesty: 0.6, ambition: 0.6 },
    youth: [
      { item: { kind: 'reputation', text: '어려서부터 말을 다뤄 기마 시합에서 이름을 알렸다.', true: true }, apply: h => { h.prowess += 0.05; } },
      { item: { kind: 'reputation', text: '집안의 기대를 한 몸에 받고 자랐고, 그 기대를 버거워한다는 말이 있다.', true: true }, apply: h => { h.ambition += 0.2; } },
    ],
    career: [
      { item: { kind: 'record', text: '국경 도적 소탕에서 적 측면을 돌아 단번에 무너뜨린 기록이 있다.', true: true }, apply: h => { addTag(h, 'aggressive'); h.prowess += 0.06; } },
      { item: { kind: 'record', text: '첫 지휘에서 퇴각하는 적을 쫓다가 매복에 걸려 병력 절반을 잃었다.', true: true }, apply: h => { addTag(h, 'aggressive'); h.prowess -= 0.08; } },
      { item: { kind: 'rumor', text: '공을 세우려고 보고서를 부풀린다는 소문이 있다.', true: false }, apply: h => { h.honesty += 0.15; } },
      { item: { kind: 'rumor', text: '공을 세우려고 보고서를 부풀린다는 소문이 있다.', true: true }, apply: h => { h.honesty -= 0.35; h.ambition += 0.15; } },
    ],
    turning: [
      { item: { kind: 'reputation', text: '나이 든 참모의 말을 잘 듣는 편이라는 평이 있다.', true: true }, apply: h => { addTag(h, 'cautious'); dropTag(h, 'aggressive'); } },
      { apply: h => { h.ambition += 0.15; } },
    ],
    rare: [
      { item: { kind: 'rumor', text: '대마궁 변경 수색에서 홀로 살아 돌아왔고, 그 뒤 사람이 달라졌다는 얘기가 있다.', true: true }, apply: h => { addTag(h, 'perceptive'); h.prowess += 0.12; } },
    ],
  },
  {
    id: 'ivor',
    name: '이보르',
    title: '평민 출신 참모',
    age: [33, 42],
    base: { tags: ['cautious'], ability: 'predict', prowess: 0.95, honesty: 0.7, ambition: 0.4 },
    youth: [
      { item: { kind: 'record', text: '대장간 집 아들로, 독학으로 지도를 익혀 측량대에 들어갔다.', true: true }, apply: h => { addTag(h, 'perceptive'); } },
      { item: { kind: 'reputation', text: '말수가 적고 남의 공을 가로채지 않는다는 평이 있다.', true: true }, apply: h => { h.honesty += 0.15; } },
    ],
    career: [
      { item: { kind: 'record', text: '참모로 있던 군단이 강을 건너는 적을 여울목에서 막은 일이 있다. 계획은 그가 짰다고 한다.', true: true }, apply: h => { h.prowess += 0.1; } },
      { item: { kind: 'reputation', text: '직접 군대를 이끈 경험은 거의 없다.', true: true }, apply: h => { h.prowess -= 0.08; } },
      { item: { kind: 'rumor', text: '귀족 장군들을 속으로 업신여기고, 지휘권을 몹시 원한다는 소문이 있다.', true: true }, apply: h => { h.ambition += 0.35; h.honesty -= 0.15; } },
      { item: { kind: 'rumor', text: '귀족 장군들을 속으로 업신여기고, 지휘권을 몹시 원한다는 소문이 있다.', true: false }, apply: h => { h.ambition -= 0.1; } },
    ],
    turning: [
      { item: { kind: 'record', text: '모험가 길드의 에르툼 운반로를 지키는 계약 호위대를 맡은 적이 있다.', true: true }, apply: h => { addTag(h, 'steadfast'); } },
      { apply: h => { dropTag(h, 'cautious'); addTag(h, 'aggressive'); } },
    ],
    rare: [
      { item: { kind: 'rumor', text: '한때 이웃 나라 첩보와 선이 닿아 있었다는 수군거림이 있다.', true: false }, apply: h => { h.honesty -= 0.05; } },
    ],
  },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Plays out one life: a youth step, one or two career steps, maybe a turning point, rarely a rare past. */
const live = (a: Archetype, rng: Rng): General => {
  const hidden: HiddenSelf = { ...a.base, tags: [...a.base.tags] };
  const known: KnownItem[] = [];
  const take = (step: LifeStep) => {
    step.apply(hidden);
    if (step.item) known.push({ ...step.item, learnedAt: 0 });
  };
  take(pick(rng, a.youth));
  const careers = [...a.career];
  for (let i = 0; i < (rng.next() < 0.6 ? 2 : 1); i++) {
    const at = Math.floor(rng.next() * careers.length);
    take(careers.splice(at, 1)[0]);
  }
  if (rng.next() < 0.7) take(pick(rng, a.turning));
  if (rng.next() < 0.25) take(pick(rng, a.rare));
  hidden.prowess = Math.round(clamp(hidden.prowess + (rng.next() - 0.5) * 0.1, 0.8, 1.25) * 100) / 100;
  hidden.honesty = Math.round(clamp(hidden.honesty, 0, 1) * 100) / 100;
  hidden.ambition = Math.round(clamp(hidden.ambition, 0, 1) * 100) / 100;
  if (hidden.tags.length > 2) hidden.tags = hidden.tags.slice(-2);
  // A temperament the people around them talk about, right or wrong.
  const [lo, hi] = a.age;
  return {
    id: a.id,
    name: a.name,
    title: a.title,
    age: lo + Math.floor(rng.next() * (hi - lo + 1)),
    hidden,
    known: dedupe(known),
    wounded: false,
  };
};

const dedupe = (items: KnownItem[]): KnownItem[] => items.filter((it, i) => items.findIndex(o => o.text === it.text) === i);

export const createGenerals = (seed: number): General[] => {
  const rng = makeRng(seed ^ 0x51ed);
  return ARCHETYPES.map(a => live(a, rng));
};

/** The general as a battle commander (hidden self included: the battle is the real world). */
export const asCommander = (g: General): Commander => ({
  id: g.id,
  name: g.name,
  tags: [...g.hidden.tags],
  ability: g.hidden.ability,
  line: '',
  prowess: g.hidden.prowess,
});

/** What the player may see of a general: never the hidden self. */
export interface Dossier {
  id: string;
  name: string;
  title: string;
  age: number;
  wounded: boolean;
  items: { kind: KnownItem['kind']; text: string; learnedAt: number }[];
}

export const dossier = (g: General): Dossier => ({
  id: g.id,
  name: g.name,
  title: g.title,
  age: g.age,
  wounded: g.wounded,
  items: g.known.map(({ kind, text, learnedAt }) => ({ kind, text, learnedAt })),
});
