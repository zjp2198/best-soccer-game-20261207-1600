// Harbor Cup — shared tuning numbers for the soccer game.
// One place for every constant the world, the AI and the renderer agree on,
// so a balance tweak never has to be chased through three files.
export const PITCH_W = 1000;
export const PITCH_H = 640;
export const GOAL_MOUTH = 170; // width of the goal opening, in pitch units
export const GOAL_DEPTH = 42; // how deep the net sits behind the line
export const POST_R = 6;

export const PLAYER_R = 14;
export const BALL_R = 8;
export const TEAM_SIZE = 5; // 1 keeper + 4 outfield, each side

export const HALF_SECONDS = 90; // real seconds per half; the clock shows it as 45:00
export const MATCH_HALVES = 2;

export const JOG_SPEED = 235;
export const SPRINT_SPEED = 335;
export const AI_SPEED = 225;
export const ACCEL = 2600;
export const BALL_FRICTION = 0.55; // ground drag per second on a rolling ball
export const BALL_STOP = 12; // below this speed the ball is treated as still

export const PASS_SPEED = 540;
export const SHOT_SPEED = 780;
export const SHOT_SPEED_MAX = 980;
export const DRIBBLE_GAP = 22; // ball sits this far ahead of its carrier

export const STAMINA_MAX = 100;
export const STAMINA_DRAIN = 26; // per second while sprinting
export const STAMINA_REGEN = 11; // per second while not sprinting
export const STAMINA_SLOW = 0.72; // speed factor when stamina is empty

export const TACKLE_RANGE = 34;
export const TACKLE_COOLDOWN = 0.9;
export const STEAL_RANGE = 20;
export const KICK_COOLDOWN = 0.35;

export const HOME = {
  name: 'Harbor Blues',
  short: 'HAR',
  shirt: '#2f6df6',
  shirtDark: '#1d4fc4',
  shorts: '#f4f6ff',
  socks: '#2f6df6',
  skin: ['#f2c89b', '#c98d5f', '#8a5a34', '#f2c89b', '#c98d5f'],
};
export const AWAY = {
  name: 'Ember Reds',
  short: 'EMB',
  shirt: '#e5484d',
  shirtDark: '#b32a2f',
  shorts: '#23232b',
  socks: '#e5484d',
  skin: ['#f2c89b', '#8a5a34', '#c98d5f', '#f2c89b', '#8a5a34'],
};

export const DIFFICULTY = {
  amateur: { label: 'Amateur', aiSpeed: 0.88, aiReact: 0.55, gkSave: 0.35, press: 0.7 },
  pro: { label: 'Pro', aiSpeed: 1.0, aiReact: 0.85, gkSave: 0.55, press: 1.0 },
  legend: { label: 'Legend', aiSpeed: 1.1, aiReact: 1.15, gkSave: 0.7, press: 1.25 },
};
