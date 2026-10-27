// "첫 위임" controller: the delegation slice. Holds the state and the screen
// the player is on; never touches the DOM.
import type { Slot } from '../arena/roster.ts';
import type { Battle } from '../arena/sim.ts';
import {
  MISSIONS, battleSeed, currentMission, enemyFor, isOver, newDelegation, planFor, runMission,
  type Autonomy, type DelegationState, type MissionReport, type Objective,
} from '../delegation/campaign.ts';
import { asCommander } from '../delegation/people.ts';
import type { FieldBattleOrders, FieldBattleSetup } from '../regional/index.ts';

export type DelegationScreen = 'intel' | 'wait' | 'report' | 'end';
export type ReportDepth = 'summary' | 'official' | 'witness' | 'log';

const AIDES = [
  { id: 'aide-left', name: '좌익 부장', tags: [], ability: 'shield_wall' as const, line: '' },
  { id: 'aide-right', name: '우익 부장', tags: [], ability: 'shield_wall' as const, line: '' },
];

export class Delegation {
  active = false;
  state: DelegationState = newDelegation(1);
  screen: DelegationScreen = 'intel';
  selected: string | null = null;
  objective: Objective = 'hold';
  autonomy: Autonomy = 'limited';
  depth: ReportDepth = 'summary';
  /** The report being read, and the battle behind it (for the detailed record). */
  report: MissionReport | null = null;
  battle: Battle | null = null;
  seed = 1;

  constructor(
    private readonly onChange: () => void,
    /** Opens the battle screen for commanding in person; finish brings the result back. */
    private readonly openBattle: (setup: FieldBattleSetup, finish: (orders: FieldBattleOrders) => void, doneLabel: string) => void,
  ) {}

  open(seed = this.seed): void {
    this.seed = seed;
    this.state = newDelegation(seed);
    this.active = true;
    this.screen = 'intel';
    this.selected = null;
    this.report = null;
    this.battle = null;
    this.objective = MISSIONS[0].suggested;
    this.autonomy = 'limited';
    this.onChange();
  }

  close(): void {
    this.active = false;
    this.onChange();
  }

  select(id: string): void { this.selected = id; this.onChange(); }
  setObjective(o: Objective): void { this.objective = o; this.onChange(); }
  setAutonomy(a: Autonomy): void { this.autonomy = a; this.onChange(); }
  setDepth(d: ReportDepth): void { this.depth = d; this.onChange(); }

  get canAssign(): boolean {
    const g = this.state.generals.find(x => x.id === this.selected);
    return Boolean(g && !g.wounded && currentMission(this.state));
  }

  /** Hand the army to the chosen general; the battle happens out of sight. */
  assign(): void {
    if (!this.canAssign) return;
    const { state, report, battle } = runMission(this.state, { generalId: this.selected!, objective: this.objective, autonomy: this.autonomy });
    this.finish(state, report, battle);
  }

  /** Ride out and command in person: the battle screen opens; its result comes back here. */
  commandInPerson(): void {
    if (!this.canAssign) return;
    const mission = currentMission(this.state)!;
    const general = this.state.generals.find(g => g.id === this.selected)!;
    const plan = planFor(mission, general, this.objective);
    const men = Object.fromEntries(plan.map(p => [p.slot, p.men])) as Record<Slot, number>;
    const setup: FieldBattleSetup = {
      role: mission.role === 'attack' ? 'attacker' : 'defender',
      seed: battleSeed(this.state),
      territoryId: mission.id,
      terrainId: mission.terrain,
      enemy: enemyFor(this.state, mission),
      roster: [asCommander(general), ...AIDES],
      unavailable: [],
      forceCommanderId: general.id,
      men,
      playerBonus: mission.role === 'defend' ? 0.2 : 0,
      enemyBonus: mission.role === 'attack' ? 0.1 : 0,
      scouted: mission.source === 'scouts',
      veteran: false,
      enemyVeteran: false,
      bonds: {},
      enemyEstimate: Math.round((mission.claim[0] + mission.claim[1]) / 2),
    };
    const choice = { generalId: general.id, objective: this.objective, autonomy: this.autonomy };
    this.openBattle(setup, orders => {
      const { state, report, battle } = runMission(this.state, { ...choice, direct: { plan: orders.plan, inputs: orders.inputs } });
      this.finish(state, report, battle);
    }, '보고서로');
  }

  private finish(state: DelegationState, report: MissionReport, battle: Battle): void {
    this.state = state;
    this.report = report;
    this.battle = battle;
    this.depth = 'summary';
    this.screen = report.direct ? 'report' : 'wait';
    this.onChange();
  }

  readReport(): void { this.screen = 'report'; this.onChange(); }

  next(): void {
    if (isOver(this.state)) { this.screen = 'end'; this.onChange(); return; }
    this.screen = 'intel';
    this.report = null;
    this.battle = null;
    const healthy = this.state.generals.find(g => g.id === this.selected && !g.wounded);
    if (!healthy) this.selected = null;
    this.objective = currentMission(this.state)!.suggested;
    this.onChange();
  }

  restart(): void { this.open(this.seed + 1); }
}
