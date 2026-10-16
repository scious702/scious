import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { WESTERN_SPACE } from '../src/regional/western-space.ts';
import { runWesternChecks } from './western-test-utils.ts';
const module_=await import('../src/graphics/western-map-layout.ts').catch(()=>null);
const visuals=await import('../src/graphics/campaign-presentation.ts').catch(()=>null);
const commanderContent=await import('../src/regional/western-content.ts').catch(()=>null);
const campaignContent=await import('../src/regional/campaign-content.ts').catch(()=>null);
await runWesternChecks('Western presentation',{
  WPR01_APPROVED_LAYOUT:()=>{
    assert.ok(module_,'western layout module missing');assert.deepEqual(module_.WESTERN_MAP_VIEWBOX,[0,0,915,975]);
    assert.equal(Object.keys(module_.WESTERN_MAP_POLYGONS).length,49);
    for(const territory of WESTERN_SPACE.territories)assert.equal(module_.WESTERN_MAP_POLYGONS[territory.id],territory.polygon.map(p=>p.join(',')).join(' '));
    assert.ok(existsSync('public/assets/western/world-geography-v08.png'));
  },
  WPR02_IDENTITIES_AND_EXPORTS:()=>{
    assert.ok(visuals,'western visuals missing');assert.equal(Object.keys(visuals.WESTERN_PORTRAITS).length,30);
    for(const url of Object.values(visuals.WESTERN_PORTRAITS))assert.ok(existsSync('public'+url));
    for(const c of WESTERN_SPACE.countries){assert.match(visuals.renderCampaignEmblem(c.id),new RegExp(c.color));
      for(const role of ['vanguard','guard']){const commanderId=`${c.id}_${role}_commander`;const portrait=visuals.renderCampaignPortrait(commanderId,c.id,role==='vanguard'?'선봉장':'수비장');
        assert.ok(portrait.includes(`src="${visuals.WESTERN_PORTRAITS[commanderId]}"`));assert.doesNotMatch(portrait,/role-silhouette/);}}
  },
  WPR03_TEMPORARY_COMMANDER_IDENTITIES:()=>{
    assert.ok(commanderContent?.westernCommanderProfile,'temporary commander profile registry missing');
    assert.ok(campaignContent?.CAMPAIGN_FACTION_CONTENT,'campaign commander content missing');
    const profiles=commanderContent.WESTERN_COMMANDER_PROFILES as Record<string,{name:string;oneLine:string}>;
    const allIds=WESTERN_SPACE.countries.flatMap(country=>['vanguard','guard'].map(role=>`${country.id}_${role}_commander`));
    assert.equal(Object.keys(profiles).length,30,'expected exactly 30 explicit prototype profiles');
    const names:string[]=[];
    const introductions:string[]=[];
    for(const country of WESTERN_SPACE.countries){
      const commanders:Record<string,{name?:string;oneLine?:string;identityStatus?:string}>=campaignContent.CAMPAIGN_FACTION_CONTENT[country.id].commanders;
      for(const role of ['vanguard','guard'] as const){
        const id=`${country.id}_${role}_commander`;
        const profile=commanderContent.westernCommanderProfile(id);
        assert.ok(profile,`${id} has no explicit identity`);
        assert.equal(profile.id,id,`${id} profile is stored under a different runtime identity`);
        assert.ok(profile.name.trim().length>=2,`${id} has no usable display name`);
        assert.doesNotMatch(profile.name,/(선봉장|수비장)$/u,`${id} still uses a generated role name`);
        assert.ok(profile.oneLine.trim().length>=15,`${id} has no individual one-line characterization`);
        assert.equal(commanders[id]?.name,profile.name,`${id} name is not used by campaign runtime`);
        assert.equal(commanders[id]?.oneLine,profile.oneLine,`${id} characterization is not used by campaign runtime`);
        assert.equal(commanders[id]?.identityStatus,'임시 시안 · 정본 미확정',`${id} prototype status is not visible in presentation data`);
        names.push(profile.name);
        introductions.push(profile.oneLine);
      }
    }
    assert.equal(new Set(allIds).size,30,'Western role IDs must remain unique');
    assert.equal(new Set(names).size,30,'commander names must be distinct');
    assert.equal(new Set(introductions).size,30,'each commander must have an individual characterization');
    assert.equal(commanderContent.westernCommanderProfile('unknown_commander'),undefined,'unknown ID must not receive invented identity data');
    assert.equal(commanderContent.westernCommanderName('unknown_commander'),'unknown_commander','unknown name fallback changed');
  },
  WPR04_TEMPORARY_TERRITORY_CONTENT:()=>{
    assert.ok(campaignContent?.CAMPAIGN_TERRITORY_CONTENT,'campaign territory content missing');
    const territories=campaignContent.CAMPAIGN_TERRITORY_CONTENT as Record<string,{
      id:string;shortRole:string;geography:string;stakes:string;frontAdvanceLine:string;captureLine:string;contentStatus?:string;
    }>;
    assert.equal(Object.keys(territories).length,58,'expected nine legacy and 49 Western territory entries');
    const shortRoles:string[]=[];
    const geographies:string[]=[];
    const stakes:string[]=[];
    const advanceLines:string[]=[];
    const captureLines:string[]=[];
    for(const territory of WESTERN_SPACE.territories){
      const copy=territories[territory.id];
      assert.ok(copy,`${territory.id} has no authored presentation`);
      assert.equal(copy.id,territory.id,`${territory.id} content is under a mismatched ID`);
      assert.equal(copy.contentStatus,'지역 시안 · 정본 미확정',`${territory.id} is missing prototype status`);
      assert.ok(copy.shortRole.trim().length>=4,`${territory.id} has no useful map role`);
      assert.doesNotMatch(copy.shortRole,/^서부 영지$/u,`${territory.id} still has the generic role`);
      assert.ok(copy.geography.trim().length>=20,`${territory.id} has no location description`);
      assert.ok(copy.stakes.trim().length>=15,`${territory.id} has no strategic context`);
      assert.ok(copy.frontAdvanceLine.trim().length>=12,`${territory.id} has no front text`);
      assert.ok(copy.captureLine.trim().length>=12,`${territory.id} has no capture text`);
      assert.doesNotMatch(copy.geography,/의 지형과 연결된 통로를 확인하십시오/u,`${territory.id} still has generic map copy`);
      shortRoles.push(copy.shortRole);
      geographies.push(copy.geography);
      stakes.push(copy.stakes);
      advanceLines.push(copy.frontAdvanceLine);
      captureLines.push(copy.captureLine);
    }
    assert.equal(new Set(shortRoles).size,49,'each territory needs a distinct map role');
    assert.equal(new Set(geographies).size,49,'each territory needs distinct geographic copy');
    assert.equal(new Set(stakes).size,49,'each territory needs distinct strategic context');
    assert.equal(new Set(advanceLines).size,49,'each territory needs a distinct front line');
    assert.equal(new Set(captureLines).size,49,'each territory needs a distinct capture line');
  },
});
