// Ember Coast Kart — shared constants: race rules, kart tuning, the six
// racers and the palette every renderer draws from.

export const RACE = {
  laps: 3,
  countdownSeconds: 3,
  kartCount: 6,
};

export const KART = {
  radius: 17,
  maxSpeed: 335, // px/s on asphalt
  reverseSpeed: 110,
  accel: 265,
  brake: 430,
  drag: 0.55, // exponential velocity damping on asphalt
  grassDrag: 2.6,
  dirtDrag: 1.35,
  grassTopSpeed: 150,
  dirtTopSpeed: 245,
  turnRate: 2.55, // rad/s at full lock
  driftTurnBoost: 1.45,
  driftChargeTime: 0.85, // seconds of drift to a blue mini-turbo
  driftChargeTime2: 1.7, // seconds to an amber mini-turbo
  miniTurboSpeed: 445,
  miniTurboTime: 0.75,
  miniTurboTime2: 1.25,
  boostPadSpeed: 470,
  boostPadTime: 0.9,
  itemTurboSpeed: 460,
  itemTurboTime: 1.6,
  spinTime: 1.15, // one full spin-out, then brief invulnerability
  invulnerableTime: 1.6,
};

// The grid: you are Sol. Every rival has a colour, a helmet stripe and a
// driving personality the AI reads (skill = top-speed fraction, nerve =
// how late it brakes, lane = preferred offset from the racing line).
export const RACERS = [
  { name: 'Sol', color: '#ffcf3f', dark: '#c78f12', helmet: '#fff3d6', stripe: '#e4572e', skill: 1.0, nerve: 0.8, lane: 0 },
  { name: 'Vex', color: '#e4572e', dark: '#a53a1a', helmet: '#ffd9c9', stripe: '#33302e', skill: 0.985, nerve: 0.92, lane: -26 },
  { name: 'Mira', color: '#2ea8e4', dark: '#176a96', helmet: '#e3f4ff', stripe: '#f4f1ea', skill: 0.975, nerve: 0.78, lane: 24 },
  { name: 'Kip', color: '#59c135', dark: '#38791f', helmet: '#ecffd9', stripe: '#f7d154', skill: 0.962, nerve: 0.7, lane: -12 },
  { name: 'Noor', color: '#9b5de5', dark: '#653a9e', helmet: '#f1e6ff', stripe: '#ffd60a', skill: 0.952, nerve: 0.84, lane: 34 },
  { name: 'Bram', color: '#f15bb5', dark: '#a83278', helmet: '#ffe6f4', stripe: '#2b2d42', skill: 0.94, nerve: 0.62, lane: -38 },
];

export const ITEMS = {
  turbo: { label: 'Ember Turbo', icon: '»', color: '#ff9f1c' },
  shell: { label: 'Tide Shell', icon: '◎', color: '#2ec4b6' },
  trap: { label: 'Pebble Trap', icon: '●', color: '#8d6e63' },
  shield: { label: 'Sun Shield', icon: '☀', color: '#ffd60a' },
};

// Comeback table: the further back you are, the stronger the roll.
export function itemWeights(position, fieldSize) {
  const back = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1); // 0 leader, 1 last
  return {
    turbo: 0.16 + 0.44 * back,
    shell: 0.34 - 0.1 * back,
    trap: 0.3 - 0.22 * back,
    shield: 0.2 - 0.12 * back,
  };
}

export const PALETTE = {
  grassA: '#69b455',
  grassB: '#5aa347',
  sand: '#e8d29a',
  dirt: '#b98a5a',
  dirtDark: '#9c7147',
  asphalt: '#4a4a52',
  asphaltEdge: '#f4f1ea',
  kerbRed: '#d64541',
  kerbWhite: '#f7f3ea',
  water: '#3d9db8',
  waterDeep: '#2b7d94',
  ink: '#26221f',
  paper: '#fff8ea',
};
