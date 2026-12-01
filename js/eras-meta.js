// Era themes, timeline anchors, musical ranks, shop outfits & badges

export const ERA_META = {
  medieval: {
    color: '#7C5CFF',
    dark: '#5B3CD9',
    icon: '🏰',
    shortName: 'Medieval',
    anchors: ['Gothic Cathedrals', 'Guido invents Do-Re-Mi', 'Candlelit Monasteries']
  },
  renaissance: {
    color: '#FF7A2F',
    dark: '#D95B12',
    icon: '🎨',
    shortName: 'Renaissance',
    anchors: ['Gutenberg Printing Press', 'Leonardo & Michelangelo', 'Shakespeare\'s Globe']
  },
  baroque: {
    color: '#E5A100',
    dark: '#B87E00',
    icon: '👑',
    shortName: 'Baroque',
    anchors: ['Palace of Versailles', 'Galileo & Newton', 'Grand Pipe Organs']
  },
  classical: {
    color: '#1CB0F6',
    dark: '#148AC2',
    icon: '🏛️',
    shortName: 'Classical',
    anchors: ['Age of Enlightenment', 'Rise of the Symphony', 'Mozart & Haydn']
  },
  romantic: {
    color: '#FF4B6E',
    dark: '#CC294B',
    icon: '🌹',
    shortName: 'Romantic',
    anchors: ['Steam Trains & Rebellion', 'Huge Orchestras', 'Storytelling in Sound']
  },
  impressionist: {
    color: '#00B8A9',
    dark: '#008C80',
    icon: '🌊',
    shortName: 'Impressionist',
    anchors: ['Monet & Light Paintings', 'Paris World\'s Fair', 'Shimmering Chords']
  },
  'post-impressionist': {
    color: '#A855F7',
    dark: '#7E22CE',
    icon: '⚡',
    shortName: 'Modern',
    anchors: ['Breaking the Rules', 'Jazz Meets Classical', '20th-Century Energy']
  },
  'film-scores': {
    color: '#2563EB',
    dark: '#1D4ED8',
    icon: '🎬',
    shortName: 'Film Scores',
    anchors: ['Hollywood Epics', 'Leitmotifs & Heroes', 'Big-Screen Orchestras']
  },
  'musical-comedy': {
    color: '#FF9600',
    dark: '#D97700',
    icon: '🎭',
    shortName: 'Comedy',
    anchors: ['Musical Jokes & Parody', 'Clever Wordplay', 'Rule-Breaking Fun']
  },
  'pop-music': {
    color: '#EC4899',
    dark: '#BE185D',
    icon: '🎸',
    shortName: 'Pop Music',
    anchors: ['Studio as Instrument', 'Electric Guitars', 'Global Hitmakers']
  },
  musicals: {
    color: '#EF4444',
    dark: '#B91C1C',
    icon: '🎟️',
    shortName: 'Musicals',
    anchors: ['Broadway Spotlight', 'Story + Song + Dance', 'Modern Classics']
  },
  'non-western': {
    color: '#58CC02',
    dark: '#46A302',
    icon: '🌍',
    shortName: 'World Music',
    anchors: ['Indian Ragas', 'West African Griots', 'Gamelan & Maqam']
  }
};

export function getEraMeta(eraId) {
  return ERA_META[eraId] || {
    color: '#58CC02',
    dark: '#46A302',
    icon: '🎵',
    shortName: eraId,
    anchors: ['Musical Adventure']
  };
}

export const RANKS = [
  { minXp: 0, title: 'Curious Listener', icon: '🐣' },
  { minXp: 60, title: 'Rhythm Rookie', icon: '🥁' },
  { minXp: 180, title: 'Melody Scout', icon: '🎵' },
  { minXp: 360, title: 'Ear Detective', icon: '🕵️' },
  { minXp: 650, title: 'Harmony Hero', icon: '🎻' },
  { minXp: 1050, title: 'Time Traveler', icon: '🧭' },
  { minXp: 1600, title: 'Orchestra Captain', icon: '🎺' },
  { minXp: 2300, title: 'Maestro', icon: '🎼' },
  { minXp: 3200, title: 'Grand Virtuoso', icon: '👑' }
];

export function getRankForXp(xp) {
  let current = RANKS[0];
  let next = RANKS[1] || null;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  return { current, next };
}

export const SHOP_ITEMS = [
  {
    id: 'streak-freeze',
    type: 'consumable',
    name: 'Streak Freeze',
    icon: '🧊',
    cost: 40,
    description: 'Protects your daily streak automatically if you miss a day!'
  },
  {
    id: 'outfit-crown',
    type: 'outfit',
    name: 'Maestro Crown',
    icon: '👑',
    cost: 50,
    description: 'A sparkling golden crown for Pip the Songbird.'
  },
  {
    id: 'outfit-wig',
    type: 'outfit',
    name: 'Mozart Wig',
    icon: '🎼',
    cost: 60,
    description: 'Curly 18th-century composer curls for Pip!'
  },
  {
    id: 'outfit-shades',
    type: 'outfit',
    name: 'Pop Star Shades',
    icon: '🕶️',
    cost: 45,
    description: 'Ultra-cool star sunglasses for rock & pop vibes.'
  },
  {
    id: 'outfit-gold-phones',
    type: 'outfit',
    name: 'Gold Headphones',
    icon: '🎧',
    cost: 70,
    description: 'Upgrade Pip\'s blue headphones to studio gold!'
  },
  {
    id: 'outfit-baton',
    type: 'outfit',
    name: 'Starlight Baton',
    icon: '✨',
    cost: 65,
    description: 'A glowing conductor baton inspired by epic film scores.'
  },
  {
    id: 'outfit-cape',
    type: 'outfit',
    name: 'Harmony Cape',
    icon: '🦸',
    cost: 80,
    description: 'A heroic red concert cape for a true Ear Detective!'
  }
];

export const AVATAR_CHOICES = ['🐦', '🦊', '🐼', '🦁', '🐙', '🦄', '🐸', '🦖', '🎻', '🎸', '🎹', '🎺'];

export const BADGES = [
  {
    id: 'first-note',
    icon: '🎵',
    title: 'First Note',
    desc: 'Complete your very first musical piece!',
    check: (p) => Object.keys(p.completedPieces).length >= 1
  },
  {
    id: 'five-pieces',
    icon: '⭐',
    title: 'Rising Star',
    desc: 'Complete 5 pieces across the Music Quest.',
    check: (p) => Object.keys(p.completedPieces).length >= 5
  },
  {
    id: 'fifteen-pieces',
    icon: '🌟',
    title: 'Concert Regular',
    desc: 'Complete 15 pieces!',
    check: (p) => Object.keys(p.completedPieces).length >= 15
  },
  {
    id: 'fifty-pieces',
    icon: '🏆',
    title: 'Halfway Maestro',
    desc: 'Complete 50 pieces!',
    check: (p) => Object.keys(p.completedPieces).length >= 50
  },
  {
    id: 'all-99',
    icon: '👑',
    title: 'Grand Virtuoso',
    desc: 'Complete every single piece in Miss P\'nina\'s Guide!',
    check: (p, guide) => Object.keys(p.completedPieces).length >= (guide?.total_pieces || 85)
  },
  {
    id: 'sharp-ears',
    icon: '👂',
    title: 'Sharp Ears',
    desc: 'Spot 15 "Listen For" detective clues.',
    check: (p) => (p.stats.cluesCheckedTotal || 0) >= 15
  },
  {
    id: 'super-sleuth',
    icon: '🕵️',
    title: 'Super Ear Sleuth',
    desc: 'Spot 50 "Listen For" detective clues!',
    check: (p) => (p.stats.cluesCheckedTotal || 0) >= 50
  },
  {
    id: 'quiz-ace',
    icon: '🧠',
    title: 'Perfect Pitch',
    desc: 'Ace 3 Ear Detective quizzes with 100% accuracy.',
    check: (p) => (p.stats.perfectQuizzes || 0) >= 3
  },
  {
    id: 'time-hopper',
    icon: '🧭',
    title: 'Time Hopper',
    desc: 'Explore pieces in at least 4 different eras.',
    check: (p, guide) => {
      if (!guide) return false;
      const erasTouched = new Set();
      for (const era of guide.eras) {
        if (era.pieces.some((piece) => p.completedPieces[piece.id])) {
          erasTouched.add(era.id);
        }
      }
      return erasTouched.size >= 4;
    }
  },
  {
    id: 'comedy-fan',
    icon: '🎭',
    title: 'Musical Prankster',
    desc: 'Complete a piece in Musical Comedy!',
    check: (p, guide) => {
      const era = guide?.eras.find((e) => e.id === 'musical-comedy');
      return !!era?.pieces.some((piece) => p.completedPieces[piece.id]);
    }
  },
  {
    id: 'movie-buff',
    icon: '🎬',
    title: 'Soundtrack Fan',
    desc: 'Complete a piece in Film Score Composers.',
    check: (p, guide) => {
      const era = guide?.eras.find((e) => e.id === 'film-scores');
      return !!era?.pieces.some((piece) => p.completedPieces[piece.id]);
    }
  },
  {
    id: 'streak-3',
    icon: '🔥',
    title: '3-Day Streak',
    desc: 'Listen and learn 3 days in a row!',
    check: (p) => (p.bestStreak || 0) >= 3
  },
  {
    id: 'streak-7',
    icon: '💥',
    title: '7-Day Superstar',
    desc: 'Keep your music streak alive for a full week!',
    check: (p) => (p.bestStreak || 0) >= 7
  },
  {
    id: 'boss-slayer',
    icon: '🛡️',
    title: 'Era Boss Winner',
    desc: 'Pass your first Era Boss Challenge!',
    check: (p) => Object.keys(p.bossCompleted || {}).length >= 1
  },
  {
    id: 'fashion-pip',
    icon: '🎩',
    title: 'Pip Stylist',
    desc: 'Unlock an outfit for Pip in the Music Shop.',
    check: (p) => (p.ownedOutfits || []).length >= 1
  }
];
