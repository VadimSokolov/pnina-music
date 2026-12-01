// Parent & Teacher Mode Hub (Kid-safe YouTube, Daily Spotlight Picker, Guided Path Lock, Kid Profiles, Backup)

import { playPop, setSfxEnabled } from '../audio.js';
import { cloudSync } from '../cloud-sync.js';
import { AVATAR_CHOICES } from '../eras-meta.js';
import { clearFirebaseConfigOverride, saveFirebaseConfigOverride } from '../firebase-config.js';
import { store } from '../store.js';
import { setTtsRate } from '../tts.js';
import { escapeHtml, showToast } from '../utils.js';

let unlockedThisSession = false;
let gateChallenge = { a: 7, b: 8 };

function newMathGate() {
  gateChallenge = {
    a: 6 + Math.floor(Math.random() * 6),
    b: 6 + Math.floor(Math.random() * 6)
  };
}

export function renderParentView(container, guide, actions) {
  const settings = store.getParentSettings();

  if (!unlockedThisSession) {
    const usesPin = !!settings.parentPin;
    container.innerHTML = `
      <div class="parent-wrap">
        <div class="card" style="max-width:460px;margin:20px auto;text-align:center;">
          <div style="font-size:46px;margin-bottom:8px;">🔐</div>
          <h2 style="font-size:22px;margin-bottom:6px;">Parent &amp; Teacher Hub</h2>
          <p style="font-size:14px;font-weight:700;color:var(--text-muted);margin-bottom:16px;">
            ${usesPin
              ? 'Enter your 4-digit Parent PIN to manage profiles and settings.'
              : `Quick grown-up check: What is <strong>${gateChallenge.a} × ${gateChallenge.b}</strong>?`}
          </p>
          <form id="parent-gate-form" style="display:flex;flex-direction:column;gap:10px;">
            <input
              type="${usesPin ? 'password' : 'number'}"
              inputmode="numeric"
              id="parent-gate-input"
              class="form-control"
              placeholder="${usesPin ? 'Enter 4-digit PIN' : 'Type answer...'}"
              required
              autocomplete="off"
              style="text-align:center;font-size:18px;"
            />
            <button type="submit" class="btn-3d btn-blue btn-block">Unlock Parent Hub</button>
          </form>
        </div>
      </div>
    `;

    container.querySelector('#parent-gate-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = (container.querySelector('#parent-gate-input')?.value || '').trim();
      const ok = usesPin
        ? val === settings.parentPin
        : Number(val) === gateChallenge.a * gateChallenge.b;
      if (ok) {
        playPop();
        unlockedThisSession = true;
        renderParentView(container, guide, actions);
      } else {
        showToast(usesPin ? 'Incorrect PIN — try again!' : 'Not quite! Try again.');
        newMathGate();
        renderParentView(container, guide, actions);
      }
    });
    return;
  }

  const profiles = store.state.profiles;
  const activeId = store.state.activeProfileId;
  const sync = cloudSync.getSnapshot();

  const cloudSyncCardHtml = sync.user
    ? `
      <div class="card" style="background:#f0fdf4;border-color:#86efac;">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${sync.user.photoURL ? `<img src="${escapeHtml(sync.user.photoURL)}" alt="" style="width:44px;height:44px;border-radius:50%;border:2px solid #22c55e;" />` : '<span style="font-size:32px;">☁️</span>'}
            <div>
              <h3 style="font-size:18px;color:#166534;">☁️ Google Cloud Sync Active</h3>
              <div style="font-size:13px;font-weight:800;color:#15803d;">
                ${escapeHtml(sync.user.displayName)} (${escapeHtml(sync.user.email)})
              </div>
              <div style="font-size:12px;font-weight:700;color:var(--text-muted);">
                Status: ${escapeHtml(sync.status)}${sync.lastSyncedAt ? ` • Last synced ${escapeHtml(sync.lastSyncedAt)}` : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-3d btn-green btn-sm" id="cloud-sync-now-btn">🔄 Sync Now</button>
            <button class="btn-3d btn-outline btn-sm" id="cloud-signout-btn">Sign Out</button>
          </div>
        </div>
        ${sync.errorMsg ? `<p style="color:var(--red-dark);font-size:13px;font-weight:800;margin-top:8px;">⚠️ ${escapeHtml(sync.errorMsg)}</p>` : ''}
      </div>
    `
    : sync.configured
      ? `
        <div class="card" style="background:linear-gradient(135deg,#eef9ff,#f5ffec);border-color:#93c5fd;">
          <h3 style="font-size:18px;margin-bottom:6px;">☁️ Google Login &amp; Cross-Device Sync</h3>
          <p style="font-size:13px;font-weight:700;color:var(--text-muted);margin-bottom:12px;">
            Sign in with Google to automatically sync streaks, completed pieces, badges, and Pip's outfits across Android phones, tablets, and laptops!
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <button class="btn-3d btn-blue btn-sm" id="cloud-signin-btn">🔵 Sign in with Google</button>
            <button class="btn-3d btn-outline btn-sm" id="cloud-clear-cfg-btn">Reset Firebase Config</button>
          </div>
          ${sync.errorMsg ? `<p style="color:var(--red-dark);font-size:13px;font-weight:800;margin-top:8px;">⚠️ ${escapeHtml(sync.errorMsg)}</p>` : ''}
        </div>
      `
      : `
        <div class="card" style="background:#f8fafc;">
          <h3 style="font-size:18px;margin-bottom:6px;">☁️ Enable Google Login (Free Cross-Device Sync)</h3>
          <p style="font-size:13px;font-weight:700;color:var(--text-muted);margin-bottom:10px;">
            Right now progress saves locally on this device. To enable <strong>Sign in with Google</strong> across phones, tablets, and laptops for $0/month, follow the 5-minute guide in <code>FIREBASE_SETUP.md</code> and paste your Firebase Web Config JSON below (or inside <code>js/firebase-config.js</code> before deploying):
          </p>
          <textarea
            id="firebase-cfg-textarea"
            class="form-control"
            rows="4"
            placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
            style="font-family:monospace;font-size:12px;margin-bottom:8px;"
          ></textarea>
          <button class="btn-3d btn-blue btn-sm" id="save-firebase-cfg-btn">Save Firebase Config &amp; Enable Google Login</button>
        </div>
      `;

  const pieceOptionsHtml = guide.eras.map((era) => `
    <optgroup label="${escapeHtml(era.name)}">
      ${era.pieces.map((p) => `
        <option value="${escapeHtml(p.id)}" ${settings.dailyPieceId === p.id ? 'selected' : ''}>
          #${p.order} — ${escapeHtml(p.composer)}: ${escapeHtml(p.title)}
        </option>
      `).join('')}
    </optgroup>
  `).join('');

  container.innerHTML = `
    <div class="parent-wrap">
      <div class="card" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;background:#f8fafc;">
        <div>
          <h2 style="font-size:22px;">👨‍👩‍👧‍👦 Parent &amp; Teacher Hub</h2>
          <div style="font-size:13px;font-weight:700;color:var(--text-muted);">
            Customize kid-safety, pick today's featured piece, and manage sibling profiles.
          </div>
        </div>
        <button class="btn-3d btn-outline btn-sm" id="lock-parent-btn">🔒 Lock Hub</button>
      </div>

      ${cloudSyncCardHtml}

      <!-- Kid Safety & Learning Mode -->
      <div class="card">
        <h3 style="font-size:18px;margin-bottom:6px;">🛡️ Kid Safety &amp; Learning Controls</h3>

        <div class="toggle-row">
          <div>
            <strong>Kid-Safe YouTube Mode</strong>
            <div style="font-size:13px;color:var(--text-muted);font-weight:700;">
              Hide outbound "Open on YouTube / YouTube Music" links so kids stay inside the app's embedded player.
            </div>
          </div>
          <label class="switch">
            <input type="checkbox" id="toggle-kidsafe" ${settings.kidSafeMode ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="toggle-row">
          <div>
            <strong>Guided Path Lock</strong>
            <div style="font-size:13px;color:var(--text-muted);font-weight:700;">
              When ON, kids unlock pieces one-by-one inside each era. When OFF (recommended), kids can freely explore any piece!
            </div>
          </div>
          <label class="switch">
            <input type="checkbox" id="toggle-guided" ${settings.guidedPathLock ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="toggle-row">
          <div>
            <strong>Playful Sound Effects</strong>
            <div style="font-size:13px;color:var(--text-muted);font-weight:700;">
              Musical chimes for checking off clues, answering quizzes, and opening chests.
            </div>
          </div>
          <label class="switch">
            <input type="checkbox" id="toggle-sfx" ${settings.sfxEnabled ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="toggle-row">
          <div>
            <strong>Read-Aloud (Text-to-Speech) Speed</strong>
            <div style="font-size:13px;color:var(--text-muted);font-weight:700;">
              Adjust narration speed for era overviews and concert-lecture stories.
            </div>
          </div>
          <select id="select-tts-rate" class="form-control" style="width:auto;">
            <option value="0.85" ${settings.ttsRate === 0.85 ? 'selected' : ''}>0.85× (Relaxed)</option>
            <option value="1" ${settings.ttsRate === 1 ? 'selected' : ''}>1.0× (Normal)</option>
            <option value="1.15" ${settings.ttsRate === 1.15 ? 'selected' : ''}>1.15× (Brisk)</option>
          </select>
        </div>
      </div>

      <!-- Daily Spotlight Picker -->
      <div class="card">
        <h3 style="font-size:18px;margin-bottom:8px;">⭐ Pick Today's Featured Piece</h3>
        <p style="font-size:13px;font-weight:700;color:var(--text-muted);margin-bottom:12px;">
          Pin a specific piece to the top of the kid's home path (great for music lessons, family car rides, or bedtime listening!).
        </p>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <select id="daily-piece-select" class="form-control">
            <option value="">✨ Automatic Daily Pick (rotates every day)</option>
            ${pieceOptionsHtml}
          </select>
          <input
            type="text"
            id="daily-note-input"
            class="form-control"
            maxlength="120"
            placeholder="Optional note for your child (e.g. 'Listen for the brass horns!')"
            value="${escapeHtml(settings.dailyNote || '')}"
          />
          <button class="btn-3d btn-green btn-sm" id="save-daily-btn" style="align-self:flex-start;">
            Save Today's Spotlight
          </button>
        </div>
      </div>

      <!-- Kid Profiles -->
      <div class="card">
        <h3 style="font-size:18px;margin-bottom:10px;">🧒 Kid Profiles</h3>
        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
          ${profiles.map((p) => `
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px;border-radius:14px;border:2px solid ${p.id === activeId ? 'var(--green)' : 'var(--border)'};background:${p.id === activeId ? '#f5ffec' : '#fff'};">
              <div style="display:flex;align-items:center;gap:10px;">
                <span style="font-size:28px;">${p.avatar}</span>
                <div>
                  <strong>${escapeHtml(p.name)}</strong> ${p.id === activeId ? '<span style="font-size:11px;font-weight:900;color:var(--green-dark);">(Active)</span>' : ''}
                  <div style="font-size:12px;font-weight:700;color:var(--text-muted);">
                    ${Object.keys(p.completedPieces).length} pieces • ⚡ ${p.xp} XP • 🔥 ${p.streak}d streak
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${p.id !== activeId ? `<button class="btn-3d btn-blue btn-sm" data-switch-prof="${escapeHtml(p.id)}">Switch</button>` : ''}
                <button class="btn-3d btn-outline btn-sm" data-reset-prof="${escapeHtml(p.id)}">Reset</button>
                ${profiles.length > 1 ? `<button class="btn-3d btn-red btn-sm" data-del-prof="${escapeHtml(p.id)}">Delete</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>

        <form id="add-profile-form" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:12px;border-top:2px solid var(--border);">
          <select id="new-prof-avatar" class="form-control" style="width:74px;font-size:20px;">
            ${AVATAR_CHOICES.map((a) => `<option value="${a}">${a}</option>`).join('')}
          </select>
          <input type="text" id="new-prof-name" class="form-control" style="flex:1;min-width:150px;" placeholder="Add child's name..." maxlength="24" required />
          <button type="submit" class="btn-3d btn-green btn-sm">+ Add Profile</button>
        </form>
      </div>

      <!-- Optional Parent PIN & Progress Backup -->
      <div class="card">
        <h3 style="font-size:18px;margin-bottom:10px;">💾 Parent PIN &amp; Progress Backup</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;">
          <input type="password" inputmode="numeric" maxlength="4" id="parent-pin-input" class="form-control" style="max-width:210px;" placeholder="Optional 4-digit PIN" value="${escapeHtml(settings.parentPin || '')}" />
          <button class="btn-3d btn-outline btn-sm" id="save-pin-btn">Save PIN</button>
          <span style="font-size:12px;color:var(--text-muted);font-weight:700;">Leave blank to use quick math check.</span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;padding-top:12px;border-top:2px solid var(--border);">
          <button class="btn-3d btn-blue btn-sm" id="export-backup-btn">⬇️ Download Progress Backup</button>
          <label class="btn-3d btn-outline btn-sm" style="cursor:pointer;">
            ⬆️ Restore Backup JSON
            <input type="file" id="import-backup-input" accept="application/json" class="hidden" />
          </label>
        </div>
      </div>
    </div>
  `;

  // Wire events
  container.querySelector('#cloud-signin-btn')?.addEventListener('click', async () => {
    playPop();
    await cloudSync.signInWithGoogle();
    actions.refreshAll();
  });

  container.querySelector('#cloud-signout-btn')?.addEventListener('click', async () => {
    playPop();
    await cloudSync.signOut();
    actions.refreshAll();
  });

  container.querySelector('#cloud-sync-now-btn')?.addEventListener('click', async () => {
    playPop();
    await cloudSync.pushNow();
    showToast('☁️ Progress synced to Google cloud!', 'success');
    actions.refreshAll();
  });

  container.querySelector('#cloud-clear-cfg-btn')?.addEventListener('click', () => {
    clearFirebaseConfigOverride();
    showToast('Local Firebase config cleared.');
    actions.refreshAll();
  });

  container.querySelector('#save-firebase-cfg-btn')?.addEventListener('click', async () => {
    const raw = (container.querySelector('#firebase-cfg-textarea')?.value || '').trim();
    try {
      const parsed = JSON.parse(raw);
      saveFirebaseConfigOverride(parsed);
      await cloudSync.init();
      playPop();
      showToast('☁️ Firebase connected! Tap "Sign in with Google" to sync.', 'success');
      actions.refreshAll();
    } catch (err) {
      showToast(err?.message || 'Paste valid JSON with apiKey, authDomain, and projectId.');
    }
  });

  container.querySelector('#lock-parent-btn')?.addEventListener('click', () => {
    unlockedThisSession = false;
    newMathGate();
    renderParentView(container, guide, actions);
  });

  container.querySelector('#toggle-kidsafe')?.addEventListener('change', (e) => {
    store.updateParentSettings({ kidSafeMode: e.target.checked });
    showToast(e.target.checked ? '🛡️ Kid-Safe YouTube Mode ON' : 'External YouTube links visible');
  });

  container.querySelector('#toggle-guided')?.addEventListener('change', (e) => {
    store.updateParentSettings({ guidedPathLock: e.target.checked });
    showToast(e.target.checked ? '🔒 Guided Path Lock ON' : '🧭 Open Discovery Mode ON');
  });

  container.querySelector('#toggle-sfx')?.addEventListener('change', (e) => {
    store.updateParentSettings({ sfxEnabled: e.target.checked });
    setSfxEnabled(e.target.checked);
    if (e.target.checked) playPop();
  });

  container.querySelector('#select-tts-rate')?.addEventListener('change', (e) => {
    const rate = Number(e.target.value);
    store.updateParentSettings({ ttsRate: rate });
    setTtsRate(rate);
    showToast(`Read-Aloud speed set to ${rate}×`);
  });

  container.querySelector('#save-daily-btn')?.addEventListener('click', () => {
    const dailyPieceId = container.querySelector('#daily-piece-select').value || null;
    const dailyNote = container.querySelector('#daily-note-input').value.trim();
    store.updateParentSettings({ dailyPieceId, dailyNote });
    playPop();
    showToast('⭐ Today\'s Spotlight updated!', 'success');
    actions.refreshAll();
  });

  container.querySelector('#add-profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = container.querySelector('#new-prof-name').value.trim();
    const avatar = container.querySelector('#new-prof-avatar').value;
    if (!name) return;
    store.addProfile(name, avatar);
    playPop();
    showToast(`Welcome, ${avatar} ${name}!`, 'success');
    actions.refreshAll();
  });

  container.querySelectorAll('[data-switch-prof]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.switchProfile(btn.dataset.switchProf);
      playPop();
      showToast('Switched active kid profile!');
      actions.refreshAll();
    });
  });

  container.querySelectorAll('[data-reset-prof]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (window.confirm('Reset all XP, streaks, and completed pieces for this profile?')) {
        store.resetProfileProgress(btn.dataset.resetProf);
        showToast('Profile progress reset.');
        actions.refreshAll();
      }
    });
  });

  container.querySelectorAll('[data-del-prof]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (window.confirm('Delete this kid profile permanently?')) {
        store.deleteProfile(btn.dataset.delProf);
        showToast('Profile deleted.');
        actions.refreshAll();
      }
    });
  });

  container.querySelector('#save-pin-btn')?.addEventListener('click', () => {
    const pin = container.querySelector('#parent-pin-input').value.trim();
    if (pin && !/^\d{4}$/.test(pin)) {
      showToast('PIN must be exactly 4 digits (or leave blank).');
      return;
    }
    store.updateParentSettings({ parentPin: pin });
    showToast(pin ? '🔐 4-digit Parent PIN saved!' : 'Switched back to quick math gate.');
  });

  container.querySelector('#export-backup-btn')?.addEventListener('click', () => {
    const blob = new Blob([store.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `music-quest-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('💾 Progress backup downloaded!');
  });

  container.querySelector('#import-backup-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        store.importJson(String(reader.result));
        showToast('✅ Backup restored successfully!', 'success');
        actions.refreshAll();
      } catch {
        showToast('Could not read that backup file.');
      }
    };
    reader.readAsText(file);
  });
}
