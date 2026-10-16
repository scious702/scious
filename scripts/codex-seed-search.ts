import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {advanceToPlayerPhase,buildHumanPlayView,canonicalSerializeRegionalWorldState,createHumanPlaySession,endHumanPlayerPhase,executeHumanCommand,listHumanLegalCommands,validateRegionalWorldState} from '../src/regional/index.ts';
import type {HumanPlaySession,HumanPlayView,HumanLegalCommand,FactionId} from '../src/regional/index.ts';
const ROOT='artifacts/seed-search';mkdirSync(ROOT,{recursive:true});
const POLICIES=['breakthrough','intel','rear','vanguard-focus'] as const;
type Policy=typeof POLICIES[number];type Category='A'|'B'|'C'|'D'|'E'|'F'|'G';
type Hit={category:Category;round:number;score:number;details:Record<string,unknown>};
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const commandKey=(c:HumanLegalCommand)=>`${c.forceId}/${c.targetTerritoryId}/${c.kind}`;
const counts=(v:HumanPlayView)=>Object.fromEntries((['kingdom','empire','league'] as const).map(id=>[id,v.territories.filter(t=>t.ownerFactionId===id).length])) as Record<FactionId,number>;
function choose(p:Policy,v:HumanPlayView,list:HumanLegalCommand[],vacated:Set<string>){
 const territory=(id:string)=>v.territories.find(t=>t.id===id)!;
 const intel=(c:HumanLegalCommand)=>c.kind==='SCOUT'&&territory(c.targetTerritoryId).ownerFactionId!=='kingdom'&&territory(c.targetTerritoryId).adjacentTerritoryIds.some(id=>territory(id).ownerFactionId==='kingdom')&&v.enemyReports.some(r=>r.believedTerritoryId===c.targetTerritoryId&&r.freshness!=='CURRENT');
 const rear=(c:HumanLegalCommand)=>c.kind==='REDEPLOY'&&vacated.has(c.targetTerritoryId)&&territory(c.targetTerritoryId).adjacentTerritoryIds.some(id=>territory(id).ownerFactionId!=='kingdom')&&!v.ownForces.some(f=>f.status==='ready'&&f.territoryId===c.targetTerritoryId);
 const rank=(c:HumanLegalCommand)=>p==='intel'?(intel(c)?0:c.kind==='ATTACK'?1:c.kind==='REDEPLOY'?2:99):p==='rear'?(rear(c)?0:c.kind==='ATTACK'?1:c.kind==='SCOUT'?2:99):({ATTACK:0,REDEPLOY:1,SCOUT:2,WITHDRAW:99,REST:99,RECRUIT:99}[c.kind]);
 return [...list].filter(c=>rank(c)<99).sort((a,b)=>rank(a)-rank(b)||(p==='vanguard-focus'?(Number(b.forceId==='kingdom_vanguard')-Number(a.forceId==='kingdom_vanguard')):0)||(commandKey(a)<commandKey(b)?-1:1))[0];
}
function simulate(seed:number,policy:Policy,keep=false){
 const s=createHumanPlaySession(seed);advanceToPlayerPhase(s);const hits:Hit[]=[];const publicTrace:unknown[]=[];const trajectory:unknown[]=[];const commands:unknown[]=[];const vacated=new Set<string>();const peaks={kingdom:2,empire:2,league:2};const rivalsFought=new Set<FactionId>();const initialStrength=Object.fromEntries(Object.values(s.world.forces).filter(f=>f.factionId==='kingdom').map(f=>[f.id,f.strength]));
 let aiPhases=0,phaseCount=0,scoutProbes=0;const seenRounds=new Set<number>();const phaseChanges:unknown[]=[];
 const hit=(category:Category,round:number,score:number,details:Record<string,unknown>)=>hits.push({category,round,score,details});
 for(let guard=0;guard<100;guard++){
  validateRegionalWorldState(s.world);const v=buildHumanPlayView(s),list=listHumanLegalCommands(s),cs=counts(v);
  for(const id of ['kingdom','empire','league'] as const)peaks[id]=Math.max(peaks[id],cs[id]);
  const fronts=v.territories.filter(t=>t.activeFront).map(t=>[t.id,t.activeFront!.attackerFactionId,t.activeFront!.depth]);
  trajectory.push({round:v.round,counts:cs,fronts,own:v.ownForces.map(f=>[f.id,f.territoryId,f.status,f.actedThisRound,Math.floor(f.strength/500)]),reports:v.enemyReports.map(r=>[r.forceId,r.believedTerritoryId,r.estimatedStrength,r.believedStatus,r.freshness])});
  if(keep)publicTrace.push({view:v,legal:list});
  if(v.winnerFactionId||v.round>8)break;seenRounds.add(v.round);
  if(Object.values(cs).filter(n=>n>=3).length>=2)hit('F',v.round,10+cs.kingdom,{type:'simultaneous',counts:cs,playerReadyForces:v.ownForces.filter(f=>f.status==='ready').length});
  for(const rival of rivalsFought){const third=rival==='empire'?'league':'empire';const pressure=v.territories.filter(t=>t.ownerFactionId==='kingdom'&&t.activeFront?.attackerFactionId===third);if(pressure.length)hit('A',v.round,5,{fought:rival,third,fronts:pressure.map(t=>t.id)});}
  // Counterfactual SCOUT uses only the resulting public Knowledge; never commits to the main run.
  if(v.round>=2&&v.round<=4)for(const scout of list.filter(c=>c.kind==='SCOUT')){
   const t=v.territories.find(t=>t.id===scout.targetTerritoryId)!;if(t.ownerFactionId==='kingdom')continue;
   const reports=v.enemyReports.filter(r=>r.believedTerritoryId===t.id);if(!reports.some(r=>r.freshness!=='CURRENT'))continue;
   const attacks=list.filter(c=>c.kind==='ATTACK'&&c.targetTerritoryId===t.id);if(!attacks.length)continue;
   const copy=structuredClone(s);executeHumanCommand(copy,scout);scoutProbes++;const after=buildHumanPlayView(copy);const updated=after.enemyReports.filter(r=>r.believedTerritoryId===t.id);
   const sum=(rs:typeof reports)=>rs.filter(r=>r.believedStatus==='ready').reduce((n,r)=>n+r.estimatedStrength,0);const old=sum(reports),fresh=sum(updated);
   const attacker=v.ownForces.find(f=>f.id===attacks[0].forceId)!;const flip=(attacker.strength>=old)!==(attacker.strength>=fresh);const change=Math.abs(old-fresh);
   const remaining=listHumanLegalCommands(copy).some(c=>c.kind==='ATTACK'&&c.targetTerritoryId===t.id);const rosterChange=hash(reports.map(r=>[r.forceId,r.believedStatus]))!==hash(updated.map(r=>[r.forceId,r.believedStatus]));
   if(flip||change>=1000||rosterChange)hit('B',v.round,(flip?8:0)+(remaining?3:0)+Math.min(5,change/1000)+(rosterChange?2:0),{scoutForce:scout.forceId,attackForce:attacker.id,target:t.id,before:reports,after:updated,ownStrength:attacker.strength,relativeStrengthFlip:flip,remainingAttackSamePhase:remaining,opportunityCost:!remaining});
  }
  const ownBattles=s.world.history.filter(e=>e.kind==='battle_resolved'&&(e.data?.attackerFactionId==='kingdom'||e.data?.defenderFactionId==='kingdom'));
  for(const f of v.ownForces){const n=ownBattles.filter(e=>e.data?.attackerForceId===f.id||e.data?.defenderForceId===f.id).length;const ratio=f.strength/initialStrength[f.id];if(n>=2&&n<=4&&ratio>=0.15&&ratio<=0.65&&f.strength>=500&&list.some(c=>c.kind==='ATTACK'&&c.forceId===f.id))hit('D',v.round,4+(1-ratio)*4,{force:f.id,battles:n,initialStrength:initialStrength[f.id],ownStrength:f.strength,remainingFraction:ratio,legalAttacks:list.filter(c=>c.kind==='ATTACK'&&c.forceId===f.id).map(c=>c.targetTerritoryId)});}
  const selected=choose(policy,v,list,vacated);
  if(selected){
   assert.ok(list.some(c=>commandKey(c)===commandKey(selected)));const prior=v.ownForces.find(f=>f.id===selected.forceId)!;const target=v.territories.find(t=>t.id===selected.targetTerritoryId)!;if(selected.kind==='ATTACK'&&target.ownerFactionId!=='kingdom')rivalsFought.add(target.ownerFactionId);
   const result=executeHumanCommand(s,selected);commands.push({round:v.round,kind:selected.kind,forceId:selected.forceId,targetTerritoryId:selected.targetTerritoryId});if(keep)publicTrace.push({command:selected,result});
   const after=buildHumanPlayView(s);const moved=after.ownForces.find(f=>f.id===selected.forceId);if(selected.kind==='ATTACK'&&moved&&moved.territoryId!==prior.territoryId){vacated.add(prior.territoryId);const origin=after.territories.find(t=>t.id===prior.territoryId)!;const empty=origin.ownerFactionId==='kingdom'&&!after.ownForces.some(f=>f.status==='ready'&&f.territoryId===origin.id);const rearCommands=listHumanLegalCommands(s).filter(c=>c.kind==='REDEPLOY'&&c.targetTerritoryId===origin.id);if(empty&&origin.adjacentTerritoryIds.some(id=>after.territories.find(t=>t.id===id)!.ownerFactionId!=='kingdom'))hit('C',v.round,4+(rearCommands.length?3:0),{force:prior.id,vacated:origin.id,entered:moved.territoryId,rearCommands});}
  }else{
   phaseCount++;const historyIndex=s.world.history.length;const advanced=endHumanPlayerPhase(s);aiPhases+=advanced.aiPhasesResolved;const after=buildHumanPlayView(s),ac=counts(after);const captures=advanced.publicDevelopments.filter(d=>d.kind==='territory_captured');const ownLost=captures.filter(d=>d.kind==='territory_captured'&&d.previousOwnerFactionId==='kingdom');
   for(const lost of ownLost){if(lost.kind!=='territory_captured')continue;const third=lost.newOwnerFactionId;const otherFronts=v.territories.filter(t=>t.ownerFactionId!==third&&t.ownerFactionId!=='kingdom'&&t.activeFront?.attackerFactionId==='kingdom');if(otherFronts.length)hit('A',lost.round,8,{type:'capture_during_other_rival_campaign',capture:lost,otherFronts:otherFronts.map(t=>t.id),endRound:v.round});}
   for(const id of ['kingdom','empire','league'] as const)peaks[id]=Math.max(peaks[id],ac[id]);
   if(Object.values(ac).filter(n=>n>=3).length>=2)hit('F',Math.min(after.round,8),10+ac.kingdom,{type:'simultaneous',counts:ac,observedAfterEndRound:v.round,playerReadyForces:after.ownForces.filter(f=>f.status==='ready').length});
   if(advanced.aiPhasesResolved>=2&&(ownLost.length>0||Object.values(ac).some(n=>n>=3)||captures.length>=2))hit('E',v.round,advanced.aiPhasesResolved+ownLost.length*3+(advanced.winnerFactionId?4:0),{endRound:v.round,returnRound:after.round,aiPhases:advanced.aiPhasesResolved,beforeCounts:cs,afterCounts:ac,captures,winner:advanced.winnerFactionId??null});
   const entries=s.world.history.slice(historyIndex);phaseChanges.push({round:v.round,phases:advanced.aiPhasesResolved,captures:captures.length,battles:entries.filter(e=>e.kind==='battle_resolved').length});commands.push({round:v.round,kind:'END'});if(keep)publicTrace.push({command:{kind:'END'},result:advanced});
  }
 }
 const end=buildHumanPlayView(s),finalCounts=counts(end);const history=s.world.history;const captures=history.filter(e=>e.kind==='territory_captured'||e.kind==='territory_captured_unopposed');const reversals=history.filter(e=>e.kind==='front_counteradvanced');
 if(Object.values(peaks).filter(n=>n>=3).length>=2&&!hits.some(h=>h.category==='F'))hit('F',end.round,5,{type:'sequential_contenders',peaks,finalCounts});
 const lateChanges=history.filter(e=>e.round>=6&&['territory_captured','territory_captured_unopposed','front_counteradvanced','front_advanced','front_advanced_unopposed'].includes(e.kind));
 if(seenRounds.size>=6&&captures.length>=1&&reversals.length>=1&&captures.length+reversals.length>=4&&lateChanges.length>0&&!Object.values(finalCounts).every(n=>n===2))hit('G',Math.min(end.round,8),Math.min(12,captures.length)+Math.min(8,reversals.length),{playedRounds:seenRounds.size,captures:captures.length,reversals:reversals.length,lateChanges:lateChanges.map(e=>({round:e.round,kind:e.kind,territoryId:e.data?.territoryId})),finalCounts,phaseChanges});
 const best=Object.fromEntries((['A','B','C','D','E','F','G'] as Category[]).map(c=>[c,hits.filter(h=>h.category===c).sort((a,b)=>b.score-a.score||a.round-b.round)[0]??null]));
 const result={seed,policy,playedRounds:seenRounds.size,endRound:end.round,winner:end.winnerFactionId??null,finalCounts,peaks,captures:captures.length,reversals:reversals.length,ownBattles:history.filter(e=>e.kind==='battle_resolved'&&(e.data?.attackerFactionId==='kingdom'||e.data?.defenderFactionId==='kingdom')).length,aiPhases,phaseCount,scoutProbes,best,signature:hash(trajectory),finalStateHash:hash(canonicalSerializeRegionalWorldState(s.world))};
 return {result,publicTrace,commands,hits:keep?hits:[]};
}
if(process.argv[2]==='export'){
 for(const seed of (process.argv[3]??'').split(',').filter(Boolean).map(Number))for(const policy of POLICIES){const first=simulate(seed,policy,true),second=simulate(seed,policy,true);assert.deepEqual(first,second);mkdirSync(`${ROOT}/selected/${seed}`,{recursive:true});writeFileSync(`${ROOT}/selected/${seed}/${policy}.json`,JSON.stringify(first,null,2));}
 console.log('Selected seed exact diagnostic/public replay PASS');process.exit(0);
}
const max=Number(process.argv[2]??2000),start=performance.now();const records:ReturnType<typeof simulate>['result'][]=[];const errors:unknown[]=[];
for(let seed=1;seed<=max;seed++){
 for(const policy of POLICIES)try{records.push(simulate(seed,policy).result);}catch(e){errors.push({seed,policy,error:String(e)});}
 if(seed%100===0)console.log(`seeds ${seed}/${max}; elapsed ${((performance.now()-start)/1000).toFixed(1)}s`);
}
const grouped=Array.from({length:max},(_,i)=>{const seed=i+1,rows=records.filter(r=>r.seed===seed);return {seed,signature:hash(rows.map(r=>r.signature)),best:Object.fromEntries((['A','B','C','D','E','F','G'] as Category[]).map(c=>{const options=rows.filter(r=>r.best[c]).sort((a,b)=>b.best[c]!.score-a.best[c]!.score);return[c,options[0]?{policy:options[0].policy,...options[0].best[c]}:null];})),policies:rows};});
writeFileSync(`${ROOT}/search-results.json`,JSON.stringify({max,seeds:max,sessions:records.length,elapsedSeconds:(performance.now()-start)/1000,errors,categoryCounts:Object.fromEntries((['A','B','C','D','E','F','G'] as Category[]).map(c=>[c,grouped.filter(g=>g.best[c]).length])),uniqueSignatures:new Set(grouped.map(g=>g.signature)).size,grouped},null,2));
console.log(JSON.stringify({seeds:max,sessions:records.length,elapsedSeconds:(performance.now()-start)/1000,errors,categoryCounts:Object.fromEntries((['A','B','C','D','E','F','G'] as Category[]).map(c=>[c,grouped.filter(g=>g.best[c]).length])),uniqueSignatures:new Set(grouped.map(g=>g.signature)).size}));
// Explicit optional detailed export, rerun twice and verify exact diagnostic + public transcript.
for(const seed of (process.argv[3]??'').split(',').filter(Boolean).map(Number))for(const policy of POLICIES){const first=simulate(seed,policy,true),second=simulate(seed,policy,true);assert.deepEqual(first,second);mkdirSync(`${ROOT}/selected/${seed}`,{recursive:true});writeFileSync(`${ROOT}/selected/${seed}/${policy}.json`,JSON.stringify(first,null,2));}
if(errors.length)process.exitCode=1;

