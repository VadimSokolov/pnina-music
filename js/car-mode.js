// Hands-Free Car Mode — Continuous Concert-Lecture Radio
// Chains Era Story -> Piece Story -> Listen-For Clues -> Music -> Next Piece seamlessly!

import { getEraMeta } from './eras-meta.js';
import { closeLesson } from './lesson.js';
import { musicPlayer } from './music-player.js';
import { store } from './store.js';
import {
  formatAudioTime,
  getNarratorState,
  onNarrationEnded,
  onTtsChange,
  playNarration,
  seekNarration,
  stopSpeaking,
  toggleNarration
} from './tts.js';
import { escapeHtml, showToast } from './utils.js';

let activeCarCleanup = null;

export function closeCarMode() {
  stopSpeaking();
  musicPlayer.destroy();
  if (activeCarCleanup) {
    activeCarCleanup();
    activeCarCleanup = null;
  }
  const overlay = document.getElementById('lesson-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
  }
  document.body.style.overflow = '';
}

function buildCarQueue(guide, { includeClues = true } = {}) {
  const queue = [];
  for (const era of guide.eras) {
    queue.push({
      type: 'era',
      era,
      piece: null,
      key: `era-${era.id}`,
      audioPath: era.overview_audio || `audio/era-${era.id}.mp3`,
      fallbackText: `${era.name}. ${era.subtitle}. ${era.overview}`,
      badge: '🎙️ ERA STORY',
      title: `${era.name}: ${era.subtitle}`,
      subtitle: `${era.period} • Concert Overview`
    });

    for (const piece of era.pieces) {
      queue.push({
        type: 'story',
        era,
        piece,
        key: `piece-${piece.id}`,
        audioPath: piece.lecture_audio || `audio/piece-${piece.id}.mp3`,
        fallbackText: `${piece.title}, by ${piece.composer}. ${piece.lecture}`,
        badge: '🎙️ CONCERT STORY',
        title: piece.title,
        subtitle: `${piece.composer} • ${era.name}`
      });

      if (includeClues && (piece.listen_for || []).length) {
        const clueText = `Listen for these clues in ${piece.title}. ` +
          piece.listen_for.map((c, i) => `Clue ${i + 1}: ${c.label}. ${c.detail}`).join(' ');
        queue.push({
          type: 'clues',
          era,
          piece,
          key: `clues-${piece.id}`,
          audioPath: piece.clues_audio || `audio/clues-${piece.id}.mp3`,
          fallbackText: clueText,
          badge: '🔎 LISTEN FOR CLUES',
          title: piece.title,
          subtitle: `${piece.composer} • What to listen for`
        });
      }

      queue.push({
        type: 'music',
        era,
        piece,
        track: {
          label: piece.title,
          pieceTitle: piece.title,
          composer: piece.composer,
          eraName: era.name,
          audio_url: piece.audio_url || '',
          youtube_id: piece.youtube_id,
          youtube_url: piece.youtube_url,
          youtube_music_url: piece.youtube_music_url,
          thumbnail_url: piece.thumbnail_url,
          duration: piece.duration,
          performer: piece.performer,
          video_title: piece.video_title || piece.title
        },
        badge: '🎵 NOW PLAYING',
        title: piece.title,
        subtitle: `${piece.composer} • ${piece.performer || era.name}`
      });
    }
  }
  return queue;
}

function findStartIndex(queue, guide, { eraId = null } = {}) {
  if (eraId) {
    const idx = queue.findIndex((item) => item.era.id === eraId);
    if (idx >= 0) return idx;
  }
  // Default: resume from first unheard piece (starting at its era overview if it's the 1st piece in the era)
  const profile = store.getActiveProfile();
  for (const era of guide.eras) {
    for (let i = 0; i < era.pieces.length; i++) {
      const piece = era.pieces[i];
      if (!profile.completedPieces[piece.id]) {
        if (i === 0) {
          const eraIdx = queue.findIndex((q) => q.type === 'era' && q.era.id === era.id);
          if (eraIdx >= 0) return eraIdx;
        }
        const pieceIdx = queue.findIndex((q) => q.type === 'story' && q.piece?.id === piece.id);
        if (pieceIdx >= 0) return pieceIdx;
      }
    }
  }
  return 0;
}

export function openCarMode(guide, { eraId = null, onProgressChange } = {}) {
  closeLesson();
  closeCarMode();

  const overlay = document.getElementById('lesson-overlay');
  if (!overlay) return;
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  const state = {
    includeClues: true,
    queue: [],
    idx: 0,
    autoTimer: null,
    wakeLock: null,
    destroyed: false
  };

  state.queue = buildCarQueue(guide, { includeClues: state.includeClues });
  state.idx = findStartIndex(state.queue, guide, { eraId });

  // Request screen wake lock so road-trip playback isn't interrupted by screen sleep
  if ('wakeLock' in navigator) {
    navigator.wakeLock.request('screen')
      .then((lock) => {
        if (state.destroyed) lock.release().catch(() => {});
        else state.wakeLock = lock;
      })
      .catch(() => {});
  }

  overlay.innerHTML = `
    <div class="car-shell">
      <div class="car-top">
        <div class="car-brand">
          <span>🚗</span>
          <div>
            <div style="font-family:var(--font-display);font-size:18px;font-weight:700;color:#fff;line-height:1.1;">Car Mode</div>
            <div style="font-size:11.5px;font-weight:700;color:#94a3b8;">Continuous Story + Music Radio</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <label class="car-clues-toggle" title="Include Listen-For clues before each piece">
            <input type="checkbox" id="car-clues-checkbox" checked />
            <span>🔎 Clues</span>
          </label>
          <button class="car-close-btn" id="car-close-btn" aria-label="Exit Car Mode">✕ Exit</button>
        </div>
      </div>

      <div class="car-era-bar">
        <select id="car-era-select" class="car-era-select" aria-label="Jump to musical era">
          ${guide.eras.map((e) => {
            const m = getEraMeta(e.id);
            return `<option value="${escapeHtml(e.id)}">${m.icon} ${escapeHtml(e.name)} (${e.pieces.length} pieces)</option>`;
          }).join('')}
        </select>
        <span id="car-queue-pos" class="car-pos-pill">1 / ${state.queue.length}</span>
      </div>

      <div class="car-stage-body">
        <div class="car-now-card">
          <div id="car-badge" class="car-type-badge">🎙️ CONCERT STORY</div>
          <h2 id="car-title" class="car-title">Loading...</h2>
          <div id="car-subtitle" class="car-subtitle"></div>

          <!-- Visual stage: Artwork during narration, live compact YouTube stage during music -->
          <div class="car-visual-box" id="car-visual-box">
            <div class="car-narrator-visual" id="car-narrator-visual">
              <div class="car-pulse-ring">🎙️</div>
              <div style="font-size:14px;font-weight:800;color:#cbd5e1;" id="car-narrator-caption">
                Concert Narrator • Hands-Free Story
              </div>
            </div>
            <div class="car-yt-stage hidden" id="car-yt-stage"></div>
          </div>

          <div id="car-error" class="car-error hidden"></div>

          <div class="car-scrub-row">
            <input type="range" min="0" max="100" value="0" step="1" id="car-scrub" class="car-scrub" aria-label="Playback position" />
            <div class="car-time-row">
              <span id="car-time-cur">0:00</span>
              <span id="car-time-dur">0:00</span>
            </div>
          </div>
        </div>

        <div class="car-controls">
          <button class="car-btn-sec" id="car-back-15" aria-label="Rewind 15 seconds">↺ 15s</button>
          <button class="car-btn-nav" id="car-prev" aria-label="Previous segment">⏮</button>
          <button class="car-btn-play" id="car-play-pause" aria-label="Play or pause">⏸</button>
          <button class="car-btn-nav" id="car-next" aria-label="Next segment">⏭</button>
          <button class="car-btn-sec" id="car-fwd-15" aria-label="Forward 15 seconds">15s ↻</button>
        </div>

        <div class="car-upnext" id="car-upnext"></div>
      </div>
    </div>
  `;

  const badgeEl = overlay.querySelector('#car-badge');
  const titleEl = overlay.querySelector('#car-title');
  const subEl = overlay.querySelector('#car-subtitle');
  const narratorVis = overlay.querySelector('#car-narrator-visual');
  const narratorCap = overlay.querySelector('#car-narrator-caption');
  const ytStage = overlay.querySelector('#car-yt-stage');
  const scrubEl = overlay.querySelector('#car-scrub');
  const curEl = overlay.querySelector('#car-time-cur');
  const durEl = overlay.querySelector('#car-time-dur');
  const playBtn = overlay.querySelector('#car-play-pause');
  const upNextEl = overlay.querySelector('#car-upnext');
  const errEl = overlay.querySelector('#car-error');
  const eraSelect = overlay.querySelector('#car-era-select');
  const posPill = overlay.querySelector('#car-queue-pos');

  function clearAutoTimer() {
    if (state.autoTimer) {
      clearTimeout(state.autoTimer);
      state.autoTimer = null;
    }
  }

  function currentItem() {
    return state.queue[state.idx] || null;
  }

  function updateHeaderUI() {
    const item = currentItem();
    if (!item) return;
    const meta = getEraMeta(item.era.id);
    if (badgeEl) {
      badgeEl.textContent = item.badge;
      badgeEl.style.background = item.type === 'music' ? '#58cc02' : meta.color;
    }
    if (titleEl) titleEl.textContent = item.title;
    if (subEl) subEl.textContent = item.subtitle;
    if (eraSelect) eraSelect.value = item.era.id;
    if (posPill) posPill.textContent = `${state.idx + 1} / ${state.queue.length}`;

    const isMusic = item.type === 'music';
    narratorVis?.classList.toggle('hidden', isMusic);
    ytStage?.classList.toggle('hidden', !isMusic);
    if (narratorCap) {
      narratorCap.textContent = item.type === 'clues'
        ? 'Ear Detective • Listen For These Clues'
        : item.type === 'era'
          ? `Era Overview • ${item.era.name}`
          : `Concert Story • ${item.piece?.composer || ''}`;
    }

    const next = state.queue[state.idx + 1];
    if (upNextEl) {
      upNextEl.innerHTML = next
        ? `<span style="color:#94a3b8;">Up Next:</span> <strong>${escapeHtml(next.badge.replace(/^[^\s]+\s/, ''))}</strong> — ${escapeHtml(next.title)}`
        : `<span style="color:#86efac;">🎉 Final piece of P'nina Quest!</span>`;
    }
    if (errEl) errEl.classList.add('hidden');
  }

  function startSegment(index) {
    clearAutoTimer();
    if (index < 0) index = 0;
    if (index >= state.queue.length) {
      showToast("🎉 You've listened through all of P'nina Quest!", 'success');
      return;
    }
    state.idx = index;
    const item = currentItem();
    updateHeaderUI();

    if (item.type === 'music') {
      stopSpeaking();
      musicPlayer.loadTrack(item.track, ytStage, { autoplay: true });
    } else {
      if (musicPlayer.isPlaying || musicPlayer.isBuffering) musicPlayer.pause();
      playNarration(item.key, item.fallbackText, item.audioPath);
    }
  }

  function advanceNext(delayMs = 0) {
    clearAutoTimer();
    const go = () => {
      if (state.destroyed) return;
      if (state.idx + 1 < state.queue.length) {
        startSegment(state.idx + 1);
      } else {
        showToast("🎉 Car Mode playlist complete!", 'success');
      }
    };
    if (delayMs > 0) {
      state.autoTimer = setTimeout(go, delayMs);
    } else {
      go();
    }
  }

  // Subscribe to narration updates + auto-advance on narration end
  const unsubTts = onTtsChange((_playing, snap) => {
    const item = currentItem();
    if (!item || item.type === 'music') return;
    if (playBtn) playBtn.textContent = snap.isPlaying ? '⏸' : '▶';
    if (scrubEl && snap.duration > 0) {
      scrubEl.max = String(Math.floor(snap.duration));
      scrubEl.value = String(Math.floor(snap.currentTime));
    }
    if (curEl) curEl.textContent = formatAudioTime(snap.currentTime);
    if (durEl) durEl.textContent = formatAudioTime(snap.duration);
  });

  const unsubTtsEnded = onNarrationEnded((finishedKey) => {
    const item = currentItem();
    if (!item || item.type === 'music' || item.key !== finishedKey) return;
    advanceNext(700);
  });

  // Subscribe to music updates + auto-advance + auto-log listening progress on music end!
  const unsubMusic = musicPlayer.subscribe((ms) => {
    const item = currentItem();
    if (!item || item.type !== 'music') return;
    if (playBtn) playBtn.textContent = ms.isBuffering ? '⋯' : ms.isPlaying ? '⏸' : '▶';
    if (scrubEl && ms.duration > 0) {
      scrubEl.max = String(Math.floor(ms.duration));
      scrubEl.value = String(Math.floor(ms.currentTime));
    }
    if (curEl) curEl.textContent = formatAudioTime(ms.currentTime);
    if (durEl) durEl.textContent = ms.duration > 0 ? formatAudioTime(ms.duration) : (item.piece?.duration || '0:00');
  });

  const unsubMusicEnded = musicPlayer.onEnded(() => {
    const item = currentItem();
    if (!item || item.type !== 'music') return;
    if (item.piece) {
      store.toggleListenedQuick(item.piece);
      if (onProgressChange) onProgressChange();
    }
    advanceNext(1200);
  });

  const unsubMusicErr = musicPlayer.onError((msg) => {
    const item = currentItem();
    if (!item || item.type !== 'music') return;
    if (errEl) {
      errEl.textContent = `${msg} Skipping to next story in 3s…`;
      errEl.classList.remove('hidden');
    }
    advanceNext(3000);
  });

  // Wire Car Mode controls
  overlay.querySelector('#car-close-btn')?.addEventListener('click', closeCarMode);
  overlay.querySelector('#car-prev')?.addEventListener('click', () => startSegment(state.idx - 1));
  overlay.querySelector('#car-next')?.addEventListener('click', () => advanceNext(0));

  playBtn?.addEventListener('click', () => {
    const item = currentItem();
    if (!item) return;
    if (item.type === 'music') {
      musicPlayer.togglePlay();
    } else {
      toggleNarration(item.key, item.fallbackText, item.audioPath);
    }
  });

  overlay.querySelector('#car-back-15')?.addEventListener('click', () => {
    const item = currentItem();
    if (!item) return;
    if (item.type === 'music') musicPlayer.skip(-15);
    else seekNarration(Math.max(0, getNarratorState().currentTime - 15));
  });

  overlay.querySelector('#car-fwd-15')?.addEventListener('click', () => {
    const item = currentItem();
    if (!item) return;
    if (item.type === 'music') musicPlayer.skip(15);
    else seekNarration(getNarratorState().currentTime + 15);
  });

  scrubEl?.addEventListener('input', (e) => {
    const item = currentItem();
    if (!item) return;
    const val = Number(e.target.value);
    if (item.type === 'music') musicPlayer.seek(val);
    else seekNarration(val);
  });

  eraSelect?.addEventListener('change', (e) => {
    const targetEraId = e.target.value;
    const nextIdx = state.queue.findIndex((q) => q.era.id === targetEraId);
    if (nextIdx >= 0) startSegment(nextIdx);
  });

  overlay.querySelector('#car-clues-checkbox')?.addEventListener('change', (e) => {
    const cur = currentItem();
    state.includeClues = e.target.checked;
    state.queue = buildCarQueue(guide, { includeClues: state.includeClues });
    // Keep same piece/era position smoothly
    let newIdx = 0;
    if (cur?.piece) {
      newIdx = state.queue.findIndex((q) => q.piece?.id === cur.piece.id && q.type === cur.type);
      if (newIdx < 0) newIdx = state.queue.findIndex((q) => q.piece?.id === cur.piece.id);
    } else if (cur?.era) {
      newIdx = state.queue.findIndex((q) => q.era.id === cur.era.id);
    }
    state.idx = Math.max(0, newIdx);
    updateHeaderUI();
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeCarMode();
    else if (e.key === ' ') {
      e.preventDefault();
      playBtn?.click();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  activeCarCleanup = () => {
    state.destroyed = true;
    clearAutoTimer();
    unsubTts();
    unsubTtsEnded();
    unsubMusic();
    unsubMusicEnded();
    unsubMusicErr();
    window.removeEventListener('keydown', onKeyDown);
    if (state.wakeLock) {
      state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
    }
  };

  // Start playing immediately from the chosen segment!
  startSegment(state.idx);
}
