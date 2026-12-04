#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""render_html.py —— Markdown → HTML → PDF（出版级版式，WeasyPrint 后端）

与 render.py（reportlab / pdfkit.py）互为备份：
  · render.py  → 稳，字段级控制强，表格结构检查齐；
  · render_html.py → 美，长文可读性好，目录页码自动、五档徽章、诗赞、提示框现成。

用法
----
    python3 scripts/render_html.py 报告.md -o 报告.pdf \
        --title "命理推演录" --sub "男命 · 某时" \
        --meta "四　柱=…" --meta "大　运=…" \
        --ghost 丁 --toc

支持的 Markdown 子集（够写满一份命理报告）
------------------------------------------
  # / ## / ### / ####   标题（## 生成 h2.sec，参与目录）
  | a | b |             三线表（第二行为 |---| 分隔行）
  - / * / 1.            无序、有序列表
  > 引文                生成 blockquote（提示框请写原始 HTML <div class="note">）
  ---                   分隔线（= 强制分页 newpage）
  行内 **粗** *斜* `码`
  原始 HTML             以 < 开头的行原样输出，直到空行（可写 <table class="pillar">、<div class="verse"> 等）

依赖：weasyprint（建议 52.x；见 references/html-report.md 的版本坑）
"""

import argparse
import html
import os
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
SKILL = HERE.parent
CSS_PATH = SKILL / "assets" / "report.css"

# 字体候选：按序取第一个存在的。缺则退回系统无衬线，不阻断出稿。
FONT_CANDIDATES = {
    "Serif": [
        "/usr/share/fonts/opentype/source-han-cjk/SourceHanSerifSC-Regular.otf",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/truetype/arphic/uming.ttc",
        "C:/Windows/Fonts/simsun.ttc",
        "/System/Library/Fonts/Supplemental/Songti.ttc",
    ],
    "SerifBold": [
        "/usr/share/fonts/opentype/source-han-cjk/SourceHanSerifSC-Medium.otf",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
        "C:/Windows/Fonts/simhei.ttf",
    ],
    "Sans": [
        "/usr/share/fonts/opentype/source-han-cjk/SourceHanSansSC-Regular.otf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
        "C:/Windows/Fonts/msyh.ttc",
        "/System/Library/Fonts/Supplemental/PingFang.ttc",
    ],
    "SansBold": [
        "/usr/share/fonts/opentype/source-han-cjk/SourceHanSansSC-Medium.otf",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "C:/Windows/Fonts/msyhbd.ttc",
    ],
    "Kai": [
        "/usr/share/fonts/truetype/kaiti/KaiTi.ttf",
        "/usr/share/fonts/wps-office/FZKTK.TTF",
        "C:/Windows/Fonts/simkai.ttf",
        "/System/Library/Fonts/Supplemental/Kaiti.ttc",
    ],
}


def pick(paths):
    for p in paths:
        if os.path.exists(p):
            return p
    return None


def font_face_css():
    """把找到的字体写成 @font-face；缺的字体只发出警告，不阻断。"""
    rules = []

    def add(family, path, weight):
        if path:
            rules.append("@font-face{font-family:'%s';src:url('%s');font-weight:%s;}"
                         % (family, pathlib.Path(path).as_uri(), weight))

    serif, serif_b = pick(FONT_CANDIDATES["Serif"]), pick(FONT_CANDIDATES["SerifBold"])
    sans, sans_b = pick(FONT_CANDIDATES["Sans"]), pick(FONT_CANDIDATES["SansBold"])
    kai = pick(FONT_CANDIDATES["Kai"])

    add("Serif", serif, 400)
    add("Serif", serif_b or serif, 600)
    add("Sans", sans, 400)
    add("Sans", sans_b or sans, 600)
    add("Kai", kai or serif, 400)

    if not serif:
        sys.stderr.write("[warn] 未找到中文宋体，正文将退回系统字体，可能缺字。\n")
    if not kai:
        sys.stderr.write("[warn] 未找到楷体，导语/诗赞改由宋体承担（观感略降）。\n")
    return "\n".join(rules)


# ---------------------------------------------------------------- inline
def inline(text):
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)", r"<i>\1</i>", text)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return text


def split_row(line):
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [c.strip() for c in line.split("|")]


def is_sep(line):
    return bool(re.fullmatch(r"\s*\|?[\s:|-]{3,}\|?\s*", line)) and "-" in line


# ---------------------------------------------------------------- blocks
def md_to_body(md):
    lines = md.splitlines()
    out, i, n = [], 0, len(lines)
    headings = []          # (id, no, title, en, sub)

    while i < n:
        raw = lines[i]
        line = raw.rstrip()
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # 原始 HTML 块：连续以 < 开头的行，直到空行
        if stripped.startswith("<"):
            block = []
            while i < n and lines[i].strip() and lines[i].strip().startswith("<"):
                block.append(lines[i].rstrip())
                i += 1
            out.append("\n".join(block))
            continue

        # 分隔线 → 分页
        if re.fullmatch(r"-{3,}", stripped):
            out.append('<div class="newpage"></div>')
            i += 1
            continue

        # 标题
        m = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if m:
            level, txt = len(m.group(1)), m.group(2).strip()
            if level == 1:
                out.append('<h1 style="font-family:\'Serif\';font-size:20pt;letter-spacing:.3em;'
                           'margin:0 0 4mm 0">%s</h1>' % inline(txt))
            elif level == 2:
                # "## 壹 起盘" → no=壹 title=起盘；允许 "## 壹 起盘 :: CASTING"
                en = ""
                if "::" in txt:
                    txt, en = [x.strip() for x in txt.split("::", 1)]
                mm = re.match(r"^([壹贰叁肆伍陆柒捌玖拾零]+)\s+(.*)$", txt)
                no, title = (mm.group(1), mm.group(2)) if mm else ("", txt)
                sid = "s%d" % (len(headings) + 1)
                headings.append((sid, no, title, en, ""))
                out.append('<h2 class="sec" id="%s"><span class="no">%s</span>%s'
                           '<span class="en">%s</span></h2>' % (sid, no, title, en))
            else:
                out.append("<h%d>%s</h%d>" % (level, inline(txt), level))
            i += 1
            continue

        # 表格
        if stripped.startswith("|"):
            tbl = []
            while i < n and lines[i].strip().startswith("|"):
                tbl.append(lines[i])
                i += 1
            head = split_row(tbl[0])
            has_head = len(tbl) > 1 and is_sep(tbl[1])
            rows = tbl[2:] if has_head else tbl
            parts = ['<table><thead><tr>']
            parts += ["<th>%s</th>" % inline(c) for c in head]
            parts.append("</tr></thead><tbody>")
            for r in rows:
                cells = split_row(r)
                if all(not c for c in cells):
                    continue
                cells += [""] * (len(head) - len(cells))
                parts.append("<tr>" + "".join("<td>%s</td>" % inline(c) for c in cells[:len(head)]) + "</tr>")
            parts.append("</tbody></table>")
            out.append("".join(parts))
            continue

        # 列表
        if re.match(r"^\s*([-*]|\d+\.)\s+", line):
            ordered = bool(re.match(r"^\s*\d+\.\s+", line))
            tag = "ol" if ordered else "ul"
            items = []
            while i < n and re.match(r"^\s*([-*]|\d+\.)\s+", lines[i]):
                items.append(re.sub(r"^\s*([-*]|\d+\.)\s+", "", lines[i]).strip())
                i += 1
            out.append("<%s>%s</%s>" % (tag, "".join("<li>%s</li>" % inline(t) for t in items), tag))
            continue

        # 引文
        if stripped.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip()[1:].strip())
                i += 1
            out.append("<blockquote>%s</blockquote>" % inline(" ".join(buf)))
            continue

        # 段落（吃到空行为止）
        buf = []
        while i < n and lines[i].strip() and not lines[i].strip().startswith(("<", "|", ">", "#")):
            buf.append(lines[i].strip())
            i += 1
        para = inline("".join(buf))
        cls = ' class="lead"' if len(buf) == 1 and len(para) < 200 and buf[0].startswith("〔导〕") else ""
        if cls:
            para = para.replace("〔导〕", "")
        out.append("<p%s>%s</p>" % (cls, para))

    return "\n".join(out), headings


def build_toc(headings, tip):
    if not headings:
        return ""
    parts = ['<div class="tocwrap"><h1>目　录</h1>',
             '<div class="tip">%s</div><table class="toc"><tbody>' % (tip or "")]
    for sid, no, title, en, _ in headings:
        parts.append('<tr><td class="n">%s</td><td><a href="#%s">%s</a></td>'
                     '<td class="p"><a href="#%s"></a></td></tr>' % (no, sid, title, sid))
        if en:
            parts.append('<tr class="sub"><td colspan="3">%s</td></tr>' % en)
    parts.append("</tbody></table></div>")
    return "".join(parts)


def build_cover(args):
    if not args.title:
        return ""
    meta = "".join("%s &nbsp;<b>%s</b><br/>\n" % (k, v) for k, v in args.meta)
    ghost = '<div class="ghost">%s</div>' % args.ghost if args.ghost else ""
    seal = ('<div class="seal">%s</div>' % args.seal.replace("|", "<br/>")) if args.seal else ""
    return """<div class="cover">
  %s
  <div class="rule"></div>
  <h1 style="font-family:'Serif';font-size:31pt">%s</h1>
  <div class="sub">%s</div>
  <div class="meta">%s</div>
  %s
</div>""" % (ghost, args.title.replace("|", "<br/>"), args.sub or "", meta, seal)


def main():
    ap = argparse.ArgumentParser(description="Markdown → HTML → PDF（出版级版式）")
    ap.add_argument("src", help="Markdown 源文件")
    ap.add_argument("-o", "--out", help="输出 PDF（默认同名）")
    ap.add_argument("--title", help="封面主标题；用 | 分行")
    ap.add_argument("--sub", help="封面副题")
    ap.add_argument("--meta", action="append", default=[], help="封面信息行，格式 键=值，可重复")
    ap.add_argument("--ghost", help="封面背景大字（如日干一字）")
    ap.add_argument("--seal", help='封底印章文字，用 | 分行，如 "命理|推演"')
    ap.add_argument("--toc", action="store_true", help="生成目录（页码自动）")
    ap.add_argument("--toc-tip", default="", help="目录页副题一行")
    ap.add_argument("--hl", help="页眉左（默认取封面主标题首行）")
    ap.add_argument("--hr", help="页眉右（如年份区间、版本）")
    ap.add_argument("--css", help="覆盖默认 assets/report.css")
    ap.add_argument("--keep-html", help="另存中间 HTML 的路径（排错用）")
    args = ap.parse_args()

    src = pathlib.Path(args.src)
    if not src.exists():
        sys.exit("找不到源文件：%s" % src)
    out = pathlib.Path(args.out or src.with_suffix(".pdf"))

    metas = []
    for m in args.meta:
        if "=" in m:
            k, v = m.split("=", 1)
            metas.append((k, v))
    args.meta = metas

    body, headings = md_to_body(src.read_text(encoding="utf-8"))
    css_file = pathlib.Path(args.css) if args.css else CSS_PATH
    css = css_file.read_text(encoding="utf-8") if css_file.exists() else ""
    css = font_face_css() + "\n" + css

    hl = args.hl if args.hl is not None else (args.title or "").split("|")[0]
    hr = args.hr or ""
    page_rule = ('@page{@top-left{content:"%s";font-family:\'Sans\';font-size:7.5pt;color:#9A8E7E;'
                 'letter-spacing:.06em}@top-right{content:"%s";font-family:\'Sans\';font-size:7.5pt;'
                 'color:#9A8E7E;letter-spacing:.06em}}' % (hl, hr)) if (hl or hr) else ""
    css = css + "\n" + page_rule

    doc = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<title>%s</title><style>%s</style></head><body>
%s
%s
<div>%s</div>
</body></html>""" % (html.escape(args.title or src.stem), css,
                     build_cover(args),
                     build_toc(headings, args.toc_tip) if args.toc else "",
                     body)

    if args.keep_html:
        pathlib.Path(args.keep_html).write_text(doc, encoding="utf-8")

    try:
        from weasyprint import HTML
    except Exception as e:                                    # noqa: BLE001
        sys.exit("需要 weasyprint：pip install 'weasyprint==52.5'（见 references/html-report.md）\n%s" % e)

    try:
        HTML(string=doc, base_url=str(src.parent)).write_pdf(str(out))
    except AttributeError as e:
        if "round_glyph" in str(e) or "pango" in str(e).lower():
            sys.exit("WeasyPrint 与系统 pango 版本不兼容（典型：weasyprint 60+ 配 pango 1.42）。\n"
                     "解法：python3 -m venv /tmp/wpenv && /tmp/wpenv/bin/pip install weasyprint==52.5\n"
                     "     /tmp/wpenv/bin/python scripts/render_html.py ...\n原始错误：%s" % e)
        raise

    print("PDF →", out, "（%.1f KB，%d 章）" % (out.stat().st_size / 1024, len(headings)))


if __name__ == "__main__":
    main()
