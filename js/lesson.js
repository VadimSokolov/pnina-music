// Full-Screen Duolingo-Style 4-Step Interactive Piece Lesson & Era Boss Challenge
// Features a Persistent Seamless Music Player Deck (YouTube IFrame API + native MP3 hybrid)
// that keeps playing uninterrupted across Story Bites, Listen-For Clues, and the Quiz!

import { playClueDing, playCorrect, playFanfare, playPop, playTryAgain } from './audio.js';
import { getEraMeta } from './eras-meta.js';
import { renderPip } from './mascot.js';
import { musicPlayer } from './music-player.js';
import { generateEraBossQuiz, generatePieceQuiz } from './quiz.js';
import { store } from './store.js';
import {
  formatAudioTime,
  getNarratorState,
  onTtsChange,
  seekNarration,
  setNarratorBeforePlayHook,
  stopSpeaking,
  toggleNarration
} from './tts.js';
import { escapeHtml, launchConfetti, renderMarkdown, showToast, splitStoryBites, stripMarkdown } from './utils.js';

let activeCleanup = null;

export function closeLesson() {
  stopSpeaking();
  musicPlayer.destroy();
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  const overlay = document.getElementById('lesson-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
  }
  document.body.style.overflow = '';
}

/**
 * Launch the 4-step interactive Lesson for a single piece:
 * Stage 0: Story Bites + Pre-Generated Concert Narrator
 * Stage 1: Active Listening + Interactive "Listen For" Detective Clues
 * Stage 2: Ear Detective Quiz (with Duolingo mastery retry!)
 * Stage 3: Celebration & Rewards
 */
export function openPieceLesson(piece, era, guide, { onComplete, onOpenNext }) {
  closeLesson();

  const overlay = document.getElementById('lesson-overlay');
  if (!overlay) return;
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  const meta = getEraMeta(era.id);
  const storyBites = splitStoryBites(piece.lecture);
  const questions = generatePieceQuiz(piece, era, guide, String(Date.now()).slice(-4));

  const tracks = [
    {
      label: piece.additional_tracks?.length ? 'Main Track' : piece.title,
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
    ...(piece.additional_tracks || []).map((t, i) => ({
      label: t.video_title || `Bonus Track ${i + 2}`,
      pieceTitle: t.video_title || piece.title,
      composer: piece.composer,
      eraName: era.name,
      audio_url: t.audio_url || '',
      youtube_id: t.youtube_id,
      youtube_url: t.youtube_url,
      youtube_music_url: t.youtube_music_url,
      thumbnail_url: t.thumbnail_url,
      duration: t.duration,
      performer: t.performer || piece.performer,
      video_title: t.video_title || piece.title
    }))
  ];

  const state = {
    stage: 0, // 0=Story, 1=Listen, 2=Quiz, 3=Celebrate
    biteIdx: 0,
    trackIdx: 0,
    showFullStory: false,
    videoOpen: false, // Collapsed cleanly on Story, auto-expands on Listen, toggleable anytime!
    quizQueue: questions.map((q, idx) => ({ q, origIdx: idx, isRetry: false })),
    quizPos: 0,
    selectedOpt: null,
    checked: false,
    lastCorrect: false,
    firstTryCorrect: new Set(),
    firstTryAttempted: new Set(),
    rewards: null
  };

  // Smart auto-handoff: never let Concert Narrator and Music talk over each other!
  musicPlayer.setBeforePlayHook(() => stopSpeaking());
  setNarratorBeforePlayHook(() => {
    if (musicPlayer.isPlaying || musicPlayer.isBuffering) musicPlayer.pause();
  });

  // Build persistent lesson shell ONCE so the Music Player Deck NEVER reloads across steps!
  const settings = store.getParentSettings();
  const initialTrack = tracks[0];
  const initialDone = !!store.getActiveProfile().completedPieces[piece.id];

  overlay.innerHTML = `
    <div class="lesson-header" id="lesson-header-slot">
      <button class="lesson-close-btn" id="lesson-close-btn" aria-label="Close lesson">✕</button>
      <div class="lesson-progress-wrap">
        <div class="progress-track">
          <div class="progress-fill" id="lesson-progress-fill" style="width:16%;"></div>
        </div>
      </div>
      <span id="lesson-progress-pct" style="font-size:13px;font-weight:900;color:var(--green-dark);">16%</span>
    </div>

    <div class="lesson-step-pills" id="lesson-steps-slot"></div>

    <!-- PERSISTENT SEAMLESS MUSIC PLAYER DECK -->
    <div class="lesson-mini-dock" id="lesson-music-dock">
      <div class="music-deck" id="music-deck">
        <div class="music-deck-top">
          <div class="music-deck-info">
            <div class="music-deck-thumb-wrap">
              ${initialTrack.thumbnail_url ? `<img id="deck-thumb" src="${escapeHtml(initialTrack.thumbnail_url)}" alt="" class="sticky-listen-thumb" loading="lazy" />` : ''}
              <div class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></div>
            </div>
            <div style="min-width:0;">
              <div id="deck-title" style="font-family:var(--font-display);font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(piece.title)}
              </div>
              <div id="deck-sub" style="font-size:12px;font-weight:700;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(piece.composer)} • ${escapeHtml(initialTrack.performer || era.name)}
              </div>
            </div>
          </div>

          <div class="sticky-listen-actions">
            ${!initialTrack.audio_url ? `
              <button class="quiet-pill-btn" id="deck-video-toggle" title="Show or hide YouTube video">
                🎬 Video
              </button>
            ` : ''}
            ${!settings.kidSafeMode && initialTrack.youtube_music_url ? `
              <a
                id="deck-ytmusic-link"
                href="${escapeHtml(initialTrack.youtube_music_url)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-3d btn-ytmusic btn-sm"
                style="padding:6px 10px;font-size:11.5px;"
              >
                ▶ YT Music
              </a>
            ` : ''}
            <button
              class="btn-3d ${initialDone ? 'btn-gold' : 'btn-outline'} btn-sm"
              id="quick-mark-listened-btn"
              style="padding:6px 10px;font-size:11.5px;"
              ${initialDone ? 'disabled' : ''}
            >
              ${initialDone ? '★ Listened' : '✓ Check Off'}
            </button>
          </div>
        </div>

        <div class="music-deck-controls">
          <button class="skip-btn" id="deck-back-15" aria-label="Rewind 15 seconds">↺ 15s</button>
          <button class="play-circle-btn" id="deck-play-btn" aria-label="Play or pause music">▶</button>
          <button class="skip-btn" id="deck-fwd-15" aria-label="Forward 15 seconds">15s ↻</button>
          <div class="music-scrub-wrap">
            <input type="range" min="0" max="100" value="0" step="1" class="music-scrub" id="deck-scrub" aria-label="Music playback position" />
            <span class="music-time" id="deck-time">0:00 / ${escapeHtml(initialTrack.duration || '0:00')}</span>
          </div>
        </div>

        <div id="deck-error" class="music-deck-error hidden"></div>

        <!-- Mounted once — expands/collapses smoothly without reloading music! -->
        <div class="yt-stage-drawer collapsed" id="lesson-yt-drawer">
          <div id="lesson-yt-stage"></div>
        </div>
      </div>
    </div>

    <div class="lesson-body" id="lesson-body-scroll"></div>

    <div class="lesson-footer" id="lesson-footer-slot"></div>
  `;

  const deckEl = overlay.querySelector('#music-deck');
  const deckPlayBtn = overlay.querySelector('#deck-play-btn');
  const deckScrub = overlay.querySelector('#deck-scrub');
  const deckTime = overlay.querySelector('#deck-time');
  const deckError = overlay.querySelector('#deck-error');
  const ytDrawer = overlay.querySelector('#lesson-yt-drawer');
  const ytStage = overlay.querySelector('#lesson-yt-stage');
  const videoToggleBtn = overlay.querySelector('#deck-video-toggle');
  const quickCheckBtn = overlay.querySelector('#quick-mark-listened-btn');

  function updateVideoDrawer() {
    if (!ytDrawer) return;
    const isNativeAudio = Boolean(tracks[state.trackIdx]?.audio_url);
    const shouldShow = state.videoOpen && !isNativeAudio && state.stage < 3;
    ytDrawer.classList.toggle('collapsed', !shouldShow);
    if (videoToggleBtn) {
      videoToggleBtn.textContent = shouldShow ? '🎬 Hide Video' : '🎬 Video';
      videoToggleBtn.classList.toggle('done', shouldShow);
    }
  }

  function mountTrack(idx, autoplay = false) {
    state.trackIdx = idx;
    const t = tracks[idx] || tracks[0];
    const thumb = overlay.querySelector('#deck-thumb');
    const sub = overlay.querySelector('#deck-sub');
    const ytLink = overlay.querySelector('#deck-ytmusic-link');
    if (thumb && t.thumbnail_url) thumb.src = t.thumbnail_url;
    if (sub) sub.textContent = `${piece.composer} • ${t.performer || era.name}`;
    if (ytLink && t.youtube_music_url) ytLink.href = t.youtube_music_url;
    updateVideoDrawer();
    musicPlayer.mount(t, ytStage, { autoplay });
  }

  // Subscribe to persistent music player ticks & state changes
  const unsubMusic = musicPlayer.subscribe((ms) => {
    if (deckEl) deckEl.classList.toggle('is-playing', ms.isPlaying);
    if (deckPlayBtn) {
      deckPlayBtn.textContent = ms.isBuffering ? '⋯' : ms.isPlaying ? '⏸' : '▶';
    }
    if (deckScrub && ms.duration > 0) {
      deckScrub.max = String(Math.floor(ms.duration));
      deckScrub.value = String(Math.floor(ms.currentTime));
    }
    if (deckTime) {
      const durStr = ms.duration > 0 ? formatAudioTime(ms.duration) : (tracks[state.trackIdx]?.duration || '0:00');
      deckTime.textContent = `${formatAudioTime(ms.currentTime)} / ${durStr}`;
    }
    if (deckError) {
      if (ms.error) {
        deckError.textContent = ms.error;
        deckError.classList.remove('hidden');
      } else {
        deckError.classList.add('hidden');
      }
    }
  });

  // Subscribe to Concert Narrator (MP3) ticks & state changes
  const unsubTts = onTtsChange((_playing, snap) => {
    const btn = overlay.querySelector('[data-tts-toggle]');
    const seek = overlay.querySelector('[data-narrator-seek]');
    const timeEl = overlay.querySelector('[data-narrator-time]');
    const expectedKey = overlay.dataset.ttsKey || '';
    const isThisTrack = snap.currentKey === expectedKey;
    if (btn) {
      btn.textContent = (isThisTrack && snap.isPlaying)
        ? '⏸️ Pause'
        : btn.dataset.idleLabel || '🎙️ Play Story';
    }
    if (seek && isThisTrack && snap.duration > 0) {
      seek.max = String(snap.duration);
      seek.value = String(snap.currentTime);
    }
    if (timeEl && isThisTrack && snap.duration > 0) {
      timeEl.textContent = `${formatAudioTime(snap.currentTime)} / ${formatAudioTime(snap.duration)}`;
    }
  });

  // Persistent Deck button listeners
  overlay.querySelector('#lesson-close-btn')?.addEventListener('click', () => {
    playPop();
    closeLesson();
  });

  deckPlayBtn?.addEventListener('click', () => {
    musicPlayer.togglePlay();
  });
  overlay.querySelector('#deck-back-15')?.addEventListener('click', () => {
    playPop();
    musicPlayer.skip(-15);
  });
  overlay.querySelector('#deck-fwd-15')?.addEventListener('click', () => {
    playPop();
    musicPlayer.skip(15);
  });
  deckScrub?.addEventListener('input', (e) => {
    musicPlayer.seek(Number(e.target.value));
  });
  videoToggleBtn?.addEventListener('click', () => {
    playPop();
    state.videoOpen = !state.videoOpen;
    updateVideoDrawer();
  });
  quickCheckBtn?.addEventListener('click', () => {
    const res = store.toggleListenedQuick(piece);
    if (!res.alreadyDone) {
      playCorrect();
      launchConfetti(1400);
      showToast(`★ Checked off! +${res.xp} XP & +${res.gems} 💎 (Take the quiz for bonus XP!)`, 'success');
      quickCheckBtn.textContent = '★ Listened';
      quickCheckBtn.className = 'btn-3d btn-gold btn-sm';
      quickCheckBtn.disabled = true;
      if (onComplete) onComplete();
    }
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeLesson();
      return;
    }
    if (state.stage === 0 && !state.showFullStory) {
      if (e.key === 'ArrowRight') {
        if (state.biteIdx < storyBites.length - 1) {
          state.biteIdx += 1;
          renderStage();
        } else {
          goToStage(1);
        }
        return;
      }
      if (e.key === 'ArrowLeft' && state.biteIdx > 0) {
        state.biteIdx -= 1;
        renderStage();
        return;
      }
    }
    if (state.stage === 2 && !state.checked && ['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      const currentItem = state.quizQueue[state.quizPos];
      if (currentItem && idx < currentItem.q.options.length) {
        state.selectedOpt = idx;
        playPop();
        renderStage();
      }
    } else if (state.stage === 2 && e.key === 'Enter') {
      if (!state.checked && state.selectedOpt !== null) {
        checkQuizAnswer();
      } else if (state.checked) {
        advanceQuiz();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);

  activeCleanup = () => {
    unsubMusic();
    unsubTts();
    musicPlayer.setBeforePlayHook(null);
    setNarratorBeforePlayHook(null);
    window.removeEventListener('keydown', onKeyDown);
  };

  function calcProgressPct() {
    if (state.stage === 0) {
      const biteFrac = (state.biteIdx + 1) / Math.max(1, storyBites.length);
      return Math.round(8 + biteFrac * 24);
    }
    if (state.stage === 1) {
      const checkedCount = store.getCheckedClues(piece.id).length;
      const totalClues = Math.max(1, (piece.listen_for || []).length);
      return Math.round(35 + (checkedCount / totalClues) * 25);
    }
    if (state.stage === 2) {
      const qFrac = state.quizPos / Math.max(1, state.quizQueue.length);
      return Math.round(62 + qFrac * 33);
    }
    return 100;
  }

  function updateProgressBar() {
    const pct = calcProgressPct();
    const fill = overlay.querySelector('#lesson-progress-fill');
    const lbl = overlay.querySelector('#lesson-progress-pct');
    if (fill) fill.style.width = `${pct}%`;
    if (lbl) lbl.textContent = `${pct}%`;
  }

  function checkQuizAnswer() {
    const item = state.quizQueue[state.quizPos];
    if (!item || state.selectedOpt === null) return;
    const isCorrect = state.selectedOpt === item.q.correctIndex;
    state.checked = true;
    state.lastCorrect = isCorrect;

    if (!state.firstTryAttempted.has(item.origIdx)) {
      state.firstTryAttempted.add(item.origIdx);
      if (isCorrect) state.firstTryCorrect.add(item.origIdx);
    }

    if (isCorrect) {
      playCorrect();
    } else {
      playTryAgain();
      if (!item.isRetry) {
        state.quizQueue.push({ q: item.q, origIdx: item.origIdx, isRetry: true });
      }
    }
    renderStage();
  }

  function advanceQuiz() {
    playPop();
    state.selectedOpt = null;
    state.checked = false;
    state.quizPos += 1;

    if (state.quizPos >= state.quizQueue.length) {
      musicPlayer.pause();
      const cluesChecked = store.getCheckedClues(piece.id);
      state.rewards = store.completePiece(piece, {
        cluesChecked,
        quizCorrect: state.firstTryCorrect.size,
        quizTotal: questions.length
      });
      state.stage = 3;
      playFanfare();
      launchConfetti(2600);
      if (onComplete) onComplete();
    }
    renderStage();
    const scroller = overlay.querySelector('#lesson-body-scroll');
    if (scroller) scroller.scrollTop = 0;
  }

  function findNextPieceInGuide() {
    const flat = guide.eras.flatMap((e) => e.pieces.map((p) => ({ piece: p, era: e })));
    const idx = flat.findIndex((x) => x.piece.id === piece.id);
    if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
    return null;
  }

  function goToStage(nextStage) {
    if (nextStage !== state.stage) {
      stopSpeaking();
    }
    state.stage = nextStage;
    // Automatically expand Video drawer on Stage 1 (Listen), collapse cleanly on Story/Quiz
    // while keeping the YouTube audio streaming completely uninterrupted!
    if (nextStage === 1) {
      state.videoOpen = true;
    } else if (nextStage === 2 || nextStage === 3) {
      state.videoOpen = false;
    }
    if (deckEl) deckEl.classList.toggle('compact-quiz', nextStage === 2);
    updateVideoDrawer();
    renderStage();
    const scroller = overlay.querySelector('#lesson-body-scroll');
    if (scroller) scroller.scrollTop = 0;
  }

  function renderStage() {
    const profile = store.getActiveProfile();
    const navState = getNarratorState();
    updateProgressBar();

    // Hide music dock & step pills on final Celebration screen
    const stepsSlot = overlay.querySelector('#lesson-steps-slot');
    const musicDock = overlay.querySelector('#lesson-music-dock');
    const bodySlot = overlay.querySelector('#lesson-body-scroll');
    const footerSlot = overlay.querySelector('#lesson-footer-slot');

    // Stage 0 (Story): put Concert Narrator ("Play Story") FIRST — hide music deck unless already playing!
    // Stage 1 (Listen) & Stage 2 (Quiz): show persistent Music Player Deck seamlessly!
    // Stage 3 (Rewards): hide both dock and step pills.
    if (musicDock) {
      const hideDock = state.stage >= 3 || (state.stage === 0 && !musicPlayer.isPlaying && !musicPlayer.isBuffering);
      musicDock.classList.toggle('dock-hidden', hideDock);
    }

    if (stepsSlot) {
      if (state.stage >= 3) {
        stepsSlot.classList.add('hidden');
      } else {
        stepsSlot.classList.remove('hidden');
        const stepLabels = ['1. Story', '2. Listen', '3. Quiz', '4. Rewards'];
        stepsSlot.innerHTML = stepLabels.map((lbl, idx) => {
          const cls = idx === state.stage ? 'active' : idx < state.stage ? 'done' : '';
          return `<button class="lesson-step-pill ${cls}" ${idx < 3 ? `data-jump-stage="${idx}"` : 'disabled'}>${lbl}</button>`;
        }).join('');
        stepsSlot.querySelectorAll('[data-jump-stage]').forEach((btn) => {
          btn.addEventListener('click', () => {
            playPop();
            goToStage(Number(btn.dataset.jumpStage));
          });
        });
      }
    }

    let bodyHtml = '';
    let footerClass = '';
    let footerHtml = '';

    // ------------------------------------------------------------------
    // STAGE 0: STORY BITES + PRE-GENERATED CONCERT NARRATOR
    // ------------------------------------------------------------------
    if (state.stage === 0) {
      const currentBite = storyBites[state.biteIdx];
      const storyTrackKey = `piece-${piece.id}`;
      const isPlayingStory = navState.currentKey === storyTrackKey && navState.isPlaying;
      const textToRead = `${piece.title} by ${piece.composer}. ${piece.lecture}`;

      overlay.dataset.ttsKey = storyTrackKey;
      overlay.dataset.ttsAudio = piece.lecture_audio || '';
      overlay.dataset.ttsText = textToRead;

      bodyHtml = `
        <div class="lesson-stage">
          <div style="display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <div>
              <h2 style="font-size:21px;">${escapeHtml(piece.title)}</h2>
              <div style="font-size:13px;font-weight:700;color:var(--text-muted);">
                ${escapeHtml(piece.composer)} • ${meta.icon} ${escapeHtml(era.name)} (${escapeHtml(piece.year || '')}) • ⏱ ${escapeHtml(piece.duration || '')}
              </div>
            </div>
          </div>

          <div class="narrator-player">
            <button class="btn-3d btn-blue btn-sm" data-tts-toggle data-idle-label="🎙️ Play Story">
              ${isPlayingStory ? '⏸️ Pause' : '🎙️ Play Story'}
            </button>
            <div class="narrator-progress-wrap">
              <div class="narrator-meta">
                <span>🎼 Concert Narrator</span>
                <span data-narrator-time>${navState.currentKey === storyTrackKey && navState.duration > 0 ? `${formatAudioTime(navState.currentTime)} / ${formatAudioTime(navState.duration)}` : 'Ready'}</span>
              </div>
              <input type="range" min="0" max="${navState.currentKey === storyTrackKey && navState.duration > 0 ? navState.duration : 100}" value="${navState.currentKey === storyTrackKey ? navState.currentTime : 0}" step="0.5" class="narrator-seek" data-narrator-seek aria-label="Narration progress" />
            </div>
            <button class="quiet-pill-btn" id="toggle-full-story-btn">
              ${state.showFullStory ? 'Cards' : 'All'}
            </button>
          </div>

          <div class="story-card-full rich-text" id="story-swipe-card">
            <div class="story-card-header">
              <span style="font-size:12px;font-weight:900;text-transform:uppercase;color:${meta.dark};">
                ${state.showFullStory ? 'Full Concert Story' : `Part ${state.biteIdx + 1} of ${storyBites.length}`}
              </span>
              ${!state.showFullStory && storyBites.length > 1 ? `<span class="story-swipe-hint">← Swipe →</span>` : ''}
            </div>
            ${renderMarkdown(state.showFullStory ? piece.lecture : currentBite)}
          </div>

          ${!state.showFullStory && storyBites.length > 1 ? `
            <div class="story-swipe-bar" aria-label="Story part navigation">
              <button class="story-nav-arrow" id="story-prev-arrow" ${state.biteIdx === 0 ? 'disabled' : ''} aria-label="Previous story part">‹</button>
              <div class="story-bite-dots">
                ${storyBites.map((_, i) => `
                  <button class="bite-dot ${i === state.biteIdx ? 'active' : i < state.biteIdx ? 'done' : ''}" data-bite-dot="${i}" aria-label="Story part ${i + 1}"></button>
                `).join('')}
              </div>
              <button class="story-nav-arrow" id="story-next-arrow" aria-label="Next story part">›</button>
            </div>
          ` : ''}
        </div>
      `;

      footerHtml = `
        <button class="btn-3d btn-green btn-block" id="story-to-listen-btn">
          🎧 Listen &amp; Spot Clues →
        </button>
      `;
    }

    // ------------------------------------------------------------------
    // STAGE 1: ACTIVE LISTENING + EAR DETECTIVE CHECKLIST
    // ------------------------------------------------------------------
    else if (state.stage === 1) {
      const checkedClues = store.getCheckedClues(piece.id);
      const clues = piece.listen_for || [];
      const cluesTrackKey = `clues-${piece.id}`;
      const isPlayingClues = navState.currentKey === cluesTrackKey && navState.isPlaying;
      const cluesTextForTts = `Listen for these ${clues.length} clues in ${piece.title}. ` +
        clues.map((c, i) => `Clue ${i + 1}: ${c.label}. ${c.detail}`).join(' ');
      overlay.dataset.ttsKey = cluesTrackKey;
      overlay.dataset.ttsAudio = piece.clues_audio || '';
      overlay.dataset.ttsText = cluesTextForTts;

      bodyHtml = `
        <div class="lesson-stage">
          ${tracks.length > 1 ? `
            <div class="track-switcher">
              ${tracks.map((t, i) => `
                <button class="quiet-pill-btn ${i === state.trackIdx ? 'done' : ''}" data-track-idx="${i}">
                  🎵 ${escapeHtml(t.label)} (${escapeHtml(t.duration || '')})
                </button>
              `).join('')}
            </div>
          ` : ''}

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <h3 style="font-size:17px;">🔎 Ear Detective Clues <span id="clue-count-span" style="color:var(--text-muted);font-weight:700;font-size:14px;">(${checkedClues.length}/${clues.length})</span></h3>
              <div style="font-size:13px;font-weight:700;color:var(--text-muted);">Press ▶ above to play seamlessly while tapping each clue you hear</div>
            </div>
            <button class="btn-3d btn-blue btn-sm" data-tts-toggle data-idle-label="🎙️ Play Clues">
              ${isPlayingClues ? '⏸️ Pause' : '🎙️ Play Clues'}
            </button>
          </div>

          <div class="clue-list">
            ${clues.map((clue, idx) => {
              const isChecked = checkedClues.includes(idx);
              return `
                <button class="clue-card ${isChecked ? 'checked' : ''}" data-clue-idx="${idx}" aria-pressed="${isChecked}">
                  <div class="clue-check">${isChecked ? '✓' : idx + 1}</div>
                  <div>
                    <div class="clue-label">${escapeHtml(stripMarkdown(clue.label))}</div>
                    <div class="clue-detail rich-text">${renderMarkdown(clue.detail)}</div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;

      footerHtml = `
        <button class="btn-3d btn-outline btn-sm" id="listen-back-btn">← Story</button>
        <button class="btn-3d btn-green" id="listen-next-btn">
          🕵️ Start Ear Detective Quiz →
        </button>
      `;
    }

    // ------------------------------------------------------------------
    // STAGE 2: EAR DETECTIVE QUIZ (MUSIC CAN KEEP PLAYING SEAMLESSLY!)
    // ------------------------------------------------------------------
    else if (state.stage === 2) {
      const item = state.quizQueue[state.quizPos];
      const q = item.q;
      const pipMood = !state.checked ? 'thinking' : state.lastCorrect ? 'celebrate' : 'encourage';

      bodyHtml = `
        <div class="lesson-stage">
          <div style="display:flex;align-items:center;gap:12px;">
            ${renderPip({ mood: pipMood, equipped: profile.equippedOutfits, size: 64 })}
            <div>
              <span class="quiz-tag">${item.isRetry ? '🔁 Try Again for Mastery' : escapeHtml(q.tag)}</span>
              <div style="font-size:13px;font-weight:800;color:var(--text-muted);">
                Question ${state.quizPos + 1} of ${state.quizQueue.length}
              </div>
            </div>
          </div>

          <div class="quiz-question-card">
            <h2 class="quiz-prompt">${escapeHtml(q.prompt).replace(/\n/g, '<br><br>')}</h2>
          </div>

          <div class="quiz-options ${q.options.every((o) => o.length < 28) ? 'two-col' : ''}">
            ${q.options.map((opt, idx) => {
              let cls = '';
              if (state.checked) {
                if (idx === q.correctIndex) cls = 'correct';
                else if (idx === state.selectedOpt && !state.lastCorrect) cls = 'wrong';
              } else if (idx === state.selectedOpt) {
                cls = 'selected';
              }
              return `
                <button class="quiz-option ${cls}" data-quiz-opt="${idx}" ${state.checked ? 'disabled' : ''}>
                  <span class="quiz-option-key">${idx + 1}</span>
                  <span>${escapeHtml(opt)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;

      if (!state.checked) {
        footerHtml = `
          <button class="btn-3d btn-outline btn-sm" id="quiz-back-listen-btn">← Clues</button>
          <button class="btn-3d btn-green" id="quiz-check-btn" ${state.selectedOpt === null ? 'disabled' : ''}>
            Check Answer
          </button>
        `;
      } else if (state.lastCorrect) {
        footerClass = 'feedback-correct';
        footerHtml = `
          <div class="feedback-msg">
            <span class="feedback-icon">🎉</span>
            <div>
              <div class="feedback-title">Spot on! +10 XP</div>
              <div class="feedback-detail">${escapeHtml(q.explanation)}</div>
            </div>
          </div>
          <button class="btn-3d btn-green" id="quiz-continue-btn">Continue →</button>
        `;
      } else {
        footerClass = 'feedback-wrong';
        footerHtml = `
          <div class="feedback-msg">
            <span class="feedback-icon">💡</span>
            <div>
              <div class="feedback-title">Good try! We'll revisit this one.</div>
              <div class="feedback-detail">${escapeHtml(q.explanation)}</div>
            </div>
          </div>
          <button class="btn-3d btn-red" id="quiz-continue-btn">Got it →</button>
        `;
      }
    }

    // ------------------------------------------------------------------
    // STAGE 3: CELEBRATION & REWARDS SCREEN
    // ------------------------------------------------------------------
    else if (state.stage === 3 && state.rewards) {
      const r = state.rewards;
      const nextItem = findNextPieceInGuide();

      bodyHtml = `
        <div class="lesson-stage celebration-stage">
          <div class="celebration-pip">
            ${renderPip({ mood: 'celebrate', equipped: profile.equippedOutfits, size: 148 })}
          </div>
          <div>
            <h2 style="font-size:28px;color:var(--green-dark);margin-bottom:6px;">
              ${r.isPerfect ? '🌟 Perfect Ear Detective!' : '🎵 Lesson Complete!'}
            </h2>
            <p style="font-size:16px;font-weight:800;color:var(--text-muted);">
              You explored <strong>${escapeHtml(piece.title)}</strong> by ${escapeHtml(piece.composer)}!
            </p>
          </div>

          <div class="reward-cards">
            <div class="reward-card xp">
              <div class="reward-label">Total XP</div>
              <div class="reward-val">+${r.totalXp}</div>
            </div>
            <div class="reward-card gems">
              <div class="reward-label">Note Gems</div>
              <div class="reward-val">+${r.gemsEarned} 💎</div>
            </div>
            <div class="reward-card acc">
              <div class="reward-label">Quiz Score</div>
              <div class="reward-val">${r.accuracy}%</div>
            </div>
          </div>

          ${r.streakLitNow ? `
            <div class="unlock-banner" style="background:#fff4e5;border-color:var(--orange);">
              🔥 Streak Extended! You're on a <strong>${r.streak}-day</strong> listening streak!
            </div>
          ` : ''}

          ${r.newlyUnlockedBadges.length ? `
            <div class="unlock-banner">
              🏅 New Badge${r.newlyUnlockedBadges.length > 1 ? 's' : ''} Unlocked:
              ${r.newlyUnlockedBadges.map((b) => `<strong>${b.icon} ${escapeHtml(b.title)}</strong>`).join(' • ')}
            </div>
          ` : ''}
        </div>
      `;

      footerHtml = `
        <button class="btn-3d btn-outline" id="celebrate-path-btn">Back to Path</button>
        ${nextItem ? `
          <button class="btn-3d btn-green" id="celebrate-next-btn">
            Next: ${escapeHtml(nextItem.piece.title.slice(0, 22))}${nextItem.piece.title.length > 22 ? '…' : ''} →
          </button>
        ` : `
          <button class="btn-3d btn-gold" id="celebrate-path-btn-2">🎉 Amazing!</button>
        `}
      `;
    }

    if (bodySlot) bodySlot.innerHTML = bodyHtml;
    if (footerSlot) {
      footerSlot.className = `lesson-footer ${footerClass}`;
      footerSlot.innerHTML = `<div class="lesson-footer-inner">${footerHtml}</div>`;
    }

    // Wire stage-specific events (persistent deck events stay attached!)
    bodySlot?.querySelector('[data-tts-toggle]')?.addEventListener('click', () => {
      toggleNarration(overlay.dataset.ttsKey || '', overlay.dataset.ttsText || '', overlay.dataset.ttsAudio || '');
    });
    bodySlot?.querySelector('[data-narrator-seek]')?.addEventListener('input', (e) => {
      seekNarration(Number(e.target.value));
    });

    // Stage 0 — Phone-first touch swipe + dots + desktop arrows + 1-tap Listen CTA
    bodySlot?.querySelector('#toggle-full-story-btn')?.addEventListener('click', () => {
      state.showFullStory = !state.showFullStory;
      renderStage();
    });
    bodySlot?.querySelectorAll('[data-bite-dot]').forEach((dot) => {
      dot.addEventListener('click', () => {
        state.biteIdx = Number(dot.dataset.biteDot);
        renderStage();
      });
    });
    bodySlot?.querySelector('#story-prev-arrow')?.addEventListener('click', () => {
      if (state.biteIdx > 0) {
        state.biteIdx -= 1;
        renderStage();
      }
    });
    bodySlot?.querySelector('#story-next-arrow')?.addEventListener('click', () => {
      if (state.biteIdx < storyBites.length - 1) {
        state.biteIdx += 1;
        renderStage();
      } else {
        goToStage(1);
      }
    });
    const swipeCard = bodySlot?.querySelector('#story-swipe-card');
    if (swipeCard && !state.showFullStory) {
      let startX = 0;
      let startY = 0;
      swipeCard.addEventListener('touchstart', (e) => {
        const t = e.changedTouches?.[0];
        if (!t) return;
        startX = t.clientX;
        startY = t.clientY;
      }, { passive: true });
      swipeCard.addEventListener('touchend', (e) => {
        const t = e.changedTouches?.[0];
        if (!t) return;
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        // Horizontal swipe threshold (42px, clearly more horizontal than vertical scroll)
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) {
            if (state.biteIdx < storyBites.length - 1) {
              state.biteIdx += 1;
              renderStage();
            } else {
              goToStage(1);
            }
          } else if (dx > 0 && state.biteIdx > 0) {
            state.biteIdx -= 1;
            renderStage();
          }
        }
      }, { passive: true });
    }
    footerSlot?.querySelector('#story-to-listen-btn')?.addEventListener('click', () => {
      goToStage(1);
    });

    // Stage 1
    bodySlot?.querySelectorAll('[data-track-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPop();
        const nextIdx = Number(btn.dataset.trackIdx);
        if (nextIdx !== state.trackIdx) {
          mountTrack(nextIdx, true);
          renderStage();
        }
      });
    });

    bodySlot?.querySelectorAll('[data-clue-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.clueIdx);
        const res = store.toggleClue(piece.id, idx);
        if (res.checked) playClueDing(idx);
        else playPop();

        card.classList.toggle('checked', res.checked);
        card.setAttribute('aria-pressed', String(res.checked));
        const checkBox = card.querySelector('.clue-check');
        if (checkBox) checkBox.textContent = res.checked ? '✓' : String(idx + 1);
        const totalClues = (piece.listen_for || []).length;
        const nowCount = store.getCheckedClues(piece.id).length;
        const badge = bodySlot.querySelector('#clue-count-span');
        if (badge) badge.textContent = `(${nowCount}/${totalClues})`;
        updateProgressBar();
      });
    });

    footerSlot?.querySelector('#listen-back-btn')?.addEventListener('click', () => {
      playPop();
      goToStage(0);
    });
    footerSlot?.querySelector('#listen-next-btn')?.addEventListener('click', () => {
      playPop();
      goToStage(2);
    });

    // Stage 2
    bodySlot?.querySelectorAll('[data-quiz-opt]').forEach((optBtn) => {
      optBtn.addEventListener('click', () => {
        playPop();
        state.selectedOpt = Number(optBtn.dataset.quizOpt);
        renderStage();
      });
    });
    footerSlot?.querySelector('#quiz-back-listen-btn')?.addEventListener('click', () => {
      playPop();
      goToStage(1);
    });
    footerSlot?.querySelector('#quiz-check-btn')?.addEventListener('click', checkQuizAnswer);
    footerSlot?.querySelector('#quiz-continue-btn')?.addEventListener('click', advanceQuiz);

    // Stage 3
    footerSlot?.querySelector('#celebrate-path-btn')?.addEventListener('click', () => {
      playPop();
      closeLesson();
    });
    footerSlot?.querySelector('#celebrate-path-btn-2')?.addEventListener('click', () => {
      playPop();
      closeLesson();
    });
    footerSlot?.querySelector('#celebrate-next-btn')?.addEventListener('click', () => {
      playPop();
      const next = findNextPieceInGuide();
      if (next && onOpenNext) {
        onOpenNext(next.piece.id, next.era.id);
      } else {
        closeLesson();
      }
    });
  }

  // Mount track once into the persistent deck, then render initial stage
  mountTrack(0, false);
  renderStage();
}

/**
 * Launch the 5-question Era Boss Challenge!
 */
export function openEraBossLesson(era, guide, { onComplete }) {
  closeLesson();

  const overlay = document.getElementById('lesson-overlay');
  if (!overlay) return;
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  const meta = getEraMeta(era.id);
  const questions = generateEraBossQuiz(era, guide, String(Date.now()).slice(-4));

  const state = {
    pos: 0,
    selectedOpt: null,
    checked: false,
    lastCorrect: false,
    score: 0,
    finished: false,
    result: null
  };

  function check() {
    const q = questions[state.pos];
    if (!q || state.selectedOpt === null) return;
    state.checked = true;
    state.lastCorrect = state.selectedOpt === q.correctIndex;
    if (state.lastCorrect) {
      state.score += 1;
      playCorrect();
    } else {
      playTryAgain();
    }
    render();
  }

  function next() {
    playPop();
    state.selectedOpt = null;
    state.checked = false;
    state.pos += 1;
    if (state.pos >= questions.length) {
      state.finished = true;
      state.result = store.completeEraBoss(era.id, { score: state.score, total: questions.length });
      if (state.result.passed) {
        playFanfare();
        launchConfetti(2800);
      }
      if (onComplete) onComplete();
    }
    render();
  }

  function render() {
    const profile = store.getActiveProfile();
    const pct = state.finished ? 100 : Math.round((state.pos / Math.max(1, questions.length)) * 100);

    let bodyHtml = '';
    let footerClass = '';
    let footerHtml = '';

    if (!state.finished) {
      const q = questions[state.pos];
      const pipMood = !state.checked ? 'thinking' : state.lastCorrect ? 'celebrate' : 'encourage';

      bodyHtml = `
        <div class="lesson-stage">
          <div style="display:flex;align-items:center;gap:12px;">
            ${renderPip({ mood: pipMood, equipped: profile.equippedOutfits, size: 68 })}
            <div>
              <span class="quiz-tag" style="background:${meta.color};color:#fff;">
                🛡️ ${escapeHtml(era.name)} Boss Challenge
              </span>
              <div style="font-size:13px;font-weight:800;color:var(--text-muted);">
                Question ${state.pos + 1} of ${questions.length} • Score: ${state.score}
              </div>
            </div>
          </div>

          <div class="quiz-question-card">
            <h2 class="quiz-prompt">${escapeHtml(q.prompt).replace(/\n/g, '<br><br>')}</h2>
          </div>

          <div class="quiz-options">
            ${q.options.map((opt, idx) => {
              let cls = '';
              if (state.checked) {
                if (idx === q.correctIndex) cls = 'correct';
                else if (idx === state.selectedOpt && !state.lastCorrect) cls = 'wrong';
              } else if (idx === state.selectedOpt) {
                cls = 'selected';
              }
              return `
                <button class="quiz-option ${cls}" data-boss-opt="${idx}" ${state.checked ? 'disabled' : ''}>
                  <span class="quiz-option-key">${idx + 1}</span>
                  <span>${escapeHtml(opt)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;

      if (!state.checked) {
        footerHtml = `
          <span style="font-size:13px;font-weight:800;color:var(--text-muted);">Pass with 60%+ to win!</span>
          <button class="btn-3d btn-purple" id="boss-check-btn" ${state.selectedOpt === null ? 'disabled' : ''}>
            Check Answer
          </button>
        `;
      } else if (state.lastCorrect) {
        footerClass = 'feedback-correct';
        footerHtml = `
          <div class="feedback-msg">
            <span class="feedback-icon">⚡</span>
            <div>
              <div class="feedback-title">Awesome!</div>
              <div class="feedback-detail">${escapeHtml(q.explanation)}</div>
            </div>
          </div>
          <button class="btn-3d btn-green" id="boss-next-btn">Next →</button>
        `;
      } else {
        footerClass = 'feedback-wrong';
        footerHtml = `
          <div class="feedback-msg">
            <span class="feedback-icon">💡</span>
            <div>
              <div class="feedback-title">Good effort!</div>
              <div class="feedback-detail">${escapeHtml(q.explanation)}</div>
            </div>
          </div>
          <button class="btn-3d btn-red" id="boss-next-btn">Next →</button>
        `;
      }
    } else {
      const r = state.result;
      bodyHtml = `
        <div class="lesson-stage celebration-stage">
          <div class="celebration-pip">
            ${renderPip({ mood: r.passed ? 'celebrate' : 'encourage', equipped: profile.equippedOutfits, size: 148 })}
          </div>
          <div>
            <h2 style="font-size:28px;color:${r.passed ? 'var(--purple-dark)' : 'var(--orange-dark)'};margin-bottom:6px;">
              ${r.passed ? `🏆 ${escapeHtml(era.name)} Boss Mastered!` : '💪 Great Practice Run!'}
            </h2>
            <p style="font-size:16px;font-weight:800;color:var(--text-muted);">
              You scored <strong>${state.score} out of ${questions.length}</strong>!
              ${r.passed ? 'Pip salutes your super musical ears!' : 'Explore a couple more pieces in this era and try again!'}
            </p>
          </div>
          <div class="reward-cards">
            <div class="reward-card xp">
              <div class="reward-label">XP Earned</div>
              <div class="reward-val">+${r.xpEarned}</div>
            </div>
            <div class="reward-card gems">
              <div class="reward-label">Note Gems</div>
              <div class="reward-val">+${r.gemsEarned} 💎</div>
            </div>
            <div class="reward-card acc">
              <div class="reward-label">Score</div>
              <div class="reward-val">${state.score}/${questions.length}</div>
            </div>
          </div>
        </div>
      `;
      footerHtml = `
        <button class="btn-3d btn-outline" id="boss-retry-btn">Try Again</button>
        <button class="btn-3d btn-green" id="boss-done-btn">Back to Path</button>
      `;
    }

    overlay.innerHTML = `
      <div class="lesson-header">
        <button class="lesson-close-btn" id="boss-close-btn" aria-label="Close boss quiz">✕</button>
        <div class="lesson-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill purple" style="width:${pct}%;"></div>
          </div>
        </div>
        <span style="font-size:13px;font-weight:900;color:var(--purple-dark);">${pct}%</span>
      </div>
      <div class="lesson-body">${bodyHtml}</div>
      <div class="lesson-footer ${footerClass}">
        <div class="lesson-footer-inner">${footerHtml}</div>
      </div>
    `;

    overlay.querySelector('#boss-close-btn')?.addEventListener('click', closeLesson);
    overlay.querySelector('#boss-done-btn')?.addEventListener('click', closeLesson);
    overlay.querySelector('#boss-retry-btn')?.addEventListener('click', () => {
      openEraBossLesson(era, guide, { onComplete });
    });
    overlay.querySelectorAll('[data-boss-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPop();
        state.selectedOpt = Number(btn.dataset.bossOpt);
        render();
      });
    });
    overlay.querySelector('#boss-check-btn')?.addEventListener('click', check);
    overlay.querySelector('#boss-next-btn')?.addEventListener('click', next);
  }

  render();
}
