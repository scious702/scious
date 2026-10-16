import { WESTERN_PORTRAITS, westernColor } from './campaign-presentation.ts';
import { WESTERN_SPACE } from '../regional/western-space.ts';
import type {
  ClashTactic,
  FactionId,
  TacticalClashRecord,
} from '../regional/index.ts';
import type {
  PrototypeBattlefieldTheme,
  PrototypeSignatureEffect,
} from './prototype-visual-assets.ts';
import { COMMANDER_PORTRAIT_ASSETS } from './visual-asset-registry.ts';

export interface BattleCanvasPlaybackInput {
  canvas: HTMLCanvasElement;
  attackerFactionId: FactionId;
  defenderFactionId: FactionId;
  attackerCommanderName: string;
  defenderCommanderName: string;
  attackerCommanderId?: string;
  defenderCommanderId?: string;
  attackerTacticName: string;
  defenderTacticName: string;
  attackerSignatureSkill: string;
  defenderSignatureSkill: string;
  attackerSignatureEffect: PrototypeSignatureEffect;
  defenderSignatureEffect: PrototypeSignatureEffect;
  battlefieldTheme: PrototypeBattlefieldTheme;
  record: TacticalClashRecord;
  onComplete?: () => void;
}

export interface BattleCanvasPlaybackHandle {
  stop(): void;
}

interface SoldierPose {
  x: number;
  y: number;
  scale: number;
  down: boolean;
  rout: boolean;
  engaged: boolean;
  attackStyle: 0 | 1 | 2;
  recoilStyle: 0 | 1 | 2;
  recoilAmount: number;
  strikeAmount: number;
  fallProgress: number;
  stride: number;
  lean: number;
  shield: boolean;
  tactic: ClashTactic;
  spriteFrame: 0 | 1 | 2 | 3 | 4 | 5;
}

const FACTION_COLORS: Record<FactionId, { body: string; trim: string; dark: string }> = {
  kingdom: { body: '#4c78ad', trim: '#c7d8ec', dark: '#233d5b' },
  empire: { body: '#9a5656', trim: '#ead0c4', dark: '#5a2929' },
  league: { body: '#4e8464', trim: '#d0e6ce', dark: '#28503a' },
};

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const easeOutCubic = (value: number): number => 1 - Math.pow(1 - clamp(value, 0, 1), 3);
const easeInOut = (value: number): number => {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
};

type CanvasClashFeedback = Pick<TacticalClashRecord,
  'attackerTactic' | 'defenderTactic' | 'result' | 'momentumDelta'>;

// Presentation assets only. Sample once to a deliberate pixel grid; neither
// asset loading nor animation reads campaign state or changes battle results.
let battlefieldImage: HTMLCanvasElement | undefined;
const standardImages: Partial<Record<FactionId, HTMLCanvasElement>> = {};
const loadBattleArtwork = (): void => {
  if (typeof Image === 'undefined') return;
  const field = new Image();
  field.onload = () => {
    const tile = document.createElement('canvas');
    tile.width = 592;
    tile.height = 296;
    const tileCtx = tile.getContext('2d');
    if (!tileCtx) return;
    tileCtx.imageSmoothingEnabled = false;
    tileCtx.drawImage(field, 0, 0, tile.width, tile.height);
    battlefieldImage = tile;
  };
  field.src = '/assets/battle/borderland-field.png';
  const standards = new Image();
  standards.onload = () => {
    const factions: FactionId[] = ['kingdom', 'empire', 'league'];
    factions.forEach((factionId, index) => {
      const tile = document.createElement('canvas');
      tile.width = 112;
      tile.height = 168;
      const tileCtx = tile.getContext('2d');
      if (!tileCtx) return;
      tileCtx.imageSmoothingEnabled = false;
      const left = Math.round(index * standards.naturalWidth / 3);
      const right = Math.round((index + 1) * standards.naturalWidth / 3);
      tileCtx.drawImage(standards, left, 0, right - left, standards.naturalHeight,
        0, 0, tile.width, tile.height);
      standardImages[factionId] = tile;
    });
  };
  standards.src = '/assets/battle/faction-standards.png';
};
loadBattleArtwork();

const westernStandards: Partial<Record<FactionId, HTMLCanvasElement>> = {};
const STANDARD_DIGITS = [
  ['111','101','101','101','111'], ['010','110','010','010','111'],
  ['111','001','111','100','111'], ['111','001','111','001','111'],
  ['101','101','111','001','001'], ['111','100','111','001','111'],
  ['111','100','111','101','111'], ['111','001','010','010','010'],
  ['111','101','111','101','111'], ['111','101','111','001','111'],
];
// Game identification, matching the public map's country color/number. These
// small pixel standards do not invent canonical heraldry or alter unit sprites.
const westernStandard = (factionId: FactionId, side: -1 | 1): HTMLCanvasElement | undefined => {
  const cacheKey = `${factionId}:${side}`;
  if (westernStandards[cacheKey]) return westernStandards[cacheKey];
  const index = WESTERN_SPACE.countries.findIndex(country => country.id === factionId);
  if (index < 0 || typeof document === 'undefined') return undefined;
  const tile = document.createElement('canvas');
  tile.width = 112;
  tile.height = 168;
  const ctx = tile.getContext('2d');
  if (!ctx) return undefined;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#443b2d';
  ctx.fillRect(33, 9, 6, 153);
  ctx.fillStyle = '#c1a67c';
  ctx.fillRect(35, 9, 2, 153);
  ctx.fillRect(31, 5, 10, 6);
  ctx.fillStyle = '#e6d7ad';
  ctx.fillRect(39, 17, 61, 64);
  ctx.fillStyle = westernColor(factionId)!;
  ctx.fillRect(41, 19, 57, 60);
  ctx.fillStyle = '#172025';
  ctx.fillRect(41, 19, 3, 60);
  const digits = String(index + 1);
  const textWidth = digits.length * 12 - 3;
  const startX = Math.round(41 + (57 - textWidth) / 2);
  for (let digit = 0; digit < digits.length; digit += 1) {
    STANDARD_DIGITS[Number(digits[digit])].forEach((row, y) => {
      for (let x = 0; x < row.length; x += 1) {
        const glyphX = digit * 12 + x * 3;
        // The final banner flip turns the cloth toward the opposing army;
        // counter-flip only the number so the country's identifier stays legible.
        if (row[x] === '1') ctx.fillRect(startX + (side === -1 ? textWidth - glyphX - 3 : glyphX), 38 + y * 3, 3, 3);
      }
    });
  }
  westernStandards[cacheKey] = tile;
  return tile;
};

const drawBackground = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: PrototypeBattlefieldTheme,
): void => {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#636d59';
  ctx.fillRect(0, 0, width, height);
  if (battlefieldImage) ctx.drawImage(battlefieldImage, 0, 0, width, height);

  // Small distant landmarks distinguish the existing public location themes.
  // A shared pixel grid keeps them behind the authored infantry, never across it.
  const pixel = Math.max(2, Math.round(width / 400));
  const plot = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x / pixel) * pixel, Math.round(y / pixel) * pixel,
      Math.round(w / pixel) * pixel, Math.round(h / pixel) * pixel);
  };
  if (theme === 'royal_gate' || theme === 'league_fortress') {
    const x = width * 0.5;
    const y = height * 0.52;
    const stone = theme === 'royal_gate' ? '#747b76' : '#73816b';
    plot(x - 70, y - 25, 140, 25, stone);
    plot(x - 83, y - 54, 27, 54, '#68756e');
    plot(x + 56, y - 54, 27, 54, '#68756e');
    for (let index = 0; index < 3; index += 1) {
      plot(x - 83 + index * 10, y - 60, 7, 9, '#859084');
      plot(x + 56 + index * 10, y - 60, 7, 9, '#859084');
    }
    for (let row = 0; row < 3; row += 1) {
      for (let brick = 0; brick < 7; brick += 1) {
        plot(x - 67 + brick * 19 + row % 2 * 5, y - 23 + row * 8, 14, 2, '#929689');
      }
    }
    plot(x - 10, y - 20, 20, 20, '#414f4d');
    plot(x - 7, y - 24, 14, 5, '#414f4d');
    plot(x - 78, y - 43, 6, 10, '#485b55');
    plot(x + 66, y - 43, 6, 10, '#485b55');
  } else if (theme === 'bran_ford') {
    for (let index = 0; index < 20; index += 1) {
      plot(index * width / 20, height * 0.59 + index % 3 * pixel, width / 20 + pixel, pixel * 3, '#759296');
      plot(index * width / 20 + pixel * 2, height * 0.60, pixel * 5, pixel, '#adb7a2');
    }
  } else if (theme === 'stone_crossroads' || theme === 'northern_road') {
    for (let index = 0; index < 25; index += 1) {
      plot(width * 0.3 + index * width * 0.017, height * 0.58 + index % 3 * pixel,
        pixel * 5, pixel * 2, '#999785');
    }
  }
  ctx.restore();
};

const drawBanner = (
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  side: -1 | 1,
  factionId: FactionId,
): void => {
  const standard = standardImages[factionId] ?? westernStandard(factionId, side);
  if (!standard) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(groundY));
  ctx.scale(side, 1);
  // The pole is the anchor, rather than the changing width of the cloth.
  const poleX = factionId === 'empire' ? 28 : 35;
  // Standards support the formation; their scale must not dominate the infantry.
  ctx.drawImage(standard, -poleX * .64, -104, 72, 108);
  ctx.restore();
};
const drawRearArmyMass = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  side: 'attacker' | 'defender',
  factionId: FactionId,
  tactic: ClashTactic,
  approach: number,
  pushed: number,
): void => {
  const direction = side === 'attacker' ? 1 : -1;
  const baseX = side === 'attacker' ? width * 0.055 : width * 0.945;
  const travel = direction * width * approach * (tactic === 'assault' ? 0.20 : tactic === 'maneuver' ? 0.16 : 0.13);
  const push = pushed * width * 0.035;
  ctx.save();
  ctx.globalAlpha = 0.38;
  for (let index = 0; index < 28; index += 1) {
    const column = index % 7;
    const rank = Math.floor(index / 7);
    const tight = tactic === 'formation' ? 13 : 18;
    const x = baseX + travel + push + direction * (column * tight - tight * 3) - direction * rank * 11;
    const y = height * 0.67 - rank * 17 + (column % 2) * 4;
    const scale = 0.48 - rank * 0.035;
    const sprite = spriteCache[SPRITE_ROW[factionId]??0]?.[index % 2];
    if (!sprite) continue;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(direction, 1);
    ctx.drawImage(sprite, Math.round(-40 * scale), Math.round(-72 * scale),
      Math.round(112 * scale), Math.round(80 * scale));
    ctx.restore();
  }
  ctx.restore();
};

// Authored raster atlas, sampled onto a small pixel grid once. No per-limb
// rotation or smoothing: the six poses keep a consistent medieval silhouette.
const PIXEL_INFANTRY_ATLAS = '/assets/battle/infantry-pixel-atlas.png';
const SPRITE_ROW: Record<FactionId, number> = { kingdom: 0, empire: 1, league: 2 };
const spriteCache: HTMLCanvasElement[][] = [];
let spriteAtlasRequested = false;
const loadPixelInfantry = (): void => {
  if (spriteAtlasRequested || typeof Image === 'undefined') return;
  spriteAtlasRequested = true;
  const atlas = new Image();
  atlas.onload = () => {
    // Measured frame bounds in the generated atlas; sword wind-up and thrust
    // have different widths. A fixed torso/ground anchor avoids frame jitter.
    const frames = [
      { x: 55, width: 235, anchor: 112 },
      { x: 345, width: 230, anchor: 112 },
      { x: 630, width: 210, anchor: 112 },
      { x: 900, width: 335, anchor: 112 },
      { x: 1245, width: 210, anchor: 82 },
      { x: 1475, width: 299, anchor: 100 },
    ];
    for (let row = 0; row < 3; row += 1) {
      spriteCache[row] = frames.map(frame => {
        const tile = document.createElement('canvas');
        tile.width = 112;
        tile.height = 80;
        const tileContext = tile.getContext('2d');
        if (tileContext) {
          tileContext.imageSmoothingEnabled = false;
          tileContext.drawImage(atlas, frame.x, row * 291, frame.width, 291,
            Math.round(40 - frame.anchor / 4), 0, Math.round(frame.width / 4), 73);
        }
        return tile;
      });
    }
  };
  atlas.src = PIXEL_INFANTRY_ATLAS;
};
// Preload in the browser; importing the pure frame builder in native validation
// does not need a DOM or image decoder.
loadPixelInfantry();

const drawSoldier = (
  ctx: CanvasRenderingContext2D,
  pose: SoldierPose,
  side: -1 | 1,
  factionId: FactionId,
): void => {
  const sprite = spriteCache[SPRITE_ROW[factionId]??0]?.[pose.spriteFrame];
  const scale = Math.round(pose.scale * 4) / 4;
  const x = Math.round(pose.x);
  const y = Math.round(pose.y);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = 'rgba(3,5,7,.32)';
  ctx.fillRect(x - Math.round(14 * scale), y, Math.round(29 * scale), 3);
  ctx.translate(x, y);
  ctx.scale(pose.rout ? -side : side, 1);
  ctx.globalAlpha = 1 - pose.fallProgress * 0.35;
  if (sprite) {
    ctx.drawImage(sprite, Math.round(-40 * scale), Math.round(-72 * scale),
      Math.round(112 * scale), Math.round(80 * scale));
  } else {
    // Small pixel silhouette while the local sheet loads, also safe on asset
    // failure. It never holds the contact or changes playback completion.
    const palette = FACTION_COLORS[factionId]??{body:westernColor(factionId)??'#b0aa92',trim:'#f0dfb5',dark:'#293238'};
    ctx.fillStyle = palette.dark;
    ctx.fillRect(-7, -18, 5, 18);
    ctx.fillRect(4, -18, 5, 18);
    ctx.fillStyle = palette.body;
    ctx.fillRect(-9, -38, 19, 22);
    ctx.fillStyle = palette.trim;
    ctx.fillRect(-7, -49, 15, 12);
    ctx.fillRect(11, -30, 24, 3);
  }
  ctx.restore();
};
const drawArrowVolley = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  side: -1 | 1,
  progress: number,
): void => {
  if (progress <= 0 || progress >= 1) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(230,230,218,0.82)';
  ctx.fillStyle = 'rgba(230,230,218,0.82)';
  ctx.lineWidth = 2;
  for (let index = 0; index < 7; index += 1) {
    const baseX = side === 1 ? width * 0.19 : width * 0.81;
    const travel = width * 0.55 * progress * side;
    const x = baseX + travel + index * 13 * side;
    const y = height * 0.28 + index * 5 + Math.sin(progress * Math.PI) * -35;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 20 * side, y + 7);
    ctx.stroke();
  }
  ctx.restore();
};

const buildSoldierPoses = (
  width: number,
  height: number,
  side: 'attacker' | 'defender',
  tactic: ClashTactic,
  feedback: CanvasClashFeedback,
  timeline: number,
  frontX: number,
): SoldierPose[] => {
  const direction: -1 | 1 = side === 'attacker' ? 1 : -1;
  const approach = easeOutCubic(timeline / (tactic === 'formation' ? 0.30 : 0.27));
  const melee = clamp((timeline - 0.30) / 0.44, 0, 1);
  const aftermath = easeInOut((timeline - 0.72) / 0.28);
  const envelope = Math.sin(melee * Math.PI);
  const losing = feedback.result === (side === 'attacker' ? 'defender_edge' : 'attacker_edge');
  const displayScale = clamp(width / 960, 0.78, 1.1);
  // Fixed illustrative troop groups, never a count of real casualties/survivors.
  const fallenCount = feedback.result === 'even' ? 3 : losing ? 5 : 2;
  return Array.from({ length: 24 }, (_, index) => {
    const lane = index % 6;
    const rank = Math.floor(index / 6);
    const scale = (0.78 + lane * 0.06 - rank * 0.04) * displayScale;
    const wave = Math.sin(melee * Math.PI * 6 - lane * 0.48 - rank * 0.26);
    const exchange = wave * direction;
    const fallProgress = (index * 7) % 24 < fallenCount
      ? easeInOut((timeline - 0.65 - lane * 0.018) / 0.20) : 0;
    const down = fallProgress > 0;
    // Local scattering expresses a lost clash; it is not a Core Force rout.
    const rout = losing && !down && rank >= 2 && aftermath > 0.10;
    const engaged = timeline >= 0.30 && timeline < 0.78 && !down && !rout;
    const strikeAmount = engaged ? Math.max(0, exchange) * envelope : 0;
    const recoilAmount = engaged ? Math.max(0, -exchange) * envelope : 0;
    const depth = rank * (tactic === 'formation' ? 44 : 52) * displayScale;
    const originX = width * (side === 'attacker' ? 0.25 : 0.75) - direction * depth;
    const contactX = frontX - direction * (28 * scale + depth);
    const corpseX = width * 0.5 - direction * (28 * scale + depth);
    const x = (down ? corpseX : originX + (contactX - originX) * approach)
      + direction * (strikeAmount * 7 - recoilAmount * 6) * displayScale
      - (rout ? direction * aftermath * width * 0.12 : 0);
    const y = height * (0.57 + lane * 0.053) - rank * 3
      + (rank % 2) * 4
      + (tactic === 'maneuver' ? -direction * height * 0.10 * (1 - approach) : 0);
    const running = timeline < 0.30 || rout;
    const stride = down ? 0 : Math.sin(timeline * (rout ? 110 : 90) + index * 1.4)
      * (running ? 0.9 : engaged ? 0.18 : 0.04);
    return {
      x,
      y,
      scale,
      down,
      rout,
      engaged,
      attackStyle: (index % 3) as 0 | 1 | 2,
      recoilStyle: ((index + rank) % 3) as 0 | 1 | 2,
      recoilAmount,
      strikeAmount,
      fallProgress,
      stride,
      lean: rout ? 0.18 : strikeAmount * 0.16 - recoilAmount * 0.22,
      shield: tactic === 'formation',
      tactic,
      spriteFrame: down ? (fallProgress < 0.55 ? 4 : 5)
        : running ? (stride >= 0 ? 0 : 1)
        : recoilAmount > 0.25 ? 4
        : strikeAmount > 0.30 ? 3
        : engaged ? 2 : 0,
    };
  });
};

/** Pure illustration from already resolved clash feedback and playback time. */
export const buildBattleCanvasFrame = (
  width: number,
  height: number,
  feedback: CanvasClashFeedback,
  progress: number,
) => {
  const timeline = clamp(progress, 0, 1);
  const approach = easeOutCubic(timeline / 0.30);
  const impact = clamp((timeline - 0.26) / 0.14, 0, 1);
  const meleeProgress = clamp((timeline - 0.30) / 0.44, 0, 1);
  const aftermath = easeInOut((timeline - 0.72) / 0.28);
  const direction = feedback.result === 'attacker_edge' ? 1 : feedback.result === 'defender_edge' ? -1 : 0;
  const sway = Math.sin(meleeProgress * Math.PI * 6) * Math.sin(meleeProgress * Math.PI);
  const frontX = width * (0.5 + sway * 0.027 + direction * aftermath * 0.065);
  return {
    timeline, approach, impact, meleeProgress, aftermath,
    routProgress: aftermath,
    frontX,
    attackerPoses: buildSoldierPoses(width, height, 'attacker', feedback.attackerTactic, feedback, timeline, frontX),
    defenderPoses: buildSoldierPoses(width, height, 'defender', feedback.defenderTactic, feedback, timeline, frontX),
  };
};

const drawCommanderCutIn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  side: 'attacker' | 'defender',
  factionId: FactionId,
  name: string,
  tacticName: string,
  portrait?: HTMLImageElement,
): void => {
  if (progress <= 0 || progress >= 1) return;
  const palette = FACTION_COLORS[factionId]??{body:westernColor(factionId)??'#b0aa92',trim:'#f0dfb5',dark:'#293238'};
  const panelWidth = 198;
  const x = side === 'attacker' ? 14 : width - panelWidth - 14;
  const y = Math.round(height * 0.19);
  ctx.save();
  ctx.globalAlpha = Math.sin(progress * Math.PI);
  ctx.fillStyle = '#172c2be8';
  ctx.fillRect(x, y, panelWidth, 74);
  ctx.fillStyle = '#b8a16a';
  ctx.fillRect(x, y, 2, 74);
  ctx.fillRect(x, y + 73, panelWidth, 1);
  if (portrait?.complete && portrait.naturalWidth > 0) {
    ctx.drawImage(portrait, x + 10, y + 9, 54, 54);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3e2b4';
  ctx.font = '700 17px "Malgun Gothic", sans-serif';
  ctx.fillText(name, x + 76, y + 29);
  ctx.fillStyle = palette.trim;
  ctx.font = '700 12px "Malgun Gothic", sans-serif';
  ctx.fillText(`「${tacticName}」`, x + 76, y + 51);
  ctx.restore();
};
const drawPixelSpark = (
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, pulse: number,
): void => {
  ctx.save();
  ctx.globalAlpha *= pulse;
  ctx.fillStyle = '#f4e6af';
  ctx.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6);
  for (let ray = 0; ray < 6; ray += 1) {
    const angle = ray * Math.PI / 3;
    const distance = radius * (0.4 + ray % 2 * 0.2);
    ctx.fillStyle = ray % 2 ? '#ddae63' : '#fff0bf';
    ctx.fillRect(Math.round(x + Math.cos(angle) * distance),
      Math.round(y + Math.sin(angle) * distance), 3, 3);
  }
  ctx.restore();
};

const drawSignatureSkillEffect = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  side: 'attacker' | 'defender',
  factionId: FactionId,
  effect: PrototypeSignatureEffect,
  skillName: string,
): void => {
  if (progress <= 0 || progress >= 1) return;
  const palette = FACTION_COLORS[factionId]??{body:westernColor(factionId)??'#b0aa92',trim:'#f0dfb5',dark:'#293238'};
  const direction = side === 'attacker' ? 1 : -1;
  const pulse = Math.sin(progress * Math.PI);
  const defensive = effect === 'royal_guard' || effect === 'north_wall';
  const flanking = effect === 'gale_shadow' || effect === 'flow_counter';
  ctx.save();
  ctx.globalAlpha = pulse * 0.8;
  ctx.fillStyle = palette.trim;
  // Restrained, stepped trails retain the existing six cosmetic identities.
  for (let index = 0; index < 14; index += 1) {
    const travel = progress * 80;
    const x = width * 0.5 + direction * ((index - 7) * 9 + travel - 40);
    const y = height * 0.64 + (defensive ? (index % 5 - 2) * 8
      : flanking ? Math.sin(index * 0.7) * 20 : (index - 7) * -3);
    ctx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3,
      defensive ? 3 : 9, defensive ? 9 : 3);
  }
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = '700 21px "Malgun Gothic", serif';
  const label = `「${skillName}」`;
  const labelWidth = ctx.measureText(label).width + 40;
  ctx.fillStyle = '#172e2de8';
  ctx.fillRect(Math.round((width - labelWidth) / 2), height * 0.28 - 26, labelWidth, 39);
  ctx.fillStyle = '#b9a46b';
  ctx.fillRect(Math.round((width - labelWidth) / 2), height * 0.28 + 12, labelWidth, 2);
  ctx.fillStyle = '#f1e3bd';
  ctx.fillText(label, width * 0.5, height * 0.28);
  ctx.restore();
};

const drawImpact = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  impact: number,
  intensity: number,
): void => {
  if (impact <= 0 || impact >= 1) return;
  drawPixelSpark(ctx, width * 0.5, height * 0.58,
    14 + Math.min(intensity, 12), Math.sin(impact * Math.PI));
};

const drawSecondaryExchanges = (
  ctx: CanvasRenderingContext2D,
  attackers: SoldierPose[],
  defenders: SoldierPose[],
): void => {
  attackers.slice(0, 6).forEach((attacker, index) => {
    const defender = defenders[index];
    if (!attacker.engaged || !defender.engaged) return;
    const contact = Math.max(attacker.recoilAmount, defender.recoilAmount);
    if (contact < 0.62) return;
    drawPixelSpark(ctx, (attacker.x + defender.x) * 0.5,
      (attacker.y + defender.y) * 0.5 - 43 * attacker.scale,
      9, (contact - 0.62) / 0.38);
  });
};

const drawRoutDust = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  losingSide: 'attacker' | 'defender' | null,
): void => {
  if (!losingSide || progress <= 0) return;
  const direction = losingSide === 'attacker' ? -1 : 1;
  const baseX = losingSide === 'attacker' ? width * 0.31 : width * 0.69;
  ctx.save();
  ctx.globalAlpha = (1 - progress * 0.35) * 0.32;
  ctx.fillStyle = '#c2b18b';
  for (let index = 0; index < 12; index += 1) {
    const x = baseX + progress * (30 + index * 12) * direction + Math.sin(index * 2.2) * 18;
    const y = height * (0.76 - (index % 3) * 0.025);
    ctx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, 6, 3);
  }
  ctx.restore();
};

const drawDust = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
): void => {
  if (progress <= 0 || progress >= 1) return;
  ctx.save();
  ctx.globalAlpha = (1 - progress) * 0.42;
  for (let index = 0; index < 16; index += 1) {
    const angle = index * 1.7;
    const spread = 22 + progress * 100;
    const x = width * 0.5 + Math.sin(angle) * spread;
    const y = height * 0.77 - progress * 24 + Math.cos(angle * 1.3) * 20;
    ctx.fillStyle = index % 2 ? '#b29b75' : '#d2bc91';
    ctx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, index % 3 ? 3 : 6, 3);
  }
  ctx.restore();
};
const sizeCanvas = (canvas: HTMLCanvasElement): { width: number; height: number; dpr: number } => {
  const rect = canvas.getBoundingClientRect();
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  const width = Math.max(640, Math.round(rect.width || 960));
  const height = Math.max(320, Math.round(rect.height || 430));
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  return { width, height, dpr };
};

export const startBattleCanvasPlayback = (
  input: BattleCanvasPlaybackInput,
): BattleCanvasPlaybackHandle => {
  const {
    canvas,
    attackerFactionId,
    defenderFactionId,
    attackerCommanderName,
    defenderCommanderName,
    attackerCommanderId,
    defenderCommanderId,
    attackerTacticName,
    defenderTacticName,
    attackerSignatureSkill,
    defenderSignatureSkill,
    attackerSignatureEffect,
    defenderSignatureEffect,
    battlefieldTheme,
    record,
    onComplete,
  } = input;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    onComplete?.();
    return { stop() {} };
  }

  const loadPortrait = (commanderId?: string): HTMLImageElement | undefined => {
    const asset = commanderId ? (COMMANDER_PORTRAIT_ASSETS[commanderId]??WESTERN_PORTRAITS[commanderId]) : undefined;
    if (!asset) return undefined;
    const portrait = new Image();
    portrait.src = asset;
    return portrait;
  };
  const attackerPortrait = loadPortrait(attackerCommanderId);
  const defenderPortrait = loadPortrait(defenderCommanderId);

  let frameId = 0;
  let stopped = false;
  let completed = false;
  let startTime = performance.now();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reducedMotion ? 1 : 3300;
  const intensity = Math.abs(record.momentumDelta);

  const drawFrame = (now: number): void => {
    if (stopped) return;
    const { width, height, dpr } = sizeCanvas(canvas);
    const elapsed = now - startTime;
    const timeline = reducedMotion ? 1 : clamp(elapsed / duration, 0, 1);
    const { approach, impact, meleeProgress, routProgress, frontX, attackerPoses, defenderPoses } =
      buildBattleCanvasFrame(width, height, record, timeline);
    const shakeStrength = impact > 0 && impact < 0.62
      ? Math.sin(impact * Math.PI) * Math.min(3, 1 + intensity * 0.15)
      : meleeProgress > 0 && meleeProgress < 1
        ? (0.3 + Math.sin(elapsed * 0.026) * 0.2)
        : 0;
    const shakeX = Math.sin(elapsed * 0.043) * shakeStrength;
    const shakeY = Math.cos(elapsed * 0.052) * shakeStrength * 0.6;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawBackground(ctx, width, height, battlefieldTheme);

    const attackerPush = (frontX / width - 0.5) / 0.035;
    const defenderPush = attackerPush;
    drawRearArmyMass(ctx, width, height, 'attacker', attackerFactionId, record.attackerTactic, approach, attackerPush);
    drawRearArmyMass(ctx, width, height, 'defender', defenderFactionId, record.defenderTactic, approach, defenderPush);
    drawBanner(ctx, width * 0.08 + approach * width * 0.12 + attackerPush * width * 0.03, height * 0.79, 1, attackerFactionId);
    drawBanner(ctx, width * 0.92 - approach * width * 0.12 + defenderPush * width * 0.03, height * 0.79, -1, defenderFactionId);

    // Interleave both armies by ground depth so an entire faction never paints
    // over its opponents merely because it was drawn second.
    const soldiers = [
      ...attackerPoses.map(pose => ({ pose, side: 1 as const, factionId: attackerFactionId })),
      ...defenderPoses.map(pose => ({ pose, side: -1 as const, factionId: defenderFactionId })),
    ].sort((a, b) => a.pose.y - b.pose.y || Number(b.pose.down) - Number(a.pose.down));
    for (const { pose, side, factionId } of soldiers) {
      drawSoldier(ctx, pose, side, factionId);
    }

    if (record.attackerTactic === 'maneuver') {
      drawArrowVolley(ctx, width, height, 1, clamp((timeline - 0.15) / 0.28, 0, 1));
    }
    if (record.defenderTactic === 'maneuver') {
      drawArrowVolley(ctx, width, height, -1, clamp((timeline - 0.15) / 0.28, 0, 1));
    }
    const cutInProgress = clamp((timeline - 0.22) / 0.25, 0, 1);
    if (record.result === 'attacker_edge') {
      drawCommanderCutIn(ctx, width, height, cutInProgress, 'attacker', attackerFactionId, attackerCommanderName, attackerTacticName, attackerPortrait);
    } else if (record.result === 'defender_edge') {
      drawCommanderCutIn(ctx, width, height, cutInProgress, 'defender', defenderFactionId, defenderCommanderName, defenderTacticName, defenderPortrait);
    } else {
      drawCommanderCutIn(ctx, width, height, cutInProgress, 'attacker', attackerFactionId, attackerCommanderName, attackerTacticName, attackerPortrait);
      drawCommanderCutIn(ctx, width, height, cutInProgress, 'defender', defenderFactionId, defenderCommanderName, defenderTacticName, defenderPortrait);
    }
    if (Math.abs(record.momentumDelta) >= 6 && record.result !== 'even') {
      const signatureProgress = clamp((timeline - 0.45) / 0.24, 0, 1);
      if (record.result === 'attacker_edge') {
        drawSignatureSkillEffect(
          ctx,
          width,
          height,
          signatureProgress,
          'attacker',
          attackerFactionId,
          attackerSignatureEffect,
          attackerSignatureSkill,
        );
      } else {
        drawSignatureSkillEffect(
          ctx,
          width,
          height,
          signatureProgress,
          'defender',
          defenderFactionId,
          defenderSignatureEffect,
          defenderSignatureSkill,
        );
      }
    }
    drawImpact(ctx, width, height, impact, intensity);
    drawSecondaryExchanges(ctx, attackerPoses, defenderPoses);
    drawDust(ctx, width, height, clamp((timeline - 0.41) / 0.42, 0, 1));
    drawRoutDust(
      ctx,
      width,
      height,
      routProgress,
      record.result === 'attacker_edge' ? 'defender' : record.result === 'defender_edge' ? 'attacker' : null,
    );
    ctx.restore();

    if (timeline < 1) {
      frameId = window.requestAnimationFrame(drawFrame);
    } else if (!completed) {
      completed = true;
      onComplete?.();
    }
  };

  frameId = window.requestAnimationFrame(drawFrame);

  const onVisibility = (): void => {
    if (document.hidden || stopped) return;
    startTime = performance.now() - duration;
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(frameId);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
};
