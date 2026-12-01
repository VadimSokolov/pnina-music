// Clean, Uncluttered Era Path View (Compact Spotlight + Search + Horizontal Circle Sequences)

import { playChestOpen, playPop } from '../audio.js';
import { getEraMeta } from '../eras-meta.js';
import { renderPip } from '../mascot.js';
import { store } from '../store.js';
import { escapeHtml, hashString, launchConfetti, showToast, todayKey } from '../utils.js';

let searchQuery = '';
let searchOpen = false;
const expandedEras = new Set();

function findDailySpotlight(guide) {
  const settings = store.getParentSettings();
  const allPieces = guide.eras.flatMap((era) => era.pieces.map((p) => ({ piece: p, era })));

  if (settings.dailyPieceId) {
    const picked = allPieces.find((x) => x.piece.id === settings.dailyPieceId);
    if (picked) {
      return { ...picked, isParentPick: true, note: settings.dailyNote || '' };
    }
  }

  const idx = hashString(`daily-${todayKey()}`) % allPieces.length;
  return { ...allPieces[idx], isParentPick: false, note: '' };
}

function findNextUpPieceId(guide, profile) {
  for (const era of guide.eras) {
    for (const piece of era.pieces) {
      if (!profile.completedPieces[piece.id]) {
        return piece.id;
      }
    }
  }
  return guide.eras[0]?.pieces[0]?.id || null;
}

export function renderPathView(container, guide, actions) {
  const profile = store.getActiveProfile();
  const settings = store.getParentSettings();
  const spotlight = findDailySpotlight(guide);
  const nextUpId = findNextUpPieceId(guide, profile);
  const query = searchQuery.trim().toLowerCase();

  let mainContentHtml = '';

  if (query) {
    const matches = [];
    for (const era of guide.eras) {
      for (const piece of era.pieces) {
        const hay = `${piece.title} ${piece.composer} ${piece.year} ${era.name} ${piece.performer || ''}`.toLowerCase();
        if (hay.includes(query)) matches.push({ piece, era });
      }
    }
    mainContentHtml = `
      <div class="card">
        <div class="card-title">
          <span>Search Results (${matches.length})</span>
          <button class="quiet-pill-btn" id="clear-search-btn">✕ Clear</button>
        </div>
        ${matches.length === 0
          ? `<p style="color:var(--text-muted);font-weight:700;">No pieces matched "${escapeHtml(searchQuery)}". Try "Mozart", "Bach", "Star Wars", or "Tchaikovsky".</p>`
          : `<div class="search-results-grid">
              ${matches.map(({ piece, era }) => {
                const meta = getEraMeta(era.id);
                const done = !!profile.completedPieces[piece.id];
                return `
                  <button class="search-result-card" data-open-piece="${escapeHtml(piece.id)}" data-era-id="${escapeHtml(era.id)}">
                    <div class="search-result-era-dot" style="background:${meta.color}">${done ? '★' : meta.icon}</div>
                    <div style="flex:1;min-width:0;">
                      <div style="font-family:var(--font-display);font-weight:700;font-size:15px;color:var(--text-strong);">${escapeHtml(piece.title)}</div>
                      <div style="font-size:13px;font-weight:700;color:var(--text-muted);">${escapeHtml(piece.composer)} • ${escapeHtml(era.name)}</div>
                    </div>
                    <span style="font-weight:800;color:${done ? 'var(--gold-dark)' : 'var(--green-dark)'};font-size:13px;">
                      ${done ? 'Replay' : 'Play →'}
                    </span>
                  </button>
                `;
              }).join('')}
            </div>`}
      </div>
    `;
  } else {
    let insertedModernDivider = false;
    mainContentHtml = guide.eras.map((era, eraIdx) => {
      const meta = getEraMeta(era.id);
      const doneCount = era.pieces.filter((p) => profile.completedPieces[p.id]).length;
      const chestClaimed = !!profile.claimedEraChests[era.id];
      const chestReady = store.canClaimEraChest(era);
      const bossDone = !!profile.bossCompleted[era.id];
      const chestNeeded = Math.min(era.pieces.length, Math.max(1, Math.ceil(era.pieces.length * 0.5)));
      const isExpanded = expandedEras.has(era.id);

      let sectionDividerHtml = '';
      if (eraIdx === 0) {
        sectionDividerHtml = `<div class="era-group-heading">🏛️ Classical Music Timeline • 500 AD – Present</div>`;
      } else if (era.category !== 'Classical Music' && !insertedModernDivider) {
        insertedModernDivider = true;
        sectionDividerHtml = `<div class="era-group-heading">🎬 Film Scores &amp; Musical Comedy</div>`;
      }

      const circlesHtml = era.pieces.map((piece, idx) => {
        const done = !!profile.completedPieces[piece.id];
        const isNext = piece.id === nextUpId;
        const prevPieceDone = idx === 0 || !!profile.completedPieces[era.pieces[idx - 1].id];
        const locked = settings.guidedPathLock && !done && !prevPieceDone && !isNext;

        let stateClass = 'state-open';
        let label = String(idx + 1);
        if (locked) {
          stateClass = 'state-locked';
          label = '🔒';
        } else if (done) {
          stateClass = 'state-done';
          label = '★';
        } else if (isNext) {
          stateClass = 'state-inprogress';
          label = '▶';
        }

        return `
          <div class="horiz-node ${done ? 'node-done' : ''}" style="--unit-color:${meta.color};--unit-dark:${meta.dark};">
            ${isNext ? `<div class="horiz-start-tag">Start</div>` : ''}
            <button
              class="horiz-circle-btn ${stateClass}"
              ${locked ? 'disabled' : ''}
              data-open-piece="${escapeHtml(piece.id)}"
              data-era-id="${escapeHtml(era.id)}"
              title="${escapeHtml(piece.title)} — ${escapeHtml(piece.composer)}"
              aria-label="${escapeHtml(piece.title)} by ${escapeHtml(piece.composer)}"
            >
              ${label}
            </button>
            <div class="horiz-node-title">${escapeHtml(piece.title)}</div>
          </div>
        `;
      }).join('');

      return `
        ${sectionDividerHtml}
        <section class="unit-section unit-card" id="era-unit-${escapeHtml(era.id)}">
          <div class="unit-banner" style="--unit-color:${meta.color};--unit-dark:${meta.dark};">
            <div class="unit-banner-info">
              <div class="unit-eyebrow">Unit ${eraIdx + 1} • ${escapeHtml(era.period)} • ${doneCount}/${era.pieces.length}</div>
              <h2 class="unit-title">${meta.icon} ${escapeHtml(era.name)}</h2>
              <div class="unit-subtitle">${escapeHtml(era.subtitle)}</div>
            </div>
            <button
              class="btn-3d btn-ghost-white btn-sm"
              data-open-guidebook="${escapeHtml(era.id)}"
              aria-label="Open ${escapeHtml(era.name)} Guidebook"
            >
              📖 Story
            </button>
          </div>

          <div class="horiz-trail-wrap">
            <div class="horiz-trail ${isExpanded ? 'wrapped' : ''}" aria-label="${escapeHtml(era.name)} pieces">
              ${circlesHtml}
            </div>
          </div>

          <div class="unit-footer-strip">
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button
                class="quiet-pill-btn ${chestClaimed ? 'done' : chestReady ? 'ready' : ''}"
                data-claim-chest="${escapeHtml(era.id)}"
                ${chestClaimed ? 'disabled' : ''}
              >
                ${chestClaimed ? '✓ Chest Opened' : chestReady ? '🎁 Open Chest (+25 💎)' : `🎁 Chest (${doneCount}/${chestNeeded})`}
              </button>
              <button
                class="quiet-pill-btn ${bossDone ? 'done' : ''}"
                data-open-boss="${escapeHtml(era.id)}"
              >
                ${bossDone ? '🏆 Boss Won' : '🛡️ Era Boss'}
              </button>
              <button
                class="quiet-pill-btn"
                data-car-era="${escapeHtml(era.id)}"
                title="Play ${escapeHtml(era.name)} continuously in Car Mode"
              >
                🚗 Car
              </button>
            </div>

            ${era.pieces.length > 6 ? `
              <button class="quiet-pill-btn" data-toggle-expand="${escapeHtml(era.id)}">
                ${isExpanded ? '↔ Row' : `⊞ All ${era.pieces.length}`}
              </button>
            ` : ''}
          </div>
        </section>
      `;
    }).join('');
  }

  const spotMeta = getEraMeta(spotlight.era.id);
  const spotDone = !!profile.completedPieces[spotlight.piece.id];

  container.innerHTML = `
    <div class="path-container">
      <!-- Clean Single-Row Daily Spotlight + Expandable Search -->
      <div class="spotlight-card">
        <div class="spotlight-pip">
          ${renderPip({ mood: spotDone ? 'celebrate' : 'happy', equipped: profile.equippedOutfits, size: 56 })}
        </div>
        <div class="spotlight-body">
          <div class="spotlight-eyebrow">
            ${spotlight.isParentPick ? '⭐ Today\'s Pick' : '✨ Daily Listening'}
          </div>
          <h3 class="spotlight-title">${escapeHtml(spotlight.piece.title)}</h3>
          <div class="spotlight-meta">
            ${escapeHtml(spotlight.piece.composer)} • ${spotMeta.icon} ${escapeHtml(spotlight.era.name)}
          </div>
          ${spotlight.note ? `<div class="spotlight-note">💌 "${escapeHtml(spotlight.note)}"</div>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button
            class="btn-3d btn-green btn-sm"
            data-open-piece="${escapeHtml(spotlight.piece.id)}"
            data-era-id="${escapeHtml(spotlight.era.id)}"
          >
            ${spotDone ? 'Replay' : '▶ Play'}
          </button>
          <button class="quiet-pill-btn" id="open-car-mode-btn" title="Hands-free continuous Story + Music radio">
            🚗 Car
          </button>
          <button class="quiet-pill-btn" id="toggle-search-btn" aria-label="Search pieces" title="Search pieces">
            🔍
          </button>
        </div>
      </div>

      ${searchOpen || query ? `
        <div class="search-box">
          <span class="search-icon">🔍</span>
          <input
            type="search"
            id="path-search-input"
            placeholder="Search composer, piece, or era (e.g. Mozart, Star Wars)..."
            value="${escapeHtml(searchQuery)}"
            aria-label="Search pieces"
          />
        </div>
      ` : ''}

      ${mainContentHtml}
    </div>
  `;

  // Wire events
  container.querySelector('#open-car-mode-btn')?.addEventListener('click', () => {
    actions.openCarMode(null);
  });

  container.querySelectorAll('[data-car-era]').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.openCarMode(btn.dataset.carEra);
    });
  });

  container.querySelector('#toggle-search-btn')?.addEventListener('click', () => {
    playPop();
    searchOpen = !searchOpen;
    if (!searchOpen) searchQuery = '';
    renderPathView(container, guide, actions);
    if (searchOpen) container.querySelector('#path-search-input')?.focus();
  });

  const searchInput = container.querySelector('#path-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderPathView(container, guide, actions);
      const nextInput = container.querySelector('#path-search-input');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });
  }

  container.querySelector('#clear-search-btn')?.addEventListener('click', () => {
    searchQuery = '';
    searchOpen = false;
    renderPathView(container, guide, actions);
  });

  container.querySelectorAll('[data-toggle-expand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      const id = btn.dataset.toggleExpand;
      if (expandedEras.has(id)) expandedEras.delete(id);
      else expandedEras.add(id);
      renderPathView(container, guide, actions);
    });
  });

  container.querySelectorAll('[data-open-piece]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.openPieceLesson(btn.dataset.openPiece, btn.dataset.eraId);
    });
  });

  container.querySelectorAll('[data-open-guidebook]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.openEraGuidebook(btn.dataset.openGuidebook);
    });
  });

  container.querySelectorAll('[data-open-boss]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.openEraBoss(btn.dataset.openBoss);
    });
  });

  container.querySelectorAll('[data-claim-chest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const era = guide.eras.find((e) => e.id === btn.dataset.claimChest);
      if (!era) return;
      if (!store.canClaimEraChest(era)) {
        const needed = Math.min(era.pieces.length, Math.max(1, Math.ceil(era.pieces.length * 0.5)));
        showToast(`Complete ${needed} piece${needed > 1 ? 's' : ''} in ${era.name} to open this chest!`);
        return;
      }
      const reward = store.claimEraChest(era);
      if (reward) {
        playChestOpen();
        launchConfetti(2000);
        showToast(`🎁 ${era.name} Chest opened! +${reward.gems} 💎 & +${reward.xp} XP!`, 'gold');
        actions.refreshAll();
      }
    });
  });
}
