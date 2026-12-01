// Main App Controller — Router, Top HUD, Responsive Nav, Right Rail, Modals, PWA Install & SW

import { playChestOpen, playPop, setSfxEnabled } from './audio.js';
import { openCarMode } from './car-mode.js';
import { cloudSync, mergeStates } from './cloud-sync.js';
import { getEraMeta, getRankForXp } from './eras-meta.js';
import { openEraBossLesson, openPieceLesson } from './lesson.js';
import { renderPip } from './mascot.js';
import { store } from './store.js';
import {
  formatAudioTime,
  getNarratorState,
  loadNarrationManifest,
  onTtsChange,
  playNarration,
  seekNarration,
  setTtsRate,
  stopSpeaking,
  toggleNarration
} from './tts.js';
import { escapeHtml, launchConfetti, renderMarkdown, showToast } from './utils.js';
import { renderParentView } from './views/parent.js';
import { renderPassportView } from './views/passport.js';
import { renderPathView } from './views/path.js';
import { renderQuestsShopView } from './views/quests.js';

let guideData = null;
let currentTab = 'path'; // 'path' | 'quests' | 'passport' | 'parent'
let deferredInstallPrompt = null;
let installDismissed = false;

const NAV_TABS = [
  { id: 'path', label: 'Quest', icon: '🎵' },
  { id: 'quests', label: 'Daily & Shop', shortLabel: 'Shop', icon: '🛍️' },
  { id: 'passport', label: 'Passport', icon: '🛂' },
  { id: 'parent', label: 'Parents', icon: '🔐' }
];

function openModal(html, onBind) {
  const modal = document.getElementById('modal-overlay');
  if (!modal) return;
  modal.innerHTML = `<div class="modal-sheet">${html}</div>`;
  modal.classList.remove('hidden');

  const close = () => {
    stopSpeaking();
    modal.classList.add('hidden');
    modal.innerHTML = '';
  };

  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
  modal.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', close);
  });
  if (onBind) onBind(modal, close);
}

function openEraGuidebookModal(eraId) {
  if (!guideData) return;
  const era = guideData.eras.find((e) => e.id === eraId);
  if (!era) return;
  const meta = getEraMeta(era.id);
  const profile = store.getActiveProfile();
  const trackKey = `era-${era.id}`;
  const navState = getNarratorState();
  const isPlayingEra = navState.currentKey === trackKey && navState.isPlaying;

  const textToRead = `${era.name}. ${era.period}. ${era.subtitle}. ${era.overview}`;

  openModal(
    `
      <div class="modal-header">
        <div>
          <div style="font-size:12px;font-weight:900;text-transform:uppercase;color:${meta.dark};">
            ${meta.icon} Era Guidebook • ${escapeHtml(era.period)}
          </div>
          <h2 style="font-size:24px;">${escapeHtml(era.name)}</h2>
          <div style="font-size:14px;font-weight:800;color:var(--text-muted);">${escapeHtml(era.subtitle)}</div>
        </div>
        <button class="lesson-close-btn" data-modal-close aria-label="Close guidebook">✕</button>
      </div>

      <div class="narrator-player" style="margin-bottom:14px;">
        <div style="flex-shrink:0;">
          ${renderPip({ mood: 'happy', equipped: profile.equippedOutfits, size: 52 })}
        </div>
        <div class="narrator-progress-wrap">
          <div class="narrator-meta">
            <span>🎼 Concert Narrator — Why ${escapeHtml(era.name)} sounds this way</span>
            <span id="guidebook-audio-time">${navState.currentKey === trackKey && navState.duration > 0 ? `${formatAudioTime(navState.currentTime)} / ${formatAudioTime(navState.duration)}` : 'Starting…'}</span>
          </div>
          <input type="range" min="0" max="${navState.currentKey === trackKey && navState.duration > 0 ? navState.duration : 100}" value="${navState.currentKey === trackKey ? navState.currentTime : 0}" step="0.5" class="narrator-seek" id="guidebook-audio-seek" aria-label="Era narration progress" />
        </div>
        <button class="btn-3d btn-blue btn-sm" id="guidebook-tts-btn">
          ⏸️ Pause
        </button>
      </div>

      <div class="anchor-tags" style="margin-top:0;margin-bottom:14px;">
        ${meta.anchors.map((a) => `<span class="anchor-tag">✨ ${escapeHtml(a)}</span>`).join('')}
      </div>

      <div class="rich-text" style="font-size:16px;line-height:1.68;margin-bottom:18px;">
        ${renderMarkdown(era.overview)}
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button class="btn-3d btn-green" data-modal-close>Got it! Let's Listen 🎵</button>
      </div>
    `,
    (modal) => {
      const ttsBtn = modal.querySelector('#guidebook-tts-btn');
      const seekEl = modal.querySelector('#guidebook-audio-seek');
      const timeEl = modal.querySelector('#guidebook-audio-time');

      ttsBtn?.addEventListener('click', () => {
        toggleNarration(trackKey, textToRead, era.overview_audio || '');
      });
      seekEl?.addEventListener('input', (e) => {
        seekNarration(Number(e.target.value));
      });

      const unsub = onTtsChange((_playing, snap) => {
        const isThis = snap.currentKey === trackKey;
        if (ttsBtn) {
          ttsBtn.textContent = (isThis && snap.isPlaying) ? '⏸️ Pause' : '🎙️ Listen';
        }
        if (seekEl && isThis && snap.duration > 0) {
          seekEl.max = String(snap.duration);
          seekEl.value = String(snap.currentTime);
        }
        if (timeEl && isThis && snap.duration > 0) {
          timeEl.textContent = `${formatAudioTime(snap.currentTime)} / ${formatAudioTime(snap.duration)}`;
        }
      });
      modal.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', unsub));

      // Auto-play era narration immediately when tapping Story!
      playNarration(trackKey, textToRead, era.overview_audio || '').then((started) => {
        if (!started && ttsBtn) ttsBtn.textContent = '🎙️ Listen';
      });
    }
  );
}

async function shareSyncLink() {
  const url = store.buildSyncUrl();
  const profile = store.getActiveProfile();
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Sync ${profile.name}'s P'nina Quest Progress`,
        text: `Open this link on your other phone or tablet to sync ${profile.name}'s P'nina Quest progress!`,
        url
      });
      return;
    } catch {
      // User cancelled share sheet or unsupported — fall through to clipboard
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('🔗 Sync link copied! Open it on your other device to merge progress.', 'success');
  } catch {
    window.prompt('Copy this link and open it on your other device:', url);
  }
}

function checkIncomingSyncHash() {
  const incoming = store.constructor.parseSyncHash(window.location.hash);
  if (!incoming) return;
  const active = incoming.profiles.find((p) => p.id === incoming.activeProfileId) || incoming.profiles[0];
  const pieceCount = Object.keys(active.completedPieces || {}).length;

  openModal(
    `
      <div class="modal-header">
        <h2 style="font-size:22px;">📱 Sync Progress to This Device?</h2>
        <button class="lesson-close-btn" data-modal-close aria-label="Close">✕</button>
      </div>
      <p style="font-size:15px;font-weight:700;color:var(--text-muted);margin-bottom:16px;">
        Found saved progress for <strong>${active.avatar} ${escapeHtml(active.name)}</strong> (${pieceCount} pieces completed, ⚡ ${active.xp || 0} XP, 🔥 ${active.streak || 0}-day streak). Merge it into this device?
      </p>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn-3d btn-outline btn-sm" data-modal-close>Cancel</button>
        <button class="btn-3d btn-green btn-sm" id="confirm-hash-sync-btn">✓ Merge Progress</button>
      </div>
    `,
    (modal, close) => {
      modal.querySelector('#confirm-hash-sync-btn')?.addEventListener('click', () => {
        store.state = mergeStates(store.state, incoming);
        store.save();
        store.notify();
        history.replaceState(null, '', window.location.pathname + window.location.search);
        close();
        showToast('✨ Progress merged onto this device!', 'success');
        refreshAll();
      });
    }
  );
}

function openQuickProfileModal() {
  const profiles = store.state.profiles;
  const activeId = store.state.activeProfileId;
  const sync = cloudSync.getSnapshot();

  const cloudBannerHtml = sync.user
    ? `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:14px;background:#f0fdf4;border:2px solid #86efac;margin-bottom:14px;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          ${sync.user.photoURL ? `<img src="${escapeHtml(sync.user.photoURL)}" alt="" style="width:28px;height:28px;border-radius:50%;" />` : '<span>☁️</span>'}
          <div style="min-width:0;">
            <div style="font-size:13px;font-weight:900;color:#166534;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ☁️ Synced (${escapeHtml(sync.user.displayName)})
            </div>
            <div style="font-size:11px;font-weight:700;color:#15803d;">
              ${sync.lastSyncedAt ? `Updated ${escapeHtml(sync.lastSyncedAt)}` : 'Connected via Google'}
            </div>
          </div>
        </div>
        <button class="btn-3d btn-outline btn-sm" id="quick-google-signout">Sign Out</button>
      </div>
    `
    : sync.configured
      ? `
        <div style="margin-bottom:14px;">
          <button class="btn-3d btn-blue btn-sm btn-block" id="quick-google-signin">
            🔵 Sign in with Google
          </button>
        </div>
      `
      : `
        <div style="margin-bottom:14px;">
          <button class="btn-3d btn-blue btn-sm btn-block" id="quick-share-sync-btn">
            📱 Sync Progress to Another Device
          </button>
        </div>
      `;

  openModal(
    `
      <div class="modal-header">
        <h2 style="font-size:22px;">🧒 Who's Listening Today?</h2>
        <button class="lesson-close-btn" data-modal-close aria-label="Close">✕</button>
      </div>

      ${cloudBannerHtml}

      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
        ${profiles.map((p) => {
          const { current: rank } = getRankForXp(p.xp);
          return `
            <button
              class="search-result-card"
              data-quick-switch="${escapeHtml(p.id)}"
              style="border-color:${p.id === activeId ? 'var(--green)' : 'var(--border)'};background:${p.id === activeId ? '#f5ffec' : '#fff'};"
            >
              <span style="font-size:32px;">${p.avatar}</span>
              <div style="flex:1;">
                <div style="font-family:var(--font-display);font-weight:700;font-size:17px;">
                  ${escapeHtml(p.name)} ${p.id === activeId ? '✓' : ''}
                </div>
                <div style="font-size:13px;font-weight:700;color:var(--text-muted);">
                  ${rank.icon} ${escapeHtml(rank.title)} • ⚡ ${p.xp} XP • 🔥 ${p.streak}d
                </div>
              </div>
            </button>
          `;
        }).join('')}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <button class="btn-3d btn-outline btn-sm" id="goto-parent-profiles-btn">🔐 Add / Manage in Parent Hub</button>
        <button class="btn-3d btn-green btn-sm" data-modal-close>Done</button>
      </div>
    `,
    (modal, close) => {
      modal.querySelectorAll('[data-quick-switch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          playPop();
          store.switchProfile(btn.dataset.quickSwitch);
          close();
          refreshAll();
        });
      });
      modal.querySelector('#goto-parent-profiles-btn')?.addEventListener('click', () => {
        playPop();
        close();
        setTab('parent');
      });
      modal.querySelector('#quick-google-signin')?.addEventListener('click', async () => {
        playPop();
        await cloudSync.signInWithGoogle();
        close();
        refreshAll();
      });
      modal.querySelector('#quick-google-signout')?.addEventListener('click', async () => {
        playPop();
        await cloudSync.signOut();
        close();
        refreshAll();
      });
      modal.querySelector('#quick-share-sync-btn')?.addEventListener('click', async () => {
        await shareSyncLink();
      });
    }
  );
}

const actions = {
  openPieceLesson(pieceId, eraId) {
    if (!guideData) return;
    const era = guideData.eras.find((e) => e.id === eraId) ||
      guideData.eras.find((e) => e.pieces.some((p) => p.id === pieceId));
    const piece = era?.pieces.find((p) => p.id === pieceId);
    if (!piece || !era) return;
    openPieceLesson(piece, era, guideData, {
      onComplete: () => refreshAll(),
      onOpenNext: (nextId, nextEraId) => actions.openPieceLesson(nextId, nextEraId)
    });
  },
  openEraGuidebook(eraId) {
    openEraGuidebookModal(eraId);
  },
  openEraBoss(eraId) {
    if (!guideData) return;
    const era = guideData.eras.find((e) => e.id === eraId);
    if (!era) return;
    openEraBossLesson(era, guideData, {
      onComplete: () => refreshAll()
    });
  },
  openCarMode(eraId = null) {
    if (!guideData) return;
    openCarMode(guideData, {
      eraId,
      onProgressChange: () => refreshAll()
    });
  },
  jumpToEraOnPath(eraId) {
    currentTab = 'path';
    refreshAll();
    requestAnimationFrame(() => {
      document.getElementById(`era-unit-${eraId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  },
  refreshAll() {
    refreshAll();
  }
};

function setTab(tabId) {
  stopSpeaking();
  currentTab = tabId;
  refreshAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openGoogleSyncModal() {
  const sync = cloudSync.getSnapshot();
  if (!sync.configured) {
    shareSyncLink();
    return;
  }
  if (!sync.user) {
    cloudSync.signInWithGoogle();
    return;
  }

  openModal(
    `
      <div class="modal-header">
        <h2 style="font-size:22px;">☁️ Google Cloud Sync</h2>
        <button class="lesson-close-btn" data-modal-close aria-label="Close">✕</button>
      </div>
      <div style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:#f0fdf4;border:2px solid #86efac;margin-bottom:14px;">
        ${sync.user.photoURL ? `<img src="${escapeHtml(sync.user.photoURL)}" alt="" style="width:42px;height:42px;border-radius:50%;" />` : '<span style="font-size:28px;">☁️</span>'}
        <div>
          <strong>${escapeHtml(sync.user.displayName)}</strong>
          <div style="font-size:12px;font-weight:700;color:#15803d;">${escapeHtml(sync.user.email)}</div>
          <div style="font-size:12px;color:var(--text-muted);font-weight:700;">
            ${sync.lastSyncedAt ? `Synced at ${escapeHtml(sync.lastSyncedAt)}` : 'Connected'}
          </div>
        </div>
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn-3d btn-green btn-sm" id="modal-sync-now">🔄 Sync Now</button>
        <button class="btn-3d btn-outline btn-sm" id="modal-signout">Sign Out</button>
      </div>
    `,
    (modal, close) => {
      modal.querySelector('#modal-sync-now')?.addEventListener('click', async () => {
        await cloudSync.pushNow();
        showToast('☁️ Synced!', 'success');
        close();
        refreshAll();
      });
      modal.querySelector('#modal-signout')?.addEventListener('click', async () => {
        await cloudSync.signOut();
        close();
        refreshAll();
      });
    }
  );
}

function renderTopBar() {
  const topBar = document.getElementById('top-bar');
  if (!topBar) return;
  const profile = store.getActiveProfile();
  const lit = store.isStreakLitToday(profile);
  const sync = cloudSync.getSnapshot();

  topBar.innerHTML = `
    <button class="top-brand" id="brand-home-btn" aria-label="P'nina Quest Home">
      <img src="./icons/icon.svg" alt="" class="top-brand-logo" />
      <span>P'nina Quest</span>
    </button>

    <div class="top-stats">
      <button class="stat-pill ${lit ? 'streak-lit' : 'streak-cold'}" data-nav-shortcut="passport" title="Daily Streak">
        <span>${lit ? '🔥' : '🕯️'}</span>
        <span>${profile.streak}</span>
      </button>
      <button class="stat-pill gems-pill" data-nav-shortcut="quests" title="Note Gems">
        <span>💎</span>
        <span>${profile.gems}</span>
      </button>
      <button class="profile-chip" id="open-profile-switcher" title="${sync.user ? `Synced (${sync.user.email})` : 'Profile & Google Sync'}">
        <span class="profile-avatar">${profile.avatar}</span>
        <span>${escapeHtml(profile.name)}${sync.user ? ' ☁️' : ''}</span>
      </button>
    </div>
  `;

  topBar.querySelector('#brand-home-btn')?.addEventListener('click', () => {
    playPop();
    setTab('path');
  });
  topBar.querySelector('#open-profile-switcher')?.addEventListener('click', () => {
    playPop();
    openQuickProfileModal();
  });
  topBar.querySelectorAll('[data-nav-shortcut]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      setTab(btn.dataset.navShortcut);
    });
  });
}

function renderNavs() {
  const sideNav = document.getElementById('side-nav');
  const bottomNav = document.getElementById('bottom-nav');
  const hasClaim = store.hasUnclaimedQuests();

  if (sideNav) {
    sideNav.innerHTML = NAV_TABS.map((t) => `
      <button class="side-nav-btn ${currentTab === t.id ? 'active' : ''}" data-tab="${t.id}">
        <span class="side-nav-icon">${t.icon}</span>
        <span>${t.label}</span>
        ${t.id === 'quests' && hasClaim ? '<span style="margin-left:auto;background:var(--red);color:#fff;font-size:11px;padding:1px 7px;border-radius:99px;">!</span>' : ''}
      </button>
    `).join('');

    sideNav.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPop();
        setTab(btn.dataset.tab);
      });
    });
  }

  if (bottomNav) {
    bottomNav.innerHTML = NAV_TABS.map((t) => `
      <button class="bottom-nav-btn ${currentTab === t.id ? 'active' : ''}" data-tab="${t.id}">
        <span class="nav-emoji">${t.icon}</span>
        <span>${t.shortLabel || t.label}</span>
        ${t.id === 'quests' && hasClaim ? '<span class="nav-badge-dot"></span>' : ''}
      </button>
    `).join('');

    bottomNav.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        playPop();
        setTab(btn.dataset.tab);
      });
    });
  }
}

function renderRightRail() {
  const rail = document.getElementById('right-rail');
  if (!rail || !guideData) return;

  const profile = store.getActiveProfile();
  const { current: rank, next: nextRank } = getRankForXp(profile.xp);
  const quests = store.getDailyQuests();
  const donePieces = Object.keys(profile.completedPieces).length;
  const totalPieces = guideData.total_pieces || 85;
  const overallPct = Math.round((donePieces / totalPieces) * 100);
  const sync = cloudSync.getSnapshot();

  rail.innerHTML = `
    <div class="card">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
        ${renderPip({ mood: store.isStreakLitToday(profile) ? 'celebrate' : 'happy', equipped: profile.equippedOutfits, size: 58 })}
        <div>
          <div style="font-family:var(--font-display);font-size:17px;font-weight:700;">${rank.icon} ${escapeHtml(rank.title)}</div>
          <div style="font-size:12.5px;font-weight:700;color:var(--text-muted);">
            ⚡ ${profile.xp} XP${nextRank ? ` • ${nextRank.minXp - profile.xp} to next` : ''}
          </div>
        </div>
      </div>
      <div style="font-size:12px;font-weight:800;color:var(--text-muted);display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Listening Journey</span>
        <span>${donePieces}/${totalPieces}</span>
      </div>
      <div class="progress-track" style="height:10px;margin-bottom:14px;">
        <div class="progress-fill" style="width:${overallPct}%;"></div>
      </div>
      <button class="quiet-pill-btn ${sync.user ? 'done' : ''}" id="rail-google-sync-btn" style="width:100%;justify-content:center;">
        ${sync.user ? `☁️ Synced (${escapeHtml(sync.user.displayName.split(' ')[0])})` : sync.configured ? '🔵 Sign in with Google' : '📱 Sync to Another Device'}
      </button>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Daily Quests</span>
        <button style="font-size:12px;font-weight:800;color:var(--blue-dark);" id="rail-shop-btn">Shop →</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${quests.map((q) => {
          const pct = Math.min(100, Math.round((q.current / q.target) * 100));
          const ready = q.current >= q.target && !q.claimed;
          return `
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:4px;">
                <span>${q.icon} ${escapeHtml(q.title)}</span>
                <span style="color:var(--text-muted);">${q.current}/${q.target}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <div class="progress-track" style="height:9px;">
                  <div class="progress-fill ${q.claimed ? '' : 'gold'}" style="width:${pct}%;"></div>
                </div>
                ${ready
                  ? `<button class="btn-3d btn-gold btn-sm" style="padding:3px 9px;font-size:11px;" data-rail-claim="${escapeHtml(q.id)}">Claim</button>`
                  : `<span style="font-size:13px;">${q.claimed ? '✓' : '🎁'}</span>`}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  rail.querySelector('#rail-shop-btn')?.addEventListener('click', () => {
    playPop();
    setTab('quests');
  });
  rail.querySelector('#rail-google-sync-btn')?.addEventListener('click', () => {
    playPop();
    openGoogleSyncModal();
  });
  rail.querySelectorAll('[data-rail-claim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reward = store.claimDailyQuest(btn.dataset.railClaim);
      if (reward) {
        playChestOpen();
        launchConfetti(1600);
        showToast(`🎉 +${reward.gems} 💎 & +${reward.xp} XP claimed!`, 'success');
        refreshAll();
      }
    });
  });
}

function renderStatusBanners() {
  const wrap = document.getElementById('status-banners');
  if (!wrap) return;
  const parts = [];

  if (deferredInstallPrompt && !installDismissed) {
    parts.push(`
      <div class="status-banner install">
        <span>📱 Install <strong>Music Quest</strong> on your Android home screen for full-screen fun!</span>
        <div style="display:flex;gap:8px;flex-shrink:0;">
          <button class="btn-3d btn-gold btn-sm" id="pwa-install-btn">Install App</button>
          <button class="btn-3d btn-ghost-white btn-sm" id="pwa-dismiss-btn">Later</button>
        </div>
      </div>
    `);
  }

  if (navigator.onLine === false) {
    parts.push(`
      <div class="status-banner offline">
        <span>📡 Offline Mode — Stories, quizzes, clues &amp; your passport work offline! Reconnect to play YouTube videos.</span>
      </div>
    `);
  }

  wrap.innerHTML = parts.join('');

  wrap.querySelector('#pwa-install-btn')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    renderStatusBanners();
  });

  wrap.querySelector('#pwa-dismiss-btn')?.addEventListener('click', () => {
    installDismissed = true;
    renderStatusBanners();
  });
}

function renderMainView() {
  const main = document.getElementById('main-content');
  if (!main || !guideData) return;

  if (currentTab === 'path') {
    renderPathView(main, guideData, actions);
  } else if (currentTab === 'quests') {
    renderQuestsShopView(main, guideData, actions);
  } else if (currentTab === 'passport') {
    renderPassportView(main, guideData, actions);
  } else if (currentTab === 'parent') {
    renderParentView(main, guideData, actions);
  }
}

function refreshAll() {
  renderTopBar();
  renderNavs();
  renderRightRail();
  renderStatusBanners();
  renderMainView();
}

async function init() {
  const settings = store.getParentSettings();
  setSfxEnabled(settings.sfxEnabled);
  setTtsRate(settings.ttsRate);

  // PWA Install Prompt listener (Android Chrome / Desktop Chrome)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    renderStatusBanners();
  });

  window.addEventListener('online', renderStatusBanners);
  window.addEventListener('offline', renderStatusBanners);

  // Register Service Worker for offline PWA support (auto-refresh once when updated)
  if ('serviceWorker' in navigator) {
    let reloadedOnSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadedOnSw) return;
      reloadedOnSw = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => {});
  }

  // Initialize optional Google Sign-In + Firestore cloud sync
  cloudSync.subscribe(() => {
    if (guideData) refreshAll();
  });
  cloudSync.init().catch(() => {});

  try {
    const [res] = await Promise.all([
      fetch('./music_guide.json'),
      loadNarrationManifest()
    ]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    guideData = await res.json();
    store.setGuide(guideData);
    refreshAll();
    checkIncomingSyncHash();
  } catch (err) {
    const main = document.getElementById('main-content');
    if (main) {
      main.innerHTML = `
        <div class="card" style="max-width:520px;margin:40px auto;text-align:center;">
          <div style="font-size:48px;margin-bottom:8px;">🎼</div>
          <h2 style="margin-bottom:8px;">Couldn't Load Music Guide</h2>
          <p style="color:var(--text-muted);font-weight:700;">
            Please open this app through a web server (like <code>python3 -m http.server 8000</code>) rather than opening <code>index.html</code> directly as a file.
          </p>
          <p style="font-size:12px;color:var(--text-muted);">${escapeHtml(String(err))}</p>
        </div>
      `;
    }
  }
}

init();
