import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {advanceToPlayerPhase,buildHumanPlayView,buildHumanPublicDevelopments,canonicalSerializeRegionalWorldState,createHumanPlaySession,endHumanPlayerPhase,executeHumanCommand,listHumanLegalCommands,validateRegionalWorldState} from '../src/regional/index.ts';
import type {HumanPlaySession,HumanCommand,HumanPlayView,HumanLegalCommand,TerritoryId} from '../src/regional/index.ts';
const root=process.argv[2]??'artifacts/codex-smoke';
const policies=['breakthrough-first','intel-first','rear-guard-first'] as const;
type Policy=typeof policies[number];
const key=(c:HumanCommand)=>`${c.kind}/${c.forceId}/${c.targetTerritoryId}`;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
let probes=0,leakChecks=0;
function safe(value:unknown){
 const forbidden=new Set(['history','battle','attackerForceId','defenderForceId','attackerStrength','defenderStrength','attackerLoss','defenderLoss','attackerStrengthAfter','defenderStrengthAfter','powerRatio','band','rationale','enemyStrengthAfter','enemyStrength','seedKey','roll']);
 function scan(x:unknown){if(!x||typeof x!=='object')return;for(const [k,v] of Object.entries(x)){assert.ok(!forbidden.has(k),`hidden/raw field ${k}`);scan(v);}}scan(value);
}
function audit(s:HumanPlaySession){
 validateRegionalWorldState(s.world);
 const view=buildHumanPlayView(s),legal=listHumanLegalCommands(s);safe(view);safe(legal);safe(buildHumanPublicDevelopments(s,0));
 for(const c of legal){const f=s.world.forces[c.forceId];assert.equal(f.factionId,s.playerFactionId);assert.equal(f.status,'ready');assert.equal(f.actedThisRound,false);const copy=structuredClone(s);executeHumanCommand(copy,c);validateRegionalWorldState(copy.world);probes++;}
 // Exhaustively compare legal listing with the real command executor on isolated copies.
 for(const f of Object.values(s.world.forces).filter(f=>f.factionId===s.playerFactionId))for(const kind of ['ATTACK','SCOUT','REDEPLOY','WITHDRAW'] as const)for(const targetTerritoryId of Object.keys(s.world.territories) as TerritoryId[]){
  const c={kind,forceId:f.id,targetTerritoryId};const copy=structuredClone(s);const before=canonicalSerializeRegionalWorldState(copy.world);let accepted=false;try{executeHumanCommand(copy,c);accepted=true;validateRegionalWorldState(copy.world);}catch(e){if(accepted)throw new Error(`accepted command produced invalid state ${key(c)}: ${String(e)}`);}
  assert.equal(legal.some(l=>key(l)===key(c)),accepted,`legal/execution mismatch R${view.round} ${key(c)}`);probes++;
  if(!accepted)assert.equal(canonicalSerializeRegionalWorldState(copy.world),before,`rejected command mutated state ${key(c)}`);
 }
 // Hold owned Knowledge and public territory/front data fixed; alter only hidden enemy strength.
 const changed=structuredClone(s);for(const f of Object.values(changed.world.forces))if(f.factionId!==s.playerFactionId)f.strength+=123;
 assert.deepEqual(buildHumanPlayView(changed),view,'hidden strength changed Human View');assert.deepEqual(listHumanLegalCommands(changed),legal,'hidden strength changed legal list');
 for(const f of Object.values(s.world.forces).filter(f=>f.factionId!==s.playerFactionId)){
  const territory=s.world.territories[f.territoryId];
  if(territory.activeFront||territory.ownerFactionId!==f.factionId)continue;
  if(f.status==='ready'){
   const statusChanged=structuredClone(s);statusChanged.world.forces[f.id].status='routed';statusChanged.world.forces[f.id].routedAtRound=s.world.round;
   assert.deepEqual(buildHumanPlayView(statusChanged),view,'unobserved enemy status changed view');assert.deepEqual(listHumanLegalCommands(statusChanged),legal);leakChecks++;
  }
  const partner=Object.values(s.world.forces).find(other=>other.id!==f.id&&other.factionId===f.factionId&&other.territoryId!==f.territoryId&&!s.world.territories[other.territoryId].activeFront&&s.world.territories[other.territoryId].ownerFactionId===f.factionId);
  if(partner){const moved=structuredClone(s);moved.world.forces[f.id].territoryId=partner.territoryId;moved.world.forces[partner.id].territoryId=f.territoryId;validateRegionalWorldState(moved.world);assert.deepEqual(buildHumanPlayView(moved),view,'unobserved enemy location changed view');assert.deepEqual(listHumanLegalCommands(moved),legal);leakChecks++;}
 }
 // Raw battle numeric payloads must not influence public enemy outcomes.
 for(const entry of changed.world.history){if(entry.kind!=='battle_resolved'||!entry.data)continue;for(const role of ['attacker','defender'])if(entry.data[`${role}FactionId`]!==s.playerFactionId){entry.data[`${role}StrengthAfter`]=987654;entry.data[`${role}Loss`]=987654;}entry.data.powerRatio=987654;}
 assert.deepEqual(buildHumanPublicDevelopments(changed,0),buildHumanPublicDevelopments(s,0));leakChecks++;
 if(view.winnerFactionId){assert.equal(legal.length,0);assert.throws(()=>endHumanPlayerPhase(structuredClone(s)),/winner/);}
 return {view,legal};
}
function choose(policy:Policy,v:HumanPlayView,commands:HumanLegalCommand[],vacated:Set<string>){
 const enemyBorder=(id:string)=>{const t=v.territories.find(t=>t.id===id)!;return t.ownerFactionId!==v.playerFactionId&&t.adjacentTerritoryIds.some(a=>v.territories.find(t=>t.id===a)!.ownerFactionId===v.playerFactionId);};
 const intel=(c:HumanLegalCommand)=>c.kind==='SCOUT'&&enemyBorder(c.targetTerritoryId)&&v.enemyReports.some(r=>r.believedTerritoryId===c.targetTerritoryId&&(r.freshness==='STALE'||r.freshness==='RECENT'));
 const rear=(c:HumanLegalCommand)=>c.kind==='REDEPLOY'&&vacated.has(c.targetTerritoryId)&&v.territories.find(t=>t.id===c.targetTerritoryId)!.adjacentTerritoryIds.some(a=>v.territories.find(t=>t.id===a)!.ownerFactionId!==v.playerFactionId)&&!v.ownForces.some(f=>f.territoryId===c.targetTerritoryId&&f.status==='ready');
 const rank=(c:HumanLegalCommand)=>policy==='breakthrough-first'?({ATTACK:0,REDEPLOY:1,SCOUT:2,WITHDRAW:99,REST:99,RECRUIT:99}[c.kind]):policy==='intel-first'?(intel(c)?0:c.kind==='ATTACK'?1:c.kind==='REDEPLOY'?2:99):(rear(c)?0:c.kind==='ATTACK'?1:c.kind==='SCOUT'?2:99);
 return [...commands].filter(c=>rank(c)<99).sort((a,b)=>rank(a)-rank(b)||(key(a)<key(b)?-1:key(a)>key(b)?1:0))[0];
}
function run(seed:number,policy:Policy,replay?:HumanCommand[]){
 const s=createHumanPlaySession(seed);const opening=advanceToPlayerPhase(s);safe(opening);const publicTranscript:unknown[]=[{opening}];const checkpoints:string[]=[];const actions:(HumanCommand|{kind:'END'})[]=[];const vacated=new Set<string>();const counts={ATTACK:0,SCOUT:0,REDEPLOY:0,WITHDRAW:0,REST:0,RECRUIT:0,END:0};const endOnly:unknown[]=[];const rounds=new Set<number>();let replayIndex=0;
 while(true){
  const {view,legal}=audit(s);checkpoints.push(canonicalSerializeRegionalWorldState(s.world));publicTranscript.push({view,legal});
  if(view.winnerFactionId)break;if(view.round>6)break;rounds.add(view.round);
  if(legal.length===0){const reasons={budget:view.commandBudget,own:view.ownForces.map(f=>({id:f.id,status:f.status,acted:f.actedThisRound}))};endOnly.push({round:view.round,...reasons});assert.ok(view.commandBudget===0||view.ownForces.every(f=>f.status!=='ready'||f.actedThisRound),'unexpected END-only dead-end');}
  const selected=replay?replay[replayIndex++]:choose(policy,view,legal,vacated);
  if(selected){assert.ok(legal.some(c=>key(c)===key(selected)),`chosen outside legal list: ${key(selected)}`);const c:HumanCommand={kind:selected.kind,forceId:selected.forceId,targetTerritoryId:selected.targetTerritoryId};const prior=view.ownForces.find(f=>f.id===c.forceId)!;const result=executeHumanCommand(s,c);safe(result);counts[c.kind]++;actions.push(c);publicTranscript.push({command:c,result});const moved=s.world.forces[c.forceId];if(c.kind==='ATTACK'&&moved&&moved.territoryId!==prior.territoryId)vacated.add(prior.territoryId);
  }else{const result=endHumanPlayerPhase(s);safe(result);counts.END++;actions.push({kind:'END'});publicTranscript.push({command:{kind:'END'},result});}
  assert.ok(actions.length<100,'command loop guard');
 }
 return {seed,policy,rounds:[...rounds],finalRound:s.world.round,winner:buildHumanPlayView(s).winnerFactionId??null,counts,endOnly,actions,publicTranscript,checkpoints,finalState:canonicalSerializeRegionalWorldState(s.world),territoryCounts:Object.fromEntries(s.world.factionOrder.map(id=>[id,Object.values(s.world.territories).filter(t=>t.ownerFactionId===id).length]))};
}
const summaries:unknown[]=[];
for(const seed of [42,77,5150])for(const policy of policies){
 const dir=`${root}/${seed}/${policy}`;mkdirSync(dir,{recursive:true});
 try{
  const first=run(seed,policy);const samePolicy=run(seed,policy);assert.deepEqual(samePolicy,first,'same seed + policy replay mismatch');
  // Fixed-command replay includes explicit END markers independently of policy selection.
  const replaySession=createHumanPlaySession(seed);advanceToPlayerPhase(replaySession);let index=0;
  for(const a of first.actions){assert.equal(canonicalSerializeRegionalWorldState(replaySession.world),first.checkpoints[index++]);if(a.kind==='END')endHumanPlayerPhase(replaySession);else executeHumanCommand(replaySession,a);}
  assert.equal(canonicalSerializeRegionalWorldState(replaySession.world),first.finalState,'same command stream replay mismatch');
  writeFileSync(`${dir}/public-transcript.json`,JSON.stringify(first.publicTranscript,null,2));writeFileSync(`${dir}/debug-state-checkpoints.json`,JSON.stringify(first.checkpoints.map(x=>JSON.parse(x)),null,2));writeFileSync(`${dir}/commands.json`,JSON.stringify(first.actions,null,2));
  const {publicTranscript,checkpoints,finalState,...summary}=first;const record={...summary,exactPolicyReplay:true,exactCommandReplay:true,crash:false,abnormalDeadEnd:false,hiddenLeak:false,finalStateSHA256:digest(finalState)};writeFileSync(`${dir}/summary.json`,JSON.stringify(record,null,2));summaries.push(record);console.log(JSON.stringify(record));
 }catch(e){writeFileSync(`${dir}/failure.txt`,String(e instanceof Error?e.stack:e));console.error('FAIL',seed,policy,e);process.exitCode=1;summaries.push({seed,policy,error:String(e)});}
}
writeFileSync(`${root}/smoke-summary.json`,JSON.stringify({probes,leakChecks,summaries},null,2));console.log({probes,leakChecks});


