#!/usr/bin/env python3
"""Build point pages for a Markdown-shell HTML that a headless browser cannot render.

Some older generated pages keep their entire text in:

    <script id="md-src" type="text/markdown">...</script>

A browser renderer can split those too, but very large math pages may exceed
available memory. This fallback splits the markdown source itself, keeps the
page's own styles and renderer scripts in shared files, and writes the same
sidecar shape used by scripts/build-knowledge-pack.mjs.

    python3 scripts/build-markdown-shell-pack.py \
      --source "../数学/圆锥曲线/圆锥曲线知识点整理.html" \
      --pack knowledge-pack

Then regenerate the manifest:

    node scripts/build-knowledge-pack.mjs --only "__none__"
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
from pathlib import Path

from lxml import html as lxml_html


def sha(value: str, length: int = 14) -> str:
    return hashlib.sha1(value.encode("utf-8")).hexdigest()[:length]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True, help="HTML file with script#md-src")
    parser.add_argument("--pack", default="knowledge-pack", help="Pack directory")
    parser.add_argument("--root", default="..", help="Review-library root containing subjects")
    return parser.parse_args()


def clean_excerpt(section: str) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", section)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[#>*`_\[\]()~$-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()[:260]


def main() -> None:
    args = parse_args()
    source = Path(args.source).resolve()
    pack = Path(args.pack).resolve()
    library_root = Path(args.root).resolve()
    relative = source.relative_to(library_root).as_posix()
    parts = relative.split("/")
    subject = parts[0]
    folder = "/".join(parts[1:-1])
    doc_id = "d-" + sha(relative, 10)

    for name in ("documents", "points", "styles", "dynamic"):
        (pack / name).mkdir(parents=True, exist_ok=True)

    raw = source.read_text(errors="ignore")
    tree = lxml_html.fromstring(raw)
    styles = "\n".join(node.text_content() or "" for node in tree.xpath("//head/style"))
    scripts = [
        node.text_content() or ""
        for node in tree.xpath("//script")
        if node.get("id") != "md-src" and (node.text_content() or "").strip()
    ]
    md_nodes = tree.xpath('//script[@id="md-src"]')
    if not md_nodes:
        raise SystemExit("No script#md-src found.")
    markdown = re.sub(r"^<!--[\s\S]*?-->\s*", "", md_nodes[0].text_content() or "")

    lines = markdown.splitlines()
    headings: list[dict] = []
    in_fence = False
    fence = ""
    for index, line in enumerate(lines):
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            marker = stripped[:3]
            if not in_fence:
                in_fence, fence = True, marker
            elif stripped.startswith(fence):
                in_fence, fence = False, ""
            continue
        if in_fence:
            continue
        match = re.match(r"^(#{1,4})\s+(.+?)\s*#*$", line)
        if match:
            headings.append({
                "index": index,
                "level": len(match.group(1)),
                "title": match.group(2).strip(),
            })

    for pos, heading in enumerate(headings):
        heading["end"] = headings[pos + 1]["index"] if pos + 1 < len(headings) else len(lines)
        following = headings[pos + 1] if pos + 1 < len(headings) else None
        heading["leaf"] = following is None or following["level"] <= heading["level"]

    skip_first = bool(
        headings
        and headings[0]["level"] == 1
        and not headings[0]["leaf"]
        and sum(1 for item in headings if item["level"] == 1) == 1
    )

    stack: list[dict] = []
    points: list[dict] = []
    order = 0
    for pos, heading in enumerate(headings):
        if skip_first and pos == 0:
            continue
        while stack and stack[-1]["level"] >= heading["level"]:
            stack.pop()
        if not heading["leaf"]:
            stack.append(heading)
            continue

        section = "\n".join(lines[heading["index"]:heading["end"]]).strip()
        point_id = "p-" + sha(f'{relative}#{heading["index"]}:{heading["title"]}')
        point_file = f"points/{point_id}.html"
        title = html.escape(heading["title"])
        page = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="../styles/{doc_id}.css">
</head>
<body>
<nav id="toc"><ul></ul></nav>
<article id="content"></article>
<script id="md-src" type="text/markdown">{section}</script>
<script src="../dynamic/{doc_id}.js"></script>
</body>
</html>
"""
        (pack / point_file).write_text(page, encoding="utf-8")
        points.append({
            "id": point_id,
            "title": heading["title"],
            "level": heading["level"],
            "order": order,
            "file": point_file,
            "headingPath": [item["title"] for item in stack],
            "excerpt": clean_excerpt(section),
        })
        order += 1

    overrides = """
html,body{margin:0!important;padding:0!important;min-height:100%;overflow-x:hidden!important;background:#FAF7F0!important}
#toc{display:none!important}
body{padding-left:0!important}
article{max-width:1000px!important;margin:0 auto!important;padding:30px clamp(16px,4vw,44px) 72px!important;box-sizing:border-box}
article img,article svg,article table,article iframe{max-width:100%}
"""
    (pack / "styles" / f"{doc_id}.css").write_text(styles + "\n" + overrides, encoding="utf-8")
    (pack / "dynamic" / f"{doc_id}.js").write_text("\n;\n".join(scripts), encoding="utf-8")
    document = {
        "id": doc_id,
        "source": relative,
        "fileName": source.name,
        "title": source.stem,
        "pageTitle": source.stem,
        "subject": subject,
        "folderPath": folder,
        "sourceModified": source.stat().st_mtime * 1000,
        "css": f"styles/{doc_id}.css",
        "points": points,
    }
    (pack / "documents" / f"{doc_id}.json").write_text(
        json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"{relative}: {len(points)} points -> {doc_id}")


if __name__ == "__main__":
    main()
