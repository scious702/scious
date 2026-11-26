// Hand-Drawn Crayon-Chibi 2-Head SD Pixel-Art Sprite Bank.
// Matches our unified commander portraits & generic troop cut-ins:
// - Warm espresso-brown outlines (no harsh cold black)
// - Oversized riveted kettle helmets, forest hoods, and closed-visor knight helms
// - Big 2x2 glossy dark sparkling eyes + soft pink crayon cheek blush
// - Compact belted tunics & short stubby rounded leather boots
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
  hoodDark: string;
  hoodMid: string;
  hoodLight: string;
  trim: string;
  skin: string;
  skinShade: string;
  blush: string;
  eyeDark: string;
  eyeShine: string;
  boots: string;
  wood: string;
  woodDark: string;
  steel: string;
  steelBright: string;
  horseDark: string;
  horseMid: string;
  horseLight: string;
  mane: string;
  fire: string;
  fireBright: string;
  visorGlow: string;
}

const PALETTES: Record<Side, SidePalette> = {
  player: {
    outline: '#362721',
    armorDark: '#5b6c82',
    armorMid: '#92a5bc',
    armorLight: '#dde7f2',
    clothDark: '#2a4d7d',
    clothMid: '#4c7db8',
    clothLight: '#84b4e3',
    hoodDark: '#2b5438',
    hoodMid: '#4c8256',
    hoodLight: '#80b583',
    trim: '#dfb85c',
    skin: '#fce8d8',
    skinShade: '#ebcbb4',
    blush: '#f2a19c',
    eyeDark: '#261b18',
    eyeShine: '#ffffff',
    boots: '#634433',
    wood: '#9c6a41',
    woodDark: '#694326',
    steel: '#c7d3e0',
    steelBright: '#f7fbff',
    horseDark: '#734d34',
    horseMid: '#a87650',
    horseLight: '#d4a67e',
    mane: '#3d2a20',
    fire: '#f5842c',
    fireBright: '#fff176',
    visorGlow: '#7fd4ff',
  },
  enemy: {
    outline: '#3b2424',
    armorDark: '#665156',
    armorMid: '#9e878d',
    armorLight: '#e3d5d9',
    clothDark: '#7a252c',
    clothMid: '#bf4349',
    clothLight: '#eb7c78',
    hoodDark: '#5c2b30',
    hoodMid: '#8f444a',
    hoodLight: '#c27172',
    trim: '#e0b356',
    skin: '#fae3d2',
    skinShade: '#e3bfa8',
    blush: '#f09c96',
    eyeDark: '#291a18',
    eyeShine: '#ffffff',
    boots: '#543930',
    wood: '#8c5b37',
    woodDark: '#5c3820',
    steel: '#cfc8ca',
    steelBright: '#fff5f2',
    horseDark: '#42393d',
    horseMid: '#6e6167',
    horseLight: '#9c8f96',
    mane: '#261f22',
    fire: '#ff6e30',
    fireBright: '#ffe86b',
    visorGlow: '#ff6b57',
  },
};

const VETERAN_TRIM = '#ffe680';

const colorFor = (ch: string, p: SidePalette, veteran: boolean): string | null => {
  switch (ch) {
    case 'o': return p.outline;
    case 'a': return p.armorDark;
    case 'A': return p.armorMid;
    case 'H': return p.armorLight;
    case 'c': return p.clothDark;
    case 'C': return p.clothMid;
    case 'L': return p.clothLight;
    case 'd': return p.hoodDark;
    case 'D': return p.hoodMid;
    case 'f': return p.hoodLight;
    case 'g': return veteran ? VETERAN_TRIM : p.trim;
    case 's': return p.skin;
    case 'S': return p.skinShade;
    case 'p': return p.blush;
    case 'e': return p.eyeDark;
    case 'E': return p.eyeShine;
    case 'b': return p.boots;
    case 'w': return p.wood;
    case 'W': return p.woodDark;
    case 'm': return p.steel;
    case 'M': return p.steelBright;
    case 'h': return p.horseDark;
    case 'r': return p.horseMid;
    case 'R': return p.horseLight;
    case 'n': return p.mane;
    case 'v': return p.visorGlow;
    case 'F': return p.fireBright;
    case 'q': return p.fire;
    default: return null;
  }
};

// ---- 1. Infantry (Crayon-Chibi Kettle-Helmet Soldier with Tower Shield, 20x20) ----
// Big riveted iron kettle helmet + 2x2 glossy sparkling eyes + pink blush + stubby boots.
const INFANTRY: Record<SpritePose, string[]> = {
  march0: [
    '....oooooo..........',
    '...oHHgAAAo......o..',
    '..oHHHgAAAAo....oMo.',
    '.oHHAAgAAAAAo..oMMo.',
    'oHHgggogggAAAooMMo..',
    'oAAooooooooAAooMo...',
    '.oAsssssssssAomo....',
    '.oAsEesssEesAwo.....',
    '.oAseessseesAoo.....',
    '..oApssssspAo.......',
    '...ooSsssSoo........',
    '..oHoCLLCCoHHo......',
    '.oHHoCgCCgoHAAo.....',
    '.oAAoCCCCCoAgAo.....',
    '.oaaocccccoAAAo.....',
    '..ooowgggwocaa......',
    '.....obbo.obbo......',
    '.....oooo..oooo.....',
    '....................',
    '....................',
  ],
  march1: [
    '....oooooo..........',
    '...oHHgAAAo.........',
    '..oHHHgAAAAo.....o..',
    '.oHHAAgAAAAAo...oMo.',
    'oHHgggogggAAAo.oMMo.',
    'oAAooooooooAAooMMo..',
    '.oAsssssssssAoMo....',
    '.oAsEesssEesAwo.....',
    '.oAseessseesAoo.....',
    '..oApssssspAo.......',
    '...ooSsssSoo........',
    '..oHoCLLCCoHHo......',
    '.oHHoCgCCgoHAAo.....',
    '.oAAoCCCCCoAgAo.....',
    '.oaaocccccoAAAo.....',
    '..ooowgggwocaa......',
    '....obbo...obbo.....',
    '....oooo...oooo.....',
    '....................',
    '....................',
  ],
  attack0: [
    '....oooooo..........',
    '...oHHgAAAo.........',
    '..oHHHgAAAAo........',
    '.oHHAAgAAAAAo.......',
    'oHHgggogggAAAo......',
    'oAAooooooooAAo......',
    '.oAsssssssssAo......',
    '.oAsEesssEesAo......',
    '.oAseessseesAo..ooo.',
    '..oApssssspAo..oMMMo',
    '...ooSsssSoo..oMMMMo',
    '..oHoCLLCCoHwwMMMMMo',
    '.oHHoCgCCgoHwwmmMMo.',
    '.oAAoCCCCCoAoooooo..',
    '.oaaocccccoAAo......',
    '..ooowgggwocao......',
    '....obbo..obbo......',
    '....oooo..oooo......',
    '....................',
    '....................',
  ],
  attack1: [
    '....oooooo......MM..',
    '...oHHgAAAo....oMMo.',
    '..oHHHgAAAAo..oMMo..',
    '.oHHAAgAAAAAo.oMo...',
    'oHHgggogggAAAoMo....',
    'oAAooooooooAAmo.....',
    '.oAsssssssssAwo.....',
    '.oAsEesssEesAoo.....',
    '.oAseessseesAo......',
    '..oApssssspAo.......',
    '...ooSsssSoo........',
    '..oHoCLLCCoHHo......',
    '.oHHoCgCCgoHAAo.....',
    '.oAAoCCCCCoAgAo.....',
    '.oaaocccccoAAAo.....',
    '..ooowgggwocaa......',
    '.....obbo.obbo......',
    '.....oooo.oooo......',
    '....................',
    '....................',
  ],
  rout0: [
    '.....oooooo.........',
    '....oHHgAAAo........',
    '...oHHHgAAAAo.......',
    '..oHHAAgAAAAAo......',
    '.oHHgggogggAAAo.....',
    '.oAAooooooooAAo.....',
    '..oAsssssssssAo.....',
    '..oAsEesssEesAo.....',
    '..oAseessseesAo.....',
    '...oApssssspAo......',
    '....ooSsssSoo.......',
    '....oCLLLLCCo.......',
    '....oCCCCCCCo.......',
    '.....occccco........',
    '.....owgggwo........',
    '....obbo..obbo......',
    '...oooo....oooo.....',
    '....................',
    '....................',
    '....................',
  ],
  rout1: [
    '.....oooooo.........',
    '....oHHgAAAo........',
    '...oHHHgAAAAo.......',
    '..oHHAAgAAAAAo......',
    '.oHHgggogggAAAo.....',
    '.oAAooooooooAAo.....',
    '..oAsssssssssAo.....',
    '..oAsEesssEesAo.....',
    '..oAseessseesAo.....',
    '...oApssssspAo......',
    '....ooSsssSoo.......',
    '....oCLLLLCCo.......',
    '....oCCCCCCCo.......',
    '.....occccco........',
    '.....owgggwo........',
    '.....obbo.obbo......',
    '.....oooo.oooo......',
    '....................',
    '....................',
    '....................',
  ],
};

// ---- 2. Spearman (Crayon-Chibi Pikeman, 24x20) ----
const SPEAR: Record<SpritePose, string[]> = {
  march0: [
    '...oooooo............MM.',
    '..oHHgAAAo..........oMMo',
    '.oHHHgAAAAo........oMmo.',
    'oHHAAgAAAAAo......owo...',
    'oHgggogggAAAo....owo....',
    'oAooooooooAAo...owo.....',
    'oAsssssssssAo..owo......',
    'oAsEesssEesAo.owo.......',
    'oAseessseesAoowo........',
    '.oApssssspAoowo.........',
    '..ooSsssSooowo..........',
    '.oHoCLLCCoHwo...........',
    'oHHoCgCCgoHwo...........',
    'oAAoCCCCCoAAo...........',
    'oaaocccccoaao...........',
    '.ooowgggwoco............',
    '....obbo.obbo...........',
    '....oooo..oooo..........',
    '........................',
    '........................',
  ],
  march1: [
    '...oooooo.............MM',
    '..oHHgAAAo...........oMM',
    '.oHHHgAAAAo.........oMmo',
    'oHHAAgAAAAAo.......owo..',
    'oHgggogggAAAo.....owo...',
    'oAooooooooAAo....owo....',
    'oAsssssssssAo...owo.....',
    'oAsEesssEesAo..owo......',
    'oAseessseesAo.owo.......',
    '.oApssssspAo.owo........',
    '..ooSsssSoo.owo.........',
    '.oHoCLLCCoHwo...........',
    'oHHoCgCCgoHwo...........',
    'oAAoCCCCCoAAo...........',
    'oaaocccccoaao...........',
    '.ooowgggwoco............',
    '...obbo...obbo..........',
    '...oooo...oooo..........',
    '........................',
    '........................',
  ],
  attack0: [
    '...oooooo...............',
    '..oHHgAAAo..............',
    '.oHHHgAAAAo.............',
    'oHHAAgAAAAAo............',
    'oHgggogggAAAo...........',
    'oAooooooooAAo...........',
    'oAsssssssssAo...........',
    'oAsEesssEesAo...........',
    'oAseessseesAo...........',
    '.oApssssspAo............',
    '..ooSsssSoo.......oMMMo.',
    '.oHoCLLCCoHwwwwwwmMMMMMo',
    'oHHoCgCCgoHwwwwwwmMMMmo.',
    'oAAoCCCCCoAoooooooooo...',
    'oaaocccccoaao...........',
    '.ooowgggwoco............',
    '...obbo..obbo...........',
    '...oooo..oooo...........',
    '........................',
    '........................',
  ],
  attack1: [
    '...oooooo...............',
    '..oHHgAAAo..............',
    '.oHHHgAAAAo.............',
    'oHHAAgAAAAAo............',
    'oHgggogggAAAo...........',
    'oAooooooooAAo...........',
    'oAsssssssssAo...........',
    'oAsEesssEesAo...........',
    'oAseessseesAo...........',
    '.oApssssspAo............',
    '..ooSsssSoo.....oMMMo...',
    '.oHoCLLCCoHwwwwmMMMMMo..',
    'oHHoCgCCgoHwwwwmMMMmo...',
    'oAAoCCCCCoAoooooooo.....',
    'oaaocccccoaao...........',
    '.ooowgggwoco............',
    '....obbo.obbo...........',
    '....oooo.oooo...........',
    '........................',
    '........................',
  ],
  rout0: [
    '....oooooo..............',
    '...oHHgAAAo.............',
    '..oHHHgAAAAo............',
    '.oHHAAgAAAAAo...........',
    'oHHgggogggAAAo..........',
    'oAAooooooooAAo..........',
    '.oAsssssssssAo..........',
    '.oAsEesssEesAo..........',
    '.oAseessseesAo..........',
    '..oApssssspAo...........',
    '...ooSsssSoo............',
    '...oCLLLLCCo............',
    '...oCCCCCCCo............',
    '....occccco.............',
    '....owgggwo.............',
    '...obbo..obbo...........',
    '..oooo....oooo..........',
    '........................',
    '........................',
    '........................',
  ],
  rout1: [
    '....oooooo..............',
    '...oHHgAAAo.............',
    '..oHHHgAAAAo............',
    '.oHHAAgAAAAAo...........',
    'oHHgggogggAAAo..........',
    'oAAooooooooAAo..........',
    '.oAsssssssssAo..........',
    '.oAsEesssEesAo..........',
    '.oAseessseesAo..........',
    '..oApssssspAo...........',
    '...ooSsssSoo............',
    '...oCLLLLCCo............',
    '...oCCCCCCCo............',
    '....occccco.............',
    '....owgggwo.............',
    '....obbo.obbo...........',
    '....oooo.oooo...........',
    '........................',
    '........................',
    '........................',
  ],
};

// ---- 3. Cavalry (Closed-Visor Chibi Knight on Cute Round Stubby Warhorse, 24x22) ----
// Matches our brand-new generic closed-visor cavalry cut-in!
const CAVALRY: Record<SpritePose, string[]> = {
  march0: [
    '.....ooLLoo.............',
    '....oCCLLCCo............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAggggAAHHo.........',
    '.oHAAoovvooAAHo...ooo...',
    '.oAAoAAvvAAoAAo..oRnno..',
    '..ooHAAAAAAHoo..oRRRnno.',
    '.oCCoCLLLCgo...oRREenno.',
    'oCCCoCgCCggo..oRRReRhho.',
    'oCCcorrrrrrroorRRRhhhho.',
    '.ooorRRRRRRRggRRRhhhhho.',
    '..orRRRRRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrrho...',
    '...orrrrrrrrrrrrrrho....',
    '...ohhhho....ohhhho.....',
    '...obbbo......obbbo.....',
    '..ooooo........ooooo....',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  march1: [
    '....ooLLoo..............',
    '...oCCLLCCo.............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAggggAAHHo.........',
    '.oHAAoovvooAAHo....ooo..',
    '.oAAoAAvvAAoAAo...oRnno.',
    '..ooHAAAAAAHoo...oRRRnno',
    '.oCCoCLLLCgo....oRREenno',
    'oCCCoCgCCggo...oRRReRhho',
    'oCCcorrrrrrroorRRRhhhho.',
    '.ooorRRRRRRRggRRRhhhhho.',
    '..orRRRRRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrrho...',
    '...orrrrrrrrrrrrrrho....',
    '....ohhhho..ohhhho......',
    '....obbbo....obbbo......',
    '....ooooo....ooooo......',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  attack0: [
    '.....ooLLoo.............',
    '....oCCLLCCo............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAggggAAHHo.........',
    '.oHAAoovvooAAHo...ooo...',
    '.oAAoAAvvAAoAAo..oRnno..',
    '..ooHAAAAAAHoo..oRRRnno.',
    'oCCCoCLLLCgo...oRREenno.',
    'oCLLCgCCCggwwwwwwMMMMMMo',
    'oCCcorrrrrrwwwwwwMMmmmo.',
    '.ooorRRRRRRRggRRRhhhhho.',
    '..orRRRRRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrrrho..',
    '.ohhhho..........ohhhho.',
    'obbbo..............obbbo',
    'oooo................oooo',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  attack1: [
    '....ooLLoo..............',
    '...oCCLLCCo.............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAggggAAHHo.........',
    '.oHAAoovvooAAHo....ooo..',
    '.oAAoAAvvAAoAAo...oRnno.',
    '..ooHAAAAAAHoo...oRRRnno',
    'oCCCoCLLLCgo....oRREenno',
    'oCLLCgCCCggwwwwwMMMMMMo.',
    'oCCcorrrrrrwwwwwMMmmmo..',
    '.ooorRRRRRRRggRRRhhhhho.',
    '..orRRRRRRRRRRRRrrrrho..',
    '..orrrrrrrrrrrrrrrrrho..',
    '..ohhhho........ohhhho..',
    '..obbbo..........obbbo..',
    '..oooo............oooo..',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  rout0: [
    '.....ooLLoo.............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAAAAAAAHHo.........',
    '.oHAAoovvooAAHo...ooo...',
    '.oAAoAAvvAAoAAo..oRnno..',
    '..ooHAAAAAAHoo..oRRRnno.',
    '...oCCCCCCCo...oRREenno.',
    '...orrrrrrrroorRRReRhho.',
    '..orRRRRRRRRRRRRhhhhho..',
    '..orrrrrrrrrrrrrrrrho...',
    '..ohhhho........ohhhho..',
    '.obbbo............obbbo.',
    '.oooo..............oooo.',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  rout1: [
    '.....ooLLoo.............',
    '...ooHHAAAAoo...........',
    '..oHHHAAAAAAHo..........',
    '.oHHAAAAAAAAHHo.........',
    '.oHAAoovvooAAHo...ooo...',
    '.oAAoAAvvAAoAAo..oRnno..',
    '..ooHAAAAAAHoo..oRRRnno.',
    '...oCCCCCCCo...oRREenno.',
    '...orrrrrrrroorRRReRhho.',
    '..orRRRRRRRRRRRRhhhhho..',
    '..orrrrrrrrrrrrrrrrho...',
    '...ohhhho....ohhhho.....',
    '...obbbo......obbbo.....',
    '...oooo........oooo.....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
};

// ---- 4. Archer (Oversized Forest-Hood Chibi Bowman with Fiery Arrow, 20x20) ----
// Matches our brand-new generic hooded archer volley cut-in!
const ARCHER: Record<SpritePose, string[]> = {
  march0: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo.......',
    '.oDffDDDDDDgDo..ooo.',
    'oDDggooooooogDo..owo',
    'oDdosssssssssDo...wo',
    '.oDosEesssEesDo...wo',
    '.oDoseessseesDo...wo',
    '..oDpsssssspDo....wo',
    '...ooSssssSoo.....wo',
    '..oWWoDffDDoo.....wo',
    '..oWWoDgDDgDo....owo',
    '...oWoDDDDDDo....oo.',
    '....oodddddoo.......',
    '....oowgggwoo.......',
    '.....obbo.obbo......',
    '.....oooo..oooo.....',
    '....................',
    '....................',
    '....................',
  ],
  march1: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo.......',
    '.oDffDDDDDDgDo..ooo.',
    'oDDggooooooogDo..owo',
    'oDdosssssssssDo...wo',
    '.oDosEesssEesDo...wo',
    '.oDoseessseesDo...wo',
    '..oDpsssssspDo....wo',
    '...ooSssssSoo.....wo',
    '..oWWoDffDDoo.....wo',
    '..oWWoDgDDgDo....owo',
    '...oWoDDDDDDo....oo.',
    '....oodddddoo.......',
    '....oowgggwoo.......',
    '....obbo...obbo.....',
    '....oooo...oooo.....',
    '....................',
    '....................',
    '....................',
  ],
  attack0: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo...ooo.',
    '.oDffDDDDDDgDo...owo',
    'oDDggooooooogDo...wo',
    'oDdosssssssssDo...wo',
    '.oDosEesssEesDo.q.wo',
    '.oDoseessseesDoFqwFo',
    '..oDpsssssspDo.FqwFo',
    '...ooSssssSoo...q.wo',
    '..oWWoDffDDoo.....wo',
    '..oWWoDgDDgDo....owo',
    '...oWoDDDDDDo....oo.',
    '....oodddddoo.......',
    '....oowgggwoo.......',
    '....obbo..obbo......',
    '....oooo..oooo......',
    '....................',
    '....................',
    '....................',
  ],
  attack1: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo...ooo.',
    '.oDffDDDDDDgDo...owo',
    'oDDggooooooogDo...wo',
    'oDdosssssssssDo...wo',
    '.oDosEesssEesDo...wo',
    '.oDoseessseesDo...wo',
    '..oDpsssssspDo....wo',
    '...ooSssssSoo.....wo',
    '..oWWoDffDDoo.....wo',
    '..oWWoDgDDgDo....owo',
    '...oWoDDDDDDo....oo.',
    '....oodddddoo.......',
    '....oowgggwoo.......',
    '.....obbo.obbo......',
    '.....oooo.oooo......',
    '....................',
    '....................',
    '....................',
  ],
  rout0: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo.......',
    '.oDffDDDDDDgDo......',
    'oDDggooooooogDo.....',
    'oDdosssssssssDo.....',
    '.oDosEesssEesDo.....',
    '.oDoseessseesDo.....',
    '..oDpsssssspDo......',
    '...ooSssssSoo.......',
    '....oDffDDDo........',
    '....oDDDDDDo........',
    '.....oddddo.........',
    '.....owggwo.........',
    '....obbo..obbo......',
    '...oooo....oooo.....',
    '....................',
    '....................',
    '....................',
    '....................',
  ],
  rout1: [
    '....oooooo..........',
    '...offDDDDoo........',
    '..offDDDDDDoo.......',
    '.oDffDDDDDDgDo......',
    'oDDggooooooogDo.....',
    'oDdosssssssssDo.....',
    '.oDosEesssEesDo.....',
    '.oDoseessseesDo.....',
    '..oDpsssssspDo......',
    '...ooSssssSoo.......',
    '....oDffDDDo........',
    '....oDDDDDDo........',
    '.....oddddo.........',
    '.....owggwo.........',
    '.....obbo.obbo......',
    '.....oooo.oooo......',
    '....................',
    '....................',
    '....................',
    '....................',
  ],
};

// ---- 5. Standard Bearer / Faction Banner (20x26) ----
const BANNER: string[][] = [
  [
    '..........og........',
    '..........owooooooo.',
    '..........owLLLLggo.',
    '..........owCCggCCo.',
    '..........owCgLLggo.',
    '..........owCCCCggo.',
    '...oooooooowccccooo.',
    '..oHHgAAAAow........',
    '.oHHHgAAAAow........',
    'oHHAAgAAAAow........',
    'oHgggogggAow........',
    'oAooooooooow........',
    'oAssssssssow........',
    'oAsEesssEeow........',
    'oAseessseeow........',
    '.oApssssspow........',
    '..ooSsssSoow........',
    '.oHoCLLCCoow........',
    'oHHoCgCCgoow........',
    'oAAoCCCCCoow........',
    'oaaocccccooo........',
    '.ooowgggwco.........',
    '....obbo.obbo.......',
    '....oooo..oooo......',
    '....................',
    '....................',
  ],
  [
    '..........og........',
    '..........owoooooo..',
    '..........owCLLLggo.',
    '..........owgCCgCCo.',
    '..........owCCLLggo.',
    '..........owgCCCooo.',
    '...oooooooowccoooo..',
    '..oHHgAAAAow........',
    '.oHHHgAAAAow........',
    'oHHAAgAAAAow........',
    'oHgggogggAow........',
    'oAooooooooow........',
    'oAssssssssow........',
    'oAsEesssEeow........',
    'oAseessseeow........',
    '.oApssssspow........',
    '..ooSsssSoow........',
    '.oHoCLLCCoow........',
    'oHHoCgCCgoow........',
    'oAAoCCCCCoow........',
    'oaaocccccooo........',
    '.ooowgggwco.........',
    '...obbo...obbo......',
    '...oooo...oooo......',
    '....................',
    '....................',
  ],
  [
    '..........og........',
    '..........owooooooo.',
    '..........owLLCCggo.',
    '..........owCgLLCCo.',
    '..........owCCggggo.',
    '..........owccccooo.',
    '...oooooooowooooo...',
    '..oHHgAAAAow........',
    '.oHHHgAAAAow........',
    'oHHAAgAAAAow........',
    'oHgggogggAow........',
    'oAooooooooow........',
    'oAssssssssow........',
    'oAsEesssEeow........',
    'oAseessseeow........',
    '.oApssssspow........',
    '..ooSsssSoow........',
    '.oHoCLLCCoow........',
    'oHHoCgCCgoow........',
    'oAAoCCCCCoow........',
    'oaaocccccooo........',
    '.ooowgggwco.........',
    '....obbo.obbo.......',
    '....oooo.oooo.......',
    '....................',
    '....................',
  ],
];

// ---- 6. Hero Commander (Plumed Crayon-Chibi General, 24x24) ----
// Matches our master Edric/Helga 3-view silhouette: big plumed helm, sparkling eyes, blush, cape, stubby boots!
const HERO_COMMANDER: Record<'idle' | 'attack0' | 'attack1', string[]> = {
  idle: [
    '.......oooLLooo.........',
    '......oCCLLLLCCo........',
    '.....oooHHAAAAooo...o...',
    '....oHHHHAAAAAAHo..oMo..',
    '...oHHAAggggAAHHooMMMo..',
    '..oHHAAooooooooAAoMMo...',
    '..oHAAossssssssAAoMo....',
    '..oAAosEessssEesAmo.....',
    '..oAAoseesssseesAwo.....',
    '...oAopssssssspAooo.....',
    '....oooSsssssSoo........',
    '..oooogCLLLLCgHoo.......',
    '.oCCCogCgCCCgHHHo.......',
    'oCLLCoHCLCCCgHAAo.......',
    'oCCCooACCCCCAHaao.......',
    'oCCo.oacccccaooo........',
    'oCo..owgggggwo..........',
    '.o....obbo..obbo........',
    '......oooo..oooo........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  attack0: [
    '.......oooLLooo.........',
    '......oCCLLLLCCo........',
    '.....oooHHAAAAooo.......',
    '....oHHHHAAAAAAHo.......',
    '...oHHAAggggAAHHo.......',
    '..oHHAAooooooooAAo......',
    '..oHAAossssssssAAo......',
    '..oAAosEessssEesAo......',
    '..oAAoseesssseesAo..ooo.',
    '...oAopssssssspAo..oMMMo',
    '....oooSsssssSoo..oMMMMo',
    '.ooooogCLLLLCgHwwwMMMMMo',
    'oCCCCogCgCCCgHHwwwmmMMo.',
    'oCLLCoHCLCCCgHAAoooooo..',
    'oCCCooACCCCCAHaao.......',
    'oCCo.oacccccaooo........',
    'oCo..owgggggwo..........',
    '.o...obbo...obbo........',
    '.....oooo...oooo........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  attack1: [
    '.......oooLLooo....MM...',
    '......oCCLLLLCCo..oMMo..',
    '.....oooHHAAAAooo.oMMo..',
    '....oHHHHAAAAAAHooMMo...',
    '...oHHAAggggAAHHoMMo....',
    '..oHHAAooooooooAAmo.....',
    '..oHAAossssssssAAwo.....',
    '..oAAosEessssEesAoo.....',
    '..oAAoseesssseesAo......',
    '...oAopssssssspAo.......',
    '....oooSsssssSoo........',
    '..oooogCLLLLCgHoo.......',
    '.oCCCogCgCCCgHHHo.......',
    'oCLLCoHCLCCCgHAAo.......',
    'oCCCooACCCCCAHaao.......',
    'oCCo.oacccccaooo........',
    'oCo..owgggggwo..........',
    '.o....obbo..obbo........',
    '......oooo..oooo........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
};

// ---- Fallen Soldier (16x8) ----
const FALLEN: string[] = [
  '..oooooo........',
  '.oHHgAAAo..ooo..',
  'oAAooooAAoCCCCo.',
  'oAospssoACCCCCco',
  '.ooooooogwcccao.',
  '.....obbboobbo..',
  '.....oooo.oooo..',
  '................',
];

// ---- Trees (Warm Storybook Crayon-Ink Pine 12x15 & Oak 13x14) ----
const TREE_PALETTE: Record<string, string> = {
  o: '#36281e',
  d: '#2c4a2e',
  m: '#426b3e',
  l: '#608c4d',
  h: '#85b064',
  t: '#634329',
  T: '#875f3c',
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
  o: '#3b322b',
  d: '#6e665c',
  m: '#948b7e',
  l: '#bdb4a4',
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
