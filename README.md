# P'nina's Music Quest

A Duolingo-inspired, installable web & Android PWA music history adventure for kids — featuring 9 musical eras, 88 pieces, Jeffrey Siegel-style concert-lecture stories narrated with Google Gemini TTS (`Schedar`), interactive "Listen For" detective clues, quizzes, streaks, a musical passport, and Pip the Songbird's outfit shop.

**Live App:** [https://vsokolov.org/pnina-music/](https://vsokolov.org/pnina-music/)

## Local Preview

```bash
python3 -m http.server 8000
# Open http://localhost:8000
```

## Updating Content (Source of Truth: `music_guide.yaml`)

1. Edit `music_guide.yaml` (add pieces, refine stories or `listen_for` clues).
2. Rebuild `music_guide.json` and regenerate **only changed or new** MP3 narrations (tracked automatically via SHA-256 content hashes in `audio/manifest.json`):
   ```bash
   python3 yaml_to_json.py && python3 generate_narration.py
   ```
   *(Requires `pyyaml`, `ffmpeg`, and `GEMINI_API_KEY` in `.env.local`.)*
3. Push to `main` — GitHub Pages updates automatically.

For project rules and technical architecture notes for AI coding agents, see [`AGENTS.md`](./AGENTS.md). For optional site-wide Google Sign-In setup, see [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md).
