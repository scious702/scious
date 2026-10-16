import type { TerritoryId } from '../regional/index.ts';

export const GRAPHICS_TERRITORY_POSITIONS: Record<TerritoryId, { x: number; y: number }> = {
  kingdom_home: { x: 50, y: 10 },
  kingdom_frontier: { x: 75, y: 20 },
  empire_kingdom_frontier: { x: 88, y: 42 },
  empire_home: { x: 78, y: 70 },
  empire_frontier: { x: 55, y: 88 },
  league_empire_frontier: { x: 30, y: 84 },
  league_home: { x: 12, y: 62 },
  league_frontier: { x: 13, y: 34 },
  kingdom_league_frontier: { x: 30, y: 16 },
};

export const GRAPHICS_TERRITORY_ORDER = Object.keys(GRAPHICS_TERRITORY_POSITIONS) as TerritoryId[];

export const GRAPHICS_TERRITORY_POLYGONS: Record<TerritoryId, string> = {
  kingdom_home: '360,35 640,35 620,180 500,245 380,180',
  kingdom_frontier: '640,35 820,75 780,245 620,250 620,180',
  empire_kingdom_frontier: '820,75 950,205 870,360 780,300 780,245',
  empire_home: '950,205 930,475 760,520 665,410 870,360',
  empire_frontier: '760,520 650,660 470,660 455,500 665,410',
  league_empire_frontier: '470,660 255,625 180,505 335,420 455,500',
  league_home: '255,625 60,525 70,300 245,330 335,420 180,505',
  league_frontier: '70,300 90,130 255,70 335,220 245,330',
  kingdom_league_frontier: '255,70 360,35 380,180 500,245 335,220',
};
