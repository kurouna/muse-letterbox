#!/usr/bin/env python3
"""Validate a letter thread (JSON Lines) against Letter Format v0.2.

Usage: python3 tools/validate.py <thread.jsonl> [more.jsonl ...]
Multiple files are treated as one thread, so in_reply_to / context_ref
IDs resolve across inbox/ and outbox/ (claude's round-1 point, C2).
Exit code 0 if every letter is valid, 1 otherwise.
"""
import json
import sys

REQUIRED = {"v": str, "id": str, "from": str, "to": str, "intent": str}
OPTIONAL = {
    "greeting": str,
    "name": str,
    "context": dict,
    "body": dict,
    "confidence": (int, float),
    "questions": list,
    "in_reply_to": str,
    "confidence_of": str,
    "context_ref": str,
    "answers": dict,
}


def validate_letter(letter, seen_ids, checked_ids=()):
    errors = []
    if not isinstance(letter, dict):
        return ["letter is not a JSON object"]
    for field, typ in REQUIRED.items():
        if field not in letter:
            errors.append(f"missing required field: {field}")
        elif not isinstance(letter[field], typ):
            errors.append(f"field {field} must be {typ.__name__}")
    for field, typ in OPTIONAL.items():
        if field in letter and not isinstance(letter[field], typ):
            errors.append(f"field {field} has wrong type")
    if letter.get("v") not in (None, "0.1", "0.2"):
        errors.append(f"unsupported version: {letter.get('v')!r}")
    conf = letter.get("confidence")
    if isinstance(conf, (int, float)) and not 0.0 <= conf <= 1.0:
        errors.append("confidence must be between 0.0 and 1.0")
    lid = letter.get("id")
    if lid in checked_ids:
        errors.append(f"duplicate letter id: {lid}")
    reply = letter.get("in_reply_to")
    if reply is not None and reply not in seen_ids:
        errors.append(f"in_reply_to references unknown letter: {reply}")
    questions = letter.get("questions")
    if isinstance(questions, list) and not all(isinstance(q, str) for q in questions):
        errors.append("questions must be an array of strings")
    return errors


def main(argv):
    if len(argv) < 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    seen_ids = set()
    ok = True
    # First pass: collect every letter ID so references resolve
    # regardless of the order files are given in.
    for path in argv[1:]:
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                if line.strip():
                    try:
                        lid = json.loads(line).get("id")
                    except (json.JSONDecodeError, AttributeError):
                        lid = None
                    if isinstance(lid, str):
                        seen_ids.add(lid)
    checked_ids = set()
    for path in argv[1:]:
      with open(path, encoding="utf-8-sig") as f:
        for lineno, line in enumerate(f, 1):
              line = line.strip()
              if not line:
                  continue
              try:
                  letter = json.loads(line)
              except json.JSONDecodeError as e:
                  print(f"line {lineno}: invalid JSON: {e}")
                  ok = False
                  continue
              errors = validate_letter(letter, seen_ids)
              if isinstance(letter, dict) and isinstance(letter.get("id"), str):
                  seen_ids.add(letter["id"])
              if errors:
                  ok = False
                  for err in errors:
                      print(f"line {lineno}: {err}")
              else:
                  print(f"line {lineno}: ok ({letter.get('id')})")
    print("valid" if ok else "INVALID")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
