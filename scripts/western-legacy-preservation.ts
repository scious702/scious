import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalSerializeRegionalWorldState } from '../src/regional/serialization.ts';
import { createHumanScenarioWorld, scenarioAiContext, type HumanScenarioId } from '../src/regional/human-scenarios.ts';
import { buildHumanPlayView, listHumanLegalCommands } from '../src/regional/human-play.ts';
import { proposeSeededCommandForForce } from '../src/regional/seeded-ai.ts';
import { runWesternChecks } from './western-test-utils.ts';

const baseline=JSON.parse(readFileSync('artifacts/western-runtime-preflight-2026-10-04/legacy-baseline.json','utf8'));
await runWesternChecks('Legacy preservation', Object.fromEntries(baseline.cases.map((entry: {
  scenarioId:HumanScenarioId;seed:number;canonicalWorld:string;
  views:{factionId:string;view:unknown;legal:unknown}[];proposals:unknown[];
})=>[`${entry.scenarioId}_${entry.seed}`,()=>{
  const world=createHumanScenarioWorld(entry.scenarioId,entry.seed);
  assert.equal(canonicalSerializeRegionalWorldState(world),entry.canonicalWorld);
  for(const expected of entry.views){
    const session={world:structuredClone(world),playerFactionId:expected.factionId,rotateFactionOrderEachRound:true,scenarioId:entry.scenarioId};
    assert.deepEqual(buildHumanPlayView(session),expected.view);
    assert.deepEqual(listHumanLegalCommands(session),expected.legal);
  }
  const proposals=[];
  for(const factionId of world.factionOrder){
    const active=structuredClone(world);active.activeFactionIndex=active.factionOrder.indexOf(factionId);
    const forceIds=Object.values(active.forces).filter(f=>f.factionId===factionId).map(f=>f.id).sort();
    for(const [ordinal,forceId] of forceIds.entries()) proposals.push(proposeSeededCommandForForce(active,forceId,ordinal,scenarioAiContext(entry.scenarioId,active,factionId)));
  }
  assert.deepEqual(proposals,entry.proposals);
}])));
