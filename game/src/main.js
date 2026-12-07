// main.js — wires the match together: the canvas, the input, the sounds,
// the fixed-step loop, and the ?shot= scenes the screenshots are taken from.
// Run with any static server over game/; no network request is ever made.
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { createWorld, stepWorld } from './world.js';
import { makeRandom } from './random.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput();
input.attach(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : (Date.now() % 2147483647);

let world;
let frozen = false;

if (shotName) {
  // Screenshot mode: stage the scene from the real game, draw one frame,
  // and hold it — the frame is a render of the game's own code.
  const staged = stageShot(shotName);
  world = staged.world;
  frozen = true;
} else {
  world = createWorld(makeRandom(seed));
}
world.screenToPitch = (x, y) => renderer.toPitch(x, y);

function announce() {
  if (!status) return;
  const names = ['Solar Foxes', 'Tide Sharks'];
  status.textContent =
    `${names[0]} ${world.score[0]}, ${names[1]} ${world.score[1]}. ` +
    `Clock ${Math.max(0, Math.ceil(world.clock))} seconds. ` +
    (world.phase === 'fulltime' ? 'Full time.' : world.phase === 'title' ? 'Press Enter to kick off.' : 'Match in progress.');
}

const STEP = 1 / 60;
let last = performance.now();
let accumulator = 0;
let lastAnnounce = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!frozen) {
    accumulator += dt;
    while (accumulator >= STEP) {
      // Pause and mute are handled here so the world never sees them as play.
      if (input.pressed('pause') && world.phase !== 'title' && world.phase !== 'fulltime') {
        world.paused = !world.paused;
      }
      if (input.pressed('mute')) audio.toggleMute();
      if (!world.paused) stepWorld(world, STEP, input, audio);
      input.consumePresses();
      accumulator -= STEP;
    }
    // Crowd bed follows the match's excitement.
    audio.crowd(world.crowd);
    if (now - lastAnnounce > 1000) {
      lastAnnounce = now;
      announce();
    }
  }
  renderer.render(world, dt);
  requestAnimationFrame(frame);
}

// First gesture unlocks audio (browsers require one); clicks also drive the
// title screen and the click-to-pass.
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });

requestAnimationFrame(frame);
