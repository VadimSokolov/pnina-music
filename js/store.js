// Local-first State Store: Multi-kid profiles, Streaks, XP, Gems, Daily Quests, Shop, Parent Settings

import { BADGES, SHOP_ITEMS } from './eras-meta.js';
import { daysBetween, todayKey } from './utils.js';

const STORAGE_KEY = 'pnina_music_quest_state_v1';

function createDefaultProfile(name = 'Music Explorer', avatar = '🐦', id = null) {
  return {
    id: id || `kid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    avatar,
    xp: 0,
    gems: 30, // Starter gems so kids immediately feel excited about the Music Shop!
    streak: 0,
    bestStreak: 0,
    lastActiveDate: null,
    streakFreezes: 1, // 1 complimentary freeze
    completedPieces: {}, // pieceId -> { completedAt, bestAccuracy, cluesChecked: [idx], listens: count }
    pieceProgress: {},   // pieceId -> { cluesChecked: [idx] } (saved even mid-lesson!)
    claimedEraChests: {}, // eraId -> true
    bossCompleted: {},   // eraId -> { score, total, completedAt }
    ownedOutfits: [],    // ['outfit-crown', ...]
    equippedOutfits: [], // ['outfit-crown', ...]
    earnedBadges: {},    // badgeId -> dateKey
    daily: {
      date: todayKey(),
      piecesToday: 0,
      cluesToday: 0,
      correctQuizToday: 0,
      claimedQuests: {} // questId -> true
    },
    stats: {
      cluesCheckedTotal: 0,
      perfectQuizzes: 0,
      totalQuizCorrect: 0
    }
  };
}

function createDefaultState() {
  const starter = createDefaultProfile('Explorer', '🐦', 'kid-default');
  return {
    version: 2,
    activeProfileId: starter.id,
    profiles: [starter],
    parentSettings: {
      kidSafeMode: false,     // Show "Listen on YouTube Music" by default; parents can switch to Embed-Only mode
      guidedPathLock: false,  // Open discovery by default; parents can toggle sequential unlock
      dailyPieceId: null,     // Optional parent/teacher spotlight piece
      dailyNote: '',          // Optional parent/teacher note for today's spotlight
      sfxEnabled: true,
      ttsRate: 1.0,
      parentPin: ''           // Optional custom 4-digit PIN (empty = quick multiplication gate)
    }
  };
}

class Store {
  constructor() {
    this.state = this.load();
    this.guide = null;
    this.listeners = new Set();
  }

  setGuide(guide) {
    this.guide = guide;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.save();
    this.listeners.forEach((fn) => fn(this.state));
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.profiles) || !parsed.profiles.length) {
        return createDefaultState();
      }
      // Ensure forward-compatible fields
      const defaults = createDefaultState();
      parsed.parentSettings = { ...defaults.parentSettings, ...(parsed.parentSettings || {}) };
      // Migrate v1 -> v2: show "Listen on YouTube Music" button by default
      if ((parsed.version || 1) < 2) {
        parsed.parentSettings.kidSafeMode = false;
        parsed.version = 2;
      }
      parsed.profiles = parsed.profiles.map((p) => {
        const base = createDefaultProfile(p.name, p.avatar, p.id);
        return {
          ...base,
          ...p,
          daily: { ...base.daily, ...(p.daily || {}) },
          stats: { ...base.stats, ...(p.stats || {}) }
        };
      });
      if (!parsed.profiles.some((p) => p.id === parsed.activeProfileId)) {
        parsed.activeProfileId = parsed.profiles[0].id;
      }
      return parsed;
    } catch {
      return createDefaultState();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  getActiveProfile() {
    const p = this.state.profiles.find((x) => x.id === this.state.activeProfileId) || this.state.profiles[0];
    this.ensureDailyFresh(p);
    return p;
  }

  getParentSettings() {
    return this.state.parentSettings;
  }

  ensureDailyFresh(profile) {
    const today = todayKey();
    if (!profile.daily || profile.daily.date !== today) {
      profile.daily = {
        date: today,
        piecesToday: 0,
        cluesToday: 0,
        correctQuizToday: 0,
        claimedQuests: {}
      };
    }
    // Check streak expiration passively (applying freeze if missed exactly 1 day)
    if (profile.lastActiveDate && profile.streak > 0) {
      const gap = daysBetween(profile.lastActiveDate, today);
      if (gap === 2 && profile.streakFreezes > 0) {
        // Auto-protect with Streak Freeze!
        profile.streakFreezes -= 1;
        // Shift lastActiveDate to yesterday so completing today keeps streak alive
        const yest = new Date();
        yest.setDate(yest.getDate() - 1);
        profile.lastActiveDate = todayKey(yest);
      } else if (gap >= 2) {
        profile.streak = 0;
      }
    }
  }

  /** Touch streak when a kid completes a lesson or boss challenge */
  touchStreak(profile) {
    const today = todayKey();
    if (profile.lastActiveDate === today) return false; // already lit today
    if (!profile.lastActiveDate) {
      profile.streak = 1;
    } else {
      const gap = daysBetween(profile.lastActiveDate, today);
      if (gap <= 1) {
        profile.streak += 1;
      } else {
        profile.streak = 1;
      }
    }
    profile.lastActiveDate = today;
    if (profile.streak > profile.bestStreak) {
      profile.bestStreak = profile.streak;
    }
    return true; // newly lit today!
  }

  isStreakLitToday(profile = this.getActiveProfile()) {
    return profile.lastActiveDate === todayKey() && profile.streak > 0;
  }

  /** Toggle a 'Listen For' clue during active listening */
  toggleClue(pieceId, clueIndex) {
    const p = this.getActiveProfile();
    if (!p.pieceProgress[pieceId]) {
      p.pieceProgress[pieceId] = { cluesChecked: [] };
    }
    const list = p.pieceProgress[pieceId].cluesChecked;
    const exists = list.includes(clueIndex);
    let newlyAdded = false;
    if (exists) {
      p.pieceProgress[pieceId].cluesChecked = list.filter((i) => i !== clueIndex);
    } else {
      list.push(clueIndex);
      p.daily.cluesToday += 1;
      p.stats.cluesCheckedTotal += 1;
      newlyAdded = true;
    }
    this.checkBadges(p);
    this.notify();
    return { checked: !exists, newlyAdded };
  }

  getCheckedClues(pieceId) {
    const p = this.getActiveProfile();
    const prog = p.pieceProgress[pieceId]?.cluesChecked || [];
    const done = p.completedPieces[pieceId]?.cluesChecked || [];
    return Array.from(new Set([...prog, ...done]));
  }

  /** Quick check-off when a kid listens on YouTube Music directly */
  toggleListenedQuick(piece) {
    const p = this.getActiveProfile();
    this.ensureDailyFresh(p);
    if (p.completedPieces[piece.id]) {
      return { alreadyDone: true };
    }
    p.completedPieces[piece.id] = {
      completedAt: todayKey(),
      bestAccuracy: 0,
      cluesChecked: this.getCheckedClues(piece.id),
      listens: 1
    };
    p.xp += 20;
    p.gems += 10;
    p.daily.piecesToday += 1;
    const streakLitNow = this.touchStreak(p);
    const newlyUnlockedBadges = this.checkBadges(p);
    this.notify();
    return { alreadyDone: false, xp: 20, gems: 10, streakLitNow, newlyUnlockedBadges };
  }

  /** Complete a piece lesson and award XP, Gems, Streak, Badges */
  completePiece(piece, { cluesChecked = [], quizCorrect = 0, quizTotal = 0 }) {
    const p = this.getActiveProfile();
    this.ensureDailyFresh(p);

    const isFirstTime = !p.completedPieces[piece.id];
    const accuracy = quizTotal > 0 ? Math.round((quizCorrect / quizTotal) * 100) : 100;
    const isPerfect = quizTotal > 0 && quizCorrect === quizTotal;

    const baseXp = isFirstTime ? 30 : 15;
    const clueXp = Math.min(cluesChecked.length, 3) * 5;
    const quizXp = quizCorrect * 10;
    const perfectBonus = isPerfect ? 10 : 0;
    const totalXp = baseXp + clueXp + quizXp + perfectBonus;

    const gemsEarned = (isFirstTime ? 15 : 5) + (isPerfect ? 5 : 0);

    p.xp += totalXp;
    p.gems += gemsEarned;
    p.daily.piecesToday += 1;
    p.daily.correctQuizToday += quizCorrect;
    p.stats.totalQuizCorrect += quizCorrect;
    if (isPerfect) p.stats.perfectQuizzes += 1;

    const prev = p.completedPieces[piece.id];
    p.completedPieces[piece.id] = {
      completedAt: todayKey(),
      bestAccuracy: Math.max(prev?.bestAccuracy || 0, accuracy),
      cluesChecked: Array.from(new Set([...(prev?.cluesChecked || []), ...cluesChecked])),
      listens: (prev?.listens || 0) + 1
    };
    p.pieceProgress[piece.id] = {
      cluesChecked: p.completedPieces[piece.id].cluesChecked
    };

    const streakLitNow = this.touchStreak(p);
    const newlyUnlockedBadges = this.checkBadges(p);
    this.notify();

    return {
      isFirstTime,
      totalXp,
      gemsEarned,
      accuracy,
      isPerfect,
      streakLitNow,
      streak: p.streak,
      newlyUnlockedBadges
    };
  }

  /** Complete an Era Boss Challenge */
  completeEraBoss(eraId, { score, total }) {
    const p = this.getActiveProfile();
    this.ensureDailyFresh(p);

    const passed = score >= Math.ceil(total * 0.6);
    const xpEarned = passed ? 60 : 20;
    const gemsEarned = passed ? 30 : 5;

    p.xp += xpEarned;
    p.gems += gemsEarned;
    p.daily.correctQuizToday += score;
    p.stats.totalQuizCorrect += score;

    if (passed) {
      const prev = p.bossCompleted[eraId];
      p.bossCompleted[eraId] = {
        score: Math.max(prev?.score || 0, score),
        total,
        completedAt: todayKey()
      };
    }

    const streakLitNow = this.touchStreak(p);
    const newlyUnlockedBadges = this.checkBadges(p);
    this.notify();

    return { passed, xpEarned, gemsEarned, streakLitNow, newlyUnlockedBadges };
  }

  /** Claim an Era Treasure Chest once all pieces (or >= 1 for small eras) in an era are done */
  canClaimEraChest(era) {
    const p = this.getActiveProfile();
    if (p.claimedEraChests[era.id]) return false;
    const doneCount = era.pieces.filter((piece) => p.completedPieces[piece.id]).length;
    const needed = Math.min(era.pieces.length, Math.max(1, Math.ceil(era.pieces.length * 0.5)));
    return doneCount >= needed;
  }

  claimEraChest(era) {
    const p = this.getActiveProfile();
    if (!this.canClaimEraChest(era)) return null;
    p.claimedEraChests[era.id] = true;
    const gems = 25;
    const xp = 25;
    p.gems += gems;
    p.xp += xp;
    this.checkBadges(p);
    this.notify();
    return { gems, xp };
  }

  /** Daily Quests definition + live progress */
  getDailyQuests() {
    const p = this.getActiveProfile();
    this.ensureDailyFresh(p);
    const d = p.daily;
    return [
      {
        id: 'quest-piece',
        icon: '🎧',
        title: 'Daily Tune',
        desc: 'Complete 1 musical piece today',
        current: Math.min(d.piecesToday, 1),
        target: 1,
        rewardGems: 15,
        claimed: !!d.claimedQuests['quest-piece']
      },
      {
        id: 'quest-clues',
        icon: '🔎',
        title: 'Ear Detective',
        desc: 'Check off 3 "Listen For" clues today',
        current: Math.min(d.cluesToday, 3),
        target: 3,
        rewardGems: 20,
        claimed: !!d.claimedQuests['quest-clues']
      },
      {
        id: 'quest-quiz',
        icon: '⚡',
        title: 'Quiz Whiz',
        desc: 'Get 4 quiz answers right today',
        current: Math.min(d.correctQuizToday, 4),
        target: 4,
        rewardGems: 25,
        claimed: !!d.claimedQuests['quest-quiz']
      }
    ];
  }

  hasUnclaimedQuests() {
    return this.getDailyQuests().some((q) => q.current >= q.target && !q.claimed);
  }

  claimDailyQuest(questId) {
    const p = this.getActiveProfile();
    const quest = this.getDailyQuests().find((q) => q.id === questId);
    if (!quest || quest.current < quest.target || quest.claimed) return null;
    p.daily.claimedQuests[questId] = true;
    p.gems += quest.rewardGems;
    p.xp += 15;
    this.notify();
    return { gems: quest.rewardGems, xp: 15 };
  }

  /** Music Shop: Buy & Equip Outfits or Streak Freeze */
  buyShopItem(itemId) {
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return { ok: false, reason: 'Not found' };
    const p = this.getActiveProfile();
    if (p.gems < item.cost) return { ok: false, reason: 'Not enough Note Gems yet!' };

    if (item.type === 'consumable' && item.id === 'streak-freeze') {
      if (p.streakFreezes >= 3) {
        return { ok: false, reason: 'You already have the max 3 Streak Freezes!' };
      }
      p.gems -= item.cost;
      p.streakFreezes += 1;
      this.notify();
      return { ok: true, item };
    }

    if (p.ownedOutfits.includes(item.id)) {
      return { ok: false, reason: 'Already owned!' };
    }
    p.gems -= item.cost;
    p.ownedOutfits.push(item.id);
    // Auto-equip new outfit!
    if (!p.equippedOutfits.includes(item.id)) {
      p.equippedOutfits.push(item.id);
    }
    this.checkBadges(p);
    this.notify();
    return { ok: true, item };
  }

  toggleEquipOutfit(itemId) {
    const p = this.getActiveProfile();
    if (!p.ownedOutfits.includes(itemId)) return false;
    if (p.equippedOutfits.includes(itemId)) {
      p.equippedOutfits = p.equippedOutfits.filter((x) => x !== itemId);
    } else {
      p.equippedOutfits.push(itemId);
    }
    this.notify();
    return true;
  }

  /** Check and unlock achievement badges */
  checkBadges(profile) {
    const newly = [];
    for (const badge of BADGES) {
      if (!profile.earnedBadges[badge.id] && badge.check(profile, this.guide)) {
        profile.earnedBadges[badge.id] = todayKey();
        newly.push(badge);
      }
    }
    return newly;
  }

  /** Profiles Management */
  switchProfile(profileId) {
    if (this.state.profiles.some((p) => p.id === profileId)) {
      this.state.activeProfileId = profileId;
      this.notify();
    }
  }

  addProfile(name, avatar) {
    const clean = (name || '').trim().slice(0, 24) || 'Explorer';
    const profile = createDefaultProfile(clean, avatar || '🐦');
    this.state.profiles.push(profile);
    this.state.activeProfileId = profile.id;
    this.notify();
    return profile;
  }

  updateProfile(profileId, { name, avatar }) {
    const p = this.state.profiles.find((x) => x.id === profileId);
    if (!p) return;
    if (name !== undefined) p.name = name.trim().slice(0, 24) || p.name;
    if (avatar !== undefined) p.avatar = avatar;
    this.notify();
  }

  deleteProfile(profileId) {
    if (this.state.profiles.length <= 1) return false;
    this.state.profiles = this.state.profiles.filter((x) => x.id !== profileId);
    if (this.state.activeProfileId === profileId) {
      this.state.activeProfileId = this.state.profiles[0].id;
    }
    this.notify();
    return true;
  }

  resetProfileProgress(profileId) {
    const idx = this.state.profiles.findIndex((x) => x.id === profileId);
    if (idx === -1) return;
    const old = this.state.profiles[idx];
    const fresh = createDefaultProfile(old.name, old.avatar, old.id);
    fresh.resetAt = Date.now();
    this.state.profiles[idx] = fresh;
    this.notify();
  }

  /** Parent/Teacher Settings */
  updateParentSettings(patch) {
    this.state.parentSettings = { ...this.state.parentSettings, ...patch };
    this.notify();
  }

  exportJson() {
    return JSON.stringify(this.state, null, 2);
  }

  /** Build a compact 1-tap shareable URL (#sync=...) for moving/merging progress across devices */
  buildSyncUrl() {
    const json = JSON.stringify(this.state);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#sync=${b64}`;
  }

  static parseSyncHash(hash = window.location.hash) {
    if (!hash || !hash.startsWith('#sync=')) return null;
    try {
      let b64 = hash.slice(6).replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || !Array.isArray(parsed.profiles) || !parsed.profiles.length) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  importJson(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.profiles) || !parsed.profiles.length) {
      throw new Error('Invalid backup file format.');
    }
    this.state = parsed;
    this.save();
    this.state = this.load();
    this.notify();
  }
}

export const store = new Store();
