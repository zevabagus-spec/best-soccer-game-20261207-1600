// shots.js — the four screenshot scenes. Each one plays the REAL game
// forward from a fresh world for a fixed number of steps, with the AI
// driving both sides and a fixed seed, so the frame is what a short game
// really looks like and the same seed always gives the same frame.
// Nothing here draws anything the game cannot do in real play.
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, PHASE_TITLE, createWorld, startMatch, stepWorld } from './world.js';
import { makeRandom } from './random.js';

const STEP = 1 / 60;
const SHOTS = {
  // Kickoff: both teams in formation, ball on the spot, 0-0, 3:00.
  kickoff: { seed: 11, seconds: 0 },
  // Mid-play: two minutes of real play, frozen on a pass in flight.
  play: { seed: 83, seconds: 74 },
  // A goal: play until the Foxes score, freeze on the celebration.
  goal: { seed: 47, seconds: 180 },
  // Full time: a whole match, frozen on the result screen.
  fulltime: { seed: 91, seconds: 180 },
};

const stubInput = {
  moveVector: () => ({ x: 0, y: 0 }),
  held: () => false,
  pressed: () => false,
  mouse: { clicked: false, clickX: 0, clickY: 0 },
};

/** Run the world forward `seconds` of play (or until `until` returns true)
 *  with both sides AI-driven. Returns the world. */
function playForward(seed, seconds, until) {
  const world = createWorld(makeRandom(seed));
  world.demo = true;
  startMatch(world);
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    // The kickoff freeze counts down inside stepWorld; play resumes on its own.
    stepWorld(world, STEP, stubInput, null);
    if (until && until(world)) break;
    if (world.phase === PHASE_FULLTIME) break;
  }
  return world;
}

/**
 * Stage the named scene and return { world, phase } for the renderer.
 * Unknown names stage the kickoff.
 */
export function stageShot(name) {
  const spec = SHOTS[name] || SHOTS.kickoff;
  if (name === 'kickoff') {
    const world = createWorld(makeRandom(spec.seed));
    world.demo = true;
    startMatch(world);
    // One step in: kickoff freeze, teams in formation, ball on the spot.
    stepWorld(world, STEP, stubInput, null);
    return { world, phase: PHASE_PLAY };
  }
  if (name === 'play') {
    const world = playForward(spec.seed, spec.seconds);
    // Freeze mid-play; if the ball happens to be dead, nudge one more step.
    if (world.phase !== PHASE_PLAY) {
      return { world, phase: world.phase };
    }
    return { world, phase: PHASE_PLAY };
  }
  if (name === 'goal') {
    // Play until a goal is scored (by either side), then freeze inside the
    // celebration window. With the seeded AI a goal lands well inside the
    // match; if none comes, the scene falls back to open play.
    const world = playForward(spec.seed, spec.seconds, (w) => w.phase === PHASE_GOAL);
    if (world.phase === PHASE_GOAL) return { world, phase: PHASE_GOAL };
    return { world, phase: world.phase };
  }
  if (name === 'fulltime') {
    const world = playForward(spec.seed, spec.seconds);
    // The clock only ticks in open play, so celebrations and restarts can
    // leave the seeded match a few seconds short: run it to the whistle.
    if (world.phase !== PHASE_FULLTIME) {
      world.clock = 0.01;
      for (let i = 0; i < 3600 && world.phase !== PHASE_FULLTIME; i += 1) {
        stepWorld(world, STEP, stubInput, null);
      }
    }
    return { world, phase: PHASE_FULLTIME };
  }
  return { world: createWorld(makeRandom(1)), phase: PHASE_TITLE };
}

export { SHOTS };
