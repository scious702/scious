import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {attackForce,createHumanPlaySession,deserializeRegionalWorldState,listHumanLegalCommands,executeHumanCommand,endHumanPlayerPhase,validateRegionalWorldState} from '../src/regional/index.ts';
import type {RegionalWorldState} from '../src/regional/index.ts';
let failed=0;
function check(id:string,fn:()=>void){try{fn();console.log('PASS',id);}catch(e){failed++;console.log('FAIL',id,e);}}
check('CNV_01_CAPTURE_RETREAT_EXCLUDES_ENEMY_READY_DESTINATION',()=>{
 const data=JSON.parse(readFileSync('artifacts/codex-smoke/calibration-failure-state.json','utf8').replace(/^\uFEFF/,'')) as {before:RegionalWorldState};
 const w=deserializeRegionalWorldState(JSON.stringify(data.before)); attackForce(w,'kingdom_guard','league_frontier');validateRegionalWorldState(w);
 assert.equal(w.forces.league_vanguard,undefined);assert.equal(w.commanders.league_vanguard_commander,undefined);
});
check('CNV_02_VICTORY_HAS_NO_LEGAL_COMMANDS',()=>{
 const s=createHumanPlaySession();s.world.territories.empire_home.ownerFactionId='kingdom';s.world.territories.league_home.ownerFactionId='kingdom';
 for(const id of ['empire_guard','league_guard']){delete s.world.commanders[s.world.forces[id].commanderId];delete s.world.forces[id];}
 validateRegionalWorldState(s.world);assert.deepEqual(listHumanLegalCommands(s),[]);
 assert.throws(()=>executeHumanCommand(s,{kind:'SCOUT',forceId:'kingdom_guard',targetTerritoryId:'kingdom_home'}),/winner/);assert.throws(()=>endHumanPlayerPhase(s),/winner/);
});
check('CNV_03_ACTIVE_FRONT_CANNOT_ATTACK_ANOTHER_TERRITORY',()=>{
 const s=createHumanPlaySession();executeHumanCommand(s,{kind:'ATTACK',forceId:'kingdom_vanguard',targetTerritoryId:'empire_home'});
 s.world.forces.kingdom_vanguard.actedThisRound=false;s.world.factions.kingdom.commandBudget=2;
 const before=JSON.stringify(s.world);
 assert.equal(listHumanLegalCommands(s).some(c=>c.kind==='ATTACK'&&c.forceId==='kingdom_vanguard'&&c.targetTerritoryId==='empire_frontier'),false);
 assert.throws(()=>executeHumanCommand(s,{kind:'ATTACK',forceId:'kingdom_vanguard',targetTerritoryId:'empire_frontier'}),/activeFront attacker/);
 assert.equal(JSON.stringify(s.world),before);
});
process.exitCode=failed?1:0;

