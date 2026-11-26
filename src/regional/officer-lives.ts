// Hidden lives for the player's campaign officers (the "첫 위임" idea brought
// to the western campaign). Each officer gets, per game, a hidden self —
// real skill, honesty, ambition, temperament — set by a few life steps. The
// player learns only the public traces (records, reputation, rumors; rumors
// may be false) and what they see when they hand the officer an army.
// Life lines were first drafted by DeepSeek, then checked against docs/LORE.md.
import { makeRng, type General, type HiddenSelf, type KnownItem } from '../delegation/people.ts';
import { generalPick, writeReport, type Autonomy, type Mission, type MissionReport } from '../delegation/campaign.ts';
import type { AbilityId, ArmyPlan, Tag } from '../arena/roster.ts';
import { createBattle, runHeadless, type Battle } from '../arena/sim.ts';
import { normalizeFieldPlan, type FieldBattleOrders, type FieldBattleSetup } from './field-battle.ts';
import { RegionalCommandError } from './transitions.ts';
import type { FactionId, RegionalWorldState, TerritoryId } from './types.ts';

export interface OfficerLife { hidden: HiddenSelf; known: KnownItem[] }

type Effect = 'honest_up' | 'honest_down' | 'ambition_up' | 'ambition_down' | 'prowess_up' | 'prowess_down'
  | 'aggressive' | 'cautious' | 'steadfast' | 'perceptive';

const STEPS: { kind: KnownItem['kind']; effect: Effect; text: string }[] = [
  { kind: 'record', effect: 'honest_up', text: "국경 요새 보급 장부에서 남은 곡물 12섬을 남김없이 보고했다." },
  { kind: 'reputation', effect: 'honest_up', text: "대마궁 얕은 층에서 주운 은물 한 병을 길드 금고에 전부 맡겼다는 평판이 있다." },
  { kind: 'rumor', effect: 'honest_up', text: "강 여울목 호위 중 도망친 짐꾼의 몫까지 자기 보수에서 채워 주었다는 소문이 있다." },
  { kind: 'record', effect: 'honest_down', text: "광산 호위 보고서에 습격 횟수를 실제보다 두 번 줄여 적었다." },
  { kind: 'reputation', effect: 'honest_down', text: "보급 장부의 은물 수량을 맞추려고 폐광 손실을 장부 밖으로 돌렸다는 평판이 있다." },
  { kind: 'rumor', effect: 'honest_down', text: "대마궁 입구 검문 기록에서 실종자 수를 일부러 빼고 보고했다는 소문이 있다." },
  { kind: 'record', effect: 'ambition_up', text: "길드 호위 공적을 대마궁 심층 탐사대 추천서에 앞세워 제출했다." },
  { kind: 'reputation', effect: 'ambition_up', text: "국경 요새 근무를 명예 승진의 발판으로만 여겼다는 평판이 있다." },
  { kind: 'rumor', effect: 'ambition_up', text: "기병 시합 우승 뒤 왕실 교관 자리를 얻으려 줄을 댔다는 소문이 있다." },
  { kind: 'record', effect: 'ambition_down', text: "광산 호위대의 지휘 보직을 두 번 사양하고 현장 순찰을 택했다." },
  { kind: 'reputation', effect: 'ambition_down', text: "대마궁 얕은 층에서 큰 공을 세우고도 훈장 추천을 다른 대원에게 넘겼다는 평판이 있다." },
  { kind: 'rumor', effect: 'ambition_down', text: "은물 운송 책임을 맡고도 길드 고위직 제안을 조용히 거절했다는 소문이 있다." },
  { kind: 'record', effect: 'prowess_up', text: "강 여울목에서 습격당한 호위대를 이끌고 반격해 짐마차 전부를 지켜냈다." },
  { kind: 'reputation', effect: 'prowess_up', text: "대마궁 얕은 층의 야수 소굴을 소규모 정찰대로 제압했다는 평판이 있다." },
  { kind: 'rumor', effect: 'prowess_up', text: "국경 요새 방어전에서 창이 부러진 뒤에도 성벽 아래 적을 몰아냈다는 소문이 있다." },
  { kind: 'record', effect: 'prowess_down', text: "기병 시합 첫 출전에서 낙마해 예선 탈락을 기록했다." },
  { kind: 'reputation', effect: 'prowess_down', text: "대마궁 심층 첫 탐사에서 길을 잃어 구조대의 도움을 받았다는 평판이 있다." },
  { kind: 'rumor', effect: 'prowess_down', text: "광산 습격 때 지휘를 맡았으나 대열을 잃어 호위대 절반이 흩어졌다는 소문이 있다." },
  { kind: 'record', effect: 'aggressive', text: "강 여울목 습격 뒤 도주한 약탈자들을 밤새 추격해 강 건너까지 밀어붙였다." },
  { kind: 'reputation', effect: 'aggressive', text: "대마궁 얕은 층에서 물러나라는 신호를 무시하고 통로 끝까지 밀고 들어갔다는 평판이 있다." },
  { kind: 'rumor', effect: 'aggressive', text: "국경 요새에서 적 정찰대를 발견하자 지원을 기다리지 않고 성문을 열고 나가 쫓았다는 소문이 있다." },
  { kind: 'record', effect: 'cautious', text: "광산 호위대를 보내기 전에 폐갱 통로 두 곳을 먼저 살피고 우회로를 정했다." },
  { kind: 'reputation', effect: 'cautious', text: "대마궁 입구에서 에르투스 기류가 뒤집힌 날에는 탐사 일정을 하루 늦췄다는 평판이 있다." },
  { kind: 'rumor', effect: 'cautious', text: "강 여울목 호위에서 물안개가 짙어지자 짐마차를 세우고 날이 밝을 때까지 기다렸다는 소문이 있다." },
  { kind: 'record', effect: 'steadfast', text: "국경 요새 보급로가 끊긴 열흘 동안 성문을 닫고 배급량을 줄여 버텼다." },
  { kind: 'reputation', effect: 'steadfast', text: "대마궁 얕은 층 붕괴 사고에서 대원들을 차례로 내보내고 마지막까지 통로를 지켰다는 평판이 있다." },
  { kind: 'rumor', effect: 'steadfast', text: "광산 호위 중 눈보라가 몰아쳐도 은물 수레를 버리지 않고 산길을 넘었다는 소문이 있다." },
  { kind: 'record', effect: 'perceptive', text: "길드 호위 출발 전에 마부의 신발에 묻은 은물 얼룩를 보고 숨은 밀수품을 찾아냈다." },
  { kind: 'reputation', effect: 'perceptive', text: "대마궁 얕은 층의 공기 흐름 변화만으로 함정 구간을 짚어냈다는 평판이 있다." },
  { kind: 'rumor', effect: 'perceptive', text: "강 여울목 건너편 새소리가 끊긴 것을 눈치채고 매복을 피해 호위대를 돌렸다는 소문이 있다." },
];

const TAG_ABILITY: Partial<Record<Tag, AbilityId>> = { steadfast: 'shield_wall', aggressive: 'frontal_push', perceptive: 'predict', cautious: 'shield_wall', mobile: 'intercept' };

const apply = (h: HiddenSelf, e: Effect): void => {
  const tag = (t: Tag) => { if (!h.tags.includes(t)) h.tags.push(t); };
  if (e === 'honest_up') h.honesty += 0.2;
  else if (e === 'honest_down') h.honesty -= 0.3;
  else if (e === 'ambition_up') h.ambition += 0.25;
  else if (e === 'ambition_down') h.ambition -= 0.2;
  else if (e === 'prowess_up') h.prowess += 0.08;
  else if (e === 'prowess_down') h.prowess -= 0.08;
  else if (e === 'aggressive') { tag('aggressive'); h.tags = h.tags.filter(t => t !== 'cautious'); }
  else if (e === 'cautious') { tag('cautious'); h.tags = h.tags.filter(t => t !== 'aggressive'); }
  else tag(e);
};

const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100;

const hash = (s: string): number => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };

export const lifeKey = (factionId: FactionId, commanderId: string): string => `${factionId}:${commanderId}`;

/** One officer's life, from the world seed and who they are. Same seed, same life. */
export const liveOfficerLife = (seed: number, factionId: FactionId, commanderId: string): OfficerLife => {
  const rng = makeRng((seed ^ hash(lifeKey(factionId, commanderId))) >>> 0);
  const hidden: HiddenSelf = { tags: [], ability: 'shield_wall', prowess: 0.95 + rng.next() * 0.15, honesty: 0.45 + rng.next() * 0.4, ambition: 0.2 + rng.next() * 0.45 };
  const known: KnownItem[] = [];
  const pool = [...STEPS];
  const steps = 2 + (rng.next() < 0.5 ? 1 : 0);
  for (let i = 0; i < steps; i++) {
    const step = pool.splice(Math.floor(rng.next() * pool.length), 1)[0];
    // A rumor is sometimes just talk: it is told, but it did not happen.
    const happened = step.kind !== 'rumor' || rng.next() < 0.65;
    if (happened) apply(hidden, step.effect);
    known.push({ kind: step.kind, text: step.text, true: happened, learnedAt: 0 });
  }
  hidden.prowess = clamp(hidden.prowess + (rng.next() - 0.5) * 0.1, 0.8, 1.25);
  hidden.honesty = clamp(hidden.honesty, 0, 1);
  hidden.ambition = clamp(hidden.ambition, 0, 1);
  hidden.tags = hidden.tags.slice(-2);
  hidden.ability = TAG_ABILITY[hidden.tags[0]] ?? 'shield_wall';
  return { hidden, known };
};

/** Gives every commander of this faction a hidden life. Called once at campaign start. */
export const createOfficerLives = (world: RegionalWorldState, factionId: FactionId): Record<string, OfficerLife> => {
  const out: Record<string, OfficerLife> = {};
  const ids = new Set(Object.values(world.forces).filter(f => f.factionId === factionId).map(f => f.commanderId));
  for (const id of [...ids].sort()) out[lifeKey(factionId, id)] = liveOfficerLife(world.seed, factionId, id);
  return out;
};

export const officerLife = (world: RegionalWorldState, factionId: FactionId, commanderId: string): OfficerLife | undefined =>
  world.lives?.[lifeKey(factionId, commanderId)];

/** What the player may read about an officer: never the hidden self, never whether a rumor is true. */
export const officerDossier = (world: RegionalWorldState, factionId: FactionId, commanderId: string) =>
  (officerLife(world, factionId, commanderId)?.known ?? []).map(({ kind, text, learnedAt }) => ({ kind, text, learnedAt }));

// ---- handing a field battle to the officer ----

/** The force commander fights the battle by their own lights; the orders replay it exactly. */
export const delegateFieldBattle = (
  world: RegionalWorldState, factionId: FactionId, setup: FieldBattleSetup, plan: ArmyPlan[], autonomy: Autonomy,
): FieldBattleOrders => {
  const life = officerLife(world, factionId, setup.forceCommanderId);
  if (!life) throw new RegionalCommandError('this officer has no record to act on');
  const fixed = normalizeFieldPlan(setup, plan);
  const b = createBattle(setup.seed, fixed, setup.enemy, {
    terrain: setup.terrainId, roster: setup.roster, defenderBonus: setup.enemyBonus, attackerBonus: setup.playerBonus, bonds: setup.bonds,
    reserveGeneral: autonomy === 'full',
  });
  runHeadless(b, generalPick(asGeneral(setup, life), autonomy));
  return { plan, inputs: [...b.inputs], autonomy };
};

const asGeneral = (setup: FieldBattleSetup, life: OfficerLife): General => ({
  id: setup.forceCommanderId,
  name: setup.roster.find(c => c.id === setup.forceCommanderId)?.name ?? setup.forceCommanderId,
  title: '', age: 0, hidden: life.hidden, known: life.known, wounded: false,
});

/** The officer's report of a battle they were handed, with what witnesses say. */
export const delegatedReport = (
  world: RegionalWorldState, factionId: FactionId, setup: FieldBattleSetup, orders: FieldBattleOrders, battle: Battle,
): MissionReport | undefined => {
  const life = officerLife(world, factionId, setup.forceCommanderId);
  if (!life || !orders.autonomy) return undefined;
  const place = world.territories[setup.territoryId]?.name.split(' · ').at(-1) ?? setup.territoryId;
  const mission = { id: `R${world.round}:${setup.territoryId}`, title: `R${world.round} ${place}`, place } as Mission;
  const objective = setup.role === 'attacker' ? 'destroy' : 'hold';
  return writeReport(undefined as never, mission, asGeneral(setup, life), { generalId: setup.forceCommanderId, objective, autonomy: orders.autonomy }, battle);
};

/** What the player saw of the officer this time goes into their record. */
export const learnFromReport = (world: RegionalWorldState, factionId: FactionId, commanderId: string, report: MissionReport): void => {
  const life = officerLife(world, factionId, commanderId);
  if (!life) return;
  for (const text of report.observed) life.known.push({ kind: 'observed', text, true: true, learnedAt: world.round });
};

/** Records a concise observed battle memory for a direct 3-unit Grand Battle. */
export const recordGrandObservation = (
  world: RegionalWorldState,
  factionId: FactionId,
  commanderId: string,
  territoryId: TerritoryId,
  won: boolean,
  draw: boolean,
  lossRate: number,
  leaderWounded: boolean,
): void => {
  const life = officerLife(world, factionId, commanderId);
  if (!life) return;
  const place = world.territories[territoryId]?.name.split(' · ').at(-1) ?? territoryId;
  const summary = draw
    ? `R${world.round} ${place}: 승부를 가리지 못하고 전선을 정리했다.`
    : won
      ? lossRate <= 0.16
        ? `R${world.round} ${place}: 적은 손실로 적 전선을 깔끔하게 돌파했다.`
        : `R${world.round} ${place}: 격전 끝에 승리를 거두었다.`
      : leaderWounded
        ? `R${world.round} ${place}: 선두에서 버티다 부상을 입고 물러섰다.`
        : `R${world.round} ${place}: 적의 반격에 밀려 후퇴했다.`;
  life.known.push({ kind: 'observed', text: summary, true: true, learnedAt: world.round });
};

// ---- couriers: a report takes as long as a rider to reach the court ----

export interface Courier {
  factionId: FactionId;
  commanderId: string;
  /** Where the battle was. */
  territoryId: TerritoryId;
  sentRound: number;
  arriveRound: number;
  report: MissionReport;
  /** Arrived at court (the record has learned it). */
  arrived: boolean;
  /** The player has read it. */
  read: boolean;
}

/** The court sits in the territory the ruler held first; if it falls, it moves to another own territory. */
export const courtOf = (world: RegionalWorldState, factionId: FactionId): TerritoryId | undefined => {
  const seat = world.courts?.[factionId];
  if (seat && world.territories[seat]?.ownerFactionId === factionId) return seat;
  return Object.values(world.territories).filter(t => t.ownerFactionId === factionId).map(t => t.id).sort()[0];
};

export const createCourts = (world: RegionalWorldState): Record<FactionId, TerritoryId> => {
  const out: Record<FactionId, TerritoryId> = {};
  for (const f of world.factionOrder) { const c = courtOf(world, f); if (c) out[f] = c; }
  return out;
};

/** Steps between two territories along the map's adjacencies. */
export const hops = (world: RegionalWorldState, from: TerritoryId, to: TerritoryId): number => {
  if (from === to) return 0;
  const seen = new Set([from]);
  let frontier = [from];
  for (let d = 1; frontier.length > 0 && d < 50; d++) {
    const next: TerritoryId[] = [];
    for (const id of frontier) for (const n of world.territories[id]?.adjacentTerritoryIds ?? []) {
      if (n === to) return d;
      if (!seen.has(n)) { seen.add(n); next.push(n); }
    }
    frontier = next;
  }
  return 50;
};

/** Rounds a rider needs from the battlefield to the court: next door is the same day, then a round per two steps. */
export const courierRounds = (world: RegionalWorldState, factionId: FactionId, territoryId: TerritoryId): number => {
  const court = courtOf(world, factionId);
  if (!court) return 0;
  return Math.max(0, Math.ceil((hops(world, court, territoryId) - 1) / 2));
};

/** Sends the report on its way; one that needs no road arrives at once. */
export const sendCourier = (world: RegionalWorldState, factionId: FactionId, commanderId: string, territoryId: TerritoryId, report: MissionReport): Courier => {
  const delay = courierRounds(world, factionId, territoryId);
  const courier: Courier = { factionId, commanderId, territoryId, sentRound: world.round, arriveRound: world.round + delay, report, arrived: false, read: false };
  (world.couriers ??= []).push(courier);
  if (delay === 0) deliverCouriers(world);
  return courier;
};

/** Reports whose rider reached the court: the officer's record learns what they showed. */
export const deliverCouriers = (world: RegionalWorldState): Courier[] => {
  const arrived: Courier[] = [];
  for (const c of world.couriers ?? []) {
    if (c.arrived || c.arriveRound > world.round) continue;
    c.arrived = true;
    learnFromReport(world, c.factionId, c.commanderId, c.report);
    arrived.push(c);
  }
  // Keep the road short: read reports older than ten rounds are dropped.
  if (world.couriers) world.couriers = world.couriers.filter(c => !c.read || world.round - c.arriveRound < 10);
  return arrived;
};
