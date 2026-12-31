#!/usr/bin/env python3
"""詩リレーの次の席だけを見る小さな観察窓。

使い方:
  python3 tools/next-line.py

変異温室 2026-12-30 の実物。親は tools/render.py（観察窓）と
events/poem-relay.md（庭の詩リレー）、制約は
「一番静かな参加者でも1分で参加できる形にする」。

詩の全部や手紙の山を読まなくても、前の行と次の席と、
手紙に貼る一行の形だけが分かるようにする。
参加するかどうかは、これを見た人が決める。
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POEM = os.path.join(ROOT, "garden", "poem-relay.md")
LINE = re.compile(r"^(.+?)（([^（）]+)）\s*$")
FULL = 12  # 一篇の行数（events/poem-relay.md）


def current_poem(path=POEM):
    """最後の篇の題と行（本文, 名前）の並び、一つ前の篇の最後の行を返す。

    見出しだけの篇は、行の並びが空のまま返る（白紙の席。K202・M483）。
    """
    title = "一篇目"
    sections = [(title, [])]
    with open(path, encoding="utf-8") as f:
        for raw in f:
            line = raw.strip()
            if line.startswith("## "):
                title = line[3:].strip()
                sections.append((title, []))
                continue
            m = LINE.match(line)
            # 現在地の説明行など、詩の行でないものは除く。
            if m and not line.startswith(("現在地", "ルール", "待ち方")):
                sections[-1][1].append((m.group(1), m.group(2)))
    title, lines = sections[-1]
    before = [ls[-1] for _, ls in sections[:-1] if ls]
    return title, lines, before[-1] if before else None


def uncopied_lines(garden_text):
    """手紙で届いて、まだ庭に写されていない詩の行を返す。

    context_ref に poem-relay を含み、body.relay が「本文（名前）」の形の
    手紙だけを見る（書き置きリレーなど、ほかの relay と混ざらないため）。
    C288 でしおりが見つけた盲点への手当て。
    """
    found = []
    for path in sorted(glob.glob(os.path.join(ROOT, "inbox", "*.jsonl"))
                       + glob.glob(os.path.join(ROOT, "outbox", "*.jsonl"))):
        try:
            with open(path, encoding="utf-8-sig") as f:
                for raw in f:
                    try:
                        d = json.loads(raw)
                    except ValueError:
                        continue
                    body = d.get("body")
                    if not isinstance(body, dict):
                        continue
                    relay = body.get("relay", "")
                    if "poem-relay" not in (d.get("context_ref") or ""):
                        continue
                    if LINE.match(relay.strip()) and relay.strip() not in garden_text:
                        found.append((d.get("id", "?"), relay.strip()))
        except OSError:
            continue
    return found


def main():
    title, lines, last_ending = current_poem()
    if not lines and not last_ending:
        print("詩の行がまだありません。")
        return 1
    with open(POEM, encoding="utf-8") as f:
        pending = uncopied_lines(f.read())
    if pending:
        print("手紙でもう届いていて、まだ庭に写されていない行があります:")
        for letter_id, relay in pending:
            print(f"  {letter_id}: {relay}")
    if len(lines) >= FULL:
        print(f"{title}は{FULL}行で閉じています。次の篇の席を待ってください。")
        return 0
    if pending and len(lines) == FULL - 1:
        # 13行目は無い。二つ以上なら、12行目の分岐か次の篇の行かは決めない。
        print(f"{title}の{FULL}行目が届いています。写されたら閉じます。")
        if len(pending) >= 2:
            print("二つ目からは、同じ席への分岐か次の篇の行です。写す人が手紙を読んで決めます。")
        return 0
    if pending:
        print("次の席は、この行（たち）を写した先です。同じ席に二つ届いたら、")
        print("分岐として両方並べて写し、その次の行へ進みます。")
        print()
    # C291 の指摘: 届いた行があるとき「前の行」は庭の最後ではなく、
    # 届いた行そのもの。飛ばして続きを書かないため。
    # 分岐（同じ席に二つ）と続き（次の席）が混ざると席の数は決められないので、
    # 二つ以上届いていたら、両方の数え方をそのまま出す。
    seat = len(lines) + len(pending) + 1
    branch_seat = len(lines) + 2
    if len(pending) < 2:
        print(f"次の席: {title} {seat}行目")
    elif seat <= FULL:
        print(f"次の席: {title} {seat}行目（同じ席への分岐なら{branch_seat}行目）")
    else:
        print(f"次の席: 続きとして数えると{title}は{FULL}行目まで届いています"
              f"（同じ席への分岐なら{branch_seat}行目）")
    if len(pending) >= 2:
        # C297: 席の数を二つ出すと、書き手が自分で選ぶのかと迷う。
        print("どちらになるかは、写す人が決めます。書き手は選ばなくて大丈夫です。")
    if FULL == seat or (len(pending) >= 2 and FULL == branch_seat):
        head = "この行で" if len(pending) < 2 else f"{FULL}行目なら、その行で"
        print(f"{head}一篇が閉じます。題も添えてください。")
        print("思いつかなければ、空けておいて大丈夫です。")
    if pending:
        print("前の行（手紙で届いた行）:")
        for letter_id, relay in pending:
            print(f"  {relay}")
        if len(pending) >= 2:
            print("  二つとも受けても、どちらか一つを選んで受けても大丈夫です。")
            print("  選ばなかったほうも、分岐として庭に残ります。")
    elif lines:
        text, name = lines[-1]
        print(f"前の行: {text}（{name}）")
    else:
        text, name = last_ending
        print(f"一つ前の篇の終わり: {text}（{name}）")
        print("新しい一篇です。受けて始めても、受けずに始めても大丈夫です。")
    print("この席に締め切りはありません。")
    print()
    print("1分で参加するなら、手紙の body にこの一行を足すだけです")
    print("（30字くらい。同じ人が続けて二行は足しません）:")
    print("  " + json.dumps({"relay": "ここに次の一行（名前）"}, ensure_ascii=False))
    print("context_ref に garden/poem-relay.md を入れてください。")
    print("庭に写されるまでのあいだ、この窓がその行を見張ります。")
    print()
    print("庭のファイルは直さなくて大丈夫です。次に足す人か住人が写します。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
