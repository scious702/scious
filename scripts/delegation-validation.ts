// "첫 위임" rules: determinism, the information boundary (hidden selves and
// true enemy numbers never reach the player view), random lives, shaded
// reports, wounds, and in-person command replaying exactly.
import assert from 'node:assert/strict';
import { createBattle, crisisOptions, choose, step } from '../src/arena/sim.ts';
import {
  MISSIONS, battleOptions, battleSeed, enemyFor, newDelegation, planFor, playerView, runMission, trueEnemyStrength,
  type DelegationState, type MissionChoice,
} from '../src/delegation/campaign.ts';

let passed = 0;
const check = (name: string, fn: () => void): void => { fn(); passed += 1; console.log(`${name}: PASS`); };

const playAll = (seed: number, choices: Omit<MissionChoice, 'generalId'>[]): DelegationState => {
  let s = newDelegation(seed);
  for (const c of choices) {
    const id = s.generals.find(g => !g.wounded)!.id;
    s = runMission(s, { ...c, generalId: id }).state;
  }
  return s;
};
const choices: Omit<MissionChoice, 'generalId'>[] = [
  { objective: 'hold', autonomy: 'limited' },
  { objective: 'delay', autonomy: 'strict' },
  { objective: 'destroy', autonomy: 'full' },
  { objective: 'delay', autonomy: 'limited' },
];

check('DL01_SAME_SEED_SAME_CHOICES_SAME_STORY', () => {
  assert.equal(JSON.stringify(playAll(5, choices)), JSON.stringify(playAll(5, choices)));
});

check('DL02_PLAYER_VIEW_HIDES_THE_TRUTH', () => {
  for (const seed of [1, 2, 3]) {
    const s = playAll(seed, choices);
    const shown = JSON.stringify(playerView(s));
    for (const word of ['hidden', 'prowess', 'honesty', 'ambition', '"true"']) assert.ok(!shown.includes(word), `view leaks ${word}`);
    const fresh = JSON.stringify(playerView(newDelegation(seed)));
    for (const m of MISSIONS) assert.ok(!fresh.includes(`"${trueEnemyStrength(seed, m)}"`) && !fresh.includes(`:${trueEnemyStrength(seed, m)},`), 'true enemy strength not shown before battle');
  }
});

check('DL03_SAME_PEOPLE_DIFFERENT_LIVES', () => {
  const lives = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) lives.add(JSON.stringify(newDelegation(seed).generals.map(g => g.hidden)));
  assert.ok(lives.size >= 6, `only ${lives.size} distinct lives`);
  const names = newDelegation(1).generals.map(g => g.name).join();
  assert.equal(newDelegation(9).generals.map(g => g.name).join(), names, 'same identities every game');
});

check('DL04_DISHONEST_GENERALS_SHADE_BAD_DAYS', () => {
  let shaded = 0;
  let honestShaded = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const g of newDelegation(seed).generals) {
      const s = newDelegation(seed);
      const r = runMission(s, { generalId: g.id, objective: 'destroy', autonomy: 'limited' }).report;
      const told = Number(r.official.find(l => l.startsWith('아군 손실'))?.match(/[\d,]+/)?.[0].replace(/,/g, '') ?? NaN);
      const counted = Math.round(r.ownLost / 50) * 50;
      if (told < counted - 50) {
        if (g.hidden.honesty < 0.5) shaded++; else honestShaded++;
      }
    }
  }
  assert.ok(shaded > 0, 'some dishonest general shaded a report');
  assert.equal(honestShaded, 0, 'honest generals never shade');
});

check('DL05_WOUNDED_GENERALS_SIT_OUT_ONE_MISSION', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = newDelegation(seed);
    for (const g of s.generals) {
      const r = runMission({ ...s }, { generalId: g.id, objective: 'hold', autonomy: 'full' });
      if (!r.report.wounded) continue;
      assert.throws(() => runMission(r.state, { generalId: g.id, objective: 'hold', autonomy: 'limited' }), /wounded/);
      const other = r.state.generals.find(x => !x.wounded)!;
      const after = runMission(r.state, { generalId: other.id, objective: 'hold', autonomy: 'limited' }).state;
      assert.equal(after.generals.find(x => x.id === g.id)!.wounded, false, 'healed after sitting out');
      return;
    }
    s = newDelegation(seed);
  }
  assert.fail('no wound happened in 40 seeds');
});

check('DL06_IN_PERSON_COMMAND_REPLAYS_EXACTLY', () => {
  const s = newDelegation(3);
  const m = MISSIONS[0];
  const g = s.generals[0];
  const plan = planFor(m, g, 'hold');
  const live = createBattle(battleSeed(s), plan, enemyFor(s, m), { ...battleOptions(g, 'limited', m), reserveGeneral: false });
  while (!live.result) {
    if (live.crisis) choose(live, crisisOptions(live).at(-1)!.id);
    else step(live);
  }
  const r = runMission(s, { generalId: g.id, objective: 'hold', autonomy: 'limited', direct: { plan, inputs: live.inputs } });
  assert.equal(r.battle.tick, live.tick);
  assert.equal(r.report.won, live.result.winner === 'player' ? 'win' : live.result.winner === 'enemy' ? 'loss' : 'draw');
  assert.ok(r.report.direct);
});

console.log(`First delegation: ${passed}/6 PASS`);
