// input.js — keyboard + mouse state, edge-triggered presses included.
// Arrow keys and Space are prevented from scrolling the page.
import { KEYS } from './config.js';

const KEY_TO_ACTION = {};
for (const [action, codes] of Object.entries(KEYS)) {
  for (const code of codes) KEY_TO_ACTION[code] = action;
}

export function createInput() {
  const held = new Set();
  const pressed = new Set(); // cleared once per frame by consumePresses()
  const mouse = { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 };

  function onKeyDown(event) {
    if (KEY_TO_ACTION[event.code] !== undefined) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    pressed.add(event.code);
  }
  function onKeyUp(event) {
    held.delete(event.code);
  }
  function onMouseMove(event) {
    const rect = event.target.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  }
  function onMouseDown(event) {
    const rect = event.target.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.clicked = true;
    mouse.clickX = mouse.x;
    mouse.clickY = mouse.y;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => held.clear());

  return {
    mouse,
    attach(canvas) {
      canvas.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mousedown', onMouseDown);
    },
    /** Is any key of this action held down right now? */
    held(action) {
      return KEYS[action].some((code) => held.has(code));
    },
    /** Was any key of this action pressed since the last consume? */
    pressed(action) {
      return KEYS[action].some((code) => pressed.has(code));
    },
    /** Movement vector from held keys, normalised (0,0) when idle. */
    moveVector() {
      let x = 0;
      let y = 0;
      if (this.held('left')) x -= 1;
      if (this.held('right')) x += 1;
      if (this.held('up')) y -= 1;
      if (this.held('down')) y += 1;
      if (x !== 0 && y !== 0) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      return { x, y };
    },
    /** Clear edge presses and the mouse click flag; call once per frame. */
    consumePresses() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
