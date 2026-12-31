// Feel layer: floating damage numbers, portrait shakes, falling victory
// embers, and small synthesized sounds (no audio files). Everything here
// is decoration over engine events — the rules never read it.

// Accessibility (round 48): true when the OS asks for reduced motion
// and no explicit FX preference was saved — main.js then starts at
// 'still' quality instead of full animation.
export function reducedMotionPreferred() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

// Game speed: scales every sleep() in the turn orchestration (rival
// pacing, finish delay). 1x is the authored pacing; 2x/4x are for
// rematches and ladder grinds. CSS animations keep their own clocks.
let animSpeed = 1;

export function setAnimSpeed(value) {
  animSpeed = value === 2 || value === 4 ? value : 1;
}

export function getAnimSpeed() {
  return animSpeed;
}

export function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds / animSpeed));
}

let audioContext = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = value;
  if (value) stopAmbience();
}

function ensureAudioContext() {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioContext) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      audioContext = new AudioCtor();
    }
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  } catch {
    return null;
  }
}

function tone(frequency, duration, type, volume, delaySeconds, slideTo) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const startAt = ctx.currentTime + (delaySeconds || 0);
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type || 'sine';
  oscillator.frequency.setValueAtTime(frequency, startAt);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, startAt + duration);
  gain.gain.setValueAtTime(volume || 0.08, startAt);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

// Element pitch (round 50): each element plays its cast tone at its
// own base frequency, so a hand can be read by ear as well as by eye.
const ELEMENT_PITCH = { flame: 520, tide: 440, grove: 392, stone: 330 };

export function playSound(kind, element) {
  if (muted || typeof window === 'undefined') return;
  switch (kind) {
    case 'play': {
      const base = ELEMENT_PITCH[element] || 520;
      tone(base, 0.12, 'triangle', 0.07, 0, base * 1.5);
      break;
    }
    case 'hit':
      tone(150, 0.18, 'sawtooth', 0.09, 0, 70);
      tone(90, 0.22, 'square', 0.05, 0.02, 55);
      break;
    case 'shield':
      tone(330, 0.16, 'triangle', 0.07, 0, 440);
      break;
    case 'heal':
      tone(440, 0.16, 'sine', 0.07, 0);
      tone(660, 0.2, 'sine', 0.07, 0.09);
      break;
    case 'draw':
      tone(700, 0.08, 'triangle', 0.05, 0, 900);
      break;
    case 'burn':
      tone(120, 0.25, 'square', 0.06, 0, 60);
      break;
    case 'thorns':
      tone(880, 0.09, 'square', 0.06, 0, 620);
      break;
    case 'steal':
      tone(700, 0.14, 'sine', 0.07, 0, 300);
      break;
    case 'sunfall':
      tone(196, 0.4, 'sawtooth', 0.09, 0, 98);
      tone(294, 0.35, 'triangle', 0.08, 0.03, 147);
      tone(392, 0.3, 'sine', 0.07, 0.06, 196);
      break;
    case 'hover':
      // Round 54: a soft tick as ArrowLeft/Right cycles the hand read.
      tone(880, 0.05, 'sine', 0.03, 0);
      break;
    case 'seed':
      // Challenge seed (round 64): two rising ticks when a seeded
      // table starts or its link is copied (Y / pause button).
      tone(587, 0.1, 'triangle', 0.06, 0);
      tone(880, 0.14, 'triangle', 0.06, 0.09);
      break;
    case 'fuse':
      // Shop fusion (round 64): a bright shimmer as two cards merge
      // into one (pickFuse keeps the old 'draw' cue elsewhere).
      tone(523, 0.12, 'triangle', 0.06, 0);
      tone(784, 0.12, 'triangle', 0.06, 0.07);
      tone(1046, 0.18, 'sine', 0.06, 0.14);
      break;
    case 'relic':
      // Boss-relic draft (round 65): a bright three-note sparkle,
      // the heir of the plain 'draw' tick normal relics still use.
      tone(784, 0.12, 'triangle', 0.07, 0);
      tone(988, 0.12, 'triangle', 0.07, 0.08);
      tone(1319, 0.2, 'sine', 0.07, 0.16);
      break;
    case 'return':
      // Rootcall (round 66): a soft upward sweep as the exhausted
      // card is hauled back to hand.
      tone(392, 0.14, 'sine', 0.06, 0, 659);
      tone(784, 0.12, 'triangle', 0.05, 0.1);
      break;
    case 'mantle':
      // Ossa (round 67): a low iron clang as the mantle re-forms.
      tone(196, 0.16, 'square', 0.06, 0, 147);
      tone(98, 0.22, 'triangle', 0.07, 0.02, 73);
      break;
    case 'retain':
      // Rootanchor (round 68): a rooted low pluck as cards are held.
      tone(262, 0.16, 'triangle', 0.06, 0, 330);
      break;
    case 'weave':
      // Reweave (round 71): a quick two-note thread as the card is
      // woven back onto the deck.
      tone(659, 0.1, 'triangle', 0.06, 0);
      tone(880, 0.14, 'triangle', 0.06, 0.08);
      break;
    case 'dredge':
      // Dredge (round 75): a low dragging sweep as the oldest card
      // is hauled up from the deep discard.
      tone(330, 0.18, 'triangle', 0.06, 0, 196);
      tone(523, 0.12, 'sine', 0.05, 0.12);
      break;
    case 'drainward':
      // Sef (round 77): a sucking downward sweep as shield drains.
      tone(523, 0.22, 'sine', 0.06, 0, 175);
      break;
    case 'undertow':
      // Undertow card (round 77): a falling glide as the top sinks.
      tone(659, 0.2, 'triangle', 0.06, 0, 220);
      break;
    case 'pyreward':
      // Pyre Ward (round 85): a crackling flare sealed in a wall.
      tone(740, 0.14, 'triangle', 0.05, 0, 587);
      tone(294, 0.12, 'sine', 0.05, 0.08);
      break;
    case 'wardmend':
      // Wardmend (round 84): a soft shielded chime as the wall
      // turns to healing.
      tone(523, 0.16, 'sine', 0.05, 0, 659);
      tone(784, 0.12, 'triangle', 0.04, 0.1);
      break;
    case 'sunward':
      // Sunward (round 83): a bright flare hardening to a wall.
      tone(880, 0.14, 'sine', 0.05, 0, 1174);
      tone(440, 0.12, 'triangle', 0.05, 0.08);
      break;
    case 'ashenward':
      // Ashen Ward (round 82): a dry ash-shuffle hardening.
      tone(220, 0.12, 'triangle', 0.05, 0, 165);
      tone(330, 0.12, 'sine', 0.05, 0.1);
      break;
    case 'bulwark':
      // Bulwark Bloom (round 81): a woody thock as the briar wall
      // thickens.
      tone(196, 0.14, 'triangle', 0.06, 0, 147);
      tone(392, 0.12, 'sine', 0.05, 0.08);
      break;
    case 'feast':
      // Feastbloom (round 80): a warm rising bloom over embers.
      tone(330, 0.16, 'sine', 0.06, 0, 495);
      tone(660, 0.14, 'triangle', 0.05, 0.1);
      break;
    case 'attune':
      // Attune (round 79): a soft tuning hum as the next card
      // lightens.
      tone(392, 0.2, 'sine', 0.05, 0, 440);
      break;
    case 'prism':
      // Prismward (round 78): a bright split shimmer.
      tone(1046, 0.12, 'sine', 0.05, 0);
      tone(784, 0.12, 'sine', 0.05, 0.06);
      tone(1319, 0.16, 'triangle', 0.05, 0.12);
      break;
    case 'rampart':
      // Rampart (round 76): a low stone clang as the wall pays out.
      tone(147, 0.2, 'square', 0.06, 0, 98);
      tone(294, 0.14, 'triangle', 0.05, 0.06);
      break;
    case 'bloom':
      // Gravebloom/Cairn Mend (round 72): a soft low bloom as the
      // exhausted pile pays out.
      tone(294, 0.16, 'sine', 0.06, 0, 392);
      tone(587, 0.12, 'triangle', 0.05, 0.09);
      break;
    case 'echo':
      // Rhea (round 63): the last turn repeats, quieter and lower.
      tone(659, 0.14, 'sine', 0.06, 0);
      tone(440, 0.22, 'sine', 0.06, 0.11);
      break;
    case 'tithe':
      // Maren (round 60): a low toll as the tithe is collected.
      tone(196, 0.35, 'triangle', 0.08, 0, 98);
      break;
    case 'frostbite':
      // Fenna (round 56): a thin falling tone as energy chills away.
      tone(1180, 0.22, 'sine', 0.05, 0, 420);
      break;
    case 'hush':
      // Ysolt (round 53): a falling tone as the player's shield drops.
      tone(392, 0.3, 'sine', 0.07, 0, 130);
      break;
    case 'resume':
      // Mid-duel save (round 52): a soft two-note cue when a duel is
      // restored at the player's turn start.
      tone(440, 0.16, 'sine', 0.07, 0);
      tone(587.33, 0.22, 'sine', 0.07, 0.1);
      break;
    case 'win':
      [523, 659, 784, 1046].forEach((freq, i) => tone(freq, 0.28, 'triangle', 0.08, i * 0.11));
      break;
    case 'lose':
      [392, 330, 262, 196].forEach((freq, i) => tone(freq, 0.3, 'sine', 0.07, i * 0.13));
      break;
    default:
      break;
  }
}

// A quiet table hum under the duel: two detuned sines through a lowpass
// with a slow breathing gain. Starts on a user gesture (Begin), stops
// with mute. Pure decoration — no rules read it.
let ambienceNodes = null;

export function startAmbience() {
  const ctx = ensureAudioContext();
  if (!ctx || muted || ambienceNodes) return;
  const gain = ctx.createGain();
  gain.gain.value = 0.0001;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const oscA = ctx.createOscillator();
  oscA.type = 'sine';
  oscA.frequency.value = 110;
  const oscB = ctx.createOscillator();
  oscB.type = 'sine';
  oscB.frequency.value = 164.81;
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain).connect(gain.gain);
  oscA.connect(filter);
  oscB.connect(filter);
  filter.connect(gain).connect(ctx.destination);
  gain.gain.linearRampToValueAtTime(soundMode === 'melody' ? 0.0001 : 0.035, ctx.currentTime + 2.5);
  oscA.start();
  oscB.start();
  lfo.start();
  ambienceNodes = { gain, oscA, oscB, lfo };
  startMelody(ctx);
}

// Sparse pentatonic plucks over the hum: one soft triangle note every
// ~2.6s walking a fixed pattern. Decoration only — stops with the hum.
const MELODY_FREQS = [329.63, 392.0, 440.0, 493.88, 587.33, 659.25];
const MELODY_PATTERN = [0, 2, 3, 2, 4, 3, 5, 4, 2, 1];
let melodyTimer = null;
let melodyStep = 0;

function pluckNote(ctx) {
  if (muted || !ambienceNodes || soundMode === 'hum') return;
  const freq = MELODY_FREQS[MELODY_PATTERN[melodyStep % MELODY_PATTERN.length]];
  melodyStep += 1;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  const noteGain = ctx.createGain();
  noteGain.gain.setValueAtTime(0.0001, now);
  noteGain.gain.linearRampToValueAtTime(0.045, now + 0.04);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
  osc.connect(noteGain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 1.2);
}

function startMelody(ctx) {
  if (melodyTimer !== null) return;
  melodyTimer = setInterval(() => {
    try { pluckNote(ctx); } catch { /* audio context went away */ }
  }, 2600);
}

function stopMelody() {
  if (melodyTimer !== null) {
    clearInterval(melodyTimer);
    melodyTimer = null;
  }
}

export function stopAmbience() {
  stopMelody();
  if (!ambienceNodes) return;
  const { gain, oscA, oscB, lfo } = ambienceNodes;
  ambienceNodes = null;
  try {
    const ctx = ensureAudioContext();
    if (ctx) gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    setTimeout(() => {
      try { oscA.stop(); oscB.stop(); lfo.stop(); } catch { /* already stopped */ }
    }, 500);
  } catch {
    // context gone: nothing to stop
  }
}

// Animation quality: full (bursts, shakes, long deals), reduced
// (half bursts, no shakes, short deals via CSS), still (near-static).
// The CSS side follows root classes fx-reduced / fx-calm (render.js).
let fxQuality = 'full';

export function setFxQuality(value) {
  fxQuality = value === 'reduced' || value === 'still' ? value : 'full';
}

export function setFxCalm(value) {
  setFxQuality(value ? 'still' : 'full');
}

// Soundtrack: full = hum + melody plucks, hum = hum only, melody =
// plucks over a silent hum channel. Mute still overrides everything.
let soundMode = 'full';

export function setSoundMode(value) {
  soundMode = value === 'hum' || value === 'melody' ? value : 'full';
  if (!ambienceNodes) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const target = soundMode === 'melody' ? 0.0001 : 0.035;
  ambienceNodes.gain.gain.linearRampToValueAtTime(target, ctx.currentTime + 0.6);
}

export function floatOver(anchorElement, text, className) {
  if (!anchorElement) return;
  const floater = document.createElement('span');
  floater.className = 'float-num ' + (className || '');
  floater.textContent = text;
  anchorElement.appendChild(floater);
  setTimeout(() => floater.remove(), 1150);
}

// Element burst profiles: flame rises, tide splashes outward/down,
// grove drifts long, stone chips short and tight. Unknown elements
// fall back to the plain symmetric burst. Colors and animation
// durations live in the matching .burst-<element> CSS rules; life is
// when the node is cleaned up (just past the CSS animation).
const BURST_PROFILES = {
  flame: { x: 30, yMin: -72, yMax: -12, life: 560 },
  tide: { x: 72, yMin: -14, yMax: 52, life: 700 },
  grove: { x: 46, yMin: -48, yMax: 48, life: 820 },
  stone: { x: 26, yMin: -32, yMax: 32, life: 480 },
};

// A small spark burst at a portrait when a hit lands (or a heal, good).
// Settled bursts freeze mid-flight for screenshot staging and stay until
// the next duel clears them.
export function burstAt(anchorElement, options) {
  if (!anchorElement) return;
  if (fxQuality === 'still' && !(options && options.settled)) return;
  const settled = Boolean(options && options.settled);
  const good = Boolean(options && options.good);
  const element = options && BURST_PROFILES[options.element] ? options.element : null;
  const profile = element ? BURST_PROFILES[element] : null;
  let count = (options && options.count) || 10;
  if (fxQuality === 'reduced' && !settled) count = Math.ceil(count / 2);
  for (let i = 0; i < count; i++) {
    const spark = document.createElement('i');
    spark.className = 'burst-particle' + (element ? ' burst-' + element : '') + (good ? ' burst-good' : '') + (settled ? ' staged-burst' : '');
    let tx;
    let ty;
    if (profile) {
      tx = Math.round((Math.random() * 2 - 1) * profile.x);
      ty = Math.round(profile.yMin + Math.random() * (profile.yMax - profile.yMin));
    } else {
      tx = Math.round((Math.random() * 2 - 1) * 54);
      ty = Math.round((Math.random() * 2 - 1) * 46);
    }
    spark.style.setProperty('--tx', tx + 'px');
    spark.style.setProperty('--ty', ty + 'px');
    anchorElement.appendChild(spark);
    if (!settled) setTimeout(() => spark.remove(), profile ? profile.life : 620);
  }
}

export function shakeElement(element) {
  if (!element || fxQuality !== 'full') return;
  element.classList.remove('shake');
  void element.offsetWidth;
  element.classList.add('shake');
  setTimeout(() => element.classList.remove('shake'), 450);
}

export function spawnEmbers(container, count, settled) {
  if (!container) return;
  if (fxQuality === 'still') count = Math.min(count, 4);
  else if (fxQuality === 'reduced') count = Math.min(count, 16);
  container.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const ember = document.createElement('i');
    ember.className = 'ember-particle';
    const duration = 3.2 + Math.random() * 2.6;
    ember.style.left = (Math.random() * 100).toFixed(1) + '%';
    ember.style.width = ember.style.height = (4 + Math.random() * 6).toFixed(1) + 'px';
    ember.style.animationDuration = duration.toFixed(2) + 's';
    ember.style.animationDelay = settled
      ? (-Math.random() * duration).toFixed(2) + 's'
      : (-Math.random() * 1.2).toFixed(2) + 's';
    ember.style.setProperty('--drift', ((Math.random() * 90 - 45) | 0) + 'px');
    container.appendChild(ember);
  }
}
