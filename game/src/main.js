// Harbor Cup — entry point: the loop, the pause/mute keys, and the
// screenshot mode (?shot=start|play|goal|end&seed=N) the maker uses to
// capture the game's pictures. A shot renders its staged scene and raises
// window.__shotReady so the capture script knows the frame is final.
import { createWorld, updateWorld } from './world.js';
import { createInput } from './input.js';
import { renderWorld } from './render.js';
import { stageShot } from './shots.js';
import { unlockAudio, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

let world;
let shotFrames = 0;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', resize);

if (shotName) {
  // Screenshot mode: a fixed staged scene, advanced a few frames so the
  // ball, the particles and the crowd settle into the picture.
  world = stageShot(shotName, seed);
  document.title = `Harbor Cup — ${shotName}`;
} else {
  world = createWorld('pro');
}

// A read handle for play-testing (the autopilot script reads the match
// state through it); it changes nothing about the game.
window.__harbor = world;

let last = performance.now();
let time = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  time += dt;

  // Global keys, whatever the phase.
  if (input.wasPressed('KeyM')) {
    setMuted(!isMuted());
  }
  if (input.wasPressed('KeyP') && world.phase === 'play') {
    world.paused = !world.paused;
  }
  if (input.wasPressed('Enter') || input.wasPressed('Space') || input.mouseClicked) {
    unlockAudio();
  }

  if (shotName) {
    // Staged scenes do not run the match: advance the picture a little so
    // the pass travels and the confetti drifts, then flag it ready.
    shotFrames++;
    if (shotName === 'play' && shotFrames <= 10) {
      world.ball.x += world.ball.vx * 0.016;
      world.ball.y += world.ball.vy * 0.016;
    }
    if (shotName === 'goal') {
      for (const pt of world.particles) pt.t += 0.016;
    }
  } else if (!world.paused) {
    updateWorld(world, input, dt, null);
  }

  renderWorld(ctx, canvas, world, time);
  input.endFrame();

  if (shotName) {
    if (shotFrames >= 12) {
      window.__shotReady = true;
      return; // hold the final frame; the capture script takes it from here
    }
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
