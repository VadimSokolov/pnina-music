#!/usr/bin/env python3
"""Generate 5 Google Gemini 2.5 Flash TTS voice samples directed in the style of
Jeffrey Siegel's Keyboard Conversations, plus a side-by-side HTML audition page.

Usage:
    # Put GEMINI_API_KEY=... in .env.local (gitignored!)
    python generate_voice_samples.py
"""
import base64
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

MODEL = "gemini-2.5-flash-preview-tts"

STYLE_DIRECTION = (
    "Speak as a beloved concert pianist and master music storyteller inspired by Jeffrey Siegel's "
    "'Keyboard Conversations'—warm, resonant, cultured, and deeply enthusiastic, speaking directly "
    "to bright kids and families in an intimate concert hall. Use natural, expressive upward and "
    "downward musical intonations, playful curiosity on questions, gentle dramatic pauses before "
    "surprising twists, and authentic pronunciation of Italian, French, and German names."
)

SAMPLE_TEXT = (
    "Have you ever been so good at something that rival billionaires literally tried to kidnap you? "
    "That happened to Orlando di Lasso—not once, not twice, but three times as a teenager—because "
    "European noblemen were desperate to steal his singing voice for their private choirs. "
    "Lasso was a master of serious church music, which makes O, Occhi Manza Mia even funnier: "
    "it's an intentional parody, poking fun at over-the-top romance—the 1581 equivalent of roasting "
    "a dramatic love ballad!"
)

CANDIDATES = [
    ("Sadaltager", "Knowledgeable, warm scholarly storyteller"),
    ("Charon", "Resonant, cultured concert-hall baritone"),
    ("Algenib", "Seasoned, rich, intimate storyteller (closest senior timbre)"),
    ("Iapetus", "Clear, expressive, lively lecturer"),
    ("Schedar", "Smooth, even, classic NPR/symphony narrator"),
]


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


def synth_gemini_tts(api_key: str, voice_name: str, out_mp3: Path) -> None:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={api_key}"
    prompt = f"{STYLE_DIRECTION}\n\nRead the following concert-lecture excerpt aloud:\n\n{SAMPLE_TEXT}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice_name}
                }
            }
        }
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    part = data["candidates"][0]["content"]["parts"][0]["inlineData"]
    pcm_bytes = base64.b64decode(part["data"])

    # Gemini TTS returns 24kHz 16-bit signed little-endian mono PCM -> encode crisp 64kbps MP3
    raw_pcm = out_mp3.with_suffix(".pcm")
    raw_pcm.write_bytes(pcm_bytes)
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error",
                "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", str(raw_pcm),
                "-codec:a", "libmp3lame", "-b:a", "64k", str(out_mp3)
            ],
            check=True
        )
    finally:
        raw_pcm.unlink(missing_ok=True)


def write_audition_html(out_dir: Path, generated: list[tuple[str, str]]) -> None:
    cards = "\n".join(
        f"""
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:16px 18px;box-shadow:0 2px 8px rgba(15,23,42,.04);">
          <div style="font-weight:800;font-size:18px;margin-bottom:4px;">🎙️ {name}</div>
          <div style="color:#64748b;font-size:13.5px;margin-bottom:10px;">{desc}</div>
          <audio controls preload="metadata" src="./{name.lower()}.mp3" style="width:100%;"></audio>
        </div>
        """
        for name, desc in generated
    )
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Jeffrey Siegel-Style Voice Audition (Google Gemini TTS)</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;max-width:680px;margin:32px auto;padding:0 16px;">
  <h1 style="margin:0 0 6px;">🎼 Concert Narrator Voice Audition</h1>
  <p style="color:#475569;margin:0 0 20px;">
    Generated with <strong>Google Gemini 2.5 Flash TTS</strong> directed in the warm, expressive style of Jeffrey Siegel's <em>Keyboard Conversations</em>. Listen to each sample and pick your favorite!
  </p>
  <div style="display:flex;flex-direction:column;gap:14px;">
    {cards}
  </div>
</body>
</html>
"""
    (out_dir / "index.html").write_text(html, encoding="utf-8")


def main() -> None:
    api_key = load_api_key()
    if not api_key:
        print("ERROR: GEMINI_API_KEY not found. Add GEMINI_API_KEY=your_key to .env.local", file=sys.stderr)
        sys.exit(1)

    out_dir = Path("samples")
    out_dir.mkdir(exist_ok=True)
    generated = []

    for name, desc in CANDIDATES:
        out_mp3 = out_dir / f"{name.lower()}.mp3"
        print(f"Generating Google Gemini TTS sample: {name}...", flush=True)
        synth_gemini_tts(api_key, name, out_mp3)
        generated.append((name, desc))
        print(f"  Saved {out_mp3} ({out_mp3.stat().st_size // 1024} KB)", flush=True)

    write_audition_html(out_dir, generated)
    print("\nReady! Open http://localhost:8000/samples/ to compare all 5 voices!")


if __name__ == "__main__":
    main()
