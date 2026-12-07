// Harbor Cup — synthesized sound. No audio files: every effect is built
// from WebAudio oscillators and filtered noise, so the game ships no assets
// and plays offline. The context is created on the first user gesture;
// headless screenshot runs never touch it.
let ctx = null;
let muted = false;
let noiseBuffer = null;

export function setMuted(m) {
  muted = m;
}

export function isMuted() {
  return muted;
}

function ensureCtx() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const len = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  } catch {
    ctx = null;
  }
  return ctx;
}

// Call from a real user gesture (click / keydown) so the browser allows sound.
export function unlockAudio() {
  const c = ensureCtx();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const c = ensureCtx();
  if (!c) return;
  try {
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  } catch { /* sound is decoration; never break the game */ }
}

function noise(dur, vol, filterFreq, type = 'bandpass') {
  if (muted) return;
  const c = ensureCtx();
  if (!c || !noiseBuffer) return;
  try {
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  } catch { /* ignore */ }
}

export function playKick(power = 0.6) {
  tone(150 + power * 60, 0.09, 'sine', 0.35, 55);
  noise(0.05, 0.12, 900, 'lowpass');
}

export function playPass() {
  tone(220, 0.06, 'sine', 0.18, 110);
}

export function playBounce() {
  tone(120, 0.05, 'sine', 0.12, 70);
}

export function playClick() {
  tone(660, 0.05, 'square', 0.08);
}

export function playWhistle(kind) {
  // kind: 'kickoff' (one short), 'half' (two), 'full' (three long)
  if (muted) return;
  const c = ensureCtx();
  if (!c) return;
  const blasts = kind === 'full' ? [0, 0.35, 0.7] : kind === 'half' ? [0, 0.3] : [0];
  const dur = kind === 'full' ? 0.55 : 0.22;
  blasts.forEach((delay) => {
    setTimeout(() => {
      if (muted) return;
      try {
        const t = c.currentTime;
        const osc = c.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 2350;
        const lfo = c.createOscillator();
        lfo.frequency.value = 32;
        const lfoGain = c.createGain();
        lfoGain.gain.value = 180;
        lfo.connect(lfoGain).connect(osc.frequency);
        const gain = c.createGain();
        gain.gain.setValueAtTime(0.09, t);
        gain.gain.setValueAtTime(0.09, t + dur - 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain).connect(c.destination);
        osc.start(t);
        lfo.start(t);
        osc.stop(t + dur + 0.02);
        lfo.stop(t + dur + 0.02);
      } catch { /* ignore */ }
    }, delay * 1000);
  });
}

export function playCheer(big = false) {
  noise(big ? 2.4 : 1.2, big ? 0.5 : 0.28, 1100);
  tone(392, 0.5, 'triangle', 0.06);
  tone(523, 0.5, 'triangle', 0.05);
  if (big) tone(659, 0.7, 'triangle', 0.05);
}

export function playGroan() {
  noise(0.7, 0.16, 500, 'lowpass');
  tone(196, 0.5, 'sawtooth', 0.03, 130);
}
