// config.js — every tunable number of Solar Cup, in one place.
// The pitch is a fixed logical field; the renderer scales it to the canvas.
export const PITCH = {
  width: 1050,
  height: 680,
  margin: 46, // grass apron outside the touchlines, inside the stands
  goalWidth: 190, // mouth, in pitch units (along the goal line)
  goalDepth: 34,
};

export const MATCH = {
  durationSeconds: 180, // 3:00 on the clock; the match can end
  kickoffFreezeSeconds: 1.2,
  goalCelebrateSeconds: 3.2,
  restartFreezeSeconds: 1.0,
};

export const TEAMS = [
  {
    id: 0,
    name: 'SOLAR FOXES',
    short: 'FOX',
    kit: '#f5a623', // amber shirts
    kitTrim: '#7a3c00',
    shorts: '#ffffff',
    socks: '#f5a623',
    attackRight: true, // Foxes attack the right-hand goal in the first half
  },
  {
    id: 1,
    name: 'TIDE SHARKS',
    short: 'SHK',
    kit: '#1f8fff', // ocean blue shirts
    kitTrim: '#062a52',
    shorts: '#0b1e33',
    socks: '#1f8fff',
    attackRight: false,
  },
];

export const PLAYER = {
  radius: 15,
  walkSpeed: 235, // pitch units per second
  sprintSpeed: 330,
  sprintDrainPerSecond: 34, // stamina 0..100
  staminaRegenPerSecond: 16,
  staminaShootMin: 12, // below this, shots lose power
  accel: 2100,
  tackleCooldownSeconds: 0.9,
  controlRadius: 26, // how close a player must be to own the ball
  passLeadSeconds: 0.35, // lead the receiver's run when passing
};

export const BALL = {
  radius: 9,
  friction: 0.22, // per-second velocity retention while rolling: a 520 pass travels ~345 units, a 780 shot ~515
  stopSpeed: 6,
  maxShotSpeed: 780,
  passSpeed: 520,
  chipHeight: 46, // how high a shot can rise (fake z, drawn as lift + shadow)
  postBounce: 0.55,
};

export const GOALKEEPER = {
  radius: 16,
  diveSpeed: 420,
  reactionSeconds: 0.22,
  roam: 46, // how far off the line the keeper wanders with the ball
};

export const CROWD = {
  rows: 5,
  cols: 96,
  excitement: 1, // animated by render.js from match events
};

// Formation slots, relative to a team's own half (x from own goal line to
// halfway line, y across the pitch). Index 0 is the goalkeeper.
export const FORMATION = [
  { x: 0.03, y: 0.5 }, // GK
  { x: 0.24, y: 0.2 }, // left back
  { x: 0.24, y: 0.8 }, // right back
  { x: 0.42, y: 0.5 }, // midfield anchor
  { x: 0.62, y: 0.32 }, // winger
  { x: 0.62, y: 0.68 }, // winger
];
export const TEAM_SIZE = 6; // 5 outfield + goalkeeper, per side

export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  pass: ['KeyX', 'KeyJ'],
  shoot: ['KeyC', 'KeyK', 'Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  tackle: ['KeyV', 'KeyL'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
};
