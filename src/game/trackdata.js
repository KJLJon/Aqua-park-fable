// Original track layout (not derived from any existing game's levels).
// A twisting descent: start drop, 3+ banked turns, 2 auto-launch ramps,
// 1 jumpable gap on the main line, and 1 shortcut branch reached by a
// deliberate jump at a decision point.

export const MAIN_POINTS = [
  [0, 80, 26],
  [0, 80, 8],
  [0, 77, -16],
  [0, 71, -44], // start drop
  [6, 67, -70],
  [26, 62.5, -92],
  [52, 59.5, -100],
  [74, 57.5, -92], // TURN 1 (right, banked)
  [88, 56, -74],
  [97, 53.5, -52], // ramp 1 launches over the gap here
  [102, 50, -30],
  [101, 46, -8],
  [86, 43, 6],
  [62, 41, 6],
  [47, 39, -10], // TURN 2 (left hairpin, banked)
  [39.5, 37, -32],
  [35.5, 35.2, -52], // DECISION POINT: jump left for shortcut
  [48, 31.2, -64], // main dives right, out of the jump corridor
  [47, 30.2, -82],
  [36, 28.5, -108],
  [10, 26.5, -124],
  [-18, 24.5, -118],
  [-35, 21.5, -98], // TURN 3 (long S, banked) — the "long way round"
  [-42, 18.5, -76],
  [-44, 16, -56],
  [-44, 11, -30],
  [-44, 6.5, -4], // final drop + ramp 2 hop
  [-44, 4.8, 18],
  [-44, 4.2, 40], // finish line ~here
  [-44, 4, 60],
  [-44, 4, 74], // runout
];

// Shortcut: departs across a gap left of the decision point, rejoins above
// the main line before the final drop. Much shorter than the S-curve.
// Entry runs along the decision-jump heading so landings aren't diagonal.
export const SHORTCUT_POINTS = [
  [33, 32.8, -55],
  [27, 31.4, -65],
  [16, 29.6, -72],
  [0, 27.6, -75],
  [-18, 25.2, -73],
  [-33, 22.6, -66],
  [-42, 19.8, -57],
  [-44, 17.2, -50],
];

export const TRACK_WIDTH = 6.4; // full width in meters
export const GUTTER_DEPTH = 0.85;

// Anchor points (x, z) resolved to s-coordinates after the spline is built.
export const ANCHORS = {
  ramp1: [97.6, -49.5], // auto-launch kicker right at the main gap's edge
  gap1Start: [98.2, -46.5],
  gap1End: [100.8, -36],
  decision: [37.5, -42], // shortcut jump-off
  shortcutExit: [-44, -50], // where shortcut riders merge to main
  ramp2: [-44, -8], // hop on the final drop
  finish: [-44, 38],
};

export const NPC_NAMES = [
  'Splashly', 'Marina', 'Otto', 'Coral', 'Finn', 'Wavy',
  'Sunny', 'Bubbles', 'Reef', 'Tida', 'Gill', 'Dax',
];

// Cosmetic palettes [suit, accent] — last two are unlockable.
export const PALETTES = [
  { suit: 0xff5d5d, accent: 0xffe066, name: 'Cherry' },
  { suit: 0x3ec6ff, accent: 0xffffff, name: 'Lagoon' },
  { suit: 0x7bdf6e, accent: 0x2a8c3c, name: 'Lime' },
  { suit: 0xb886ff, accent: 0xffd1f0, name: 'Berry' },
  { suit: 0xffa432, accent: 0x7a3700, name: 'Mango', unlock: 'palette4', hint: 'Finish a race' },
  { suit: 0x2b2d4a, accent: 0xffd700, name: 'Midnight', unlock: 'palette5', hint: 'Finish on the podium' },
];

export const ACCESSORIES = [
  { id: 'none', name: 'None' },
  { id: 'goggles', name: 'Goggles' },
  { id: 'cap', name: 'Swim Cap', unlock: 'acc_cap', hint: 'Finish top 6' },
  { id: 'ring', name: 'Float Ring', unlock: 'acc_ring', hint: 'Win a race' },
];
