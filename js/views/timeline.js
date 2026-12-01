// Interactive Visual Musical Timeline & World Map across all 12 Eras

import { playPop } from '../audio.js';
import { getEraMeta } from '../eras-meta.js';
import { store } from '../store.js';
import { escapeHtml } from '../utils.js';

export function renderTimelineView(container, guide, actions) {
  const profile = store.getActiveProfile();

  const classicalEras = guide.eras.filter((e) => e.category === 'Classical Music');
  const modernWorldEras = guide.eras.filter((e) => e.category !== 'Classical Music');

  const renderEraCard = (era) => {
    const meta = getEraMeta(era.id);
    const doneCount = era.pieces.filter((p) => profile.completedPieces[p.id]).length;
    const pct = Math.round((doneCount / Math.max(1, era.pieces.length)) * 100);
    const bossDone = !!profile.bossCompleted[era.id];

    return `
      <article class="timeline-card" style="--unit-color:${meta.color};--unit-dark:${meta.dark};">
        <div class="timeline-dot" aria-hidden="true">${meta.icon}</div>
        <div class="timeline-era-top">
          <div>
            <h3 style="font-size:20px;">${escapeHtml(era.name)}</h3>
            <div style="font-size:13px;font-weight:800;color:var(--text-muted);">${escapeHtml(era.subtitle)}</div>
          </div>
          <span class="period-badge">${escapeHtml(era.period)}</span>
        </div>

        <div class="anchor-tags">
          ${meta.anchors.map((a) => `<span class="anchor-tag">✨ ${escapeHtml(a)}</span>`).join('')}
        </div>

        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
          <div class="progress-track" style="height:10px;">
            <div class="progress-fill" style="width:${pct}%;background:${meta.color};"></div>
          </div>
          <span style="font-size:13px;font-weight:900;color:var(--text-muted);white-space:nowrap;">
            ${doneCount}/${era.pieces.length} ${bossDone ? '🏆' : ''}
          </span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button class="btn-3d btn-outline btn-sm" data-tl-guide="${escapeHtml(era.id)}">
            📖 Read Era Story
          </button>
          <button class="btn-3d btn-blue btn-sm" data-tl-jump="${escapeHtml(era.id)}">
            🎵 Explore Pieces →
          </button>
        </div>
      </article>
    `;
  };

  container.innerHTML = `
    <div class="timeline-wrap">
      <div class="card" style="background:linear-gradient(135deg,#eef9ff,#f4ffe8);border-color:#bfe8ff;">
        <h2 style="font-size:24px;margin-bottom:6px;">🗺️ Time-Travel Musical Map</h2>
        <p style="font-weight:700;color:var(--text-muted);">
          Journey across 1,500 years of history — from candlelit medieval monasteries and royal courts to Hollywood symphonies and musical comedy!
        </p>
      </div>

      <div>
        <h3 style="font-size:18px;margin-bottom:12px;color:var(--text-strong);">🏛️ Part 1: The Great Classical Timeline (500 AD – Present)</h3>
        <div class="timeline-track">
          ${classicalEras.map(renderEraCard).join('')}
        </div>
      </div>

      <div>
        <h3 style="font-size:18px;margin-bottom:12px;color:var(--text-strong);">🎬 Part 2: Film Scores &amp; Musical Comedy</h3>
        <div class="timeline-track">
          ${modernWorldEras.map(renderEraCard).join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-tl-guide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.openEraGuidebook(btn.dataset.tlGuide);
    });
  });

  container.querySelectorAll('[data-tl-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      actions.jumpToEraOnPath(btn.dataset.tlJump);
    });
  });
}
