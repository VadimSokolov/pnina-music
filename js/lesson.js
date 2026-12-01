// Full-Screen Duolingo-Style 4-Step Interactive Piece Lesson & Era Boss Challenge

import { playClueDing, playCorrect, playFanfare, playPop, playTryAgain } from './audio.js';
import { getEraMeta } from './eras-meta.js';
import { renderPip } from './mascot.js';
import { generateEraBossQuiz, generatePieceQuiz } from './quiz.js';
import { store } from './store.js';
import {
  formatAudioTime,
  getNarratorState,
  onTtsChange,
  seekNarration,
  stopSpeaking,
  toggleNarration
} from './tts.js';
import { escapeHtml, launchConfetti, renderMarkdown, showToast, splitStoryBites, stripMarkdown } from './utils.js';

let activeCleanup = null;

export function closeLesson() {
  stopSpeaking();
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
 * Stage 0: Story Bites + Read-Aloud
 * Stage 1: Embedded YouTube Player + Interactive "Listen For" Detective Clues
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
    // Quiz state (with Duolingo-style retry queue for missed questions)
    quizQueue: questions.map((q, idx) => ({ q, origIdx: idx, isRetry: false })),
    quizPos: 0,
    selectedOpt: null,
    checked: false,
    lastCorrect: false,
    firstTryCorrect: new Set(),
    firstTryAttempted: new Set(),
    rewards: null
  };

  const unsubTts = onTtsChange((_playing, snap) => {
    const btn = overlay.querySelector('[data-tts-toggle]');
    const seek = overlay.querySelector('[data-narrator-seek]');
    const timeEl = overlay.querySelector('[data-narrator-time]');
    const expectedKey = overlay.dataset.ttsKey || '';
    const isThisTrack = snap.currentKey === expectedKey;
    if (btn) {
      btn.textContent = (isThisTrack && snap.isPlaying)
        ? '⏸️ Pause Narrator'
        : btn.dataset.idleLabel || '🎙️ Listen to Story';
    }
    if (seek && isThisTrack && snap.duration > 0) {
      seek.max = String(snap.duration);
      seek.value = String(snap.currentTime);
    }
    if (timeEl && isThisTrack && snap.duration > 0) {
      timeEl.textContent = `${formatAudioTime(snap.currentTime)} / ${formatAudioTime(snap.duration)}`;
    }
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeLesson();
      return;
    }
    if (state.stage === 2 && !state.checked && ['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      const currentItem = state.quizQueue[state.quizPos];
      if (currentItem && idx < currentItem.q.options.length) {
        state.selectedOpt = idx;
        playPop();
        render();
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
    unsubTts();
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
      // Duolingo magic: re-queue missed question at the end for mastery!
      if (!item.isRetry) {
        state.quizQueue.push({ q: item.q, origIdx: item.origIdx, isRetry: true });
      }
    }
    render();
  }

  function advanceQuiz() {
    playPop();
    state.selectedOpt = null;
    state.checked = false;
    state.quizPos += 1;

    if (state.quizPos >= state.quizQueue.length) {
      // Finished! Award rewards!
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
    render();
  }

  function findNextPieceInGuide() {
    const flat = guide.eras.flatMap((e) => e.pieces.map((p) => ({ piece: p, era: e })));
    const idx = flat.findIndex((x) => x.piece.id === piece.id);
    if (idx >= 0 && idx + 1 < flat.length) return flat[idx + 1];
    return null;
  }

  function render() {
    const profile = store.getActiveProfile();
    const settings = store.getParentSettings();
    const pct = calcProgressPct();
    const navState = getNarratorState();

    const stepLabels = ['1. Story', '2. Listen', '3. Quiz', '4. Rewards'];
    const stepPillsHtml = stepLabels.map((lbl, idx) => {
      const cls = idx === state.stage ? 'active' : idx < state.stage ? 'done' : '';
      return `<button class="lesson-step-pill ${cls}" ${idx < 3 && state.stage < 3 ? `data-jump-stage="${idx}"` : 'disabled'}>${lbl}</button>`;
    }).join('');

    let bodyHtml = '';
    let footerClass = '';
    let footerHtml = '';

    // ------------------------------------------------------------------
    // STAGE 0: STORY BITES + PRE-GENERATED AI CONCERT NARRATOR
    // ------------------------------------------------------------------
    if (state.stage === 0) {
      const currentBite = storyBites[state.biteIdx];
      const storyTrackKey = `piece-${piece.id}`;
      const isPlayingStory = navState.currentKey === storyTrackKey && navState.isPlaying;
      const textToRead = `${piece.title} by ${piece.composer}. ${piece.lecture}`;

      bodyHtml = `
        <div class="lesson-stage">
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
              ${state.showFullStory ? 'Bite View' : 'Full Story'}
            </button>
          </div>

          <div class="pip-dialogue">
            <div class="pip-avatar-box">
              ${renderPip({ mood: 'happy', equipped: profile.equippedOutfits, size: 78 })}
            </div>
            <div class="speech-bubble rich-text">
              <div style="font-size:12px;font-weight:900;text-transform:uppercase;color:var(--green-dark);margin-bottom:6px;">
                ${state.showFullStory
                  ? 'Pip\'s Concert-Lecture Story'
                  : `Story Bite ${state.biteIdx + 1} of ${storyBites.length}`}
              </div>
              ${renderMarkdown(state.showFullStory ? piece.lecture : currentBite)}
            </div>
          </div>

          ${!state.showFullStory && storyBites.length > 1 ? `
            <div class="story-bite-dots" aria-label="Story bite progress">
              ${storyBites.map((_, i) => `
                <button class="bite-dot ${i === state.biteIdx ? 'active' : i < state.biteIdx ? 'done' : ''}" data-bite-dot="${i}" aria-label="Story part ${i + 1}"></button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;

      const isLastBite = state.showFullStory || state.biteIdx >= storyBites.length - 1;
      footerHtml = `
        <button class="btn-3d btn-outline btn-sm" id="story-prev-btn" ${state.biteIdx === 0 || state.showFullStory ? 'disabled' : ''}>
          ← Back
        </button>
        <button class="btn-3d btn-green" id="story-next-btn">
          ${isLastBite ? '🎧 Press Play & Listen →' : 'Next Story Bite →'}
        </button>
      `;

      // Store narration track key & fallback text
      overlay.dataset.ttsKey = storyTrackKey;
      overlay.dataset.ttsText = textToRead;
    }

    // ------------------------------------------------------------------
    // STAGE 1: EMBEDDED YOUTUBE + INTERACTIVE "LISTEN FOR" CHECKLIST
    // ------------------------------------------------------------------
    else if (state.stage === 1) {
      const checkedClues = store.getCheckedClues(piece.id);
      const clues = piece.listen_for || [];
      const online = navigator.onLine !== false;
      const activeTrack = tracks[state.trackIdx] || tracks[0];
      const embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(activeTrack.youtube_id)}?rel=0&modestbranding=1`;

      const cluesTrackKey = `clues-${piece.id}`;
      const isPlayingClues = navState.currentKey === cluesTrackKey && navState.isPlaying;
      const cluesTextForTts = `Listen for these ${clues.length} clues in ${piece.title}. ` +
        clues.map((c, i) => `Clue ${i + 1}: ${c.label}. ${c.detail}`).join(' ');
      overlay.dataset.ttsKey = cluesTrackKey;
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

          <div class="video-frame-wrap">
            ${online ? `
              <iframe
                src="${embedUrl}"
                title="${escapeHtml(activeTrack.video_title || piece.title)}"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
                referrerpolicy="strict-origin-when-cross-origin"
              ></iframe>
            ` : `
              <div class="video-offline-card">
                <div style="font-size:44px;margin-bottom:8px;">📡</div>
                <h3 style="color:#fff;margin-bottom:6px;">You're Offline Right Now</h3>
                <p style="font-size:14px;opacity:0.9;max-width:340px;">
                  YouTube playback needs internet, but you can still read the concert story, explore the Listen For clues, and earn XP on the Ear Detective Quiz!
                </p>
              </div>
            `}
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
            <div>
              <h3 style="font-size:17px;">🔎 Ear Detective Clues <span id="clue-count-span" style="color:var(--text-muted);font-weight:700;font-size:14px;">(${checkedClues.length}/${clues.length})</span></h3>
              <div style="font-size:13px;font-weight:700;color:var(--text-muted);">Tap each clue when you hear it in the music</div>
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
    // STAGE 2: EAR DETECTIVE QUIZ (DUOLINGO FEEDBACK & RETRY LOOP)
    // ------------------------------------------------------------------
    else if (state.stage === 2) {
      const item = state.quizQueue[state.quizPos];
      const q = item.q;
      const pipMood = !state.checked ? 'thinking' : state.lastCorrect ? 'celebrate' : 'encourage';

      bodyHtml = `
        <div class="lesson-stage">
          <div style="display:flex;align-items:center;gap:12px;">
            ${renderPip({ mood: pipMood, equipped: profile.equippedOutfits, size: 68 })}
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
          <button class="btn-3d btn-outline btn-sm" id="quiz-back-listen-btn">🎧 Replay Music</button>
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

    const activeTrack = tracks[state.trackIdx] || tracks[0];
    const isListened = !!profile.completedPieces[piece.id];
    const stickyMiniBarHtml = state.stage <= 1 ? `
      <div class="lesson-mini-dock">
        <div class="sticky-listen-bar">
          <div class="sticky-listen-info">
            ${activeTrack.thumbnail_url ? `<img src="${escapeHtml(activeTrack.thumbnail_url)}" alt="" class="sticky-listen-thumb" loading="lazy" />` : ''}
            <div style="min-width:0;">
              <div style="font-family:var(--font-display);font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(piece.title)}
              </div>
              <div style="font-size:12px;font-weight:700;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(piece.composer)} • ${escapeHtml(activeTrack.duration || '')}
              </div>
            </div>
          </div>
          <div class="sticky-listen-actions">
            ${!settings.kidSafeMode && activeTrack.youtube_music_url ? `
              <a
                href="${escapeHtml(activeTrack.youtube_music_url)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-3d btn-ytmusic btn-sm"
              >
                ▶ YouTube Music
              </a>
            ` : ''}
            <button
              class="btn-3d ${isListened ? 'btn-gold' : 'btn-outline'} btn-sm"
              id="quick-mark-listened-btn"
              ${isListened ? 'disabled' : ''}
            >
              ${isListened ? '★ Listened' : '✓ Check Off'}
            </button>
          </div>
        </div>
      </div>
    ` : '';

    overlay.innerHTML = `
      <div class="lesson-header">
        <button class="lesson-close-btn" id="lesson-close-btn" aria-label="Close lesson">✕</button>
        <div class="lesson-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
        <span style="font-size:13px;font-weight:900;color:var(--green-dark);">${pct}%</span>
      </div>

      ${state.stage < 3 ? `<div class="lesson-step-pills">${stepPillsHtml}</div>` : ''}
      ${stickyMiniBarHtml}

      <div class="lesson-body" id="lesson-body-scroll">
        ${bodyHtml}
      </div>

      <div class="lesson-footer ${footerClass}">
        <div class="lesson-footer-inner">
          ${footerHtml}
        </div>
      </div>
    `;

    // Wire events
    overlay.querySelector('#quick-mark-listened-btn')?.addEventListener('click', () => {
      const res = store.toggleListenedQuick(piece);
      if (!res.alreadyDone) {
        playCorrect();
        launchConfetti(1400);
        showToast(`⭐ Checked off! +${res.xp} XP & +${res.gems} 💎 (Take the quiz for bonus XP!)`, 'success');
        if (onComplete) onComplete();
        render();
      }
    });

    overlay.querySelectorAll('[data-track-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPop();
        state.trackIdx = Number(btn.dataset.trackIdx);
        render();
      });
    });

    overlay.querySelector('#lesson-close-btn')?.addEventListener('click', () => {
      playPop();
      closeLesson();
    });

    overlay.querySelectorAll('[data-jump-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopSpeaking();
        playPop();
        state.stage = Number(btn.dataset.jumpStage);
        render();
      });
    });

    overlay.querySelector('[data-tts-toggle]')?.addEventListener('click', () => {
      toggleNarration(overlay.dataset.ttsKey || '', overlay.dataset.ttsText || '');
    });
    overlay.querySelector('[data-narrator-seek]')?.addEventListener('input', (e) => {
      seekNarration(Number(e.target.value));
    });

    // Stage 0 events (keep continuous story narration playing smoothly as kids flip story bites!)
    overlay.querySelector('#toggle-full-story-btn')?.addEventListener('click', () => {
      playPop();
      state.showFullStory = !state.showFullStory;
      render();
    });
    overlay.querySelectorAll('[data-bite-dot]').forEach((dot) => {
      dot.addEventListener('click', () => {
        playPop();
        state.biteIdx = Number(dot.dataset.biteDot);
        render();
      });
    });
    overlay.querySelector('#story-prev-btn')?.addEventListener('click', () => {
      playPop();
      state.biteIdx = Math.max(0, state.biteIdx - 1);
      render();
    });
    overlay.querySelector('#story-next-btn')?.addEventListener('click', () => {
      playPop();
      if (!state.showFullStory && state.biteIdx < storyBites.length - 1) {
        state.biteIdx += 1;
      } else {
        stopSpeaking();
        state.stage = 1;
      }
      render();
    });

    // Stage 1 events
    overlay.querySelectorAll('[data-clue-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.clueIdx);
        const res = store.toggleClue(piece.id, idx);
        if (res.checked) {
          playClueDing(idx);
        } else {
          playPop();
        }
        // Update only the clue card UI & progress bar without reloading YouTube iframe!
        card.classList.toggle('checked', res.checked);
        card.setAttribute('aria-pressed', String(res.checked));
        const checkBox = card.querySelector('.clue-check');
        if (checkBox) checkBox.textContent = res.checked ? '✓' : String(idx + 1);
        const totalClues = (piece.listen_for || []).length;
        const nowCount = store.getCheckedClues(piece.id).length;
        const badge = overlay.querySelector('#clue-count-span');
        if (badge) badge.textContent = `(${nowCount}/${totalClues})`;
        const fill = overlay.querySelector('.lesson-header .progress-fill');
        const pctLabel = overlay.querySelector('.lesson-header span');
        const newPct = calcProgressPct();
        if (fill) fill.style.width = `${newPct}%`;
        if (pctLabel) pctLabel.textContent = `${newPct}%`;
      });
    });

    overlay.querySelector('#listen-back-btn')?.addEventListener('click', () => {
      stopSpeaking();
      playPop();
      state.stage = 0;
      render();
    });
    overlay.querySelector('#listen-next-btn')?.addEventListener('click', () => {
      stopSpeaking();
      playPop();
      state.stage = 2;
      render();
    });

    // Stage 2 events
    overlay.querySelectorAll('[data-quiz-opt]').forEach((optBtn) => {
      optBtn.addEventListener('click', () => {
        playPop();
        state.selectedOpt = Number(optBtn.dataset.quizOpt);
        render();
      });
    });
    overlay.querySelector('#quiz-back-listen-btn')?.addEventListener('click', () => {
      playPop();
      state.stage = 1;
      render();
    });
    overlay.querySelector('#quiz-check-btn')?.addEventListener('click', checkQuizAnswer);
    overlay.querySelector('#quiz-continue-btn')?.addEventListener('click', advanceQuiz);

    // Stage 3 events
    overlay.querySelector('#celebrate-path-btn')?.addEventListener('click', () => {
      playPop();
      closeLesson();
    });
    overlay.querySelector('#celebrate-path-btn-2')?.addEventListener('click', () => {
      playPop();
      closeLesson();
    });
    overlay.querySelector('#celebrate-next-btn')?.addEventListener('click', () => {
      playPop();
      const next = findNextPieceInGuide();
      if (next && onOpenNext) {
        onOpenNext(next.piece.id, next.era.id);
      } else {
        closeLesson();
      }
    });
  }

  render();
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
