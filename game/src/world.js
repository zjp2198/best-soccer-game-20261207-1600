// Harbor Cup — the match itself: teams, ball physics, the AI that plays
// the other side, restarts, the clock and the crowd's mood. The renderer
// only draws this state; it never decides anything.
import {
  PITCH_W, PITCH_H, GOAL_MOUTH, GOAL_DEPTH, POST_R, PLAYER_R, BALL_R,
  HALF_SECONDS, MATCH_HALVES, JOG_SPEED, SPRINT_SPEED, AI_SPEED, ACCEL,
  BALL_FRICTION, BALL_STOP, PASS_SPEED, SHOT_SPEED, SHOT_SPEED_MAX,
  DRIBBLE_GAP, STAMINA_MAX, STAMINA_DRAIN, STAMINA_REGEN, STAMINA_SLOW,
  TACKLE_RANGE, TACKLE_COOLDOWN, STEAL_RANGE, KICK_COOLDOWN,
  HOME, AWAY, DIFFICULTY,
} from './config.js';
import { clamp, lerp, dist2, angleTo, mulberry32 } from './random.js';
import {
  playKick, playPass, playBounce, playCheer, playGroan, playWhistle,
} from './audio.js';

const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];
// Formation anchors, as fractions of the pitch, for a team attacking right.
const SPOTS = [
  { x: 0.06, y: 0.5 }, // keeper
  { x: 0.28, y: 0.22 }, // left back
  { x: 0.28, y: 0.78 }, // right back
  { x: 0.48, y: 0.5 }, // midfield
  { x: 0.68, y: 0.5 }, // striker
];

function makePlayer(team, index) {
  return {
    team,
    index,
    role: ROLES[index],
    x: 0, y: 0, vx: 0, vy: 0,
    face: team === 0 ? 0 : Math.PI, // radians; 0 faces right
    stamina: STAMINA_MAX,
    kickCd: 0,
    tackleCd: 0,
    tackleAnim: 0,
    aiTimer: Math.random() * 0.4,
    aiTarget: null, // {x, y} the AI is running toward
    aiPassAt: 0,
    aiShootAt: 0,
    controlled: false,
    sprinting: false,
  };
}

export function createWorld(difficultyKey = 'pro') {
  const diff = DIFFICULTY[difficultyKey] ?? DIFFICULTY.pro;
  const world = {
    difficulty: difficultyKey,
    diff,
    phase: 'menu', // menu | countdown | play | goal | restart | halftime | fulltime
    phaseTimer: 0,
    half: 1,
    clock: 0, // seconds elapsed in the current half
    score: [0, 0],
    teams: [
      { ...HOME, players: [0, 1, 2, 3, 4].map((i) => makePlayer(0, i)), attackDir: 1 },
      { ...AWAY, players: [0, 1, 2, 3, 4].map((i) => makePlayer(1, i)), attackDir: -1 },
    ],
    ball: { x: PITCH_W / 2, y: PITCH_H / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0 },
    controlled: 4, // index into the home team; the striker starts on the ball
    possession: [0, 0], // seconds each team has held the ball
    stats: {
      shots: [0, 0], passes: [0, 0], tackles: [0, 0], saves: [0, 0],
    },
    crowd: 0.25, // excitement 0..1; the stands bounce with it
    crowdSeed: mulberry32(20261207),
    particles: [], // confetti + grass kicks
    banner: null, // {text, sub, t, dur}
    lastEvent: null, // 'goal' | 'save' | 'post' | 'out' | null, read by the renderer
    scorer: null,
    muted: false,
    paused: false,
  };
  placeForKickoff(world, 0);
  return world;
}

function teamGoalX(world, team) {
  // The x of the goal a team attacks.
  return world.teams[team].attackDir > 0 ? PITCH_W : 0;
}
function teamOwnGoalX(world, team) {
  return world.teams[team].attackDir > 0 ? 0 : PITCH_W;
}

function spotFor(world, team, index) {
  const s = SPOTS[index];
  const dir = world.teams[team].attackDir;
  const x = dir > 0 ? s.x * PITCH_W : (1 - s.x) * PITCH_W;
  return { x, y: s.y * PITCH_H };
}

export function placeForKickoff(world, kickingTeam) {
  for (let t = 0; t < 2; t++) {
    world.teams[t].players.forEach((p, i) => {
      const s = spotFor(world, t, i);
      p.x = s.x;
      p.y = s.y;
      p.vx = 0;
      p.vy = 0;
      p.stamina = STAMINA_MAX;
      p.face = world.teams[t].attackDir > 0 ? 0 : Math.PI;
    });
  }
  // The kicking team's striker takes the ball at the centre spot.
  const kicker = world.teams[kickingTeam].players[4];
  kicker.x = PITCH_W / 2 - 26 * world.teams[kickingTeam].attackDir;
  kicker.y = PITCH_H / 2;
  kicker.face = world.teams[kickingTeam].attackDir > 0 ? 0 : Math.PI;
  const b = world.ball;
  b.x = PITCH_W / 2;
  b.y = PITCH_H / 2;
  b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.owner = kicker;
  b.lastTouch = kickingTeam;
  world.controlled = 4;
  world.teams[0].players.forEach((p, i) => { p.controlled = i === 4; });
  world.teams[1].players.forEach((p) => { p.controlled = false; });
}

function showBanner(world, text, sub, dur = 2.2) {
  world.banner = { text, sub, t: 0, dur };
}

function burstConfetti(world, x, y, colors, n = 90) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 120 + Math.random() * 320;
    world.particles.push({
      kind: 'confetti', x, y, z: 30 + Math.random() * 60,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, vz: 60 + Math.random() * 160,
      color: colors[(Math.random() * colors.length) | 0],
      life: 1.4 + Math.random() * 0.8, t: 0, size: 3 + Math.random() * 4,
    });
  }
}

function kickGrass(world, x, y) {
  for (let i = 0; i < 5; i++) {
    world.particles.push({
      kind: 'grass', x, y, z: 0,
      vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 60, vz: 40 + Math.random() * 70,
      color: i % 2 ? '#7ec850' : '#5da83c', life: 0.5, t: 0, size: 2 + Math.random() * 2,
    });
  }
}

function releaseBall(world) {
  world.ball.owner = null;
}

function kickBall(world, player, tx, ty, speed, height = 0) {
  const b = world.ball;
  const ang = angleTo(player.x, player.y, tx, ty);
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.vz = height;
  b.x = player.x + Math.cos(ang) * (PLAYER_R + BALL_R + 2);
  b.y = player.y + Math.sin(ang) * (PLAYER_R + BALL_R + 2);
  b.z = 0;
  b.owner = null;
  b.lastTouch = player.team;
  player.kickCd = KICK_COOLDOWN;
  player.face = ang;
  playKick(Math.min(1, speed / SHOT_SPEED_MAX));
  kickGrass(world, b.x, b.y);
}

function nearestTeammate(world, player, dirX, dirY) {
  // Best pass option: ahead of the carrier, open, and roughly in the
  // direction the player is pointing (or the input direction).
  let best = null;
  let bestScore = -Infinity;
  for (const mate of world.teams[player.team].players) {
    if (mate === player) continue;
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 30) continue;
    const align = (dx * dirX + dy * dirY) / (d || 1);
    if (align < -0.25) continue; // never pass backwards past the carrier
    let openness = 0;
    for (const foe of world.teams[1 - player.team].players) {
      openness += Math.hypot(foe.x - mate.x, foe.y - mate.y);
    }
    const forward = (mate.x - PITCH_W / 2) * world.teams[player.team].attackDir;
    const score = align * 2 + openness / 400 + forward / 500 - d / 900;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function tryPass(world, player, dirX, dirY) {
  if (world.ball.owner !== player || player.kickCd > 0) return false;
  const target = nearestTeammate(world, player, dirX, dirY);
  if (!target) return false;
  // Lead the receiver slightly along their run.
  const lead = 0.25;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const d = Math.hypot(tx - player.x, ty - player.y);
  const speed = clamp(PASS_SPEED * (0.8 + d / 700), PASS_SPEED * 0.8, PASS_SPEED * 1.35);
  kickBall(world, player, tx, ty, speed, 0);
  world.stats.passes[player.team]++;
  playPass();
  return true;
}

function tryShoot(world, player, power = 1) {
  if (world.ball.owner !== player || player.kickCd > 0) return false;
  const goalX = teamGoalX(world, player.team);
  const cy = PITCH_H / 2;
  // Aim inside the mouth, away from the keeper, with a little error.
  const keeper = world.teams[1 - player.team].players[0];
  const keeperSide = keeper.y > cy ? -1 : 1;
  const aimY = cy + keeperSide * (GOAL_MOUTH / 2 - 24) * (0.55 + Math.random() * 0.45);
  const d = Math.hypot(goalX - player.x, aimY - player.y);
  // A long shot is a hopeful one: it loses pace and drifts wide.
  const far = clamp((d - 300) / 500, 0, 1);
  const aimErr = (Math.random() - 0.5) * far * 130;
  const speed = lerp(SHOT_SPEED, SHOT_SPEED_MAX, clamp(power, 0, 1))
    * (player.stamina < 25 ? 0.88 : 1) * (1 - far * 0.18);
  const height = 150 + Math.random() * 120; // the shot rises; its shadow stays on the turf
  kickBall(world, player, goalX, aimY + aimErr, speed, height);
  world.stats.shots[player.team]++;
  return true;
}

function tryTackle(world, player) {
  if (player.tackleCd > 0 || player.tackleAnim > 0) return;
  const carrier = world.ball.owner;
  if (!carrier || carrier.team === player.team) return;
  const d = Math.hypot(carrier.x - player.x, carrier.y - player.y);
  if (d > TACKLE_RANGE + 14) return;
  player.tackleCd = TACKLE_COOLDOWN;
  player.tackleAnim = 0.28;
  const ang = angleTo(player.x, player.y, carrier.x, carrier.y);
  player.vx += Math.cos(ang) * 420;
  player.vy += Math.sin(ang) * 420;
  if (d <= TACKLE_RANGE) {
    // Won the ball: it pops loose in front of the tackler.
    releaseBall(world);
    const b = world.ball;
    b.vx = Math.cos(ang) * 190;
    b.vy = Math.sin(ang) * 190;
    b.vz = 60;
    b.lastTouch = player.team;
    world.stats.tackles[player.team]++;
    playBounce();
  }
}

// --- the controlled player -------------------------------------------------

function updateControlled(world, input, dt) {
  const me = world.teams[0].players[world.controlled];
  if (!me) return;
  const mv = input.moveVector();
  const wantSprint = input.sprint && me.stamina > 1 && (mv.x !== 0 || mv.y !== 0);
  me.sprinting = wantSprint;
  const target = (wantSprint ? SPRINT_SPEED : JOG_SPEED) * (me.stamina <= 0 ? STAMINA_SLOW : 1);
  if (mv.x !== 0 || mv.y !== 0) {
    me.face = Math.atan2(mv.y, mv.x);
  }
  movePlayer(world, me, mv.x, mv.y, target, dt);
  if (world.ball.owner === me) {
    if (input.wasPressed('KeyX') || input.wasPressed('KeyK')) {
      const dir = mv.x !== 0 || mv.y !== 0 ? mv : { x: Math.cos(me.face), y: Math.sin(me.face) };
      tryPass(world, me, dir.x, dir.y);
    }
    if (input.wasPressed('Space') || input.wasPressed('KeyZ') || input.wasPressed('KeyJ')) {
      tryShoot(world, me, 0.85);
    }
  } else if (input.wasPressed('KeyX') || input.wasPressed('KeyK')) {
    tryTackle(world, me);
  }
  // Mouse: click a teammate to take control of them.
  if (input.mouseClicked) {
    const pt = screenToPitch(world, input.mouseX, input.mouseY);
    if (pt) {
      let best = null;
      let bestD = 40 * 40;
      for (const mate of world.teams[0].players) {
        const d = dist2(pt.x, pt.y, mate.x, mate.y);
        if (d < bestD) { bestD = d; best = mate; }
      }
      if (best) {
        world.teams[0].players.forEach((p) => { p.controlled = false; });
        best.controlled = true;
        world.controlled = best.index;
        playBounce();
      }
    }
  }
}

function movePlayer(world, p, dx, dy, speed, dt) {
  const len = Math.hypot(dx, dy);
  if (len < 0.01) {
    // Friction: ease to a stop.
    p.vx *= Math.max(0, 1 - 8 * dt);
    p.vy *= Math.max(0, 1 - 8 * dt);
  } else {
    const nx = dx / len;
    const ny = dy / len;
    p.vx += (nx * speed - p.vx) * Math.min(1, ACCEL * dt / speed);
    p.vy += (ny * speed - p.vy) * Math.min(1, ACCEL * dt / speed);
  }
  p.x = clamp(p.x + p.vx * dt, PLAYER_R, PITCH_W - PLAYER_R);
  p.y = clamp(p.y + p.vy * dt, PLAYER_R, PITCH_H - PLAYER_R);
}

// --- AI ---------------------------------------------------------------------

function aiThink(world, p, dt) {
  p.aiTimer -= dt;
  const team = world.teams[p.team];
  const foeTeam = world.teams[1 - p.team];
  const b = world.ball;
  const carrier = b.owner;
  const myGoalX = teamOwnGoalX(world, p.team);
  const theirGoalX = teamGoalX(world, p.team);
  const anchor = spotFor(world, p.team, p.index);
  const diff = world.diff;

  if (p.role === 'GK') {
    // The keeper shadows the ball along their line and dives at shots.
    const lineX = myGoalX + (team.attackDir > 0 ? 26 : -26);
    const targetY = clamp(b.y, PITCH_H / 2 - GOAL_MOUTH / 2 + 10, PITCH_H / 2 + GOAL_MOUTH / 2 - 10);
    const ballComing = !carrier && Math.abs(b.vx) > 420
      && ((team.attackDir > 0 && b.vx < 0) || (team.attackDir < 0 && b.vx > 0));
    if (ballComing && Math.abs(b.x - myGoalX) < 420) {
      // Dive: race the ball's line.
      const t = clamp((b.x - lineX) / (b.vx || 1), 0, 1);
      const iy = b.y + b.vy * t;
      return { x: lineX, y: clamp(iy, PITCH_H / 2 - GOAL_MOUTH / 2, PITCH_H / 2 + GOAL_MOUTH / 2), speed: SPRINT_SPEED * 1.15 };
    }
    if (!carrier && Math.hypot(b.x - p.x, b.y - p.y) < 90 && Math.abs(b.x - myGoalX) < 130) {
      return { x: b.x, y: b.y, speed: JOG_SPEED }; // smother a loose ball
    }
    return { x: lineX, y: targetY, speed: JOG_SPEED * 0.8 };
  }

  if (carrier && carrier.team === p.team) {
    // We have the ball.
    if (carrier === p) {
      // Dribble upfield, away from the nearest presser.
      let tx = theirGoalX;
      let ty = PITCH_H / 2;
      let nearest = null;
      let nd = Infinity;
      for (const foe of foeTeam.players) {
        const d = Math.hypot(foe.x - p.x, foe.y - p.y);
        if (d < nd) { nd = d; nearest = foe; }
      }
      if (nearest && nd < 90) {
        const away = angleTo(nearest.x, nearest.y, p.x, p.y);
        tx = p.x + Math.cos(away) * 160 + team.attackDir * 120;
        ty = clamp(p.y + Math.sin(away) * 160, 60, PITCH_H - 60);
      } else {
        tx = p.x + team.attackDir * 200;
        ty = p.y + (Math.random() - 0.5) * 40;
      }
      // Decide: shoot in range, pass when pressed, dribble otherwise.
      const goalD = Math.hypot(theirGoalX - p.x, PITCH_H / 2 - p.y);
      if (p.aiTimer <= 0) {
        p.aiTimer = 0.28 / diff.aiReact;
        if (goalD < 320 && Math.random() < 0.5 * diff.aiReact) {
          tryShoot(world, p, 0.8 + Math.random() * 0.2);
        } else if (nearest && nd < 70 && Math.random() < 0.75) {
          const dir = { x: team.attackDir, y: 0 };
          tryPass(world, p, dir.x, dir.y);
        }
      }
      return { x: clamp(tx, 40, PITCH_W - 40), y: clamp(ty, 40, PITCH_H - 40), speed: JOG_SPEED * 0.95 };
    }
    // Off the ball: push up, offer a lane, drift into space ahead.
    const ahead = carrier.x + team.attackDir * 170;
    const laneY = clamp(anchor.y + (b.y - PITCH_H / 2) * 0.35, 60, PITCH_H - 60);
    return { x: clamp(anchor.x * 0.6 + ahead * 0.4, 40, PITCH_W - 40), y: laneY, speed: JOG_SPEED * 0.9 };
  }

  if (carrier && carrier.team !== p.team) {
    // Defending: the nearest outfielder presses, the next covers the lane.
    const pressers = [...team.players].filter((q) => q.role !== 'GK')
      .sort((a, c) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(c.x - carrier.x, c.y - carrier.y));
    const rank = pressers.indexOf(p);
    if (rank === 0) {
      if (p.aiTimer <= 0) {
        p.aiTimer = 0.5 / diff.aiReact;
        const d = Math.hypot(carrier.x - p.x, carrier.y - p.y);
        if (d < TACKLE_RANGE + 6 && Math.random() < 0.8 * diff.aiReact) tryTackle(world, p);
      }
      const lead = 0.12;
      return { x: carrier.x + carrier.vx * lead, y: carrier.y + carrier.vy * lead, speed: AI_SPEED * diff.aiSpeed * diff.press };
    }
    if (rank === 1) {
      // Cover between the carrier and our goal.
      const gx = myGoalX;
      return { x: lerp(carrier.x, gx, 0.45), y: lerp(carrier.y, PITCH_H / 2, 0.45), speed: JOG_SPEED };
    }
    // The rest fall back to a shifted formation.
    const shift = (b.x - PITCH_W / 2) * 0.3;
    return {
      x: clamp(anchor.x + shift * team.attackDir, 40, PITCH_W - 40),
      y: clamp(anchor.y + (b.y - PITCH_H / 2) * 0.4, 40, PITCH_H - 40),
      speed: JOG_SPEED * 0.85,
    };
  }

  // Loose ball: the nearest player on each side chases it.
  const mine = [...team.players].filter((q) => q.role !== 'GK')
    .sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y));
  if (mine[0] === p) {
    const t = 0.15;
    return { x: b.x + b.vx * t, y: b.y + b.vy * t, speed: SPRINT_SPEED * 0.95 * diff.aiSpeed };
  }
  return { x: anchor.x, y: anchor.y, speed: JOG_SPEED * 0.8 };
}

function updateAIPlayer(world, p, dt) {
  if (p.role === 'GK' && world.ball.owner === p) {
    // The keeper distributes after a beat instead of holding the ball.
    p.aiTimer -= dt;
    if (p.aiTimer <= 0) {
      p.aiTimer = 1;
      const dir = { x: world.teams[p.team].attackDir, y: 0 };
      tryPass(world, p, dir.x, dir.y);
    }
    return;
  }
  const t = aiThink(world, p, dt);
  if (!t) return;
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d > 6) {
    p.face = Math.atan2(dy, dx);
    movePlayer(world, p, dx / d, dy / d, t.speed, dt);
  } else {
    movePlayer(world, p, 0, 0, 0, dt);
  }
}

// --- ball -------------------------------------------------------------------

function updateBall(world, dt) {
  const b = world.ball;
  if (b.owner) {
    const o = b.owner;
    const ang = o.face;
    const speed = Math.hypot(o.vx, o.vy);
    const gap = DRIBBLE_GAP + Math.min(10, speed * 0.02);
    b.x = o.x + Math.cos(ang) * gap;
    b.y = o.y + Math.sin(ang) * gap;
    b.z = 0;
    b.vx = 0; b.vy = 0; b.vz = 0;
    return;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.z > 0 || b.vz !== 0) {
    b.z += b.vz * dt;
    b.vz -= 900 * dt; // gravity on the rising shot
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 120) playBounce();
      b.vz = -b.vz * 0.35;
      if (Math.abs(b.vz) < 60) b.vz = 0;
    }
  }
  const drag = Math.max(0, 1 - BALL_FRICTION * dt);
  b.vx *= drag;
  b.vy *= drag;
  if (Math.hypot(b.vx, b.vy) < BALL_STOP && b.z === 0) {
    b.vx = 0; b.vy = 0;
  }
  // Posts: the ball bounces off them.
  for (const gx of [0, PITCH_W]) {
    for (const py of [PITCH_H / 2 - GOAL_MOUTH / 2, PITCH_H / 2 + GOAL_MOUTH / 2]) {
      const d = Math.hypot(b.x - gx, b.y - py);
      if (d < BALL_R + POST_R && d > 0.01) {
        const nx = (b.x - gx) / d;
        const ny = (b.y - py) / d;
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
          b.vx *= 0.7; b.vy *= 0.7;
          world.lastEvent = 'post';
          playBounce();
        }
        b.x = gx + nx * (BALL_R + POST_R);
        b.y = py + ny * (BALL_R + POST_R);
      }
    }
  }
}

function checkBallPickup(world) {
  const b = world.ball;
  if (b.owner || b.z > 26) return;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 430) return; // too hot to trap; the keeper may still smother it
  let best = null;
  let bestD = STEAL_RANGE * STEAL_RANGE;
  for (let t = 0; t < 2; t++) {
    for (const p of world.teams[t].players) {
      if (p.tackleAnim > 0) continue;
      const d = dist2(b.x, b.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
  }
  if (best) {
    b.owner = best;
    b.lastTouch = best.team;
    b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
    if (best.team === 0) {
      // The human takes control of whoever trapped it.
      world.teams[0].players.forEach((p) => { p.controlled = false; });
      best.controlled = true;
      world.controlled = best.index;
    }
  }
}

function checkKeeperSave(world) {
  // A hard shot the keeper gets a glove to: parried wide, not trapped.
  const b = world.ball;
  if (b.owner || b.z > 45) return;
  if (Math.hypot(b.vx, b.vy) < 430) return;
  for (let t = 0; t < 2; t++) {
    const gk = world.teams[t].players[0];
    if (Math.hypot(b.x - gk.x, b.y - gk.y) > 36) continue;
    b.vx = -b.vx * 0.45 + (Math.random() - 0.5) * 120;
    b.vy = -b.vy * 0.45 + (b.y > PITCH_H / 2 ? 170 : -170);
    b.vz = 140;
    b.lastTouch = t;
    world.stats.saves[t]++;
    world.lastEvent = 'save';
    world.crowd = Math.max(0.2, world.crowd - 0.15);
    playGroan();
    return;
  }
}

function ballOutOfBounds(world) {
  const b = world.ball;
  if (b.owner) return null;
  const inMouth = Math.abs(b.y - PITCH_H / 2) < GOAL_MOUTH / 2;
  if (b.x < -GOAL_DEPTH - 10 || b.x > PITCH_W + GOAL_DEPTH + 10) return null;
  if (b.x <= 0 || b.x >= PITCH_W) {
    if (inMouth && b.z < 60) return 'goal';
    return 'goalLine';
  }
  if (b.y <= 0 || b.y >= PITCH_H) return 'touchline';
  return null;
}

function restartAfterOut(world, kind) {
  const b = world.ball;
  let team;
  let x;
  let y;
  let label;
  if (kind === 'touchline') {
    // Throw-in to the team that did not touch it last.
    team = 1 - b.lastTouch;
    x = clamp(b.x, 60, PITCH_W - 60);
    y = b.y <= 0 ? 26 : PITCH_H - 26;
    label = 'Throw-in';
  } else {
    const attacking = b.lastTouch;
    const goalX = teamGoalX(world, attacking);
    const crossedRight = b.x >= PITCH_W;
    const attackingSide = (goalX === PITCH_W) === crossedRight;
    if (attackingSide) {
      // Corner for the attacking team.
      team = attacking;
      x = crossedRight ? PITCH_W - 40 : 40;
      y = b.y < PITCH_H / 2 ? 40 : PITCH_H - 40;
      label = 'Corner';
    } else {
      // Goal kick for the defending team, taken from near its own goal.
      team = 1 - attacking;
      x = teamOwnGoalX(world, team) === 0 ? 90 : PITCH_W - 90;
      y = PITCH_H / 2;
      label = 'Goal kick';
    }
  }
  const taker = nearestOutfielder(world, team, x, y);
  taker.x = x;
  taker.y = y;
  b.x = x;
  b.y = y;
  b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.owner = taker;
  b.lastTouch = team;
  if (team === 0) {
    world.teams[0].players.forEach((p) => { p.controlled = false; });
    taker.controlled = true;
    world.controlled = taker.index;
  }
  world.lastEvent = 'out';
  showBanner(world, label, team === 0 ? 'Harbor Blues ball' : 'Ember Reds ball', 1.4);
  world.phase = 'restart';
  world.phaseTimer = 0.9;
}

function nearestOutfielder(world, team, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.teams[team].players) {
    if (p.role === 'GK') continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function onGoal(world, scoringTeam) {
  const b = world.ball;
  world.score[scoringTeam]++;
  world.scorer = scoringTeam;
  world.lastEvent = 'goal';
  world.crowd = 1;
  const colors = scoringTeam === 0 ? ['#2f6df6', '#ffffff', '#ffd23f'] : ['#e5484d', '#ffffff', '#ffd23f'];
  burstConfetti(world, b.x, b.y, colors, 110);
  showBanner(world, 'GOAL!', `${world.teams[scoringTeam].name} — ${world.score[0]} : ${world.score[1]}`, 2.6);
  playCheer(true);
  world.phase = 'goal';
  world.phaseTimer = 2.6;
}

// --- clock & phases -----------------------------------------------------------

function clockText(world) {
  // 180 real seconds stand for a 90-minute match: each real second is
  // half a match minute (30 match seconds).
  const total = (world.half - 1) * HALF_SECONDS + world.clock;
  const shown = Math.floor(total * 30);
  const m = Math.floor(shown / 60);
  const s = shown % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getClockText(world) {
  return clockText(world);
}

function endHalf(world) {
  if (world.half < MATCH_HALVES) {
    world.half = 2;
    world.clock = 0;
    // Swap ends: each team now attacks the other goal.
    for (const t of world.teams) t.attackDir *= -1;
    placeForKickoff(world, 1);
    showBanner(world, 'SECOND HALF', 'Ends swapped — Harbor Blues attack left', 2.2);
    playWhistle('half');
    world.phase = 'halftime';
    world.phaseTimer = 2.2;
  } else {
    world.phase = 'fulltime';
    world.phaseTimer = 0;
    const [h, a] = world.score;
    const result = h > a ? 'HARBOR BLUES WIN!' : a > h ? 'EMBER REDS WIN!' : 'IT ENDS LEVEL!';
    showBanner(world, 'FULL TIME', `${result}  ${h} : ${a}`, 999);
    playWhistle('full');
    if (h > a) playCheer(true);
  }
}

// --- per-frame update ---------------------------------------------------------

export function updateWorld(world, input, dt, view) {
  world.view = view; // {scale, ox, oy} for screen->pitch mapping
  if (world.banner) {
    world.banner.t += dt;
    if (world.banner.t >= world.banner.dur) world.banner = null;
  }
  world.crowd = Math.max(0.2, world.crowd - dt * 0.12);
  for (const pt of world.particles) pt.t += dt;
  world.particles = world.particles.filter((pt) => pt.t < pt.life);
  for (const team of world.teams) {
    for (const p of team.players) {
      p.kickCd = Math.max(0, p.kickCd - dt);
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      p.tackleAnim = Math.max(0, p.tackleAnim - dt);
    }
  }

  if (world.phase === 'menu') {
    idleDrift(world, dt);
    if (input.wasPressed('Enter') || input.wasPressed('Space')) {
      startMatch(world);
    }
    if (input.mouseClicked) {
      const btn = menuButtonAt(world, input.mouseX, input.mouseY);
      if (btn) {
        if (btn.kind === 'diff') world.difficulty = btn.key;
        if (btn.kind === 'start') startMatch(world);
      }
    }
    return;
  }

  if (world.phase === 'fulltime') {
    idleDrift(world, dt);
    if (input.wasPressed('Enter') || input.wasPressed('Space') || input.mouseClicked) {
      // A click anywhere (or Enter) starts a fresh match.
      if (input.wasPressed('Enter') || input.wasPressed('Space') || input.mouseClicked) {
        restartMatch(world);
      }
    }
    return;
  }

  if (world.phase === 'countdown' || world.phase === 'goal' || world.phase === 'restart' || world.phase === 'halftime') {
    world.phaseTimer -= dt;
    idleDrift(world, dt);
    if (world.phaseTimer <= 0) {
      if (world.phase === 'goal') {
        placeForKickoff(world, 1 - world.scorer);
        world.phase = 'countdown';
        world.phaseTimer = 1.0;
        showBanner(world, 'KICK OFF', '', 1.0);
      } else {
        world.phase = 'play';
      }
    }
    return;
  }

  // phase === 'play'
  world.clock += dt;
  if (world.ball.owner) {
    world.possession[world.ball.owner.team] += dt;
  }
  updateControlled(world, input, dt);
  for (let t = 0; t < 2; t++) {
    for (const p of world.teams[t].players) {
      if (t === 0 && p.controlled) continue;
      updateAIPlayer(world, p, dt);
    }
  }
  // Stamina: sprinting drains, everything else recovers.
  for (const team of world.teams) {
    for (const p of team.players) {
      const sprinting = p.sprinting || Math.hypot(p.vx, p.vy) > JOG_SPEED + 20;
      p.stamina = clamp(p.stamina + (sprinting ? -STAMINA_DRAIN : STAMINA_REGEN) * dt, 0, STAMINA_MAX);
      p.sprinting = false;
    }
  }
  updateBall(world, dt);
  checkBallPickup(world);
  checkKeeperSave(world);
  const out = ballOutOfBounds(world);
  if (out === 'goal') {
    const scoringTeam = world.ball.x <= 0 ? (world.teams[0].attackDir < 0 ? 0 : 1) : (world.teams[0].attackDir > 0 ? 0 : 1);
    onGoal(world, scoringTeam);
  } else if (out) {
    restartAfterOut(world, out);
  } else if (world.clock >= HALF_SECONDS) {
    endHalf(world);
  }
}

function idleDrift(world, dt) {
  // On the menu and between phases the players hold their shape and the
  // ball sits still; the crowd still breathes.
  for (const team of world.teams) {
    for (const p of team.players) {
      const s = spotFor(world, p.team, p.index);
      p.x = lerp(p.x, s.x, Math.min(1, dt * 2));
      p.y = lerp(p.y, s.y, Math.min(1, dt * 2));
    }
  }
}

function startMatch(world) {
  world.diff = DIFFICULTY[world.difficulty] ?? DIFFICULTY.pro;
  world.score = [0, 0];
  world.half = 1;
  world.clock = 0;
  world.possession = [0, 0];
  world.stats = { shots: [0, 0], passes: [0, 0], tackles: [0, 0], saves: [0, 0] };
  world.particles = [];
  world.crowd = 0.4;
  for (const t of world.teams) t.attackDir = t === world.teams[0] ? 1 : -1;
  placeForKickoff(world, 0);
  world.phase = 'countdown';
  world.phaseTimer = 1.2;
  showBanner(world, 'KICK OFF', 'Harbor Blues to start', 1.2);
  playWhistle('kickoff');
}

function restartMatch(world) {
  startMatch(world);
}

function menuButtonAt(world, mx, my) {
  const v = world.view;
  if (!v) return null;
  // Buttons are laid out by the renderer in screen space; this mirrors it.
  const cx = v.w / 2;
  const y0 = v.h * 0.62;
  const bw = 150;
  const bh = 44;
  const keys = ['amateur', 'pro', 'legend'];
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * (bw + 16) - bw / 2;
    if (mx >= x && mx <= x + bw && my >= y0 && my <= y0 + bh) {
      return { kind: 'diff', key: keys[i] };
    }
  }
  const sy = y0 + 70;
  if (mx >= cx - 110 && mx <= cx + 110 && my >= sy && my <= sy + 52) {
    return { kind: 'start' };
  }
  return null;
}

// Screen (canvas CSS pixels) -> pitch coordinates, using the view the
// renderer stored on the world each frame.
export function screenToPitch(world, mx, my) {
  const v = world.view;
  if (!v) return null;
  const x = (mx - v.ox) / v.scale;
  const y = (my - v.oy) / v.scale;
  if (x < 0 || x > PITCH_W || y < 0 || y > PITCH_H) return null;
  return { x, y };
}
