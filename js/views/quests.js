// Daily Quests & Pip's Note-Gem Music Shop View

import { playChestOpen, playPop } from '../audio.js';
import { SHOP_ITEMS } from '../eras-meta.js';
import { renderPip } from '../mascot.js';
import { store } from '../store.js';
import { escapeHtml, launchConfetti, showToast } from '../utils.js';

export function renderQuestsShopView(container, _guide, actions) {
  const profile = store.getActiveProfile();
  const quests = store.getDailyQuests();

  const questsHtml = quests.map((q) => {
    const pct = Math.min(100, Math.round((q.current / q.target) * 100));
    const ready = q.current >= q.target && !q.claimed;
    return `
      <div class="quest-row ${q.claimed ? 'done' : ''}">
        <div class="quest-icon">${q.icon}</div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
            <strong style="font-family:var(--font-display);font-size:16px;">${escapeHtml(q.title)}</strong>
            <span style="font-size:13px;font-weight:900;color:var(--blue-dark);">+${q.rewardGems} 💎</span>
          </div>
          <div style="font-size:13px;color:var(--text-muted);font-weight:700;margin-bottom:6px;">${escapeHtml(q.desc)}</div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="progress-track" style="height:11px;">
              <div class="progress-fill ${q.claimed ? '' : 'gold'}" style="width:${pct}%;"></div>
            </div>
            <span style="font-size:12px;font-weight:900;color:var(--text-muted);">${q.current}/${q.target}</span>
          </div>
        </div>
        <div>
          ${q.claimed
            ? `<span style="font-weight:900;color:var(--green-dark);font-size:13px;">✅ Done</span>`
            : ready
              ? `<button class="btn-3d btn-gold btn-sm" data-claim-quest="${escapeHtml(q.id)}">🎁 Claim</button>`
              : `<span style="font-size:22px;opacity:0.45;">🎁</span>`}
        </div>
      </div>
    `;
  }).join('');

  const shopHtml = SHOP_ITEMS.map((item) => {
    const isFreeze = item.type === 'consumable';
    const owned = !isFreeze && profile.ownedOutfits.includes(item.id);
    const equipped = !isFreeze && profile.equippedOutfits.includes(item.id);
    const canAfford = profile.gems >= item.cost;

    let actionBtn = '';
    if (isFreeze) {
      const maxed = profile.streakFreezes >= 3;
      actionBtn = `
        <button class="btn-3d ${canAfford && !maxed ? 'btn-blue' : 'btn-outline'} btn-sm btn-block"
          data-buy-item="${escapeHtml(item.id)}" ${!canAfford || maxed ? 'disabled' : ''}>
          ${maxed ? 'Max Owned (3/3)' : `Buy • ${item.cost} 💎`}
        </button>
      `;
    } else if (owned) {
      actionBtn = `
        <button class="btn-3d ${equipped ? 'btn-green' : 'btn-outline'} btn-sm btn-block"
          data-equip-item="${escapeHtml(item.id)}">
          ${equipped ? '✓ Wearing (Remove)' : 'Wear on Pip'}
        </button>
      `;
    } else {
      actionBtn = `
        <button class="btn-3d ${canAfford ? 'btn-gold' : 'btn-outline'} btn-sm btn-block"
          data-buy-item="${escapeHtml(item.id)}" ${!canAfford ? 'disabled' : ''}>
          Unlock • ${item.cost} 💎
        </button>
      `;
    }

    return `
      <div class="shop-item ${equipped ? 'equipped' : ''}">
        <div class="shop-item-icon">${item.icon}</div>
        <div style="font-family:var(--font-display);font-weight:700;font-size:16px;">${escapeHtml(item.name)}</div>
        <div style="font-size:13px;color:var(--text-muted);font-weight:700;flex:1;">
          ${escapeHtml(item.description)}
          ${isFreeze ? `<div style="margin-top:4px;color:var(--blue-dark);">Owned: ${profile.streakFreezes}/3 🧊</div>` : ''}
        </div>
        ${actionBtn}
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="quests-grid">
      <div class="card">
        <div class="card-title">
          <span>🎯 Today's Daily Quests</span>
          <span style="font-size:13px;color:var(--text-muted);font-weight:800;">Resets every day</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${questsHtml}
        </div>
      </div>

      <div class="card">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:16px;margin-bottom:16px;padding-bottom:14px;border-bottom:2px solid var(--border);">
          <div>
            ${renderPip({ mood: 'celebrate', equipped: profile.equippedOutfits, size: 96 })}
          </div>
          <div style="flex:1;min-width:180px;">
            <h2 style="font-size:22px;margin-bottom:4px;">🛍️ Pip's Music Shop</h2>
            <p style="font-size:14px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">
              Spend your Note Gems to dress up Pip the Songbird or stock up on Streak Freezes!
            </p>
            <div class="stat-pill gems-pill" style="font-size:16px;padding:7px 14px;">
              💎 ${profile.gems} Note Gems available
            </div>
          </div>
        </div>

        <div class="shop-grid">
          ${shopHtml}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-claim-quest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reward = store.claimDailyQuest(btn.dataset.claimQuest);
      if (reward) {
        playChestOpen();
        launchConfetti(1800);
        showToast(`🎉 Quest Complete! +${reward.gems} 💎 & +${reward.xp} XP!`, 'success');
        actions.refreshAll();
      }
    });
  });

  container.querySelectorAll('[data-buy-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = store.buyShopItem(btn.dataset.buyItem);
      if (res.ok) {
        playChestOpen();
        launchConfetti(1800);
        showToast(`✨ Unlocked ${res.item.name}!`, 'gold');
        actions.refreshAll();
      } else {
        showToast(res.reason || 'Could not buy item');
      }
    });
  });

  container.querySelectorAll('[data-equip-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playPop();
      store.toggleEquipOutfit(btn.dataset.equipItem);
      actions.refreshAll();
    });
  });
}
