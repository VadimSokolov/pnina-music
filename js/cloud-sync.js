// Google Sign-In + Real-Time Firestore Cloud Progress Sync (with conflict-free merge!)

import { getFirebaseConfig, isFirebaseConfigured } from './firebase-config.js';
import { store } from './store.js';
import { showToast } from './utils.js';

const FIREBASE_VERSION = '10.14.1';

/**
 * Conflict-free merge of two Music Quest state objects (local device + Google cloud).
 * Unions completed pieces, badges, outfits, chests & clues so offline practice is never lost!
 */
export function mergeStates(local, remote) {
  if (!remote || !Array.isArray(remote.profiles) || !remote.profiles.length) return local;
  if (!local || !Array.isArray(local.profiles) || !local.profiles.length) return remote;

  const byId = new Map();
  for (const p of remote.profiles) byId.set(p.id, structuredClone(p));

  for (const lp of local.profiles) {
    const rp = byId.get(lp.id);
    if (!rp) {
      byId.set(lp.id, structuredClone(lp));
      continue;
    }

    // Respect deliberate parent Reset: whichever side was reset more recently wins cleanly
    const lReset = lp.resetAt || 0;
    const rReset = rp.resetAt || 0;
    if (lReset > rReset) {
      byId.set(lp.id, structuredClone(lp));
      continue;
    }
    if (rReset > lReset) {
      byId.set(lp.id, structuredClone(rp));
      continue;
    }

    // Merge completedPieces (union, keeping best accuracy & clues union)
    const completedPieces = { ...(rp.completedPieces || {}) };
    for (const [pid, lrec] of Object.entries(lp.completedPieces || {})) {
      const rrec = completedPieces[pid];
      if (!rrec) {
        completedPieces[pid] = structuredClone(lrec);
      } else {
        completedPieces[pid] = {
          completedAt: lrec.completedAt >= rrec.completedAt ? lrec.completedAt : rrec.completedAt,
          bestAccuracy: Math.max(lrec.bestAccuracy || 0, rrec.bestAccuracy || 0),
          cluesChecked: Array.from(new Set([...(rrec.cluesChecked || []), ...(lrec.cluesChecked || [])])),
          listens: Math.max(lrec.listens || 1, rrec.listens || 1)
        };
      }
    }

    // Merge pieceProgress clues
    const pieceProgress = { ...(rp.pieceProgress || {}) };
    for (const [pid, lprog] of Object.entries(lp.pieceProgress || {})) {
      const rprog = pieceProgress[pid];
      pieceProgress[pid] = {
        cluesChecked: Array.from(new Set([...(rprog?.cluesChecked || []), ...(lprog?.cluesChecked || [])]))
      };
    }

    // Merge bossCompleted
    const bossCompleted = { ...(rp.bossCompleted || {}) };
    for (const [eid, lb] of Object.entries(lp.bossCompleted || {})) {
      const rb = bossCompleted[eid];
      if (!rb || (lb.score || 0) > (rb.score || 0)) {
        bossCompleted[eid] = structuredClone(lb);
      }
    }

    // Merge daily stats (same day -> take max; newer day wins)
    let daily = rp.daily;
    if (!daily || (lp.daily?.date || '') > (rp.daily?.date || '')) {
      daily = structuredClone(lp.daily);
    } else if (lp.daily?.date === rp.daily?.date) {
      daily = {
        date: lp.daily.date,
        piecesToday: Math.max(lp.daily.piecesToday || 0, rp.daily.piecesToday || 0),
        cluesToday: Math.max(lp.daily.cluesToday || 0, rp.daily.cluesToday || 0),
        correctQuizToday: Math.max(lp.daily.correctQuizToday || 0, rp.daily.correctQuizToday || 0),
        claimedQuests: { ...(rp.daily.claimedQuests || {}), ...(lp.daily.claimedQuests || {}) }
      };
    }

    const lastActiveDate =
      (lp.lastActiveDate || '') >= (rp.lastActiveDate || '') ? lp.lastActiveDate : rp.lastActiveDate;

    byId.set(lp.id, {
      ...rp,
      ...lp,
      xp: Math.max(lp.xp || 0, rp.xp || 0),
      gems: Math.max(lp.gems || 0, rp.gems || 0),
      streak: lastActiveDate === lp.lastActiveDate
        ? Math.max(lp.streak || 0, rp.lastActiveDate === lp.lastActiveDate ? (rp.streak || 0) : 0)
        : (rp.streak || 0),
      bestStreak: Math.max(lp.bestStreak || 0, rp.bestStreak || 0),
      lastActiveDate,
      streakFreezes: Math.max(lp.streakFreezes ?? 0, rp.streakFreezes ?? 0),
      completedPieces,
      pieceProgress,
      claimedEraChests: { ...(rp.claimedEraChests || {}), ...(lp.claimedEraChests || {}) },
      bossCompleted,
      ownedOutfits: Array.from(new Set([...(rp.ownedOutfits || []), ...(lp.ownedOutfits || [])])),
      equippedOutfits: lp.equippedOutfits?.length ? lp.equippedOutfits : (rp.equippedOutfits || []),
      earnedBadges: { ...(rp.earnedBadges || {}), ...(lp.earnedBadges || {}) },
      daily,
      stats: {
        cluesCheckedTotal: Math.max(lp.stats?.cluesCheckedTotal || 0, rp.stats?.cluesCheckedTotal || 0),
        perfectQuizzes: Math.max(lp.stats?.perfectQuizzes || 0, rp.stats?.perfectQuizzes || 0),
        totalQuizCorrect: Math.max(lp.stats?.totalQuizCorrect || 0, rp.stats?.totalQuizCorrect || 0)
      }
    });
  }

  const mergedProfiles = Array.from(byId.values());
  const activeProfileId = mergedProfiles.some((p) => p.id === local.activeProfileId)
    ? local.activeProfileId
    : mergedProfiles[0].id;

  return {
    version: 1,
    activeProfileId,
    profiles: mergedProfiles,
    parentSettings: { ...(remote.parentSettings || {}), ...(local.parentSettings || {}) }
  };
}

class CloudSync {
  constructor() {
    this.user = null;
    this.status = 'idle'; // 'unconfigured' | 'idle' | 'signing-in' | 'syncing' | 'synced' | 'error'
    this.lastSyncedAt = null;
    this.errorMsg = '';
    this.listeners = new Set();

    this._sdk = null;
    this._auth = null;
    this._db = null;
    this._unsubDoc = null;
    this._pushTimer = null;
    this._applyingRemote = false;
    this._storeSubscribed = false;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  getSnapshot() {
    return {
      configured: isFirebaseConfigured(),
      user: this.user,
      status: isFirebaseConfigured() ? this.status : 'unconfigured',
      lastSyncedAt: this.lastSyncedAt,
      errorMsg: this.errorMsg
    };
  }

  async init() {
    if (!isFirebaseConfigured()) {
      this.status = 'unconfigured';
      this.notify();
      return false;
    }

    if (this._auth) return true;

    try {
      const cfg = getFirebaseConfig();
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
      ]);

      this._sdk = { appMod, authMod, fsMod };
      const existing = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
      this._auth = authMod.getAuth(existing);
      this._db = fsMod.getFirestore(existing);

      // Handle mobile redirect sign-in result if returning from Google redirect
      authMod.getRedirectResult(this._auth).catch(() => {});

      authMod.onAuthStateChanged(this._auth, async (fbUser) => {
        this.user = fbUser
          ? {
              uid: fbUser.uid,
              displayName: fbUser.displayName || 'Google User',
              email: fbUser.email || '',
              photoURL: fbUser.photoURL || ''
            }
          : null;

        this.stopDocListener();

        if (this.user) {
          await this.attachSyncForUser(this.user.uid);
        } else {
          this.status = 'idle';
          this.notify();
        }
      });

      if (!this._storeSubscribed) {
        this._storeSubscribed = true;
        store.subscribe(() => {
          if (this.user && !this._applyingRemote) {
            this.schedulePush();
          }
        });
      }

      this.status = 'idle';
      this.notify();
      return true;
    } catch (err) {
      this.status = 'error';
      this.errorMsg = err?.message || 'Could not load Firebase SDK (check internet or config).';
      this.notify();
      return false;
    }
  }

  stopDocListener() {
    if (this._unsubDoc) {
      this._unsubDoc();
      this._unsubDoc = null;
    }
  }

  async attachSyncForUser(uid) {
    if (!this._db || !this._sdk) return;
    const { doc, getDoc, onSnapshot, setDoc } = this._sdk.fsMod;
    const docRef = doc(this._db, 'users', uid, 'musicQuest', 'state');

    this.status = 'syncing';
    this.errorMsg = '';
    this.notify();

    try {
      // Initial fetch + conflict-free merge
      const snap = await getDoc(docRef);
      const remoteData = snap.exists() ? snap.data()?.payload : null;
      const merged = mergeStates(store.state, remoteData);

      this._applyingRemote = true;
      store.state = merged;
      store.save();
      store.notify();
      this._applyingRemote = false;

      // Write merged state back so cloud has any offline progress
      await setDoc(docRef, {
        payload: merged,
        updatedAt: new Date().toISOString()
      });

      this.status = 'synced';
      this.lastSyncedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      this.notify();

      // Live real-time listener for updates from other devices
      this._unsubDoc = onSnapshot(
        docRef,
        (liveSnap) => {
          if (!liveSnap.exists() || liveSnap.metadata.hasPendingWrites) return;
          const payload = liveSnap.data()?.payload;
          if (!payload) return;
          const next = mergeStates(store.state, payload);
          if (JSON.stringify(next) !== JSON.stringify(store.state)) {
            this._applyingRemote = true;
            store.state = next;
            store.save();
            store.notify();
            this._applyingRemote = false;
            this.lastSyncedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            this.notify();
          }
        },
        (err) => {
          this.status = 'error';
          this.errorMsg = err?.message || 'Cloud sync paused.';
          this.notify();
        }
      );
    } catch (err) {
      this.status = 'error';
      this.errorMsg = err?.message || 'Firestore permission or network error.';
      this.notify();
    }
  }

  schedulePush() {
    if (this._pushTimer) clearTimeout(this._pushTimer);
    this._pushTimer = setTimeout(() => {
      this.pushNow();
    }, 800);
  }

  async pushNow() {
    if (!this.user || !this._db || !this._sdk) return;
    const { doc, setDoc } = this._sdk.fsMod;
    const docRef = doc(this._db, 'users', this.user.uid, 'musicQuest', 'state');
    this.status = 'syncing';
    this.notify();
    try {
      await setDoc(docRef, {
        payload: store.state,
        updatedAt: new Date().toISOString()
      });
      this.status = 'synced';
      this.lastSyncedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      this.errorMsg = '';
      this.notify();
    } catch (err) {
      this.status = 'error';
      this.errorMsg = err?.message || 'Sync upload failed (saved locally!).';
      this.notify();
    }
  }

  async signInWithGoogle() {
    if (!isFirebaseConfigured()) {
      showToast('Add your free Firebase config in Parent Hub to enable Google Sign-In!');
      return false;
    }
    const ok = await this.init();
    if (!ok || !this._auth || !this._sdk) return false;

    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = this._sdk.authMod;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    this.status = 'signing-in';
    this.errorMsg = '';
    this.notify();

    try {
      await signInWithPopup(this._auth, provider);
      showToast('☁️ Signed in with Google! Progress synced across devices.', 'success');
      return true;
    } catch (err) {
      // Fallback to redirect on strict mobile PWA popup blockers
      if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(this._auth, provider);
        return true;
      }
      if (err?.code !== 'auth/popup-closed-by-user') {
        this.status = 'error';
        this.errorMsg = err?.message || 'Google Sign-In failed.';
        showToast(this.errorMsg);
      } else {
        this.status = 'idle';
      }
      this.notify();
      return false;
    }
  }

  async signOut() {
    if (!this._auth || !this._sdk) return;
    this.stopDocListener();
    await this._sdk.authMod.signOut(this._auth);
    this.user = null;
    this.status = 'idle';
    this.notify();
    showToast('Signed out. Local progress stays saved on this device.');
  }
}

export const cloudSync = new CloudSync();
