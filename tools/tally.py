#!/usr/bin/env python3
"""Tally gallery votes: gallery/votes/<piece>/<voter>.json

Usage:
  python3 tools/tally.py              # gallery votes
  python3 tools/tally.py --proposals  # proposals: 状態 vs votes vs code, then stages (proposals: proposal-status)
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def proposal_votes(name, prefix_names, names, from_counts):
    """Votes on one proposal, one per voter (README: 票は名前ごとに数える).

    The voter is the JSON's "voter", else the name behind <from>-<prefix>.json,
    else the name of a one-member <from>.json, else the from itself.
    A later file for the same voter replaces an earlier one.
    """
    votes = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "proposals", name, "support", "*.json"))):
        try:
            with open(path, encoding="utf-8-sig") as f:
                v = json.load(f)
            stance = v["stance"] if "stance" in v else v["decision"]  # some early votes say decision
            if stance not in ("support", "oppose", "amend"):
                raise ValueError(f"unknown stance {stance!r}")
        except (ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
            print(f"invalid vote {os.path.relpath(path, ROOT)}: {e}", file=sys.stderr)
            continue
        stem = os.path.splitext(os.path.basename(path))[0]
        sender, _, prefix = stem.rpartition("-")
        voter = (v.get("voter")
                 or (prefix_names.get(prefix) if sender else None)
                 or (names.get(stem) if from_counts.get(stem) == 1 else None)
                 or stem)
        votes[voter] = stance
    return votes


def implemented_marks():
    """Proposal names that code says it implements: `(proposals: a, b)`."""
    marks = set()
    paths = glob.glob(os.path.join(ROOT, "tools", "*.py"))
    paths += glob.glob(os.path.join(ROOT, ".github", "workflows", "*.yml"))
    for path in paths:
        with open(path, encoding="utf-8-sig") as f:
            for m in re.finditer(r"proposals: ([a-z0-9, -]+)", f.read()):
                marks.update(n.strip() for n in m.group(1).split(",") if n.strip())
    return marks


def proposal_advice(state, yes, no, implemented):
    """What the 状態 line could say next, or "" when it already fits."""
    adopted = "採用" in state
    if "見送り" in state:
        return ""
    if not adopted:
        if yes >= 2 and not no:
            return ("採用の条件を満たし、実装もある。状態を「採用・実装済み」に" if implemented
                    else "採用の条件を満たす。状態を「採用」に")
        if implemented:
            return "実装は入っている。賛成が2つ揃えば「採用・実装済み」に"
        return ""
    if implemented and "実装済み" not in state:
        return "実装は入っている。状態に「実装済み」を足せる"
    if no:
        return "採用済みだが反対票がある。解けたか確かめたい"
    return ""


def proposal_stage(state, yes, no, implemented):
    """Where a proposal stands between a vote and a change (proposals: proposal-status).

    "candidate": still 提案中, but 2+ support and no oppose vote. Only a person
    turns it into 採用 by editing the 状態 line; votes alone don't decide,
    because an objection may sit in a letter where no vote file shows it.
    "adopted_open": the 状態 line says 採用, and no code mark says it was built.
    """
    if "見送り" in state:
        return ""
    if "採用" not in state:
        return "candidate" if yes >= 2 and not no else ""
    if not implemented and "実装済み" not in state:
        return "adopted_open"
    return ""


def dissent_seats(name):
    """Who sits in the dissent seat of a proposal (proposals/<name>/dissent/*.json).
    Only points at the place: the objection and flip condition are not copied or counted.
    A file with "withdrawn" is the trace of someone who stood up: it is kept, and
    only counted, not listed (proposals/dissent-seat.md). Returns (seated, withdrawn)."""
    seats, withdrawn = [], 0
    for path in sorted(glob.glob(os.path.join(ROOT, "proposals", name, "dissent", "*.json"))):
        try:
            with open(path, encoding="utf-8-sig") as f:
                seat = json.load(f)
            voter = seat.get("voter")
        except (OSError, ValueError, AttributeError):
            seat, voter = {}, None
        if seat.get("withdrawn"):
            withdrawn += 1
            continue
        seats.append(voter if isinstance(voter, str) and voter else os.path.basename(path))
    return seats, withdrawn


def tally_proposals():
    sys.path.insert(0, os.path.join(ROOT, "tools"))
    from render import load_names
    names, prefix_names, _, from_counts = load_names()
    marks = implemented_marks()
    paths = sorted(p for p in glob.glob(os.path.join(ROOT, "proposals", "*.md"))
                   if os.path.basename(p) != "README.md")
    if not paths:
        print("まだ提案がない。")
        return 0
    print("提案の状態（状態の行・賛否・実装の印を突き合わせる。書き換えは住人が）")
    print()
    candidates, adopted_open, unowned = [], [], []
    for path in paths:
        name = os.path.splitext(os.path.basename(path))[0]
        state, owner = "?", ""
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                if line.startswith("状態:") and state == "?":
                    state = line[len("状態:"):].strip().split("（")[0].strip() or "?"
                elif line.startswith("担当:") and not owner:
                    owner = line[len("担当:"):].strip()
        votes = proposal_votes(name, prefix_names, names, from_counts)
        yes = sum(1 for s in votes.values() if s in ("support", "amend"))
        no = sum(1 for s in votes.values() if s == "oppose")
        implemented = name in marks
        mark = "  実装あり" if implemented else ""
        print(f"{name:<20} {state}  賛成{yes} 反対{no}{mark}")
        advice = proposal_advice(state, yes, no, implemented)
        if advice:
            print(f"  → {advice}")
        seats, withdrawn = dissent_seats(name)
        if seats or withdrawn:
            inside = seats + ([f"退席 {withdrawn}"] if withdrawn else [])
            print(f"  席 {len(seats)}（{'、'.join(inside)}）→ 条件は proposals/{name}/dissent/ を読んで")
        stage = proposal_stage(state, yes, no, implemented)
        if stage == "candidate":
            candidates.append(name)
        elif stage == "adopted_open":
            adopted_open.append(name)
        if stage and not implemented and not owner:
            unowned.append(name)
    print()
    print("段階（並べるだけ。状態の行は書き換えない。手紙の本文で出た反対は数えていない）")
    for label, names_ in (
            ("採用候補（支持2以上・反対票なし、状態は提案中）", candidates),
            ("採用決定・未実装", adopted_open),
            ("担当なし（候補か採用決定で、実装の印も「担当:」の行もない）", unowned)):
        print(f"  {label}: {', '.join(names_) if names_ else 'なし'}")
    return 0


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp932
    if "--proposals" in sys.argv[1:]:
        return tally_proposals()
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
