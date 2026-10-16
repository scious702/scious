import { WESTERN_SPACE } from '../regional/western-space.ts';
export const WESTERN_MAP_VIEWBOX=Object.freeze([0,0,915,975]);
export const WESTERN_MAP_POLYGONS:Record<string,string>=Object.fromEntries(WESTERN_SPACE.territories.map(t=>[t.id,t.polygon.map(p=>p.join(',')).join(' ')]));
export const WESTERN_MAP_POSITIONS:Record<string,{x:number;y:number}>=Object.fromEntries(WESTERN_SPACE.territories.map(t=>[t.id,{x:t.labelPoint[0]/915*100,y:t.labelPoint[1]/975*100}]));
export const WESTERN_MAP_ORDER=WESTERN_SPACE.territories.map(t=>t.id);
export const WESTERN_MAP_PASSAGES=WESTERN_SPACE.passages.filter(p=>p.reviewStatus==='accepted');
