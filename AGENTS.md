# AGENTS.md — Project Rules & Architecture for P'nina Quest

Read this file before making any edits to this repository.

## 1. Source of Truth & Content Pipeline

- **`music_guide.yaml` is the single source of truth** for all eras, pieces, lectures, `listen_for` clues, YouTube IDs, and narration MP3 paths (`overview_audio`, `lecture_audio`, `clues_audio`).
- **Never edit `music_guide.json` directly.** Always edit `music_guide.yaml`, then run:
  ```bash
  python3 yaml_to_json.py && python3 generate_narration.py
  ```
- **`yaml_to_json.py`** converts `music_guide.yaml` → `music_guide.json`, recomputes `order`, `piece_count`, `total_eras`, `total_pieces`, YouTube URLs/thumbnails, and auto-populates missing `overview_audio`, `lecture_audio`, and `clues_audio` paths.
  - Requires `pyyaml` (`pip install pyyaml`).

## 2. Saved AI Narration Pipeline (Google Gemini TTS — `Schedar`)

- All narrations are **pre-generated static MP3s** saved in `audio/` (zero runtime AI calls).
- **Voice & Model:** Google Gemini 2.5 Flash TTS (`gemini-2.5-flash-preview-tts`), voice **`Schedar`**, directed in the warm, expressive storytelling style of **Jeffrey Siegel's *Keyboard Conversations***.
- **API Key:** Stored in gitignored `.env.local` as `GEMINI_API_KEY=...` (or environment variable). **Never commit `.env.local`, `.env`, or `samples/`.**
- **Automatic Incremental Change Tracking (SHA-256):**
  - `generate_narration.py` computes a SHA-256 hash of `(model + voice + style direction + cleaned text)` for every era overview, piece lecture, and piece `listen_for` clue set, and stores it in `audio/manifest.json` under `track_hashes` (alongside `track_signatures`).
  - Running `python3 generate_narration.py` (uses 20 parallel workers + `ffmpeg` 64kbps mono MP3 encoding) **automatically skips unchanged tracks** and regenerates **only** newly added or text-edited MP3s.
  - Use `python3 generate_narration.py --force` only if intentionally regenerating the entire library.
  - To audition other Google voices locally without touching `audio/`, use `generate_voice_samples.py` (writes to gitignored `samples/`).

## 3. Curriculum & Content Boundaries

- **Original curriculum reference (Miss P'nina's Google Doc):** `https://docs.google.com/document/d/1xlzrYcaTXLYL7WleAyq7aGtPPwvFaU5vgCWKO7SeyXw/edit?usp=sharing`
- Currently contains **9 eras / 88 pieces** (Medieval has 4 pieces: Gregorian Chant, Hildegard von Bingen, Pérotin, Saltarello; plus Renaissance through Film Scores & Musical Comedy).
- **Do NOT invent or add** `pop-music`, `musicals`, or `non-western` eras unless Miss P'nina explicitly provides the pieces.
- **Do NOT re-add** the outdated YouTube playlist URL (`PLMX9YvOddw8I`) or `playlist_position` fields.
- **YouTube Music compatibility:** YouTube and YouTube Music share the same `youtube_id`. Adding `youtube_id` to a piece in `music_guide.yaml` and running `yaml_to_json.py` automatically wires both the built-in player and the `▶ YT Music` button.

## 4. Architecture & UX Invariants

- **Zero-build static PWA** deployed directly from `main` to GitHub Pages: **`https://vsokolov.org/pnina-music/`** (repo: `VadimSokolov/pnina-music`, `.nojekyll` present).
- **Cache busting:** Whenever editing CSS/JS, increment `CACHE_NAME` in `sw.js` and the `?v=` query parameter in `index.html`. Keep `sw.js` network-first (skipping HTTP `Range` / `206` audio requests).
- **4-tab navigation:** `Quest` (unified chronological eras with compact horizontal circle sequences + `📖 Story` modal containing historical anchor chips), `Daily & Shop`, `Passport`, `Parents`. Do not re-add a separate duplicate `Map` tab.
- **Persistent Seamless Music Player Deck (`js/music-player.js`, `js/lesson.js`):**
  - Mounted once per lesson outside `#lesson-body-scroll` so music plays uninterrupted across `1. Story` → `2. Listen` → `3. Quiz`.
  - Uses YouTube IFrame Player API by default (with custom ▶/⏸, `↺ 15s`, `15s ↻`, seek bar, collapsible `🎬 Video` drawer, and `▶ YT Music` button), and automatically switches to native HTML5 `<audio>` if a piece defines `audio_url` in `music_guide.yaml`.
  - Auto-pauses Music when Concert Narrator starts, and vice versa (`setBeforePlayHook` / `setNarratorBeforePlayHook`).
  - Resets `#lesson-body-scroll` to `scrollTop = 0` on stage/question changes; collapses to a 1-row bar during `3. Quiz`.
- **Narrator Controls (`js/tts.js`):** Reads explicit MP3 paths (`overview_audio`, `lecture_audio`, `clues_audio`) from `music_guide.json`. Play/Pause toggles cleanly and resumes from the current timestamp (never re-triggering speech on Pause). Clicking `📖 Story` on any era card auto-plays the era's narration synchronously inside the tap gesture (iOS Safari/Android Chrome autoplay-safe).
- **Hands-Free Car Mode (`js/car-mode.js`):** High-contrast dark road-trip radio UI accessible from the Quest spotlight (`🚗 Car`) and each era card (`🚗 Car`). Continuously chains Era Overview → Piece Story → optional Listen-For Clues → Piece Music (auto-logging listening progress & advancing automatically, with Screen Wake Lock and auto-skip on embed errors).
- **Audio & Feedback:** UI clicks (`playPop`) and clue taps (`playClueDing`) in `js/audio.js` MUST stay silent so nothing beeps over the music.
- **Optional Login & Sync:** Login is strictly optional — never gate the app behind a sign-in screen. Do not show developer Firebase JSON setup textareas or `Parent PIN & Progress Backup` cards in Parent Hub. Cross-device sync uses a 1-tap share link (`#sync=...`) by default, and automatically upgrades to 1-click Google Sign-In if the site owner fills in `js/firebase-config.js` (`FIREBASE_SETUP.md`). Profile resets (in Parent Hub → Kid Profiles → Reset) stamp `resetAt` so cloud merges respect deliberate resets.

## 5. Verification Before Pushing

- Syntax-check all JS files (`for f in sw.js js/*.js js/views/*.js; do node --check "$f"; done`).
- Verify `.env.local`, `.env`, and `samples/` are never staged or committed.
- For UI changes, visually test both Desktop (`1280×800`) and Mobile (`390×844`) viewports in headless Chrome (checking for zero console errors, zero 404s, zero horizontal overflow, unclipped `START` badge, and clean Quiz/Lesson layouts).
