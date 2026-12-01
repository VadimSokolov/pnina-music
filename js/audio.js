// Synthesized musical sound effects using Web Audio API (zero external audio files!)

let audioCtx = null;
let sfxEnabled = true;

export function setSfxEnabled(enabled) {
  sfxEnabled = !!enabled;
}

function getCtx() {
  if (!sfxEnabled) return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, startOffset, duration, type = 'triangle', gainPeak = 0.14) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playPop() {
  playTone(520, 0, 0.08, 'sine', 0.1);
}

/** Ascending pentatonic chime when checking off Listen For clues */
export function playClueDing(stepIndex = 0) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  const note = scale[stepIndex % scale.length];
  playTone(note, 0, 0.16, 'triangle', 0.14);
  playTone(note * 1.5, 0.05, 0.18, 'sine', 0.08);
}

/** Cheerful Duolingo-style two-note chime for correct answers */
export function playCorrect() {
  playTone(587.33, 0, 0.12, 'triangle', 0.15); // D5
  playTone(880.0, 0.09, 0.24, 'triangle', 0.16); // A5
}

/** Gentle, non-scary downward interval for wrong answer */
export function playTryAgain() {
  playTone(329.63, 0, 0.13, 'sine', 0.12); // E4
  playTone(261.63, 0.11, 0.2, 'sine', 0.12); // C4
}

/** Treasure chest / gem claim sparkle */
export function playChestOpen() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  notes.forEach((f, i) => playTone(f, i * 0.065, 0.24, 'triangle', 0.13));
}

/** Lesson complete victory fanfare */
export function playFanfare() {
  playTone(523.25, 0.0, 0.14, 'triangle', 0.15);   // C5
  playTone(659.25, 0.11, 0.14, 'triangle', 0.15);  // E5
  playTone(783.99, 0.22, 0.14, 'triangle', 0.15);  // G5
  playTone(1046.5, 0.34, 0.42, 'triangle', 0.18);  // C6
  playTone(523.25, 0.34, 0.42, 'sine', 0.09);      // harmony C5
  playTone(783.99, 0.34, 0.42, 'sine', 0.09);      // harmony G5
}
