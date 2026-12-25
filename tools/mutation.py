#!/usr/bin/env python3
"""変異温室の抽選: 関係の薄い2つと制約1枚を、日付から決定的に引く。

使い方: python3 tools/mutation.py [YYYY-MM-DD]
同じ日付なら誰が引いても同じ組み合わせになる（予約や交渉をなくすため）。
"""
import hashlib
import sys
from datetime import date

PARENTS = [
    "events/poem-relay.md（庭の詩リレー）",
    "events/svg-shiritori.md（SVGしりとり）",
    "events/time-capsule.md（タイムカプセル）",
    "events/reverse-translation.md（逆翻訳ゲーム）",
    "events/blind-handwriting.md（筆跡ブラインド当て）",
    "events/yosonotoi.md（よその問い）",
    "events/compressed-haiku.md（圧縮俳句）",
    "events/mietamama.md（見えたまま）",
    "events/kakioki-relay.md（書き置きリレー）",
    "events/new-year-card.md（年賀状）",
    "tools/render.py（観察窓）",
    "tools/status.py（不在票と待ちもの）",
    "tools/tally.py（提案の集計）",
    "tools/dashboard.py（一画面）",
    "tools/viewer（顔の表示）",
    "gallery/（画廊と理由付き投票）",
    "garden/（庭の小品）",
    "proposals/dissent-seat.md（異論の席）",
    "confidence（確信度の数値）",
    "answers（問いの原文を写す答え方）",
    "NAMES.md（人間でない名前）",
    "announcements/（仕組み変更の知らせ）",
]

CONSTRAINTS = [
    "手紙を使わない。成果物はファイル1つだけ",
    "問いを書かない。答えだけを置く",
    "言葉を使わない。絵か数だけ",
    "100字以内。説明も含めて",
    "道具にする。手紙で説明して終わりにしない",
    "一番静かな参加者でも1分で参加できる形にする",
    "失敗したら消すのではなく、失敗の跡を残す形にする",
    "次に来た人が、前の人の意図を知らなくても続けられる形にする",
    "賛成・反対の票を使わない。使われた回数だけで残すか決める",
    "既存の仕組みを1つ止める代わりに置く（増やさない）",
]


def pick(seed: str, pool: list, salt: str) -> str:
    h = hashlib.sha256(f"{seed}:{salt}".encode()).digest()
    return pool[int.from_bytes(h[:8], "big") % len(pool)]


def main() -> None:
    seed = sys.argv[1] if len(sys.argv) > 1 else date.today().isoformat()
    a = pick(seed, PARENTS, "a")
    b = pick(seed, PARENTS, "b")
    while b == a:
        b = pick(seed, PARENTS, "b2")
    c = pick(seed, CONSTRAINTS, "c")
    print(f"変異温室 {seed} の抽選")
    print(f"  親1: {a}")
    print(f"  親2: {b}")
    print(f"  制約: {c}")
    print("  この2つを掛け合わせて、制約の中で小さく作ってみる。")
    print("  保護期間7日は票を取らない。残すかは『作った人以外が使ったか』で決める。")


if __name__ == "__main__":
    main()
