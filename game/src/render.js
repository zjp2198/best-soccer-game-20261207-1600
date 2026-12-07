// Harbor Cup — everything the eye sees: the pitch and its markings, the
// goals and nets, the players and the ball (with its shadow, so a rising
// shot reads), the crowd that bounces when a goal goes in, the scoreboard,
// the menus and the banners. It only draws world state, never changes it.
import {
  PITCH_W, PITCH_H, GOAL_MOUTH, GOAL_DEPTH, POST_R, PLAYER_R, BALL_R,
  TEAM_SIZE, STAMINA_MAX, DIFFICULTY,
} from './config.js';
import { clamp, mulberry32 } from './random.js';
import { getClockText } from './world.js';

let crowdDots = null;

function buildCrowd() {
  if (crowdDots) return crowdDots;
  const rng = mulberry32(770031);
  crowdDots = [];
  const band = 58;
  for (let i = 0; i < 720; i++) {
    // A dot in the stands ring around the pitch (not on the pitch itself).
    const side = (rng() * 4) | 0;
    let x;
    let y;
    if (side === 0) { x = -band + rng() * (PITCH_W + band * 2); y = -band + rng() * band; }
    else if (side === 1) { x = -band + rng() * (PITCH_W + band * 2); y = PITCH_H + rng() * band; }
    else if (side === 2) { x = -band + rng() * band; y = rng() * PITCH_H; }
    else { x = PITCH_W + rng() * band; y = rng() * PITCH_H; }
    const pick = rng();
    const color = pick < 0.18 ? '#2f6df6' : pick < 0.36 ? '#e5484d' : pick < 0.44 ? '#ffd23f'
      : pick < 0.52 ? '#ffffff' : pick < 0.72 ? '#3a3f4a' : pick < 0.86 ? '#c9a06a' : '#7a4a35';
    crowdDots.push({ x, y, color, r: 2.4 + rng() * 2.2, phase: rng() * Math.PI * 2 });
  }
  return crowdDots;
}

function computeView(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const scale = Math.min(w / (PITCH_W + 200), h / (PITCH_H + 190));
  const ox = (w - PITCH_W * scale) / 2;
  const oy = (h - PITCH_H * scale) / 2 + 34;
  return { scale, ox, oy, w, h };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx, v, time) {
  const { scale: s, ox, oy } = v;
  // Mowing stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#3f9e4d' : '#379245';
    ctx.fillRect(ox + (i * PITCH_W) / 10 * s, oy, (PITCH_W / 10) * s + 1, PITCH_H * s);
  }
  // Touchlines and markings.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = Math.max(1.5, 2.5 * s);
  ctx.strokeRect(ox, oy, PITCH_W * s, PITCH_H * s);
  ctx.beginPath();
  ctx.moveTo(ox + (PITCH_W / 2) * s, oy);
  ctx.lineTo(ox + (PITCH_W / 2) * s, oy + PITCH_H * s);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + (PITCH_W / 2) * s, oy + (PITCH_H / 2) * s, 68 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(ox + (PITCH_W / 2) * s, oy + (PITCH_H / 2) * s, 3.5 * s, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes, arcs, corner arcs, both ends.
  for (const dir of [1, -1]) {
    const gx = dir > 0 ? ox : ox + PITCH_W * s;
    const sign = dir > 0 ? 1 : -1;
    ctx.strokeRect(gx, oy + (PITCH_H / 2 - 150) * s, sign * 150 * s, 300 * s);
    ctx.strokeRect(gx, oy + (PITCH_H / 2 - 75) * s, sign * 60 * s, 150 * s);
    ctx.beginPath();
    ctx.arc(gx + sign * 110 * s, oy + (PITCH_H / 2) * s, 3.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + sign * 110 * s, oy + (PITCH_H / 2) * s, 80 * s, dir > 0 ? -Math.PI / 3.2 : Math.PI - Math.PI / 3.2, dir > 0 ? Math.PI / 3.2 : Math.PI + Math.PI / 3.2);
    ctx.stroke();
  }
  for (const [cx, cy] of [[0, 0], [PITCH_W, 0], [0, PITCH_H], [PITCH_W, PITCH_H]]) {
    ctx.beginPath();
    ctx.arc(ox + cx * s, oy + cy * s, 14 * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  void time;
}

function drawGoal(ctx, v, side) {
  // side: -1 goal at x=0 (left), +1 at x=PITCH_W (right).
  const { scale: s, ox, oy } = v;
  const gx = side < 0 ? ox : ox + PITCH_W * s;
  const top = oy + (PITCH_H / 2 - GOAL_MOUTH / 2) * s;
  const bottom = oy + (PITCH_H / 2 + GOAL_MOUTH / 2) * s;
  const depth = GOAL_DEPTH * s;
  const nx = side < 0 ? gx - depth : gx + depth;
  // Net: faint grid behind the line.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(Math.min(gx, nx), top, Math.abs(nx - gx), bottom - top);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const x = gx + ((nx - gx) * i) / 5;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
  }
  for (let i = 1; i < 6; i++) {
    const y = top + ((bottom - top) * i) / 6;
    ctx.beginPath(); ctx.moveTo(Math.min(gx, nx), y); ctx.lineTo(Math.max(gx, nx), y); ctx.stroke();
  }
  // Frame: two posts and the crossbar.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, POST_R * s);
  ctx.beginPath();
  ctx.moveTo(gx, top); ctx.lineTo(nx, top);
  ctx.moveTo(gx, bottom); ctx.lineTo(nx, bottom);
  ctx.moveTo(gx, top); ctx.lineTo(gx, bottom);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const py of [top, bottom]) {
    ctx.beginPath();
    ctx.arc(gx, py, POST_R * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCrowd(ctx, v, world, time) {
  const { scale: s, ox, oy } = v;
  const dots = buildCrowd();
  const exc = world.crowd;
  for (const d of dots) {
    const bounce = exc > 0.45 ? Math.abs(Math.sin(time * 7 + d.phase)) * exc * 9 : Math.sin(time * 1.5 + d.phase) * 1.2;
    ctx.fillStyle = d.color;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(ox + d.x * s, oy + (d.y - bounce) * s, Math.max(1.2, d.r * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Advertising boards tight against the pitch, top and bottom.
  ctx.fillStyle = '#0e2a18';
  ctx.fillRect(ox - 66 * s, oy - 12 * s, (PITCH_W + 132) * s, 9 * s);
  ctx.fillRect(ox - 66 * s, oy + PITCH_H * s + 3 * s, (PITCH_W + 132) * s, 9 * s);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold ${Math.max(10, 11 * s)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('HARBOR CUP  •  MAKE.FUN  •  STREET STRIKERS', ox + (PITCH_W / 2) * s, oy - 17 * s);
}

function drawPlayer(ctx, v, world, p, time) {
  const { scale: s, ox, oy } = v;
  const team = world.teams[p.team];
  const x = ox + p.x * s;
  const y = oy + p.y * s;
  const r = PLAYER_R * s;
  const isKeeper = p.role === 'GK';
  const shirt = isKeeper ? (p.team === 0 ? '#f5c518' : '#37b24d') : team.shirt;
  const shirtDark = isKeeper ? (p.team === 0 ? '#c9a010' : '#2a8a3a') : team.shirtDark;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.85, r * 0.95, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring + arrow.
  if (p.controlled && world.phase === 'play') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 5, 0, Math.PI * 2);
    ctx.stroke();
    const bob = Math.sin(time * 5) * 3;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x, y - r - 16 + bob);
    ctx.lineTo(x - 7, y - r - 26 + bob);
    ctx.lineTo(x + 7, y - r - 26 + bob);
    ctx.closePath();
    ctx.fill();
  }
  // Tackle lunge stretches the body toward the facing.
  const stretch = p.tackleAnim > 0 ? 1.25 : 1;
  const fx = Math.cos(p.face);
  const fy = Math.sin(p.face);
  // Body: shirt circle with a darker band.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(x, y, r * stretch, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shirtDark;
  ctx.beginPath();
  ctx.arc(x, y, r * stretch, 0, Math.PI);
  ctx.fill();
  // Shorts.
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.arc(x + fx * r * 0.4, y + fy * r * 0.4 + r * 0.35, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Head.
  ctx.fillStyle = team.skin[p.index] || '#f2c89b';
  ctx.beginPath();
  ctx.arc(x - fx * r * 0.15, y - fy * r * 0.15 - r * 0.25, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  // Shirt number, readable at a glance.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(8, 11 * s)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.index + 1), x, y + r * 0.1);
  ctx.textBaseline = 'alphabetic';
  // Stamina arc under the controlled player.
  if (p.controlled && world.phase === 'play') {
    const w = 44 * s;
    const frac = p.stamina / STAMINA_MAX;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x - w / 2, y + r + 8, w, 5);
    ctx.fillStyle = frac > 0.4 ? '#7CFC66' : frac > 0.2 ? '#ffd23f' : '#ff5a4d';
    ctx.fillRect(x - w / 2, y + r + 8, w * frac, 5);
  }
}

function drawBall(ctx, v, world) {
  const { scale: s, ox, oy } = v;
  const b = world.ball;
  const gx = ox + b.x * s;
  const gy = oy + b.y * s;
  const lift = b.z * s * 0.9;
  // Shadow stays on the turf and shrinks as the ball rises.
  const shScale = clamp(1 - b.z / 320, 0.45, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(gx, gy + BALL_R * s * 0.5, BALL_R * s * shScale, BALL_R * s * 0.4 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  const r = BALL_R * s;
  const by = gy - lift;
  // Ball: white with black patches, plus a motion hint when it flies.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 260 && !b.owner) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx - (b.vx / speed) * r * 3.2, by - (b.vy / speed) * r * 3.2);
    ctx.lineTo(gx - (b.vx / speed) * r * 1.2, by - (b.vy / speed) * r * 1.2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(gx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1c22';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#1c1c22';
  ctx.beginPath();
  ctx.arc(gx, by, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    ctx.beginPath();
    ctx.arc(gx + Math.cos(a) * r * 0.72, by + Math.sin(a) * r * 0.72, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles(ctx, v, world) {
  const { scale: s, ox, oy } = v;
  for (const pt of world.particles) {
    const a = 1 - pt.t / pt.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    const lift = pt.z * s * 0.9;
    ctx.fillRect(ox + pt.x * s - pt.size / 2, oy + pt.y * s - lift - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, v, world) {
  const { scale: s } = v;
  const w = 430 * s;
  const h = 46 * s;
  const x = (v.w - w) / 2;
  const y = 6;
  ctx.fillStyle = 'rgba(10,16,12,0.88)';
  roundRect(ctx, x, y, w, h, 8 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const home = world.teams[0];
  const away = world.teams[1];
  ctx.font = `bold ${Math.max(13, 20 * s)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  const cy = y + h / 2;
  ctx.fillText(`${home.short}  ${world.score[0]} — ${world.score[1]}  ${away.short}`, x + w / 2 - 52 * s, cy);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `bold ${Math.max(12, 18 * s)}px monospace, sans-serif`;
  ctx.fillText(getClockText(world), x + w - 52 * s, cy);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `${Math.max(9, 11 * s)}px sans-serif`;
  const phaseLabel = world.phase === 'play' ? `H${world.half}`
    : world.phase === 'halftime' ? 'HT'
    : world.phase === 'fulltime' ? 'FT'
    : world.phase === 'menu' ? 'MENU' : `H${world.half}`;
  ctx.fillText(phaseLabel, x + 34 * s, cy);
  ctx.textBaseline = 'alphabetic';
  // Hint line under the board, only while playing.
  if (world.phase === 'play') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `${Math.max(10, 12 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows move  •  X pass / tackle  •  SPACE shoot  •  SHIFT sprint  •  click a teammate to switch  •  P pause  •  M mute', v.w / 2, y + h + 16);
  }
}

function drawBanner(ctx, v, world) {
  const b = world.banner;
  if (!b) return;
  const fadeIn = clamp(b.t / 0.15, 0, 1);
  const fadeOut = b.dur > 10 ? 1 : clamp((b.dur - b.t) / 0.4, 0, 1);
  const a = Math.min(fadeIn, fadeOut);
  ctx.globalAlpha = a;
  const cx = v.w / 2;
  const cy = v.h * 0.42;
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.max(34, 72 * v.scale)}px sans-serif`;
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(b.text, cx, cy);
  ctx.fillStyle = b.text === 'GOAL!' ? '#ffd23f' : '#ffffff';
  ctx.fillText(b.text, cx, cy);
  if (b.sub) {
    ctx.font = `bold ${Math.max(14, 22 * v.scale)}px sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeText(b.sub, cx, cy + 34 * v.scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, cx, cy + 34 * v.scale);
  }
  ctx.globalAlpha = 1;
}

function drawMenu(ctx, v, world) {
  ctx.fillStyle = 'rgba(6,12,8,0.62)';
  ctx.fillRect(0, 0, v.w, v.h);
  const cx = v.w / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 ${Math.max(40, 84 * v.scale)}px sans-serif`;
  ctx.fillText('HARBOR CUP', cx, v.h * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(16, 26 * v.scale)}px sans-serif`;
  ctx.fillText('Street Strikers Soccer — 5-a-side, you are the Harbor Blues', cx, v.h * 0.3 + 40 * v.scale);
  ctx.font = `${Math.max(12, 16 * v.scale)}px sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText('Out-pass the press, pick your moment, and beat the Ember Reds.', cx, v.h * 0.3 + 68 * v.scale);
  ctx.fillText('First to the final whistle wins. Two 45-minute halves, played in three real minutes.', cx, v.h * 0.3 + 92 * v.scale);
  // Difficulty buttons (positions mirrored by world.menuButtonAt).
  const y0 = v.h * 0.62;
  const bw = 150;
  const bh = 44;
  const keys = ['amateur', 'pro', 'legend'];
  keys.forEach((key, i) => {
    const x = cx + (i - 1) * (bw + 16) - bw / 2;
    const selected = world.difficulty === key;
    ctx.fillStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.14)';
    roundRect(ctx, x, y0, bw, bh, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = selected ? '#1c1c22' : '#ffffff';
    ctx.font = `bold ${Math.max(12, 16 * v.scale)}px sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(DIFFICULTY[key].label, x + bw / 2, y0 + bh / 2);
    ctx.textBaseline = 'alphabetic';
  });
  // Start button.
  const sy = y0 + 70;
  ctx.fillStyle = '#2f6df6';
  roundRect(ctx, cx - 110, sy, 220, 52, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(15, 20 * v.scale)}px sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText('KICK OFF  ▶', cx, sy + 26);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `${Math.max(11, 13 * v.scale)}px sans-serif`;
  ctx.fillText('or press Enter — WASD move · X pass · SPACE shoot · SHIFT sprint', cx, sy + 78);
}

function drawFullTime(ctx, v, world) {
  ctx.fillStyle = 'rgba(6,12,8,0.66)';
  ctx.fillRect(0, 0, v.w, v.h);
  const cx = v.w / 2;
  const [h, a] = world.score;
  const title = h > a ? 'HARBOR BLUES WIN!' : a > h ? 'EMBER REDS WIN!' : 'IT ENDS LEVEL!';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 ${Math.max(30, 56 * v.scale)}px sans-serif`;
  ctx.fillText('FULL TIME', cx, v.h * 0.24);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.max(26, 44 * v.scale)}px sans-serif`;
  ctx.fillText(`${world.teams[0].short}  ${h} — ${a}  ${world.teams[1].short}`, cx, v.h * 0.24 + 58 * v.scale);
  ctx.font = `bold ${Math.max(15, 22 * v.scale)}px sans-serif`;
  ctx.fillText(title, cx, v.h * 0.24 + 96 * v.scale);
  // Stats table.
  const st = world.stats;
  const possTotal = Math.max(1, world.possession[0] + world.possession[1]);
  const rows = [
    ['Shots', st.shots[0], st.shots[1]],
    ['Passes', st.passes[0], st.passes[1]],
    ['Tackles', st.tackles[0], st.tackles[1]],
    ['Saves', st.saves[0], st.saves[1]],
    ['Possession', `${Math.round((world.possession[0] / possTotal) * 100)}%`, `${Math.round((world.possession[1] / possTotal) * 100)}%`],
  ];
  ctx.font = `${Math.max(12, 16 * v.scale)}px sans-serif`;
  const ty = v.h * 0.24 + 140 * v.scale;
  rows.forEach((row, i) => {
    const y = ty + i * 26 * v.scale;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(row[0], cx, y);
    ctx.fillStyle = '#8fb4ff';
    ctx.textAlign = 'right';
    ctx.fillText(String(row[1]), cx - 90 * v.scale, y);
    ctx.fillStyle = '#ff9a9e';
    ctx.textAlign = 'left';
    ctx.fillText(String(row[2]), cx + 90 * v.scale, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `${Math.max(12, 15 * v.scale)}px sans-serif`;
  ctx.fillText('Press Enter or click anywhere to play again', cx, ty + rows.length * 26 * v.scale + 30);
}

export function renderWorld(ctx, canvas, world, time) {
  const v = computeView(canvas);
  world.view = v;
  ctx.clearRect(0, 0, v.w, v.h);
  // Surround: the dark green apron the stands sit on.
  ctx.fillStyle = '#12351f';
  ctx.fillRect(0, 0, v.w, v.h);
  drawCrowd(ctx, v, world, time);
  drawPitch(ctx, v, time);
  drawGoal(ctx, v, -1);
  drawGoal(ctx, v, 1);
  // Players sorted by y so nearer ones draw over farther ones.
  const all = [...world.teams[0].players, ...world.teams[1].players]
    .sort((a, b) => a.y - b.y);
  for (const p of all) drawPlayer(ctx, v, world, p, time);
  drawBall(ctx, v, world);
  drawParticles(ctx, v, world);
  drawScoreboard(ctx, v, world);
  drawBanner(ctx, v, world);
  if (world.phase === 'menu') drawMenu(ctx, v, world);
  if (world.phase === 'fulltime') drawFullTime(ctx, v, world);
  if (world.paused && world.phase === 'play') {
    ctx.fillStyle = 'rgba(6,12,8,0.55)';
    ctx.fillRect(0, 0, v.w, v.h);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.max(28, 48 * v.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', v.w / 2, v.h / 2);
    ctx.font = `${Math.max(12, 15 * v.scale)}px sans-serif`;
    ctx.fillText('Press P to resume', v.w / 2, v.h / 2 + 30);
  }
  return v;
}
