import assert from 'node:assert/strict';
import { createWesternHumanPlaySession, createHumanPlaySession, buildHumanPlayView, beginHumanBattleContact, listHumanLegalCommands, resolveHumanBattleTactics, executeHumanCommand } from '../src/regional/human-play.ts';
import { serializeRegionalWorldState } from '../src/regional/serialization.ts';
import { createNineTerritoryHumanPlayCandidateWorld } from '../src/regional/human-candidate.ts';
import { WESTERN_FACTION_IDS } from '../src/regional/western-space.ts';
import { runWesternChecks } from './western-test-utils.ts';
const codec=await import('../src/regional/play-session-save.ts').catch(()=>undefined);
await runWesternChecks('Western save',{
  WV01_ALL_PLAYERS_FIELDS_AND_MOMENTS:()=>{
    assert.ok(codec);for(const id of WESTERN_FACTION_IDS){
      const session=createWesternHumanPlaySession(77,id);session.world.knowledge[id].territoryObservations[Object.keys(session.world.territories)[0]]={observedAtRound:1,observedEmpty:true};
      const encoded=codec.encodeHumanSessionSave(session,['m2','m1']);const envelope=JSON.parse(encoded);
      assert.equal(envelope.format,'regional-control-human-play-v2');assert.equal(envelope.campaignId,'western_campaign_v0_1');
      const loaded=codec.decodeHumanSessionSave(encoded);assert.ok('session' in loaded);
      if('session' in loaded){assert.equal(loaded.session.playerFactionId,id);assert.equal(loaded.session.scenarioId,'western_campaign');assert.deepEqual(loaded.seenMomentIds,['m1','m2']);assert.equal(serializeRegionalWorldState(loaded.session.world),serializeRegionalWorldState(session.world));}
    }
  },
  WV02_LEGACY_WRAPPER_AND_RAW:()=>{
    assert.ok(codec);const session=createHumanPlaySession(42,'empire');
    const old={format:'regional-control-human-play-v1',playerFactionId:'empire',rotateFactionOrderEachRound:true,world:serializeRegionalWorldState(session.world),seenMomentIds:['old'],scenarioId:'three_banners_border_war'};
    const loaded=codec.decodeHumanSessionSave(JSON.stringify(old));assert.ok('session' in loaded);if('session'in loaded)assert.equal(loaded.session.playerFactionId,'empire');
    for(const world of [session.world,createNineTerritoryHumanPlayCandidateWorld()]){
      const raw=codec.decodeHumanSessionSave(serializeRegionalWorldState(world),session);assert.ok('session'in raw);if('session'in raw)assert.equal(raw.session.playerFactionId,'empire');
    }
    const rawWorld=JSON.parse(JSON.stringify(session.world));for(const k of Object.values(rawWorld.knowledge) as Record<string,unknown>[])delete k.territoryObservations;
    const raw=codec.decodeHumanSessionSave(JSON.stringify(rawWorld),session);assert.ok('session'in raw);if('session'in raw)assert.deepEqual(raw.session.world.knowledge.empire.territoryObservations,{});
  },
  WV03_REJECT_MIXES_AND_PRESERVE_CURRENT:()=>{
    assert.ok(codec);const session=createWesternHumanPlaySession(42,'varken');const before=serializeRegionalWorldState(session.world),beforeView=buildHumanPlayView(session);
    const valid=JSON.parse(codec.encodeHumanSessionSave(session,['moment']));
    for(const mutation of [ {format:'regional-control-human-play-v99'}, {campaignId:'regional_prototype'}, {scenarioId:'broken_balance'}, {playerFactionId:'kingdom'}, {rotateFactionOrderEachRound:'yes'}, {seenMomentIds:[42]}]){
      assert.throws(()=>codec.decodeHumanSessionSave(JSON.stringify({...valid,...mutation}),session));
      assert.equal(serializeRegionalWorldState(session.world),before);assert.deepEqual(buildHumanPlayView(session),beforeView);
    }
    for(const text of ['null','[]','{bad'])assert.throws(()=>codec.decodeHumanSessionSave(text,session));
  },
  WV04_RAW_CROSS_CAMPAIGN_SELECTION_REQUIRED:()=>{
    assert.ok(codec);const legacy=createHumanPlaySession(),western=createWesternHumanPlaySession(42,'seven_houses');
    const result=codec.decodeHumanSessionSave(serializeRegionalWorldState(western.world),legacy);assert.ok('selectionRequired'in result);
    if('selectionRequired'in result){assert.equal(result.selectionRequired,true);assert.equal(result.scenarioId,'western_campaign');}
    const same=codec.decodeHumanSessionSave(serializeRegionalWorldState(western.world),western);assert.ok('session'in same);if('session'in same)assert.equal(same.session.playerFactionId,'seven_houses');
  },
  WV05_PENDING_BATTLE_CONTINUATION:()=>{
    assert.ok(codec);const session=createWesternHumanPlaySession(42,'cardora'),w=session.world;
    const command=listHumanLegalCommands(session).find(c=>c.kind==='ATTACK')!;assert.ok(command);
    const target=w.territories[command.targetTerritoryId];const defender=Object.values(w.forces).find(f=>f.factionId===target.ownerFactionId&&f.territoryId===target.id)??Object.values(w.forces).find(f=>f.factionId===target.ownerFactionId)!;
    defender.territoryId=target.id;defender.strength=1739;assert.equal(beginHumanBattleContact(session,command).kind,'battle_contact');
    const encoded=codec.encodeHumanSessionSave(session,[]),loaded=codec.decodeHumanSessionSave(encoded);assert.ok('session'in loaded);if(!('session'in loaded))return;
    assert.deepEqual(loaded.session.pendingBattleContact,session.pendingBattleContact);
    const clashes=['assault','maneuver','formation'] as const;
    assert.deepEqual(resolveHumanBattleTactics(session,command,'frontal_pressure',clashes),resolveHumanBattleTactics(loaded.session,command,'frontal_pressure',clashes));
    const selected={...command,battleTactics:{strategy:'frontal_pressure' as const,clashes:[...clashes] as ['assault','maneuver','formation']}};
    assert.deepEqual(executeHumanCommand(session,selected),executeHumanCommand(loaded.session,selected));assert.equal(serializeRegionalWorldState(session.world),serializeRegionalWorldState(loaded.session.world));
  },
  WV06_GRAPHICS_COMMITTED_CHOICES_SURVIVE_DECODE:()=>{
    assert.ok(codec);const session=createWesternHumanPlaySession(42,'cardora');
    const command=listHumanLegalCommands(session).find(c=>c.kind==='ATTACK')!;
    const target=session.world.territories[command.targetTerritoryId];
    const defender=Object.values(session.world.forces).find(f=>f.factionId===target.ownerFactionId)!;
    defender.territoryId=target.id;defender.strength=1739;
    assert.equal(beginHumanBattleContact(session,command).kind,'battle_contact');
    const expected=resolveHumanBattleTactics(session,command,'flanking_maneuver',['formation']);
    const wrapper={...JSON.parse(codec.encodeHumanSessionSave(session,['committed'])),
      format:'regional-control-graphics-battle-v2',forceId:command.forceId,targetTerritoryId:command.targetTerritoryId,
      attackerStrategy:'flanking_maneuver',attackerTactics:['formation'],encounterAcknowledged:true};
    delete wrapper.pendingBattleContact;
    const decoded=codec.decodeHumanSessionSave(JSON.stringify(wrapper));assert.ok('session'in decoded);
    if(!('session'in decoded))return;
    assert.deepEqual(decoded.session.pendingBattleContact,session.pendingBattleContact);
    const replay=(decoded as unknown as {battleReplay:{attackerStrategy:'flanking_maneuver';attackerTactics:['formation'];encounterAcknowledged:boolean}}).battleReplay;
    assert.deepEqual(replay,{attackerStrategy:'flanking_maneuver',attackerTactics:['formation'],encounterAcknowledged:true});
    assert.deepEqual(resolveHumanBattleTactics(decoded.session,command,replay.attackerStrategy,replay.attackerTactics),expected);
    assert.equal(serializeRegionalWorldState(decoded.session.world),serializeRegionalWorldState(session.world));
  },
  WV07_GRAPHICS_BATTLE_INVALID_PAYLOAD_IS_ATOMIC:()=>{
    assert.ok(codec);const session=createHumanPlaySession(42,'kingdom');
    const command=listHumanLegalCommands(session).find(c=>c.kind==='ATTACK')!;
    const target=session.world.territories[command.targetTerritoryId];
    Object.values(session.world.forces).find(f=>f.factionId===target.ownerFactionId)!.territoryId=target.id;
    assert.equal(beginHumanBattleContact(session,command).kind,'battle_contact');
    const valid={...JSON.parse(codec.encodeHumanSessionSave(session,[])),format:'regional-control-graphics-battle-v1',
      forceId:command.forceId,targetTerritoryId:command.targetTerritoryId,attackerTactics:[],encounterAcknowledged:false};
    delete valid.pendingBattleContact;
    const current=createWesternHumanPlaySession(77,'varken'),before=serializeRegionalWorldState(current.world);
    for(const mutation of [{forceId:'missing'},{targetTerritoryId:'missing'},{attackerTactics:['invalid']},
      {attackerTactics:['assault']},{attackerStrategy:'invalid'},{encounterAcknowledged:'yes'},
      {attackerTactics:['assault','assault','assault','assault']},{pendingBattleContact:{attackerForceId:'missing',targetTerritoryId:command.targetTerritoryId}}]){
      assert.throws(()=>codec.decodeHumanSessionSave(JSON.stringify({...valid,...mutation}),current));
      assert.equal(serializeRegionalWorldState(current.world),before);
    }
    const old=codec.decodeHumanSessionSave(JSON.stringify(valid));assert.ok('session'in old);if('session'in old)assert.ok(old.session.pendingBattleContact);
  },
});
