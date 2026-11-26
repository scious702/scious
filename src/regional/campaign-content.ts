import countryCopy from './data/western-country-copy.json' with {type:'json'};
import territoryCopy from './data/western-territory-copy.json' with {type:'json'};
import { FACTION_PRESENTATION_CONTENT, TERRITORY_PRESENTATION_CONTENT, type FactionPresentationContent, type TerritoryPresentationContent } from './human-content.ts';
import { WESTERN_SPACE } from './western-space.ts';
import { westernCommanderName, westernCommanderProfile, WESTERN_COMMANDER_IDENTITY_STATUS } from './western-content.ts';
import { storyCommanderOf } from './story-cast.ts';
export const CAMPAIGN_FACTION_CONTENT:Record<string,FactionPresentationContent>={...FACTION_PRESENTATION_CONTENT};
export const CAMPAIGN_TERRITORY_CONTENT:Record<string,TerritoryPresentationContent>={...TERRITORY_PRESENTATION_CONTENT};
export const WESTERN_TERRITORY_CONTENT_STATUS='지역 시안 · 정본 미확정';
for(const country of WESTERN_SPACE.countries){
  const copy=countryCopy[country.id as keyof typeof countryCopy];
  const commanders: FactionPresentationContent['commanders']={};
  for(const role of ['vanguard','guard'] as const){const id=`${country.id}_${role}_commander`;
    const profile=westernCommanderProfile(id);
    const story=storyCommanderOf(id);
    commanders[id]={id,name:westernCommanderName(id),role:story ? `${story.epithet} · ${role==='vanguard'?'선봉장':'수비장'}` : (role==='vanguard'?'선봉장':'수비장'),oneLine:story?.oneLine ?? profile?.oneLine ?? '두 부대의 배치와 남은 병력을 함께 판단해야 합니다.',identityStatus:profile?WESTERN_COMMANDER_IDENTITY_STATUS:undefined,
      breakthroughLine:story?.breakthroughLine ?? '첫 방어선을 넘었습니다. 뒤의 전선도 확인하십시오.',captureLine:story?.captureLine ?? '영지를 확보했습니다. 다음 진격에 앞서 배치를 살피겠습니다.',
      withdrawLine:'병력을 보존해 원래 진입 영지로 돌아갑니다.',routedLine:story?.routedLine ?? '전열이 무너졌습니다. 퇴로를 확보하겠습니다.',recoveredLine:'다시 행동할 수 있습니다. 남은 병력으로 판단하겠습니다.',destroyedLine:'퇴로를 잃었습니다. 더는 부대를 유지할 수 없습니다.'};}
  CAMPAIGN_FACTION_CONTENT[country.id]={id:country.id,name:country.name,subtitle:copy.governmentType,opening:copy.fantasy,
    strategicIdentity:`${copy.coreDilemma} 현재 플레이는 두 부대의 배치·전선·재정비를 다룹니다. ${copy.gameRole}`,
    victoryLine:'서부의 모든 영지를 제압하고 적의 전선을 해소했습니다.',defeatLine:'세력의 영지 또는 행동할 부대를 잃었습니다.',commanders};
}
for(const territory of WESTERN_SPACE.territories){
  const copy=territoryCopy[territory.id as keyof typeof territoryCopy];
  CAMPAIGN_TERRITORY_CONTENT[territory.id]={id:territory.id,...copy,contentStatus:WESTERN_TERRITORY_CONTENT_STATUS};
}
