// Controller for the 3-Lane Round-Based Mass-Battle (Spectral Force + Unicorn Overlord + Slay the Spire).
// Drives the 4-beat animation loop: standoff -> simultaneous card reveal -> 16-bit pixel cut-in -> mass army clash.
import {
  createClashBattle,
  defaultClashPlan,
  resolveClashRound,
  TERRAINS,
  type ClashBattle,
  type ClashPlan,
  type LaneKey,
  type ReserveRule,
  type RoundCardChoice,
} from '../arena/clash-sim.ts';
import { ENEMY_PRESETS, type UnitKind } from '../arena/roster.ts';
import type { ClashAnimState } from './clash-stage.ts';

export type ClashPhase = 'setup' | 'battle' | 'result';

export class ClashController {
  active = false;
  phase: ClashPhase = 'setup';
  plan: ClashPlan = defaultClashPlan();
  presetId = ENEMY_PRESETS[0].id;
  terrainId = TERRAINS[0].id;
  seed = 1;
  scouted = true;

  battle: ClashBattle | null = null;
  selectedLane: LaneKey = 'mid';
  selectedCard: RoundCardChoice = 'none';
  anim: ClashAnimState = {
    phase: 'standoff',
    startedAt: 0,
    outcome: null,
    prevFront: { top: 0, mid: 0, bot: 0 },
  };

  private rafId: number | null = null;

  constructor(private readonly onChange: () => void, private readonly onFrame: () => void) {}

  open(): void {
    this.stopLoop();
    this.plan = defaultClashPlan();
    this.battle = null;
    this.active = true;
    this.phase = 'setup';
    this.onChange();
  }

  close(): void {
    this.stopLoop();
    this.active = false;
    this.battle = null;
    this.phase = 'setup';
    this.onChange();
  }

  // ---- Setup mutations ----

  setLaneKind(lane: LaneKey, kind: UnitKind): void {
    const l = this.plan.lanes.find(x => x.lane === lane);
    if (l) l.kind = kind;
    this.onChange();
  }

  setLaneCommander(lane: LaneKey, commanderId: string): void {
    const l = this.plan.lanes.find(x => x.lane === lane);
    if (!l) return;
    if (commanderId) {
      for (const other of this.plan.lanes) {
        if (other !== l && other.commanderId === commanderId) other.commanderId = l.commanderId;
      }
      if (this.plan.staffId === commanderId) this.plan.staffId = l.commanderId;
    }
    l.commanderId = commanderId;
    this.onChange();
  }

  setStaff(commanderId: string): void {
    if (commanderId) {
      for (const l of this.plan.lanes) {
        if (l.commanderId === commanderId) l.commanderId = this.plan.staffId;
      }
    }
    this.plan.staffId = commanderId;
    this.onChange();
  }

  setReserveKind(kind: UnitKind): void { this.plan.reserveKind = kind; this.onChange(); }
  setReserveRule(rule: ReserveRule): void { this.plan.reserveRule = rule; this.onChange(); }
  setPreset(id: string): void { if (ENEMY_PRESETS.some(p => p.id === id)) this.presetId = id; this.onChange(); }
  setTerrain(id: string): void { if (TERRAINS.some(t => t.id === id)) this.terrainId = id; this.onChange(); }
  toggleScouted(): void { this.scouted = !this.scouted; this.onChange(); }

  // ---- Battle flow ----

  start(): void {
    this.battle = createClashBattle(this.seed, this.plan, this.presetId, this.terrainId, this.scouted);
    this.selectedLane = 'mid';
    this.selectedCard = 'none';
    this.anim = {
      phase: 'standoff',
      startedAt: performance.now(),
      outcome: null,
      prevFront: { ...this.battle.front },
    };
    this.phase = 'battle';
    this.startLoop();
    this.onChange();
  }

  rematch(sameSeed: boolean): void {
    if (!sameSeed) this.seed += 1;
    this.start();
  }

  backToSetup(): void {
    this.stopLoop();
    this.battle = null;
    this.phase = 'setup';
    this.onChange();
  }

  selectLane(lane: LaneKey): void {
    if (this.anim.phase !== 'standoff') return;
    this.selectedLane = lane;
    this.onFrame();
    this.onChange();
  }

  selectCard(card: RoundCardChoice): void {
    if (this.anim.phase !== 'standoff') return;
    this.selectedCard = card;
    this.onChange();
  }

  /** Commits the player's card & focus lane for this round and triggers Reveal -> Cut-in -> Mass Clash! */
  commitRound(): void {
    const b = this.battle;
    if (!b || this.phase !== 'battle' || this.anim.phase !== 'standoff') return;
    const prevFront = { ...b.front };
    const outcome = resolveClashRound(b, this.selectedCard, this.selectedLane);
    this.selectedCard = 'none';
    this.anim = {
      phase: 'reveal',
      startedAt: performance.now(),
      outcome,
      prevFront,
    };
    this.onChange();
  }

  private startLoop(): void {
    this.stopLoop();
    const tick = () => {
      if (!this.active || !this.battle) return;
      const now = performance.now();
      const elapsed = now - this.anim.startedAt;

      if (this.anim.phase === 'reveal' && elapsed >= 1050) {
        if (this.anim.outcome?.cutinCard) {
          this.anim = { ...this.anim, phase: 'cutin', startedAt: now };
        } else {
          this.anim = { ...this.anim, phase: 'clash', startedAt: now };
        }
        this.onChange();
      } else if (this.anim.phase === 'cutin' && elapsed >= 1350) {
        this.anim = { ...this.anim, phase: 'clash', startedAt: now };
        this.onChange();
      } else if (this.anim.phase === 'clash' && elapsed >= 3400) {
        if (this.battle.winner) {
          this.phase = 'result';
          this.anim = { ...this.anim, phase: 'standoff', startedAt: now };
          this.stopLoop();
        } else {
          this.anim = {
            phase: 'standoff',
            startedAt: now,
            outcome: null,
            prevFront: { ...this.battle.front },
          };
        }
        this.onChange();
      }

      this.onFrame();
      if (this.active && this.phase === 'battle') {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }
}
