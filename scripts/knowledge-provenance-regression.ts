import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildFactionAiView,
  buildHumanPlayView,
  createHumanPlaySession,
  deserializeRegionalWorldState,
  generateCommandCandidates,
  observeTerritoryForFaction,
  serializeRegionalWorldState,
  territoryIntelFreshness,
  validateRegionalWorldState,
} from '../src/regional/index.ts';
import type { HumanPlaySession } from '../src/regional/index.ts';

const records: { id: string; passed: boolean; error?: string }[] = [];
function check(id: string, test: () => void): void {
  try {
    test();
    records.push({ id, passed: true });
    console.log('PASS', id);
  } catch (error) {
    records.push({ id, passed: false, error: String(error) });
    console.error('FAIL', id, error);
  }
}

const emptyHome = (): HumanPlaySession => {
  const session = createHumanPlaySession(42, 'kingdom');
  Object.assign(session.world.forces.empire_guard, {
    territoryId: 'empire_frontier', status: 'routed', routedAtRound: 1,
  });
  observeTerritoryForFaction(session.world, 'kingdom', 'empire_home');
  return session;
};
const homeEmpty = (session: HumanPlaySession) =>
  buildHumanPlayView(session).emptyTerritoryObservations.find(
    observation => observation.territoryId === 'empire_home',
  );

check('KP_OCCUPIED_REPORT_RELOCATION_DOES_NOT_REWRITE_PAST_AS_EMPTY', () => {
  const session = createHumanPlaySession(42, 'kingdom');
  observeTerritoryForFaction(session.world, 'kingdom', 'empire_home');
  assert.equal(homeEmpty(session), undefined);
  session.world.round = 2;
  session.world.forces.empire_guard.territoryId = 'empire_frontier';
  session.world.forces.empire_vanguard.territoryId = 'empire_home';
  validateRegionalWorldState(session.world);
  observeTerritoryForFaction(session.world, 'kingdom', 'empire_frontier');
  assert.equal(homeEmpty(session), undefined, 'R1 observed guard, never empty home');
  assert.equal(
    territoryIntelFreshness(session.world.knowledge.kingdom, 'empire_home', session.world.round),
    'UNKNOWN',
    'relocated occupied report must not leave behind false current/empty freshness',
  );
  assert.ok(buildHumanPlayView(session).enemyReports.some(
    report => report.forceId === 'empire_guard' && report.believedTerritoryId === 'empire_frontier',
  ));
});

check('KP_REAL_EMPTY_OBSERVATION_PERSISTS_AND_ROUNDTRIPS', () => {
  const session = emptyHome();
  assert.deepEqual(homeEmpty(session), {
    territoryId: 'empire_home', observedAtRound: 1, ageRounds: 0, freshness: 'CURRENT',
  });
  session.world.round = 2;
  // Hidden arrival cannot erase what was actually seen at R1.
  session.world.forces.empire_vanguard.territoryId = 'empire_home';
  observeTerritoryForFaction(session.world, 'kingdom', 'empire_frontier');
  assert.deepEqual(homeEmpty(session), {
    territoryId: 'empire_home', observedAtRound: 1, ageRounds: 1, freshness: 'RECENT',
  });
  const restored = { ...session, world: deserializeRegionalWorldState(serializeRegionalWorldState(session.world)) };
  assert.deepEqual(buildHumanPlayView(restored), buildHumanPlayView(session));
  assert.deepEqual(restored.world, session.world);
});

check('KP_OCCUPIED_REOBSERVATION_SUPERSEDES_EMPTY_EVIDENCE', () => {
  const session = emptyHome();
  session.world.round = 2;
  session.world.forces.empire_guard.territoryId = 'empire_home';
  observeTerritoryForFaction(session.world, 'kingdom', 'empire_home');
  assert.equal(homeEmpty(session), undefined);
  assert.ok(buildHumanPlayView(session).enemyReports.some(
    report => report.forceId === 'empire_guard' && report.observedAtRound === 2,
  ));
});

check('KP_TIMESTAMP_ONLY_RAW_SAVE_PRESERVES_UNCERTAINTY', () => {
  const session = emptyHome();
  const legacy = JSON.parse(serializeRegionalWorldState(session.world));
  legacy.knowledge.kingdom.territoryObservations.empire_home = { observedAtRound: 1 };
  const restored = { ...session, world: deserializeRegionalWorldState(JSON.stringify(legacy)) };
  assert.equal(homeEmpty(restored), undefined, 'legacy timestamp has no evidence of emptiness');
  assert.deepEqual(restored.world.knowledge.kingdom.territoryObservations, legacy.knowledge.kingdom.territoryObservations);
  assert.deepEqual(restored.world.knowledge.kingdom.enemyForceReports, legacy.knowledge.kingdom.enemyForceReports);
});

check('KP_TIMESTAMP_ONLY_WITHOUT_REPORT_IS_UNKNOWN_TO_AI', () => {
  const session = createHumanPlaySession(42, 'kingdom');
  const knowledge = session.world.knowledge.kingdom;
  delete knowledge.enemyForceReports.league_vanguard;
  knowledge.territoryObservations.league_frontier = { observedAtRound: session.world.round };
  assert.equal(
    territoryIntelFreshness(knowledge, 'league_frontier', session.world.round),
    'UNKNOWN',
    'timestamp-only observation must not mean current empty intelligence',
  );
  const candidates = generateCommandCandidates(
    buildFactionAiView(session.world, 'kingdom'),
    'kingdom_guard',
  );
  assert.ok(candidates.some(candidate =>
    candidate.kind === 'SCOUT' && candidate.targetTerritoryId === 'league_frontier'
  ), 'AI must refresh timestamp-only/no-report uncertainty instead of treating it as known empty');
});

check('KP_BAD_EMPTY_EVIDENCE_REJECTED_AT_SAVE_BOUNDARY', () => {
  for (const value of ['true', 1, null, [], {}]) {
    const raw = JSON.parse(serializeRegionalWorldState(emptyHome().world));
    raw.knowledge.kingdom.territoryObservations.empire_home.observedEmpty = value;
    assert.throws(() => deserializeRegionalWorldState(JSON.stringify(raw)), /observedEmpty/);
  }
});

check('KP_HIDDEN_TRUTH_CANNOT_REFRESH_OR_CREATE_EMPTY_EVIDENCE', () => {
  const session = emptyHome();
  const beforeView = buildHumanPlayView(session);
  const beforeKnowledge = structuredClone(session.world.knowledge.kingdom);
  session.world.forces.empire_guard.territoryId = 'empire_home';
  session.world.forces.empire_guard.strength = 9876;
  validateRegionalWorldState(session.world);
  assert.deepEqual(buildHumanPlayView(session), beforeView);
  assert.deepEqual(session.world.knowledge.kingdom, beforeKnowledge);
});

// Execute the existing CLI save adapters without their interactive entry point.
const cliSource = readFileSync(new URL('./human-play.ts', import.meta.url), 'utf8');
const entryPoint = cliSource.lastIndexOf('await main();');
assert.ok(entryPoint >= 0, 'CLI entry point must be isolated for adapter regression');
const adapterUrl = new URL(`./.knowledge-provenance-cli-${process.pid}.ts`, import.meta.url);
writeFileSync(adapterUrl, `${cliSource.slice(0, entryPoint)}\nexport { loadHumanCliSave, serializeHumanCliSave };\n`);
try {
  const { loadHumanCliSave, serializeHumanCliSave } = await import(adapterUrl.href);
  check('KP_ACTUAL_CLI_RAW_AND_WRAPPED_LEGACY_SAVES_STAY_UNCERTAIN', () => {
    const session = emptyHome();
    const legacy = JSON.parse(serializeRegionalWorldState(session.world));
    legacy.knowledge.kingdom.territoryObservations.empire_home = { observedAtRound: 1 };
    const legacyWorld = JSON.stringify(legacy);
    const wrapped = JSON.stringify({
      format: 'regional-control-human-play-v1', playerFactionId: 'kingdom',
      rotateFactionOrderEachRound: true, world: legacyWorld, seenMomentIds: [],
    });
    for (const serialized of [legacyWorld, wrapped]) {
      const loaded = loadHumanCliSave(serialized, session, new Set(), 'three_banners_border_war');
      assert.equal(homeEmpty(loaded.session), undefined);
      assert.deepEqual(loaded.session.world.knowledge.kingdom, legacy.knowledge.kingdom);
    }
    const actualEmptySave = serializeHumanCliSave(session, new Set(), 'three_banners_border_war');
    const restored = loadHumanCliSave(actualEmptySave, session, new Set(), 'three_banners_border_war');
    assert.deepEqual(homeEmpty(restored.session), {
      territoryId: 'empire_home', observedAtRound: 1, ageRounds: 0, freshness: 'CURRENT',
    });
  });
} finally {
  unlinkSync(fileURLToPath(adapterUrl));
}

mkdirSync('artifacts/critical-fixes-2026-10-03', { recursive: true });
writeFileSync('artifacts/critical-fixes-2026-10-03/knowledge-provenance-regression-results.json', JSON.stringify(records, null, 2));
console.log(`Knowledge provenance regression: ${records.filter(record => record.passed).length}/${records.length} PASS`);
if (records.some(record => !record.passed)) process.exitCode = 1;
