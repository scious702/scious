import assert from 'node:assert/strict';
import { createWesternCampaignWorld } from '../src/regional/western-campaign.ts';
import { createHumanPlayCandidateWorld } from '../src/regional/human-candidate.ts';
import { canonicalSerializeRegionalWorldState, deserializeRegionalWorldState, serializeRegionalWorldState } from '../src/regional/serialization.ts';
import { buildHumanPlayView, buildHumanPublicDevelopments, executeHumanCommand, listHumanLegalCommands } from '../src/regional/human-play.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { runWesternChecks } from './western-test-utils.ts';
import * as transitions from '../src/regional/transitions.ts';
import { buildFactionAiView, generateCommandCandidates, proposeSeededCommandForForce, executeProposedCommand, attackForce } from '../src/regional/index.ts';
const rest=(world:Parameters<typeof transitions.redeployForce>[0],id:string)=>{
  assert.ok('restForce' in transitions,'rest transition must exist');
  return (transitions as unknown as {restForce:(w:typeof world,id:string)=>unknown}).restForce(world,id);
};
const fresh=()=>{const w=createWesternCampaignWorld();w.activeFactionIndex=w.factionOrder.indexOf('varken');w.forces.varken_vanguard.strength=2000;return w;};
const contested=()=>{
  const w=fresh(),t=w.territories.varken_sector_02;w.forces.varken_guard.strength=2000;
  w.forces.cardora_vanguard.territoryId=t.id;
  t.activeFront={attackerFactionId:'cardora',attackerForceId:'cardora_vanguard',depth:1,entryTerritoryId:t.adjacentTerritoryIds[0]};
  validateRegionalWorldState(w);return w;
};
await runWesternChecks('Western rest',{
  WR01_RECOVERY_COST_AND_UNCHANGED_CONTEXT:()=>{
    for(const [id,before,after] of [['varken_vanguard',2000,2500],['varken_guard',2000,2450],['varken_vanguard',4900,5000]] as const){
      const w=fresh();w.forces[id].strength=before;const snapshot=structuredClone(w);rest(w,id);
      assert.equal(w.forces[id].strength,after);assert.equal(w.forces[id].actedThisRound,true);assert.equal(w.factions.varken.commandBudget,1);
      assert.equal(w.forces[id].status,snapshot.forces[id].status);assert.equal(w.forces[id].territoryId,snapshot.forces[id].territoryId);
      assert.deepEqual(w.territories,snapshot.territories);assert.deepEqual(w.knowledge,snapshot.knowledge);validateRegionalWorldState(w);
      const serialized=serializeRegionalWorldState(w);assert.equal(serializeRegionalWorldState(deserializeRegionalWorldState(serialized)),serialized);
    }
  },
  WR02_UNAVAILABLE_ATOMIC:()=>{
    assert.ok('restForce' in transitions);
    const mutations=[(w:ReturnType<typeof fresh>)=>{w.forces.varken_vanguard.strength=5000;},
      (w:ReturnType<typeof fresh>)=>{w.forces.varken_vanguard.actedThisRound=true;},
      (w:ReturnType<typeof fresh>)=>{w.forces.varken_vanguard.status='routed';w.forces.varken_vanguard.routedAtRound=1;},
      (w:ReturnType<typeof fresh>)=>{w.factions.varken.commandBudget=0;},
      (w:ReturnType<typeof fresh>)=>{w.activeFactionIndex=0;}];
    for(const mutate of mutations){const w=fresh();mutate(w);validateRegionalWorldState(w);const before=canonicalSerializeRegionalWorldState(w);assert.throws(()=>rest(w,'varken_vanguard'));assert.equal(canonicalSerializeRegionalWorldState(w),before);}
    const legacy=createHumanPlayCandidateWorld();const before=canonicalSerializeRegionalWorldState(legacy);assert.throws(()=>rest(legacy,'kingdom_vanguard'));assert.equal(canonicalSerializeRegionalWorldState(legacy),before);
  },
  WR03_COMMITTED_DEFENDER_AND_ATTACKER:()=>{
    assert.ok('restForce' in transitions);
    const w=fresh();w.forces.varken_guard.strength=2000;const t=w.territories.varken_sector_02;
    w.forces.cardora_vanguard.territoryId=t.id;t.activeFront={attackerFactionId:'cardora',attackerForceId:'cardora_vanguard',depth:1,entryTerritoryId:t.adjacentTerritoryIds[0]};
    validateRegionalWorldState(w);const snapshot=structuredClone(w);rest(w,'varken_guard');
    assert.equal(w.forces.varken_guard.strength,2450);assert.equal(w.factions.varken.commandBudget,1);assert.equal(w.forces.varken_guard.actedThisRound,true);
    assert.deepEqual(w.territories,snapshot.territories);assert.deepEqual(w.knowledge,snapshot.knowledge);
    w.activeFactionIndex=0;w.forces.cardora_vanguard.strength=2000;const attackingBefore=canonicalSerializeRegionalWorldState(w);assert.throws(()=>rest(w,'cardora_vanguard'));assert.equal(canonicalSerializeRegionalWorldState(w),attackingBefore);
  },
  WR04_HUMAN_LEGAL_EXECUTE_AND_WRONG_TARGET:()=>{
    const w=fresh();const session={world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    const legal=listHumanLegalCommands(session).find(c=>c.kind==='REST'&&c.forceId==='varken_vanguard');assert.ok(legal);
    const before=canonicalSerializeRegionalWorldState(w);assert.throws(()=>executeHumanCommand(session,{...legal,targetTerritoryId:'varken_sector_01'}));assert.equal(canonicalSerializeRegionalWorldState(w),before);
    const result=executeHumanCommand(session,legal);assert.equal(result.outcome,'rested');assert.equal(result.ownStrengthAfter,2500);
    assert.equal(listHumanLegalCommands(session).some(c=>c.forceId==='varken_vanguard'),false);
    const developments=buildHumanPublicDevelopments(session,0);assert.ok(developments.some(d=>d.kind==='own_force_rested'));
  },
  WR05_ENEMY_REST_DOES_NOT_REVEAL:()=>{
    const w=createWesternCampaignWorld();w.forces.cardora_vanguard.strength=1739;const session={world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    const before=buildHumanPlayView(session);rest(w,'cardora_vanguard');assert.deepEqual(buildHumanPlayView(session),before);
    assert.deepEqual(buildHumanPublicDevelopments(session,0),[]);
    const text=JSON.stringify({view:buildHumanPlayView(session),log:buildHumanPublicDevelopments(session,0)});
    for(const hidden of ['1739','2239','strengthBefore','strengthAfter'])assert.equal(text.includes(hidden),false);
  },
  WR06_COMMITTED_AI_THRESHOLD_AND_EXECUTION:()=>{
    const w=contested();w.forces.varken_guard.strength=2250;
    assert.deepEqual(generateCommandCandidates(buildFactionAiView(w,'varken'),'varken_guard'),[{kind:'REST',targetTerritoryId:'varken_sector_02',priorityBand:'high',rationale:'rest_understrength'}]);
    const p=proposeSeededCommandForForce(w,'varken_guard');assert.equal(p.kind,'REST');const copy=structuredClone(w);
    executeProposedCommand(w,p);executeProposedCommand(copy,p);assert.equal(canonicalSerializeRegionalWorldState(w),canonicalSerializeRegionalWorldState(copy));
    assert.equal(w.forces.varken_guard.strength,2700);assert.equal(w.forces.varken_guard.actedThisRound,true);assert.equal(w.factions.varken.commandBudget,1);
    const above=contested();above.forces.varken_guard.strength=2251;
    assert.equal(generateCommandCandidates(buildFactionAiView(above,'varken'),'varken_guard').some(c=>c.kind==='REST'),false);
    const invading=contested();invading.activeFactionIndex=invading.factionOrder.indexOf('cardora');invading.forces.cardora_vanguard.strength=1000;
    assert.equal(generateCommandCandidates(buildFactionAiView(invading,'cardora'),'cardora_vanguard').some(c=>c.kind==='REST'),false);
  },
  WR07_COMMITTED_HUMAN_SAVE_AND_INFORMATION:()=>{
    const w=contested(),session={world:w,playerFactionId:'varken',rotateFactionOrderEachRound:true,scenarioId:'western_campaign' as const};
    const observer={...session,playerFactionId:'cardora'},enemyView=buildHumanPlayView(observer),snapshot=structuredClone(w);
    const commands=listHumanLegalCommands(session),command=commands.find(c=>c.kind==='REST'&&c.forceId==='varken_guard');assert.ok(command);
    assert.ok(commands.some(c=>c.kind==='ATTACK'&&c.forceId==='varken_guard'&&c.targetTerritoryId==='varken_sector_02'));
    assert.equal(commands.some(c=>c.forceId==='varken_guard'&&(c.kind==='REDEPLOY'||c.kind==='RECRUIT')),false);
    const copy=deserializeRegionalWorldState(serializeRegionalWorldState(w));executeHumanCommand(session,command);
    executeHumanCommand({...session,world:copy},command);assert.equal(canonicalSerializeRegionalWorldState(w),canonicalSerializeRegionalWorldState(copy));
    assert.deepEqual(w.territories,snapshot.territories);assert.deepEqual(w.knowledge,snapshot.knowledge);
    const afterView=buildHumanPlayView(observer);assert.deepEqual(afterView,enemyView);assert.deepEqual(buildHumanPublicDevelopments(observer,snapshot.history.length),[]);
    const before=canonicalSerializeRegionalWorldState(w);assert.throws(()=>attackForce(w,'varken_guard','varken_sector_02'));assert.equal(canonicalSerializeRegionalWorldState(w),before);
  },
});
