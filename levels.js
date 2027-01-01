// Level data for Glimmer Hollow. Coordinates are in tiles (32px).
// solids: [x, y, w, h]   oneWays: [x, y, w]   spikes: [x, y, w]
// motes/hearts/checkpoints use tile coords; spawn/goal are tile coords (feet on the tile below).
'use strict';

function moteRow(x, y, n) { const r = []; for (let i = 0; i < n; i++) r.push([x + i, y]); return r; }
function moteArc(x, y, r) { return [[x, y + 1], [x + 1, y], [x + 2, y + 1]]; } // arc over a 3-wide pit, top at y

const LEVELS = [
  {
    name: 'Dawn Meadow', subtitle: 'Warm light, gentle hops',
    doubleJump: false, baseFreq: 261.6,
    theme: 'meadow', ambient: 'pollen', silhouette: 'pine',
    sun: '#fff3b0', cloud: 'rgba(255,250,235,.9)', fog: 'rgba(255,233,184,.16)', accent: '#ff8a3d',
    grassDark: '#4d9438', rockLight: '#b07a44', rockShade: '#5d3a20', flower: '#ff6b9d',
    sky: ['#5da8f2', '#bfe9ff', '#ffe9b8'], far: '#8fd08a', mid: '#5da24e',
    tileTop: '#69c24a', tileBody: '#8a5a33', tileDark: '#6e4526',
    solids: [
      [0, 13, 12, 2], [15, 13, 10, 2], [28, 13, 12, 2], [43, 13, 17, 2],
      [16, 10, 3, 1], [21, 7, 3, 1], [30, 10, 3, 1], [35, 7, 3, 1],
      [46, 10, 3, 1], [51, 7, 3, 1]
    ],
    oneWays: [[12, 10, 3], [25, 10, 3], [40, 10, 3]],
    spikes: [[36, 12, 2]],
    spawn: [2, 12], goal: [56, 12], checkpoints: [[29, 12]],
    hearts: [[22, 6], [52, 6]],
    enemies: [
      { type: 'walker', x: 20, y: 12 }, { type: 'walker', x: 33, y: 12 },
      { type: 'walker', x: 48, y: 12 }
    ],
    platforms: [],
    motes: [
      ...moteArc(12, 10, 3), ...moteRow(16, 9, 3), ...moteRow(21, 6, 3),
      ...moteArc(25, 10, 3), ...moteRow(30, 9, 3), ...moteRow(35, 6, 3),
      ...moteArc(40, 10, 3), ...moteRow(46, 9, 3), ...moteRow(51, 6, 3),
      [6, 11], [10, 11], [19, 11], [31, 11], [38, 11], [44, 11], [55, 11]
    ]
  },
  {
    name: 'Ember Cliffs', subtitle: 'Double-jump unlocked — mind the heat',
    doubleJump: true, baseFreq: 220,
    theme: 'ember', ambient: 'ash', silhouette: 'spire',
    sun: '#ff9d5c', cloud: 'rgba(43,26,77,.55)', fog: 'rgba(255,138,61,.12)', accent: '#ff8a3d',
    grassDark: '#c96a2a', rockLight: '#7d6488', rockShade: '#362742', flower: '#ffd166',
    sky: ['#241239', '#8e3a6b', '#ff8a3d'], far: '#5b2f52', mid: '#3d2145',
    tileTop: '#ff9d45', tileBody: '#5d4a68', tileDark: '#463656',
    solids: [
      [0, 13, 10, 2], [14, 13, 8, 2], [27, 13, 9, 2], [42, 13, 10, 2], [58, 13, 14, 2],
      [11, 10, 3, 1], [11, 7, 3, 1], [16, 10, 3, 1], [20, 7, 2, 1],
      [29, 10, 3, 1], [34, 7, 3, 1], [44, 10, 3, 1], [49, 7, 3, 1],
      [60, 10, 3, 1], [65, 7, 3, 1]
    ],
    oneWays: [[10, 11, 4]],
    spikes: [[18, 12, 2], [30, 12, 3], [47, 12, 2], [63, 12, 2]],
    spawn: [2, 12], goal: [68, 12], checkpoints: [[15, 12], [43, 12]],
    hearts: [[12, 6], [50, 6], [66, 6]],
    enemies: [
      { type: 'walker', x: 17, y: 12 }, { type: 'walker', x: 30, y: 12 },
      { type: 'spiky', x: 45, y: 12 }, { type: 'walker', x: 61, y: 12 },
      { type: 'flyer', x: 23, y: 8, range: 3 }, { type: 'flyer', x: 38, y: 8, range: 3 },
      { type: 'flyer', x: 55, y: 8, range: 3 }
    ],
    platforms: [
      { x: 22, y: 10, w: 3, range: 4, axis: 'x', speed: 65, phase: 0 },
      { x: 36, y: 10, w: 3, range: 5, axis: 'x', speed: 55, phase: 1 }
    ],
    motes: [
      ...moteRow(11, 9, 3), ...moteRow(11, 6, 3), ...moteRow(16, 9, 3), ...moteRow(20, 6, 2),
      ...moteArc(22, 10, 3), [24, 9], [26, 9],
      ...moteRow(29, 9, 3), ...moteRow(34, 6, 3), ...moteArc(36, 10, 3), [39, 9], [41, 9],
      ...moteRow(44, 9, 3), ...moteRow(49, 6, 3), ...moteRow(60, 9, 3), ...moteRow(65, 6, 3),
      [6, 11], [15, 11], [28, 11], [43, 11], [59, 11], [67, 11]
    ]
  },
  {
    name: 'Crystal Night', subtitle: 'A final climb under the stars',
    doubleJump: true, baseFreq: 174.6,
    theme: 'crystal', ambient: 'snow', silhouette: 'crystal',
    sun: '#f4f1de', cloud: 'rgba(110,231,255,.12)', fog: 'rgba(110,231,255,.10)', accent: '#6ee7ff',
    grassDark: '#3fb9d8', rockLight: '#4a52a8', rockShade: '#181d49', flower: '#6ee7ff',
    sky: ['#04082a', '#14265e', '#2b4a9e'], far: '#232a6e', mid: '#171d52',
    tileTop: '#6ee7ff', tileBody: '#2e3370', tileDark: '#21255c',
    solids: [
      [0, 13, 8, 2], [12, 13, 6, 2], [23, 13, 7, 2], [35, 13, 6, 2],
      [47, 13, 7, 2], [59, 13, 8, 2], [72, 13, 8, 2],
      [13, 10, 3, 1], [16, 7, 2, 1], [24, 10, 3, 1], [28, 7, 2, 1],
      [36, 10, 3, 1], [39, 7, 2, 1], [48, 10, 3, 1], [52, 7, 2, 1],
      [60, 10, 3, 1], [64, 7, 2, 1], [74, 10, 3, 1], [77, 7, 2, 1]
    ],
    oneWays: [[8, 10, 4], [30, 10, 4], [53, 10, 4]],
    spikes: [[14, 12, 2], [25, 12, 2], [37, 12, 1], [50, 12, 2], [61, 12, 2], [74, 12, 1]],
    spawn: [2, 12], goal: [77, 12], checkpoints: [[13, 12], [24, 12], [36, 12], [48, 12], [60, 12]],
    hearts: [[16, 6], [28, 6], [39, 6], [52, 6], [64, 6], [77, 6]],
    enemies: [
      { type: 'spiky', x: 15, y: 12 }, { type: 'walker', x: 26, y: 12 },
      { type: 'flyer', x: 20, y: 8, range: 2 }, { type: 'flyer', x: 33, y: 8, range: 2 },
      { type: 'spiky', x: 38, y: 12 }, { type: 'walker', x: 49, y: 12 },
      { type: 'flyer', x: 45, y: 8, range: 2 }, { type: 'spiky', x: 62, y: 12 },
      { type: 'flyer', x: 56, y: 8, range: 2 }, { type: 'walker', x: 75, y: 12 }
    ],
    platforms: [
      { x: 18, y: 10, w: 3, range: 4, axis: 'x', speed: 75, phase: 0 },
      { x: 41, y: 10, w: 3, range: 5, axis: 'x', speed: 85, phase: 1 },
      { x: 67, y: 10, w: 2, range: 2, axis: 'y', speed: 60, phase: 0 }
    ],
    motes: [
      ...moteArc(8, 10, 3), ...moteRow(13, 9, 3), ...moteRow(16, 6, 2),
      ...moteArc(18, 10, 3), [21, 9], [22, 9],
      ...moteRow(24, 9, 3), ...moteRow(28, 6, 2), ...moteArc(30, 10, 3),
      ...moteRow(36, 9, 3), ...moteRow(39, 6, 2), ...moteArc(41, 10, 3), [44, 9], [46, 9],
      ...moteRow(48, 9, 3), ...moteRow(52, 6, 2), ...moteArc(53, 10, 3),
      ...moteRow(60, 9, 3), ...moteRow(64, 6, 2), [68, 9], [70, 9],
      ...moteRow(74, 9, 3), ...moteRow(77, 6, 2),
      [4, 11], [14, 11], [26, 11], [38, 11], [50, 11], [62, 11], [76, 11]
    ]
  }
];

if (typeof module !== 'undefined' && module.exports) module.exports = { LEVELS, moteRow, moteArc };
