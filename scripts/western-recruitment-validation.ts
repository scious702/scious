import assert from 'node:assert/strict';
import * as api from '../src/regional/index.ts';
import { runWesternChecks } from './western-test-utils.ts';
const recruit=(api as unknown as {recruitWesternForce:(w:api.RegionalWorldState,id:string,target:string,mode:string)=>unknown}).recruitWesternForce;
const rules=await import('../src/regional/'+'western-recruitment.ts').catch(()=>undefined);
const fresh=()=>api.createWesternHumanPlaySession(42,'cardora').world;
const remove=(w:api.RegionalWorldState,id:string)=>{delete w.commanders[w.forces[id].commanderId];delete w.forces[id];};
const required=()=>assert.equal(typeof recruit,'function','missing recruitment transition');
await runWesternChecks('Western recruitment',{
 RR01_REINFORCE:()=>{required();const w=fresh();w.forces.cardora_vanguard.strength=2000;
  recruit(w,'cardora_vanguard','cardora_sector_02','reinforce');assert.equal(w.forces.cardora_vanguard.strength,3250);assert.equal(w.factions.cardora.commandBudget,0);assert.equal(w.forces.cardora_vanguard.actedThisRound,true);assert.equal(w.forces.cardora_vanguard.status,'ready');api.validateRegionalWorldState(w);},
 RR02_CAP:()=>{required();const w=fresh();w.forces.cardora_guard.strength=4490;recruit(w,'cardora_guard','cardora_sector_01','reinforce');assert.equal(w.forces.cardora_guard.strength,4500);},
 RR03_RECREATE_BOTH_ROLES:()=>{required();for(const [role,strength,target,doctrine] of [['vanguard',1250,'cardora_sector_02','aggressive'],['guard',1125,'cardora_sector_01','balanced']] as const){
  const w=fresh(),id='cardora_'+role;remove(w,id);recruit(w,id,target,'recreate');assert.equal(w.forces[id].strength,strength);assert.equal(w.forces[id].maxStrength,role==='vanguard'?5000:4500);assert.equal(w.forces[id].actedThisRound,true);assert.equal(w.commanders[id+'_commander'].doctrine,doctrine);assert.equal(Object.keys(w.forces).length,30);api.validateRegionalWorldState(w);}},
 RR04_ATOMIC_DENIAL:()=>{required();for(const reason of ['acted','routed','budget','foreign','full','unknown','existing','wrong_target','prototype']){
  const w=reason==='prototype'?api.createHumanPlaySession().world:fresh();let id='cardora_guard',target='cardora_sector_01',mode='reinforce';
  if(reason!=='prototype')w.forces[id].strength=2000;
  if(reason==='acted')w.forces[id].actedThisRound=true;
  if(reason==='routed'){w.round=2;w.forces[id].status='routed';w.forces[id].routedAtRound=1;}
  if(reason==='budget')w.factions.cardora.commandBudget=1;
  if(reason==='foreign'){id='varken_guard';target='varken_sector_02';}
  if(reason==='full')w.forces[id].strength=4500;
  if(reason==='unknown'){id='cardora_extra';mode='recreate';}
  if(reason==='existing')mode='recreate';
  if(reason==='wrong_target')target='cardora_sector_03';
  const before=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,id,target,mode),reason);assert.equal(api.canonicalSerializeRegionalWorldState(w),before,reason);
 }},
 RR05_READY_STACK_AND_ROUTED_COHABITATION:()=>{required();const w=fresh();remove(w,'cardora_vanguard');const before=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,'cardora_vanguard','cardora_sector_01','recreate'));assert.equal(api.canonicalSerializeRegionalWorldState(w),before);
  w.round=2;w.forces.cardora_guard.status='routed';w.forces.cardora_guard.routedAtRound=1;recruit(w,'cardora_vanguard','cardora_sector_01','recreate');api.validateRegionalWorldState(w);api.advanceFactionPhase(w);assert.equal(w.forces.cardora_guard.status,'routed');},
 RR06_ACTED_AND_BUDGET_LOCK:()=>{required();const w=fresh();w.forces.cardora_vanguard.strength=1000;recruit(w,'cardora_vanguard','cardora_sector_02','reinforce');const before=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,'cardora_vanguard','cardora_sector_02','reinforce'));assert.throws(()=>api.attackForce(w,'cardora_vanguard','cardora_sector_03'));assert.equal(api.canonicalSerializeRegionalWorldState(w),before);},
 RR07_MODE_AND_ENEMY_TERRITORY:()=>{required();const w=fresh();remove(w,'cardora_vanguard');const before=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,'cardora_vanguard','cardora_sector_02','reinforce'));assert.throws(()=>recruit(w,'cardora_vanguard','varken_sector_02','recreate'));assert.equal(api.canonicalSerializeRegionalWorldState(w),before);},
 RR08_OWN_PUBLIC_CANDIDATES:()=>{assert.ok(rules,'missing recruitment candidate API');const w=fresh();remove(w,'cardora_vanguard');const before=rules.listWesternRecruitmentCandidates(rules.buildWesternRecruitmentView(w,'cardora'));w.forces.varken_vanguard.strength=1739;w.forces.varken_vanguard.territoryId='varken_sector_01';assert.deepEqual(rules.listWesternRecruitmentCandidates(rules.buildWesternRecruitmentView(w,'cardora')),before);w.factions.cardora.commandBudget=0;w.activeFactionIndex=5;assert.equal(rules.hasWesternRecreationBase(w,'cardora'),true);},
 RR09_CONTESTED_DEFENDER_AND_MISSING_SLOT:()=>{required();const w=fresh(),t=w.territories.cardora_sector_01;w.forces.varken_guard.territoryId=t.id;t.activeFront={attackerFactionId:'varken',attackerForceId:'varken_guard',entryTerritoryId:t.adjacentTerritoryIds[0],depth:1};w.forces.cardora_guard.strength=2000;api.validateRegionalWorldState(w);const before=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,'cardora_guard',t.id,'reinforce'));assert.equal(api.canonicalSerializeRegionalWorldState(w),before);remove(w,'cardora_guard');const missing=api.canonicalSerializeRegionalWorldState(w);assert.throws(()=>recruit(w,'cardora_guard',t.id,'recreate'));assert.equal(api.canonicalSerializeRegionalWorldState(w),missing);},
});
