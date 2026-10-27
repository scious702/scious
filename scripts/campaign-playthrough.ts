// Plays whole western campaigns headless with every battle on the field
// battle rules (player attacks and defenses fought by a simple policy, AI
// against AI fought unseen). Checks the game runs to an end, stays valid and
// deterministic, and reports how long it takes.
//   npx tsx scripts/campaign-playthrough.ts [rounds]
import assert from 'node:assert/strict';
import { crisisOptions, choose, createBattle, step, type Battle } from '../src/arena/sim.ts';
import type { ArmyPlan } from '../src/arena/roster.ts';
import {
  HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
  advanceToPlayerPhase,
  beginHumanBattleContact,
  buildHumanPlayView,
  createHumanScenarioWorld,
  endHumanPlayerPhase,
  executeHumanCommand,
  humanDefenseSetup,
  humanFieldBattleSetup,
  listHumanLegalCommands,
  normalizeFieldPlan,
  resolveHumanDefense,
  serializeRegionalWorldState,
  createEconomy,
  developHumanTerritory,
  reinforceHumanForce,
  hireHumanMercenaries,
  statecraftVictory,
  validateRegionalWorldState,
  type FieldBattleSetup,
  type HumanAdvanceResult,
  type HumanPlaySession,
} from '../src/regional/index.ts';

const MAX_ROUNDS = Number(process.argv[2] ?? 60);

const planFor = (setup: FieldBattleSetup): ArmyPlan[] => {
  const free = setup.roster.filter(c => c.id !== setup.forceCommanderId && !setup.unavailable.includes(c.id)).map(c => c.id);
  const line = setup.role === 'defender' ? 'hold' as const : 'attack' as const;
  return [
    { slot: 'center', kind: 'infantry', stance: line, men: 0, veteran: false, commanders: [setup.forceCommanderId, free[0] ?? '', free[1] ?? ''] },
    { slot: 'left', kind: 'infantry', stance: line, men: 0, veteran: false, commanders: [free[2] ?? ''] },
    { slot: 'right', kind: 'spear', stance: line, men: 0, veteran: false, commanders: [free[3] ?? ''] },
    { slot: 'free1', kind: 'archer', stance: 'hold', men: 0, veteran: false, commanders: [] },
    { slot: 'free2', kind: 'cavalry', stance: 'hold', men: 0, veteran: false, commanders: [] },
  ];
};

/** Fights a field battle with a plain policy: abilities first, then reserves. */
const fight = (setup: FieldBattleSetup): { plan: ArmyPlan[]; inputs: Battle['inputs']; won: boolean } => {
  const plan = planFor(setup);
  const b = createBattle(setup.seed, normalizeFieldPlan(setup, plan), setup.enemy, {
    terrain: setup.terrainId, roster: setup.roster, defenderBonus: setup.enemyBonus, attackerBonus: setup.playerBonus, bonds: setup.bonds,
  });
  while (!b.result) {
    if (b.crisis) {
      const o = crisisOptions(b);
      choose(b, (o.find(x => x.id.startsWith('ability:')) ?? o.find(x => x.id.startsWith('free:') && x.envoys <= b.envoys) ?? o.find(x => x.id === 'deny') ?? o.at(-1)!).id);
    } else step(b);
  }
  return { plan, inputs: b.inputs, won: b.result.winner === 'player' };
};

interface Summary { rounds: number; end: string; attacks: number; defenses: number; wins: number; ms: number; world: string }

const play = (seed: number, faction: string, economy = true): Summary => {
  const started = Date.now();
  const session: HumanPlaySession = {
    world: createHumanScenarioWorld('western_campaign', seed),
    playerFactionId: faction,
    rotateFactionOrderEachRound: HUMAN_PLAY_CANDIDATE_ROTATE_FACTION_ORDER_EACH_ROUND,
    scenarioId: 'western_campaign',
    fieldDefense: true,
    fieldBattlesForAll: true,
  };
  if (economy) session.world.economy = createEconomy(session.world, [faction]);
  let attacks = 0;
  let defenses = 0;
  let wins = 0;
  const settle = (advance: HumanAdvanceResult): HumanAdvanceResult => {
    let current = advance;
    while (current.awaitingDefense) {
      const orders = fight(humanDefenseSetup(session));
      defenses += 1;
      if (orders.won) wins += 1;
      current = resolveHumanDefense(session, { plan: orders.plan, inputs: orders.inputs }).advance;
    }
    return current;
  };
  let advance = settle(advanceToPlayerPhase(session));
  while (!advance.winnerFactionId && !advance.defeatReason && session.world.round <= MAX_ROUNDS) {
    // Statecraft: invest the surplus where the yield is best.
    const eco = session.world.economy;
    if (eco) {
      for (const t of Object.values(session.world.territories).filter(x => x.ownerFactionId === faction)) {
        if (eco.factions[faction].gold < 900) break;
        try { developHumanTerritory(session, t.id); } catch { /* not this one */ }
      }
    }
    if (eco) for (const f of Object.values(session.world.forces).filter(x => x.factionId === faction)) {
      try { if (eco.factions[faction].gold > 500) reinforceHumanForce(session, f.id); } catch { /* not here */ }
    }
    if (eco && eco.factions[faction].gold > 1500) {
      const weakest = Object.values(session.world.forces).filter(x => x.factionId === faction).sort((a, b) => a.strength - b.strength)[0];
      try { if (weakest) hireHumanMercenaries(session, weakest.id); } catch { /* none to hire */ }
    }
    // The player attacks whenever it can, otherwise rests.
    for (let guard = 0; guard < 6; guard++) {
      const legal = listHumanLegalCommands(session);
      const attack = legal.find(c => c.kind === 'ATTACK');
      const other = legal.find(c => c.kind === 'REST') ?? legal.find(c => c.kind === 'SCOUT');
      const command = attack ?? other;
      if (!command) break;
      if (command.kind === 'ATTACK') {
        const contact = beginHumanBattleContact(session, command);
        if (contact.kind === 'battle_contact') {
          const orders = fight(humanFieldBattleSetup(session));
          attacks += 1;
          if (orders.won) wins += 1;
          executeHumanCommand(session, { ...command, fieldBattle: { plan: orders.plan, inputs: orders.inputs } });
        } else executeHumanCommand(session, command);
      } else executeHumanCommand(session, command);
      if (buildHumanPlayView(session).winnerFactionId) break;
    }
    if (buildHumanPlayView(session).winnerFactionId) break;
    advance = settle(endHumanPlayerPhase(session));
  }
  validateRegionalWorldState(session.world);
  const view = buildHumanPlayView(session);
  const how = statecraftVictory(session.world)?.kind;
  const end = view.winnerFactionId ? `winner ${view.winnerFactionId}${how ? ` (${how})` : ''}` : view.defeatReason ? `defeat ${view.defeatReason}` : `round limit ${MAX_ROUNDS}`;
  const kinds = session.world.history.filter(h => h.kind === 'economy_event').map(h => String(h.data?.kind));
  const count = (k: string) => kinds.filter(x => x === k).length;
  const t = session.world.economy?.factions[faction];
  const eco = t ? ` · gold ${t.gold} food ${t.food} · revolts ${count('revolt')} hunger ${count('hunger')} events ${kinds.length}` : '';
  return { rounds: session.world.round, end: end + eco, attacks, defenses, wins, ms: Date.now() - started, world: serializeRegionalWorldState(session.world) };
};

const runs = [[1, 'cardora'], [2, 'varken'], [3, 'serat']] as const;
for (const [seed, faction] of runs) {
  const a = play(seed, faction);
  console.log(`seed ${seed} ${faction}: ${a.end} at round ${a.rounds} · player battles ${a.attacks} attacks / ${a.defenses} defenses, won ${a.wins} · ${(a.ms / 1000).toFixed(1)}s (${Math.round(a.ms / Math.max(1, a.rounds))} ms/round)`);
  if (seed === 1) {
    const b = play(seed, faction);
    assert.equal(b.world, a.world, 'same seed, same campaign');
    console.log('  replayed: identical world');
  }
}
console.log('Campaign playthrough: PASS');
