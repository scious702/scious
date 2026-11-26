// Strategic perks for campaign force commanders: each faction's vanguard and
// guard commanders receive distinct, complementary strategic specialties that
// shape logistics, sieges, defense, pincer warfare, training, and officer capture.
import type { CommanderDoctrine } from './types.ts';

export type CommanderPerkId =
  | 'siege_master'
  | 'forager'
  | 'iron_warden'
  | 'swift_raider'
  | 'diplomat_envoy'
  | 'drillmaster';

export interface CommanderPerk {
  id: CommanderPerkId;
  name: string;
  glyph: string;
  summary: string;
  /** Bonus combat power when attacking a fortified/defended territory. */
  siegeAttackBonus?: number;
  /** Food upkeep multiplier for this commander's force. */
  upkeepMul?: number;
  /** Reinforcement gold cost multiplier for this commander's force. */
  reinforceCostMul?: number;
  /** Extra unrest decay per round where this commander garrisons an owned territory. */
  garrisonUnrestDecay?: number;
  /** Bonus combat power when defending. */
  defenseBonus?: number;
  /** Bonus combat power when attacking (or all-around for drillmaster). */
  attackBonus?: number;
  /** Extra combat bonus during a 2-force pincer attack. */
  pincerBonus?: number;
  /** Bonus chance to capture an enemy officer upon battle victory. */
  captureChanceBonus?: number;
  /** Cost multiplier when recruiting captured enemy officers. */
  recruitCostMul?: number;
  /** Number of field battles needed for this commander's force to reach veteran status. */
  veteranBattles?: number;
}

export const COMMANDER_PERKS: Record<CommanderPerkId, CommanderPerk> = {
  siege_master: {
    id: 'siege_master',
    name: '공성 달인',
    glyph: '🧱',
    summary: '방어 보정이 있는 적 영지 공격 시 전투력 +6%',
    siegeAttackBonus: 0.06,
  },
  forager: {
    id: 'forager',
    name: '보급 능통',
    glyph: '🌾',
    summary: '해당 부대 군량 소비 -25% · 병력 보충비 -15%',
    upkeepMul: 0.75,
    reinforceCostMul: 0.85,
  },
  iron_warden: {
    id: 'iron_warden',
    name: '철벽 수비',
    glyph: '🛡',
    summary: '방어전 전투력 +8% · 주둔 아군 영지 민심 추가 -4 안정',
    defenseBonus: 0.08,
    garrisonUnrestDecay: 4,
  },
  swift_raider: {
    id: 'swift_raider',
    name: '기동 강습',
    glyph: '⚡',
    summary: '공격전 전투력 +6% · 2부대 협공 시 추가 +6%',
    attackBonus: 0.06,
    pincerBonus: 0.06,
  },
  diplomat_envoy: {
    id: 'diplomat_envoy',
    name: '설득의 명수',
    glyph: '🕊',
    summary: '승전 시 적장 생포 확률 +15% · 포로 등용비 -25%',
    captureChanceBonus: 0.15,
    recruitCostMul: 0.75,
  },
  drillmaster: {
    id: 'drillmaster',
    name: '정예 조련',
    glyph: '⚔',
    summary: '전투 1회 만에 베테랑 승급 · 야전 전투력 +5%',
    attackBonus: 0.05,
    defenseBonus: 0.05,
    veteranBattles: 1,
  },
};

const VANGUARD_POOL: readonly CommanderPerkId[] = ['siege_master', 'swift_raider', 'drillmaster', 'diplomat_envoy'];
const GUARD_POOL: readonly CommanderPerkId[] = ['iron_warden', 'forager', 'diplomat_envoy', 'drillmaster'];
const ALL_PERKS: readonly CommanderPerkId[] = ['siege_master', 'forager', 'iron_warden', 'swift_raider', 'diplomat_envoy', 'drillmaster'];

const hashString = (input: string): number => {
  let h = 2166136261;
  for (const ch of input) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h >>> 0;
};

/**
 * Deterministically maps any campaign commander id to a strategic perk.
 * Every faction's vanguard and guard commanders are guaranteed to hold distinct perks.
 */
export const commanderPerkOf = (commanderId: string, doctrine?: CommanderDoctrine): CommanderPerk => {
  if (commanderId.endsWith('_vanguard_commander')) {
    const base = commanderId.slice(0, -'_vanguard_commander'.length);
    const id = VANGUARD_POOL[hashString(base) % VANGUARD_POOL.length];
    return COMMANDER_PERKS[id];
  }
  if (commanderId.endsWith('_guard_commander')) {
    const base = commanderId.slice(0, -'_guard_commander'.length);
    const vId = VANGUARD_POOL[hashString(base) % VANGUARD_POOL.length];
    const gChoices = GUARD_POOL.filter(p => p !== vId);
    const id = gChoices[hashString(`${base}:guard`) % gChoices.length];
    return COMMANDER_PERKS[id];
  }
  if (doctrine === 'aggressive') return COMMANDER_PERKS[hashString(commanderId) % 2 === 0 ? 'swift_raider' : 'siege_master'];
  if (doctrine === 'cautious') return COMMANDER_PERKS[hashString(commanderId) % 2 === 0 ? 'iron_warden' : 'forager'];
  return COMMANDER_PERKS[ALL_PERKS[hashString(commanderId) % ALL_PERKS.length]];
};
