// Battle screen controller: the pre-battle plan, the running battle and its
// clock. Used two ways: the free-standing battle arena (pick any enemy and
// field), and campaign field battles (setup fixed by the world, result sent
// back to the campaign). Like Game, it never touches the DOM.
import { COMMANDERS, DEFAULT_PLAYER_PLAN, ENEMY_PRESETS, SLOTS, type ArmyPlan, type Commander, type EnemyPreset, type Slot, type Stance, type UnitKind } from '../arena/roster.ts';
import { TERRAINS, TICKS_PER_SECOND, choose, createBattle, orderFree, step, type Battle, type BattleOptions, type Lane } from '../arena/sim.ts';
import { normalizeFieldPlan, type FieldBattleOrders, type FieldBattleSetup } from '../regional/index.ts';

export type ArenaPhase = 'setup' | 'battle' | 'result';
export const SPEEDS = [0, 1, 2, 4, 8] as const;
export type Speed = (typeof SPEEDS)[number];

/** How many commanders each slot takes. */
export const SLOT_SEATS: Record<Slot, number> = { center: 3, left: 1, right: 1, free1: 0, free2: 0 };

const clonePlan = (plan: ArmyPlan[]): ArmyPlan[] => plan.map(p => ({ ...p, commanders: [...p.commanders] }));

/** A campaign field battle: the world fixed the setup; the result goes back to it. */
export interface CampaignBattle {
  setup: FieldBattleSetup;
  finish: (orders: FieldBattleOrders) => void;
  /** Label of the button that hands the result back. */
  doneLabel: string;
  /** Hand the battle to the force commander instead (campaign officers with a record). */
  delegate?: (plan: ArmyPlan[], autonomy: 'strict' | 'limited' | 'full') => FieldBattleOrders;
}

/** Default plan for a campaign battle: force commander leads the center, healthy officers fill the rest. */
const campaignPlan = (setup: FieldBattleSetup): ArmyPlan[] => {
  const free = setup.roster.filter(c => c.id !== setup.forceCommanderId && !setup.unavailable.includes(c.id)).map(c => c.id);
  const seats: Record<Slot, string[]> = {
    center: [setup.forceCommanderId, free[0] ?? '', free[1] ?? ''],
    left: [free[2] ?? ''],
    right: [free[3] ?? ''],
    free1: [],
    free2: [],
  };
  // Defending: the line holds its ground and lets the enemy come.
  const stance = (p: ArmyPlan): Stance => setup.role === 'defender' && !p.slot.startsWith('free') ? 'hold' : p.stance;
  return DEFAULT_PLAYER_PLAN.map(p => ({ ...p, stance: stance(p), men: setup.men[p.slot], veteran: setup.veteran, commanders: seats[p.slot] }));
};

export class Arena {
  active = false;
  phase: ArenaPhase = 'setup';
  plan: ArmyPlan[] = clonePlan(DEFAULT_PLAYER_PLAN);
  presetId = ENEMY_PRESETS[0].id;
  terrainId = TERRAINS[0].id;
  seed = 1;
  battle: Battle | null = null;
  speed: Speed = 1;
  campaign: CampaignBattle | null = null;

  private timer: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private carry = 0;
  private lastPanel = 0;

  /**
   * onChange: redraw the whole frame (panel text). onFrame: redraw only the
   * stage canvas, called every animation step while the battle runs.
   */
  constructor(private readonly onChange: () => void, private readonly onFrame: () => void) {}

  /** Commanders this battle can use. */
  get roster(): Commander[] { return this.campaign?.setup.roster ?? COMMANDERS; }
  commander(id: string | undefined): Commander | undefined { return this.roster.find(c => c.id === id); }
  isUnavailable(id: string): boolean { return Boolean(this.campaign?.setup.unavailable.includes(id)); }
  get enemy(): EnemyPreset { return this.campaign?.setup.enemy ?? ENEMY_PRESETS.find(p => p.id === this.presetId) ?? ENEMY_PRESETS[0]; }

  open(): void {
    this.campaign = null;
    this.plan = clonePlan(DEFAULT_PLAYER_PLAN);
    this.active = true;
    this.phase = 'setup';
    this.onChange();
  }

  /** Opens the battle screen for a campaign contact. */
  openCampaign(
    setup: FieldBattleSetup, finish: (orders: FieldBattleOrders) => void, doneLabel = '결과를 전략 지도에 반영',
    delegate?: CampaignBattle['delegate'],
  ): void {
    this.stopClock();
    this.campaign = { setup, finish, doneLabel, ...(delegate ? { delegate } : {}) };
    this.plan = campaignPlan(setup);
    this.seed = setup.seed;
    this.terrainId = setup.terrainId;
    this.battle = null;
    this.active = true;
    this.phase = 'setup';
    this.onChange();
  }

  close(): void {
    this.stopClock();
    this.active = false;
    this.battle = null;
    this.campaign = null;
    this.phase = 'setup';
    this.onChange();
  }

  /** Campaign: the force commander fights it by their own lights; the report comes back on the map. */
  handOver(autonomy: 'strict' | 'limited' | 'full'): void {
    const campaign = this.campaign;
    if (!campaign?.delegate || this.phase !== 'setup') return;
    const orders = campaign.delegate(clonePlan(this.plan), autonomy);
    this.close();
    campaign.finish(orders);
  }

  /** Campaign: hand the fought battle to the world and leave the battle screen. */
  report(): void {
    const campaign = this.campaign;
    const battle = this.battle;
    if (!campaign || !battle?.result) return;
    const orders: FieldBattleOrders = { plan: clonePlan(this.plan), inputs: [...battle.inputs] };
    this.close();
    campaign.finish(orders);
  }

  // ---- plan editing ----

  setKind(slot: Slot, kind: UnitKind): void { this.army(slot).kind = kind; this.onChange(); }
  setStance(slot: Slot, stance: Stance): void { this.army(slot).stance = stance; this.onChange(); }
  setPreset(id: string): void { if (!this.campaign && ENEMY_PRESETS.some(p => p.id === id)) this.presetId = id; this.onChange(); }
  setTerrain(id: string): void { if (!this.campaign && TERRAINS.some(t => t.id === id)) this.terrainId = id; this.onChange(); }
  setSeed(seed: number): void { if (!this.campaign && Number.isFinite(seed)) this.seed = Math.trunc(seed); }

  /** Puts a commander in a seat (or empties it with ''); if they sit elsewhere, the two swap. */
  seat(slot: Slot, seat: number, commanderId: string): void {
    if (this.campaign && slot === 'center' && seat === 0) return;
    if (commanderId && this.isUnavailable(commanderId)) return;
    if (this.campaign && commanderId === this.campaign.setup.forceCommanderId) return;
    const target = this.army(slot);
    const previous = target.commanders[seat] ?? '';
    if (commanderId) {
      for (const p of this.plan) {
        const at = p.commanders.indexOf(commanderId);
        if (at >= 0) p.commanders[at] = previous;
      }
    }
    target.commanders[seat] = commanderId;
    this.onChange();
  }

  resetPlan(): void {
    this.plan = this.campaign ? campaignPlan(this.campaign.setup) : clonePlan(DEFAULT_PLAYER_PLAN);
    this.onChange();
  }

  /** Things worth a second look before the battle. */
  get warnings(): string[] {
    const out: string[] = [];
    const center = this.army('center');
    if (center.commanders.filter(Boolean).length < 3) out.push('중앙군 자리가 비어 있습니다 (주장·부장·참모).');
    for (const slot of ['left', 'right'] as const) if (!this.army(slot).commanders.some(Boolean)) out.push(`${slot === 'left' ? '좌익군' : '우익군'}에 지휘관이 없습니다. 스스로 판단하지 못합니다.`);
    return out;
  }

  private army(slot: Slot): ArmyPlan { return this.plan.find(p => p.slot === slot)!; }

  // ---- battle ----

  private options(): BattleOptions {
    const setup = this.campaign?.setup;
    return setup
      ? { terrain: setup.terrainId, roster: setup.roster, defenderBonus: setup.enemyBonus, attackerBonus: setup.playerBonus, bonds: setup.bonds }
      : { terrain: this.terrainId };
  }

  start(): void {
    const plan = this.campaign ? normalizeFieldPlan(this.campaign.setup, this.plan) : clonePlan(this.plan);
    this.battle = createBattle(this.seed, plan, this.enemy, this.options());
    this.phase = 'battle';
    this.speed = 1;
    this.startClock();
    this.onChange();
  }

  rematch(sameSeed: boolean): void {
    if (this.campaign) return;
    if (!sameSeed) this.seed += 1;
    this.start();
  }

  backToPlan(): void {
    if (this.campaign) return;
    this.stopClock();
    this.battle = null;
    this.phase = 'setup';
    this.onChange();
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    this.onChange();
  }

  choose(optionId: string): void {
    if (!this.battle) return;
    choose(this.battle, optionId);
    this.onChange();
  }

  sendFree(armyId: string, lane: Lane): void {
    if (!this.battle) return;
    orderFree(this.battle, armyId, lane);
    this.onChange();
  }

  private startClock(): void {
    this.stopClock();
    this.last = performance.now();
    this.carry = 0;
    // setInterval keeps running while the window is in the background, unlike
    // requestAnimationFrame; the battle should not freeze when unfocused.
    this.timer = setInterval(() => this.frame(), 1000 / 30);
  }

  private stopClock(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private frame(): void {
    const b = this.battle;
    if (!b) return;
    const now = performance.now();
    // Catch up after a slow or throttled frame (background tabs tick about once a second).
    const dt = Math.min(1, (now - this.last) / 1000);
    this.last = now;
    const hadCrisis = Boolean(b.crisis);
    const logLength = b.log.length;
    if (!b.crisis && !b.result && this.speed > 0) {
      this.carry += dt * TICKS_PER_SECOND * this.speed;
      while (this.carry >= 1 && !b.crisis && !b.result) {
        step(b);
        this.carry -= 1;
      }
      if (b.crisis || b.result) this.carry = 0;
    }
    if (b.result && this.phase === 'battle') {
      this.phase = 'result';
      this.stopClock();
    }
    this.onFrame();
    // The panel (text, bars) refreshes a few times a second, and at once on news.
    const news = Boolean(b.crisis) !== hadCrisis || b.log.length !== logLength || this.phase === 'result';
    if (news || now - this.lastPanel > 400) {
      this.lastPanel = now;
      this.onChange();
    }
  }
}

export { SLOTS };
