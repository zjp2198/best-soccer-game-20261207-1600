// Harbor Cup — keyboard and mouse input.
// Keyboard drives the controlled player; the mouse switches control and
// presses the menu buttons. Keys are tracked by code, so WASD and arrows
// both work, and the game never depends on a keyboard layout.
export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered: cleared once per frame
  let mouseX = 0;
  let mouseY = 0;
  let mouseClicked = false;
  let mouseDown = false;

  function keyCode(e) {
    return e.code;
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) pressed.add(keyCode(e));
    keys.add(keyCode(e));
  });
  window.addEventListener('keyup', (e) => keys.delete(keyCode(e)));
  window.addEventListener('blur', () => keys.clear());

  function updateMouse(e) {
    const rect = canvas.getBoundingClientRect();
    mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
    mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
  }
  canvas.addEventListener('mousemove', updateMouse);
  canvas.addEventListener('mousedown', (e) => {
    updateMouse(e);
    mouseDown = true;
    mouseClicked = true;
  });
  window.addEventListener('mouseup', () => { mouseDown = false; });

  // Movement vector from keys, normalized. Positive y is down the screen.
  function moveVector() {
    let x = 0;
    let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  function wasPressed(code) {
    return pressed.has(code);
  }

  function endFrame() {
    pressed.clear();
    mouseClicked = false;
  }

  return {
    get mouseX() { return mouseX; },
    get mouseY() { return mouseY; },
    get mouseClicked() { return mouseClicked; },
    get mouseDown() { return mouseDown; },
    get sprint() { return keys.has('ShiftLeft') || keys.has('ShiftRight'); },
    moveVector,
    wasPressed,
    endFrame,
  };
}
