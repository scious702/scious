import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {advanceFactionPhase,buildHumanPlayView,canonicalSerializeRegionalWorldState,createHumanPlaySession,executeHumanCommand,executeProposedCommand,territoryIntelFreshness,borderIntelCandidates,buildFactionAiView,createFirstRegionalWorld,deserializeRegionalWorldState,generateCommandCandidates,proposeCommandForForce,resolveRoundStartStrategicEvent,scoutTerritory,serializeRegionalWorldState,strategicEventTriggerRoll,validateRegionalWorldState} from '../src/regional/index.ts';
import type {RegionalWorldState} from '../src/regional/index.ts';
const records:{id:string;passed:boolean;error?:string}[]=[];
function check(id:string,fn:()=>void){try{fn();records.push({id,passed:true});console.log('PASS',id);}catch(e){records.push({id,passed:false,error:String(e)});console.log('FAIL',id,e);}}
function emptyHome(){const w=createFirstRegionalWorld();Object.assign(w.forces.empire_guard,{territoryId:'empire_frontier',status:'routed',routedAtRound:1});validateRegionalWorldState(w);return w;}
function observation(w:RegionalWorldState){return (w.knowledge.kingdom as unknown as {territoryObservations?:Record<string,{observedAtRound:number}>}).territoryObservations?.empire_home;}
check('NI_A_EMPTY_SCOUT_IS_CURRENT_THEN_RECENT_NOT_UNKNOWN',()=>{
 const w=emptyHome();w.commanders.kingdom_vanguard_commander.doctrine='balanced';const result=scoutTerritory(w,'kingdom_vanguard','empire_home');assert.deepEqual(result.clearedForceIds,['empire_guard']);assert.deepEqual(result.observedForceIds,[]);
 const immediate=borderIntelCandidates(w).some(c=>c.factionId==='kingdom'&&c.targetTerritoryId==='empire_home');console.log('DIAGNOSTIC A same-round UNKNOWN event candidate=',immediate);assert.equal(immediate,false);
 for(let i=0;i<3;i++)advanceFactionPhase(w);
 const choices=generateCommandCandidates(buildFactionAiView(w,'kingdom'),'kingdom_vanguard');assert.equal(choices.some(c=>c.kind==='SCOUT'&&c.targetTerritoryId==='empire_home'),false);assert.ok(choices.some(c=>c.kind==='ATTACK'&&c.targetTerritoryId==='empire_home'));assert.deepEqual(observation(w),{observedAtRound:1,observedEmpty:true});
});
check('NI_B_BORDER_INTEL_EMPTY_OBSERVATION_PREVENTS_NEXT_ROUND_REPEAT',()=>{
 const w=emptyHome();w.round=3;for(const k of Object.values(w.knowledge))for(const r of Object.values(k.enemyForceReports))r.observedAtRound=3;w.knowledge.kingdom.enemyForceReports.empire_guard.observedAtRound=0;
 const candidate=borderIntelCandidates(w).find(c=>c.factionId==='kingdom'&&c.targetTerritoryId==='empire_home')!;assert.ok(candidate);for(let seed=1;seed<=1000;seed++){w.seed=seed;if(strategicEventTriggerRoll(w,candidate).triggered)break;}
 const result=resolveRoundStartStrategicEvent(w);assert.equal(result.status,'triggered');assert.equal(result.candidate?.candidateId,candidate.candidateId);assert.equal(w.knowledge.kingdom.enemyForceReports.empire_guard,undefined);
 w.round=4;const repeated=borderIntelCandidates(w).some(c=>c.candidateId===candidate.candidateId);console.log('DIAGNOSTIC B next-round empty candidate repeats=',repeated);assert.equal(repeated,false);
 w.round=5;assert.equal(borderIntelCandidates(w).some(c=>c.candidateId===candidate.candidateId),false);w.round=6;assert.equal(borderIntelCandidates(w).some(c=>c.candidateId===candidate.candidateId),true);
});
check('NI_C_SECOND_BALANCED_FORCE_DOES_NOT_RESCOUT_SAME_EMPTY_TARGET',()=>{
 const w=createFirstRegionalWorld();w.territories.empire_frontier.ownerFactionId='kingdom';w.forces.kingdom_guard.territoryId='empire_frontier';for(const id of ['empire_guard','empire_vanguard']){delete w.commanders[w.forces[id].commanderId];delete w.forces[id];}validateRegionalWorldState(w);
 scoutTerritory(w,'kingdom_vanguard','empire_home');const proposal=proposeCommandForForce(w,'kingdom_guard');console.log('DIAGNOSTIC C second force proposal=',proposal);assert.equal(proposal.targetTerritoryId,'empire_home');assert.equal(proposal.kind,'ATTACK');assert.equal(w.factions.kingdom.commandBudget,1);
});
check('NI_D_SAVE_RESTORE_PRESERVES_RECENT_EMPTY_OBSERVATION',()=>{
 const w=emptyHome();scoutTerritory(w,'kingdom_vanguard','empire_home');const restored=deserializeRegionalWorldState(serializeRegionalWorldState(w));console.log('DIAGNOSTIC D restored observation=',observation(restored));assert.deepEqual(observation(restored),{observedAtRound:1,observedEmpty:true});assert.deepEqual(restored,w);
});
check('NI_E_LEGACY_SAVE_MISSING_OBSERVATIONS_LOADS_AS_UNKNOWN',()=>{
 const legacy=JSON.parse(serializeRegionalWorldState(createFirstRegionalWorld()));for(const k of Object.values(legacy.knowledge) as {territoryObservations?:unknown}[])delete k.territoryObservations;
 const restored=deserializeRegionalWorldState(JSON.stringify(legacy));assert.deepEqual((restored.knowledge.kingdom as unknown as {territoryObservations:unknown}).territoryObservations,{});assert.deepEqual(restored.knowledge.kingdom.enemyForceReports,legacy.knowledge.kingdom.enemyForceReports);
});
check('NI_F_VALIDATOR_REJECTS_BAD_TERRITORY_OBSERVATIONS',()=>{
 for(const value of [null,[],{unknown_territory:{observedAtRound:1}},{empire_home:{observedAtRound:-1}},{empire_home:{observedAtRound:2}},{empire_home:{observedAtRound:0.5}}]){
  const w=createFirstRegionalWorld();(w.knowledge.kingdom as unknown as {territoryObservations:unknown}).territoryObservations=value;assert.throws(()=>validateRegionalWorldState(w));
 }
});
check('NI_G_HUMAN_EMPTY_SCOUT_RETURNS_LOCAL_CONFIRMATION_AND_CLEARED_IDS',()=>{
 const session=createHumanPlaySession();session.world=emptyHome();const result=executeHumanCommand(session,{kind:'SCOUT',forceId:'kingdom_vanguard',targetTerritoryId:'empire_home'}) as unknown as {scoutObservation?:unknown};assert.deepEqual(result.scoutObservation,{territoryId:'empire_home',observedAtRound:1,observedForces:[],clearedForceIds:['empire_guard']});
});
check('NI_H_HUMAN_OCCUPIED_SCOUT_USES_ESTIMATES_AND_NO_OTHER_LOCATION',()=>{
 const session=createHumanPlaySession();session.world.forces.empire_guard.strength=3572;const result=executeHumanCommand(session,{kind:'SCOUT',forceId:'kingdom_vanguard',targetTerritoryId:'empire_home'}) as unknown as {scoutObservation?:unknown};assert.deepEqual(result.scoutObservation,{territoryId:'empire_home',observedAtRound:1,observedForces:[{forceId:'empire_guard',estimatedStrength:3500,believedStatus:'ready'}],clearedForceIds:[]});assert.ok(!JSON.stringify(result).includes('3572'));
});
check('NI_I_EMPTY_FRESHNESS_EXPIRES_WITH_EXISTING_THRESHOLDS',()=>{
 const w=emptyHome();scoutTerritory(w,'kingdom_vanguard','empire_home');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',1),'CURRENT');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',2),'RECENT');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',3),'RECENT');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',4),'STALE');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'kingdom_home',1),'UNKNOWN');
});
check('NI_J_SAVE_RESTORE_EXACT_EMPTY_KNOWLEDGE_CONTINUATION',()=>{
 const w=createFirstRegionalWorld(8080);w.territories.empire_frontier.ownerFactionId='kingdom';w.forces.kingdom_guard.territoryId='empire_frontier';for(const id of ['empire_guard','empire_vanguard']){delete w.commanders[w.forces[id].commanderId];delete w.forces[id];}
 scoutTerritory(w,'kingdom_vanguard','empire_home');const restored=deserializeRegionalWorldState(serializeRegionalWorldState(w));const proposal=proposeCommandForForce(w,'kingdom_guard');assert.deepEqual(proposeCommandForForce(restored,'kingdom_guard'),proposal);assert.equal(proposal.kind,'ATTACK');executeProposedCommand(w,proposal);executeProposedCommand(restored,proposal);assert.equal(canonicalSerializeRegionalWorldState(w),canonicalSerializeRegionalWorldState(restored));
});
check('NI_K_UNOBSERVED_ENEMY_TRUTH_DOES_NOT_REFRESH_EMPTY_KNOWLEDGE',()=>{
 const session=createHumanPlaySession();session.world=emptyHome();const result=executeHumanCommand(session,{kind:'SCOUT',forceId:'kingdom_vanguard',targetTerritoryId:'empire_home'});assert.equal(JSON.stringify(result).includes('empire_frontier'),false);
 const beforeView=buildHumanPlayView(session),beforeAI=buildFactionAiView(session.world,'kingdom'),beforeKnowledge=structuredClone(session.world.knowledge.kingdom);session.world.forces.empire_guard.strength=9876;assert.deepEqual(buildHumanPlayView(session),beforeView);assert.deepEqual(buildFactionAiView(session.world,'kingdom'),beforeAI);assert.deepEqual(session.world.knowledge.kingdom,beforeKnowledge);assert.equal(JSON.stringify(result).includes('9876'),false);
});
check('NI_L_OCCUPIED_OBSERVATION_IS_SAVED_AND_AI_VIEW_IS_DEEP_COPY',()=>{
 const w=createFirstRegionalWorld();scoutTerritory(w,'kingdom_vanguard','empire_home');assert.deepEqual(observation(w),{observedAtRound:1});const view=buildFactionAiView(w,'kingdom');view.territoryObservations.empire_home!.observedAtRound=0;assert.deepEqual(observation(w),{observedAtRound:1});assert.equal(w.knowledge.kingdom.enemyForceReports.empire_guard.observedAtRound,1);
});
check('NI_M_INITIAL_AND_LEGACY_DO_NOT_INVENT_TERRITORY_OBSERVATIONS',()=>{
 const w=createFirstRegionalWorld();assert.deepEqual(w.knowledge.kingdom.territoryObservations,{});assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',1),'RECENT');assert.equal(territoryIntelFreshness(w.knowledge.kingdom,'empire_home',3),'STALE');
 const malformed=JSON.parse(serializeRegionalWorldState(w));malformed.knowledge.kingdom.territoryObservations=null;assert.throws(()=>deserializeRegionalWorldState(JSON.stringify(malformed)),/territoryObservations/);
});
writeFileSync('artifacts/negative-information/latest-results.json',JSON.stringify(records,null,2));console.log(`Negative information regression: ${records.filter(r=>r.passed).length}/${records.length} PASS`);if(records.some(r=>!r.passed))process.exitCode=1;


