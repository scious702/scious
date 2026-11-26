// Controller for the Simple 3-Unit Deployment & Staying-Power Grand Battle.
// Works in two modes: standalone Battle Lab (`open`) and Campaign Field Battle (`openCampaign`).
import {
  commitGrandDecision,
  createGrandBattle,
  defaultGrandFormation,
  deployPlayerNow,
  grandBattleLossRates,
  stepGrandClash,
  type BattleDifficultyTier,
  type BattleFormationId,
  type DeployCardId,
  type GrandBattle,
  type GrandBattleOptions,
  type GrandFormation,
  type GrandPhase,
  type GrandTerrainId,
} from '../arena/grand-battle.ts';
import {
  advanceTutorialAfterDecision,
  createCombatTutorialState,
  guardTutorialGuaranteedWin,
  isTutorialActionAllowed,
  onTutorialChargeStart,
  prepareTutorialDecision,
  type CombatTutorialState,
} from '../arena/combat-tutorial.ts';
import { COMMANDERS, ENEMY_PRESETS, type ArmyPlan, type Commander } from '../arena/roster.ts';
import { WESTERN_PORTRAITS, westernColor } from '../graphics/campaign-presentation.ts';
import { COMMANDER_PORTRAIT_ASSETS } from '../graphics/visual-asset-registry.ts';
import { defaultFieldPlan, type FieldBattleOrders, type FieldBattleSetup } from '../regional/index.ts';
import { playBattleOutcome, playCardPlay, playCharge, playCutin, playDecisionAlert } from './sfx.ts';

const cutinSound = (id: DeployCardId): 'phalanx' | 'volley' | 'charge' =>
  id === 'infantry' ? 'phalanx' : id === 'archer' ? 'volley' : 'charge';

const resolvePortraitSrc = (commanderId?: string): string | undefined => {
  if (!commanderId) return undefined;
  const key = commanderId.endsWith('_commander') ? commanderId : `${commanderId}_commander`;
  return WESTERN_PORTRAITS[key] ?? COMMANDER_PORTRAIT_ASSETS[key];
};

export interface GrandCampaignBattle {
  setup: FieldBattleSetup;
  finish: (orders: FieldBattleOrders) => void;
  doneLabel: string;
  delegate?: (plan: ArmyPlan[], autonomy: 'strict' | 'limited' | 'full') => FieldBattleOrders;
}

export interface GrandRebellionBattle {
  rebellionId: string;
  territoryName: string;
  forceId?: string;
  seed: number;
  options: GrandBattleOptions;
  finish: (won: boolean, playerLossRate: number) => void;
}

const totalSetupPlayerMen = (setup: FieldBattleSetup): number =>
  Object.values(setup.men).reduce((sum, n) => sum + n, 0);

const totalSetupEnemyMen = (setup: FieldBattleSetup): number =>
  setup.enemy.armies.reduce((sum, a) => sum + a.men, 0);

const campaignOptionsFrom = (setup: FieldBattleSetup): GrandBattleOptions => {
  const lead = setup.roster.find(c => c.id === setup.forceCommanderId);
  const playerPortraitSrc = resolvePortraitSrc(setup.forceCommanderId);
  const enemyPortraitSrc = resolvePortraitSrc(setup.enemyCommanderId);
  const playerColor = setup.playerFactionId ? westernColor(setup.playerFactionId) : undefined;
  const enemyColor = setup.enemyFactionId ? westernColor(setup.enemyFactionId) : undefined;
  return {
    playerName: lead ? `${lead.name} 군` : '아군',
    enemyName: setup.enemy.name,
    playerMen: totalSetupPlayerMen(setup),
    enemyMen: totalSetupEnemyMen(setup),
    playerBonus: setup.playerBonus + (setup.veteran ? 0.08 : 0),
    enemyBonus: setup.enemyBonus + (setup.enemyVeteran ? 0.08 : 0),
    roster: setup.roster,
    forceCommanderName: lead?.name ?? '사령관',
    ...(setup.enemyCommanderName ? { enemyCommanderName: setup.enemyCommanderName } : {}),
    ...(playerPortraitSrc ? { playerPortraitSrc } : {}),
    ...(enemyPortraitSrc ? { enemyPortraitSrc } : {}),
    ...(playerColor ? { playerColor } : {}),
    ...(enemyColor ? { enemyColor } : {}),
    terrainId: (['plain', 'hills', 'river', 'woods'].includes(setup.terrainId) ? setup.terrainId : 'plain') as GrandTerrainId,
    ...(setup.playerUnitMods ? { playerUnitMods: setup.playerUnitMods } : {}),
    ...(setup.enemyUnitMods ? { enemyUnitMods: setup.enemyUnitMods } : {}),
    ...(setup.enemyTier ? { enemyTier: setup.enemyTier } : {}),
    ...(setup.enemyTierReasons ? { enemyTierReasons: setup.enemyTierReasons } : {}),
    ...(setup.forceCommanderId ? { forceCommanderId: setup.forceCommanderId } : {}),
    ...(setup.playerFactionId ? { playerFactionId: setup.playerFactionId } : {}),
  };
};

export class GrandController {
  active = false;
  phase: GrandPhase = 'split_standoff';
  formation: GrandFormation = defaultGrandFormation();
  presetId = ENEMY_PRESETS[0].id;
  terrainId: GrandTerrainId = 'plain';
  enemyTier: BattleDifficultyTier = 1;
  seed = 1;
  scouted = true;
  campaign: GrandCampaignBattle | null = null;
  rebellion: GrandRebellionBattle | null = null;
  tutorial: CombatTutorialState | null = null;
  private tutorialBattleOptions: GrandBattleOptions | null = null;
  private onTutorialExit: ((completed: boolean, won: boolean) => void) | null = null;

  battle: GrandBattle = createGrandBattle(1, this.formation, this.presetId, true, { terrainId: this.terrainId });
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
    if (this.campaign) {
      const { roster, forceCommanderId, unavailable } = this.campaign.setup;
      return roster.filter(c => c.id !== forceCommanderId && !unavailable.includes(c.id));
    }
    if (this.rebellion?.options.roster?.length) {
      return this.rebellion.options.roster;
    }
    return COMMANDERS;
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
    if (this.rebellion) {
      return createGrandBattle(
        this.rebellion.seed,
        this.formation,
        'aggressive',
        true,
        this.rebellion.options,
      );
    }
    if (this.tutorial && this.tutorialBattleOptions) {
      return createGrandBattle(77, this.formation, 'aggressive', true, {
        ...this.tutorialBattleOptions,
        terrainId: 'plain',
        enemyTier: 1,
        enemyFormationId: 'standard',
      });
    }
    return createGrandBattle(this.seed, this.formation, this.presetId, this.scouted, {
      terrainId: this.terrainId,
      enemyTier: this.enemyTier,
    });
  }

  open(): void {
    this.stopLoop();
    this.campaign = null;
    this.rebellion = null;
    this.tutorial = null;
    this.tutorialBattleOptions = null;
    this.onTutorialExit = null;
    this.formation = defaultGrandFormation();
    this.battle = this.buildBattle();
    this.phase = 'split_standoff';
    this.phaseStartedAt = performance.now();
    this.active = true;
    this.startLoop();
    this.onChange();
  }

  openTutorial(opts: {
    coachName?: string;
    coachRole?: string;
    commanderId?: string;
    playerName?: string;
    enemyName?: string;
    playerColor?: string;
    fromCampaign?: boolean;
    autoStart?: boolean;
    onExit?: (completed: boolean, won: boolean) => void;
  } = {}): void {
    this.stopLoop();
    this.campaign = null;
    this.rebellion = null;
    const portraitSrc = resolvePortraitSrc(opts.commanderId ?? 'cardora_vanguard_commander');
    const enemyPortraitSrc = resolvePortraitSrc('varken_vanguard_commander');
    this.tutorial = createCombatTutorialState({
      coachName: opts.coachName ?? '교관',
      coachRole: opts.coachRole ?? '선봉 지휘관',
      ...(portraitSrc ? { coachPortraitSrc: portraitSrc } : {}),
      fromCampaign: Boolean(opts.fromCampaign),
    });
    this.tutorialBattleOptions = {
      playerName: opts.playerName ?? '진압군',
      enemyName: opts.enemyName ?? '내부 반란군',
      playerMen: 2400,
      enemyMen: 1750,
      playerBonus: 0.2,
      enemyBonus: -0.05,
      forceCommanderName: opts.coachName ?? '교관',
      enemyCommanderName: '반란 수괴',
      ...(portraitSrc ? { playerPortraitSrc: portraitSrc } : {}),
      ...(enemyPortraitSrc ? { enemyPortraitSrc } : {}),
      ...(opts.playerColor ? { playerColor: opts.playerColor } : {}),
      enemyColor: '#b53c34',
      terrainId: 'plain',
    };
    this.onTutorialExit = opts.onExit ?? null;
    this.formation = defaultGrandFormation();
    this.terrainId = 'plain';
    this.presetId = 'aggressive';
    this.scouted = true;
    this.battle = this.buildBattle();
    if (opts.autoStart) {
      onTutorialChargeStart(this.battle, this.tutorial);
      this.phase = 'charge';
      playCharge();
    } else {
      this.phase = 'split_standoff';
    }
    this.phaseStartedAt = performance.now();
    this.active = true;
    this.startLoop();
    this.onChange();
  }

  openRebellion(rebellion: GrandRebellionBattle): void {
    this.stopLoop();
    this.campaign = null;
    this.tutorial = null;
    this.tutorialBattleOptions = null;
    this.onTutorialExit = null;
    this.rebellion = rebellion;
    this.seed = rebellion.seed;
    this.terrainId = rebellion.options.terrainId ?? 'plain';
    this.presetId = 'aggressive';
    this.scouted = true;
    const staffList = this.availableStaff;
    const preferred = staffList.find(c => c.tags.includes('perceptive')) ?? staffList[0];
    this.formation = { staffId: preferred?.id ?? '', battleFormationId: 'standard' };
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
    this.rebellion = null;
    this.tutorial = null;
    this.tutorialBattleOptions = null;
    this.onTutorialExit = null;
    this.campaign = { setup, finish, doneLabel, ...(delegate ? { delegate } : {}) };
    this.seed = setup.seed;
    this.presetId = setup.enemy.id;
    this.scouted = setup.scouted;
    const staffList = this.availableStaff;
    const preferred = staffList.find(c => c.tags.includes('perceptive')) ?? staffList[0];
    this.formation = { staffId: preferred?.id ?? '', battleFormationId: 'standard' };
    this.battle = this.buildBattle();
    this.phase = 'split_standoff';
    this.phaseStartedAt = performance.now();
    this.active = true;
    this.startLoop();
    this.onChange();
  }

  close(): void {
    const exitCb = this.onTutorialExit;
    const completed = this.tutorial?.step === 'complete';
    const won = this.battle.winner === 'player';
    this.stopLoop();
    this.active = false;
    this.campaign = null;
    this.rebellion = null;
    this.tutorial = null;
    this.tutorialBattleOptions = null;
    this.onTutorialExit = null;
    exitCb?.(completed, won);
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

  /** Campaign Rebellion: apply the finished rebellion suppression battle result back to the regional world. */
  reportRebellion(): void {
    const rebellion = this.rebellion;
    if (!rebellion || this.phase !== 'result' || !this.battle.winner) return;
    const { playerLossRate } = grandBattleLossRates(this.battle);
    const won = this.battle.winner === 'player';
    this.close();
    rebellion.finish(won, playerLossRate);
  }

  setStaff(id: string): void { this.formation.staffId = id; this.rebuildStandoff(); }
  setBattleFormation(id: BattleFormationId): void { if (!this.tutorial) { this.formation.battleFormationId = id; this.rebuildStandoff(); } }
  setPreset(id: string): void { if (!this.campaign && !this.rebellion && !this.tutorial && ENEMY_PRESETS.some(p => p.id === id)) { this.presetId = id; this.rebuildStandoff(); } }
  setTerrain(id: GrandTerrainId): void { if (!this.campaign && !this.rebellion && !this.tutorial) { this.terrainId = id; this.rebuildStandoff(); } }
  setTier(tier: BattleDifficultyTier): void { if (!this.campaign && !this.rebellion && !this.tutorial && (tier === 1 || tier === 2 || tier === 3)) { this.enemyTier = tier; this.rebuildStandoff(); } }
  toggleScouted(): void { if (!this.campaign && !this.rebellion && !this.tutorial) { this.scouted = !this.scouted; this.rebuildStandoff(); } }

  private rebuildStandoff(): void {
    if (this.phase !== 'split_standoff') return;
    this.battle = this.buildBattle();
    this.onChange();
  }

  startCharge(): void {
    this.battle = this.buildBattle();
    if (this.tutorial) onTutorialChargeStart(this.battle, this.tutorial);
    this.phase = 'charge';
    this.phaseStartedAt = performance.now();
    this.lastTickAt = this.phaseStartedAt;
    playCharge();
    this.onChange();
  }

  /** Player deploys Infantry, Archers, or Cavalry ANYTIME during live clash, or answers an enemy decision! */
  decide(deploy: DeployCardId | 'none'): void {
    if (!isTutorialActionAllowed(this.tutorial, this.phase, deploy)) return;
    if (this.phase === 'clash' && deploy !== 'none') {
      const out = deployPlayerNow(this.battle, deploy);
      if (!out) return;
      playCardPlay(deploy);
      if (out.cutinType) playCutin(cutinSound(out.cutinType));
      const now = performance.now();
      this.phase = out.cutinType ? 'cutin' : 'clash';
      this.phaseStartedAt = now;
      this.lastTickAt = now;
      this.onChange();
      return;
    }
    if (this.phase !== 'decision') return;
    const out = commitGrandDecision(this.battle, deploy);
    if (this.tutorial) advanceTutorialAfterDecision(this.battle, this.tutorial, deploy);
    playCardPlay(deploy === 'none' ? 'keep' : deploy);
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
    if (this.tutorial) {
      this.tutorial.step = 'standoff';
      this.tutorial.drillsCompleted = 0;
    }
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
        const prevOutcome = this.battle.lastOutcome;
        const prevTelegraph = this.battle.enemyTelegraph;
        const res = stepGrandClash(this.battle, dt);
        if (this.tutorial) guardTutorialGuaranteedWin(this.battle, this.tutorial);
        if (!prevTelegraph && this.battle.enemyTelegraph) {
          playDecisionAlert();
          this.lastHudAt = now;
          this.onChange();
        }
        if (this.battle.lastOutcome && this.battle.lastOutcome !== prevOutcome && this.battle.lastOutcome.enemyDeploy !== 'none') {
          playCardPlay(this.battle.lastOutcome.enemyDeploy);
          this.lastHudAt = now;
          this.onChange();
        }
        if (res === 'ended') {
          if (this.tutorial) {
            this.tutorial.step = 'complete';
            // Tutorial opening battle always resolves as a decisive player victory.
            this.battle.winner = 'player';
            this.battle.winReason = '내부 반란군을 완전히 격파하고 군권을 장악했습니다!';
          }
          this.phase = 'result';
          this.phaseStartedAt = now;
          playBattleOutcome(this.battle.winner === 'player');
          this.onChange();
        } else if (res === 'decision') {
          if (this.tutorial) prepareTutorialDecision(this.battle, this.tutorial);
          this.phase = 'decision';
          this.frozenTime = now;
          this.phaseStartedAt = now;
          this.chatterIndex = 0;
          this.lastChatterAt = now;
          playDecisionAlert();
          this.onChange();
        } else if (now - this.lastHudAt >= (this.battle.enemyTelegraph ? 90 : 180)) {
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
          const ct = this.battle.lastOutcome?.cutinType;
          this.phase = ct ? 'cutin' : 'clash';
          if (ct) playCutin(cutinSound(ct));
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
