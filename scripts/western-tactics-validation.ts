import assert from 'node:assert/strict';
import * as tactics from '../src/regional/battle-tactics.ts';
import { createWesternCampaignWorld } from '../src/regional/western-campaign.ts';
import { beginHumanBattleContact, resolveHumanBattleTactics, executeHumanCommand, listHumanLegalCommands, buildHumanPlayView, type HumanPlaySession } from '../src/regional/human-play.ts';
import { serializeRegionalWorldState } from '../src/regional/serialization.ts';
import { validateRegionalWorldState } from '../src/regional/validation.ts';
import { runWesternChecks } from './western-test-utils.ts';
const prepare=()=>{
  const w=createWesternCampaignWorld();
  const attacker=Object.values(w.forces).find(f=>w.territories[f.territoryId].adjacentTerritoryIds.some(id=>w.territories[id].ownerFactionId!==f.factionId))!;
  const target=w.territories[w.territories[attacker.territoryId].adjacentTerritoryIds.find(id=>w.territories[id].ownerFactionId!==attacker.factionId)!];
  const defender=Object.values(w.forces).find(f=>f.factionId===target.ownerFactionId&&f.territoryId===target.id)??Object.values(w.forces).find(f=>f.factionId===target.ownerFactionId)!;
  defender.territoryId=target.id;defender.strength=1739;w.activeFactionIndex=w.factionOrder.indexOf(attacker.factionId);validateRegionalWorldState(w);
  const session:HumanPlaySession={world:w,playerFactionId:attacker.factionId,scenarioId:'western_campaign',rotateFactionOrderEachRound:true};
  const command=listHumanLegalCommands(session).find(c=>c.kind==='ATTACK'&&c.forceId===attacker.id&&c.targetTerritoryId===target.id)!;assert.ok(command);
  return {session,command};
};
await runWesternChecks('Western tactics',{
  WT01_ROLE_PROFILE_INDEPENDENCE:()=>{
    assert.ok('commanderTacticalProfile' in tactics&&'factionStrategistProfile' in tactics);
    const api=tactics as unknown as {commanderTacticalProfile:(w:ReturnType<typeof createWesternCampaignWorld>,id:string)=>tactics.TacticalCommanderProfile;factionStrategistProfile:(w:ReturnType<typeof createWesternCampaignWorld>,id:string)=>tactics.TacticalStrategistProfile};
    const w=createWesternCampaignWorld();const profile=api.commanderTacticalProfile(w,'varken_guard_commander');assert.equal(profile.formation,86);assert.equal(profile.signatureSkill,'수비 철벽');
    profile.formation=1;assert.equal(api.commanderTacticalProfile(w,'varken_guard_commander').formation,86);
    const strategist=api.factionStrategistProfile(w,'varken');assert.equal(strategist.intellect,78);assert.ok(strategist.name.includes('바르켄'));
    assert.throws(()=>api.commanderTacticalProfile(w,'kingdom_guard_commander'));
  },
  WT02_CONTACT_THREE_CLASHES_EXACT_REPLAY:()=>{
    const {session,command}=prepare();const clone=structuredClone(session);
    const contact=beginHumanBattleContact(session,command);assert.equal(contact.kind,'battle_contact');if(contact.kind==='battle_contact')assert.equal(contact.estimatedStrength,1500);
    beginHumanBattleContact(clone,command);
    const choices=['assault','maneuver','formation'] as const;
    const presentation=resolveHumanBattleTactics(session,command,'frontal_pressure',choices);assert.equal(presentation.clashes.length,3);
    assert.equal('doctrine' in presentation.spec.defender,false);assert.equal('strategy' in presentation.spec.defender,false);
    assert.equal(JSON.stringify(presentation).includes('1739'),false);
    const selected={...command,battleTactics:{strategy:'frontal_pressure' as const,clashes:[...choices] as [tactics.ClashTactic,tactics.ClashTactic,tactics.ClashTactic]}};
    const result=executeHumanCommand(session,selected),repeat=executeHumanCommand(clone,selected);
    assert.deepEqual(result,repeat);assert.equal(serializeRegionalWorldState(session.world),serializeRegionalWorldState(clone.world));
    assert.equal(session.pendingBattleContact,undefined);assert.equal('battle' in result,false);assert.equal('defenderStrengthAfter' in result,false);
    assert.ok(buildHumanPlayView(session).ownForces.every(f=>f.strength<=f.maxStrength!));validateRegionalWorldState(session.world);
  },
});
