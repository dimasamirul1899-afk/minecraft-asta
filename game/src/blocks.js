// The block table for Gravity Isles. Every block is drawn as flat lit faces with
// a per-face colour, so the palette is what gives the isles their look. Colours
// are 0..1 sRGB triples: `top` is what you see from above, `bottom` from below
// (only ever visible when gravity is flipped), `side` for the four upright faces.
// `glow` marks a block as emissive, so the mesher lifts its own faces.

export const AIR = 0;

export const MOSSCAP = 1;
export const LOAM = 2;
export const SLATE = 3;
export const EMBER = 4;
export const BARK = 5;
export const CANOPY = 6;
export const SHARD = 7;
export const GLIMMER = 8;

/**
 * Blocks the player can carry and place, in hotbar order. Index i is picked by
 * the digit key i + 1 (1..8), so this array and the HUD slots stay in step.
 */
export const HOTBAR = [MOSSCAP, LOAM, SLATE, EMBER, BARK, CANOPY, SHARD, GLIMMER];

export const BLOCKS = [
  null,
  {
    id: MOSSCAP, name: 'Mosscap', short: 'Mosscap',
    top: [0.46, 0.76, 0.35], side: [0.38, 0.59, 0.32], bottom: [0.49, 0.36, 0.24],
    swatch: '#79c25c',
  },
  {
    id: LOAM, name: 'Loam', short: 'Loam',
    top: [0.54, 0.39, 0.26], side: [0.49, 0.35, 0.23], bottom: [0.42, 0.30, 0.20],
    swatch: '#8a6242',
  },
  {
    id: SLATE, name: 'Slate', short: 'Slate',
    top: [0.57, 0.62, 0.69], side: [0.50, 0.55, 0.63], bottom: [0.39, 0.43, 0.51],
    swatch: '#7f8b9e',
  },
  {
    id: EMBER, name: 'Emberstone', short: 'Ember',
    top: [0.33, 0.27, 0.38], side: [0.28, 0.23, 0.33], bottom: [0.21, 0.17, 0.26],
    swatch: '#4b3f60',
  },
  {
    id: BARK, name: 'Barkwood', short: 'Bark',
    top: [0.63, 0.49, 0.31], side: [0.44, 0.32, 0.21], bottom: [0.40, 0.29, 0.19],
    swatch: '#8a6a44',
  },
  {
    id: CANOPY, name: 'Canopy', short: 'Canopy',
    top: [0.24, 0.60, 0.38], side: [0.19, 0.50, 0.33], bottom: [0.15, 0.42, 0.28],
    swatch: '#2f8f5a',
  },
  {
    id: SHARD, name: 'Shard', short: 'Shard',
    top: [0.62, 0.98, 0.92], side: [0.40, 0.88, 0.87], bottom: [0.33, 0.78, 0.82],
    swatch: '#5fe3d8', glow: 0.24,
  },
  {
    id: GLIMMER, name: 'Glimmer', short: 'Glimmer',
    top: [1.0, 0.89, 0.60], side: [0.98, 0.79, 0.44], bottom: [0.86, 0.63, 0.31],
    swatch: '#ffd27a', glow: 0.3,
  },
];

/**
 * Whether a block id blocks movement and hides the faces behind it. Air is the
 * only empty id, so this is simply "anything that is not AIR".
 */
export function isSolid(id) {
  return id !== AIR;
}

/** The colour a face gets for its outward vertical direction: 1 top, -1 bottom. */
export function faceColor(def, axis) {
  if (axis === 1) return def.top;
  if (axis === -1) return def.bottom;
  return def.side;
}
