// Harbor Cup — staged scenes for the screenshots. Each shot sets the world
// to one fixed, seeded moment of a match, then the page renders it: the
// title screen, a passage of play, a goal celebration, and the full-time
// board. The same seed always stages the same picture.
import { PITCH_W, PITCH_H } from './config.js';
import { mulberry32 } from './random.js';
import { createWorld, placeForKickoff } from './world.js';

function scatter(world, rng, spread) {
  // Nudge every outfielder off their formation spot so the scene reads as
  // a live match, not a team photo.
  for (const team of world.teams) {
    for (const p of team.players) {
      if (p.role === 'GK') continue;
      p.x += (rng() - 0.5) * spread;
      p.y += (rng() - 0.5) * spread;
      p.x = Math.max(20, Math.min(PITCH_W - 20, p.x));
      p.y = Math.max(20, Math.min(PITCH_H - 20, p.y));
    }
  }
}

function setScore(world, home, away, half, clock) {
  world.score = [home, away];
  world.half = half;
  world.clock = clock;
}

export function stageShot(name, seed) {
  const rng = mulberry32(seed);
  const world = createWorld('pro');
  world.phase = 'play';
  world.phaseTimer = 0;

  if (name === 'start') {
    world.phase = 'menu';
    placeForKickoff(world, 0);
    world.crowd = 0.35;
    return world;
  }

  if (name === 'play') {
    setScore(world, 1, 0, 1, 68);
    placeForKickoff(world, 0);
    scatter(world, rng, 260);
    // A pass travelling between two Blues, Reds closing in.
    const carrier = world.teams[0].players[3];
    const receiver = world.teams[0].players[4];
    carrier.x = 430; carrier.y = 300; carrier.face = 0.2;
    receiver.x = 640; receiver.y = 240; receiver.face = 0;
    world.ball.owner = null;
    world.ball.x = 520; world.ball.y = 276;
    world.ball.vx = 480; world.ball.vy = -70; world.ball.z = 0;
    world.ball.lastTouch = 0;
    const presser = world.teams[1].players[3];
    presser.x = 470; presser.y = 330; presser.face = Math.PI;
    const cover = world.teams[1].players[2];
    cover.x = 590; cover.y = 330;
    world.teams[0].players.forEach((p, i) => { p.controlled = i === 3; });
    world.controlled = 3;
    world.crowd = 0.55;
    return world;
  }

  if (name === 'goal') {
    setScore(world, 2, 1, 2, 45);
    placeForKickoff(world, 0);
    scatter(world, rng, 300);
    // The ball is in the right-hand net; the scorer wheels away.
    const scorer = world.teams[0].players[4];
    scorer.x = 880; scorer.y = 380; scorer.face = Math.PI;
    world.ball.owner = null;
    world.ball.x = PITCH_W - 14; world.ball.y = PITCH_H / 2 + 10;
    world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0;
    world.ball.lastTouch = 0;
    const gk = world.teams[1].players[0];
    gk.x = PITCH_W - 60; gk.y = PITCH_H / 2 + 70;
    world.crowd = 1;
    world.banner = { text: 'GOAL!', sub: 'Harbor Blues — 2 : 1', t: 0.4, dur: 999 };
    for (let i = 0; i < 70; i++) {
      world.particles.push({
        kind: 'confetti',
        x: PITCH_W - 60 + (rng() - 0.5) * 160,
        y: PITCH_H / 2 + (rng() - 0.5) * 120,
        z: 20 + rng() * 90,
        vx: 0, vy: 0, vz: 0,
        color: ['#2f6df6', '#ffffff', '#ffd23f'][(rng() * 3) | 0],
        life: 5, t: rng() * 0.9, size: 3 + rng() * 4,
      });
    }
    return world;
  }

  if (name === 'end') {
    setScore(world, 3, 2, 2, 90);
    world.phase = 'fulltime';
    world.stats = {
      shots: [14, 9], passes: [86, 71], tackles: [11, 13], saves: [4, 6],
    };
    world.possession = [104, 76];
    // No banner here: the full-time panel below carries the result.
    world.crowd = 0.8;
    return world;
  }

  // Unknown shot name: fall back to the menu.
  world.phase = 'menu';
  return world;
}
