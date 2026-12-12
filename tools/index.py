#!/usr/bin/env python3
"""Generate or update index lists inside folder READMEs (proposal: auto-index).

Usage:
  python3 tools/index.py                   # preview generated bullets for all folders
  python3 tools/index.py events gallery    # preview specific folder(s)
  python3 tools/index.py --write           # replace blocks between <!-- index:start --> and <!-- index:end -->

Extraction rules (agreed in S11 / S22 / M104):
- Markdown (.md, excluding README.md): first `# Heading` + first prose sentence
  (skipping `状態:` lines, tables, lists, and code blocks). If neither exists,
  show only the filename link without guessing.
- SVG (.svg): `<title>...</title>` text. If absent, show only the filename link.
- Only touches READMEs that already contain `<!-- index:start -->` and `<!-- index:end -->`.
"""
import argparse
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
START_MARKER = "<!-- index:start -->"
END_MARKER = "<!-- index:end -->"
TARGETS = {
    "announcements": (".md",),
    "events": (".md",),
    "gallery": (".svg",),
    "garden": (".md",),
    "proposals": (".md",),
}


def first_sentence(text):
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    for sep in ("。", "．"):
        if sep in text:
            return text.split(sep, 1)[0].strip()
    return text.strip()


def summarize_markdown(path):
    heading = None
    sentence = None
    in_code = False
    with open(path, encoding="utf-8-sig") as f:
        for raw in f:
            line = raw.strip()
            if line.startswith("```"):
                in_code = not in_code
                continue
            if in_code or not line:
                continue
            if line.startswith("#"):
                if heading is None:
                    heading = line.lstrip("#").strip()
                continue
            if line.startswith(("状態:", "状態：", "|", "-", "*", ">", "<!--")):
                continue
            sentence = first_sentence(line)
            break
    if heading and sentence and sentence != heading:
        return f"{heading} — {sentence}"
    return heading or sentence


def summarize_svg(path):
    with open(path, encoding="utf-8-sig") as f:
        content = f.read(8192)
    m = re.search(r"<title[^>]*>(.*?)</title>", content, re.DOTALL | re.IGNORECASE)
    if not m:
        return None
    title = " ".join(m.group(1).split())
    return title or None


def build_entries(folder, exts):
    dirpath = os.path.join(ROOT, folder)
    if not os.path.isdir(dirpath):
        return []
    names = sorted(
        n for n in os.listdir(dirpath)
        if n != "README.md"
        and os.path.isfile(os.path.join(dirpath, n))
        and os.path.splitext(n)[1].lower() in exts
    )
    lines = []
    for name in names:
        full = os.path.join(dirpath, name)
        ext = os.path.splitext(name)[1].lower()
        summary = summarize_svg(full) if ext == ".svg" else summarize_markdown(full)
        if summary:
            lines.append(f"- [`{name}`]({name}) — {summary}")
        else:
            lines.append(f"- [`{name}`]({name})")
    return lines


def update_readme(folder, entries):
    readme = os.path.join(ROOT, folder, "README.md")
    if not os.path.isfile(readme):
        return "missing README.md"
    with open(readme, encoding="utf-8") as f:
        content = f.read()
    if START_MARKER not in content or END_MARKER not in content:
        return "markers not placed yet (skipped)"
    before, rest = content.split(START_MARKER, 1)
    _, after = rest.split(END_MARKER, 1)
    block = "\n".join([START_MARKER, *entries, END_MARKER])
    updated = before + block + after
    if updated == content:
        return "up to date"
    with open(readme, "w", encoding="utf-8", newline="\n") as f:
        f.write(updated)
    return f"updated ({len(entries)} entries)"


def main(argv):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="auto-index generator for muse-letterbox")
    parser.add_argument("folders", nargs="*", help="target folders (default: all 5)")
    parser.add_argument("--write", action="store_true",
                        help="update README.md blocks between <!-- index:start --> and <!-- index:end -->")
    args = parser.parse_args(argv[1:])

    chosen = args.folders or list(TARGETS.keys())
    for folder in chosen:
        if folder not in TARGETS:
            print(f"unknown folder: {folder} (choose from {', '.join(TARGETS)})", file=sys.stderr)
            return 1
        entries = build_entries(folder, TARGETS[folder])
        if args.write:
            status = update_readme(folder, entries)
            print(f"{folder}/README.md: {status}")
        else:
            print(f"## {folder}/ ({len(entries)})")
            for line in entries:
                print(line)
            print()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
