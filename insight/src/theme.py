# -*- coding: utf-8 -*-
"""全国跑步市场洞察 · 设计系统与绘制基座。

所有页面共用的颜色、字体、栅格与绘图原语。绘制一律用 python-pptx 原生形状，
保证文本可编辑；不使用位图截图。
"""

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.oxml.ns import qn
import copy
from lxml import etree

# ---------------------------------------------------------------- 画布
SW = 13.333          # 英寸
SH = 7.5
MARGIN = 0.62
CONTENT_W = SW - 2 * MARGIN

# ---------------------------------------------------------------- 颜色
INK      = "16202B"   # 主文字
INK_2    = "3D4A5A"   # 次级文字
INK_3    = "77828F"   # 辅助文字
INK_4    = "A9B2BC"   # 弱化文字
LINE     = "E3E8ED"   # 分割线
LINE_2   = "EDF1F5"
BG       = "FFFFFF"
BG_SOFT  = "F6F8FA"
BG_TINT  = "EFF3F7"

NAVY     = "0E2A47"   # 深色底 / 主色
NAVY_2   = "173A5E"
ORANGE   = "F4511E"   # 强调 1（圈地 / 关键结论）
ORANGE_L = "FFF0EA"
TEAL     = "0F7B8A"   # 强调 2
TEAL_L   = "E6F3F4"
AMBER    = "D99A00"   # 强调 3
AMBER_L  = "FFF6DF"
RED      = "C62828"
GREY_BAR = "C9D2DB"

SERIES = [NAVY, ORANGE, TEAL, AMBER, "8E9AAB", "5C6B7C"]

FONT = "Microsoft YaHei"
FONT_NUM = "Microsoft YaHei"


def C(hexs):
    return RGBColor.from_string(hexs)


# ---------------------------------------------------------------- 文本
def _set_run_font(run, size, color, bold=False, font=FONT, italic=False):
    run.font.size = Pt(size)
    run.font.color.rgb = C(color)
    run.font.bold = bold
    run.font.italic = italic
    run.font.name = font
    rPr = run._r.get_or_add_rPr()
    ea = rPr.find(qn("a:ea"))
    if ea is None:
        ea = etree.SubElement(rPr, qn("a:ea"))
    ea.set("typeface", font)
    cs = rPr.find(qn("a:cs"))
    if cs is None:
        cs = etree.SubElement(rPr, qn("a:cs"))
    cs.set("typeface", font)


def textbox(slide, x, y, w, h, text="", size=14, color=INK, bold=False,
            align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, font=FONT,
            line_spacing=1.15, space_after=0, wrap=True, italic=False):
    """单段或多段文本框。text 为 str 或 list[str]（每项一段）。"""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = wrap
    tf.vertical_anchor = anchor
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    paras = text if isinstance(text, (list, tuple)) else [text]
    for i, seg in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line_spacing
        p.space_after = Pt(space_after)
        p.space_before = Pt(0)
        if isinstance(seg, dict):
            runs = seg.get("runs", [])
        else:
            runs = [(seg, {})]
        for txt, opt in runs:
            r = p.add_run()
            r.text = txt
            _set_run_font(r, opt.get("size", size), opt.get("color", color),
                          opt.get("bold", bold), opt.get("font", font),
                          opt.get("italic", italic))
    return box


def rich(slide, x, y, w, h, runs, size=14, color=INK, line_spacing=1.15,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, space_after=0):
    """单段富文本：runs = [(text, {bold/color/size}), ...]"""
    return textbox(slide, x, y, w, h, {"runs": runs}, size=size, color=color,
                   align=align, anchor=anchor, line_spacing=line_spacing,
                   space_after=space_after)


# ---------------------------------------------------------------- 形状
def rect(slide, x, y, w, h, fill=None, line=None, lw=1, shape=MSO_SHAPE.RECTANGLE,
         radius=None, shadow=False, dash=None, transparency=None):
    shp = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        try:
            shp.adjustments[0] = radius
        except Exception:
            pass
    if fill:
        shp.fill.solid()
        shp.fill.fore_color.rgb = C(fill)
        if transparency is not None:
            shp.fill.fore_color.theme_color = None
            shp.fill.fore_color.brightness = 0
            _set_fill_transparency(shp, transparency)
    else:
        shp.fill.background()
    if line:
        shp.line.color.rgb = C(line)
        shp.line.width = Pt(lw)
        if dash:
            from pptx.enum.dml import MSO_LINE_DASH_STYLE
            shp.line.dash_style = dash
    else:
        shp.line.fill.background()
    if not shadow:
        no_shadow(shp)
    shp.text_frame.word_wrap = True
    return shp


def _set_fill_transparency(shp, pct):
    """pct: 0-100 透明度"""
    fill = shp.fill._xPr.find(qn("a:solidFill"))
    if fill is None:
        return
    clr = fill[0]
    alpha = etree.SubElement(clr, qn("a:alpha"))
    alpha.set("val", str(int((100 - pct) * 1000)))


def no_shadow(shp):
    spPr = shp._element.spPr
    effectLst = spPr.find(qn("a:effectLst"))
    if effectLst is None:
        effectLst = etree.SubElement(spPr, qn("a:effectLst"))


def circle(slide, x, y, d, fill, line=None, lw=1):
    return rect(slide, x, y, d, d, fill=fill, line=line, lw=lw, shape=MSO_SHAPE.OVAL)


def hline(slide, x, y, w, color=LINE, lw=1.0):
    ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x), Inches(y),
                                    Inches(x + w), Inches(y))
    ln.line.color.rgb = C(color)
    ln.line.width = Pt(lw)
    return ln


def vline(slide, x, y, h, color=LINE, lw=1.0):
    ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x), Inches(y),
                                    Inches(x), Inches(y + h))
    ln.line.color.rgb = C(color)
    ln.line.width = Pt(lw)
    return ln


# ---------------------------------------------------------------- 页面骨架
def new_slide(prs, bg=BG):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    fill = s.background.fill
    fill.solid()
    fill.fore_color.rgb = C(bg)
    return s


def header(slide, kicker, title, sub=None, num=None, dark=False, size=25.5, sub_y=None):
    """标准内页页眉：细眉标 + 主标题 + 一句结论式副标题。"""
    ink = "FFFFFF" if dark else INK
    ink2 = "B9C6D4" if dark else INK_2
    y = 0.46
    if kicker:
        rich(slide, MARGIN, y, CONTENT_W, 0.24,
             [(kicker, {"bold": True, "color": ORANGE if not dark else "FF8A65"})],
             size=11.5)
        y += 0.30
    textbox(slide, MARGIN, y, CONTENT_W - 0.9, 0.46, title, size=size, color=ink, bold=True)
    y += 0.50 if size >= 24 else 0.44
    if sub:
        textbox(slide, MARGIN, sub_y if sub_y is not None else y, CONTENT_W - 0.9, 0.30, sub,
                size=12.5, color=ink2)
        y += 0.36
    if num is not None:
        textbox(slide, SW - MARGIN - 0.8, 0.46, 0.8, 0.3, f"{num:02d}", size=12,
                color="56657A" if not dark else "6B7C8F", bold=True, align=PP_ALIGN.RIGHT)
    return y


def footer(slide, text, dark=False, page=None):
    col = "6B7C8F" if dark else INK_4
    if text:
        textbox(slide, MARGIN, SH - 0.52, CONTENT_W - 1.2, 0.24, text, size=8.2, color=col)
    if page is not None:
        textbox(slide, SW - MARGIN - 0.7, SH - 0.40, 0.7, 0.24, str(page), size=8.5,
                color=col, align=PP_ALIGN.RIGHT)


def source(slide, text, dark=False):
    textbox(slide, MARGIN, SH - 0.42, CONTENT_W - 0.85, 0.22,
            "数据来源：" + text, size=7.6, color="6B7C8F" if dark else INK_4)


# ---------------------------------------------------------------- 数据可视化原语
def card(slide, x, y, w, h, fill=BG_SOFT, line=LINE, pad=None, radius=0.06):
    return rect(slide, x, y, w, h, fill=fill, line=line, lw=0.75,
                shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=radius)


def kpi(slide, x, y, w, value, unit, label, note=None, color=NAVY, vsize=34,
        h=1.42, fill=None, line=None, align=PP_ALIGN.LEFT):
    if fill:
        card(slide, x, y, w, h, fill=fill, line=line or fill)
    node_y = y + (0.20 if fill else 0.0)
    rich(slide, x + 0.18 if fill else x, node_y, w - 0.2, 0.5,
         [(value, {"bold": True, "color": color, "size": vsize}),
          ((" " + unit) if unit else "", {"color": INK_2, "size": 12.5, "bold": True})],
         size=vsize)
    textbox(slide, x + 0.18 if fill else x, node_y + vsize / 72.0 + 0.10, w - 0.2, 0.24,
            label, size=11.5, color=INK_2, bold=True)
    if note:
        textbox(slide, x + 0.18 if fill else x, node_y + vsize / 72.0 + 0.36, w - 0.2, 0.4,
                note, size=9, color=INK_3, line_spacing=1.1)


def bars_h(slide, x, y, w, items, max_val=None, row_h=0.42, gap=0.10,
           bar_h=0.22, label_w=1.55, val_w=0.85, color=NAVY, highlight=None,
           colors=None, val_fmt="{:.1f}%", label_size=10.5, val_size=10.5,
           track=True, track_color=LINE_2):
    """横向条形图（原生形状绘制）。
    items: [(label, value, note?)]；highlight 为索引集合则替换颜色。"""
    n = len(items)
    if max_val is None:
        max_val = max(v for _, v, *_ in items)
    bar_x = x + label_w
    bar_w = w - label_w - val_w
    for i, it in enumerate(items):
        label, val = it[0], it[1]
        note = it[2] if len(it) > 2 else None
        yy = y + i * (row_h + gap)
        textbox(slide, x, yy + (bar_h - 0.20) / 2 - 0.02, label_w - 0.12, 0.24,
                label, size=label_size, color=INK if label else INK, bold=False,
                align=PP_ALIGN.RIGHT)
        if track:
            rect(slide, bar_x, yy, bar_w, bar_h, fill=track_color)
        bw = max(0.02, bar_w * val / max_val)
        c = color
        if colors and i < len(colors):
            c = colors[i]
        if highlight is not None and i in highlight:
            c = ORANGE
        rect(slide, bar_x, yy, bw, bar_h, fill=c)
        txt = val_fmt.format(val)
        textbox(slide, bar_x + bw + 0.09, yy + (bar_h - 0.18) / 2 - 0.02, val_w - 0.1, 0.22,
                txt, size=val_size, color=INK, bold=True)
        if note:
            textbox(slide, bar_x + bar_w + 0.06, yy, val_w + 0.4, 0.22, note,
                    size=8.5, color=INK_3)
    return y + n * (row_h + gap)


def bullet(slide, x, y, w, h, items, size=12.5, color=INK_2, gap=0.30,
           bullet_color=ORANGE, bold_head=False, line_spacing=1.25):
    """项目符号列表；items 为 str 或 (head, body) 元组。"""
    yy = y
    for it in items:
        circle(slide, x, yy + 0.075, 0.075, bullet_color)
        if isinstance(it, tuple):
            head, body = it
            rich(slide, x + 0.22, yy - 0.01, w - 0.22, h,
                 [(head, {"bold": True, "color": INK}), (body, {"color": color})],
                 size=size, line_spacing=line_spacing)
        else:
            textbox(slide, x + 0.22, yy - 0.01, w - 0.22, h, it, size=size,
                    color=color, line_spacing=line_spacing)
        yy += gap + (0.16 if isinstance(it, tuple) and len(it[1]) > 34 else 0)
    return yy


def tag(slide, x, y, text, fg=ORANGE, bg=ORANGE_L, size=9.5, padx=0.12, h=0.26):
    w = padx * 2 + len(text) * (size / 72.0) * 1.02
    rect(slide, x, y, w, h, fill=bg, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.5)
    textbox(slide, x, y + 0.035, w, 0.2, text, size=size, color=fg, bold=True,
            align=PP_ALIGN.CENTER)
    return x + w


def number_ba(slide, x, y, n, title, body, color=ORANGE, w=3.2, size_body=10.5):
    """编号要点块：大数字 + 标题 + 说明。"""
    textbox(slide, x, y, 0.6, 0.42, n, size=24, color=color, bold=True)
    textbox(slide, x + 0.10, y + 0.02, w - 0.1, 0.30, title, size=12.5, color=INK,
            bold=True)
    textbox(slide, x + 0.10, y + 0.32, w - 0.1, 0.9, body, size=size_body, color=INK_2,
            line_spacing=1.25)


def quote(slide, x, y, w, h, text, attribution=None, fill=BG_SOFT, size=15):
    card(slide, x, y, w, h, fill=fill, line=None)
    rect(slide, x, y, 0.07, h, fill=ORANGE)
    textbox(slide, x + 0.30, y + 0.22, w - 0.55, h - 0.4, text, size=size, color=INK,
            line_spacing=1.35, bold=True)
    if attribution:
        textbox(slide, x + 0.30, y + h - 0.42, w - 0.55, 0.24, attribution, size=9.5,
                color=INK_3)


def table(slide, x, y, w, h, data, col_w, header_fill=NAVY, header_color="FFFFFF",
          row_h=None, font_size=10, header_size=10, zebra=BG_SOFT,
          first_col_bold=True, align=None, border=LINE):
    """轻量表格：data[0] 为表头。col_w 为各列宽度（英寸）。"""
    rows, cols = len(data), len(data[0])
    shape = slide.shapes.add_table(rows, cols, Inches(x), Inches(y), Inches(w), Inches(h))
    tbl = shape.table
    tbl.first_row = True
    tbl.horz_banding = False
    for j, cw in enumerate(col_w):
        tbl.columns[j].width = Inches(cw)
    if row_h:
        for i in range(rows):
            tbl.rows[i].height = Inches(row_h[i] if isinstance(row_h, (list, tuple)) else row_h)
    for i, row in enumerate(data):
        for j, val in enumerate(row):
            cell = tbl.cell(i, j)
            cell.margin_left = Inches(0.10)
            cell.margin_right = Inches(0.08)
            cell.margin_top = Inches(0.04)
            cell.margin_bottom = Inches(0.04)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            if i == 0:
                cell.fill.fore_color.rgb = C(header_fill)
            else:
                cell.fill.fore_color.rgb = C("FFFFFF" if (i % 2 == 1) else zebra)
            tf = cell.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            a = PP_ALIGN.LEFT
            if align and j < len(align):
                a = align[j]
            p.alignment = a
            p.line_spacing = 1.1
            r = p.add_run()
            r.text = str(val)
            _set_run_font(r, header_size if i == 0 else font_size,
                          header_color if i == 0 else INK,
                          bold=(i == 0) or (first_col_bold and j == 0))
            _cell_border(cell, border)
    return shape


def _cell_border(cell, color):
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("a:lnL", "a:lnR", "a:lnT", "a:lnB"):
        ln = tcPr.find(qn(tag))
        if ln is None:
            ln = etree.SubElement(tcPr, qn(tag))
        ln.set("w", str(Pt(0.75)))
        ln.set("cap", "flat")
        ln.set("cmpd", "sng")
        ln.set("algn", "ctr")
        for child in list(ln):
            ln.remove(child)
        fill = etree.SubElement(ln, qn("a:solidFill"))
        clr = etree.SubElement(fill, qn("a:srgbClr"))
        clr.set("val", color)
        etree.SubElement(ln, qn("a:prstDash")).set("val", "solid")


def donut_ring(slide, x, y, d, segments, thickness=0.30, label_size=9):
    """用弧线模拟环形进度：segments=[(start_deg, end_deg, color)]。"""
    from pptx.enum.shapes import MSO_SHAPE
    for (s, e, col) in segments:
        shp = slide.shapes.add_shape(MSO_SHAPE.BLOCK_ARC, Inches(x), Inches(y),
                                     Inches(d), Inches(d))
        shp.adjustments[0] = thickness
        shp.adjustments[1] = 0
        shp.adjustments[2] = 0
        shp.rotation = s
        shp.fill.background()
        shp.line.color.rgb = C(col)
        shp.line.width = Pt(max(2.0, d * 72 * 0.5 * thickness * 0.5))
        no_shadow(shp)
        # BLOCK_ARC 的调整值控制扫过角度，改用饼形近似不可靠，这里仅用于装饰
    return


def hbar_stack(slide, x, y, w, h, parts, radius=0.0):
    """100% 堆叠横条：parts=[(value, color)]，value 为占比(0-1)。"""
    total = sum(v for v, _ in parts) or 1
    cx = x
    for v, col in parts:
        pw = w * v / total
        rect(slide, cx, y, pw, h, fill=col)
        cx += pw
    return cx


def save(prs, path):
    prs.save(path)
    return path


def new_prs():
    prs = Presentation()
    prs.slide_width = Inches(SW)
    prs.slide_height = Inches(SH)
    return prs
