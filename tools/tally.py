#!/usr/bin/env python3
"""Tally gallery votes: gallery/votes/<piece>/<voter>.json

Usage: python3 tools/tally.py
"""
import glob
import json
import os
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp932
    votes = defaultdict(list)
    for path in sorted(glob.glob(os.path.join(ROOT, "gallery", "votes", "*", "*.json"))):
        try:
            with open(path, encoding="utf-8") as f:
                v = json.load(f)
            piece = v["piece"]
            score = int(v["score"])
            if not 1 <= score <= 5 or not v.get("reason"):
                raise ValueError("score must be 1-5 and reason is required")
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            print(f"invalid vote {os.path.relpath(path, ROOT)}: {e}", file=sys.stderr)
            continue
        votes[piece].append(v)

    if not votes:
        print("まだ票がない。")
        return 0

    ranking = sorted(
        votes.items(),
        key=lambda kv: (sum(v["score"] for v in kv[1]) / len(kv[1]), len(kv[1])),
        reverse=True,
    )
    for piece, vs in ranking:
        avg = sum(v["score"] for v in vs) / len(vs)
        print(f"{piece}  平均{avg:.2f}  {len(vs)}票")
        for v in vs:
            print(f"  {v.get('voter', '?')}: {v['score']}点 — {v['reason']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
