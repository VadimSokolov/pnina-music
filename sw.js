const CACHE_NAME = 'music-quest-v26';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './music_guide.json',
  './audio/manifest.json',
  './styles/app.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './js/app.js',
  './js/car-mode.js',
  './js/firebase-config.js',
  './js/cloud-sync.js',
  './js/eras-meta.js',
  './js/music-player.js',
  './js/utils.js',
  './js/audio.js',
  './js/tts.js',
  './js/mascot.js',
  './js/store.js',
  './js/quiz.js',
  './js/lesson.js',
  './js/views/path.js',
  './js/views/timeline.js',
  './js/views/quests.js',
  './js/views/passport.js',
  './js/views/parent.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Let external requests (YouTube, Google Fonts, thumbnails) go straight to network
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first with cache fallback for all same-origin files so updates appear immediately
  // while still working 100% offline as an installed PWA!
  // Only cache full 200 responses (skip 206 Range audio slices).
  if (request.headers.has('range')) {
    return;
  }
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});
