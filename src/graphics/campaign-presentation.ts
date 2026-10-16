import { WESTERN_SPACE } from '../regional/western-space.ts';
import { renderFactionEmblem } from './visual-asset-registry.ts';
import { renderPrototypeCommanderPortrait } from './prototype-visual-assets.ts';
export const WESTERN_PORTRAITS:Record<string,string>={
  cardora_vanguard_commander:'/assets/western/portraits/cardora.webp',
  erbaine_vanguard_commander:'/assets/western/portraits/erbaine.webp',
  kassel_vanguard_commander:'/assets/western/portraits/kassel.webp',
  rovain_vanguard_commander:'/assets/western/portraits/rovain.webp',
  harzen_vanguard_commander:'/assets/western/portraits/harzen.webp',
  rosen_dual_crown_vanguard_commander:'/assets/western/portraits/rosen_dual_crown.webp',
  westwind_march_vanguard_commander:'/assets/western/portraits/westwind_march.webp',
  landed_principality_vanguard_commander:'/assets/western/portraits/landed_principality.webp',
  arkel_holy_city_vanguard_commander:'/assets/western/portraits/arkel_holy_city_vanguard.webp',
  nerva_vanguard_commander:'/assets/western/portraits/nerva_vanguard.webp',
  scholeria_vanguard_commander:'/assets/western/portraits/scholeria_vanguard.webp',
  serat_vanguard_commander:'/assets/western/portraits/serat_vanguard.webp',
  seven_houses_vanguard_commander:'/assets/western/portraits/seven_houses_vanguard.webp',
  varken_vanguard_commander:'/assets/western/portraits/varken_vanguard.webp',
  velasie_vanguard_commander:'/assets/western/portraits/velasie_vanguard.webp',
  cardora_guard_commander:'/assets/western/portraits/cardora_guard.webp',
  varken_guard_commander:'/assets/western/portraits/varken_guard.webp',
  erbaine_guard_commander:'/assets/western/portraits/erbaine_guard.webp',
  kassel_guard_commander:'/assets/western/portraits/kassel_guard.webp',
  rovain_guard_commander:'/assets/western/portraits/rovain_guard.webp',
  scholeria_guard_commander:'/assets/western/portraits/scholeria_guard.webp',
  harzen_guard_commander:'/assets/western/portraits/harzen_guard.webp',
  rosen_dual_crown_guard_commander:'/assets/western/portraits/rosen_dual_crown_guard.webp',
  westwind_march_guard_commander:'/assets/western/portraits/westwind_march_guard.webp',
  arkel_holy_city_guard_commander:'/assets/western/portraits/arkel_holy_city_guard.webp',
  nerva_guard_commander:'/assets/western/portraits/nerva_guard.webp',
  landed_principality_guard_commander:'/assets/western/portraits/landed_principality_guard.webp',
  serat_guard_commander:'/assets/western/portraits/serat_guard.webp',
  seven_houses_guard_commander:'/assets/western/portraits/seven_houses_guard.webp',
  velasie_guard_commander:'/assets/western/portraits/velasie_guard.webp',
};
export const westernColor=(id:string)=>WESTERN_SPACE.countries.find(c=>c.id===id)?.color;
const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function renderCampaignEmblem(id:string,label?:string):string{
  const color=westernColor(id);if(!color)return renderFactionEmblem(id,label);
  const index=WESTERN_SPACE.countries.findIndex(c=>c.id===id)+1;
  return `<svg class="visual-emblem western-emblem" viewBox="0 0 40 48" role="img" aria-label="${esc(label??WESTERN_SPACE.countries[index-1].name)}"><path fill="${color}" stroke="#e6d7ad" d="M3 3H37V27L20 45L3 27Z"/><text x="20" y="26" text-anchor="middle" fill="#152023" font-size="15">${index}</text></svg>`;
}
export function renderCampaignPortrait(id:string,factionId:string,label:string):string {
  const commander=id.endsWith('_commander')?id:`${id}_commander`;
  if(!westernColor(factionId))return renderPrototypeCommanderPortrait(id,factionId,label);
  if(WESTERN_PORTRAITS[commander])return `<img class="prototype-portrait-image" src="${WESTERN_PORTRAITS[commander]}" alt="${esc(label)}" width="768" height="768"/>`;
  return `<svg class="role-silhouette" viewBox="0 0 100 100" role="img" aria-label="${esc(label)} · 미확정 역할 초상"><path fill="${westernColor(factionId)}" d="M12 97Q15 65 39 62Q20 45 32 21Q50 0 68 21Q80 45 61 62Q85 65 88 97Z"/><path fill="#172025" d="M30 30H70V39H30Z"/><text x="50" y="89" text-anchor="middle" fill="#172025" font-size="12">${commander.endsWith('_guard_commander')?'수비장':'선봉장'}</text></svg>`;
}
