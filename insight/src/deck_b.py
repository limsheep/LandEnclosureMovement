# -*- coding: utf-8 -*-
"""第 7–12 页：留存悖论、用户旅程、动机、人群分群、竞品格局、圈地类产品。"""

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import *   # noqa\nfrom theme import no_shadow, _set_fill_transparency
import data as D


# ============================================================ 07 留存悖论
def s07(prs, page):
    s = new_slide(prs)
    header(s, "THE PARADOX", "跑步的人在变多，跑步 App 的用户却在变少",
           "Keep 2025 年平均月活 2,177 万，同比下滑 27.2%，较 2022 年峰值减少 1,462 万；但会员渗透率与 ARPPU 同时提升——存量变薄，单用户变贵。", page)

    y = 1.92
    # 左：Keep 用户与变现的剪刀差
    lx, lw = MARGIN, 6.05
    textbox(s, lx, y, lw, 0.26, "Keep：用户规模与变现效率的“剪刀差”", size=11, color=INK, bold=True)
    textbox(s, lx, y + 0.26, lw, 0.22, "柱：平均月活（万）｜折线：会员渗透率（%）", size=8.5, color=INK_3)

    base = 5.60
    maxh = 2.05
    mau = [(2022, 3639), (2023, 3000), (2024, 2992), (2025, 2177)]
    pen = [(2022, 10.2), (2023, 10.0), (2024, 10.6), (2025, 12.6)]
    # 2023/2024 月活按“峰值-1462万=2177万”与同比关系近似（用于趋势示意）
    cw = 0.48
    step = 1.38
    for i, (yr, v) in enumerate(mau):
        h = maxh * v / 3639
        cx = lx + 0.60 + i * step
        col = "C3D0DC" if i < 3 else NAVY
        rect(s, cx, base - h, cw, h, fill=col)
        textbox(s, cx - 0.14, base - h - 0.28, cw + 0.28, 0.22, f"{v:,}", size=8.6, color=INK,
                bold=True, align=PP_ALIGN.CENTER)
        textbox(s, cx - 0.14, base + 0.10, cw + 0.28, 0.22, str(yr), size=8.6, color=INK_3,
                align=PP_ALIGN.CENTER)
    hline(s, lx, base, lw - 0.45, color="B9C4CF", lw=1)

    # 折线（渗透率）
    pts = []
    for i, (yr, v) in enumerate(pen):
        cx = lx + 0.60 + i * step + cw / 2
        cy = base - maxh - 0.30 - v / 30 * 1.05
        pts.append((cx, cy))
    for a, b in zip(pts[:-1], pts[1:]):
        ln = s.shapes.add_connector(1, Inches(a[0]), Inches(a[1]), Inches(b[0]), Inches(b[1]))
        ln.line.color.rgb = C(ORANGE)
        ln.line.width = Pt(2.0)
    for i, ((cx, cy), (yr, v)) in enumerate(zip(pts, pen)):
        circle(s, cx - 0.055, cy - 0.055, 0.11, ORANGE)
        textbox(s, cx - 0.30, cy - 0.30, 0.60, 0.22, f"{v}%", size=8.2, color=ORANGE, bold=True,
                align=PP_ALIGN.CENTER)

    # 注释卡
    rect(s, lx, 5.88, lw - 0.35, 0.72, fill=ORANGE_L)
    rect(s, lx, 5.88, 0.05, 0.72, fill=ORANGE)
    textbox(s, lx + 0.18, 5.98, lw - 0.60, 0.54,
            "同一个用户，愿意付的钱变多了；但愿意留下的人变少了。工具型产品的宿命：记录做完，关系就结束。",
            size=8.8, color=INK, line_spacing=1.22, bold=True)

    # 右：为什么留不住（3 个结构性原因）
    rx, rw = 7.10, 5.58
    textbox(s, rx, y, rw, 0.26, "工具型产品的三个结构性裂缝", size=11, color=INK, bold=True)
    reasons = [
        ("01  记录是“公共能力”", "GPS、配速、心率已被手机与手表免费提供，App 无法靠“记下来”建立壁垒。"),
        ("02  数据是“平台资产”", "跑量、轨迹存在别人的服务器里，用户换 App 的成本只是“导出一次”。"),
        ("03  成就是“平台给的”", "徽章、等级随账号消失；用户从未真正“拥有”自己跑过的东西。"),
    ]
    yy = y + 0.40
    for head, body in reasons:
        rect(s, rx, yy, rw, 0.94, fill=BG_SOFT, line=None)
        textbox(s, rx + 0.22, yy + 0.13, rw - 0.4, 0.26, head, size=10.5, color=INK, bold=True)
        textbox(s, rx + 0.22, yy + 0.42, rw - 0.4, 0.44, body, size=8.9, color=INK_2,
                line_spacing=1.2)
        yy += 1.06

    # 右下：认知
    rect(s, rx, 5.46, rw, 1.14, fill=NAVY)
    textbox(s, rx + 0.24, 5.58, rw - 0.45, 0.22, "对圈地运动的启示", size=8.8, color="8FA6BE",
            bold=True)
    textbox(s, rx + 0.24, 5.80, rw - 0.45, 0.70,
            "不要在“记录得更准”上竞争。要把跑步结果变成用户带得走的资产：一块地、一个名字、一本册子。",
            size=9.6, color="EAF1F8", line_spacing=1.25, bold=True)

    source(s, "Keep（03650.HK）2025 年度业绩公告；央视网、智通财经对 Keep 财报的报道（2026-03）。2023/2024 月活为按公开同比数据折算的近似值，仅用于趋势示意")
    footer(s, "", page=page)
    return s


# ============================================================ 08 用户旅程
def s08(prs, page):
    s = new_slide(prs)
    header(s, "USER JOURNEY", "五个阶段，五道流失口：每一道都指向“没有东西留下来”",
           "从第一次跑到成为“跑者”，用户会在五个节点做去留决定。产品机会不是把每个环节做得更好，而是让每个环节都留下可见的“我”。", page)

    stages = [
        ("第 0–1 个月", "起跑", "被朋友 / 赛事 / 健康焦虑唤醒", "不知道从哪开始、跑多慢算对、能坚持几天", "没有目标感", "3 次内放弃", ORANGE),
        ("第 1–3 个月", "习惯", "每周 2–3 次，开始看配速和跑量", "数据在 App 里，但和“我是谁”没关系", "没有归属感", "换 App / 停跑", ORANGE),
        ("第 3–6 个月", "进阶", "报第一场比赛，开始买装备", "训练计划千篇一律，没人关心我在哪跑", "没有专属感", "赛后就结束", AMBER),
        ("第 6–12 个月", "身份", "开始自称“跑者”，发朋友圈、进跑团", "成就散落在多个平台，无法汇总成“我的跑步史”", "没有资产感", "新鲜感消退", TEAL),
        ("1–3 年", "沉淀", "形成固定路线、固定跑友、固定赛季", "换城市 / 换设备就“从零开始”", "没有延续感", "迁移到手表生态", NAVY),
    ]
    y = 2.02
    # 时间轴
    hline(s, MARGIN + 0.25, y + 0.44, 9.6, color="C9D2DB", lw=1.2)
    x = MARGIN
    colw = 2.42
    gap = 0.08
    for i, (period, name, doing, pain, lack, churn, col) in enumerate(stages):
        cx = x + i * (colw + gap)
        circle(s, cx + 0.02, y + 0.345, 0.19, col)
        textbox(s, cx + 0.26, y + 0.335, colw - 0.2, 0.22, period, size=8.2, color=INK_3, bold=True)
        # 卡片
        rect(s, cx, y + 0.72, colw, 2.72, fill=BG, line=LINE, lw=0.75)
        rect(s, cx, y + 0.72, colw, 0.05, fill=col)
        textbox(s, cx + 0.16, y + 0.88, colw - 0.3, 0.32, name, size=14, color=INK, bold=True)
        textbox(s, cx + 0.16, y + 1.26, colw - 0.3, 0.52, doing, size=8.5, color=INK_2,
                line_spacing=1.22)
        hline(s, cx + 0.16, y + 1.86, colw - 0.32, color=LINE)
        textbox(s, cx + 0.16, y + 1.94, colw - 0.3, 0.20, "卡点", size=7.8, color=INK_4, bold=True)
        textbox(s, cx + 0.16, y + 2.12, colw - 0.3, 0.56, pain, size=8.3, color=INK_2,
                line_spacing=1.2)
        # 缺失 + 流失
        textbox(s, cx + 0.16, y + 2.76, colw - 0.3, 0.20, lack, size=10, color=ORANGE, bold=True)
        textbox(s, cx + 0.16, y + 3.02, colw - 0.3, 0.28, "→ " + churn, size=8.2, color=RED,
                bold=True)

    # 底部：产品机会
    by = 5.95
    rect(s, MARGIN, by, CONTENT_W, 0.86, fill=BG_SOFT, line=None)
    labels = ["给第一块地", "给一个名字", "给一条专属路线", "给一本编年史", "给可迁移的资产"]
    x = MARGIN + 0.20
    textbox(s, MARGIN + 0.20, by + 0.12, 2.0, 0.22, "对应的产品动作", size=8.6, color=INK_3, bold=True)
    for i, lab in enumerate(labels):
        lx = MARGIN + 0.20 + i * 2.44
        rich(s, lx, by + 0.36, 2.36, 0.36,
             [("→ ", {"color": ORANGE, "bold": True, "size": 10.5}),
              (lab, {"color": INK, "bold": True, "size": 10.5})], size=10.5)

    source(s, "综合 2025 淘宝天猫跑步圈层报告、中国田协消费报告与行业访谈整理；阶段划分与流失节点为定性归纳，非统计口径")
    footer(s, "", page=page)
    return s


# ============================================================ 09 动机
def s09(prs, page):
    s = new_slide(prs)
    header(s, "MOTIVATION", "跑者真正在买的四样东西：身份、领地、记录、社交",
           "把“用户为什么跑”翻译成“用户为什么用一个 App”。四个动机中，身份与领地的供给最弱——这正是圈地类产品的结构性空位。", page)

    y = 1.96
    items = [
        ("身份", "IDENTITY", "“我是一个跑者”", "跑步是现代人最低成本的自我证明：自律、健康、掌控感。用户需要一个可展示的身份载体。",
         "供给弱", 32, ORANGE),
        ("领地", "TERRITORY", "“这条街是我的”", "把抽象的里程变成具象的占有。地图上的颜色，是最容易被炫耀、也最容易被夺走的资产。",
         "几乎空白", 14, TEAL),
        ("记录", "RECORD", "“我跑了多少”", "跑量、配速、PB 是刚需，但已是公共能力，无法单独构成付费理由。",
         "供给过剩", 41, "8FA6BE"),
        ("社交", "SOCIAL", "“我和谁一起跑”", "跑团、约跑、点赞构成归属感；社交模块的 7 日留存显著高于纯记录模块。",
         "供给中等", 27, AMBER),
    ]
    x = MARGIN
    cw = 3.02
    for name, en, quote_txt, desc, supply, share, col in items:
        rect(s, x, y, cw, 3.62, fill=BG, line=LINE, lw=0.75)
        rect(s, x, y, cw, 0.06, fill=col)
        textbox(s, x + 0.20, y + 0.20, 1.5, 0.30, name, size=17, color=INK, bold=True)
        textbox(s, x + 0.20, y + 0.55, cw - 0.4, 0.20, en, size=7.8, color=INK_4, bold=True)
        textbox(s, x + 0.20, y + 0.84, cw - 0.4, 0.30, quote_txt, size=10.5, color=col if col not in ("8FA6BE",) else INK_2, bold=True)
        textbox(s, x + 0.20, y + 1.24, cw - 0.40, 1.30, desc, size=8.8, color=INK_2, line_spacing=1.26)
        hline(s, x + 0.20, y + 2.62, cw - 0.40, color=LINE)
        textbox(s, x + 0.20, y + 2.72, cw - 0.40, 0.22, "现有供给", size=7.8, color=INK_4, bold=True)
        textbox(s, x + 0.20, y + 2.94, cw - 0.40, 0.26, supply, size=11.5,
                color=ORANGE if supply in ("供给弱", "几乎空白") else INK_3, bold=True)
        # 动机权重
        textbox(s, x + cw - 1.05, y + 2.86, 0.9, 0.40, f"{share}%", size=14,
                color=INK_3, bold=True, align=PP_ALIGN.RIGHT)
        textbox(s, x + cw - 1.05, y + 3.22, 0.9, 0.20, "需求权重", size=7.2, color=INK_4,
                align=PP_ALIGN.RIGHT)
        x += cw + 0.17

    # 结论条
    rect(s, MARGIN, 5.82, CONTENT_W, 0.98, fill=NAVY)
    textbox(s, MARGIN + 0.26, 5.94, 3.0, 0.22, "机会判断", size=8.8, color="8FA6BE", bold=True)
    rich(s, MARGIN + 0.26, 6.16, CONTENT_W - 0.55, 0.56,
         [("记录 + 社交是“入场券”，", {"color": "C9D8E6", "size": 11}),
          ("身份 + 领地才是“付费点”。", {"color": "FFFFFF", "size": 11, "bold": True}),
          ("圈地运动已经拥有领地机制，缺的是把领地沉淀为身份的那一层。", {"color": "FFB59E", "size": 11, "bold": True})],
         size=11, line_spacing=1.3)

    source(s, "动机权重为综合行业研究与定性判断的估算值，非官方统计；社交留存参考 IIM《全球运动社区 App 产业研究报告》（社交模块 7 日留存 68% vs 记录 54%）")
    footer(s, "", page=page)
    return s


# ============================================================ 10 分群矩阵
def s10(prs, page):
    s = new_slide(prs)
    header(s, "SEGMENTATION", "五类跑者，五种生意：把“跑者”拆成可运营的人群",
           "按核心动机而非速度分层，才能对上产品与价格。对圈地运动而言，健康型决定规模，表达型决定付费，社交型决定裂变。", page)

    rows = [
        ("竞技型", "追求 PB、完赛、排名", "约 8%", "中高", "中", "佳明 / 悦跑圈", "补给、康复、赛事直通", INK_3),
        ("健康型", "减脂、体检指标、精力管理", "约 45%", "中", "中低", "Keep / 华为健康", "计划、打卡、体重联动", TEAL),
        ("社交型", "跑团、约跑、被看见", "约 20%", "中高", "高", "咕咚 / 悦跑圈跑团", "组队、PK、城市战", AMBER),
        ("表达型", "记录、分享、身份标签", "约 17%", "高", "高", "Strava / 小红书", "皮肤、战报、编年史", ORANGE),
        ("旅行型", "跑马 + 文旅 + 逛城", "约 10%", "高", "中高", "赛事官方 / 携程", "异地地图、城市册", NAVY),
    ]
    data = [["人群", "核心动机", "规模占比*", "付费意愿", "圈地运动匹配度", "当前主阵地", "可切入的付费点"]]
    for r in rows:
        data.append([r[0], r[1], r[2], r[3], r[4], r[5], r[6]])
    table(s, MARGIN, 1.92, CONTENT_W, 3.05, data,
          col_w=[1.10, 2.35, 1.02, 1.02, 1.72, 2.20, 2.70],
          row_h=0.44, font_size=9.2, header_size=9.2,
          align=[PP_ALIGN.LEFT, PP_ALIGN.LEFT, PP_ALIGN.CENTER, PP_ALIGN.CENTER,
                 PP_ALIGN.CENTER, PP_ALIGN.LEFT, PP_ALIGN.LEFT])

    # 三个下注建议
    y = 5.18
    textbox(s, MARGIN, y, 4.0, 0.24, "下注建议：先吃哪一层？", size=10.5, color=INK, bold=True)
    bets = [
        ("第一优先 · 表达型 + 健康型", "规模与付费的交集：健康型提供 45% 的盘子，表达型提供付费意愿。用“地图资产”同时满足两者。", ORANGE),
        ("第二优先 · 社交型", "跑团是天然的裂变单元；一个跑团带来 20–50 个真实用户，且自带线下场景。", AMBER),
        ("观察 · 旅行型 / 竞技型", "旅行型客单最高但频次低；竞技型要求数据专业度，是长期壁垒但短期不划算。", "8FA6BE"),
    ]
    x = MARGIN
    for head, body, col in bets:
        w = 3.94
        rect(s, x, y + 0.28, w, 1.02, fill=BG_SOFT, line=None)
        rect(s, x, y + 0.28, 0.05, 1.02, fill=col)
        textbox(s, x + 0.20, y + 0.38, w - 0.36, 0.26, head, size=9.8,
                color=col if col != "8FA6BE" else INK_2, bold=True)
        textbox(s, x + 0.20, y + 0.64, w - 0.36, 0.62, body, size=8.6, color=INK_2,
                line_spacing=1.20)
        x += 4.03



    source(s, "综合 2025 淘宝天猫跑步圈层报告、中国田协消费报告、QuestMobile 及公开资料整理；占比为估算（五类交叉重叠，合计大于 100%），用于优先级判断而非精确测量")
    footer(s, "", page=page)
    return s


# ============================================================ 11 竞品格局
def s11(prs, page):
    s = new_slide(prs)
    header(s, "COMPETITION", "跑步 App 的战争已经结束，但“跑步资产”的战争还没开始",
           "Keep、咕咚、悦跑圈三分天下，月活合计约 2,600 万；它们都在做“记录 + 社区 + 课程”，没有人做“地图资产”。", page)

    y = 1.92
    # 左：月活对比
    lx, lw = MARGIN, 6.20
    textbox(s, lx, y, lw, 0.26, "主要跑步 / 运动 App 月活（万，2025.07）", size=11, color=INK, bold=True)
    apps = [("Keep", 1509.1, NAVY), ("咕咚", 819, TEAL), ("天天跳绳", 489.9, "A9B6C4"),
            ("糖豆", 302.2, "A9B6C4"), ("悦跑圈", 257, ORANGE)]
    yy = y + 0.42
    maxv = 1509.1
    for name, v, col in apps:
        textbox(s, lx, yy + 0.03, 1.10, 0.22, name, size=9.2, color=INK_2)
        rect(s, lx + 1.14, yy, 3.85, 0.26, fill=LINE_2)
        rect(s, lx + 1.14, yy, 3.85 * v / maxv, 0.26, fill=col)
        textbox(s, lx + 1.14 + 3.85 * v / maxv + 0.08, yy + 0.025, 1.0, 0.22,
                f"{v:,.1f}", size=9.2, color=INK, bold=True)
        yy += 0.44
    textbox(s, lx, yy + 0.02, lw - 0.3, 0.38,
            "运动健康 App 整体月活 6,778 万；跑步垂类头部与生态型工具（华为、苹果健康）并存。",
            size=8.2, color=INK_3, line_spacing=1.2)

    # 市场份额
    textbox(s, lx, 4.78, lw, 0.24, "跑步 App 市场份额（%）", size=9.8, color=INK, bold=True)
    shares = [("咕咚", 28.3, TEAL), ("悦跑圈", 21.7, ORANGE), ("Keep", 19.5, NAVY),
              ("华为运动健康", 13.2, "A9B6C4"), ("其他", 17.3, "DCE3EA")]
    sx = lx
    for name, v, col in shares:
        w = 6.0 * v / 100
        rect(s, sx, 5.06, w, 0.34, fill=col)
        if v > 12:
            textbox(s, sx, 5.13, w, 0.22, f"{v}%", size=8.4, color="FFFFFF", bold=True,
                    align=PP_ALIGN.CENTER)
        sx += w
    # 图例
    lx2 = lx
    for i, (name, v, col) in enumerate(shares):
        circle(s, lx2, 5.56, 0.10, col)
        textbox(s, lx2 + 0.16, 5.52, 1.25, 0.22, name, size=8.2, color=INK_2)
        lx2 += 0.16 + len(name) * 0.105 + 0.30
    textbox(s, lx, 5.90, lw - 0.3, 0.46,
            "三家合计约 69.5%，格局高度集中；新进入者只能从“未被满足的需求”侧切，不能从“功能更全”切。",
            size=8.4, color=INK_2, line_spacing=1.2)

    # 右：能力矩阵
    rx = 7.10
    textbox(s, rx, y, 5.58, 0.26, "能力覆盖：记录、社区、资产，谁做了哪一层", size=11, color=INK, bold=True)
    data = [["产品", "记录", "社区", "资产化", "领地"],
            ["Keep", "●●●", "●●○", "●○○", "○○○"],
            ["咕咚", "●●●", "●●●", "●○○", "○○○"],
            ["悦跑圈", "●●●", "●●○", "●●○", "○○○"],
            ["Strava", "●●●", "●●●", "●●○", "●○○"],
            ["圈地运动（目标）", "●●○", "●●○", "●●●", "●●●"]]
    table(s, rx, y + 0.36, 5.58, 2.35, data,
          col_w=[1.88, 0.85, 0.85, 0.95, 0.85], row_h=0.36, font_size=9.2, header_size=9.2,
          align=[PP_ALIGN.LEFT, PP_ALIGN.CENTER, PP_ALIGN.CENTER, PP_ALIGN.CENTER, PP_ALIGN.CENTER])
    textbox(s, rx, 4.42, 5.58, 0.22, "● 具备  ○ 缺失；评估依据：公开产品功能与版本说明", size=7.6, color=INK_4)

    # 右下：迁移逻辑
    rect(s, rx, 4.74, 5.58, 1.32, fill=BG_SOFT)
    textbox(s, rx + 0.20, 4.86, 5.2, 0.22, "用户迁移只发生在三种情况", size=9.4, color=INK, bold=True)
    for i, t in enumerate(["换设备 / 换平台（被动迁移）",
                           "朋友都在那边（社交迁移）",
                           "那边有我没有的东西（资产迁移）"]):
        textbox(s, rx + 0.20, 5.14 + i * 0.27, 5.2, 0.24,
                f"{i+1}. {t}", size=8.8, color=INK_2)
    textbox(s, rx + 0.20, 5.94, 5.2, 0.24,
            "圈地运动的切入点只有第 3 种：给别人给不了的“地图资产”。", size=8.6, color=ORANGE,
            bold=True)

    source(s, "QuestMobile 2025年7月；博研咨询 2026 年跑步 App 市场份额；各产品公开版本说明。能力分级为主观评估，用于比较而非精确评分")
    footer(s, "", page=page)
    return s


# ============================================================ 12 国际对标
def s12(prs, page):
    s = new_slide(prs)
    header(s, "BENCHMARK", "海外已经验证“领地”能拉新，但没验证“领地”能留住",
           "Strava 用赛段把路变成竞技场，KYRO、Runiverse 用六边形 / 闭环把城市变成棋盘。玩法成立，留存却普遍停留在“新奇期”。", page)

    y = 1.92
    cases = [
        ("Strava", "赛段（Segment）", "把一段路变成公共排行榜，任何人都能挑战“这段路的王”。",
         "拉新：朋友挑战链路极强", "留存：记录工具属性仍占主导，付费靠分析功能", NAVY),
        ("KYRO", "闭环圈地 + 13 级", "跑出闭环即占领区域，XP 升 13 级（Iron→Legend），含“被夺走”排行榜。",
         "拉新：地图可视化强，天然适合分享", "留存：等级到顶后缺少长期目标", ORANGE),
        ("Runiverse / Run4Zones", "六边形网格 + 队伍战", "城市切成六边形，跑过即占领；有冷却保护期与队伍攻防。",
         "拉新：团队对抗带来社交裂变", "留存：重度玩家向，轻用户易被劝退", TEAL),
    ]
    cw = 3.94
    x = MARGIN
    for name, mech, desc, pro, con, col in cases:
        rect(s, x, y, cw, 2.92, fill=BG, line=LINE, lw=0.75)
        rect(s, x, y, cw, 0.06, fill=col)
        textbox(s, x + 0.18, y + 0.18, cw - 0.36, 0.28, name, size=15, color=INK, bold=True)
        textbox(s, x + 0.18, y + 0.50, cw - 0.36, 0.22, mech, size=9, color=col, bold=True)
        textbox(s, x + 0.18, y + 0.78, cw - 0.36, 0.64, desc, size=8.7, color=INK_2,
                line_spacing=1.24)
        hline(s, x + 0.18, y + 1.50, cw - 0.36, color=LINE)
        textbox(s, x + 0.18, y + 1.58, cw - 0.36, 0.22, "✓ " + pro, size=8.5, color=TEAL,
                bold=True, line_spacing=1.15)
        textbox(s, x + 0.18, y + 2.00, cw - 0.36, 0.42, "✕ " + con, size=8.5, color=RED,
                line_spacing=1.15)
        textbox(s, x + 0.18, y + 2.56, cw - 0.36, 0.30,
                "结论：玩法负责拉新，档案负责留存", size=8.4, color=INK_3, bold=True)
        x += cw + 0.17

    # 中间结论：三段式模型
    y2 = 5.22
    textbox(s, MARGIN, y2, 6.0, 0.26, "圈地运动应该走“三段式”：玩法拉新 → 档案留存 → 身份付费", size=10.5,
            color=INK, bold=True)
    steps = [("① 玩法层", "闭环圈地、占领、被夺回", "负责第一次打开", ORANGE),
             ("② 档案层", "编年史、命名、印章、年册", "负责第 30 天还回来", TEAL),
             ("③ 身份层", "会员徽章、限量称号、可导出资产", "负责第 90 天付费", NAVY)]
    x = MARGIN
    for i, (t1, t2, t3, col) in enumerate(steps):
        w = 3.94
        rect(s, x, y2 + 0.34, w, 1.08, fill=BG_SOFT)
        rect(s, x, y2 + 0.34, 0.05, 1.08, fill=col)
        textbox(s, x + 0.20, y2 + 0.44, w - 0.36, 0.24, t1, size=10.5, color=col, bold=True)
        textbox(s, x + 0.20, y2 + 0.70, w - 0.36, 0.24, t2, size=9, color=INK, bold=True)
        textbox(s, x + 0.20, y2 + 0.98, w - 0.36, 0.24, t3, size=8.4, color=INK_3)
        if i < 2:
            textbox(s, x + w - 0.02, y2 + 0.72, 0.22, 0.3, "›", size=16, color=INK_4,
                    align=PP_ALIGN.CENTER)
        x += w + 0.17

    source(s, "Strava 公开产品资料与 Year in Sport 2025；KYRO（App Store）、Runiverse、Run4Zones（Google Play）公开产品说明；留存判断为定性归纳")
    footer(s, "", page=page)
    return s
