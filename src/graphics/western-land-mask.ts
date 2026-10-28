// Land and sea of the western board, read once from the painted world map
// (public/assets/western/world-geography-v08.png): 8-unit cells, one row per
// line, land runs as "start-end" in cells. Land that no territory covers is
// the great mountain ranges around the west (impassable). The old painted pit
// was closed up so it reads as land.
export const LAND_CELL = 8;
export const LAND_RUNS = '0-115;0-115;0-115;0-115;0-115;0-115;0-115;0-115;0-115;0-115;2-115;3-115;3-115;3-115;4-115;5-115;8-115;10-115;11-115;11-115;10-115;7-115;6-115;7-115;8-115;10-115;11-115;11-115;10-115;8-115;7-115;6-115;6-115;7-115;10-115;11-115;11-115;11-115;11-115;14-115;17-115;19-115;20-115;20-115;20-115;19-115;18-115;16-115;13-115;12-115;11-115;11-115;10-115;8-115;7-115;7-115;7-115;11-115;14-115;15-115;16-115;16-115;15-115;14-115;12-115;11-115;11-115;11-114;12-113;16-112;17-112;17-111;16-110;15-109;13-108;13-107;13-107;14-107;19-107;20-108;21-111;21-112;21-40,46-113;21-39,47-113;21-39,49-93,98-112;21-39,50-92,99-112;23-40,50-91,99-111;25-42,50-90,99-109;26-43,51-67,71-88,100-109;26-43,54-65,73-88,101-108;27-44,55-63,75-88;31-45,55-62,77-89;32-47,54-60,79-89;33-49,55-56,81-89;34-50;35-50;36-50;36-50;36-50;36-50;37-50;38-50;39-51;39-52;40-57,113-115;41-58,110-115;42-59,109-115;43-59,108-115;46-60,107-115;49-61,106-115;50-63,107-115;53-64,112-115;54-64,113-115;55-63,113-115;55-62;56-59;;;;;;';

/** The land as [x0, y0, x1, y1] rectangles in board units. */
export const landRects = (): [number, number, number, number][] =>
  LAND_RUNS.split(';').flatMap((row, y) => (row ? row.split(',') : []).map(run => {
    const [a, b] = run.split('-').map(Number);
    return [a * LAND_CELL, y * LAND_CELL, b * LAND_CELL, (y + 1) * LAND_CELL] as [number, number, number, number];
  }));
