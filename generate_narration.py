#!/usr/bin/env python3
"""Generate warm, concert-lecture AI narration MP3s inspired by Jeffrey Siegel's Keyboard Conversations.

Uses Microsoft's expressive neural voice `en-US-AndrewMultilingualNeural` (warm, confident, authentic,
and multilingual for authentic Italian/French/German/Latin musical pronunciation).

Usage:
    pip install edge-tts
    python generate_narration.py
"""
import asyncio
import json
import re
import sys
from pathlib import Path
import edge_tts

VOICE = "en-US-AndrewMultilingualNeural"
RATE = "-4%"     # Unhurried, warm concert-hall storytelling pace
PITCH = "-2Hz"   # Gentle resonant baritone warmth
CONCURRENCY = 24

ORDINALS = ["First", "Second", "Third", "Fourth", "Fifth"]


def clean_for_speech(text: str) -> str:
    s = str(text or "")
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"\*([^*]+)\*", r"\1", s)
    s = re.sub(r"^- ", "", s, flags=re.M)
    # Escape & cleanly for SSML speech synthesis (prevents edge-tts stalls!)
    s = s.replace("&", " and ")
    # Turn em-dashes into smooth conversational pauses
    s = s.replace("—", ", ")
    # Expand common abbreviations for natural speech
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


def build_jobs(guide: dict, out_dir: Path, limit: int | None = None) -> list[tuple[str, Path, str]]:
    jobs = []
    for era in guide.get("eras", []):
        era_key = f"era-{era['id']}"
        era_text = clean_for_speech(
            f"{era['name']}. {era['subtitle']}.\n\n{era['overview']}"
        )
        jobs.append((era_key, out_dir / f"{era_key}.mp3", era_text))

        for piece in era.get("pieces", []):
            p_key = f"piece-{piece['id']}"
            p_text = clean_for_speech(
                f"{piece['title']}, by {piece['composer']}.\n\n{piece['lecture']}"
            )
            jobs.append((p_key, out_dir / f"{p_key}.mp3", p_text))

            clues = piece.get("listen_for") or []
            if clues:
                c_key = f"clues-{piece['id']}"
                parts = [f"Now, as you listen to {piece['title']}, keep your ears open for these hidden musical tricks."]
                for idx, clue in enumerate(clues):
                    ord_word = ORDINALS[idx] if idx < len(ORDINALS) else f"Clue {idx + 1}"
                    parts.append(f"{ord_word}: {clue['label']}. {clue['detail']}")
                c_text = clean_for_speech("\n\n".join(parts))
                jobs.append((c_key, out_dir / f"{c_key}.mp3", c_text))

    if limit is not None:
        return jobs[:limit]
    return jobs


async def _synth_text(text: str, out_path: Path) -> bool:
    tmp = out_path.with_suffix(".mp3.tmp")
    comm = edge_tts.Communicate(text=text, voice=VOICE, rate=RATE, pitch=PITCH)
    await asyncio.wait_for(comm.save(str(tmp)), timeout=60)
    if tmp.exists() and tmp.stat().st_size > 1000:
        tmp.replace(out_path)
        return True
    return False


async def _synth_chunked(text: str, out_path: Path) -> bool:
    """Fallback: synthesize paragraph-by-paragraph and concatenate MP3 frames."""
    chunks = [c.strip() for c in text.split("\n\n") if c.strip()]
    parts = []
    for i, chunk in enumerate(chunks):
        part = out_path.with_name(f"{out_path.stem}.part{i}.mp3")
        ok = False
        for attempt in range(1, 4):
            try:
                ok = await _synth_text(chunk, part)
                if ok:
                    break
            except Exception:
                await asyncio.sleep(1.5 * attempt)
        if not ok:
            for p in parts:
                p.unlink(missing_ok=True)
            return False
        parts.append(part)
    with out_path.open("wb") as fh:
        for p in parts:
            fh.write(p.read_bytes())
            p.unlink(missing_ok=True)
    return out_path.stat().st_size > 1000


async def synth_one(sem: asyncio.Semaphore, key: str, path: Path, text: str, force: bool = False) -> tuple[str, bool]:
    if not force and path.exists() and path.stat().st_size > 1000:
        return key, True

    async with sem:
        for attempt in range(1, 3):
            try:
                if await _synth_text(text, path):
                    return key, True
            except Exception:
                await asyncio.sleep(1.5 * attempt)
        try:
            if await _synth_chunked(text, path):
                return key, True
        except Exception as exc:
            print(f"FAILED {key}: {exc}", file=sys.stderr)
        print(f"FAILED {key}", file=sys.stderr)
    return key, False


async def main() -> None:
    force = "--force" in sys.argv
    limit = None
    for arg in sys.argv[1:]:
        if arg.startswith("--limit="):
            limit = int(arg.split("=", 1)[1])

    guide = json.loads(Path("music_guide.json").read_text(encoding="utf-8"))
    out_dir = Path("audio")
    out_dir.mkdir(exist_ok=True)

    jobs = build_jobs(guide, out_dir, limit=limit)
    print(f"Generating {len(jobs)} narration tracks with {VOICE} (rate={RATE}, pitch={PITCH})...")

    sem = asyncio.Semaphore(CONCURRENCY)
    done = 0
    ok_keys = []
    failed = []

    tasks = [synth_one(sem, k, p, t, force=force) for k, p, t in jobs]
    for coro in asyncio.as_completed(tasks):
        key, ok = await coro
        done += 1
        if ok:
            ok_keys.append(key)
        else:
            failed.append(key)
        if done % 10 == 0 or done == len(jobs):
            print(f"  Progress: {done}/{len(jobs)} ({len(failed)} failed)", flush=True)

    # Write manifest of available audio files
    existing_keys = sorted(p.stem for p in out_dir.glob("*.mp3") if p.stat().st_size > 1000)
    manifest = {
        "voice": VOICE,
        "style": "Warm concert-hall narrator inspired by Jeffrey Siegel's Keyboard Conversations",
        "tracks": existing_keys
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    total_mb = sum(p.stat().st_size for p in out_dir.glob("*.mp3")) / (1024 * 1024)
    print(f"Done! {len(existing_keys)} tracks ready ({total_mb:.1f} MB total). Failed: {len(failed)}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
