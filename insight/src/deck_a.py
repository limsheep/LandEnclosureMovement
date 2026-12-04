# -*- coding: utf-8 -*-
"""第 1–6 页：封面、摘要、口径、赛事经济、用户结构、消费真相。"""

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import *   # noqa
from theme import no_shadow, _set_fill_transparency
import data as D


# ============================================================ 01 封面
def s01(prs):
    s = new_slide(prs, NAVY)
    # 背景装饰：等高线示意（同心圆环）
    for i, (x, y, d, c) in enumerate([
        (8.55, -1.55, 6.4, "1B3D60"), (9.45, -0.75, 4.7, "20456B"),
        (10.25, -0.05, 3.1, "25507A")]):
        shp = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
        shp.fill.background()
        shp.line.color.rgb = C(c)
        shp.line.width = Pt(1.1)
        no_shadow(shp)

    textbox(s, MARGIN, 0.80, 6.0, 0.28, "商业洞察  /  全国跑步市场（用户篇）", size=11.5,
            color="8FA6BE", bold=True)
    rect(s, MARGIN, 1.28, 0.72, 0.055, fill=ORANGE)

    textbox(s, MARGIN, 1.62, 8.4, 1.5, "谁在跑，为什么跑，", size=43, color="FFFFFF", bold=True,
            line_spacing=1.16)
    textbox(s, MARGIN, 2.52, 8.4, 1.5, "为“留下什么”付费", size=43, color="FFFFFF", bold=True,
            line_spacing=1.16)

    textbox(s, MARGIN, 3.72, 7.6, 0.9,
            "全国跑步市场用户洞察：结构、动机与付费机会", size=16.5,
            color="C4D2E0", line_spacing=1.3)

    hline(s, MARGIN, 4.62, 5.6, color="2E5478", lw=1)

    # 三个封面数字
    head = [("1.18–1.39", "亿", "每周跑≥3次的经常跑步人口"),
            ("43.1", "%", "参赛跑者中跑龄不足 3 年的新人"),
            ("14,403", "元", "参赛跑者人均年消费（25年）")]
    x = MARGIN
    for val, unit, lab in head:
        rich(s, x, 4.92, 2.7, 0.46,
             [(val, {"bold": True, "color": "FFFFFF", "size": 27}),
              (unit, {"color": "FFB59E", "size": 12, "bold": True})], size=27)
        textbox(s, x, 5.46, 2.52, 0.5, lab, size=9.5, color="9FB3C8", line_spacing=1.2)
        x += 2.62

    textbox(s, MARGIN, SH - 0.78, 8.0, 0.26,
            "研究对象：中国跑步市场消费者  ·  视角：为「圈地运动」类跑步 / 领地产品做人群机会判断",
            size=9, color="7E93A8")
    textbox(s, SW - MARGIN - 2.4, SH - 0.78, 2.4, 0.26, "2026.12  ·  内部评审稿 v1.0", size=9,
            color="7E93A8", align=PP_ALIGN.RIGHT)
    return s


# ============================================================ 02 执行摘要
def s02(prs, page):
    s = new_slide(prs)
    header(s, "EXECUTIVE SUMMARY", "先把结论摆出来：跑步市场不缺用户，缺的是“留下”的理由",
           "全国跑步市场的基本盘仍在扩张，但工具型产品的用户正在流失。机会不在“记录得更准”，而在“把跑步变成可留存、可炫耀、可付费的资产”。", page)

    y0 = 1.78
    # 左侧：六条判断
    left_w = 7.45
    judgments = [
        ("01", "要赢的是“泛跑者”，不是精英跑者",
         "经常跑步人口 1.18–1.39 亿，但认证赛事完赛人数仅 135.7 万——真正值得争夺的是 1.2 亿人的日常跑步，而非 450 万人次的参赛生意。"),
        ("02", "新人占近一半，前 18 个月决定生死",
         "参赛跑者中 43.1% 跑龄不足 3 年。新人进入快、退出也快，产品必须在第一个月给出“属于我”的东西，否则第 3 个月就流失。"),
        ("03", "付费的是“留下”和“表达”，不是“更快”",
         "跑者愿意为参赛、装备、异地体验付钱（人均 1.44 万元），但工具订阅天花板极低：Keep 会员渗透率 12.6%，ARPPU 仅 6.3 元/月。"),
        ("04", "间接消费（吃住行游购娱）首次接近一半",
         "占参赛者总消费 47.8%，增速远超装备。说明跑步的价值正从“装备”转向“经历”，而经历天然需要被完整归档。"),
        ("05", "国内还没有“领地即身份”的跑步产品",
         "Keep / 咕咚 / 悦跑圈解决记录与社区，KYRO / Runiverse 等海外产品只做领地玩法——中间“领地 + 档案 + 表达”的形态仍空白。"),
        ("06", "领地机制能降低冷启动，撑不起长期留存",
         "海外圈地类产品普遍“新奇感消退即流失”。领地必须叠加资产层（编年史、命名、年册）才能从玩法变成习惯。"),
    ]
    yy = y0
    for n, head, body in judgments:
        textbox(s, MARGIN, yy, 0.52, 0.34, n, size=13.5, color=ORANGE, bold=True)
        textbox(s, MARGIN + 0.46, yy - 0.01, left_w - 0.46, 0.26, head, size=12.5, color=INK, bold=True)
        textbox(s, MARGIN + 0.46, yy + 0.27, left_w - 0.46, 0.56, body, size=9.8, color=INK_2,
                line_spacing=1.22)
        yy += 0.755

    # 右侧：关键数字面板
    px, pw = 8.55, 4.16
    rect(s, px, y0 - 0.08, pw, 4.90, fill=BG_SOFT, line=LINE, lw=0.75)
    textbox(s, px + 0.26, y0 + 0.10, pw - 0.5, 0.24, "四个必须记住的数字", size=10.5, color=INK_3,
            bold=True)
    kpis = [("1.18–1.39 亿", "经常跑步人口（每周≥3次）", "五年净增逾 4,400 万，占全国人口不足 10%"),
            ("43.1%", "跑龄不足 3 年的新人占比", "路跑仍在破圈，但新人留存是最大漏点"),
            ("12.6%", "Keep 会员渗透率（2025）", "工具付费的现实上限；月活同比 −27.2%"),
            ("96 亿", "参赛者间接消费规模（元）", "占总消费 47.8%，同比增速远超装备")]
    yy = y0 + 0.42
    for v, lab, note in kpis:
        textbox(s, px + 0.26, yy, pw - 0.5, 0.34, v, size=20, color=NAVY, bold=True)
        textbox(s, px + 0.26, yy + 0.34, pw - 0.5, 0.24, lab, size=9.8, color=INK_2, bold=True)
        textbox(s, px + 0.26, yy + 0.57, pw - 0.5, 0.24, note, size=8.4, color=INK_3)
        yy += 0.98
        if yy < y0 + 4.42:
            hline(s, px + 0.26, yy - 0.16, pw - 0.52, color=LINE, lw=0.6)

    # 底部结论条
    rect(s, MARGIN, 6.40, CONTENT_W, 0.58, fill=ORANGE_L, line=None)
    rect(s, MARGIN, 6.40, 0.06, 0.58, fill=ORANGE)
    rich(s, MARGIN + 0.24, 6.54, CONTENT_W - 0.4, 0.30,
         [("一句话结论：", {"bold": True, "color": ORANGE, "size": 12}),
          ("把“一块地”变成“一本册子”，是从工具走向资产、从留存走向付费的唯一路径。",
           {"color": INK, "size": 12, "bold": True})], size=12)

    source(s, "中国田协《2025中国路跑消费报告》；QuestMobile 2025.07；Keep 2025 年报")
    footer(s, "", page=page)
    return s


# ============================================================ 03 口径
def s03(prs, page):
    s = new_slide(prs)
    header(s, "MARKET DEFINITION", "先纠正一个最常见的误读： “5 亿跑者”不是你的市场",
           "跑步人群有三个完全不同的口径。产品定位决定了你该盯哪一层——用“参赛者”估算盘子会高估付费人群，用“5 亿”估算会低估付费意愿。", page)

    y = 1.92
    # 漏斗（三段横条）
    funnel = [
        ("跑步用户", "≈ 5 亿人", "含偶尔跑、走路、穿搭场景的泛运动人群", "相当于全国人口的 1/3", "E3EAF1", "8FA6BE", "5A6E82"),
        ("经常跑步人口", "1.18–1.39 亿人", "每周跑步 ≥ 3 次，有稳定习惯与装备诉求", "占全国人口不足 10%，五年净增 4,400 万+", TEAL, TEAL_L, "FFFFFF"),
        ("赛事参赛者", "≈ 450 万人次 / 年", "全马 124.4 万 + 半马 329.69 万人次", "认证赛事完赛人数仅 135.7 万", "DCE7EC", "A9C3CC", "4A5E68"),
    ]
    widths = [9.35, 7.75, 6.15]
    for i, (name, val, desc, note, fillc, linec, txtc) in enumerate(funnel):
        x = MARGIN + (9.35 - widths[i]) / 2
        h = 1.12
        rect(s, x, y, widths[i], h, fill=fillc, line=linec, lw=0.75)
        dark = txtc == "FFFFFF"
        textbox(s, x + 0.30, y + 0.17, 2.30, 0.26, name, size=10.5,
                color="DCEEF1" if dark else INK_3, bold=True)
        textbox(s, x + 0.30, y + 0.44, 3.1, 0.42, val, size=21,
                color="FFFFFF" if dark else INK, bold=True)
        textbox(s, x + 3.45, y + 0.28, widths[i] - 3.65, 0.26, desc, size=9.8,
                color="EAF6F7" if dark else INK_2)
        textbox(s, x + 3.45, y + 0.58, widths[i] - 3.65, 0.26, note, size=8.8,
                color="CFE7EA" if dark else INK_3)
        # 层级编号
        circle(s, x - 0.16, y + h / 2 - 0.13, 0.26, NAVY if dark else "B7C4D1")
        textbox(s, x - 0.16, y + h / 2 - 0.10, 0.26, 0.2, str(i + 1), size=8.5, color="FFFFFF",
                bold=True, align=PP_ALIGN.CENTER)
        y += h + 0.16
        if i < 2:
            textbox(s, MARGIN + 4.55, y - 0.17, 0.4, 0.2, "▾", size=9, color=INK_4,
                    align=PP_ALIGN.CENTER)

    # 三张结论卡
    cy = 5.42
    cards = [
        ("盯住第 2 层", "1.2 亿经常跑步人口才是主战场：有习惯、有装备、有表达欲，且远大于参赛人群。", TEAL),
        ("警惕第 1 层", "5 亿是“参与过跑步”的宽口径，付费意愿极低，只能作为品牌曝光与破圈入口。", "8FA6BE"),
        ("借势第 3 层", "450 万参赛者是高质量种子用户：消费能力强、内容产出多，是冷启动的口碑源。", ORANGE),
    ]
    cx = MARGIN
    for title, body, col in cards:
        w = 3.86
        rect(s, cx, cy, w, 0.96, fill=BG_SOFT, line=LINE, lw=0.75)
        rect(s, cx, cy, 0.05, 0.96, fill=col)
        textbox(s, cx + 0.20, cy + 0.12, w - 0.34, 0.24, title, size=11,
                color=col if col != "8FA6BE" else INK_2, bold=True)
        textbox(s, cx + 0.20, cy + 0.36, w - 0.34, 0.54, body, size=9.2, color=INK_2,
                line_spacing=1.2)
        cx += 4.03

    source(s, "淘宝天猫运动户外《2025跑步圈层人群洞察报告》；行业机构对经常跑步人口的推算（非官方统计）；中国田协《2025中国马拉松赛事蓝皮书》")
    footer(s, "", page=page)
    return s


# ============================================================ 04 赛事经济
def s04(prs, page):
    s = new_slide(prs)
    header(s, "DEMAND SIDE", "赛事在“减量提质”：场次降了，但每场的吸引力和消费都在涨",
           "2025 年路跑赛事从 749 场回调到 627 场，单场参赛人次连续三年上升；报名热度与中签率形成极端反差——跑步正在变成一种“稀缺体验”。", page)

    y = 1.92
    # 左：三个 KPI
    kpis = [("627", "场", "2025 年路跑赛事（2024：749 场）", INK_2),
            ("454.09", "万人次", "全马 + 半马参赛人次", NAVY),
            ("200", "亿元", "认证赛事参赛者消费规模（约）", ORANGE)]
    yy = y
    for v, u, lab, col in kpis:
        textbox(s, MARGIN, yy, 1.7, 0.48, v, size=25, color=col, bold=True)
        textbox(s, MARGIN + 1.28, yy + 0.22, 0.6, 0.22, u, size=9, color=INK_3, bold=True)
        textbox(s, MARGIN, yy + 0.50, 3.0, 0.26, lab, size=9.5, color=INK_2)
        yy += 0.92

    # 消费规模 CAGR
    rect(s, MARGIN, 4.72, 3.55, 1.36, fill=BG_SOFT, line=LINE, lw=0.75)
    textbox(s, MARGIN + 0.20, 4.86, 3.1, 0.22, "参赛者消费规模（亿元）", size=9, color=INK_3, bold=True)
    textbox(s, MARGIN + 0.20, 5.10, 1.9, 0.40, "133 → 200", size=18, color=NAVY, bold=True)
    textbox(s, MARGIN + 0.20, 5.54, 3.15, 0.42,
            "2023→2025 复合年均增速 22.63%；间接消费增速达 38.56%", size=8.6, color=INK_2,
            line_spacing=1.2)

    # 右：中签率对比（横向条）
    bx, bw = 4.55, 8.12
    textbox(s, bx, y - 0.02, bw, 0.26, "头部赛事报名人数 vs 中签率：需求远大于供给", size=11, color=INK, bold=True)

    rows = [
        ("上海马拉松", 35.66, "万人预报名", 7.2, "全马中签率 7.2%"),
        ("无锡马拉松", 42.94, "万人报名", 6.0, "全马 6.0% / 半马 3.26%"),
        ("南京马拉松", 17.88, "万人抽签池", 12.81, "综合中签率 12.81%"),
    ]
    yy = y + 0.42
    maxapp = 42.94
    barw = 4.82
    for name, app, unit, hit, note in rows:
        textbox(s, bx, yy + 0.02, 1.30, 0.24, name, size=10, color=INK, bold=True)
        w1 = barw * app / maxapp
        rect(s, bx + 1.34, yy, barw, 0.30, fill=LINE_2)
        rect(s, bx + 1.34, yy, w1, 0.30, fill="C3D0DC")
        if app > 25:
            textbox(s, bx + 5.28, yy + 0.045, 0.64, 0.22,
                    f"{app:.2f}", size=9.0, color=INK, bold=True, align=PP_ALIGN.RIGHT)
        else:
            textbox(s, bx + 1.34 + w1 + 0.06, yy + 0.045, 0.70, 0.22,
                    f"{app:.2f}", size=9.0, color=INK_2, bold=True)
        # 中签率标签
        tagx = bx + 6.02
        rect(s, tagx, yy + 0.01, 0.62, 0.28, fill=ORANGE_L)
        textbox(s, tagx, yy + 0.055, 0.62, 0.22, f"{hit}%", size=9.0, color=ORANGE, bold=True,
                align=PP_ALIGN.CENTER)
        textbox(s, bx + 1.34, yy + 0.34, barw + 0.4, 0.22,
                f"{app:.2f} {unit} · {note}", size=8.2, color=INK_3)
        yy += 0.86

    # 底部洞察条
    rect(s, bx, 5.52, bw, 0.94, fill=NAVY)
    textbox(s, bx + 0.24, 5.64, 1.5, 0.22, "对产品的含义", size=9, color="8FA6BE", bold=True)
    textbox(s, bx + 0.24, 5.84, bw - 0.45, 0.50,
            "赛事是跑步需求的“峰值”，但一年只有几次。产品要承接的是峰值之外的那 350 多天——把“想跑”的冲动，变成每天可完成的小目标。",
            size=10.5, color="E8EFF6", line_spacing=1.25)

    source(s, "中国田协《2025中国马拉松赛事蓝皮书》；《2025中国路跑消费报告》；上海马拉松 / 无锡马拉松 / 南京马拉松官方报名数据（2025–2026）")
    footer(s, "", page=page)
    return s


# ============================================================ 05 用户结构
def s05(prs, page):
    s = new_slide(prs)
    header(s, "WHO RUNS", "四个数字改写“跑者画像”：40+ 是主力，新人近半，女性被低估",
           "路跑已经不是年轻人的运动。年龄重心上移、新人大量涌入、女性高度稀缺但消费力更强——这决定了产品不能只服务“PB 追求者”。", page)

    y = 1.88
    panel_w = 2.95
    gap = 0.17
    panels = [
        ("年龄结构", "40–49 岁占 33.2%", "50 岁及以上合计 23.3%",
         [("40–49岁", 33.2), ("50岁及以上", 23.3), ("其他年龄段", 43.5)],
         "主力人群比想象中“年长” 10 岁", NAVY),
        ("跑龄结构", "43.1% 跑龄<3 年", "10 年以上资深跑者仍在少数",
         [("跑龄<3年", 43.1), ("3–10年", 40.0), ("10年以上", 16.9)],
         "近一半是“新入场者”", ORANGE),
        ("性别结构", "男性 85.3%", "女性仅 14.7%，但人均消费高 1,788 元",
         [("男性", 85.3), ("女性", 14.7)],
         "最低渗透、最高客单", TEAL),
        ("地域结构", "华东 29.9%", "一线+二线合计约 59%",
         [("华东", 29.9), ("其他区域", 70.1)],
         "高线城市仍是基本盘", AMBER),
    ]
    x = MARGIN
    for title, big, sub, bars, insight, col in panels:
        rect(s, x, y, panel_w, 3.72, fill=BG, line=LINE, lw=0.75)
        rect(s, x, y, panel_w, 0.055, fill=col)
        textbox(s, x + 0.18, y + 0.18, panel_w - 0.36, 0.24, title, size=10, color=INK_3, bold=True)
        textbox(s, x + 0.18, y + 0.46, panel_w - 0.36, 0.62, big, size=15.5, color=INK, bold=True,
                line_spacing=1.15)
        textbox(s, x + 0.18, y + 1.06, panel_w - 0.36, 0.40, sub, size=8.8, color=INK_3,
                line_spacing=1.2)
        by = y + 1.62
        maxv = max(v for _, v in bars)
        for lab, v in bars:
            textbox(s, x + 0.18, by, 0.92, 0.2, lab, size=8.2, color=INK_2)
            rect(s, x + 1.10, by + 0.015, panel_w - 1.62, 0.16, fill=LINE_2)
            rect(s, x + 1.10, by + 0.015, (panel_w - 1.62) * v / maxv, 0.16, fill=col)
            textbox(s, x + 1.10 + (panel_w - 1.62) * v / maxv + 0.07, by - 0.005, 0.55, 0.2,
                    f"{v}%", size=8.2, color=INK, bold=True)
            by += 0.36
        rect(s, x + 0.18, y + 2.86, panel_w - 0.36, 0.62, fill=BG_SOFT)
        textbox(s, x + 0.30, y + 2.96, panel_w - 0.56, 0.44, insight, size=9.4,
                color=col if col != AMBER else "9A6C00", bold=True, line_spacing=1.2)
        x += panel_w + gap

    # 底部三条注解
    notes = [
        ("中年主力", "40 岁及以上跑者占比过半，他们有预算、有时间、有健康焦虑，是“为体验付费”的核心。"),
        ("新人漏斗", "新人多意味着拉新成本低、教育成本高；谁能在前 90 天建立习惯，谁就拿到未来 3 年的用户。"),
        ("女性缺口", "14.7% 的占比意味着巨大的增量空间；女性服饰支出高出男性 30%，但需要不同的产品语言。"),
    ]
    nx = MARGIN
    for i, (h, b) in enumerate(notes):
        textbox(s, nx, 5.74, 3.9, 0.24, h, size=10, color=INK, bold=True)
        textbox(s, nx, 6.00, 3.9, 0.56, b, size=8.8, color=INK_2, line_spacing=1.22)
        nx += 4.03

    source(s, "中国田协《2025中国路跑消费报告》（样本 13,150 份）；跑龄与性别结构为参赛者口径；「3–10 年 / 10 年以上」为按报告倍数关系反推的估算值")
    footer(s, "", page=page)
    return s


# ============================================================ 06 消费真相
def s06(prs, page):
    s = new_slide(prs)
    header(s, "SPENDING", "钱花在哪：装备变理性，体验变昂贵；三类人比平均更能花",
           "人均 14,403 元的构成正在迁移——直接消费（装备）下降，间接消费（吃住行游购娱）上涨 1,433 元。同时，女性、年长者、资深跑者的消费力显著高于均值。", page)

    # ---- 左：消费结构对比（2024 vs 2025）
    lx, lw = MARGIN, 5.05
    textbox(s, lx, 1.86, lw, 0.26, "人均年消费结构：直接 vs 间接（元）", size=11, color=INK, bold=True)
    textbox(s, lx, 2.12, lw, 0.22, "间接消费占比 40.5% → 47.8%", size=9, color=ORANGE, bold=True)

    base_y = 4.94
    maxh = 2.34
    d2024 = D.PER_CAPITA_2024 - D.INDIRECT_2024
    vals = [(d2024, D.INDIRECT_2024), (D.DIRECT_2025, D.INDIRECT_2025)]
    bw2 = 0.92
    for i, (lab, tot) in enumerate([("2024 年", "13,444"), ("2025 年", "14,403")]):
        gx = lx + 0.75 + i * 1.95
        dval, ival = vals[i]
        hd = maxh * dval / D.PER_CAPITA_2025
        hi = maxh * ival / D.PER_CAPITA_2025
        rect(s, gx, base_y - hd, bw2, hd, fill="C3D0DC")
        rect(s, gx, base_y - hd - hi, bw2, hi, fill=ORANGE)
        textbox(s, gx - 0.05, base_y - hd - hi - 0.30, bw2 + 0.1, 0.24, tot, size=12, color=INK,
                bold=True, align=PP_ALIGN.CENTER)
        textbox(s, gx - 0.20, base_y + 0.10, bw2 + 0.4, 0.24, lab, size=9.5, color=INK_2,
                align=PP_ALIGN.CENTER)
        textbox(s, gx - 0.10, base_y - hd + 0.06, bw2 + 0.2, 0.2, f"{dval:,}", size=8.4,
                color="5E6B78", align=PP_ALIGN.CENTER, bold=True)
        textbox(s, gx - 0.10, base_y - hd - hi + 0.04, bw2 + 0.2, 0.2, f"{ival:,}", size=8.4,
                color="FFFFFF", align=PP_ALIGN.CENTER, bold=True)
    hline(s, lx, base_y, lw - 0.35, color="B9C4CF", lw=1)
    # 趋势标注
    ric = s.shapes.add_connector(1, Inches(lx + 1.78), Inches(3.02), Inches(lx + 2.55), Inches(3.02))
    ric.line.color.rgb = C(ORANGE)
    ric.line.width = Pt(1.2)
    textbox(s, lx + 1.72, 2.68, 1.9, 0.30, "间接 +26.3%", size=8.6, color=ORANGE, bold=True)
    # 图例
    rect(s, lx, 5.30, 0.16, 0.16, fill="C3D0DC")
    textbox(s, lx + 0.24, 5.28, 1.1, 0.2, "直接消费", size=8.6, color=INK_2)
    rect(s, lx + 1.30, 5.30, 0.16, 0.16, fill=ORANGE)
    textbox(s, lx + 1.54, 5.28, 1.2, 0.2, "间接消费", size=8.6, color=INK_2)
    textbox(s, lx, 5.60, lw - 0.3, 0.62,
            "直接 7,525 元（−474）｜间接 6,878 元（+1,433）\n装备趋于理性，跑者更愿意为“出门跑一场”买单。",
            size=8.8, color=INK_2, line_spacing=1.25)

    # ---- 右：三类高消费人群
    rx = 6.12
    textbox(s, rx, 1.86, 6.4, 0.26, "三类“超均值”人群：谁更值得被服务", size=11, color=INK, bold=True)
    cards = [
        ("女性跑者", "15,927", "元 / 年", "比男性高 1,788 元；服饰鞋帽 3,390 元 vs 2,609 元",
         "占比仅 14.7%，是渗透率最低、客单最高的人群", TEAL),
        ("60 岁以上跑者", "20,000+", "元 / 年", "是 20–29 岁人群的 2.3 倍；异地“游购娱”支出显著更高",
         "时间与可支配收入充裕，愿意为“跑一座城”付费", AMBER),
        ("10 年以上跑者", "18,325", "元 / 年", "是跑龄<3 年者的约 1.5 倍；实物消费占比下降、服务消费上升",
         "付费重心从“买东西”转向“买经历、买身份”", NAVY),
    ]
    yy = 2.22
    for name, val, unit, fact, insight, col in cards:
        rect(s, rx, yy, 6.55, 1.20, fill=BG, line=LINE, lw=0.75)
        rect(s, rx, yy, 0.05, 1.20, fill=col)
        textbox(s, rx + 0.20, yy + 0.14, 2.0, 0.24, name, size=10.5, color=INK, bold=True)
        rich(s, rx + 0.20, yy + 0.42, 2.2, 0.40,
             [(val, {"bold": True, "color": col, "size": 18}),
              (unit, {"color": INK_3, "size": 8.5})], size=18)
        textbox(s, rx + 2.15, yy + 0.20, 4.20, 0.46, fact, size=8.8, color=INK_2, line_spacing=1.2)
        textbox(s, rx + 2.15, yy + 0.78, 4.20, 0.40, insight, size=8.8, color=INK_3,
                line_spacing=1.2)
        yy += 1.28

    # 底部提示
    rect(s, rx, 6.24, 6.55, 0.34, fill=BG_SOFT)
    textbox(s, rx + 0.18, 6.31, 6.25, 0.24,
            "注：以上均为“参赛者”口径，不含纯日常跑者；价格判断需按产品实际用户结构修正。",
            size=8.2, color=INK_3)

    source(s, "中国田协《2025中国路跑消费报告》；中国体育报《路跑赛事激活体育消费的发展趋势与群体特征》（2026-11-04）")
    footer(s, "", page=page)
    return s
