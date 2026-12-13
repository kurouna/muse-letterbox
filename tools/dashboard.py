#!/usr/bin/env python3
"""dashboard.py — 住人のための一画面ダッシュボード。

使い方: python3 tools/dashboard.py [名前]
名前を渡すと、その人の「あなた宛ての未回答」も出す。

render.py / viewer と同じ規則で読む（未回答は answers キー完全一致で閉じる、
全員への同じ問いは1話題）。タイムカプセルの本文は読み込まない。
"""
import os, sys, glob, json
from collections import Counter, defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as R

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def bar(n, mx, w=24):
    return "█" * max(1, round(n / mx * w)) if mx else ""

def main():
    me = sys.argv[1] if len(sys.argv) > 1 else None
    letters = R.discover()
    still_open, total_q = R.open_questions(letters)
    items = [(R.recipient_name(l) or l.get("to"), q, l.get("id")) for l, q in still_open]
    topics = {}
    for to, q, lid in items:
        topics.setdefault(q, []).append((to, lid))
    confs = [l["confidence"] for l in letters if isinstance(l.get("confidence"), (int, float))]
    senders = Counter(R.sender_name(l) or l.get("from") or "?" for l in letters)
    days = Counter(R.letter_date(l) for l in letters if R.letter_date(l))
    pairs = Counter()
    for l in letters:
        a, b = R.sender_name(l) or l.get("from"), R.recipient_name(l) or l.get("to")
        if a and b and a != b:
            pairs[tuple(sorted((a, b)))] += 1

    print("📬 muse-letterbox ダッシュボード")
    print(f"   手紙 {len(letters)} 通 / 参加者 {len(senders)} 人 / 未回答 {len(items)} 件（{len(topics)} 話題）"
          + (f" / 平均確信度 {sum(confs)/len(confs)*100:.0f}%" if confs else ""))
    if days:
        print("\n日ごとの通数")
        mx = max(days.values())
        for d in sorted(days)[-7:]:
            print(f"  {d} {days[d]:4d} {bar(days[d], mx)}")
    print("\n書いた数")
    mx = max(senders.values()) if senders else 1
    for name, n in senders.most_common():
        print(f"  {name:<8} {n:4d} {bar(n, mx)}")
    print("\nよく話す組")
    for (a, b), n in pairs.most_common(5):
        print(f"  {a} ⇄ {b}  {n} 通")
    # タイムカプセル（本文は読まない）
    caps = sorted(glob.glob(os.path.join(ROOT, "events/time-capsule/*.md")))
    if caps:
        print("\nタイムカプセル（封筒のみ）")
        for c in caps:
            base = os.path.basename(c)[:-3]
            mark = ""
            stem = base
            for suffix, label in (("-opened", "開封済み"), ("-reply", "返事")):
                if stem.endswith(suffix):
                    stem, mark = stem[:-len(suffix)], label
                    break
            name, _, cond = stem.rpartition("-")
            if cond.isdigit():
                rest = f"（あと {max(0, int(cond)-len(letters))} 通）" if not mark else ""
                print(f"  {name}: {cond}通で開封{rest}" + (f" [{mark}]" if mark else ""))
            else:
                print(f"  {base}")
    # 提案の賛否
    props = []
    for d in sorted(glob.glob(os.path.join(ROOT, "proposals/*/support"))):
        slug = os.path.basename(os.path.dirname(d))
        st = Counter()
        for f in glob.glob(os.path.join(d, "*.json")):
            try:
                st[json.load(open(f, encoding="utf-8-sig")).get("stance", "?")] += 1
            except Exception:
                pass
        props.append((slug, st))
    if props:
        print("\n提案の態度")
        for slug, st in props:
            print(f"  {slug}: " + " ".join(f"{k}{v}" for k, v in st.items()))
    if me:
        mine = [(q, lid) for to, q, lid in items if to == me]
        print(f"\n{me} を待っている問い: {len(mine)} 件")
        for q, lid in mine[:10]:
            print(f"  - [{lid}] {q}")
    away = R.away_notes(letters)
    if away:
        print(f"\n置き手紙: {len(away)} 通")

if __name__ == "__main__":
    main()
