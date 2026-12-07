// ai.js — decisions for every player the human is not driving: where to run
// and when to pass, shoot or tackle. Pure functions of the world state.
import { PITCH, PLAYER } from './config.js';
import { formationSpot } from './world.js';
import { nearestPlayer } from './physics.js';

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where this player wants to run, as a unit vector. `sprint` says whether
 *  the run is worth spending stamina on. */
export function decideMovement(world, player) {
  const ball = world.ball;
  const ownGoalX = player.team === 0 ? 0 : PITCH.width;
  const attackGoalX = player.team === 0 ? PITCH.width : 0;
  const attackDir = player.team === 0 ? 1 : -1;

  // A pass receiver runs to meet the ball instead of holding shape.
  if (ball.passTarget === player && !ball.owner) {
    const tx = ball.x + ball.vx * 0.22;
    const ty = ball.y + ball.vy * 0.22;
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) return { x: 0, y: 0, sprint: false };
    return { x: dx / d, y: dy / d, sprint: d > 120 };
  }

  // With the ball: dribble upfield, steering away from the nearest marker,
  // and cut inside when a defender blocks the direct lane.
  if (ball.owner === player) {
    const foe = nearestPlayer(world.players, 1 - player.team, player.x, player.y);
    let tx = attackGoalX;
    let ty = PITCH.height / 2 + (player.y < PITCH.height / 2 ? 60 : -60);
    if (foe && dist(player.x, player.y, foe.x, foe.y) < 90) {
      // Sidestep the marker instead of running straight into the tackle.
      const away = player.y < foe.y ? -1 : 1;
      ty = clamp(player.y + away * 130, 60, PITCH.height - 60);
      tx = player.x + attackDir * 120;
    }
    // Goalkeeper with the ball: walk it out, then look for the pass.
    if (player.role === 'gk') {
      tx = player.x + attackDir * 150;
      ty = PITCH.height / 2;
    }
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, sprint: false };
  }

  // Our team has the ball: find space — push up, spread wide, offer a lane.
  if (ball.owner && ball.owner.team === player.team) {
    const spot = formationSpot(world, player);
    const owner = ball.owner;
    let tx = spot.x;
    let ty = spot.y;
    // Wingers make runs in behind when the carrier is under pressure.
    if (player.index >= 4) {
      const foe = nearestPlayer(world.players, 1 - player.team, owner.x, owner.y);
      if (foe && dist(owner.x, owner.y, foe.x, foe.y) < 70) {
        tx = clamp(owner.x + attackDir * 190, 60, PITCH.width - 60);
        ty = player.index === 4 ? 110 : PITCH.height - 110;
      }
    }
    // The carrier's nearest teammate drifts closer as a safe outlet.
    const mates = world.players.filter((p) => p.team === player.team && p !== owner && p.role !== 'gk');
    const closest = mates.reduce((a, b) => (dist(a.x, a.y, owner.x, owner.y) < dist(b.x, b.y, owner.x, owner.y) ? a : b));
    if (closest === player) {
      tx = owner.x + attackDir * 110;
      ty = owner.y + (player.y < owner.y ? -70 : 70);
    }
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 12) return { x: 0, y: 0, sprint: false };
    return { x: dx / d, y: dy / d, sprint: d > 220 };
  }

  // They have the ball, or it is loose: press it.
  const carrier = ball.owner;
  const targetX = carrier ? carrier.x : ball.x;
  const targetY = carrier ? carrier.y : ball.y;
  const myDist = dist(player.x, player.y, targetX, targetY);
  const mates = world.players.filter((p) => p.team === player.team && p.role !== 'gk' && p !== player);
  const closestMate = mates.reduce(
    (best, p) => (dist(p.x, p.y, targetX, targetY) < dist(best.x, best.y, targetX, targetY) ? p : best),
    player,
  );
  if (closestMate === player) {
    // Nearest outfielder presses the carrier; sprint when the ball is loose
    // and far away so the press arrives in time.
    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, sprint: !carrier && d > 200 };
  }
  // Everyone else: hold the shape, shifted toward the ball, and cut the
  // passing lane between the carrier and the goal.
  const spot = formationSpot(world, player);
  const laneX = (targetX + ownGoalX) / 2;
  const laneY = (targetY + PITCH.height / 2) / 2;
  const tx = spot.x * 0.6 + laneX * 0.4;
  const ty = spot.y * 0.6 + laneY * 0.4;
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 10) return { x: 0, y: 0, sprint: false };
  return { x: dx / d, y: dy / d, sprint: false };
}

/** What this player does with the ball, or to win it back. Returns
 *  'pass' | 'shoot' | 'tackle' | null. Called once per step. */
export function decideAction(world, player) {
  const ball = world.ball;
  if (ball.owner === player) {
    const attackGoalX = player.team === 0 ? PITCH.width : 0;
    const goalDist = Math.hypot(attackGoalX - player.x, PITCH.height / 2 - player.y);
    const foe = nearestPlayer(world.players, 1 - player.team, player.x, player.y);
    const pressure = foe ? dist(player.x, player.y, foe.x, foe.y) : 999;
    // Settle first: a player who just received the ball dribbles before
    // deciding, so the game is build-up, not pinball.
    if (world.time - world.ownerSince < 0.4) return null;
    // Shoot when in range and the lane is open; closer means likelier, and
    // a striker with a yard of space close in shoots even under pressure.
    if (goalDist < 300) {
      const chance =
        goalDist < 170 && pressure > 30 ? 0.03 : goalDist < 240 && pressure > 40 ? 0.015 : pressure > 55 ? 0.008 : 0;
      if (chance > 0 && world.random.next() < chance) return 'shoot';
    }
    // Pass when pressed, or occasionally to keep the move flowing.
    if (pressure < 55 || world.random.next() < 0.002) return 'pass';
    // Goalkeeper with the ball: play out after a beat, never dribble far.
    if (player.role === 'gk') return 'pass';
    return null;
  }
  // Off the ball: tackle when right on top of the carrier.
  if (ball.owner && ball.owner.team !== player.team) {
    const d = dist(player.x, player.y, ball.owner.x, ball.owner.y);
    if (d < PLAYER.controlRadius + 10) return 'tackle';
  }
  return null;
}
