// Battle arena rules: determinism, replay, information boundary, termination.
// Whether it is fun is decided by people playing it.
import assert from 'node:assert/strict';
import { DEFAULT_PLAYER_PLAN, ENEMY_PRESETS, type ArmyPlan } from '../src/arena/roster.ts';
import {
  TIME_LIMIT, choose, createBattle, crisisOptions, orderFree, playerView, replay, runHeadless, step,
  type Battle, type CrisisOption,
} from '../src/arena/sim.ts';
import { Arena } from '../src/ui/arena.ts';

const plan = (): ArmyPlan[] => DEFAULT_PLAYER_PLAN.map(p => ({ ...p, commanders: [...p.commanders] }));
const active = (b: Battle, o: CrisisOption[]): string =>
  (o.find(x => x.id.startsWith('ability:')) ?? o.find(x => x.id.startsWith('free:') && x.envoys <= b.envoys) ?? o.at(-1)!).id;
const snapshot = (b: Battle): string => JSON.stringify({ t: b.tick, r: b.result, a: b.armies.map(a => [a.id, a.men.toFixed(6), a.morale.toFixed(6), a.x.toFixed(6), a.y.toFixed(6), a.status]) });

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

check('AR01_SAME_SEED_SAME_BATTLE', () => {
  for (const preset of ENEMY_PRESETS) {
    const a = runHeadless(createBattle(7, plan(), preset.id), active);
    const b = runHeadless(createBattle(7, plan(), preset.id), active);
    assert.equal(snapshot(a), snapshot(b), preset.id);
  }
});

check('AR02_REPLAY_FROM_INPUTS', () => {
  const live = createBattle(11, plan(), 'mobile');
  while (!live.result) {
    if (live.crisis) choose(live, active(live, crisisOptions(live)));
    else {
      if (live.tick === 300) orderFree(live, 'player-free1', 'center');
      step(live);
    }
  }
  assert.ok(live.inputs.some(i => i.crisisId === 0), 'free order recorded');
  const again = replay(11, plan(), 'mobile', live.inputs, live.tick + 1);
  assert.equal(snapshot(again), snapshot(live));
});

check('AR03_EVERY_BATTLE_ENDS', () => {
  for (const preset of ENEMY_PRESETS) for (let seed = 1; seed <= 6; seed++) {
    for (const pick of [() => 'delegate', active]) {
      const b = runHeadless(createBattle(seed, plan(), preset.id), pick);
      assert.ok(b.result, `${preset.id} seed ${seed} ended`);
      assert.ok(b.tick <= TIME_LIMIT, 'within time limit');
    }
  }
});

check('AR04_PLAYER_SEES_ONLY_PERCEIVED_ENEMIES', () => {
  const b = createBattle(3, plan(), 'mobile');
  let sawHidden = false;
  while (!b.result && b.tick < 2000) {
    // Every enemy shown to the player has been seen by the player at some point.
    for (const e of playerView(b)) assert.ok(b.perception.player[e.id], 'shown enemy was perceived');
    // A crisis about an enemy army is only raised while the player can see it.
    if (b.crisis?.enemyId && b.crisis.tick === b.tick) assert.ok(b.perception.player[b.crisis.enemyId]?.visible, 'crisis enemy visible');
    if (b.armies.some(a => a.side === 'enemy' && a.status !== 'gone' && !b.perception.player[a.id]?.visible)) sawHidden = true;
    if (b.crisis) choose(b, 'delegate'); else step(b);
  }
  assert.ok(sawHidden, 'some enemy army was hidden at some point (fog works)');
});

check('AR05_ENEMY_LOG_HIDDEN_FROM_PLAYER_LOG', () => {
  const b = runHeadless(createBattle(1, plan(), 'mobile'));
  assert.ok(b.enemyLog.length > 0, 'enemy general acted');
  for (const e of b.enemyLog) assert.ok(!b.log.some(l => l.text === e.text), 'enemy decisions are not in the player log');
});

check('AR06_CHOICES_CHANGE_THE_BATTLE', () => {
  const differs = ENEMY_PRESETS.some(p => snapshot(runHeadless(createBattle(5, plan(), p.id))) !== snapshot(runHeadless(createBattle(5, plan(), p.id), active)));
  assert.ok(differs);
});

check('AR07_ENVOYS_ARE_LIMITED', () => {
  const b = createBattle(2, plan(), 'steadfast');
  assert.ok(orderFree(b, 'player-free1', 'left'));
  assert.ok(orderFree(b, 'player-free2', 'right'));
  b.envoys = 0;
  assert.ok(!orderFree(b, 'player-free1', 'center'), 'no envoys, no order');
});

check('AR08_SEATING_SWAPS_KEEP_EACH_COMMANDER_ONCE', () => {
  const arena = new Arena(() => {}, () => {});
  arena.seat('left', 0, 'karen');          // karen moves from center chief; brita takes her place
  arena.seat('center', 2, 'mira');         // mira moves from right; erin goes to right
  arena.seat('right', 0, '');              // empty seat allowed
  const seated = arena.plan.flatMap(p => p.commanders).filter(Boolean);
  assert.equal(new Set(seated).size, seated.length);
  assert.deepEqual(arena.plan.find(p => p.slot === 'center')!.commanders, ['brita', 'leon', 'mira']);
  assert.equal(arena.warnings.length, 1);
});

console.log(`Battle arena: ${passed}/8 PASS`);
