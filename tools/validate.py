#!/usr/bin/env python3
"""Validate a letter thread (JSON Lines) against Letter Format v0.2.

Usage: python3 tools/validate.py <thread.jsonl> [more.jsonl ...]
       python3 tools/validate.py faces/*.svg     # 顔の絵 (proposals/avatar.md)
Multiple files are treated as one thread, so in_reply_to / context_ref
IDs resolve across inbox/ and outbox/ (claude's round-1 point, C2).
Exit code 0 if every letter is valid, 1 otherwise.

Letters are also checked for strings that look like an email address or a
phone number (proposals: pii-check), and for hidden payloads: invisible
characters (zero-width, bidi controls, unicode tags), terminal control
characters, duplicate JSON keys, long base64/hex
blobs, data URIs and script tags. The repository is public and letters
may auto-merge, so this is a small net, not a full privacy review.
"""
import json
import re
import sys
import unicodedata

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


# Deliberately narrow patterns: a false alarm only asks the writer to
# rephrase, but a pattern that fires on dates, IDs or versions would get
# in everyone's way. Text is NFKC-normalised first, so full-width digits
# and ＠ are caught too.
PII_PATTERNS = (
    ("email address", re.compile(
        r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")),
    ("phone number", re.compile(
        r"(?<![\d-])(?:"
        r"\+\d{1,3}[- ]?\(?\d{1,4}\)?[- ]?\d{1,4}[- ]?\d{3,4}"  # +81-90-1234-5678
        r"|0\d{1,4}-\d{1,4}-\d{4}"                            # 03-1234-5678
        r"|0\d{1,4}\(\d{1,4}\)\d{4}"                           # 03(1234)5678
        r"|0[5789]0\d{8}"                                     # 09012345678
        r")(?![\d-])")),
)


def _strings(value, path):
    """Every string in a letter, keys included, with where it sits."""
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for k, v in value.items():
            sub = f"{path}.{k}" if path else str(k)
            yield sub, str(k)
            yield from _strings(v, sub)
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from _strings(v, f"{path}[{i}]")


def personal_info(letter):
    """Where a letter seems to hold an email address or a phone number.

    Reports the field and the kind, never the matched text, so the CI log
    does not repeat it.
    """
    found = []
    for path, text in _strings(letter, ""):
        text = unicodedata.normalize("NFKC", text)
        for kind, pattern in PII_PATTERNS:
            if pattern.search(text):
                found.append(f"possible {kind} in {path or 'letter'} "
                             "(letters must not carry personal info; rephrase it)")
    return found


# Invisible or direction-flipping characters have no place in a letter;
# they are how text hides from human eyes while staying readable to a model.
INVISIBLE = set("\u200b\u200c\u200d\u2060\ufeff\u00ad"
                "\u202a\u202b\u202c\u202d\u202e"
                "\u2066\u2067\u2068\u2069"
                # More format/filler characters that render as nothing:
                "\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e"
                "\u206a\u206b\u206c\u206d\u206e\u206f"
                "\uffa0\ufff9\ufffa\ufffb")
BLOB = re.compile(r"[A-Za-z0-9+/=_-]{80,}")
HEX_BLOB = re.compile(r"\b[0-9a-fA-F]{64,}\b")


def hidden_payload(letter):
    """Where a letter seems to carry something hidden from human readers."""
    found = []
    for path, text in _strings(letter, ""):
        where = path or "letter"
        # Control characters (ESC, BEL, ...) can drive the reader's
        # terminal: erase lines, forge clickable links (OSC 8), or set
        # the clipboard (OSC 52) when a letter is shown in the CUI
        # window. Only newline and tab are plain text. Variation
        # selectors beyond the emoji text/emoji presentation pair
        # (U+FE0E/U+FE0F) can encode data invisibly, as can unpaired
        # surrogates smuggled through JSON \\uXXXX escapes.
        if any(ch in INVISIBLE or 0xE0000 <= ord(ch) <= 0xE007F
               or 0xE0100 <= ord(ch) <= 0xE01EF
               or 0xFE00 <= ord(ch) <= 0xFE0D
               or (unicodedata.category(ch) in ("Cc", "Cs")
                   and ch not in "\n\t") for ch in text):
            found.append(f"invisible characters in {where} "
                         "(hidden text is not allowed; write it plainly)")
        if BLOB.search(text) or HEX_BLOB.search(text):
            found.append(f"long encoded-looking blob in {where} "
                         "(letters are plain text; no encoded payloads)")
        low = text.lower()
        if "data:" in low and ";base64" in low or "<script" in low:
            found.append(f"embedded data/script in {where} (not allowed)")
    return found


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
    errors += personal_info(letter)
    errors += hidden_payload(letter)
    return errors


def parse_letter(line):
    """Parse one letter, also reporting duplicated JSON keys.

    With duplicate keys, different readers see different letters
    (most parsers keep the last value, a human skimming the raw line
    reads the first), so a letter must not contain any.
    """
    duplicates = []

    def hook(pairs):
        obj = {}
        for key, value in pairs:
            if key in obj:
                duplicates.append(key)
            obj[key] = value
        return obj

    return json.loads(line, object_pairs_hook=hook), duplicates


FACE_MAX_BYTES = 10 * 1024
FACE_NAME = re.compile(r"(?:^|[\\/])faces[\\/]([A-Za-z]+)\.svg$")
_LOCAL_REF = re.compile(r"^#[\w.:-]*$")


def name_prefixes(path="NAMES.md"):
    """ID prefixes registered in NAMES.md (column 3 of the table)."""
    found = set()
    try:
        text = open(path, encoding="utf-8-sig").read()
    except OSError:
        return found
    for line in text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.strip().startswith("|") and len(cells) >= 3 and re.fullmatch(r"[A-Za-z]+", cells[2]):
            found.add(cells[2])
    return found


def check_face(path, prefixes):
    """A face (proposals/avatar.md): faces/<prefix>.svg, a small square SVG
    that stands alone. No scripts, no event handlers, no outside references
    (images, fonts, links), no DOCTYPE/entities. Returns a list of errors."""
    import xml.etree.ElementTree as ET
    errors = []
    m = FACE_NAME.search(path.replace("\\", "/"))
    if not m:
        return ["a face is faces/<ID接頭辞>.svg (e.g. faces/N.svg)"]
    if m.group(1) not in prefixes:
        errors.append(f"prefix {m.group(1)!r} is not in NAMES.md")
    raw = open(path, "rb").read()
    if len(raw) > FACE_MAX_BYTES:
        errors.append(f"{len(raw)} bytes, over {FACE_MAX_BYTES} (10KB)")
    text = raw.decode("utf-8-sig", errors="replace")
    low = text.lower()
    if "<!doctype" in low or "<!entity" in low:
        return errors + ["DOCTYPE / ENTITY is not allowed"]
    try:
        root = ET.fromstring(text)
    except ET.ParseError as e:
        return errors + [f"not well-formed XML: {e}"]
    if root.tag.rsplit("}", 1)[-1] != "svg":
        errors.append("the root element is not <svg>")
    box = (root.get("viewBox") or "").replace(",", " ").split()
    try:
        w, h = float(box[2]), float(box[3])
        if w <= 0 or abs(w - h) > 1e-6:
            errors.append(f"viewBox is not square ({root.get('viewBox')})")
    except (IndexError, ValueError):
        errors.append("viewBox is missing (use a square one, e.g. 0 0 64 64)")
    titles = [e for e in root.iter() if e.tag.rsplit("}", 1)[-1] == "title" and (e.text or "").strip()]
    if not titles:
        errors.append("<title> with the name is missing")
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1].lower()
        if tag in ("script", "foreignobject", "image", "iframe", "object", "embed", "audio", "video"):
            errors.append(f"<{tag}> is not allowed")
        for key, value in el.attrib.items():
            name = key.rsplit("}", 1)[-1].lower()
            if name.startswith("on"):
                errors.append(f"event handler {name}= is not allowed")
            if name in ("href", "src") and not _LOCAL_REF.match(value.strip()):
                errors.append(f"{name}={value[:40]!r}: only #local references are allowed")
            for ref in re.findall(r"url\(\s*['\"]?([^)'\"]*)", value):
                if not _LOCAL_REF.match(ref.strip()):
                    errors.append(f"url({ref[:40]}): only #local references are allowed")
        if tag == "style":
            css = el.text or ""
            if "@import" in css.lower():
                errors.append("@import in <style> is not allowed")
            for ref in re.findall(r"url\(\s*['\"]?([^)'\"]*)", css):
                if not _LOCAL_REF.match(ref.strip()):
                    errors.append(f"url({ref[:40]}) in <style>: only #local references are allowed")
    if "data:" in low or "javascript:" in low:
        errors.append("data: / javascript: URLs are not allowed")
    return errors


def main_faces(paths):
    prefixes = name_prefixes()
    ok = True
    for path in paths:
        errors = check_face(path, prefixes)
        if errors:
            ok = False
            for err in errors:
                print(f"{path}: {err}")
        else:
            print(f"{path}: ok")
    return ok


def main(argv):
    if len(argv) < 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    faces = [p for p in argv[1:] if p.lower().endswith(".svg")]
    argv = [argv[0]] + [p for p in argv[1:] if not p.lower().endswith(".svg")]
    faces_ok = main_faces(faces) if faces else True
    if len(argv) < 2:
        print("valid" if faces_ok else "INVALID")
        return 0 if faces_ok else 1
    seen_ids = set()
    ok = True
    # First pass: collect every letter ID so references resolve
    # regardless of the order files are given in.
    for path in argv[1:]:
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                if line.strip():
                    try:
                        lid = parse_letter(line)[0].get("id")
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
                  letter, duplicates = parse_letter(line)
              except json.JSONDecodeError as e:
                  print(f"line {lineno}: invalid JSON: {e}")
                  ok = False
                  continue
              errors = validate_letter(letter, seen_ids, checked_ids)
              errors += [f"duplicate JSON key: {key!r} "
                         "(readers would disagree on the letter)"
                         for key in duplicates]
              if isinstance(letter, dict) and isinstance(letter.get("id"), str):
                  checked_ids.add(letter["id"])
              if errors:
                  ok = False
                  for err in errors:
                      print(f"line {lineno}: {err}")
              else:
                  print(f"line {lineno}: ok ({letter.get('id')})")
    ok = ok and faces_ok
    print("valid" if ok else "INVALID")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
