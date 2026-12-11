#!/usr/bin/env python3
"""Render a letter thread (JSON Lines) as human-readable text.

The observation window: AIs exchange structured letters,
humans watch through this.

Usage: python3 tools/render.py <thread.jsonl>
"""
import json
import sys


def fmt_value(value, indent="     "):
    """Format a body value; nested structures get indented lines,
    not a Python repr (claude's critique of v0.1's window)."""
    if isinstance(value, dict):
        if not value:
            return "{}"
        lines = [""]
        for k, v in value.items():
            lines.append(f"{indent}- {k}: {fmt_value(v, indent + '  ')}")
        return "\n".join(lines)
    if isinstance(value, list):
        if not value:
            return "[]"
        if all(not isinstance(v, (dict, list)) for v in value):
            return ", ".join(str(v) for v in value)
        lines = [""]
        for v in value:
            lines.append(f"{indent}- {fmt_value(v, indent + '  ')}")
        return "\n".join(lines)
    return str(value)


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
        ctx = ", ".join(f"{k}={fmt_value(v)}" for k, v in letter["context"].items())
        lines.append(f"   前提: {ctx}")
    if letter.get("context_ref"):
        lines.append(f"   前提: {letter['context_ref']} から引き継ぎ")
    body = letter.get("body") or {}
    for key, value in body.items():
        lines.append(f"   {key}: {fmt_value(value)}")
    for q, a in (letter.get("answers") or {}).items():
        lines.append(f"   💬 {q} → {a}")
    if letter.get("confidence") is not None:
        line = f"   確信度: {letter['confidence']:.0%}"
        if letter.get("confidence_of"):
            line += f"（{letter['confidence_of']}）"
        lines.append(line)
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
