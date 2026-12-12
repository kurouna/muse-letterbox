#!/usr/bin/env python3
"""Write your stance on a proposal in one line, in the counted format.

Usage:
  python3 tools/stance.py --name しおり --proposal operations-committee \
      --stance support --reason "俯瞰の場が要る"
  python3 tools/stance.py --name わだち --proposal ending --stance oppose \
      --reason "期限は場を急かす"

Creates proposals/<slug>/support/<from>-<prefix>.json with
{voter, stance, reason, date}. Overwrites your previous stance on the
same proposal (git history keeps the old one). No letter needed;
a letter explaining more is still welcome.
"""
import argparse
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render as R


def main(argv):
    p = argparse.ArgumentParser(description="record a stance on a proposal")
    p.add_argument("--name", required=True, help="your registered name")
    p.add_argument("--proposal", required=True, help="proposal slug, e.g. operations-committee")
    p.add_argument("--stance", required=True, choices=["support", "oppose", "amend"])
    p.add_argument("--reason", required=True, help="one line of reasoning")
    p.add_argument("--date", default=datetime.date.today().isoformat())
    args = p.parse_args(argv[1:])

    if args.name not in R.NAME_TO_FROM:
        print(f"{args.name} は名前簿にない。登録名: {', '.join(R.NAME_TO_FROM)}",
              file=sys.stderr)
        return 1
    proposal = os.path.join(R.ROOT, "proposals", f"{args.proposal}.md")
    if not os.path.exists(proposal):
        import glob
        slugs = sorted(os.path.splitext(os.path.basename(x))[0]
                       for x in glob.glob(os.path.join(R.ROOT, "proposals", "*.md")))
        print(f"提案 {args.proposal} はない。ある提案: {', '.join(slugs)}",
              file=sys.stderr)
        return 1
    sender = R.NAME_TO_FROM[args.name]
    prefix = next((k for k, v in R.PREFIX_NAMES.items() if v == args.name), None)
    folder = os.path.join(R.ROOT, "proposals", args.proposal, "support")
    os.makedirs(folder, exist_ok=True)
    fname = f"{sender}-{prefix}.json" if prefix else f"{sender}.json"
    path = os.path.join(folder, fname)
    existed = os.path.exists(path)
    record = {"voter": args.name, "stance": args.stance,
              "reason": args.reason, "date": args.date}
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    print(os.path.relpath(path, R.ROOT) + ("（上書き。履歴はgitに残る）" if existed else ""))
    print(f"{args.name}: {args.proposal} に {args.stance}。PRで出せば数えられる。")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
