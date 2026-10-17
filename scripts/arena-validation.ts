// Battle arena rules: determinism, replay, information boundary, termination.
// Whether it is fun is decided by people playing it.
import assert from 'node:assert/strict';
import { DEFAULT_PLAYER_PLAN, ENEMY_PRESETS, type ArmyPlan } from '../src/arena/roster.ts';
import {
  TIME_LIMIT, UNIT, choose, createBattle, crisisOptions, orderFree, playerView, replay, runHeadless, step,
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
      assert.ok(b.tick <= TIME_LIMIT + 1, 'within time limit');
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

check('AR09_ARCHERS_SHOOT_ONLY_WHAT_THEIR_SIDE_SEES', () => {
  for (const preset of ENEMY_PRESETS) {
    const b = createBattle(4, plan(), preset.id);
    let shots = 0;
    while (!b.result && b.tick < 3000) {
      if (b.crisis) { choose(b, 'delegate'); continue; }
      if (b.tick === 300) orderFree(b, 'player-free1', 'center');
      step(b);
      for (const a of b.armies.filter(x => x.shootingId)) {
        const target = b.armies.find(x => x.id === a.shootingId)!;
        assert.ok(b.perception[a.side][target.id]?.visible, 'target visible to the shooter side');
        assert.ok(Math.hypot(a.x - target.x, a.y - target.y) <= UNIT.archer.range + 0.5, 'within range');
        assert.ok(a.arrows >= 0, 'arrows never negative');
        shots++;
      }
    }
    assert.ok(shots > 0, `${preset.id}: archers fired`);
  }
});

check('AR10_BRACED_SPEARS_HOLD_A_FRONTAL_CAVALRY_CHARGE', () => {
  // Same numbers, head-on, nothing else on the field: the spearmen should win.
  let infantryWins = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const b = createBattle(seed, plan(), 'mobile');
    const cav = b.armies.find(a => a.id === 'player-left')!;
    const inf = b.armies.find(a => a.id === 'enemy-right')!;
    for (const a of b.armies) if (a !== cav && a !== inf) { a.status = 'gone'; a.x = -999; a.maxMen = 0.001; }
    for (const [a, kind] of [[cav, 'cavalry'], [inf, 'spear']] as const) Object.assign(a, { kind, men: 600, maxMen: 600, morale: 72, baseMorale: 72, cohesion: 100, tags: [], commanders: [], veteran: false, effects: [], order: null });
    inf.x = 100; inf.y = 45; inf.facing = Math.PI; inf.stance = 'hold'; inf.homeX = 100; inf.homeY = 45;
    cav.x = 65; cav.y = 45; cav.facing = 0; cav.order = { kind: 'attack', targetId: inf.id, via: [] };
    b.perception.player[inf.id] = { x: 100, y: 45, tick: 0, px: 100, py: 45, ptick: 0, visible: true, status: 'ready', men: 600, kind: 'spear' };
    while (cav.status === 'ready' && inf.status === 'ready' && b.tick < 3000) { b.crisis = null; step(b); }
    if (inf.status === 'ready') infantryWins++;
  }
  assert.ok(infantryWins >= 3, `infantry won ${infantryWins}/4`);
});

check('AR11_RESERVES_FOLLOW_THE_CENTER_UNTIL_ORDERED', () => {
  const b = createBattle(6, plan(), 'steadfast');
  const center = b.armies.find(a => a.id === 'player-center')!;
  const reserve = b.armies.find(a => a.id === 'player-free2')!;
  for (let i = 0; i < 400 && !b.result; i++) { if (b.crisis) choose(b, 'delegate'); else step(b); }
  assert.ok(center.x > 60, 'center has advanced');
  assert.ok(Math.hypot(reserve.x - center.x, reserve.y - center.y) < 25, 'reserve kept up with the center');
  if (!b.crisis) assert.ok(orderFree(b, reserve.id, 'left'));
  assert.equal(reserve.follow, false, 'an order ends following');
});

console.log(`Battle arena: ${passed}/11 PASS`);
