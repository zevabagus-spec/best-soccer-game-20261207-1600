// world.js — the match itself: phases, the clock, possession, set pieces,
// passing, shooting, tackling, stamina and the stats the full-time screen
// shows. Rendering lives in render.js; decisions live in ai.js.
import {
  BALL,
  FORMATION,
  GOALKEEPER,
  MATCH,
  PITCH,
  PLAYER,
  TEAMS,
  TEAM_SIZE,
} from './config.js';
import {
  GOAL_BOTTOM,
  GOAL_TOP,
  carryBall,
  kickBall,
  keeperTarget,
  movePlayer,
  nearestPlayer,
  stepBall,
  tryTrapBall,
} from './physics.js';
import { decideAction, decideMovement } from './ai.js';

export const PHASE_TITLE = 'title';
export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_SETPIECE = 'setpiece';
export const PHASE_FULLTIME = 'fulltime';

const HUMAN_TEAM = 0;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function makePlayer(team, index) {
  return {
    team,
    index,
    role: index === 0 ? 'gk' : 'out',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    faceX: team === 0 ? 1 : -1,
    faceY: 0,
    stamina: 100,
    tackleCooldown: 0,
    sprinting: false,
  };
}

/** Where a formation slot stands, shifted toward the ball and up the pitch
 *  when its team has the ball — so the shape breathes instead of standing
 *  on painted dots. */
export function formationSpot(world, player) {
  const slot = FORMATION[player.index];
  const home = player.team === 0;
  const attackDir = home ? 1 : -1;
  let fx = home ? slot.x : 1 - slot.x;
  let fy = slot.y;
  if (player.role !== 'gk') {
    const ballPullX = (world.ball.x / PITCH.width - 0.5) * 0.16;
    const ballPullY = (world.ball.y / PITCH.height - 0.5) * 0.12;
    fx += ballPullX;
    fy += ballPullY;
    const hasBall = world.ball.owner && world.ball.owner.team === player.team;
    if (hasBall && player.index >= 4) fx += 0.07 * attackDir; // wingers push up
    if (!hasBall && player.index <= 2) fx -= 0.04 * attackDir; // backs drop off
  }
  return { x: clamp(fx, 0.02, 0.98) * PITCH.width, y: clamp(fy, 0.06, 0.94) * PITCH.height };
}

export function createWorld(random) {
  const world = {
    random,
    players: [],
    ball: { x: PITCH.width / 2, y: PITCH.height / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, passTarget: null },
    score: [0, 0],
    clock: MATCH.durationSeconds,
    phase: PHASE_TITLE,
    phaseTimer: 0,
    paused: false,
    demo: false, // when true, the AI plays both sides (screenshot staging)
    controlled: null,
    shootCharge: 0,
    charging: false,
    crowd: 0.35,
    time: 0, // match seconds elapsed, all phases included
    ownerSince: 0, // world.time when the current owner took the ball
    banner: null, // { text, sub, team, until }
    stats: {
      shots: [0, 0],
      passes: [0, 0],
      completedPasses: [0, 0],
      tackles: [0, 0],
      possession: [0, 0],
    },
    message: '', // one-line hint shown under the scoreboard
    screenToPitch: null, // set by main.js: canvas px -> pitch coords
  };
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < TEAM_SIZE; i += 1) world.players.push(makePlayer(team, i));
  }
  resetPositions(world, 0);
  world.ball.owner = world.players[3]; // Foxes anchor takes the opening kickoff
  world.controlled = world.players[3];
  return world;
}

/** Everyone to their formation spots; the ball at the centre spot. */
export function resetPositions(world, kickingTeam) {
  for (const p of world.players) {
    const spot = formationSpot({ ...world, ball: { x: PITCH.width / 2, y: PITCH.height / 2, owner: null } }, p);
    p.x = spot.x;
    p.y = spot.y;
    p.vx = 0;
    p.vy = 0;
    p.faceX = p.team === 0 ? 1 : -1;
    p.faceY = 0;
    p.tackleCooldown = 0;
  }
  // The kicking team's anchor stands over the ball; the other side waits
  // outside the centre circle.
  const kicker = world.players.find((p) => p.team === kickingTeam && p.index === 3);
  kicker.x = PITCH.width / 2 - (kickingTeam === 0 ? 26 : -26);
  kicker.y = PITCH.height / 2;
  kicker.faceX = kickingTeam === 0 ? 1 : -1;
  world.ball.x = PITCH.width / 2;
  world.ball.y = PITCH.height / 2;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.owner = kicker;
  world.ball.lastTouch = kickingTeam;
  world.ball.passTarget = null;
  world.ownerSince = world.time;
  world.controlled = world.players.find((p) => p.team === HUMAN_TEAM && p.index === 3);
  world.shootCharge = 0;
  world.charging = false;
}

function setBanner(world, text, sub, team, kind = 'goal') {
  world.banner = { text, sub, team, kind };
}

function startKickoff(world, kickingTeam) {
  resetPositions(world, kickingTeam);
  world.phase = PHASE_KICKOFF;
  world.phaseTimer = MATCH.kickoffFreezeSeconds;
  world.message = kickingTeam === 0 ? 'Your kickoff — build the attack' : 'Sharks to kick off';
}

function startSetPiece(world, kind, team, atX, atY) {
  const taker = nearestPlayer(world.players, team, atX, atY, true);
  // Everyone else drifts back to shape; the taker stands over the ball.
  for (const p of world.players) {
    if (p === taker) continue;
    const spot = formationSpot(world, p);
    p.x = spot.x;
    p.y = spot.y;
    p.vx = 0;
    p.vy = 0;
  }
  taker.x = clamp(atX, 30, PITCH.width - 30);
  taker.y = clamp(atY, 30, PITCH.height - 30);
  taker.faceX = team === 0 ? 1 : -1;
  world.ball.x = taker.x + taker.faceX * (PLAYER.radius + BALL.radius);
  world.ball.y = taker.y;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.owner = taker;
  world.ball.lastTouch = team;
  world.ball.passTarget = null;
  world.ownerSince = world.time;
  world.phase = PHASE_SETPIECE;
  world.phaseTimer = MATCH.restartFreezeSeconds;
  world.message =
    kind === 'throw' ? 'Throw-in' : kind === 'corner' ? 'Corner' : 'Goal kick';
  if (team === HUMAN_TEAM) world.controlled = taker;
}

function onGoal(world, scoringTeam, audio) {
  world.score[scoringTeam] += 1;
  world.crowd = 1;
  const scorer = TEAMS[scoringTeam].name;
  setBanner(world, 'GOAL!', `${scorer} score — ${world.score[0]} : ${world.score[1]}`, scoringTeam);
  world.phase = PHASE_GOAL;
  world.phaseTimer = MATCH.goalCelebrateSeconds;
  world.message = '';
  if (audio) audio.goalCheer();
}

function onDeadBall(world, result, audio) {
  const ball = world.ball;
  if (result.kind === 'goal') {
    onGoal(world, result.team, audio);
    return;
  }
  if (result.kind === 'post') {
    world.crowd = Math.max(world.crowd, 0.7);
    if (audio) audio.post();
    return;
  }
  if (result.kind === 'throw') {
    const x = clamp(ball.x, 24, PITCH.width - 24);
    const y = ball.y < 0 ? 18 : PITCH.height - 18;
    startSetPiece(world, 'throw', result.team, x, y);
    return;
  }
  if (result.kind === 'corner') {
    const leftSide = ball.x < PITCH.width / 2;
    const x = leftSide ? 30 : PITCH.width - 30;
    const y = ball.y < PITCH.height / 2 ? 30 : PITCH.height - 30;
    startSetPiece(world, 'corner', result.team, x, y);
    return;
  }
  // Goal kick: a defender takes it from the edge of the box.
  const x = result.team === 0 ? 90 : PITCH.width - 90;
  startSetPiece(world, 'goalkick', result.team, x, PITCH.height / 2);
}

/** Pick the pass receiver: best aligned with `dir`, or toward `point`. */
function chooseReceiver(world, passer, dir, point) {
  let best = null;
  let bestScore = -Infinity;
  for (const p of world.players) {
    if (p.team !== passer.team || p === passer || p.role === 'gk') continue;
    const dx = p.x - passer.x;
    const dy = p.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 40) continue; // too close to be a pass
    let score = 0;
    if (point) {
      const dp = Math.hypot(p.x - point.x, p.y - point.y);
      score = 1000 - dp - dist * 0.2;
    } else if (dir) {
      const dot = (dx * dir.x + dy * dir.y) / dist;
      score = dot * 1000 - dist * 0.6;
    } else {
      score = -dist;
    }
    // Prefer a receiver in space over one marked tight.
    const nearestFoe = nearestPlayer(world.players, 1 - passer.team, p.x, p.y);
    const foeDist = nearestFoe ? Math.hypot(nearestFoe.x - p.x, nearestFoe.y - p.y) : 999;
    score += Math.min(foeDist, 120);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

export function doPass(world, passer, dir, point, audio) {
  const receiver = chooseReceiver(world, passer, dir, point);
  if (!receiver) return false;
  const leadX = receiver.x + receiver.vx * PLAYER.passLeadSeconds;
  const leadY = receiver.y + receiver.vy * PLAYER.passLeadSeconds;
  kickBall(world.ball, passer.x, passer.y, leadX, leadY, BALL.passSpeed, 0);
  world.ball.owner = null;
  world.ball.lastTouch = passer.team;
  world.ball.passTarget = receiver;
  world.stats.passes[passer.team] += 1;
  if (audio) audio.pass();
  return true;
}

export function doShoot(world, shooter, power, audio) {
  const goalX = shooter.team === 0 ? PITCH.width : 0;
  const aimY =
    PITCH.height / 2 + world.random.range(-1, 1) * PITCH.goalWidth * 0.42;
  const dist = Math.hypot(goalX - shooter.x, aimY - shooter.y);
  const staminaFactor = 0.65 + 0.35 * (shooter.stamina / 100);
  const speed = BALL.maxShotSpeed * (0.55 + 0.45 * power) * staminaFactor;
  // A driven shot rises — visibly, off the grass — but stays under the bar:
  // the lift peaks below the crossbar so the keeper can still reach it.
  const lift = 40 + 140 * power * (dist > 320 ? 1 : 0.5);
  kickBall(world.ball, shooter.x, shooter.y, goalX, aimY, speed, lift);
  world.ball.owner = null;
  world.ball.lastTouch = shooter.team;
  world.ball.passTarget = null;
  world.stats.shots[shooter.team] += 1;
  world.crowd = Math.max(world.crowd, 0.55);
  if (audio) audio.kick(power);
  return true;
}

export function doTackle(world, tackler, audio) {
  if (tackler.tackleCooldown > 0) return false;
  const owner = world.ball.owner;
  if (!owner || owner.team === tackler.team) return false;
  const d = Math.hypot(owner.x - tackler.x, owner.y - tackler.y);
  if (d > PLAYER.controlRadius + 12) return false;
  tackler.tackleCooldown = PLAYER.tackleCooldownSeconds;
  world.stats.tackles[tackler.team] += 1;
  const human = tackler.team === HUMAN_TEAM;
  const success = world.random.next() < (human ? 0.68 : 0.55);
  if (!success) return false;
  // Clean steal: the ball pops loose toward the tackler's facing side.
  const ball = world.ball;
  ball.owner = null;
  ball.vx = tackler.faceX * 120;
  ball.vy = tackler.faceY * 120;
  ball.x = tackler.x + tackler.faceX * (PLAYER.radius + BALL.radius);
  ball.y = tackler.y + tackler.faceY * (PLAYER.radius + BALL.radius);
  ball.lastTouch = tackler.team;
  if (audio) audio.kick(0.4);
  return true;
}

/** Who the human drives: nearest outfield Fox to the ball, with hysteresis
 *  so control does not flicker between two players every frame. */
function updateControlled(world) {
  if (world.demo) return;
  const ball = world.ball;
  const candidates = world.players.filter((p) => p.team === HUMAN_TEAM && p.role !== 'gk');
  let best = null;
  let bestD = Infinity;
  for (const p of candidates) {
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best) return;
  if (world.controlled && world.controlled.team === HUMAN_TEAM) {
    const currentD = Math.hypot(world.controlled.x - ball.x, world.controlled.y - ball.y);
    if (bestD > currentD - 30) return; // stay put unless clearly beaten
  }
  world.controlled = best;
}

function stepPlayers(world, dt, input, audio) {
  const ball = world.ball;
  for (const p of world.players) {
    p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    const isControlled = !world.demo && p === world.controlled;
    // A goalkeeper with the ball at his feet plays out like an outfielder
    // (pass upfield); otherwise he shuffles along his line.
    if (p.role === 'gk' && ball.owner !== p) {
      const target = keeperTarget(p, ball);
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const d = Math.hypot(dx, dy);
      const speed = d > 4 ? Math.min(GOALKEEPER.diveSpeed, d * 6) : 0;
      if (d > 4) movePlayer(p, (dx / d) * speed, (dy / d) * speed, dt);
      else movePlayer(p, 0, 0, dt);
      continue;
    }
    let move;
    let action = null;
    if (isControlled) {
      const vec = input.moveVector();
      const wantSprint = input.held('sprint') && p.stamina > 1 && (vec.x !== 0 || vec.y !== 0);
      p.sprinting = wantSprint;
      const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      move = { x: vec.x * speed, y: vec.y * speed };
      if (input.pressed('tackle')) action = 'tackle';
    } else {
      const decision = decideMovement(world, p);
      const wantSprint = decision.sprint && p.stamina > 1;
      p.sprinting = wantSprint;
      const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      move = { x: decision.x * speed, y: decision.y * speed };
      action = decideAction(world, p);
    }
    // Stamina: sprinting drains, everything else regens.
    if (p.sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrainPerSecond * dt);
    else p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegenPerSecond * dt);
    // A tired player cannot sprint: cap at walk speed.
    if (p.stamina <= 0) {
      const s = Math.hypot(move.x, move.y);
      if (s > PLAYER.walkSpeed) {
        move.x = (move.x / s) * PLAYER.walkSpeed;
        move.y = (move.y / s) * PLAYER.walkSpeed;
      }
    }
    // Carrying the ball costs pace: dribbling is slower than running free.
    if (ball.owner === p) {
      move.x *= 0.86;
      move.y *= 0.86;
    }
    movePlayer(p, move.x, move.y, dt);
    if (action === 'tackle') doTackle(world, p, audio);
    else if (action === 'pass') doPass(world, p, null, null, audio);
    else if (action === 'shoot') doShoot(world, p, 0.7 + world.random.next() * 0.3, audio);
  }
}

function stepBallAndPossession(world, dt, audio) {
  const ball = world.ball;
  if (ball.owner) {
    carryBall(ball, ball.owner);
    world.stats.possession[ball.owner.team] += dt;
    return;
  }
  const result = stepBall(ball, dt);
  if (result) {
    if (result.kind === 'post') {
      world.crowd = Math.max(world.crowd, 0.7);
      if (audio) audio.post();
      return;
    }
    onDeadBall(world, result, audio);
    return;
  }
  const trapper = tryTrapBall(ball, world.players);
  if (trapper) {
    const wasPass = ball.passTarget !== null;
    if (wasPass && trapper === ball.passTarget) {
      world.stats.completedPasses[trapper.team] += 1;
    }
    ball.owner = trapper;
    ball.lastTouch = trapper.team;
    ball.passTarget = null;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    world.ownerSince = world.time;
  }
}

/** Human-only actions: pass, charged shot, mouse pass, pause, mute. */
function stepHumanActions(world, input, audio) {
  if (world.demo || !world.controlled) return;
  const p = world.controlled;
  const hasBall = world.ball.owner === p;
  if (hasBall && input.pressed('pass')) {
    const point = world.screenToPitch && input.mouse.clicked
      ? world.screenToPitch(input.mouse.clickX, input.mouse.clickY)
      : null;
    const dir = point ? null : input.moveVector();
    const vec = dir && (dir.x !== 0 || dir.y !== 0) ? dir : { x: p.faceX, y: p.faceY };
    doPass(world, p, vec, point, audio);
    world.shootCharge = 0;
    world.charging = false;
    return;
  }
  if (hasBall) {
    if (input.held('shoot')) {
      world.charging = true;
      world.shootCharge = Math.min(1, world.shootCharge + 1 / 0.7);
    } else if (world.charging) {
      const power = Math.max(0.25, world.shootCharge);
      doShoot(world, p, power, audio);
      world.shootCharge = 0;
      world.charging = false;
    }
  } else {
    world.shootCharge = 0;
    world.charging = false;
  }
}

/** One fixed step of the match. `input` is the live keyboard/mouse (or a
 *  stub in demo mode); `audio` may be null. */
export function stepWorld(world, dt, input, audio) {
  world.time += dt;
  world.crowd = Math.max(0.3, world.crowd - dt * 0.04);
  // A goal banner lives only while the celebration phase runs; the
  // full-time banner stays up on the result screen.
  if (world.banner && world.banner.kind === 'goal' && world.phase !== PHASE_GOAL) {
    world.banner = null;
  }

  if (world.phase === PHASE_TITLE) {
    // Idle drift: players hold formation, ball sits at the centre spot.
    if (input.pressed('shoot') || input.pressed('pass') || input.mouse.clicked) {
      if (audio) audio.unlock();
      if (audio) audio.whistle(1);
      startKickoff(world, 0);
    }
    return;
  }
  if (world.phase === PHASE_FULLTIME) {
    if (input.pressed('restart') || input.pressed('shoot') || input.mouse.clicked) {
      world.score = [0, 0];
      world.clock = MATCH.durationSeconds;
      world.stats = { shots: [0, 0], passes: [0, 0], completedPasses: [0, 0], tackles: [0, 0], possession: [0, 0] };
      if (audio) audio.whistle(1);
      startKickoff(world, 0);
    }
    return;
  }
  if (world.paused) return;

  if (world.phase === PHASE_KICKOFF || world.phase === PHASE_SETPIECE) {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.phase = PHASE_PLAY;
      world.message = '';
      if (world.phase === PHASE_PLAY && world.ball.owner && world.ball.owner.team === HUMAN_TEAM) {
        world.controlled = world.ball.owner;
      }
    }
    return;
  }
  if (world.phase === PHASE_GOAL) {
    world.phaseTimer -= dt;
    // Players jog back; the scorer's team celebrates near the corner.
    if (world.phaseTimer <= 0) startKickoff(world, 1 - world.ball.lastTouch);
    return;
  }

  // PHASE_PLAY
  world.clock -= dt;
  if (world.clock <= 0) {
    world.clock = 0;
    world.phase = PHASE_FULLTIME;
    world.phaseTimer = 0;
    const [a, b] = world.score;
    setBanner(
      world,
      'FULL TIME',
      a === b ? `Dead level — ${a} : ${b}` : a > b ? `Foxes win ${a} : ${b}` : `Sharks win ${b} : ${a}`,
      a === b ? null : a > b ? 0 : 1,
      'fulltime',
    );
    if (audio) audio.whistle(3);
    return;
  }
  updateControlled(world);
  stepHumanActions(world, input, audio);
  stepPlayers(world, dt, input, audio);
  stepBallAndPossession(world, dt, audio);
}

export function startMatch(world) {
  world.score = [0, 0];
  world.clock = MATCH.durationSeconds;
  world.stats = { shots: [0, 0], passes: [0, 0], completedPasses: [0, 0], tackles: [0, 0], possession: [0, 0] };
  startKickoff(world, 0);
}

export { HUMAN_TEAM };
