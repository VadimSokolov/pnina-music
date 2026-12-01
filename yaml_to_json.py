#!/usr/bin/env python3
"""Convert human-editable music_guide.yaml into music_guide.json for the web/PWA app.

Usage:
    pip install pyyaml
    python yaml_to_json.py
"""
import json
from pathlib import Path
import yaml


def main(yaml_path: str = "music_guide.yaml", json_path: str = "music_guide.json") -> None:
    src = Path(yaml_path)
    dst = Path(json_path)

    with src.open("r", encoding="utf-8") as f:
        data = yaml.safe_load(f)

    # Recompute counts automatically in case you added or removed pieces
    eras = data.get("eras", [])
    total_pieces = 0
    order = 1
    for era in eras:
        pieces = era.get("pieces", [])
        era["piece_count"] = len(pieces)
        if not era.get("overview_audio"):
            era["overview_audio"] = f"audio/era-{era['id']}.mp3"
        for piece in pieces:
            piece["order"] = order
            piece["era_id"] = era["id"]
            if piece.get("youtube_id") and not piece.get("youtube_url"):
                vid = piece["youtube_id"]
                piece["youtube_url"] = f"https://www.youtube.com/watch?v={vid}"
                piece["youtube_music_url"] = f"https://music.youtube.com/watch?v={vid}"
                piece["thumbnail_url"] = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
            if not piece.get("lecture_audio"):
                piece["lecture_audio"] = f"audio/piece-{piece['id']}.mp3"
            if piece.get("listen_for") and not piece.get("clues_audio"):
                piece["clues_audio"] = f"audio/clues-{piece['id']}.mp3"
            order += 1
        total_pieces += len(pieces)

    data["total_eras"] = len(eras)
    data["total_pieces"] = total_pieces

    with dst.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"Wrote {dst} ({len(eras)} eras, {total_pieces} pieces).")


if __name__ == "__main__":
    main()
