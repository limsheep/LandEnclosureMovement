# -*- coding: utf-8 -*-
"""第 13–18 页：核心人群画像、价值主张、付费设计、优先级、打法、附录。"""

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import *   # noqa\nfrom theme import no_shadow, _set_fill_transparency
import data as D


# ============================================================ 13 核心人群
def s13(prs, page):
    s = new_slide(prs)
    header(s, "TARGET USER", "要赢的那个人：32 岁、每周跑 3 次、1,800 公里无处安放",
           "他不是精英跑者，也不追求 PB。他跑步是为了证明自己还在掌控生活，需要一个能放“跑步这件事”的容器。", page,
           size=23)

    # 左：persona 卡
    lx, lw = MARGIN, 4.55
    rect(s, lx, 1.80, lw, 4.78, fill=NAVY)
    textbox(s, lx + 0.28, 1.92, 2.4, 0.24, "CORE PERSONA", size=7.8, color="8FA6BE", bold=True)
    textbox(s, lx + 0.28, 2.22, lw - 0.5, 0.42, "陈默 · 32 岁", size=22, color="FFFFFF", bold=True)
    textbox(s, lx + 0.28, 2.64, lw - 0.5, 0.26, "杭州 · 互联网产品经理 · 单身", size=9.5,
            color="B9C9DA")

    stats = [("每周跑量", "18–25 km"), ("月跑频次", "10–12 次"), ("累计里程", "≈ 1,800 km"),
             ("年跑步支出", "4,000–8,000 元")]
    yy = 3.02
    for i, (k, v) in enumerate(stats):
        col = i % 2
        row = i // 2
        xx = lx + 0.28 + col * 2.05
        yyy = yy + row * 0.62
        textbox(s, xx, yyy, 1.9, 0.20, k, size=7.8, color="7E93A8")
        textbox(s, xx, yyy + 0.20, 1.9, 0.26, v, size=12.5, color="FFFFFF", bold=True)

    hline(s, lx + 0.28, 4.30, lw - 0.56, color="2E5478")
    textbox(s, lx + 0.28, 4.40, lw - 0.56, 0.22, "他的一天", size=7.8, color="8FA6BE", bold=True)
    textbox(s, lx + 0.28, 4.62, lw - 0.56, 0.90,
            "6:40 起床，绕着公司旁的河道跑 5 公里；晚上加班到 21:00，用 20 分钟夜跑“清空脑子”。周末约朋友跑一次 10 公里，偶尔报个半马。",
            size=8.6, color="D5E0EB", line_spacing=1.30)
    textbox(s, lx + 0.28, 5.62, lw - 0.56, 0.22, "他的原话", size=7.8, color="8FA6BE", bold=True)
    textbox(s, lx + 0.28, 5.84, lw - 0.56, 0.62,
            "“我跑过的地方，除了相册里的几张截图，什么都没留下。”", size=10.5,
            color="FFB59E", bold=True, line_spacing=1.3)

    # 右：三条洞察
    rx = 5.48
    textbox(s, rx, 1.80, 7.2, 0.26, "为什么是他：三个判断", size=11, color=INK, bold=True)

    items = [
        ("规模够大", "30–49 岁的城市白领，是 1.2 亿经常跑步人口中最有支付能力、最需要“身份出口”的一层；也正是 40–49 岁占比 33.2% 的主力人群的“年轻版”。", TEAL),
        ("痛点够真", "他不需要更精确的配速，他需要“我跑过的地方被记住”。数据属于平台，地图属于自己——这是工具型 App 从未提供的所有权。", ORANGE),
        ("付费理由够硬", "他每年为跑步花 4,000–8,000 元，却不愿意为“记录”付 25 元/月。但他会为“保存自己的跑步史”付钱——因为那是不可再生的。", NAVY),
    ]
    yy = 2.22
    for head, body, col in items:
        rect(s, rx, yy, 7.22, 1.28, fill=BG, line=LINE, lw=0.75)
        rect(s, rx, yy, 0.05, 1.28, fill=col)
        textbox(s, rx + 0.22, yy + 0.14, 3.0, 0.26, head, size=11, color=col, bold=True)
        textbox(s, rx + 0.22, yy + 0.44, 6.8, 0.76, body, size=8.9, color=INK_2, line_spacing=1.26)
        yy += 1.40

    # 右下：他为什么不换 / 为什么会换
    rect(s, rx, 6.22, 3.48, 0.44, fill=BG_SOFT)
    textbox(s, rx + 0.16, 6.32, 3.2, 0.30, "不会因为“功能更多”换 App", size=8.8, color=INK_3,
            bold=True)
    rect(s, rx + 3.60, 6.22, 3.62, 0.44, fill=ORANGE_L)
    textbox(s, rx + 3.76, 6.32, 3.3, 0.30, "会因为“那里有我的东西”留下", size=8.8, color=ORANGE,
            bold=True)

    source(s, "画像基于公开报告的人群特征与产品访谈综合构建，为典型用户原型，非单一受访者；支出区间参考《2025中国路跑消费报告》与跑者访谈")
    footer(s, "", page=page)
    return s


# ============================================================ 14 价值主张
def s14(prs, page):
    s = new_slide(prs)
    header(s, "VALUE SHIFT", "用户买的不是“数据”，是“我的地图”",
           "同一个跑者，在三个产品里是三种身份。决定付费的不是功能多寡，而是“这个东西离我有多近、能不能代表我”。", page)

    y = 1.96
    # 三列对比
    cols = [
        ("跑步 App", "我的数据", "里程、配速、心率、PB", "平台所有，账号一删就没", "代表“我的表现”", "8FA6BE"),
        ("社交跑步", "我的关系", "跑团、好友、点赞、挑战", "关系属于社区，不属于我", "代表“我的圈子”", AMBER),
        ("圈地运动", "我的地图", "一块地、一个名字、一本编年史", "可导出、可携带、可展示", "代表“我是谁”", ORANGE),
    ]
    x = MARGIN
    cw = 3.94
    for i, (name, sub, what, own, mean, col) in enumerate(cols):
        is_ours = i == 2
        rect(s, x, y, cw, 3.40, fill=NAVY if is_ours else BG,
             line=None if is_ours else LINE, lw=0.75)
        textbox(s, x + 0.22, y + 0.20, cw - 0.4, 0.26, name, size=10, color="8FA6BE" if is_ours else INK_3, bold=True)
        textbox(s, x + 0.22, y + 0.50, cw - 0.4, 0.40, sub, size=20, color="FFFFFF" if is_ours else INK, bold=True)
        textbox(s, x + 0.22, y + 1.02, cw - 0.4, 0.44, what, size=9, color="C9D8E6" if is_ours else INK_2,
                line_spacing=1.25)
        hline(s, x + 0.22, y + 1.56, cw - 0.44, color="2E5478" if is_ours else LINE)
        for k, (lab, val) in enumerate([("归属", own), ("代表", mean)]):
            yy = y + 1.68 + k * 0.68
            textbox(s, x + 0.22, yy, 0.6, 0.20, lab, size=7.6, color="7E93A8" if is_ours else INK_4)
            textbox(s, x + 0.22, yy + 0.20, cw - 0.44, 0.34, val, size=8.8,
                    color="FFFFFF" if is_ours else INK_2, bold=is_ours, line_spacing=1.2)
        if is_ours:
            tag(s, x + 0.22, y + 3.00, "我们的位置", fg="FFB59E", bg="234A70")
        else:
            textbox(s, x + 0.22, y + 2.94, cw - 0.44, 0.24, "可被替代", size=8, color=INK_4)
        x += cw + 0.17

    # 下方：价值主张公式
    y2 = 5.58
    rect(s, MARGIN, y2, CONTENT_W, 1.22, fill=ORANGE_L)
    rect(s, MARGIN, y2, 0.06, 1.22, fill=ORANGE)
    textbox(s, MARGIN + 0.26, y2 + 0.12, 2.6, 0.22, "价值主张（一句话）", size=8.6, color=ORANGE,
            bold=True)
    textbox(s, MARGIN + 0.26, y2 + 0.36, 9.4, 0.40, "把每一次跑步，变成地图上一块属于你的地；", size=15,
            color=INK, bold=True)
    textbox(s, MARGIN + 0.26, y2 + 0.76, 9.4, 0.40, "跑得越久，它越像一本只属于你的册子。", size=15,
            color=INK, bold=True)
    # 右侧公式
    fx = MARGIN + 9.9
    vline(s, fx, y2 + 0.20, 0.82, color="F3C9BB")
    textbox(s, fx + 0.16, y2 + 0.22, 1.6, 0.22, "竞争力公式", size=8, color=INK_3, bold=True)
    textbox(s, fx + 0.16, y2 + 0.46, 1.7, 0.60,
            "领地\n× 档案\n× 可携带", size=8.4, color=INK_2, line_spacing=1.35)

    source(s, "本页为洞察结论与产品定位推导，非统计结论；竞品定位参考各自公开产品说明")
    footer(s, "", page=page)
    return s


# ============================================================ 15 付费设计
def s15(prs, page):
    s = new_slide(prs)
    header(s, "MONETIZATION", "付费点不在“更强”，在“更像我”与“不会消失”",
           "工具订阅的天花板是 Keep 的 12.6% 渗透率与 6.3 元 ARPPU；圈地运动的付费要绕开“功能解锁”，卖“资产与身份”。", page)

    # ---- 左上：价格锚点
    y = 1.86
    lx = MARGIN
    textbox(s, lx, y, 6.1, 0.26, "价格锚点：市场愿意为跑步付多少钱", size=10.5, color=INK, bold=True)
    anchors = [
        ("一场马拉松报名费", "120–200 元", "一次性，刚性支出"),
        ("一双国产跑鞋", "300–600 元", "年 1–2 双，质价比主导"),
        ("Keep 年卡", "约 200 元", "渗透率 12.6%，ARPPU 6.3 元/月"),
        ("圈地运动 Plus 年卡", "68 元", "≈ 一次半马报名费的一半", ),
    ]
    yy = y + 0.36
    for i, a in enumerate(anchors):
        name, val = a[0], a[1]
        note = a[2] if len(a) > 2 else ""
        is_ours = i == 3
        rect(s, lx, yy, 6.1, 0.52, fill=ORANGE_L if is_ours else BG_SOFT)
        textbox(s, lx + 0.16, yy + 0.14, 2.7, 0.24, name, size=9.2,
                color=ORANGE if is_ours else INK_2, bold=is_ours)
        textbox(s, lx + 2.9, yy + 0.13, 1.35, 0.26, val, size=10,
                color=ORANGE if is_ours else INK, bold=True)
        textbox(s, lx + 4.25, yy + 0.16, 1.75, 0.22, note, size=7.8, color=INK_3)
        yy += 0.60
    textbox(s, lx, yy + 0.02, 6.1, 0.44,
            "结论：68 元/年落在“一次参赛成本”之下，属于低决策门槛区间；但不能卖“功能”，要卖“一整年的记录权”。",
            size=8.4, color=INK_2, line_spacing=1.2, bold=True)

    # ---- 左下：三种付费心理
    y2 = 4.96
    textbox(s, lx, y2, 6.1, 0.24, "三种付费心理 → 三组权益", size=10.5, color=INK, bold=True)
    psy = [("表达型", "想让别人看到", "皮肤 / 战报 / 印章", ORANGE),
           ("档案型", "怕东西丢了", "编年史 / 导出 / 年册", TEAL),
           ("身份型", "想被认出来", "会员徽章 / 限量命名", NAVY)]
    x = lx
    for name, mood, right, col in psy:
        w = 1.96
        rect(s, x, y2 + 0.30, w, 1.14, fill=BG, line=LINE, lw=0.75)
        textbox(s, x + 0.14, y2 + 0.40, w - 0.24, 0.22, name, size=9.4, color=col, bold=True)
        textbox(s, x + 0.14, y2 + 0.64, w - 0.24, 0.22, mood, size=7.6, color=INK_4)
        textbox(s, x + 0.14, y2 + 0.90, w - 0.24, 0.44, right, size=8.4, color=INK_2,
                line_spacing=1.2)
        x += w + 0.11

    # ---- 右：转化漏斗 / 定价结构
    rx = 6.95
    textbox(s, rx, 1.86, 5.75, 0.26, "plus / pro 与免费版的付费边界", size=10.5, color=INK, bold=True)
    data = [["能力", "免费", "Plus 68/年", "Pro 428/年"],
            ["圈地 / 占领", "✓", "✓", "✓"],
            ["基础记录与统计", "✓", "✓", "✓"],
            ["地图皮肤", "1 套", "6 套", "10 套+限定"],
            ["战报模板", "1 套", "6 套", "12 套+4K"],
            ["编年史导出", "—", "导出 / 置顶", "导出 / 年册"],
            ["年度地图册", "—", "—", "✓"],
            ["会员徽章", "—", "PLUS", "PRO"]]
    table(s, rx, 2.20, 5.75, 3.10, data,
          col_w=[1.85, 1.10, 1.40, 1.40], row_h=0.34, font_size=8.6, header_size=8.6,
          align=[PP_ALIGN.LEFT, PP_ALIGN.CENTER, PP_ALIGN.CENTER, PP_ALIGN.CENTER])

    # 转化钩子
    rect(s, rx, 5.44, 5.75, 1.30, fill=NAVY)
    textbox(s, rx + 0.22, 5.54, 5.3, 0.22, "关键转化钩子", size=8.6, color="8FA6BE", bold=True)
    textbox(s, rx + 0.22, 5.76, 5.3, 0.90,
            "“第一块地永远免费；但第一本年册，要在年底前决定。”\n把付费时点锚定在“收获季”（11–12 月），而不是“开跑时”。",
            size=9.2, color="EAF1F8", line_spacing=1.32, bold=True)

    source(s, "圈地运动 3.0 商业模式方案（内部）；Keep 2025 年报；赛事报名费为公开区间；付费边界为建议方案，需小流量验证")
    footer(s, "", page=page)
    return s


# ============================================================ 16 优先级
def s16(prs, page):
    s = new_slide(prs)
    header(s, "PRIORITY", "机会矩阵：先做“高价值、低难度”的那一格",
           "把用户价值与落地难度放在一起看，答案很清楚：先把“地图资产化”做透，再谈社交与旅行；硬核竞技与青少年不是这一阶段的仗。", page)

    # 矩阵
    mx, my, mw, mh = 1.45, 1.94, 6.10, 3.94
    rect(s, mx, my, mw, mh, fill=BG_SOFT, line=LINE, lw=0.75)
    # 四象限分隔
    vline(s, mx + mw / 2, my, mh, color="CBD5DF", lw=0.75)
    hline(s, mx, my + mh / 2, mw, color="CBD5DF", lw=0.75)
    # 象限标签
    labels = [("高价值 / 低难度", mx + 0.16, my + 0.14, ORANGE, "优先做"),
              ("高价值 / 高难度", mx + mw / 2 + 0.16, my + 0.14, TEAL, "规划做"),
              ("低价值 / 低难度", mx + 0.16, my + mh / 2 + 0.14, INK_4, "顺手做"),
              ("低价值 / 高难度", mx + mw / 2 + 0.16, my + mh / 2 + 0.14, INK_4, "不做")]
    for lab, x, y, col, tagt in labels:
        textbox(s, x, y, 2.6, 0.22, lab, size=8, color=col, bold=True)

    # 坐标轴
    textbox(s, mx + mw - 1.35, my + mh + 0.16, 1.35, 0.22, "落地难度 →", size=8.2, color=INK_3,
            bold=True, align=PP_ALIGN.RIGHT)
    textbox(s, mx - 0.60, my + mh / 2 - 0.42, 1.0, 0.2, "用户价值 ↑", size=8.2, color=INK_3,
            bold=True, align=PP_ALIGN.CENTER)

    # 气泡
    bubbles = [
        ("地图资产化", 0.30, 0.78, 0.44, ORANGE, "P0"),
        ("跑团 PK / 城市战", 0.62, 0.72, 0.36, AMBER, "P1"),
        ("年度地图册", 0.40, 0.55, 0.32, TEAL, "P0"),
        ("异地赛事地图包", 0.74, 0.46, 0.30, "8FA6BE", "P2"),
        ("训练计划 / 陪跑", 0.28, 0.18, 0.26, "8FA6BE", "P2"),
        ("专业数据 / 赛事直通", 0.80, 0.20, 0.26, "C9D2DB", "观察"),
        ("青少年 / 校园跑", 0.58, 0.12, 0.24, "DCE3EA", "观察"),
    ]
    for name, dx, dy, d, col, pri in bubbles:
        cx = mx + dx * mw
        cy = my + (1 - dy) * mh
        circle(s, cx - d / 2, cy - d / 2, d, col)
        textbox(s, cx - 0.10, cy - 0.09, 0.22, 0.18, pri, size=6.4, color="FFFFFF", bold=True,
                align=PP_ALIGN.CENTER)
        # 标签
        lw_ = 1.6
        textbox(s, cx + d / 2 + 0.06, cy - 0.12, lw_, 0.24, name, size=8.6, color=INK, bold=True)

    # 右侧：优先级说明
    rx = 8.15
    textbox(s, rx, 1.98, 4.55, 0.26, "三档优先级", size=10.5, color=INK, bold=True)
    tiers = [
        ("P0 · 立刻做（0–3 个月）", ["地图资产化：一块地 = 一个可命名、可展示、可导出的对象",
                                 "年度地图册：把 12 个月的轨迹装订成“书”"], ORANGE),
        ("P1 · 下一步（3–9 个月）", ["跑团 PK / 城市战：用跑团做裂变单元", "异地赛事地图包：跑马 + 文旅"],
         AMBER),
        ("P2 / 观察", ["训练计划、陪跑：红海，且不构成差异", "专业数据、赛事直通：短期投入产出比低"],
         INK_3),
    ]
    yy = 2.34
    for head, items, col in tiers:
        textbox(s, rx, yy, 4.55, 0.24, head, size=9.4, color=col, bold=True)
        yy += 0.28
        for it in items:
            circle(s, rx, yy + 0.075, 0.07, col)
            textbox(s, rx + 0.18, yy - 0.02, 4.35, 0.42, it, size=8.4, color=INK_2,
                    line_spacing=1.18)
            yy += 0.38
        yy += 0.18

    # 底部判断
    rect(s, MARGIN, 6.40, CONTENT_W, 0.56, fill=ORANGE_L)
    rich(s, MARGIN + 0.20, 6.53, CONTENT_W - 0.4, 0.30,
         [("判断：", {"bold": True, "color": ORANGE, "size": 9.8}),
          ("矩阵右上角唯一的空位是“地图资产化”。它既不需要重投入，又直接对应“身份 + 领地”两个最强动机。",
           {"color": INK, "size": 9.8, "bold": True})], size=9.8)

    source(s, "优先级评估为内部工作坊结论，依据用户动机强度、竞品空白与研发成本预估")
    footer(s, "", page=page)
    return s


# ============================================================ 17 打法
def s17(prs, page):
    s = new_slide(prs)
    header(s, "GO-TO-MARKET", "三场必须赢的仗：第一块地、我的编年史、城市争夺战",
           "把洞察翻译成 90 天内的三个动作。每一场只对一个指标负责，避免“什么都做一点”。", page)

    y = 1.92
    battles = [
        ("第一战", "第一块地", "拉新与首月留存",
         ["新用户首次跑完即自动圈地，并强制命名（≤6 字）",
          "第 1 / 3 / 7 天各给一次“扩张提示”，把地图变成目标",
          "首月完成 5 块地，解锁第一枚印章"],
         "次月留存 30% → 40%", ORANGE),
        ("第二战", "我的编年史", "资产化与付费",
         ["把每次跑步写进“编年史”，按周 / 月 / 年自动成册",
          "支持导出高清长图，带个人 ID 与地图缩略图",
          "年册在 11 月开放预览，12 月 31 日截止保存"],
         "付费率 0% → 2%（MAU 口径）", TEAL),
        ("第三战", "城市争夺战", "社交裂变",
         ["以跑团为单位占领街区，周榜 / 月榜 / 赛季榜",
          "与 3 个城市跑团合作做“开城战”，线下约跑 + 线上占领",
          "被夺走的地可以“复仇”，制造二次打开理由"],
         "3 城 · 100 个跑团 · 团均 20 人", AMBER),
    ]
    x = MARGIN
    cw = 3.94
    for i, (no, name, goal, actions, kpi, col) in enumerate(battles):
        rect(s, x, y, cw, 3.70, fill=BG, line=LINE, lw=0.75)
        rect(s, x, y, cw, 0.06, fill=col)
        textbox(s, x + 0.18, y + 0.18, cw - 0.36, 0.22, no, size=7.8, color=col, bold=True)
        textbox(s, x + 0.18, y + 0.40, cw - 0.36, 0.34, name, size=16, color=INK, bold=True)
        textbox(s, x + 0.18, y + 0.78, cw - 0.36, 0.22, "负责：" + goal, size=8.2, color=INK_3)
        yy = y + 1.14
        for a in actions:
            circle(s, x + 0.18, yy + 0.065, 0.065, col)
            textbox(s, x + 0.36, yy - 0.02, cw - 0.54, 0.46, a, size=8.5, color=INK_2,
                    line_spacing=1.2)
            yy += 0.50
        # KPI
        rect(s, x + 0.18, y + 2.92, cw - 0.36, 0.62, fill=BG_SOFT)
        textbox(s, x + 0.30, y + 2.98, cw - 0.56, 0.20, "唯一指标", size=7.4, color=INK_4, bold=True)
        textbox(s, x + 0.30, y + 3.18, cw - 0.56, 0.26, kpi, size=9.4, color=col if col != AMBER else "9A6C00",
                bold=True)
        x += cw + 0.17

    # 90 天节奏
    y2 = 5.86
    textbox(s, MARGIN, y2, 3.0, 0.22, "90 天节奏", size=9.4, color=INK, bold=True)
    phases = [("第 1–2 周", "埋点与基线：定义“一块地”的数据结构，跑通首次圈地 → 命名"),
              ("第 3–6 周", "小流量验证：5% 用户开放编年史，测导出率与年册预览点击"),
              ("第 7–10 周", "放量与定价：灰度 25%，A/B 测试 68 元 vs 128 元年卡"),
              ("第 11–13 周", "城市开战：3 城跑团合作，跑通“线下约跑 → 线上占领”闭环")]
    x = MARGIN
    for per, txt in phases:
        w = 3.02
        textbox(s, x, y2 + 0.24, 1.0, 0.22, per, size=7.8, color=ORANGE, bold=True)
        textbox(s, x, y2 + 0.46, w - 0.12, 0.5, txt, size=7.8, color=INK_2, line_spacing=1.16)
        x += w + 0.10

    source(s, "打法与指标为建议方案，需结合圈地运动 3.0 PRD 与现有资源排期调整；留存、付费率基线取自产品内部数据口径")
    footer(s, "", page=page)
    return s


# ============================================================ 18 附录
def s18(prs, page):
    s = new_slide(prs)
    header(s, "APPENDIX", "数据来源、口径与已知局限",
           "所有关键数字均可回溯到公开来源；凡推算值均已在正文标注，不建议直接用于对外披露。", page)

    y = 1.88
    # 左：来源表
    textbox(s, MARGIN, y, 7.4, 0.24, "核心数据来源", size=10.5, color=INK, bold=True)
    data = [["数据", "数值", "来源"],
            ["经常跑步人口（每周≥3次）", "1.18–1.39 亿", "行业推算（非官方）"],
            ["2025 路跑赛事场次", "627 场", "田协消费报告 / 蓝皮书"],
            ["全马 + 半马参赛人次", "454.09 万人次", "2025 马拉松蓝皮书"],
            ["认证赛事全半马完赛人数", "135.7 万人", "田协消费报告"],
            ["参赛者人均年消费", "14,403 元", "田协消费报告"],
            ["参赛者消费总规模", "约 200 亿元", "田协消费报告"],
            ["跑龄<3 年 / 40–49 岁", "43.1% / 33.2%", "田协消费报告"],
            ["Keep 2025 平均月活", "2,177 万（−27.2%）", "Keep 年度业绩公告"],
            ["Keep 会员渗透率 / ARPPU", "12.6% / 6.3 元", "Keep 年度业绩公告"],
            ["跑步 App 月活（2025.07）", "Keep 1,509 万 / 咕咚 819 万", "QuestMobile"],
            ["跑步 App 市场份额", "咕咚 28.3% / 悦跑圈 21.7%", "博研咨询 2026"]]
    table(s, MARGIN, y + 0.30, 7.42, 4.08, data,
          col_w=[2.70, 2.36, 2.36], row_h=0.34, font_size=8.0, header_size=8.0)

    # 右：口径提醒
    rx = 8.20
    textbox(s, rx, y, 4.5, 0.24, "三个必须提醒的口径问题", size=10.5, color=INK, bold=True)
    warns = [
        ("参赛者 ≠ 跑者", "14,403 元是“路跑赛事参赛者”的人均消费，不含纯日常跑者。用它估算全体跑步人群的付费能力会显著高估。"),
        ("5 亿 ≠ 市场", "“跑步用户超 5 亿”是含泛参与、穿搭场景的宽口径；真正有稳定习惯的只有 1.2 亿左右。"),
        ("推算值需标注", "跑龄 3–10 年 / 10 年以上拆分、人群占比、动机权重均为估算，对外使用前需替换为自有调研数据。"),
    ]
    yy = y + 0.36
    for head, body in warns:
        rect(s, rx, yy, 4.5, 1.10, fill=BG_SOFT)
        rect(s, rx, yy, 0.05, 1.10, fill=RED)
        textbox(s, rx + 0.18, yy + 0.12, 4.2, 0.24, head, size=9.4, color=RED, bold=True)
        textbox(s, rx + 0.18, yy + 0.40, 4.2, 0.64, body, size=8.2, color=INK_2, line_spacing=1.2)
        yy += 1.22

    # 底部：建议下一步
    rect(s, MARGIN, 6.46, CONTENT_W, 0.48, fill=NAVY)
    rich(s, MARGIN + 0.22, 6.56, CONTENT_W - 0.44, 0.28,
         [("下一步：", {"bold": True, "color": "FFB59E", "size": 9.6}),
          ("用自有用户数据补齐“跑龄 × 城市 × 付费意愿”三张交叉表，把本报告的人群估算替换为可运营的分层。",
           {"color": "EAF1F8", "size": 9.6})], size=9.6)

    footer(s, "", page=page)
    textbox(s, MARGIN, 6.98, CONTENT_W - 0.85, 0.20,
            "本报告为内部洞察材料，数据截至 2026 年 12 月；引用请注明来源。", size=7.6, color=INK_4)
    return s
