// Pre-Generated Warm AI Narrator Audio Player (Zero runtime AI calls!)
// Plays static MP3 files saved in ./audio/<key>.mp3, with graceful fallback to browser SpeechSynthesis only if an MP3 doesn't exist.

import { stripMarkdown } from './utils.js';

let currentRate = 1.0;
let audioEl = null;
let currentKey = null;
let usingBrowserFallback = false;
let isPlaying = false;
let currentTime = 0;
let duration = 0;
let availableTracks = null; // Set<string> loaded from ./audio/manifest.json
let listeners = new Set();
let beforePlayHook = null;

export function setNarratorBeforePlayHook(fn) {
  beforePlayHook = fn;
}

export async function loadNarrationManifest(force = false) {
  if (availableTracks && !force) return availableTracks;
  try {
    const res = await fetch('./audio/manifest.json', { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      availableTracks = new Set(data.tracks || []);
      return availableTracks;
    }
  } catch {
    // ignore if offline or missing
  }
  availableTracks = availableTracks || new Set();
  return availableTracks;
}

export function hasSavedAudio(trackKey) {
  return Boolean(trackKey && availableTracks && availableTracks.has(trackKey));
}

export function isTtsSupported() {
  return true;
}

export function setTtsRate(rate) {
  currentRate = Number(rate) || 1.0;
  if (audioEl) {
    audioEl.playbackRate = currentRate;
  }
}

export function getTtsRate() {
  return currentRate;
}

export function getSpeakingState() {
  return isPlaying;
}

export function getNarratorState() {
  return {
    isPlaying,
    currentKey,
    currentTime,
    duration,
    rate: currentRate
  };
}

export function onTtsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  const snap = getNarratorState();
  listeners.forEach((fn) => fn(isPlaying, snap));
}

function ensureAudioEl() {
  if (audioEl) return audioEl;
  audioEl = new Audio();
  audioEl.preload = 'auto';
  audioEl.addEventListener('play', () => {
    isPlaying = true;
    notify();
  });
  audioEl.addEventListener('pause', () => {
    isPlaying = false;
    notify();
  });
  audioEl.addEventListener('ended', () => {
    isPlaying = false;
    currentTime = 0;
    notify();
  });
  audioEl.addEventListener('timeupdate', () => {
    currentTime = audioEl.currentTime || 0;
    duration = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
    notify();
  });
  audioEl.addEventListener('loadedmetadata', () => {
    duration = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
    notify();
  });
  return audioEl;
}

export function formatAudioTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function seekNarration(seconds) {
  if (!audioEl || !Number.isFinite(seconds)) return;
  audioEl.currentTime = Math.max(0, Math.min(seconds, audioEl.duration || seconds));
  currentTime = audioEl.currentTime;
  notify();
}

export function stopSpeaking() {
  if (audioEl) {
    audioEl.pause();
    try {
      audioEl.currentTime = 0;
    } catch {
      // ignore if not loaded yet
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  currentKey = null;
  usingBrowserFallback = false;
  currentTime = 0;
  duration = 0;
  isPlaying = false;
  notify();
}

function speakFallbackBrowser(trackKey, rawText) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  window.speechSynthesis.cancel();
  const clean = stripMarkdown(rawText);
  if (!clean) return false;
  const utter = new SpeechSynthesisUtterance(clean);
  utter.rate = currentRate;
  usingBrowserFallback = true;
  currentKey = trackKey;
  utter.onstart = () => {
    isPlaying = true;
    notify();
  };
  utter.onend = () => {
    isPlaying = false;
    usingBrowserFallback = false;
    currentKey = null;
    notify();
  };
  utter.onerror = () => {
    isPlaying = false;
    usingBrowserFallback = false;
    currentKey = null;
    notify();
  };
  isPlaying = true;
  notify();
  window.speechSynthesis.speak(utter);
  return true;
}

/**
 * Play, pause, or resume a saved MP3 narration track (e.g. "era-medieval", "piece-...", "clues-...").
 * Fixed pause bug: cleanly toggles pause/stop for BOTH saved MP3s and browser TTS fallback!
 */
export async function toggleNarration(trackKey, fallbackText = '', audioPath = '') {
  // 1. If this exact track is ALREADY playing -> pause (MP3) or stop (browser fallback)!
  if (currentKey === trackKey && isPlaying) {
    if (usingBrowserFallback) {
      stopSpeaking();
      return false;
    }
    if (audioEl) {
      audioEl.pause();
      isPlaying = false;
      notify();
      return false;
    }
  }

  // 2. If this exact saved MP3 track is paused -> resume smoothly from current timestamp!
  if (!usingBrowserFallback && audioEl && currentKey === trackKey && audioEl.src && audioEl.paused) {
    if (beforePlayHook) beforePlayHook();
    audioEl.playbackRate = currentRate;
    try {
      await audioEl.play();
      return true;
    } catch {
      // fall through to reload
    }
  }

  // 3. Otherwise switch to the requested track
  stopSpeaking();
  if (beforePlayHook) beforePlayHook();
  await loadNarrationManifest();

  const resolvedSrc = audioPath
    ? (audioPath.startsWith('./') || audioPath.startsWith('http') ? audioPath : `./${audioPath}`)
    : `./audio/${encodeURIComponent(trackKey)}.mp3`;

  // Always try the saved MP3 if listed in manifest or explicitly referenced in music_guide.json
  if (audioPath || !availableTracks || availableTracks.size === 0 || hasSavedAudio(trackKey)) {
    const el = ensureAudioEl();
    currentKey = trackKey;
    usingBrowserFallback = false;
    el.src = resolvedSrc;
    el.playbackRate = currentRate;
    try {
      await el.play();
      return true;
    } catch {
      // Only fall back to browser TTS if MP3 genuinely failed to load/play
      if (fallbackText) return speakFallbackBrowser(trackKey, fallbackText);
      stopSpeaking();
      return false;
    }
  }

  if (fallbackText) {
    return speakFallbackBrowser(trackKey, fallbackText);
  }
  return false;
}

export function toggleSpeak(rawText, trackKey = null) {
  if (trackKey) {
    return toggleNarration(trackKey, rawText);
  }
  if (isPlaying) {
    stopSpeaking();
    return false;
  }
  return speakFallbackBrowser('inline-tts', rawText);
}
