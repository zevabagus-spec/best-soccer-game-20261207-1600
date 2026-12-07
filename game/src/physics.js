// physics.js — the ball, the players' bodies, goals and dead balls.
// Everything here is pure step logic: no drawing, no input, no sound.
import { BALL, GOALKEEPER, PITCH, PLAYER } from './config.js';

export const GOAL_TOP = PITCH.height / 2 - PITCH.goalWidth / 2;
export const GOAL_BOTTOM = PITCH.height / 2 + PITCH.goalWidth / 2;
export const CROSSBAR_Z = 42; // a shot higher than this sails over the bar

/** Posts are circles at the mouth corners; the ball bounces off them. */
export const POSTS = [
  { x: 0, y: GOAL_TOP },
  { x: 0, y: GOAL_BOTTOM },
  { x: PITCH.width, y: GOAL_TOP },
  { x: PITCH.width, y: GOAL_BOTTOM },
];

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function length(x, y) {
  return Math.hypot(x, y);
}

/**
 * Move one player toward a desired velocity with acceleration, and clamp the
 * player inside the pitch (goalkeepers may step a little behind their line
 * into the goal mouth, everyone else stays on the grass).
 */
export function movePlayer(player, wantVx, wantVy, dt) {
  const speed = length(wantVx, wantVy);
  if (speed > 0) {
    const ax = (wantVx / speed) * PLAYER.accel;
    const ay = (wantVy / speed) * PLAYER.accel;
    player.vx += ax * dt;
    player.vy += ay * dt;
    const now = length(player.vx, player.vy);
    if (now > speed) {
      player.vx = (player.vx / now) * speed;
      player.vy = (player.vy / now) * speed;
    }
  } else {
    // Decelerate to a stop when no input: strong damping, no sliding.
    const now = length(player.vx, player.vy);
    const decel = PLAYER.accel * dt;
    if (now <= decel) {
      player.vx = 0;
      player.vy = 0;
    } else {
      player.vx = (player.vx / now) * (now - decel);
      player.vy = (player.vy / now) * (now - decel);
    }
  }
  player.x = clamp(player.x + player.vx * dt, PLAYER.radius, PITCH.width - PLAYER.radius);
  player.y = clamp(player.y + player.vy * dt, PLAYER.radius, PITCH.height - PLAYER.radius);
  if (length(player.vx, player.vy) > 20) {
    player.faceX = player.vx / length(player.vx, player.vy);
    player.faceY = player.vy / length(player.vx, player.vy);
  }
}

/**
 * Step a loose ball: roll with friction, rise and fall on z, bounce off the
 * posts, and report what happened at the boundaries.
 * Returns null, or { kind: 'goal', team } | { kind: 'throw', team } |
 * { kind: 'corner', team } | { kind: 'goalkick', team } | { kind: 'post' }.
 * `team` is the side that takes the restart (for a goal, the side that scored).
 */
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0) {
    ball.vz -= 520 * dt; // gravity on the fake height axis
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 60) ball.vz = -ball.vz * 0.45;
      else ball.vz = 0;
    }
  } else {
    ball.z = 0;
    ball.vz = 0;
  }
  const retain = Math.pow(BALL.friction, dt);
  ball.vx *= retain;
  ball.vy *= retain;
  if (length(ball.vx, ball.vy) < BALL.stopSpeed && ball.z === 0) {
    ball.vx = 0;
    ball.vy = 0;
  }

  // Posts: a rising ball can clear them; a low one bounces.
  for (const post of POSTS) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const d = length(dx, dy);
    const minD = BALL.radius + 5;
    if (d < minD && d > 0.001 && ball.z < CROSSBAR_Z) {
      const nx = dx / d;
      const ny = dy / d;
      const into = ball.vx * nx + ball.vy * ny;
      if (into < 0) {
        ball.vx -= 2 * into * nx;
        ball.vy -= 2 * into * ny;
        ball.vx *= BALL.postBounce;
        ball.vy *= BALL.postBounce;
      }
      ball.x = post.x + nx * minD;
      ball.y = post.y + ny * minD;
      return { kind: 'post' };
    }
  }

  const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM;
  if (ball.x < -BALL.radius) {
    if (inMouth && ball.z < CROSSBAR_Z) return { kind: 'goal', team: 1 };
    // Left goal belongs to team 0: attacker (team 1) touched last → corner
    // for team 1, otherwise a goal kick for team 0.
    return ball.lastTouch === 1
      ? { kind: 'corner', team: 1 }
      : { kind: 'goalkick', team: 0 };
  }
  if (ball.x > PITCH.width + BALL.radius) {
    if (inMouth && ball.z < CROSSBAR_Z) return { kind: 'goal', team: 0 };
    // Right goal belongs to team 1: attacker (team 0) touched last → corner
    // for team 0, otherwise a goal kick for team 1.
    return ball.lastTouch === 0
      ? { kind: 'corner', team: 0 }
      : { kind: 'goalkick', team: 1 };
  }
  if (ball.y < -BALL.radius) {
    return { kind: 'throw', team: 1 - ball.lastTouch };
  }
  if (ball.y > PITCH.height + BALL.radius) {
    return { kind: 'throw', team: 1 - ball.lastTouch };
  }
  return null;
}

/** Keep an owned ball glued to its owner's feet, in the facing direction. */
export function carryBall(ball, owner) {
  ball.x = owner.x + owner.faceX * (PLAYER.radius + BALL.radius - 2);
  ball.y = owner.y + owner.faceY * (PLAYER.radius + BALL.radius - 2);
  ball.z = 0;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
  ball.vz = 0;
}

/**
 * Launch the ball from `from` toward a point, with speed and optional lift.
 * Returns the velocity the ball leaves with.
 */
export function kickBall(ball, fromX, fromY, toX, toY, speed, lift = 0) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const d = length(dx, dy) || 1;
  ball.x = fromX + (dx / d) * (PLAYER.radius + BALL.radius);
  ball.y = fromY + (dy / d) * (PLAYER.radius + BALL.radius);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = lift;
  ball.z = 0;
}

/** The nearest player of `team` to a point, optionally skipping goalkeepers. */
export function nearestPlayer(players, team, x, y, skipGk = false) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    if (p.team !== team) continue;
    if (skipGk && p.role === 'gk') continue;
    const d = length(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * Try to give the loose ball to a player standing on it. The NEAREST player
 * in range wins the trap (first-in-list would hand every 50/50 ball to the
 * same side). A ball in the air above knee height cannot be trapped by an
 * outfielder; a diving keeper reaches up to the crossbar.
 */
export function tryTrapBall(ball, players) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const maxZ = p.role === 'gk' ? CROSSBAR_Z : 14;
    if (ball.z > maxZ) continue;
    const d = length(p.x - ball.x, p.y - ball.y);
    if (d < PLAYER.controlRadius && d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Goalkeeper positioning: shuffle along the line tracking the ball's y — and
 *  dive at a driven shot: when a loose ball is flying at the keeper's goal,
 *  move to where it will cross the line. */
export function keeperTarget(keeper, ball) {
  const ownGoalX = keeper.team === 0 ? 14 : PITCH.width - 14;
  const shift = clamp(ball.y, GOAL_TOP + 30, GOAL_BOTTOM - 30);
  const depth = clamp(ball.x, 0, PITCH.width);
  const pull = keeper.team === 0 ? depth / PITCH.width : 1 - depth / PITCH.width;
  let targetY = shift;
  let targetX = ownGoalX + (keeper.team === 0 ? 1 : -1) * GOALKEEPER.roam * (0.25 + 0.75 * pull);
  if (!ball.owner) {
    const speed = Math.hypot(ball.vx, ball.vy);
    const towardGoal = keeper.team === 0 ? ball.vx < 0 : ball.vx > 0;
    if (speed > 260 && towardGoal && ball.z < CROSSBAR_Z) {
      // Time for the ball to reach the goal line, and where it will be.
      const distToLine = keeper.team === 0 ? ball.x - ownGoalX : ownGoalX - ball.x;
      if (distToLine > 0 && distToLine < 300) {
        const t = distToLine / Math.abs(ball.vx);
        targetY = clamp(ball.y + ball.vy * t, GOAL_TOP + 8, GOAL_BOTTOM - 8);
        targetX = ownGoalX;
      }
    }
  }
  return { x: targetX, y: targetY };
}
