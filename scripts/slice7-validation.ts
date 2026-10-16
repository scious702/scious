import assert from 'node:assert/strict';
import {
  canonicalSerializeRegionalWorldState,
  runHeadlessCampaign,
  validateRegionalWorldState,
} from '../src/regional/index.ts';

export function runSlice7Validation() {
  const tests: { id: string; passed: boolean; message: string }[] = [];
  const check = (id: string, fn: () => void) => {
    try {
      fn();
      tests.push({ id, passed: true, message: 'PASS' });
    } catch (error) {
      tests.push({
        id,
        passed: false,
        message: error instanceof Error ? error.stack ?? error.message : String(error),
      });
    }
  };

  check('RC7_01_SAME_SEED_HEADLESS_REPLAY_IS_EXACT', () => {
    const a = runHeadlessCampaign(7001, 12);
    const b = runHeadlessCampaign(7001, 12);
    assert.deepEqual(a.summary, b.summary);
    assert.deepEqual(a.commandTrace, b.commandTrace);
    assert.equal(
      canonicalSerializeRegionalWorldState(a.world),
      canonicalSerializeRegionalWorldState(b.world),
    );
  });

  check('RC7_02_MULTI_SEED_CAMPAIGNS_PRESERVE_INVARIANTS', () => {
    for (let seed = 1; seed <= 32; seed += 1) {
      const result = runHeadlessCampaign(seed, 12);
      validateRegionalWorldState(result.world);
      assert.ok(['territorial_victory', 'max_round', 'deadlock'].includes(result.summary.terminationReason));
      assert.ok(result.summary.endRound >= 1 && result.summary.endRound <= 12);
      assert.equal(Object.values(result.summary.territoryCounts).reduce((sum, count) => sum + count, 0), 6);
      if (result.summary.terminationReason === 'territorial_victory') {
        assert.ok(result.summary.winnerFactionId);
        assert.ok(result.summary.territoryCounts[result.summary.winnerFactionId!] >= 4);
      }
    }
  });

  check('RC7_03_MULTI_SEED_SET_CONTAINS_AI_VS_AI_CAPTURE', () => {
    let observed = false;
    for (let seed = 1; seed <= 64 && !observed; seed += 1) {
      observed = runHeadlessCampaign(seed, 12).summary.captureCount > 0;
    }
    assert.equal(observed, true);
  });

  check('RC7_04_MULTI_SEED_SET_CONTAINS_COUNTERATTACK', () => {
    let observed = false;
    for (let seed = 1; seed <= 64 && !observed; seed += 1) {
      observed = runHeadlessCampaign(seed, 12).summary.counterattackCount > 0;
    }
    assert.equal(observed, true);
  });

  check('RC7_05_MULTI_SEED_SET_CONTAINS_STALE_INTEL_DECISION_PATH', () => {
    let observed = false;
    for (let seed = 1; seed <= 64 && !observed; seed += 1) {
      observed = runHeadlessCampaign(seed, 12).summary.staleIntelDecisionCount > 0;
    }
    assert.equal(observed, true);
  });

  check('RC7_06_MULTI_SEED_SET_CONTAINS_TRIGGERED_AUTHORED_EVENT', () => {
    let observed = false;
    for (let seed = 1; seed <= 64 && !observed; seed += 1) {
      observed = runHeadlessCampaign(seed, 12).summary.triggeredEventCount > 0;
    }
    assert.equal(observed, true);
  });

  check('RC7_07_NO_DEADLOCK_IN_FIRST_32_SEEDS', () => {
    const deadlocks: number[] = [];
    for (let seed = 1; seed <= 32; seed += 1) {
      if (runHeadlessCampaign(seed, 12).summary.terminationReason === 'deadlock') deadlocks.push(seed);
    }
    assert.deepEqual(deadlocks, []);
  });

  check('RC7_08_HISTORY_IDS_REMAIN_UNIQUE', () => {
    for (let seed = 1; seed <= 16; seed += 1) {
      const world = runHeadlessCampaign(seed, 12).world;
      const ids = world.history.map(entry => entry.id);
      assert.equal(new Set(ids).size, ids.length);
    }
  });

  check('RC7_09_CAMPAIGN_DOES_NOT_REQUIRE_BATTLE_RNG', () => {
    const a = runHeadlessCampaign(9909, 12);
    const b = runHeadlessCampaign(9909, 12);
    assert.equal(a.summary.battleCount, b.summary.battleCount);
    assert.deepEqual(
      a.world.history.filter(entry => entry.kind === 'battle_resolved'),
      b.world.history.filter(entry => entry.kind === 'battle_resolved'),
    );
  });

  check('RC7_10_MAX_ROUND_IS_HARD_BOUND', () => {
    for (const maxRound of [1, 2, 4]) {
      const result = runHeadlessCampaign(1234, maxRound);
      assert.ok(result.summary.endRound <= maxRound);
    }
  });

  const passed = tests.filter(test => test.passed).length;
  const failed = tests.length - passed;
  for (const test of tests) {
    console.log(`${test.passed ? 'PASS' : 'FAIL'} ${test.id}${test.passed ? '' : `\n${test.message}`}`);
  }
  console.log(`\nSlice 7 validation: ${passed}/${tests.length} PASS`);
  if (failed > 0) process.exitCode = 1;
  return { passed, failed, tests };
}

runSlice7Validation();
