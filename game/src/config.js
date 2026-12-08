// Striker's Cup — pitch and match constants. All distances are pitch units;
// the renderer maps the pitch 1:1 onto the canvas with a fixed offset.
export const PITCH = {
  w: 1050,
  h: 680,
  goalMouth: 170, // goal mouth height, centred on the pitch midline
  goalDepth: 34,
  postRadius: 5,
  lineWidth: 3,
};

export const MATCH = {
  halfSeconds: 90, // two 90-second halves: a full match lasts 3 minutes
  playersPerTeam: 5, // goalkeeper + 2 defenders + 1 midfielder + 1 forward
  ballRadius: 9,
  playerRadius: 15,
  outfieldSpeed: 168,
  sprintSpeed: 228,
  keeperSpeed: 152,
  dribbleOffset: 17,
  passSpeed: 470,
  shootSpeed: 730,
  pickupRadius: 17,
  tackleRadius: 15,
};

export const TEAMS = [
  {
    name: 'Crimson Strikers',
    short: 'CRI',
    shirt: '#e23b3b',
    trim: '#ffffff',
    socks: '#7a1010',
    attackDir: 1, // attacks the right-hand goal
  },
  {
    name: 'Azure Rovers',
    short: 'AZU',
    shirt: '#2f6fe0',
    trim: '#ffffff',
    socks: '#122f6b',
    attackDir: -1, // attacks the left-hand goal
  },
];

// Home (formation) spots for a team that attacks to the right; the other
// team's spots are mirrored. Spots are fractions of the pitch.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.2, y: 0.26 },
  { role: 'DF', x: 0.2, y: 0.74 },
  { role: 'MF', x: 0.42, y: 0.5 },
  { role: 'FW', x: 0.62, y: 0.5 },
];

export const CANVAS = { w: 1280, h: 800, ox: 115, oy: 72 };
