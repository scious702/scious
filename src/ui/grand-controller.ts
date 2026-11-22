// Controller for the Simple 3-Unit Deployment & Staying-Power Grand Battle.
// Works in two modes: standalone Battle Lab (`open`) and Campaign Field Battle (`openCampaign`).
import {
  commitGrandDecision,
  createGrandBattle,
  defaultGrandFormation,
  deployPlayerNow,
  grandBattleLossRates,
  stepGrandClash,
  type DeployCardId,
  type GrandBattle,
  type GrandBattleOptions,
  type GrandFormation,
  type GrandPhase,
} from '../arena/grand-battle.ts';
import { COMMANDERS, ENEMY_PRESETS, type ArmyPlan, type Commander } from '../arena/roster.ts';
import { defaultFieldPlan, type FieldBattleOrders, type FieldBattleSetup } from '../regional/index.ts';

export interface GrandCampaignBattle {
  setup: FieldBattleSetup;
  finish: (orders: FieldBattleOrders) => void;
  doneLabel: string;
  delegate?: (plan: ArmyPlan[], autonomy: 'strict' | 'limited' | 'full') => FieldBattleOrders;
}

const totalSetupPlayerMen = (setup: FieldBattleSetup): number =>
  Object.values(setup.men).reduce((sum, n) => sum + n, 0);

const totalSetupEnemyMen = (setup: FieldBattleSetup): number =>
  setup.enemy.armies.reduce((sum, a) => sum + a.men, 0);

const campaignOptionsFrom = (setup: FieldBattleSetup): GrandBattleOptions => {
  const lead = setup.roster.find(c => c.id === setup.forceCommanderId);
  return {
    playerName: lead ? `${lead.name} 군` : '아군',
    enemyName: setup.enemy.name,
    playerMen: totalSetupPlayerMen(setup),
    enemyMen: totalSetupEnemyMen(setup),
    playerBonus: setup.playerBonus + (setup.veteran ? 0.08 : 0),
    enemyBonus: setup.enemyBonus + (setup.enemyVeteran ? 0.08 : 0),
    roster: setup.roster,
    forceCommanderName: lead?.name ?? '사령관',
  };
};

export class GrandController {
  active = false;
  phase: GrandPhase = 'split_standoff';
  formation: GrandFormation = defaultGrandFormation();
  presetId = ENEMY_PRESETS[0].id;
  seed = 1;
  scouted = true;
  campaign: GrandCampaignBattle | null = null;

  battle: GrandBattle = createGrandBattle(1, this.formation, this.presetId, true);
  phaseStartedAt = 0;
  frozenTime = 0;
  chatterIndex = 0;

  private rafId: number | null = null;
  private lastTickAt = 0;
  private lastHudAt = 0;
  private lastChatterAt = 0;

  constructor(private readonly onChange: () => void, private readonly onFrame: () => void) {}

  /** Healthy advisors available for the staff slot. */
  get availableStaff(): Commander[] {
    if (!this.campaign) return COMMANDERS;
    const { roster, forceCommanderId, unavailable } = this.campaign.setup;
    return roster.filter(c => c.id !== forceCommanderId && !unavailable.includes(c.id));
  }

  private buildBattle(): GrandBattle {
    if (this.campaign) {
      return createGrandBattle(
        this.campaign.setup.seed,
        this.formation,
        this.campaign.setup.enemy.id,
        this.campaign.setup.scouted,
        campaignOptionsFrom(this.campaign.setup),
      );
    }
    return createGrandBattle(this.seed, this.formation, this.presetId, this.scouted);
  }

  open(): void {
    this.stopLoop();
    this.campaign = null;
    this.formation = defaultGrandFormation();
    this.battle = this.buildBattle();
    this.phase = 'split_standoff';
    this.phaseStartedAt = performance.now();
    this.active = true;
    this.startLoop();
    this.onChange();
  }

  openCampaign(
    setup: FieldBattleSetup,
    finish: (orders: FieldBattleOrders) => void,
    doneLabel = '결과를 전략 지도에 반영',
    delegate?: GrandCampaignBattle['delegate'],
  ): void {
    this.stopLoop();
    this.campaign = { setup, finish, doneLabel, ...(delegate ? { delegate } : {}) };
    this.seed = setup.seed;
    this.presetId = setup.enemy.id;
    this.scouted = setup.scouted;
    const staffList = this.availableStaff;
    const preferred = staffList.find(c => c.tags.includes('perceptive')) ?? staffList[0];
    this.formation = { staffId: preferred?.id ?? '' };
    this.battle = this.buildBattle();
    this.phase = 'split_standoff';
    this.phaseStartedAt = performance.now();
    this.active = true;
    this.startLoop();
    this.onChange();
  }

  close(): void {
    this.stopLoop();
    this.active = false;
    this.campaign = null;
    this.onChange();
  }

  /** Campaign: hand the battle over to the force commander instead of fighting in person. */
  handOver(autonomy: 'strict' | 'limited' | 'full'): void {
    const campaign = this.campaign;
    if (!campaign?.delegate || this.phase !== 'split_standoff') return;
    const orders = campaign.delegate(defaultFieldPlan(campaign.setup), autonomy);
    this.close();
    campaign.finish(orders);
  }

  /** Campaign: send the finished Grand Battle result back to the regional world. */
  reportCampaign(): void {
    const campaign = this.campaign;
    if (!campaign || this.phase !== 'result' || !this.battle.winner) return;
    const { playerLossRate, enemyLossRate } = grandBattleLossRates(this.battle);
    const orders: FieldBattleOrders = {
      plan: defaultFieldPlan(campaign.setup),
      inputs: [],
      grand: {
        winner: this.battle.winner,
        playerLossRate,
        enemyLossRate,
        seconds: Math.max(1, Math.round(this.battle.clashSec)),
        ...(this.formation.staffId ? { staffId: this.formation.staffId } : {}),
      },
    };
    this.close();
    campaign.finish(orders);
  }

  setStaff(id: string): void { this.formation.staffId = id; this.rebuildStandoff(); }
  setPreset(id: string): void { if (!this.campaign && ENEMY_PRESETS.some(p => p.id === id)) { this.presetId = id; this.rebuildStandoff(); } }
  toggleScouted(): void { if (!this.campaign) { this.scouted = !this.scouted; this.rebuildStandoff(); } }

  private rebuildStandoff(): void {
    if (this.phase !== 'split_standoff') return;
    this.battle = this.buildBattle();
    this.onChange();
  }

  startCharge(): void {
    this.battle = this.buildBattle();
    this.phase = 'charge';
    this.phaseStartedAt = performance.now();
    this.lastTickAt = this.phaseStartedAt;
    this.onChange();
  }

  /** Player deploys Infantry, Archers, or Cavalry ANYTIME during live clash, or answers an enemy decision! */
  decide(deploy: DeployCardId | 'none'): void {
    if (this.phase === 'clash' && deploy !== 'none') {
      const out = deployPlayerNow(this.battle, deploy);
      if (!out) return;
      const now = performance.now();
      this.phase = out.cutinType ? 'cutin' : 'clash';
      this.phaseStartedAt = now;
      this.lastTickAt = now;
      this.onChange();
      return;
    }
    if (this.phase !== 'decision') return;
    const out = commitGrandDecision(this.battle, deploy);
    const now = performance.now();
    if (out.playerDeploy !== 'none' || out.enemyDeploy !== 'none') {
      this.phase = 'reveal';
    } else {
      this.phase = 'clash';
    }
    this.phaseStartedAt = now;
    this.lastTickAt = now;
    this.onChange();
  }

  rematch(sameSeed: boolean): void {
    if (!sameSeed) this.seed += 1;
    this.startCharge();
  }

  backToStandoff(): void {
    this.battle = this.buildBattle();
    this.phase = 'split_standoff';
    this.phaseStartedAt = performance.now();
    this.onChange();
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastTickAt = performance.now();
    const tick = () => {
      if (!this.active) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;
      const elapsed = now - this.phaseStartedAt;

      if (this.phase === 'charge') {
        if (elapsed >= 1550) {
          this.phase = 'clash';
          this.phaseStartedAt = now;
          this.onChange();
        }
      } else if (this.phase === 'clash') {
        const res = stepGrandClash(this.battle, dt);
        if (res === 'ended') {
          this.phase = 'result';
          this.phaseStartedAt = now;
          this.onChange();
        } else if (res === 'decision') {
          this.phase = 'decision';
          this.frozenTime = now;
          this.phaseStartedAt = now;
          this.chatterIndex = 0;
          this.lastChatterAt = now;
          this.onChange();
        } else if (now - this.lastHudAt >= 180) {
          this.lastHudAt = now;
          this.onChange();
        }
      } else if (this.phase === 'decision') {
        if (this.battle.chatter.length > 1 && now - this.lastChatterAt >= 3200) {
          this.lastChatterAt = now;
          this.chatterIndex = (this.chatterIndex + 1) % this.battle.chatter.length;
          this.onChange();
        }
      } else if (this.phase === 'reveal') {
        if (elapsed >= 950) {
          this.phase = this.battle.lastOutcome?.cutinType ? 'cutin' : 'clash';
          this.phaseStartedAt = now;
          this.onChange();
        }
      } else if (this.phase === 'cutin') {
        if (elapsed >= 1300) {
          this.phase = 'clash';
          this.phaseStartedAt = now;
          this.onChange();
        }
      }

      this.onFrame();
      if (this.active) this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }
}
