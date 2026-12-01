// Seamless Persistent Music Player Engine
// Supports YouTube IFrame Player API (with custom big kid-friendly controls & uninterrupted playback
// across lesson steps!) AND native HTML5 <audio> whenever a piece defines `audio_url` in music_guide.yaml.

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) {
      resolve(window.YT);
      return;
    }
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(tag);
    }
    // Safety timeout if offline
    setTimeout(() => {
      if (!window.YT || !window.YT.Player) {
        reject(new Error('YouTube API timed out'));
      }
    }, 10000);
  });
  return ytApiPromise;
}

class MusicPlayer {
  constructor() {
    this.mode = 'none'; // 'youtube' | 'audio' | 'none'
    this.ytPlayer = null;
    this.audioEl = null;
    this.track = null;
    this.ready = false;
    this.isPlaying = false;
    this.isBuffering = false;
    this.currentTime = 0;
    this.duration = 0;
    this.error = '';
    this._tickTimer = null;
    this._listeners = new Set();
    this._endedListeners = new Set();
    this._errorListeners = new Set();
    this._beforePlayHook = null;
    this._mountId = 0;
  }

  onEnded(fn) {
    this._endedListeners.add(fn);
    return () => this._endedListeners.delete(fn);
  }

  onError(fn) {
    this._errorListeners.add(fn);
    return () => this._errorListeners.delete(fn);
  }

  setBeforePlayHook(fn) {
    this._beforePlayHook = fn;
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  getState() {
    return {
      mode: this.mode,
      track: this.track,
      ready: this.ready,
      isPlaying: this.isPlaying,
      isBuffering: this.isBuffering,
      currentTime: this.currentTime,
      duration: this.duration,
      error: this.error
    };
  }

  notify() {
    const snap = this.getState();
    this._listeners.forEach((fn) => fn(snap));
  }

  _startTick() {
    this._stopTick();
    this._tickTimer = setInterval(() => {
      if (this.mode === 'youtube' && this.ytPlayer && typeof this.ytPlayer.getCurrentTime === 'function') {
        const t = this.ytPlayer.getCurrentTime();
        const d = this.ytPlayer.getDuration();
        if (Number.isFinite(t)) this.currentTime = t;
        if (Number.isFinite(d) && d > 0) this.duration = d;
        this.notify();
      } else if (this.mode === 'audio' && this.audioEl) {
        this.currentTime = this.audioEl.currentTime || 0;
        if (Number.isFinite(this.audioEl.duration)) this.duration = this.audioEl.duration;
        this.notify();
      }
    }, 350);
  }

  _stopTick() {
    if (this._tickTimer) {
      clearInterval(this._tickTimer);
      this._tickTimer = null;
    }
  }

  destroy() {
    this._mountId += 1;
    this._stopTick();
    if (this.ytPlayer) {
      try {
        this.ytPlayer.destroy();
      } catch {
        // ignore
      }
      this.ytPlayer = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        // ignore
      }
      this.audioEl = null;
    }
    this.mode = 'none';
    this.track = null;
    this.ready = false;
    this.isPlaying = false;
    this.isBuffering = false;
    this.currentTime = 0;
    this.duration = 0;
    this.error = '';
    this.notify();
  }

  /**
   * Mount a track into a persistent container element (for YouTube stage).
   * If `track.audio_url` is set, uses native HTML5 <audio> (zero YouTube needed!);
   * otherwise uses the YouTube IFrame Player API seamlessly.
   */
  async mount(track, ytStageEl, { autoplay = false } = {}) {
    this.destroy();
    const myMount = ++this._mountId;
    this.track = track;
    this.error = '';
    this.currentTime = 0;
    this.duration = parseDurationText(track.duration);

    if (track.audio_url) {
      this.mode = 'audio';
      const el = new Audio();
      el.preload = 'metadata';
      el.src = track.audio_url;
      this.audioEl = el;

      el.addEventListener('loadedmetadata', () => {
        if (this._mountId !== myMount) return;
        this.ready = true;
        if (Number.isFinite(el.duration)) this.duration = el.duration;
        this.notify();
      });
      el.addEventListener('play', () => {
        if (this._mountId !== myMount) return;
        if (this._beforePlayHook) this._beforePlayHook();
        this.isPlaying = true;
        this.isBuffering = false;
        this._startTick();
        this._updateMediaSession();
        this.notify();
      });
      el.addEventListener('pause', () => {
        if (this._mountId !== myMount) return;
        this.isPlaying = false;
        this._stopTick();
        this.notify();
      });
      el.addEventListener('ended', () => {
        if (this._mountId !== myMount) return;
        this.isPlaying = false;
        this._stopTick();
        this.notify();
        this._endedListeners.forEach((fn) => fn(this.track));
      });
      el.addEventListener('error', () => {
        if (this._mountId !== myMount) return;
        this.error = 'Could not load audio file.';
        this.isPlaying = false;
        this.notify();
        this._errorListeners.forEach((fn) => fn(this.error));
      });

      this.ready = true;
      this.notify();
      if (autoplay) this.play();
      return;
    }

    // YouTube IFrame Player API mode
    if (navigator.onLine === false) {
      this.mode = 'youtube';
      this.error = 'Offline — reconnect to stream music from YouTube.';
      this.notify();
      return;
    }

    this.mode = 'youtube';
    this.isBuffering = false;
    this.notify();

    if (!ytStageEl) return;
    ytStageEl.innerHTML = '';
    const slot = document.createElement('div');
    slot.id = `yt-player-slot-${myMount}`;
    ytStageEl.appendChild(slot);

    try {
      const YT = await loadYouTubeIframeApi();
      if (this._mountId !== myMount) return;

      this.ytPlayer = new YT.Player(slot, {
        host: 'https://www.youtube-nocookie.com',
        videoId: track.youtube_id,
        width: '100%',
        height: '100%',
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          origin: window.location.origin
        },
        events: {
          onReady: (e) => {
            if (this._mountId !== myMount) return;
            this.ready = true;
            const d = e.target.getDuration();
            if (Number.isFinite(d) && d > 0) this.duration = d;
            this.notify();
            if (autoplay) this.play();
          },
          onStateChange: (e) => {
            if (this._mountId !== myMount) return;
            const st = e.data;
            if (st === YT.PlayerState.PLAYING) {
              if (this._beforePlayHook) this._beforePlayHook();
              this.isPlaying = true;
              this.isBuffering = false;
              const d = e.target.getDuration();
              if (Number.isFinite(d) && d > 0) this.duration = d;
              this._startTick();
            } else if (st === YT.PlayerState.BUFFERING) {
              this.isBuffering = true;
            } else if (st === YT.PlayerState.PAUSED) {
              this.isPlaying = false;
              this.isBuffering = false;
              this._stopTick();
            } else if (st === YT.PlayerState.ENDED) {
              this.isPlaying = false;
              this.isBuffering = false;
              this._stopTick();
              this._endedListeners.forEach((fn) => fn(this.track));
            }
            this.notify();
          },
          onError: () => {
            if (this._mountId !== myMount) return;
            this.isPlaying = false;
            this.isBuffering = false;
            this.error = 'This recording is restricted from embedding — tap YouTube Music to listen!';
            this._stopTick();
            this.notify();
            this._errorListeners.forEach((fn) => fn(this.error));
          }
        }
      });
    } catch {
      if (this._mountId !== myMount) return;
      // Graceful fallback to plain YouTube embed iframe if API script was blocked
      ytStageEl.innerHTML = `
        <iframe
          src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.youtube_id)}?rel=0&modestbranding=1&playsinline=1"
          title="${track.video_title || 'Music Player'}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
      `;
      this.error = '';
      this.notify();
    }
  }

  /**
   * Reuse an existing ready YouTube player via loadVideoById() for seamless Car Mode chaining
   * (avoids recreating the iframe so mobile browsers allow uninterrupted continuous playback).
   */
  loadTrack(track, ytStageEl, { autoplay = true } = {}) {
    if (!track.audio_url && this.mode === 'youtube' && this.ytPlayer && this.ready && typeof this.ytPlayer.loadVideoById === 'function') {
      this.track = track;
      this.error = '';
      this.currentTime = 0;
      this.duration = parseDurationText(track.duration);
      if (autoplay) {
        if (this._beforePlayHook) this._beforePlayHook();
        this.isBuffering = true;
        this.ytPlayer.loadVideoById(track.youtube_id);
      } else if (typeof this.ytPlayer.cueVideoById === 'function') {
        this.ytPlayer.cueVideoById(track.youtube_id);
      }
      this.notify();
      return;
    }
    this.mount(track, ytStageEl, { autoplay });
  }

  play() {
    if (this._beforePlayHook) this._beforePlayHook();
    if (this.mode === 'audio' && this.audioEl) {
      this.audioEl.play().catch(() => {});
    } else if (this.mode === 'youtube' && this.ytPlayer && typeof this.ytPlayer.playVideo === 'function') {
      this.isBuffering = true;
      this.notify();
      this.ytPlayer.playVideo();
    }
  }

  pause() {
    if (this.mode === 'audio' && this.audioEl) {
      this.audioEl.pause();
    } else if (this.mode === 'youtube' && this.ytPlayer && typeof this.ytPlayer.pauseVideo === 'function') {
      this.ytPlayer.pauseVideo();
    }
    this.isPlaying = false;
    this.isBuffering = false;
    this._stopTick();
    this.notify();
  }

  togglePlay() {
    if (this.isPlaying || this.isBuffering) {
      this.pause();
    } else {
      this.play();
    }
  }

  seek(seconds) {
    const target = Math.max(0, Math.min(Number(seconds) || 0, this.duration || 99999));
    this.currentTime = target;
    if (this.mode === 'audio' && this.audioEl) {
      this.audioEl.currentTime = target;
    } else if (this.mode === 'youtube' && this.ytPlayer && typeof this.ytPlayer.seekTo === 'function') {
      this.ytPlayer.seekTo(target, true);
    }
    this.notify();
  }

  skip(deltaSeconds) {
    this.seek(this.currentTime + deltaSeconds);
  }

  _updateMediaSession() {
    if (!('mediaSession' in navigator) || !this.track) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.track.pieceTitle || this.track.label || "P'nina Quest",
        artist: this.track.composer || '',
        album: this.track.eraName || "P'nina Quest",
        artwork: this.track.thumbnail_url
          ? [{ src: this.track.thumbnail_url, sizes: '480x360', type: 'image/jpeg' }]
          : []
      });
      navigator.mediaSession.setActionHandler('play', () => this.play());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('seekbackward', () => this.skip(-15));
      navigator.mediaSession.setActionHandler('seekforward', () => this.skip(15));
    } catch {
      // ignore unsupported Media Session handlers
    }
  }
}

function parseDurationText(str = '') {
  const parts = String(str).split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export const musicPlayer = new MusicPlayer();
