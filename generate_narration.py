#!/usr/bin/env python3
"""Generate warm concert-lecture AI narration MP3s using Google Gemini 2.5 Flash TTS (Schedar)
directed in the expressive style of Jeffrey Siegel's Keyboard Conversations.

Incremental by default: tracks which tracks were already generated with the current model+voice
in audio/manifest.json, so adding new pieces to music_guide.yaml only generates the new tracks!

Usage:
    # Ensure GEMINI_API_KEY=... is set in .env.local (gitignored) or environment
    python3 generate_narration.py
"""
import base64
import concurrent.futures
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

MODEL = "gemini-2.5-flash-preview-tts"
VOICE = "Schedar"
VOICE_SIG = f"{MODEL}:{VOICE}"
CONCURRENCY = 20

STYLE_DIRECTION = (
    "Speak at a calm, unhurried, leisurely storytelling pace—noticeably slower and clearer than "
    "ordinary conversation—as a beloved concert pianist and music storyteller inspired by Jeffrey "
    "Siegel's 'Keyboard Conversations.' Speak directly to bright 8-to-14-year-olds and families in "
    "an intimate concert hall with a warm, resonant, inviting voice. Never rush: articulate every "
    "composer name, foreign title, and musical term unhurriedly, leave generous, comfortable breaths "
    "between sentences and paragraphs, use playful curiosity on questions, and add gentle dramatic "
    "pauses before surprising twists."
)

ORDINALS = ["First", "Second", "Third", "Fourth", "Fifth"]


def load_api_key() -> str:
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"].strip()
    for fname in (".env.local", ".env"):
        p = Path(fname)
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line.startswith("GEMINI_API_KEY="):
                    val = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if val:
                        return val
    return ""


def clean_for_speech(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"\*([^*]+)\*", r"\1", s)
    s = re.sub(r"^- ", "", s, flags=re.M)
    s = s.replace("&", " and ")
    s = re.sub(r"\bc\.\s*(\d)", r"around \1", s)
    s = re.sub(r"\bOp\.\s*(\d)", r"Opus \1", s)
    s = re.sub(r"\bNo\.\s*(\d)", r"Number \1", s)
    s = re.sub(r"\bNos\.\s*(\d)", r"Numbers \1", s)
    s = re.sub(r"\bK\.\s*(\d)", r"Köchel \1", s)
    s = re.sub(r"\bD\.\s*(\d)", r"Deutsch \1", s)
    s = re.sub(r"\bWoO\s*(\d)", r"Work without opus \1", s)
    s = re.sub(r"\b(\d+)th c\.", r"\1th century", s)
    s = re.sub(r"\b(\d+)st c\.", r"\1st century", s)
    s = re.sub(r"\n\s*\n", "\n\n", s)
    return s.strip()


def content_hash(text: str) -> str:
    payload = f"{VOICE_SIG}\n{STYLE_DIRECTION}\n{text}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:16]


def build_jobs(guide: dict, out_dir: Path) -> list[tuple[str, Path, str, str]]:
    jobs = []
    for era in guide.get("eras", []):
        era_key = f"era-{era['id']}"
        era_path = Path(era.get("overview_audio") or (out_dir / f"{era_key}.mp3"))
        era_text = clean_for_speech(f"{era['name']}. {era['subtitle']}.\n\n{era['overview']}")
        jobs.append((era_key, era_path, era_text, content_hash(era_text)))

        for piece in era.get("pieces", []):
            p_key = f"piece-{piece['id']}"
            p_path = Path(piece.get("lecture_audio") or (out_dir / f"{p_key}.mp3"))
            p_text = clean_for_speech(f"{piece['title']}, by {piece['composer']}.\n\n{piece['lecture']}")
            jobs.append((p_key, p_path, p_text, content_hash(p_text)))

            clues = piece.get("listen_for") or []
            if clues:
                c_key = f"clues-{piece['id']}"
                c_path = Path(piece.get("clues_audio") or (out_dir / f"{c_key}.mp3"))
                parts = [f"Now, as you listen to {piece['title']}, keep your ears open for these hidden musical tricks."]
                for idx, clue in enumerate(clues):
                    ord_word = ORDINALS[idx] if idx < len(ORDINALS) else f"Clue {idx + 1}"
                    parts.append(f"{ord_word}: {clue['label']}. {clue['detail']}")
                c_text = clean_for_speech("\n\n".join(parts))
                jobs.append((c_key, c_path, c_text, content_hash(c_text)))
    return jobs


def synth_one(api_key: str, key: str, out_mp3: Path, text: str) -> tuple[str, bool, str]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={api_key}"
    prompt = f"{STYLE_DIRECTION}\n\nRead the following concert-lecture passage aloud naturally:\n\n{text}"
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": VOICE}
                }
            }
        }
    }).encode("utf-8")

    last_err = ""
    for attempt in range(1, 7):
        try:
            req = urllib.request.Request(
                url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read().decode("utf-8"))

            candidates = data.get("candidates") or []
            parts = candidates[0]["content"]["parts"]
            inline = next((p["inlineData"] for p in parts if "inlineData" in p), None)
            if not inline:
                raise RuntimeError("No audio inlineData in response")

            pcm_bytes = base64.b64decode(inline["data"])
            if len(pcm_bytes) < 2000:
                raise RuntimeError("Audio response too short")

            raw_pcm = out_mp3.with_suffix(".pcm.tmp")
            tmp_mp3 = out_mp3.with_suffix(".mp3.tmp")
            raw_pcm.write_bytes(pcm_bytes)
            try:
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-loglevel", "error",
                        "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", str(raw_pcm),
                        "-codec:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", str(tmp_mp3)
                    ],
                    check=True
                )
                tmp_mp3.replace(out_mp3)
                return key, True, ""
            finally:
                raw_pcm.unlink(missing_ok=True)
                tmp_mp3.unlink(missing_ok=True)
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", errors="ignore")[:240]
            except Exception:
                pass
            last_err = f"HTTP {e.code}: {body}"
            # Exponential backoff for 429 rate-limit or 5xx transient errors
            sleep_s = (4 * attempt) if e.code == 429 else (2 * attempt)
            time.sleep(sleep_s)
        except Exception as exc:
            last_err = str(exc)
            time.sleep(2 * attempt)

    return key, False, last_err


def save_manifest(out_dir: Path, track_sigs: dict[str, str], track_hashes: dict[str, str]) -> None:
    existing_keys = sorted(p.stem for p in out_dir.glob("*.mp3") if p.stat().st_size > 1000)
    manifest = {
        "model": MODEL,
        "voice": VOICE,
        "style": "Warm concert-hall narrator inspired by Jeffrey Siegel's Keyboard Conversations",
        "tracks": existing_keys,
        "track_signatures": {k: track_sigs[k] for k in existing_keys if k in track_sigs},
        "track_hashes": {k: track_hashes[k] for k in existing_keys if k in track_hashes}
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


def main() -> None:
    force = "--force" in sys.argv
    stamp_hashes = "--stamp-hashes" in sys.argv
    api_key = load_api_key()
    if not api_key and not stamp_hashes:
        print("ERROR: GEMINI_API_KEY not found in .env.local or environment.", file=sys.stderr)
        sys.exit(1)

    guide = json.loads(Path("music_guide.json").read_text(encoding="utf-8"))
    out_dir = Path("audio")
    out_dir.mkdir(exist_ok=True)

    # Load previous manifest signatures & SHA-256 text hashes so edits to even a single word
    # in music_guide.yaml automatically regenerate ONLY that affected MP3!
    manifest_path = out_dir / "manifest.json"
    track_sigs: dict[str, str] = {}
    track_hashes: dict[str, str] = {}
    if manifest_path.exists():
        try:
            old_m = json.loads(manifest_path.read_text(encoding="utf-8"))
            track_sigs = dict(old_m.get("track_signatures") or {})
            track_hashes = dict(old_m.get("track_hashes") or {})
        except Exception:
            track_sigs = {}
            track_hashes = {}

    jobs = build_jobs(guide, out_dir)

    if stamp_hashes:
        for k, p, _t, h in jobs:
            if p.exists() and p.stat().st_size > 1000 and track_sigs.get(k) == VOICE_SIG:
                track_hashes[k] = h
        save_manifest(out_dir, track_sigs, track_hashes)
        print(f"Stamped SHA-256 content hashes for {len(track_hashes)} tracks in audio/manifest.json.")
        return

    todo = [
        (k, p, t, h) for (k, p, t, h) in jobs
        if force or not (
            p.exists()
            and p.stat().st_size > 1000
            and track_sigs.get(k) == VOICE_SIG
            and track_hashes.get(k) == h
        )
    ]

    print(f"Google Gemini TTS ({VOICE_SIG}): {len(todo)} to generate, {len(jobs) - len(todo)} already up-to-date.", flush=True)
    if not todo:
        save_manifest(out_dir, track_sigs, track_hashes)
        print("All tracks already up-to-date!")
        return

    lock = threading.Lock()
    done = 0
    failed: list[tuple[str, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=CONCURRENCY) as pool:
        futs = {pool.submit(synth_one, api_key, k, p, t): h for (k, p, t, h) in todo}
        for fut in concurrent.futures.as_completed(futs):
            h = futs[fut]
            key, ok, err = fut.result()
            with lock:
                done += 1
                if ok:
                    track_sigs[key] = VOICE_SIG
                    track_hashes[key] = h
                else:
                    failed.append((key, err))
                    print(f"  FAILED {key}: {err}", file=sys.stderr, flush=True)
                if done % 10 == 0 or done == len(todo):
                    save_manifest(out_dir, track_sigs, track_hashes)
                    print(f"  Progress: {done}/{len(todo)} ({len(failed)} failed)", flush=True)

    save_manifest(out_dir, track_sigs, track_hashes)
    total_mb = sum(p.stat().st_size for p in out_dir.glob("*.mp3")) / (1024 * 1024)
    print(f"Done! {len(jobs) - len(failed)}/{len(jobs)} tracks ready with {VOICE} ({total_mb:.1f} MB). Failed: {len(failed)}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
