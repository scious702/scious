// Retro 16-bit Big-Helmet 2-Head SD pixel-art sprite bank.
// Oversized round helmets/hoods (~55% of height) over compact stubby torsos &
// tiny boots for authentic cute SD proportions (matching Trickcal / Disgaea / GBA SRPGs).
import type { Side } from '../arena/sim.ts';
import type { UnitKind } from '../arena/roster.ts';

export type SpritePose = 'march0' | 'march1' | 'attack0' | 'attack1' | 'rout0' | 'rout1';

interface SidePalette {
  outline: string;
  armorDark: string;
  armorMid: string;
  armorLight: string;
  clothDark: string;
  clothMid: string;
  clothLight: string;
  trim: string;
  skin: string;
  skinShade: string;
  wood: string;
  woodDark: string;
  steel: string;
  steelBright: string;
  horseDark: string;
  horseMid: string;
  horseLight: string;
  mane: string;
}

const PALETTES: Record<Side, SidePalette> = {
  player: {
    outline: '#15171e',
    armorDark: '#3d4c63',
    armorMid: '#778ca8',
    armorLight: '#d2e0f2',
    clothDark: '#1b3a6e',
    clothMid: '#2f65b8',
    clothLight: '#6ca4f2',
    trim: '#e6c15a',
    skin: '#f2c8a2',
    skinShade: '#d49f77',
    wood: '#8f5d36',
    woodDark: '#59371e',
    steel: '#bcc9d9',
    steelBright: '#f5f9ff',
    horseDark: '#5c3c26',
    horseMid: '#8d5f3c',
    horseLight: '#ba885e',
    mane: '#2b1e16',
  },
  enemy: {
    outline: '#1b1416',
    armorDark: '#4a3d41',
    armorMid: '#827176',
    armorLight: '#cfc2c5',
    clothDark: '#6e1b20',
    clothMid: '#ba3238',
    clothLight: '#ea675e',
    trim: '#d9a64e',
    skin: '#e8b590',
    skinShade: '#c28a67',
    wood: '#7d4e2d',
    woodDark: '#4d2d18',
    steel: '#c7c1c3',
    steelBright: '#fff4f0',
    horseDark: '#2f292c',
    horseMid: '#52484c',
    horseLight: '#7a6d72',
    mane: '#181416',
  },
};

const VETERAN_TRIM = '#ffe47a';

const colorFor = (ch: string, p: SidePalette, veteran: boolean): string | null => {
  switch (ch) {
    case 'o': return p.outline;
    case 'a': return p.armorDark;
    case 'A': return p.armorMid;
    case 'H': return p.armorLight;
    case 'c': return p.clothDark;
    case 'C': return p.clothMid;
    case 'L': return p.clothLight;
    case 'g': return veteran ? VETERAN_TRIM : p.trim;
    case 's': return p.skin;
    case 'S': return p.skinShade;
    case 'w': return p.wood;
    case 'W': return p.woodDark;
    case 'm': return p.steel;
    case 'M': return p.steelBright;
    case 'h': return p.horseDark;
    case 'r': return p.horseMid;
    case 'R': return p.horseLight;
    case 'n': return p.mane;
    default: return null;
  }
};

// ---- 1. Infantry (Big-Helmet 2-Head SD Swordsman, 18x18) ----
const INFANTRY: Record<SpritePose, string[]> = {
  march0: [
    '....oooooo........',
    '...oHHAAAAo....o..',
    '..oHHHAAAAAo..oMo.',
    '.oHHAAAggAAAooMMo.',
    '.oHAAooooooAAoMo..',
    '.oAAosssososoMo...',
    '.oAaosssssssomo...',
    '..ooosSsssSso.wo..',
    '...oooSsssSo..oo..',
    '..oAAoCLLCCo.oo...',
    '.oHHHoCgCCCgAo....',
    '.oAAAoCCCCCCAo....',
    '.oaaaooccccaao....',
    '..ooooogggcoo.....',
    '.....oaa.oaa......',
    '.....ooo..ooo.....',
    '..................',
    '..................',
  ],
  march1: [
    '....oooooo........',
    '...oHHAAAAo.......',
    '..oHHHAAAAAo...o..',
    '.oHHAAAggAAAo.oMo.',
    '.oHAAooooooAAoMMo.',
    '.oAAosssososoMo...',
    '.oAaosssssssomo...',
    '..ooosSsssSso.wo..',
    '...oooSsssSo..oo..',
    '..oAAoCLLCCo.oo...',
    '.oHHHoCgCCCgAo....',
    '.oAAAoCCCCCCAo....',
    '.oaaaooccccaao....',
    '..ooooogggcoo.....',
    '....oaa...oaa.....',
    '....ooo...ooo.....',
    '..................',
    '..................',
  ],
  attack0: [
    '....oooooo........',
    '...oHHAAAAo.......',
    '..oHHHAAAAAo......',
    '.oHHAAAggAAAo.....',
    '.oHAAooooooAAo....',
    '.oAAosssososo.....',
    '.oAaossssssso.....',
    '..ooosSsssSso..oo.',
    '...oooSsssSo..oMMo',
    '..oAAoCLLCCo.oMMMo',
    '.oHHHoCgCCCgwMMMMo',
    '.oAAAoCCCCCCwmmmoo',
    '.oaaaooccccaooo...',
    '..ooooogggcoo.....',
    '....oaa..oaa......',
    '....ooo..ooo......',
    '..................',
    '..................',
  ],
  attack1: [
    '....oooooo....MM..',
    '...oHHAAAAo..oMMo.',
    '..oHHHAAAAAo.oMo..',
    '.oHHAAAggAAAoMo...',
    '.oHAAooooooAAmo...',
    '.oAAosssososoMo...',
    '.oAaosssssssowo...',
    '..ooosSsssSsooo...',
    '...oooSsssSo......',
    '..oAAoCLLCCo......',
    '.oHHHoCgCCCgAo....',
    '.oAAAoCCCCCCAo....',
    '.oaaaooccccaao....',
    '..ooooogggcoo.....',
    '.....oaa.oaa......',
    '.....ooo.ooo......',
    '..................',
    '..................',
  ],
  rout0: [
    '.....oooooo.......',
    '....oHHAAAAo......',
    '...oHHHAAAAAo.....',
    '..oHHAAAAAAAo.....',
    '..oHAAooooooAo....',
    '..oAAosssososo....',
    '..oAaossssssso....',
    '...ooosSsssSso....',
    '....oooSsssSo.....',
    '....oCLLLLCCo.....',
    '....oCCCCCCCo.....',
    '.....occccco......',
    '....oaa..oaa......',
    '...ooo....ooo.....',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
  rout1: [
    '.....oooooo.......',
    '....oHHAAAAo......',
    '...oHHHAAAAAo.....',
    '..oHHAAAAAAAo.....',
    '..oHAAooooooAo....',
    '..oAAosssososo....',
    '..oAaossssssso....',
    '...ooosSsssSso....',
    '....oooSsssSo.....',
    '....oCLLLLCCo.....',
    '....oCCCCCCCo.....',
    '.....occccco......',
    '.....oaa.oaa......',
    '.....ooo.ooo......',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
};

// ---- 2. Spearman (Big-Helmet 2-Head SD Pikeman, 22x18) ----
const SPEAR: Record<SpritePose, string[]> = {
  march0: [
    '...oooooo..........MM.',
    '..oHHAAAAo........oMMo',
    '.oHHHAAAAAo......oMmo.',
    'oHHAAAggAAAo....owo...',
    'oHAAooooooAAo..owo....',
    'oAAosssososo..owo.....',
    'oAaossssssso.owo......',
    '.ooosSsssSsoowo.......',
    '..oooSsssSoowo........',
    '.oAAoCLLCCowoo........',
    'oHHHoCgCCCgwAo........',
    'oAAAoCCCCCwAAo........',
    'oaaaoocccwaao.........',
    '.ooooogggwco..........',
    '....oaa.oaa...........',
    '....ooo..ooo..........',
    '......................',
    '......................',
  ],
  march1: [
    '...oooooo...........MM',
    '..oHHAAAAo.........oMM',
    '.oHHHAAAAAo.......oMmo',
    'oHHAAAggAAAo.....owo..',
    'oHAAooooooAAo...owo...',
    'oAAosssososo...owo....',
    'oAaossssssso..owo.....',
    '.ooosSsssSso.owo......',
    '..oooSsssSo.owo.......',
    '.oAAoCLLCCowoo........',
    'oHHHoCgCCCgwAo........',
    'oAAAoCCCCCwAAo........',
    'oaaaoocccwaao.........',
    '.ooooogggwco..........',
    '...oaa...oaa..........',
    '...ooo...ooo..........',
    '......................',
    '......................',
  ],
  attack0: [
    '...oooooo.............',
    '..oHHAAAAo............',
    '.oHHHAAAAAo...........',
    'oHHAAAggAAAo..........',
    'oHAAooooooAAo.........',
    'oAAosssososo..........',
    'oAaossssssso..........',
    '.ooosSsssSso..........',
    '..oooSsssSo...........',
    '.oAAoCLLCCo.......oMMo',
    'oHHHoCgCCCgwwwwwwmMMMo',
    'oAAAoCCCCCgwwwwwwmMMmo',
    'oaaaooccccaoooooooo...',
    '.ooooogggcoo..........',
    '...oaa..oaa...........',
    '...ooo..ooo...........',
    '......................',
    '......................',
  ],
  attack1: [
    '...oooooo.............',
    '..oHHAAAAo............',
    '.oHHHAAAAAo...........',
    'oHHAAAggAAAo..........',
    'oHAAooooooAAo.........',
    'oAAosssososo..........',
    'oAaossssssso..........',
    '.ooosSsssSso..........',
    '..oooSsssSo...........',
    '.oAAoCLLCCo.....oMMo..',
    'oHHHoCgCCCgwwwwmMMMo..',
    'oAAAoCCCCCgwwwwmMMmo..',
    'oaaaooccccaoooooo.....',
    '.ooooogggcoo..........',
    '....oaa.oaa...........',
    '....ooo.ooo...........',
    '......................',
    '......................',
  ],
  rout0: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAAAAAo..........',
    '.oHAAooooooAo.........',
    '.oAAosssososo.........',
    '.oAaossssssso.........',
    '..ooosSsssSso.........',
    '...oooSsssSo..........',
    '...oCLLLLCCo..........',
    '...oCCCCCCCo..........',
    '....occccco...........',
    '...oaa..oaa...........',
    '..ooo....ooo..........',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  rout1: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAAAAAo..........',
    '.oHAAooooooAo.........',
    '.oAAosssososo.........',
    '.oAaossssssso.........',
    '..ooosSsssSso.........',
    '...oooSsssSo..........',
    '...oCLLLLCCo..........',
    '...oCCCCCCCo..........',
    '....occccco...........',
    '....oaa.oaa...........',
    '....ooo.ooo...........',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
};

// ---- 3. Cavalry (Big-Helmet 2-Head SD Knight on Chunky Warhorse, 22x20) ----
const CAVALRY: Record<SpritePose, string[]> = {
  march0: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAggAAAo.........',
    '.oHAAooooooAAo..ooo...',
    '.oAAosssososo..oRnno..',
    '.oAaossssssso.oRRRnno.',
    '..ooosSsssSsooRRRRhno.',
    '..oooCLLLCCgooRRrRhhho',
    '.oCCoCgCCCggrRRRRhhho.',
    '.oCCcorrrrrrrRRRhhhho.',
    '..ooorRRRRRRRRrrrrho..',
    '...orrrrrrrrrrrrrho...',
    '...orrrrrrrrrrrrho....',
    '...ohhho....ohhho.....',
    '...ohho......ohho.....',
    '..ooo..........ooo....',
    '......................',
    '......................',
    '......................',
  ],
  march1: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAggAAAo.........',
    '.oHAAooooooAAo...ooo..',
    '.oAAosssososo...oRnno.',
    '.oAaossssssso..oRRRnno',
    '..ooosSsssSso.oRRRRhno',
    '..oooCLLLCCgooRRrRhhho',
    '.oCCoCgCCCggrRRRRhhho.',
    '.oCCcorrrrrrrRRRhhhho.',
    '..ooorRRRRRRRRrrrrho..',
    '...orrrrrrrrrrrrrho...',
    '...orrrrrrrrrrrrho....',
    '....ohhho..ohhho......',
    '....ohho....ohho......',
    '....ooo......ooo......',
    '......................',
    '......................',
    '......................',
  ],
  attack0: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAggAAAo.........',
    '.oHAAooooooAAo..ooo...',
    '.oAAosssososo..oRnno..',
    '.oAaossssssso.oRRRnno.',
    '..ooosSsssSsooRRRRhno.',
    '.oCCoCLLLCCgwwwwwMMMMo',
    'oCCCoCgCCCggwwwwwMMmmo',
    '.oCCcorrrrrrrRRRhhhho.',
    '..ooorRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrho..',
    '.ohhho........ohhho...',
    'ooo..............ooo..',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  attack1: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAggAAAo.........',
    '.oHAAooooooAAo...ooo..',
    '.oAAosssososo...oRnno.',
    '.oAaossssssso..oRRRnno',
    '..ooosSsssSso.oRRRRhno',
    '.oCCoCLLLCCgwwwwMMMMo.',
    'oCCCoCgCCCggwwwwMMmmo.',
    '.oCCcorrrrrrrRRRhhhho.',
    '..ooorRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrho..',
    '..ohhho......ohhho....',
    '...ooo........ooo.....',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  rout0: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAAAAAo..........',
    '.oHAAooooooAo...ooo...',
    '.oAAosssososo..oRnno..',
    '.oAaossssssso.oRRRnno.',
    '..ooosSsssSsooRRRRhno.',
    '...oCCCCCCCo..oRRrRhho',
    '...orrrrrrrrrRRRhhhho.',
    '...orRRRRRRRRRrrrrho..',
    '...orrrrrrrrrrrrrho...',
    '..ohhho......ohhho....',
    '.ooo............ooo...',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  rout1: [
    '....oooooo............',
    '...oHHAAAAo...........',
    '..oHHHAAAAAo..........',
    '.oHHAAAAAAAo..........',
    '.oHAAooooooAo...ooo...',
    '.oAAosssososo..oRnno..',
    '.oAaossssssso.oRRRnno.',
    '..ooosSsssSsooRRRRhno.',
    '...oCCCCCCCo..oRRrRhho',
    '...orrrrrrrrrRRRhhhho.',
    '...orRRRRRRRRRrrrrho..',
    '...orrrrrrrrrrrrrho...',
    '...ohhho....ohhho.....',
    '....ooo......ooo......',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
};

// ---- 4. Archer (Big-Hood 2-Head SD Longbowman, 18x18) ----
const ARCHER: Record<SpritePose, string[]> = {
  march0: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo......',
    '.oCCLLCCLLCCo..oo.',
    '.oCCCoooooCCo..owo',
    '.oCCosssososo...wo',
    '.oCcossssssso...wo',
    '..ooosSsssSso...wo',
    '...oooSsssSo....wo',
    '..oWWCLLLCCo....wo',
    '..oWWCgCCCgo....wo',
    '...oWCCCCCCo...owo',
    '....occccco....oo.',
    '....oogggoo.......',
    '.....oaa.oaa......',
    '.....ooo..ooo.....',
    '..................',
    '..................',
  ],
  march1: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo......',
    '.oCCLLCCLLCCo..oo.',
    '.oCCCoooooCCo..owo',
    '.oCCosssososo...wo',
    '.oCcossssssso...wo',
    '..ooosSsssSso...wo',
    '...oooSsssSo....wo',
    '..oWWCLLLCCo....wo',
    '..oWWCgCCCgo....wo',
    '...oWCCCCCCo...owo',
    '....occccco....oo.',
    '....oogggoo.......',
    '....oaa...oaa.....',
    '....ooo...ooo.....',
    '..................',
    '..................',
  ],
  attack0: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo...oo.',
    '.oCCLLCCLLCCo..owo',
    '.oCCCoooooCCo...wo',
    '.oCCosssososo...wo',
    '.oCcossssssso.m.wo',
    '..ooosSsssSsoMmwMo',
    '...oooSsssSo.MmwMo',
    '..oWWCLLLCCo..m.wo',
    '..oWWCgCCCgo....wo',
    '...oWCCCCCCo...owo',
    '....occccco....oo.',
    '....oogggoo.......',
    '....oaa..oaa......',
    '....ooo..ooo......',
    '..................',
    '..................',
  ],
  attack1: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo...oo.',
    '.oCCLLCCLLCCo..owo',
    '.oCCCoooooCCo...wo',
    '.oCCosssososo...wo',
    '.oCcossssssso...wo',
    '..ooosSsssSso...wo',
    '...oooSsssSo....wo',
    '..oWWCLLLCCo....wo',
    '..oWWCgCCCgo....wo',
    '...oWCCCCCCo...owo',
    '....occccco....oo.',
    '....oogggoo.......',
    '.....oaa.oaa......',
    '.....ooo.ooo......',
    '..................',
    '..................',
  ],
  rout0: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo......',
    '.oCCLLCCLLCCo.....',
    '.oCCCoooooCCo.....',
    '.oCCosssososo.....',
    '.oCcossssssso.....',
    '..ooosSsssSso.....',
    '...oooSsssSo......',
    '....oCLLLCCo......',
    '....oCCCCCCo......',
    '.....occcco.......',
    '....oaa..oaa......',
    '...ooo....ooo.....',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
  rout1: [
    '....oooooo........',
    '...oCLLLLCo.......',
    '..oCLLLLLLCo......',
    '.oCCLLCCLLCCo.....',
    '.oCCCoooooCCo.....',
    '.oCCosssososo.....',
    '.oCcossssssso.....',
    '..ooosSsssSso.....',
    '...oooSsssSo......',
    '....oCLLLCCo......',
    '....oCCCCCCo......',
    '.....occcco.......',
    '.....oaa.oaa......',
    '.....ooo.ooo......',
    '..................',
    '..................',
    '..................',
    '..................',
  ],
};

// ---- 5. Standard Bearer / Commander Banner (18x24) ----
const BANNER: string[][] = [
  [
    '.........og.......',
    '.........owoooooo.',
    '.........owLLLLgo.',
    '.........owCCggCo.',
    '.........owCgLLgo.',
    '.........owCCCCgo.',
    '...ooooooowccccoo.',
    '..oHHAAAAow.......',
    '.oHHHAAAAow.......',
    'oHHAAAggAAw.......',
    'oHAAoooooAw.......',
    'oAAosssosow.......',
    'oAaossssssw.......',
    '.ooosSsssSw.......',
    '..oooSsssSw.......',
    '.oAAoCLLCCw.......',
    'oHHHoCgCCCw.......',
    'oAAAoCCCCCw.......',
    'oaaaoocccco.......',
    '.ooooogggco.......',
    '....oaa.oaa.......',
    '....ooo..ooo......',
    '..................',
    '..................',
  ],
  [
    '.........og.......',
    '.........owooooo..',
    '.........owCLLLgo.',
    '.........owgCCgCo.',
    '.........owCCLLgo.',
    '.........owgCCCoo.',
    '...ooooooowccooo..',
    '..oHHAAAAow.......',
    '.oHHHAAAAow.......',
    'oHHAAAggAAw.......',
    'oHAAoooooAw.......',
    'oAAosssosow.......',
    'oAaossssssw.......',
    '.ooosSsssSw.......',
    '..oooSsssSw.......',
    '.oAAoCLLCCw.......',
    'oHHHoCgCCCw.......',
    'oAAAoCCCCCw.......',
    'oaaaoocccco.......',
    '.ooooogggco.......',
    '...oaa...oaa......',
    '...ooo...ooo......',
    '..................',
    '..................',
  ],
  [
    '.........og.......',
    '.........owoooooo.',
    '.........owLLCCgo.',
    '.........owCgLLCo.',
    '.........owCCgggo.',
    '.........owccccoo.',
    '...ooooooowoooo...',
    '..oHHAAAAow.......',
    '.oHHHAAAAow.......',
    'oHHAAAggAAw.......',
    'oHAAoooooAw.......',
    'oAAosssosow.......',
    'oAaossssssw.......',
    '.ooosSsssSw.......',
    '..oooSsssSw.......',
    '.oAAoCLLCCw.......',
    'oHHHoCgCCCw.......',
    'oAAAoCCCCCw.......',
    'oaaaoocccco.......',
    '.ooooogggco.......',
    '....oaa.oaa.......',
    '....ooo.ooo.......',
    '..................',
    '..................',
  ],
];

// ---- 6. Hero Commander (Big Golden-Crowned 2-Head SD General, 22x22) ----
const HERO_COMMANDER: Record<'idle' | 'attack0' | 'attack1', string[]> = {
  idle: [
    '......oggggo..........',
    '.....oggggggo.........',
    '....oHHHAAAAHo....o...',
    '...oHHHHAAAAAHo..oMo..',
    '..oHHAAggggAAHHooMMo..',
    '..oHAAooooooAAHoMMo...',
    '..oAAosssosososMMo....',
    '..oAaosssssssssMo.....',
    '...ooosSsssssSso......',
    '....oooSssssSo.wo.....',
    '..oooogCLLLCgo.oo.....',
    '.oCCCogCgCCCgHoo......',
    'oCLLCoHCLCCCgHo.......',
    'oCCCooACCCCCAHo.......',
    'oCCo.oacccccao........',
    '.oo..oagggggao........',
    '.....oaa...oaa........',
    '.....ooo...ooo........',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  attack0: [
    '......oggggo..........',
    '.....oggggggo.........',
    '....oHHHAAAAHo........',
    '...oHHHHAAAAAHo.......',
    '..oHHAAggggAAHHo......',
    '..oHAAooooooAAHo......',
    '..oAAosssosososo......',
    '..oAaosssssssssso.....',
    '...ooosSsssssSso..oo..',
    '....oooSssssSo...oMMMo',
    '.ooooogCLLLCgo..oMMMMo',
    'oCCCCogCgCCCgwwwMMMMMo',
    'oCLLCoHCLCCCgwwwmmmMo.',
    'oCCCooACCCCCAHoooooo..',
    'oCCo.oacccccao........',
    '.oo..oagggggao........',
    '....oaa....oaa........',
    '....ooo....ooo........',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  attack1: [
    '......oggggo.....MM...',
    '.....oggggggo...oMMo..',
    '....oHHHAAAAHo..oMMo..',
    '...oHHHHAAAAAHooMMo...',
    '..oHHAAggggAAHHoMo....',
    '..oHAAooooooAAHmo.....',
    '..oAAosssosososo......',
    '..oAaossssssssso......',
    '...ooosSsssssSso......',
    '....oooSssssSo.wo.....',
    '..oooogCLLLCgo.oo.....',
    '.oCCCogCgCCCgHo.......',
    'oCLLCoHCLCCCgHo.......',
    'oCCCooACCCCCAHo.......',
    'oCCo.oacccccao........',
    '.oo..oagggggao........',
    '.....oaa..oaa.........',
    '.....ooo..ooo.........',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
};

// ---- Fallen Soldier (14x7) ----
const FALLEN: string[] = [
  '..ooooo.......',
  '.oHHAAAo..oo..',
  'oAAoooAAoCCCo.',
  'oAosssoACCCCco',
  '.ooooooogccao.',
  '....oaaaoaao..',
  '....oooo.ooo..',
];

// ---- Trees (Pine 12x15 & Oak 13x14) ----
const TREE_PALETTE: Record<string, string> = {
  o: '#131d14',
  d: '#1b311e',
  m: '#284a2a',
  l: '#3d6b37',
  h: '#5d8f44',
  t: '#4d321d',
  T: '#6e492b',
};

const PINE_TREE: string[] = [
  '.....oo.....',
  '....ohlo....',
  '...ohllmo...',
  '....ommo....',
  '...ohllmo...',
  '..ohlllmmo..',
  '...ommmmo...',
  '..ohllmmmo..',
  '.ohllmmmmdo.',
  '.olmmmmdddo.',
  '..oddddddo..',
  '....oTto....',
  '....oTto....',
  '...ooTtoo...',
  '............',
];

const OAK_TREE: string[] = [
  '....ooooo....',
  '..oohhhlloo..',
  '.ohhhllllmmo.',
  '.ohhlllmmmmo.',
  'oohllmmmmddoo',
  'ohllmmmmddddo',
  'olmmmmddddmdo',
  '.ommmddddddo.',
  '..odddddddo..',
  '....ooTtoo...',
  '.....oTto....',
  '.....oTto....',
  '....ooTtoo...',
  '.............',
];

const ROCK_PALETTE: Record<string, string> = {
  o: '#222421',
  d: '#4b4f48',
  m: '#6f756b',
  l: '#99a093',
};

const ROCK_SPRITE: string[] = [
  '..oooo..',
  '.ollmmo.',
  'ollmmddo',
  'ommddddo',
  '.oooooo.',
];

const UNIT_GRIDS: Record<UnitKind, Record<SpritePose, string[]>> = {
  infantry: INFANTRY,
  spear: SPEAR,
  cavalry: CAVALRY,
  archer: ARCHER,
};

const bakeGrid = (
  grid: string[],
  resolve: (ch: string) => string | null,
  flipX = false,
): HTMLCanvasElement => {
  const h = grid.length;
  const w = grid[0]?.length ?? 1;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const col = resolve(row[x]);
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(flipX ? w - 1 - x : x, y, 1, 1);
    }
  }
  return c;
};

const cache = new Map<string, HTMLCanvasElement>();

export const getUnitSprite = (
  kind: UnitKind,
  side: Side,
  pose: SpritePose,
  facingLeft: boolean,
  veteran = false,
): HTMLCanvasElement => {
  const key = `u:${kind}:${side}:${pose}:${facingLeft ? 1 : 0}:${veteran ? 1 : 0}`;
  let img = cache.get(key);
  if (!img) {
    const pal = PALETTES[side];
    img = bakeGrid(UNIT_GRIDS[kind][pose], ch => colorFor(ch, pal, veteran), facingLeft);
    cache.set(key, img);
  }
  return img;
};

export const getBannerSprite = (
  side: Side,
  frame: number,
  facingLeft: boolean,
  veteran = false,
): HTMLCanvasElement => {
  const f = ((frame % BANNER.length) + BANNER.length) % BANNER.length;
  const key = `b:${side}:${f}:${facingLeft ? 1 : 0}:${veteran ? 1 : 0}`;
  let img = cache.get(key);
  if (!img) {
    const pal = PALETTES[side];
    img = bakeGrid(BANNER[f], ch => colorFor(ch, pal, veteran), facingLeft);
    cache.set(key, img);
  }
  return img;
};

export const getCommanderSprite = (
  side: Side,
  pose: 'idle' | 'attack0' | 'attack1',
  facingLeft: boolean,
): HTMLCanvasElement => {
  const key = `cmd:${side}:${pose}:${facingLeft ? 1 : 0}`;
  let img = cache.get(key);
  if (!img) {
    const pal = PALETTES[side];
    img = bakeGrid(HERO_COMMANDER[pose], ch => colorFor(ch, pal, true), facingLeft);
    cache.set(key, img);
  }
  return img;
};

export const getFallenSprite = (side: Side, flipX: boolean): HTMLCanvasElement => {
  const key = `f:${side}:${flipX ? 1 : 0}`;
  let img = cache.get(key);
  if (!img) {
    const pal = PALETTES[side];
    img = bakeGrid(FALLEN, ch => colorFor(ch, pal, false), flipX);
    cache.set(key, img);
  }
  return img;
};

export const getTreeSprite = (variant: 'pine' | 'oak'): HTMLCanvasElement => {
  const key = `t:${variant}`;
  let img = cache.get(key);
  if (!img) {
    img = bakeGrid(variant === 'pine' ? PINE_TREE : OAK_TREE, ch => TREE_PALETTE[ch] ?? null, false);
    cache.set(key, img);
  }
  return img;
};

export const getRockSprite = (): HTMLCanvasElement => {
  const key = 'prop:rock';
  let img = cache.get(key);
  if (!img) {
    img = bakeGrid(ROCK_SPRITE, ch => ROCK_PALETTE[ch] ?? null, false);
    cache.set(key, img);
  }
  return img;
};
