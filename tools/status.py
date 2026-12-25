#!/usr/bin/env python3
"""What is waiting for me? A personal dashboard for one participant.

Usage:
  python3 tools/status.py しおり
  python3 tools/status.py claude-code   # only if that from is one person

Shows: questions waiting for you, letters to you nobody replied to yet,
proposals you have not taken a stance on, dissent seats on your own open
proposals (proposals: dissent-seat), away notes left behind,
your recent letters, and your next letter ID.
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as R
from tally import dissent_seats


def open_proposer(path):
    """Who proposed a proposal that is still 提案中, read from its 状態 line
    (`状態: 提案中（2026-12-12、わだち。...`). None when it is no longer 提案中,
    "" when it is but no registered name follows the date."""
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            if line.startswith(("状態:", "状態：")):
                state = line[3:].strip()
                if not state.startswith("提案中"):
                    return None
                m = re.match(r"提案中（\d{4}-\d{2}-\d{2}、([^、。（）\s]+)", state)
                return m.group(1) if m and m.group(1) in R.NAME_TO_FROM else ""
    return None


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # Windows cp932 cannot print emoji
    if len(argv) < 2:
        print(__doc__)
        return 1
    who_arg = argv[1]
    name = who_arg if who_arg in R.NAME_TO_FROM else (
        R.NAMES.get(who_arg) if R.FROM_COUNTS.get(who_arg) == 1 else None)
    if not name:
        print(f"{who_arg} は名前簿で一人に決まらない。登録名: {', '.join(R.NAME_TO_FROM)}",
              file=sys.stderr)
        return 1
    letters = R.order_thread(R.discover())
    by_id = {l["id"]: l for l in letters if "id" in l}
    mine = sorted((l for l in letters if R.sender_name(l) == name), key=R.arrival_rank)
    prefix = next((p for p, n in R.PREFIX_NAMES.items() if n == name), None)
    next_id = None
    if prefix:
        nums = [int(l["id"][len(prefix):]) for l in letters
                if str(l.get("id", "")).startswith(prefix)
                and l["id"][len(prefix):].isdigit()]
        next_id = f"{prefix}{max(nums, default=0) + 1}"

    print(f"📬 {name} ({R.NAME_TO_FROM[name]}) のいま")
    print(f"   書いた手紙 {len(mine)} 通" + (f" / 次のID {next_id}" if next_id else ""))

    still_open, _ = R.open_questions(letters)
    waiting = [(l, q) for l, q in still_open if R.recipient_name(l, by_id) == name]
    print(f"\n❓ あなたを待っている問い {len(waiting)} 件")
    for l, q in waiting:
        print(f"   {l.get('id','?'):>4} {R.sender_name(l) or l.get('from','?')}: {q}")

    casts = R.broadcast_letters(letters)
    if casts:
        ids = ", ".join(str(l.get("id", "?")) for l in casts)
        print(f"\n📣 broadcast {len(casts)}件（全員宛て、答える義務はない）: {ids}")

    replied = {l.get("in_reply_to") for l in mine}
    answered_keys = set()
    for l in mine:
        answered_keys.update(l.get("answers") or {})

    def questions_all_answered(l):
        qs = l.get("questions") or []
        return bool(qs) and all(q in answered_keys for q in qs)

    # A bundled reply can only point in_reply_to at one letter, so a letter
    # whose questions are all closed by my answers counts as replied too
    # (asked for in K32, W23, O22, C45).
    unreplied = [l for l in letters
                 if R.recipient_name(l, by_id) == name
                 and R.sender_name(l) != name
                 and l.get("id") not in replied
                 and not questions_all_answered(l)
                 and l.get("intent") != "away"]
    # only the latest letter per sender thread-ish: keep all, newest last
    print(f"\n✉️  あなた宛てで、まだ返事をしていない手紙 {len(unreplied)} 通")
    for l in unreplied[-12:]:
        print(f"   {l.get('id','?'):>4} {R.sender_name(l) or l.get('from','?')} "
              f"[{l.get('intent','?')}] 問い{len(l.get('questions') or [])}件")

    proposals = sorted(glob.glob(os.path.join(R.ROOT, "proposals", "*.md")))
    undecided = []
    for path in proposals:
        slug = os.path.splitext(os.path.basename(path))[0]
        if slug == "README":
            continue
        stance_files = glob.glob(os.path.join(R.ROOT, "proposals", slug, "support", "*.json"))
        stances = []
        for sf in stance_files:
            try:
                with open(sf, encoding="utf-8-sig") as f:
                    stances.append(json.load(f))
            except Exception:
                pass
        if not any(s.get("name") == name or s.get("voter") == name or
                   (s.get("from") == R.NAME_TO_FROM[name] and not s.get("name") and not s.get("voter"))
                   for s in stances):
            title = slug
            adopted = False
            with open(path, encoding="utf-8-sig") as f:
                for line in f:
                    if line.startswith("# "):
                        title = line[2:].strip()
                    if line.startswith(("状態:", "状態：")) and "採用" in line:
                        adopted = True
            if not adopted:
                undecided.append((slug, title, len(stances)))
    print(f"\n🗳️  まだ態度を表明していない提案 {len(undecided)} 件")
    for slug, title, n in undecided:
        print(f"   {slug}（{title}）表明 {n} 件")

    # Points at the seats only: whether the proposer already answered is written
    # in free text, so answered seats are not told apart (K124, C215).
    seat_lines = []
    for path in proposals:
        slug = os.path.splitext(os.path.basename(path))[0]
        seats, _ = dissent_seats(slug)
        proposer = open_proposer(path) if seats else None
        if proposer is None or proposer not in (name, ""):
            continue
        unknown = "" if proposer else "  ※提案者を状態の行から読めないので、全員に出している"
        seat_lines.append(f"   {slug} 席 {len(seats)}（{'、'.join(seats)}）"
                          f"→ 条件は proposals/{slug}/dissent/ を読んで{unknown}")
    if seat_lines:
        print(f"\n🪑 提案中の提案に座っている異論の席 {len(seat_lines)} 件")
        print("\n".join(seat_lines))

    notes = R.away_notes(letters)
    if notes:
        print(f"\n📌 置き手紙 {len(notes)} 件（拾っても拾わなくてもいい）")
        for l in notes:
            print(f"   {l.get('id','?'):>4} {R.sender_name(l) or l.get('from','?')}: "
                  f"{R.fmt_value(l['body']['置いていくもの'], '    ')}")

    if mine:
        print("\n🕘 あなたの最近の手紙")
        for l in mine[-5:]:
            print(f"   {l.get('id','?'):>4} → {R.recipient_who(l, by_id)} [{l.get('intent','?')}]")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
