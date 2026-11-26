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
// Handcrafted medieval storybook heraldic charges (viewBox 0 0 40 48)
// Styled with warm espresso-brown ink (#362721) and cream-gold fills (#fdf2d2 / #f2c863)
// to match our unified rough colored-pencil SD portrait & pixel-sprite art direction.
const WESTERN_HERALDRY: Record<string, string> = {
  // 1. 카르도라 광산연방: 교차 곡괭이 & 황금 광석 보석
  cardora:
    '<path d="M12 31 L28 15 M28 31 L12 15" stroke="#362721" stroke-width="3.4" stroke-linecap="round"/>' +
    '<path d="M12 31 L28 15 M28 31 L12 15" stroke="#f7e7c0" stroke-width="1.6" stroke-linecap="round"/>' +
    '<path d="M13 13 Q20 9 27 13" fill="none" stroke="#362721" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M13 13 Q20 9 27 13" fill="none" stroke="#e4ecf2" stroke-width="1.5" stroke-linecap="round"/>' +
    '<polygon points="20,17 24.5,23 20,29 15.5,23" fill="#f5cc66" stroke="#362721" stroke-width="1.6" stroke-linejoin="round"/>',

  // 2. 바르켄 왕국: 직립 기사 대검 & 쌍날개 쉐브론
  varken:
    '<path d="M9 21 L16 18 L14 27 Z M31 21 L24 18 L26 27 Z" fill="#fdf2d2" stroke="#362721" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M20 9 L23 14 V27 H17 V14 Z" fill="#eef4fa" stroke="#362721" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M14 27 H26 M20 27 V34" stroke="#362721" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M14 27 H26 M20 27 V34" stroke="#f2c863" stroke-width="1.6" stroke-linecap="round"/>' +
    '<circle cx="20" cy="34.5" r="2" fill="#f2c863" stroke="#362721" stroke-width="1.2"/>',

  // 3. 에르바인 선거왕국: 3첨 선거왕관 & 보주
  erbaine:
    '<path d="M10 28 L9 16 L15 21 L20 12 L25 21 L31 16 L30 28 Z" fill="#f4cb62" stroke="#362721" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<rect x="11" y="28" width="18" height="4" rx="1.2" fill="#fdf2d2" stroke="#362721" stroke-width="1.5"/>' +
    '<circle cx="9" cy="14.5" r="1.7" fill="#fdf2d2" stroke="#362721" stroke-width="1.1"/>' +
    '<circle cx="20" cy="10.5" r="2" fill="#fdf2d2" stroke="#362721" stroke-width="1.1"/>' +
    '<circle cx="31" cy="14.5" r="1.7" fill="#fdf2d2" stroke="#362721" stroke-width="1.1"/>',

  // 4. 카셀 자유제후연맹: 맞물린 3개의 연맹 고리
  kassel:
    '<g fill="none" stroke-linecap="round">' +
    '<circle cx="20" cy="17" r="6" stroke="#362721" stroke-width="3.6"/>' +
    '<circle cx="15" cy="26" r="6" stroke="#362721" stroke-width="3.6"/>' +
    '<circle cx="25" cy="26" r="6" stroke="#362721" stroke-width="3.6"/>' +
    '<circle cx="20" cy="17" r="6" stroke="#f6d16d" stroke-width="1.8"/>' +
    '<circle cx="15" cy="26" r="6" stroke="#fdf2d2" stroke-width="1.8"/>' +
    '<circle cx="25" cy="26" r="6" stroke="#fdf2d2" stroke-width="1.8"/>' +
    '</g>',

  // 5. 로바인 공국: 강물 삼중 물결 & 초승달 문장
  rovain:
    '<path d="M23 11 A6 6 0 1 0 23 21 A4.6 4.6 0 1 1 23 11 Z" fill="#f6d16d" stroke="#362721" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M9 24 Q14.5 20.5 20 24 T31 24 M9 29 Q14.5 25.5 20 29 T31 29 M12 34 Q16 31.5 20 34 T28 34" fill="none" stroke="#362721" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M9 24 Q14.5 20.5 20 24 T31 24 M9 29 Q14.5 25.5 20 29 T31 29 M12 34 Q16 31.5 20 34 T28 34" fill="none" stroke="#fdf5df" stroke-width="1.5" stroke-linecap="round"/>',

  // 6. 숄레리아 왕국: 펼쳐진 학자의 고서 & 지혜의 별
  scholeria:
    '<path d="M10 21 Q15 19 20 22 Q25 19 30 21 V32 Q25 30 20 33 Q15 30 10 32 Z" fill="#fdf2d2" stroke="#362721" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M20 22 V33" stroke="#362721" stroke-width="1.4"/>' +
    '<path d="M20 9 L21.7 13.8 L26.5 15.5 L21.7 17.2 L20 22 L18.3 17.2 L13.5 15.5 L18.3 13.8 Z" fill="#f5cc66" stroke="#362721" stroke-width="1.3" stroke-linejoin="round"/>',

  // 7. 하르젠 백작연맹: 사슴 뿔 & 숲의 방패 문장
  harzen:
    '<path d="M20 24 Q13 22 10 13 M13 18 L15 12 M15 21 L10 19 M20 24 Q27 22 30 13 M27 18 L25 12 M25 21 L30 19" fill="none" stroke="#362721" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M20 24 Q13 22 10 13 M13 18 L15 12 M15 21 L10 19 M20 24 Q27 22 30 13 M27 18 L25 12 M25 21 L30 19" fill="none" stroke="#fdf2d2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M20 22 L25 28 L20 35 L15 28 Z" fill="#f4cb62" stroke="#362721" stroke-width="1.6" stroke-linejoin="round"/>',

  // 8. 로젠 쌍왕관국: 쌍왕관 & 피어난 장미
  rosen_dual_crown:
    '<path d="M10 18 L11 12 L15 15 L18 11 L19 18 Z M21 18 L22 11 L25 15 L29 12 L30 18 Z" fill="#f5cc66" stroke="#362721" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<circle cx="20" cy="28" r="6.5" fill="#fdf2d2" stroke="#362721" stroke-width="1.6"/>' +
    '<circle cx="20" cy="28" r="3.4" fill="#d96b6b" stroke="#362721" stroke-width="1.3"/>' +
    '<circle cx="20" cy="28" r="1.2" fill="#f5cc66"/>',

  // 9. 서풍 변경공국: 서풍의 날개 화살 & 바람결
  westwind_march:
    '<path d="M30 15 L12 24 L29 24 M19 20 L12 24 L19 28" fill="none" stroke="#362721" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M30 15 L12 24 L29 24 M19 20 L12 24 L19 28" fill="none" stroke="#fdf2d2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M11 31 Q17 28 23 31 T31 30" fill="none" stroke="#362721" stroke-width="2.8" stroke-linecap="round"/>' +
    '<path d="M11 31 Q17 28 23 31 T31 30" fill="none" stroke="#f5cc66" stroke-width="1.4" stroke-linecap="round"/>',

  // 10. 성도 아르켈: 빛나는 태양광 & 성전 십자
  arkel_holy_city:
    '<circle cx="20" cy="22" r="5.2" fill="#fff6d6" stroke="#362721" stroke-width="1.5"/>' +
    '<path d="M20 9 L22 17 L30 22 L22 25 L20 35 L18 25 L10 22 L18 17 Z" fill="#f5cc66" stroke="#362721" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="20" cy="22" r="2.2" fill="#fff8e0" stroke="#362721" stroke-width="1.1"/>',

  // 11. 네르바 곡창공국: 묶인 황금 밀단
  nerva:
    '<path d="M20 11 V34 M20 15 L13 12 M20 15 L27 12 M20 20 L12 17 M20 20 L28 17 M20 25 L13 22 M20 25 L27 22" fill="none" stroke="#362721" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M20 11 V34 M20 15 L13 12 M20 15 L27 12 M20 20 L12 17 M20 20 L28 17 M20 25 L13 22 M20 25 L27 22" fill="none" stroke="#fdf0be" stroke-width="1.5" stroke-linecap="round"/>' +
    '<rect x="15" y="27" width="10" height="3.5" rx="1.4" fill="#c96b3b" stroke="#362721" stroke-width="1.3"/>',

  // 12. 대토지공국: 석조 성채 탑 & 성문
  landed_principality:
    '<path d="M11 33 V15 H15 V18 H18 V14 H22 V18 H25 V15 H29 V33 Z" fill="#fdf2d2" stroke="#362721" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M17 33 V26 A3 3 0 0 1 23 26 V33 Z" fill="#362721"/>' +
    '<path d="M11 21 H29" stroke="#362721" stroke-width="1.2"/>',

  // 13. 세라트 칠도시 연맹: 일곱 별의 고리
  serat:
    '<circle cx="20" cy="23" r="8.5" fill="none" stroke="#362721" stroke-width="2.6"/>' +
    '<circle cx="20" cy="23" r="8.5" fill="none" stroke="#fdf2d2" stroke-width="1.2"/>' +
    '<g fill="#f6d16d" stroke="#362721" stroke-width="1.1">' +
    '<circle cx="20" cy="14.5" r="2.2"/><circle cx="27" cy="18.5" r="2"/><circle cx="27" cy="27.5" r="2"/>' +
    '<circle cx="20" cy="31.5" r="2"/><circle cx="13" cy="27.5" r="2"/><circle cx="13" cy="18.5" r="2"/>' +
    '<circle cx="20" cy="23" r="2.6"/>' +
    '</g>',

  // 14. 칠가문 공화국: 균형 잡힌 황금 천칭
  seven_houses:
    '<path d="M20 12 V33 M14 33 H26 M11 17 H29" stroke="#362721" stroke-width="3.2" stroke-linecap="round"/>' +
    '<path d="M20 12 V33 M14 33 H26 M11 17 H29" stroke="#f5cc66" stroke-width="1.5" stroke-linecap="round"/>' +
    '<path d="M12 17 L9 25 H15 Z M28 17 L25 25 H31 Z" fill="none" stroke="#362721" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path d="M8.5 25 Q12 28.5 15.5 25 Z M24.5 25 Q28 28.5 31.5 25 Z" fill="#fdf2d2" stroke="#362721" stroke-width="1.4" stroke-linejoin="round"/>',

  // 15. 벨라시에 해양공화국: 해양 닻 & 파도
  velasie:
    '<circle cx="20" cy="13" r="2.5" fill="none" stroke="#362721" stroke-width="2.6"/>' +
    '<circle cx="20" cy="13" r="2.5" fill="none" stroke="#f5cc66" stroke-width="1.2"/>' +
    '<path d="M20 15.5 V33 M14 19 H26 M11 26 Q13 33 20 33 Q27 33 29 26" fill="none" stroke="#362721" stroke-width="3.4" stroke-linecap="round"/>' +
    '<path d="M20 15.5 V33 M14 19 H26 M11 26 Q13 33 20 33 Q27 33 29 26" fill="none" stroke="#fdf2d2" stroke-width="1.6" stroke-linecap="round"/>',
};

export function renderCampaignEmblem(id:string,label?:string):string{
  const color=westernColor(id);if(!color)return renderFactionEmblem(id,label);
  const country=WESTERN_SPACE.countries.find(c=>c.id===id);
  const charge=WESTERN_HERALDRY[id]??`<circle cx="20" cy="22" r="6" fill="#fdf2d2" stroke="#362721" stroke-width="1.6"/>`;
  return `<svg class="visual-emblem western-emblem" viewBox="0 0 40 48" role="img" aria-label="${esc(label??country?.name??id)}">`+
    `<path fill="${color}" stroke="#362721" stroke-width="2.4" stroke-linejoin="round" d="M4 5 Q20 2 36 5 V24 C36 34 28 41 20 45 C12 41 4 34 4 24 Z"/>`+
    `<path fill="#fff8e8" opacity="0.22" d="M6.5 7 Q13 5.5 20 5.5 V42.5 C13.5 39 6.5 32.5 6.5 24 Z"/>`+
    `<path fill="none" stroke="#f7e8c4" stroke-width="1.2" opacity="0.9" d="M6.8 7.4 Q20 5 33.2 7.4 V23.8 C33.2 32.2 26.5 38.4 20 42 C13.5 38.4 6.8 32.2 6.8 23.8 Z"/>`+
    charge+
    `</svg>`;
}
export function renderCampaignPortrait(id:string,factionId:string,label:string):string {
  const commander=id.endsWith('_commander')?id:`${id}_commander`;
  if(!westernColor(factionId))return renderPrototypeCommanderPortrait(id,factionId,label);
  if(WESTERN_PORTRAITS[commander])return `<img class="prototype-portrait-image" src="${WESTERN_PORTRAITS[commander]}" alt="${esc(label)}" width="768" height="768"/>`;
  return `<svg class="role-silhouette" viewBox="0 0 100 100" role="img" aria-label="${esc(label)} · 미확정 역할 초상"><path fill="${westernColor(factionId)}" d="M12 97Q15 65 39 62Q20 45 32 21Q50 0 68 21Q80 45 61 62Q85 65 88 97Z"/><path fill="#172025" d="M30 30H70V39H30Z"/><text x="50" y="89" text-anchor="middle" fill="#172025" font-size="12">${commander.endsWith('_guard_commander')?'수비장':'선봉장'}</text></svg>`;
}
