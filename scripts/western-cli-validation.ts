import assert from 'node:assert/strict';
import { makePermanentNoForces } from './western-recruitment-fixtures.ts';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { runWesternChecks } from './western-test-utils.ts';
import { createWesternHumanPlaySession, createHumanScenarioWorld, serializeRegionalWorldState, encodeHumanSessionSave, beginHumanBattleContact, listHumanLegalCommands } from '../src/regional/index.ts';
const folder='artifacts/western-playable-v0.1/cli';mkdirSync(folder,{recursive:true});
async function cli(args:string[],commands:string[],name:string) {
  return await new Promise<string>((resolve,reject)=>{
    const child=spawn(process.execPath,['--import','tsx','scripts/human-play.ts',...args],{cwd:process.cwd(),stdio:['pipe','pipe','pipe']});
    let text='',pending='',index=0;
    const timer=setTimeout(()=>{child.kill();reject(new Error('CLI timeout: '+text.slice(-500)));},20000);
    child.stdout.on('data',data=>{const chunk=data.toString();text+=chunk;pending+=chunk;
      if(/(?:\n> |세력 선택 .*: )$/.test(pending)){pending='';child.stdin.write((commands[index++]??'quit')+'\n');}
    });child.stderr.on('data',data=>text+=data.toString());
    child.on('exit',code=>{clearTimeout(timer);writeFileSync(`${folder}/${name}.txt`,text);code===0?resolve(text):reject(new Error(`CLI exit ${code}: ${text.slice(-1200)}`));});
  });
}
await runWesternChecks('Western CLI',{
  WCLI01_LEGACY_AND_WESTERN_SELECTION:async()=>{
    assert.match(await cli(['42','kingdom'],['quit'],'legacy'),/세 깃발의 변경전/);
    assert.match(await cli(['--western','42'],['8','quit'],'selection'),/로젠/);
    assert.match(await cli(['42','westwind_march','western'],['quit'],'underscore'),/서풍/);
  },
  WCLI02_THREE_NATIVE_SESSIONS:async()=>{
    for(const faction of ['cardora','varken','velasie']){
      const save=`${folder}/${faction}.json`;
      const output=await cli(['42',faction,'western'],['status','map',`inspect ${faction}_sector_01`,'legal','1','log',`save ${save}`,`load ${save}`,'end','quit'],faction);
      assert.match(output,/서부 군웅전/);assert.match(output,/불러오기 완료/);assert.doesNotMatch(output,/명령 실패|undefined|TypeError/);
      const wrapper=JSON.parse(readFileSync(save,'utf8'));assert.equal(wrapper.playerFactionId,faction);assert.equal(wrapper.campaignId,'western_campaign_v0_1');
    }
  },
  WCLI03_RAW_SELECTION_AND_REST:async()=>{
    const injured=createWesternHumanPlaySession(42,'cardora');injured.world.forces.cardora_vanguard.strength=2000;
    const west=`${folder}/raw-west.json`,legacy=`${folder}/raw-empire.json`,rest=`${folder}/injured.json`;
    writeFileSync(west,serializeRegionalWorldState(injured.world));writeFileSync(legacy,serializeRegionalWorldState(createHumanScenarioWorld('three_banners_border_war',42)));
    writeFileSync(rest,encodeHumanSessionSave(injured,[]));
    const rested=await cli(['42','cardora','western'],[`load ${rest}`,'rest cardora_vanguard cardora_sector_02','scout cardora_guard cardora_sector_01','quit'],'rest');
    assert.match(rested,/재정비 완료.*2500.*Budget 1/);assert.match(rested,/정찰 결과/);assert.doesNotMatch(rested,/명령 실패/);
    const migrated=await cli(['42','kingdom'],[`load ${west}`,'2','status',`load ${legacy}`,'2','quit'],'raw-selection');
    assert.match(migrated,/플레이 세력 바르켄 왕국/);assert.match(migrated,/플레이 세력 제국/);assert.doesNotMatch(migrated,/명령 실패/);
  },
  WCLI04_PENDING_CONTACT_REJECTS_WITHOUT_REPLACING_CURRENT:async()=>{
    const contact=createWesternHumanPlaySession(77,'cardora');
    const attack=listHumanLegalCommands(contact).find(c=>c.kind==='ATTACK')!;
    const target=contact.world.territories[attack.targetTerritoryId];
    Object.values(contact.world.forces).find(f=>f.factionId===target.ownerFactionId)!.territoryId=target.id;
    assert.equal(beginHumanBattleContact(contact,attack).kind,'battle_contact');
    const pending=`${folder}/pending.json`,after=`${folder}/after-pending-reject.json`;
    writeFileSync(pending,encodeHumanSessionSave(contact,[]));
    const text=await cli(['42','cardora','western'],[`load ${pending}`,`save ${after}`,'quit'],'pending-reject');
    assert.match(text,/미해결 접촉 전투.*그래픽/);assert.doesNotMatch(text,/불러오기 완료/);
    const saved=JSON.parse(readFileSync(after,'utf8'));
    assert.equal(saved.pendingBattleContact,undefined);
    assert.equal(saved.world,serializeRegionalWorldState(createWesternHumanPlaySession(42,'cardora').world));
  },
  WCLI05_TERMINAL_SAVE_AND_READ_COMMANDS:async()=>{
    for(const ending of ['winner','defeat']){
      const session=createWesternHumanPlaySession(42,'cardora');
      if(ending==='winner'){
        for(const territory of Object.values(session.world.territories))territory.ownerFactionId='cardora';
        for(const force of Object.values(session.world.forces))if(force.factionId!=='cardora'){delete session.world.forces[force.id];delete session.world.commanders[force.commanderId];}
      }
      else makePermanentNoForces(session);
      const input=`${folder}/${ending}.json`,output=`${folder}/${ending}-saved.json`;
      writeFileSync(input,encodeHumanSessionSave(session,[]));
      const text=await cli(['42','cardora','western'],[`load ${input}`,'status','map','log','end',`save ${output}`,'quit'],`terminal-${ending}`);
      assert.match(text,/캠페인 종료/);assert.match(text,/종료된 캠페인/);assert.match(text,/저장 완료/);
      assert.equal(JSON.parse(readFileSync(output,'utf8')).world,serializeRegionalWorldState(session.world));
    }
  },
});
