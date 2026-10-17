// Battle arena controller: the pre-battle plan, the running battle and its
// clock. Like Game, it never touches the DOM; the stage canvas and the panel
// are drawn from it.
import { DEFAULT_PLAYER_PLAN, ENEMY_PRESETS, commanderById, type ArmyPlan, type Slot, type Stance, type UnitKind } from '../arena/roster.ts';
import { TICKS_PER_SECOND, choose, createBattle, orderFree, step, type Battle, type Lane } from '../arena/sim.ts';

export type ArenaPhase = 'setup' | 'battle' | 'result';
export const SPEEDS = [0, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** How many commanders each slot takes. */
export const SLOT_SEATS: Record<Slot, number> = { center: 3, left: 1, right: 1, free1: 0, free2: 0 };

const clonePlan = (plan: ArmyPlan[]): ArmyPlan[] => plan.map(p => ({ ...p, commanders: [...p.commanders] }));

export class Arena {
  active = false;
  phase: ArenaPhase = 'setup';
  plan: ArmyPlan[] = clonePlan(DEFAULT_PLAYER_PLAN);
  presetId = ENEMY_PRESETS[0].id;
  seed = 1;
  battle: Battle | null = null;
  speed: Speed = 1;

  private timer: ReturnType<typeof setInterval> | null = null;
  private last = 0;
  private carry = 0;
  private lastPanel = 0;

  /**
   * onChange: redraw the whole frame (panel text). onFrame: redraw only the
   * stage canvas, called every animation step while the battle runs.
   */
  constructor(private readonly onChange: () => void, private readonly onFrame: () => void) {}

  open(): void {
    this.active = true;
    this.phase = 'setup';
    this.onChange();
  }

  close(): void {
    this.stopClock();
    this.active = false;
    this.battle = null;
    this.phase = 'setup';
    this.onChange();
  }

  // ---- plan editing ----

  setKind(slot: Slot, kind: UnitKind): void { this.army(slot).kind = kind; this.onChange(); }
  setStance(slot: Slot, stance: Stance): void { this.army(slot).stance = stance; this.onChange(); }
  setPreset(id: string): void { if (ENEMY_PRESETS.some(p => p.id === id)) this.presetId = id; this.onChange(); }
  setSeed(seed: number): void { if (Number.isFinite(seed)) this.seed = Math.trunc(seed); }

  /** Puts a commander in a seat (or empties it with ''); if they sit elsewhere, the two swap. */
  seat(slot: Slot, seat: number, commanderId: string): void {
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

  resetPlan(): void { this.plan = clonePlan(DEFAULT_PLAYER_PLAN); this.onChange(); }

  /** The plan as the simulation needs it: wings without a commander are allowed but warned about. */
  get warnings(): string[] {
    const out: string[] = [];
    const center = this.army('center');
    if (center.commanders.filter(Boolean).length < 3) out.push('중앙군 자리가 비어 있습니다 (주장·부장·참모).');
    for (const slot of ['left', 'right'] as const) if (!this.army(slot).commanders.some(Boolean)) out.push(`${slot === 'left' ? '좌익군' : '우익군'}에 지휘관이 없습니다. 스스로 판단하지 못합니다.`);
    return out;
  }

  private army(slot: Slot): ArmyPlan { return this.plan.find(p => p.slot === slot)!; }

  // ---- battle ----

  start(): void {
    this.battle = createBattle(this.seed, clonePlan(this.plan), this.presetId);
    this.phase = 'battle';
    this.speed = 1;
    this.startClock();
    this.onChange();
  }

  rematch(sameSeed: boolean): void {
    if (!sameSeed) this.seed += 1;
    this.start();
  }

  backToPlan(): void {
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
    const dt = Math.min(0.25, (now - this.last) / 1000);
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

export const commanderLabel = (id: string): string => commanderById(id)?.name ?? '';
