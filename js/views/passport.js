// Musical Listening Passport (12 Collectible Era Stamps + 15 Milestone Badges + Rank)

import { playPop } from '../audio.js';
import { BADGES, getEraMeta, getRankForXp } from '../eras-meta.js';
import { renderPip } from '../mascot.js';
import { store } from '../store.js';
import { escapeHtml } from '../utils.js';

export function renderPassportView(container, guide, actions) {
  const profile = store.getActiveProfile();
  const { current: rank, next: nextRank } = getRankForXp(profile.xp);
  const completedCount = Object.keys(profile.completedPieces).length;
  const totalPieces = guide.total_pieces || 99;

  let rankPct = 100;
  let rankCaption = 'Maximum Rank Reached! 👑';
  if (nextRank) {
    const span = nextRank.minXp - rank.minXp;
    const progress = profile.xp - rank.minXp;
    rankPct = Math.min(100, Math.max(0, Math.round((progress / span) * 100)));
    rankCaption = `${nextRank.minXp - profile.xp} XP to ${nextRank.icon} ${nextRank.title}`;
  }

  const stampsHtml = guide.eras.map((era) => {
    const meta = getEraMeta(era.id);
    const doneCount = era.pieces.filter((p) => profile.completedPieces[p.id]).length;
    const total = era.pieces.length;
    let tier = 'locked';
    let tierLabel = 'Not Visited';
    if (doneCount >= total) {
      tier = 'gold';
      tierLabel = '🥇 Gold Stamp';
    } else if (doneCount >= Math.ceil(total * 0.5)) {
      tier = 'silver';
      tierLabel = '🥈 Silver Stamp';
    } else if (doneCount >= 1) {
      tier = 'bronze';
      tierLabel = '🥉 Bronze Stamp';
    }

    return `
      <button class="stamp-card tier-${tier}" style="--unit-color:${meta.color};" data-passport-era="${escapeHtml(era.id)}">
        <div class="stamp-medallion">${meta.icon}</div>
        <div style="font-family:var(--font-display);font-weight:700;font-size:15px;color:var(--text-strong);">
          ${escapeHtml(meta.shortName)}
        </div>
        <div style="font-size:12px;font-weight:900;color:var(--text-muted);">${tierLabel}</div>
        <div style="font-size:12px;font-weight:800;color:var(--text-muted);">${doneCount}/${total} pieces</div>
      </button>
    `;
  }).join('');

  const badgesEarnedCount = BADGES.filter((b) => profile.earnedBadges[b.id]).length;
  const badgesHtml = BADGES.map((badge) => {
    const earnedDate = profile.earnedBadges[badge.id];
    return `
      <div class="badge-card ${earnedDate ? 'earned' : ''}">
        <div class="badge-emoji">${badge.icon}</div>
        <div>
          <div style="font-family:var(--font-display);font-weight:700;font-size:15px;color:var(--text-strong);">
            ${escapeHtml(badge.title)}
          </div>
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);">${escapeHtml(badge.desc)}</div>
          ${earnedDate ? `<div style="font-size:11px;font-weight:900;color:var(--green-dark);margin-top:2px;">✓ Earned ${escapeHtml(earnedDate)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="passport-wrap">
      <div class="passport-hero">
        <div style="background:rgba(255,255,255,0.22);border-radius:20px;padding:8px;">
          ${renderPip({ mood: 'celebrate', equipped: profile.equippedOutfits, size: 88 })}
        </div>
        <div style="flex:1;min-width:220px;">
          <div style="font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:0.08em;opacity:0.9;">
            Official Listening Passport
          </div>
          <h2>${profile.avatar} ${escapeHtml(profile.name)}</h2>
          <div style="font-size:15px;font-weight:800;margin:4px 0 8px;">
            ${rank.icon} ${escapeHtml(rank.title)} • ⚡ ${profile.xp} XP
          </div>
          <div class="progress-track" style="height:12px;background:rgba(0,0,0,0.2);">
            <div class="progress-fill gold" style="width:${rankPct}%;"></div>
          </div>
          <div style="font-size:12px;font-weight:800;margin-top:5px;opacity:0.95;">${escapeHtml(rankCaption)}</div>
        </div>
      </div>

      <!-- Quick Stats Row -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;">
        <div class="card" style="text-align:center;padding:14px;">
          <div style="font-size:26px;">🎵</div>
          <div style="font-family:var(--font-display);font-size:22px;font-weight:700;">${completedCount}/${totalPieces}</div>
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);">Pieces Completed</div>
        </div>
        <div class="card" style="text-align:center;padding:14px;">
          <div style="font-size:26px;">🔥</div>
          <div style="font-family:var(--font-display);font-size:22px;font-weight:700;">${profile.streak} <span style="font-size:13px;color:var(--text-muted);">(best ${profile.bestStreak})</span></div>
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);">Day Streak</div>
        </div>
        <div class="card" style="text-align:center;padding:14px;">
          <div style="font-size:26px;">🔎</div>
          <div style="font-family:var(--font-display);font-size:22px;font-weight:700;">${profile.stats.cluesCheckedTotal || 0}</div>
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);">Clues Spotted</div>
        </div>
        <div class="card" style="text-align:center;padding:14px;">
          <div style="font-size:26px;">🏆</div>
          <div style="font-family:var(--font-display);font-size:22px;font-weight:700;">${Object.keys(profile.bossCompleted || {}).length}/${guide.eras.length}</div>
          <div style="font-size:12px;font-weight:800;color:var(--text-muted);">Era Bosses Won</div>
        </div>
      </div>

      <!-- 12 Era Stamps -->
      <div class="card">
        <div class="card-title">
          <span>🛂 Era Passport Stamps</span>
          <span style="font-size:13px;color:var(--text-muted);font-weight:800;">Tap any stamp to explore</span>
        </div>
        <div class="stamps-grid">
          ${stampsHtml}
        </div>
      </div>

      <!-- Achievement Badges -->
      <div class="card">
        <div class="card-title">
          <span>🏅 Achievement Badges</span>
          <span style="font-size:13px;color:var(--green-dark);font-weight:900;">${badgesEarnedCount}/${BADGES.length} earned</span>
        </div>
        <div class="badges-grid">
          ${badgesHtml}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-passport-era]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.jumpToEraOnPath(btn.dataset.passportEra);
    });
  });
}
