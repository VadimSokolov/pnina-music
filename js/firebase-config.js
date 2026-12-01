// Firebase configuration for Google Sign-In + Firestore Cross-Device Progress Sync.
// See FIREBASE_SETUP.md (5 minutes, 100% free Spark plan) to fill in your own project values.
// You can either paste them here before deploying, OR paste them inside Parent Hub -> Cloud Sync.

const OVERRIDE_KEY = 'pnina_music_quest_firebase_cfg_v1';

export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};

export function getFirebaseConfig() {
  if (FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId) {
    return FIREBASE_CONFIG;
  }
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY);
    if (!raw) return FIREBASE_CONFIG;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.apiKey && parsed.projectId) {
      return parsed;
    }
  } catch {
    // ignore invalid local override
  }
  return FIREBASE_CONFIG;
}

export function saveFirebaseConfigOverride(cfg) {
  if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.authDomain) {
    throw new Error('Config must include apiKey, authDomain, and projectId.');
  }
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify({
    apiKey: String(cfg.apiKey).trim(),
    authDomain: String(cfg.authDomain).trim(),
    projectId: String(cfg.projectId).trim(),
    storageBucket: String(cfg.storageBucket || '').trim(),
    messagingSenderId: String(cfg.messagingSenderId || '').trim(),
    appId: String(cfg.appId || '').trim()
  }));
}

export function clearFirebaseConfigOverride() {
  localStorage.removeItem(OVERRIDE_KEY);
}

export function isFirebaseConfigured() {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId);
}
