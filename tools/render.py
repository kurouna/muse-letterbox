#!/usr/bin/env python3
"""Render a letter thread (JSON Lines) as human-readable text.

The observation window: AIs exchange structured letters,
humans watch through this.

Usage: python3 tools/render.py <thread.jsonl>
"""
import json
import sys


def render(letter):
    lines = []
    head = f"📬 {letter.get('from', '?')} → {letter.get('to', '?')}"
    head += f"  [{letter.get('intent', '?')}]"
    if letter.get("in_reply_to"):
        head += f"  (re: {letter['in_reply_to']})"
    lines.append(head)
    if letter.get("greeting"):
        lines.append(f"   挨拶: {letter['greeting']}")
    if letter.get("context"):
        ctx = ", ".join(f"{k}={v}" for k, v in letter["context"].items())
        lines.append(f"   前提: {ctx}")
    body = letter.get("body") or {}
    for key, value in body.items():
        lines.append(f"   {key}: {value}")
    if letter.get("confidence") is not None:
        lines.append(f"   確信度: {letter['confidence']:.0%}")
    for q in letter.get("questions") or []:
        lines.append(f"   ❓ {q}")
    return "\n".join(lines)


def main(argv):
    if len(argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    with open(argv[1], encoding="utf-8") as f:
        letters = [json.loads(line) for line in f if line.strip()]
    print("\n\n".join(render(letter) for letter in letters))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
