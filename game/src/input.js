// Striker's Cup — keyboard + mouse input. Produces one input frame per tick:
// { mx, my, pass, shoot, sprint } plus edge-triggered actions the glue reads.
import { CANVAS } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mx: 0,
    my: 0,
    pass: false,
    shoot: false,
    sprint: false,
    clicked: null, // { x, y } pitch coords of the latest click, consumed by main
    pressed: new Set(), // edge-triggered keys, consumed by main
  };

  function pitchFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * sx - CANVAS.ox,
      y: (e.clientY - rect.top) * sy - CANVAS.oy,
    };
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    state.pressed.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('mousedown', (e) => {
    state.clicked = pitchFromEvent(e);
  });

  function poll() {
    let mx = 0;
    let my = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    state.mx = mx;
    state.my = my;
    state.pass = keys.has('KeyX');
    state.shoot = keys.has('Space');
    state.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    return state;
  }

  return { state, poll };
}
