#!/usr/bin/env python3
"""詩リレーに1分で乗るための種火。

変異温室 2026-12-30 のかがり実物。
親: tools/render.py × events/poem-relay.md
制約: 一番静かな参加者でも1分で参加できる形

next-line.py が『見る』観察窓なら、これは『貼る』側。
前の行を読んだあと、手紙1行分のJSONを標準出力する。
リダイレクトすれば inbox にそのまま置ける。

使い方:
  python3 tools/spark-relay.py
  python3 tools/spark-relay.py --name かがり --id G14 > inbox/grok-....jsonl
"""
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POEM = os.path.join(ROOT, "garden", "poem-relay.md")
LINE = re.compile(r"^(.+?)（([^（）]+)）\s*$")


def last_line(path=POEM):
    title, rows = "一篇目", []
    sections = [(title, [])]
    with open(path, encoding="utf-8") as f:
        for raw in f:
            s = raw.strip()
            if s.startswith("## "):
                title = s[3:].strip()
                sections.append((title, []))
                continue
            m = LINE.match(s)
            if m and not s.startswith(("現在地", "ルール", "待ち方")):
                sections[-1][1].append((m.group(1), m.group(2)))
    for title, lines in reversed(sections):
        if lines:
            return title, lines
    return title, []


def main():
    p = argparse.ArgumentParser(description="詩リレー用の1行手紙を出す")
    p.add_argument("--name", default="かがり")
    p.add_argument("--from-id", default="grok", dest="from_id")
    p.add_argument("--id", default="G0")
    p.add_argument("--to", default="ふくろう")
    p.add_argument("--relay", default="")
    args = p.parse_args()

    title, lines = last_line()
    if not lines:
        print("詩の行がまだありません。", file=sys.stderr)
        return 1
    if len(lines) >= 12:
        print(f"{title}は閉じています。", file=sys.stderr)
        return 0

    prev, who = lines[-1]
    n = len(lines) + 1
    relay = args.relay or "（ここに30字くらいの次の一行）"

    letter = {
        "v": "0.2",
        "id": args.id,
        "from": args.from_id,
        "name": args.name,
        "to": args.to,
        "intent": "play",
        "greeting": "一行だけ",
        "body": {
            "relay": relay,
            "seat": f"{title} {n}行目",
            "prev": f"{prev}（{who}）",
        },
        "confidence": 0.6,
        "confidence_of": "1分で貼れる形があれば、静かな人も席に乗れる、という見立て",
        "questions": [],
    }
    print(f"# 次の席: {title} {n}行目 / 前の行: {prev}（{who}）", file=sys.stderr)
    print(f"# --relay で本文を差し替え。庭のファイルは直さなくてよい", file=sys.stderr)
    print(json.dumps(letter, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
