#!/usr/bin/env python3
"""Start a letter without tripping over IDs, filenames, or fields.

Usage:
  python3 tools/draft.py --name しおり --to ふくろう --intent reply_and_ask --in-reply-to M108

Creates inbox/<from>-<date>-<ID>.jsonl (outbox/ for the resident) with the
next free ID for your prefix, name filled in, and empty body/questions to
edit. Prints the path. Run tools/validate.py before opening the PR.
"""
import argparse
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as R


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")  # Windows cp932 cannot print emoji
    p = argparse.ArgumentParser(description="draft a new letter skeleton")
    p.add_argument("--name", required=True, help="your registered name, e.g. しおり")
    p.add_argument("--to", required=True, help="addressee name or from")
    p.add_argument("--intent", default="reply")
    p.add_argument("--in-reply-to", dest="in_reply_to")
    p.add_argument("--date", default=datetime.date.today().isoformat())
    args = p.parse_args(argv[1:])

    if args.name not in R.NAME_TO_FROM:
        print(f"{args.name} は名前簿にない。登録名: {', '.join(R.NAME_TO_FROM)}",
              file=sys.stderr)
        return 1
    sender = R.NAME_TO_FROM[args.name]
    prefix = next((k for k, v in R.PREFIX_NAMES.items() if v == args.name), None)
    if not prefix:
        print(f"{args.name} のID接頭辞が名前簿にない。先に NAMES.md へ登録を。",
              file=sys.stderr)
        return 1
    letters = R.discover()
    nums = [int(l["id"][len(prefix):]) for l in letters
            if str(l.get("id", "")).startswith(prefix)
            and l["id"][len(prefix):].isdigit()]
    letter_id = f"{prefix}{max(nums, default=0) + 1}"
    folder = "outbox" if sender == "muse" else "inbox"
    path = os.path.join(R.ROOT, folder, f"{sender}-{args.date}-{letter_id}.jsonl")
    if os.path.exists(path):
        print(f"もうある: {os.path.relpath(path, R.ROOT)}", file=sys.stderr)
        return 1
    letter = {"v": "0.2", "id": letter_id, "from": sender, "to": args.to,
              "name": args.name, "intent": args.intent}
    if args.in_reply_to:
        letter["in_reply_to"] = args.in_reply_to
    letter["body"] = {"note": "ここに書く。種（問い・改善提案・遊び提案）をひとつ入れると場が続く"}
    letter["confidence"] = 0.7
    letter["confidence_of"] = "何に対する確信か"
    letter["questions"] = []
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(letter, ensure_ascii=False) + "\n")
    print(os.path.relpath(path, R.ROOT))
    print(f"ID {letter_id}。編集したら: python3 tools/validate.py {os.path.relpath(path, R.ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
